#!/usr/bin/env python3
"""
MiLearn Python helper service.

This process listens only on loopback and is called by the PHP backend for:
- Node-compatible scrypt password hashing / verification
- email verification code generation, cooldown, verification and SMTP delivery
- in-memory rate limiting shared by PHP workers
- the authenticated AI upstream proxy
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import socket
import ssl
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"


def load_env_file(file: Path) -> None:
    try:
        text = file.read_text(encoding="utf-8")
    except OSError:
        return
    for line in text.splitlines():
        match = re.match(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$", line)
        if not match:
            continue
        name, value = match.group(1), match.group(2)
        if (value.startswith('"') and value.endswith('"')) or (
            value.startswith("'") and value.endswith("'")
        ):
            value = value[1:-1]
        if name not in os.environ:
            os.environ[name] = value


def clamp_number(value: Any, minimum: float, maximum: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return minimum
    if number != number or number in (float("inf"), float("-inf")):
        return minimum
    return min(maximum, max(minimum, number))


load_env_file(ENV_FILE)

SERVICE_PORT = int(clamp_number(os.environ.get("PYTHON_SERVICE_PORT") or "3101", 1, 65535))
EMAIL_CODE_SECRET = os.environ.get("EMAIL_CODE_SECRET") or secrets.token_hex(32)
INTERNAL_TOKEN = (
    os.environ.get("INTERNAL_API_TOKEN")
    or os.environ.get("EMAIL_CODE_SECRET")
    or "milearn-local-internal"
)

def env_or(name: str, default: str) -> str:
    value = os.environ.get(name)
    return default if value is None or value == "" else value


SMTP_HOST = str(env_or("SMTP_HOST", "smtp.163.com")).strip()
SMTP_PORT = int(clamp_number(env_or("SMTP_PORT", "465"), 1, 65535))
SMTP_SECURE_RAW = os.environ.get(
    "SMTP_SECURE", "1" if SMTP_PORT == 465 else "0"
)
SMTP_SECURE = str(SMTP_SECURE_RAW).strip().lower() not in ("0", "false", "no")
SMTP_USER = str(os.environ.get("SMTP_USER", "")).strip()
SMTP_PASS = str(os.environ.get("SMTP_PASS", "")).strip()
MAIL_FROM = str(env_or("MAIL_FROM", SMTP_USER)).strip()
EMAIL_CONFIGURED = bool(SMTP_HOST and SMTP_USER and SMTP_PASS and MAIL_FROM)
EMAIL_CODE_TTL_SECONDS = int(
    clamp_number(env_or("EMAIL_CODE_TTL_SECONDS", "600"), 60, 3600)
)
EMAIL_CODE_COOLDOWN_SECONDS = int(
    clamp_number(env_or("EMAIL_CODE_COOLDOWN_SECONDS", "60"), 10, 600)
)
EMAIL_CODE_MAX_ATTEMPTS = int(
    clamp_number(env_or("EMAIL_CODE_MAX_ATTEMPTS", "5"), 1, 20)
)

AI_UPSTREAM_URL = str(env_or("AI_UPSTREAM_URL", "https://project-ai.cc.cd")).strip()
AI_MODEL = str(env_or("AI_MODEL", "agnes-3.0-flash")).strip()
AI_API_KEY = str(os.environ.get("AI_API_KEY", "")).strip()
AI_SECRET_HEADER = str(env_or("AI_SECRET_HEADER", "X-MiLearn-Secret")).strip()
AI_SECRET_VALUE = str(
    os.environ.get("AI_SECRET_VALUE", "milearn-secret-2024")
)
AI_TIMEOUT_MS = int(clamp_number(env_or("AI_TIMEOUT_MS", "120000"), 5000, 300000))


class ApiError(Exception):
    def __init__(
        self,
        status: int,
        message: str,
        code: str = "request_error",
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code
        self.extra = extra or {}


def iso_now() -> str:
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def normalize_email(value: Any) -> str:
    return str(value or "").strip().lower()


def clamp_round(value: Any, minimum: float, maximum: float) -> int:
    return int(round(clamp_number(value, minimum, maximum)))


# ---------------------------------------------------------------------------
# In-memory shared state
# ---------------------------------------------------------------------------

state_lock = threading.Lock()
rate_buckets: dict[str, dict[str, float]] = {}
email_codes: dict[str, dict[str, Any]] = {}


def rate_limit(key: str, limit: int, window_ms: int) -> bool:
    now = time.time() * 1000
    with state_lock:
        bucket = rate_buckets.get(key)
        if bucket is None or bucket["resetAt"] <= now:
            bucket = {"count": 0.0, "resetAt": now + window_ms}
            rate_buckets[key] = bucket
        bucket["count"] += 1
        if len(rate_buckets) > 5000:
            stale = [name for name, value in rate_buckets.items() if value["resetAt"] <= now]
            for name in stale:
                rate_buckets.pop(name, None)
        return bucket["count"] <= limit


def email_code_key(email: str, purpose: str) -> str:
    return f"{purpose}:{email}"


def hash_email_code(email: str, purpose: str, code: str) -> str:
    return hmac.new(
        EMAIL_CODE_SECRET.encode("utf-8"),
        f"{purpose}:{email}:{code}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def prune_email_codes(now_ms: float) -> None:
    for key in [name for name, entry in email_codes.items() if entry["expiresAt"] <= now_ms]:
        email_codes.pop(key, None)
    if len(email_codes) > 1000:
        oldest = sorted(email_codes.items(), key=lambda item: item[1]["sentAt"])[
            : len(email_codes) - 1000
        ]
        for key, _entry in oldest:
            email_codes.pop(key, None)


def extract_email_address(value: Any) -> str:
    text = str(value or "").strip()
    match = re.search(r"<([^>]+)>", text)
    return (match.group(1) if match else text).strip()


def send_smtp_mail(to: str, subject: str, text: str) -> None:
    if not EMAIL_CONFIGURED:
        raise ApiError(503, "服务器尚未配置发信邮箱，请联系管理员", "email_not_configured")
    from_address = extract_email_address(MAIL_FROM)
    to_address = extract_email_address(to)
    if not from_address or not to_address:
        raise ApiError(500, "发信邮箱配置不正确", "email_config_invalid")

    msg = EmailMessage()
    msg["From"] = f"MiLearn <{from_address}>"
    msg["To"] = f"<{to_address}>"
    msg["Subject"] = subject
    msg["Date"] = formatdate(localtime=False)
    domain = from_address.split("@", 1)[1] if "@" in from_address else "milearn.local"
    domain = re.sub(r"[^A-Za-z0-9.-]", "", domain) or "milearn.local"
    msg["Message-ID"] = make_msgid(domain=domain)
    msg.set_content(text, subtype="plain", charset="utf-8")

    context = ssl.create_default_context()
    server: smtplib.SMTP | smtplib.SMTP_SSL | None = None
    try:
        if SMTP_SECURE:
            server = smtplib.SMTP_SSL(
                SMTP_HOST,
                SMTP_PORT,
                timeout=25,
                context=context,
            )
        else:
            server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=25)
            server.ehlo()
            server.starttls(context=context)
            server.ehlo()
        server.login(SMTP_USER, SMTP_PASS)
        server.send_message(msg)
        try:
            server.quit()
        except Exception:
            pass
    except ApiError:
        raise
    except Exception as error:
        # Never log the SMTP password or message contents.
        error_name = type(error).__name__
        print(f"SMTP send failed: {error_name}", file=sys.stderr, flush=True)
        if error_name in ("SMTPAuthenticationError", "SMTPRecipientsRefused"):
            raise ApiError(503, "服务器发信邮箱或授权码配置有误，请联系管理员", "email_not_configured")
        if error_name in ("SMTPConnectError", "TimeoutError", "socket.timeout"):
            raise ApiError(502, "验证码邮件发送超时，请稍后再试", "email_send_failed")
        raise ApiError(502, "验证码邮件发送失败，请稍后再试", "email_send_failed")
    finally:
        if server is not None:
            try:
                server.close()
            except Exception:
                pass


def send_verification_email(email: str, purpose: str, code: str) -> None:
    is_reset = purpose == "reset"
    subject = "MiLearn 密码重置验证码" if is_reset else "MiLearn 注册验证码"
    action = "重置密码" if is_reset else "完成注册"
    text = "\n".join(
        [
            f"你的 MiLearn 验证码是：{code}",
            "",
            f"请在 {EMAIL_CODE_TTL_SECONDS // 60} 分钟内使用它{action}。",
            "如果不是你本人操作，请忽略这封邮件。",
            "",
            "MiLearn · 云端学习空间",
        ]
    )
    send_smtp_mail(email, subject, text)


def handle_send_email_code(payload: dict[str, Any]) -> dict[str, Any]:
    if not EMAIL_CONFIGURED:
        raise ApiError(503, "服务器尚未配置发信邮箱，请联系管理员", "email_not_configured")
    email = normalize_email(payload.get("email"))
    purpose = str(payload.get("purpose") or "")
    if purpose not in ("register", "reset"):
        raise ApiError(400, "验证码用途不正确", "invalid_email_code_purpose")
    if not email:
        raise ApiError(400, "请输入有效的邮箱地址", "invalid_email")

    now_ms = time.time() * 1000
    key = email_code_key(email, purpose)
    with state_lock:
        prune_email_codes(now_ms)
        previous = email_codes.get(key)
        if previous is not None:
            retry_after_ms = previous["sentAt"] + EMAIL_CODE_COOLDOWN_SECONDS * 1000 - now_ms
            if retry_after_ms > 0:
                retry_after = int((retry_after_ms + 999) // 1000)
                raise ApiError(
                    429,
                    f"请 {retry_after} 秒后再获取验证码",
                    "code_cooldown",
                    {"retryAfter": retry_after},
                )
        code = f"{secrets.randbelow(1000000):06d}"
        entry = {
            "hash": hash_email_code(email, purpose, code),
            "expiresAt": now_ms + EMAIL_CODE_TTL_SECONDS * 1000,
            "sentAt": now_ms,
            "attempts": 0,
        }
        email_codes[key] = entry

    try:
        send_verification_email(email, purpose, code)
    except Exception:
        with state_lock:
            if email_codes.get(key) is entry:
                email_codes.pop(key, None)
        raise

    return {
        "ok": True,
        "expiresIn": EMAIL_CODE_TTL_SECONDS,
        "cooldown": EMAIL_CODE_COOLDOWN_SECONDS,
    }


def handle_verify_email_code(payload: dict[str, Any]) -> dict[str, Any]:
    email = normalize_email(payload.get("email"))
    purpose = str(payload.get("purpose") or "")
    code = str(payload.get("code") or "").strip()
    if not email or purpose not in ("register", "reset"):
        raise ApiError(400, "验证码不正确或已过期", "invalid_code")

    key = email_code_key(email, purpose)
    now_ms = time.time() * 1000
    with state_lock:
        entry = email_codes.get(key)
        if entry is None or entry["expiresAt"] <= now_ms:
            email_codes.pop(key, None)
            raise ApiError(400, "验证码不正确或已过期", "invalid_code")
        entry["attempts"] = int(entry["attempts"]) + 1
        if entry["attempts"] > EMAIL_CODE_MAX_ATTEMPTS:
            email_codes.pop(key, None)
            raise ApiError(429, "验证码错误次数过多，请重新获取", "too_many_attempts")
        expected = entry["hash"]
        actual = hash_email_code(email, purpose, code)
        if not hmac.compare_digest(expected, actual):
            raise ApiError(400, "验证码不正确或已过期", "invalid_code")
        email_codes.pop(key, None)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Password hashing (Node.js-compatible scrypt format)
# ---------------------------------------------------------------------------

def handle_password_hash(payload: dict[str, Any]) -> dict[str, Any]:
    password = payload.get("password")
    if not isinstance(password, str):
        password = "" if password is None else str(password)
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
        maxmem=64 * 1024 * 1024,
    )
    return {"hash": f"scrypt${salt}${derived.hex()}"}


def handle_password_verify(payload: dict[str, Any]) -> dict[str, Any]:
    password = payload.get("password")
    if not isinstance(password, str):
        password = "" if password is None else str(password)
    stored = payload.get("hash")
    if not isinstance(stored, str):
        return {"valid": False}
    parts = stored.split("$")
    if len(parts) != 3 or parts[0] != "scrypt" or not parts[1] or not parts[2]:
        return {"valid": False}
    try:
        expected = bytes.fromhex(parts[2])
        if not expected:
            return {"valid": False}
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=parts[1].encode("utf-8"),
            n=16384,
            r=8,
            p=1,
            dklen=len(expected),
            maxmem=64 * 1024 * 1024,
        )
    except (ValueError, TypeError):
        return {"valid": False}
    return {"valid": hmac.compare_digest(expected, derived)}


# ---------------------------------------------------------------------------
# AI upstream proxy
# ---------------------------------------------------------------------------

def extract_upstream_error(text: str) -> str:
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            error = parsed.get("error")
            if isinstance(error, dict) and isinstance(error.get("message"), str):
                return str(error["message"])
            if isinstance(parsed.get("message"), str):
                return str(parsed["message"])
    except Exception:
        pass
    return str(text or "")[:500]


def handle_ai_chat(payload: dict[str, Any], user_id: str) -> tuple[int, bytes, str]:
    if not user_id:
        raise ApiError(401, "请先登录后再继续", "unauthorized")
    if not rate_limit(f"ai:{user_id}", 40, 60 * 1000):
        raise ApiError(429, "AI 请求过于频繁，请稍后再试", "rate_limited")
    if not AI_UPSTREAM_URL:
        raise ApiError(503, "服务器尚未配置 AI 上游地址", "ai_not_configured")

    messages = payload.get("messages")
    if not isinstance(messages, list) or len(messages) == 0 or len(messages) > 100:
        raise ApiError(400, "AI 消息格式不正确", "invalid_messages")
    for message in messages:
        if not isinstance(message, dict):
            raise ApiError(400, "AI 消息格式不正确", "invalid_messages")
        if message.get("role") not in ("system", "user", "assistant"):
            raise ApiError(400, "AI 消息格式不正确", "invalid_messages")
        content = message.get("content")
        if not isinstance(content, (str, list)):
            raise ApiError(400, "AI 消息格式不正确", "invalid_messages")

    temperature_value = payload.get("temperature")
    if temperature_value is None:
        temperature_value = 0.6
    max_tokens_value = payload.get("max_tokens")
    if max_tokens_value is None:
        max_tokens_value = 1400
    upstream_body = {
        "model": AI_MODEL or str(payload.get("model") or "agnes-3.0-flash"),
        "messages": messages,
        "temperature": min(2.0, max(0.0, clamp_number(temperature_value, 0.0, 2.0))),
        "max_tokens": clamp_round(max_tokens_value, 1, 4096),
        "stream": False,
    }
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": "MiLearn/1.0 backend",
    }
    if AI_API_KEY:
        headers["Authorization"] = f"Bearer {AI_API_KEY}"
    if AI_SECRET_HEADER and AI_SECRET_VALUE:
        headers[AI_SECRET_HEADER] = AI_SECRET_VALUE

    request = urllib.request.Request(
        AI_UPSTREAM_URL,
        data=json.dumps(upstream_body, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    timeout_seconds = AI_TIMEOUT_MS / 1000.0
    try:
        with urllib.request.urlopen(request, timeout=timeout_seconds) as upstream:
            body = upstream.read()
            content_type = upstream.headers.get("Content-Type", "application/json; charset=utf-8")
            return 200, body, content_type
    except urllib.error.HTTPError as error:
        try:
            text = error.read().decode("utf-8", errors="replace")
        except Exception:
            text = ""
        message = extract_upstream_error(text)
        print(f"AI upstream returned {error.code}", file=sys.stderr, flush=True)
        status = error.code if error.code >= 400 else 502
        error_payload = {
            "error": {
                "message": message or "AI 上游请求失败",
                "code": "ai_upstream_error",
            }
        }
        return (
            status,
            json.dumps(error_payload, ensure_ascii=False).encode("utf-8"),
            "application/json; charset=utf-8",
        )
    except (TimeoutError, socket.timeout):
        raise ApiError(504, "AI 请求超时，请稍后再试", "ai_timeout")
    except urllib.error.URLError as error:
        if isinstance(error.reason, (TimeoutError, socket.timeout)):
            raise ApiError(504, "AI 请求超时，请稍后再试", "ai_timeout")
        print(f"AI proxy failed: {type(error).__name__}", file=sys.stderr, flush=True)
        raise ApiError(502, "无法连接 AI 服务，请检查后端网络", "ai_network_error")
    except Exception as error:
        print(f"AI proxy failed: {type(error).__name__}", file=sys.stderr, flush=True)
        raise ApiError(502, "无法连接 AI 服务，请检查后端网络", "ai_network_error")


# ---------------------------------------------------------------------------
# HTTP server
# ---------------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "MiLearnPython/1.0"

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Keep request logs concise; never log secrets or bodies.
        sys.stderr.write(
            "%s - %s\n" % (self.address_string(), format % args)
        )

    def _authorized(self) -> bool:
        token = self.headers.get("X-MiLearn-Internal", "")
        return bool(token) and hmac.compare_digest(token, INTERNAL_TOKEN)

    def _send(self, status: int, body: bytes, content_type: str, extra_headers: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra_headers:
            for name, value in extra_headers.items():
                self.send_header(name, value)
        self.send_header("Connection", "close")
        self.end_headers()
        if body:
            try:
                self.wfile.write(body)
            except BrokenPipeError:
                pass

    def _send_json(self, status: int, payload: dict[str, Any], extra_headers: dict[str, str] | None = None) -> None:
        body = json.dumps(
            payload,
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode("utf-8")
        self._send(status, body, "application/json; charset=utf-8", extra_headers)

    def _send_error(self, error: ApiError) -> None:
        payload: dict[str, Any] = {
            "error": {"message": error.message, "code": error.code}
        }
        if error.extra:
            payload.update(error.extra)
        self._send_json(error.status, payload)

    def _require_auth(self) -> None:
        if not self._authorized():
            raise ApiError(401, "内部服务认证失败", "unauthorized")

    def _read_body(self, max_bytes: int) -> bytes:
        length_header = self.headers.get("Content-Length")
        try:
            length = int(length_header) if length_header is not None else 0
        except ValueError:
            length = 0
        if length < 0:
            length = 0
        if length > max_bytes:
            self.close_connection = True
            raise ApiError(413, "请求内容过大", "payload_too_large")
        data = self.rfile.read(length) if length else b""
        if len(data) > max_bytes:
            raise ApiError(413, "请求内容过大", "payload_too_large")
        return data

    def _read_json(self, max_bytes: int = 1024 * 1024) -> dict[str, Any]:
        raw = self._read_body(max_bytes)
        if not raw.strip():
            return {}
        try:
            decoded = json.loads(raw.decode("utf-8"))
        except Exception:
            raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")
        if not isinstance(decoded, dict):
            raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")
        return decoded

    def do_GET(self) -> None:  # noqa: N802
        try:
            path = self.path.split("?", 1)[0]
            if path == "/internal/health":
                self._require_auth()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "service": "milearn-python",
                        "emailConfigured": EMAIL_CONFIGURED,
                        "aiConfigured": bool(AI_UPSTREAM_URL),
                        "time": iso_now(),
                    },
                )
                return
            raise ApiError(404, "接口不存在", "not_found")
        except ApiError as error:
            self._send_error(error)
        except Exception as error:
            print(f"Python service GET error: {type(error).__name__}", file=sys.stderr, flush=True)
            self._send_error(ApiError(500, "服务器内部错误", "internal_error"))

    def do_POST(self) -> None:  # noqa: N802
        try:
            self._require_auth()
            path = self.path.split("?", 1)[0]
            if path == "/internal/rate-limit":
                payload = self._read_json()
                key = str(payload.get("key") or "")
                limit = int(clamp_number(payload.get("limit", 0), 0, 1_000_000))
                window_ms = int(clamp_number(payload.get("window_ms", 0), 1, 86_400_000))
                if key == "" or limit <= 0:
                    raise ApiError(400, "限流参数不正确", "invalid_rate_limit")
                self._send_json(
                    200,
                    {"allowed": rate_limit(key, limit, window_ms)},
                )
                return
            if path == "/internal/password/hash":
                payload = self._read_json()
                self._send_json(200, handle_password_hash(payload))
                return
            if path == "/internal/password/verify":
                payload = self._read_json()
                self._send_json(200, handle_password_verify(payload))
                return
            if path == "/internal/email-code/send":
                payload = self._read_json()
                self._send_json(200, handle_send_email_code(payload))
                return
            if path == "/internal/email-code/verify":
                payload = self._read_json()
                self._send_json(200, handle_verify_email_code(payload))
                return
            if path == "/internal/ai/chat":
                raw = self._read_body(24 * 1024 * 1024)
                try:
                    payload = json.loads(raw.decode("utf-8")) if raw.strip() else {}
                except Exception:
                    raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")
                if not isinstance(payload, dict):
                    raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")
                user_id = self.headers.get("X-MiLearn-User", "").strip()
                status, body, content_type = handle_ai_chat(payload, user_id)
                self._send(status, body, content_type)
                return
            raise ApiError(404, "接口不存在", "not_found")
        except ApiError as error:
            self._send_error(error)
        except Exception as error:
            print(f"Python service POST error: {type(error).__name__}", file=sys.stderr, flush=True)
            self._send_error(ApiError(500, "服务器内部错误", "internal_error"))


class ServiceServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> None:
    server = ServiceServer(("127.0.0.1", SERVICE_PORT), Handler)
    print(
        f"MiLearn Python helper listening on http://127.0.0.1:{SERVICE_PORT} "
        f"(email={'configured' if EMAIL_CONFIGURED else 'off'}, "
        f"ai={'configured' if AI_UPSTREAM_URL else 'off'})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
