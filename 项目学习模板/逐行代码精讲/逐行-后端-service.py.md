---
title: 逐行代码精讲 - server/service.py
tags:
  - MiLearn
  - 后端
  - 逐行代码精讲
aliases:
  - service.py 逐行
---

# 逐行代码精讲 - server/service.py

> [!abstract] 本篇目标
> 把 `server/service.py` 的每一行都讲清楚：这是 MiLearn 的 **Python 辅助服务**（约 674 行），仅监听本机回环 `127.0.0.1:3101`，由 PHP 通过内部令牌调用，负责：
> 1. Node.js 兼容的 scrypt 密码哈希与验证；
> 2. 邮箱验证码生成、冷却、验证、SMTP 发信；
> 3. PHP 多 worker 共享的内存限流；
> 4. 默认 AI 的上游代理（转发到 AI 提供商）。

## 1. 文件定位

路径：`server/service.py`

由 `server/start.sh` 启动，在 PHP 启动之前先启动并确认就绪。PHP 不直接处理密码、邮件、AI，而是通过 `internal_request()` 调用本服务的 `/internal/*` 接口。

> [!note] 安全边界：Python 服务只绑定 `127.0.0.1`，不监听公网。PHP 与 Python 之间通过 `X-MiLearn-Internal` 令牌认证。外部不能直接访问 Python 服务。

---

## 2. 文件结构导览

| 行号范围 | 功能模块 | 核心内容 |
|---|---|---|
| 12～67 | 环境变量与配置 | `load_env_file`, SMTP/AI/限流配置常量 |
| 112～124 | 错误类 | `ApiError` |
| 127～132 | 时间工具 | `iso_now` |
| 135～141 | 邮箱/数值工具 | `normalize_email`, `clamp_round` |
| 147～187 | 内存共享状态 | `state_lock`, `rate_buckets`, `email_codes`, `rate_limit`, `prune_email_codes` |
| 190～263 | 邮件发送 | `extract_email_address`, `send_smtp_mail`, `send_verification_email`, `handle_send_email_code` |
| 266～338 | 验证码验证 | `handle_verify_email_code` |
| 344～387 | 密码哈希（scrypt） | `handle_password_hash`, `handle_password_verify` |
| 394～491 | AI 上游代理 | `extract_upstream_error`, `handle_ai_chat` |
| 498～649 | HTTP 服务器 | `Handler` 类（GET/POST 路由），`_authorized`, `_send`, `_send_json`, `_require_auth` |
| 652～674 | 服务器启动 | `ServiceServer`, `main()` |

---

## 3. 逐行代码讲解

### 3.1 环境变量与配置（第 12～109 行）

```python
#!/usr/bin/env python3
from __future__ import annotations
import hashlib, hmac, json, os, re, secrets, smtplib, socket, ssl, sys, threading, time
import urllib.error, urllib.request
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
```

- 导入标准库模块：不依赖第三方库，只用 Python 标准库（`smtplib` 发邮件，`urllib` 做 AI 代理，`hashlib/scrypt` 做密码，`threading` 做多线程 HTTP 服务器）。

```python
ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / ".env"
def load_env_file(file: Path) -> None: { … }
load_env_file(ENV_FILE)
```

- 加载同目录下的 `server/.env` 环境变量（如果存在），不会覆盖已有系统环境变量。

```python
SERVICE_PORT = int(clamp_number(os.environ.get("PYTHON_SERVICE_PORT") or "3101", 1, 65535))
EMAIL_CODE_SECRET = os.environ.get("EMAIL_CODE_SECRET") or secrets.token_hex(32)
INTERNAL_TOKEN = os.environ.get("INTERNAL_API_TOKEN") or os.environ.get("EMAIL_CODE_SECRET") or "milearn-local-internal"
```

- Python 服务监听端口（默认 3101）。
- `EMAIL_CODE_SECRET`：签名邮箱验证码的密钥，未设置时生成随机值（重启后失效，生产环境应固定设置）。
- `INTERNAL_TOKEN`：PHP 与 Python 之间的内部认证令牌，优先级：`INTERNAL_API_TOKEN` > `EMAIL_CODE_SECRET` > 本地默认值 `milearn-local-internal`。

```python
SMTP_HOST = str(env_or("SMTP_HOST", "smtp.163.com")).strip()
SMTP_PORT = int(clamp_number(env_or("SMTP_PORT", "465"), 1, 65535))
# ... SMTP_SECURE, SMTP_USER, SMTP_PASS, MAIL_FROM, EMAIL_CONFIGURED
# ... EMAIL_CODE_TTL_SECONDS, COOLDOWN, MAX_ATTEMPTS
AI_UPSTREAM_URL = str(env_or("AI_UPSTREAM_URL", "https://project-ai.cc.cd")).strip()
AI_MODEL = str(env_or("AI_MODEL", "agnes-3.0-flash")).strip()
AI_API_KEY = str(os.environ.get("AI_API_KEY", "")).strip()
AI_SECRET_HEADER = str(env_or("AI_SECRET_HEADER", "X-MiLearn-Secret")).strip()
AI_SECRET_VALUE = str(os.environ.get("AI_SECRET_VALUE", "milearn-secret-2024"))
AI_TIMEOUT_MS = int(clamp_number(env_or("AI_TIMEOUT_MS", "120000"), 5000, 300000))
```

- SMTP 配置（默认网易 163 SSL 465 端口）、邮箱验证码配置、AI 上游配置（URL、模型、API Key、鉴权头、超时）。

---

### 3.2 错误类与时间工具（第 112～132 行）

```python
class ApiError(Exception):
    def __init__(self, status, message, code="request_error", extra=None): …
```

- Python 端的自定义错误，携带 HTTP 状态码和业务错误码，被 `Handler` 捕获后转为 JSON 响应。

```python
def iso_now() -> str: …
```

- 返回当前 UTC ISO 8601 时间（带毫秒，Z 结尾）。

---

### 3.3 内存共享状态与限流（第 147～187 行）

```python
state_lock = threading.Lock()
rate_buckets: dict[str, dict[str, float]] = {}
email_codes: dict[str, dict[str, Any]] = {}
```

- `state_lock`：线程锁，保护 `rate_buckets` 和 `email_codes`（ThreadingHTTPServer 是多线程的）。
- `rate_buckets`：限流令牌桶，key → {count, resetAt}。
- `email_codes`：验证码存储，key（`purpose:email`） → {hash, expiresAt, sentAt, attempts}。

```python
def rate_limit(key: str, limit: int, window_ms: int) -> bool: …
def prune_email_codes(now_ms: float) -> None: …
```

- `rate_limit`：滑动窗口限流。如果 key 的桶已过期则重置，计数加 1，返回 `count <= limit`。桶数超过 5000 时清理过期桶。
- `prune_email_codes`：清理过期验证码，数量超过 1000 时删除最旧的。

**多 worker 共享限流说明**：Python 服务是单进程多线程，PHP 的多个 worker 都通过 HTTP 调用同一个 Python 进程，所以 `rate_buckets` 在内存中对所有 PHP worker 共享，实现了跨进程的限流。

---

### 3.4 邮箱验证码发送（第 196～312 行）

```python
def send_smtp_mail(to: str, subject: str, text: str) -> None: …
def send_verification_email(email: str, purpose: str, code: str) -> None: …
```

- `send_smtp_mail`：使用 `smtplib.SMTP_SSL`（或 STARTTLS）连接 SMTP 服务器，登录，发送纯文本邮件。不记录邮件内容和密码到日志（安全）。
- `send_verification_email`：构建验证码邮件正文（含 6 位代码、有效期、操作说明），调用 `send_smtp_mail` 发送。

```python
def handle_send_email_code(payload: dict[str, Any]) -> dict[str, Any]: …
```

**发送验证码流程**：
1. 检查 `EMAIL_CONFIGURED`（SMTP 配置完整），否则 503。
2. 校验 email 格式、purpose（register/reset）。
3. 加锁检查冷却：同一邮箱+用途，15 分钟内最多 5 次，否则 429 并返回 `retryAfter`。
4. 生成 6 位随机数字代码，用 HMAC-SHA256（EMAIL_CODE_SECRET）签名，存储 hash + 过期时间 + 发送时间 + 尝试次数。
5. 调用 `send_verification_email` 发送邮件。如果发送失败，从内存中移除该验证码条目。
6. 返回 `expiresIn` 和 `cooldown`。

```python
def hash_email_code(email: str, purpose: str, code: str) -> str: …
```

- 用 HMAC-SHA256 计算验证码哈希，存储哈希而非明文，即使内存泄露也不能直接获取验证码。

---

### 3.5 验证码验证（第 315～338 行）

```python
def handle_verify_email_code(payload: dict[str, Any]) -> dict[str, Any]: …
```

- 查找邮箱+用途的验证码条目，不存在或已过期则 400。
- 尝试次数 +1，超过 `EMAIL_CODE_MAX_ATTEMPTS`（5 次）则移除条目并 429。
- 用 `hmac.compare_digest` 比较输入码的哈希与存储哈希（防时序攻击）。
- 验证成功后移除条目（验证码一次性），返回 `{"ok": true}`。

---

### 3.6 密码哈希（scrypt，Node.js 兼容）（第 344～387 行）

```python
def handle_password_hash(payload: dict[str, Any]) -> dict[str, Any]: …
```

- 生成随机 salt（16 字节 hex），使用 `hashlib.scrypt(password, salt, n=16384, r=8, p=1, dklen=64, maxmem=64MB)`，返回 `scrypt$salt$derived_hex` 格式，与旧 Node.js 后端兼容。

```python
def handle_password_verify(payload: dict[str, Any]) -> dict[str, Any]: …
```

- 解析存储的 `scrypt$salt$hash`，用相同参数重新计算 scrypt，用 `hmac.compare_digest` 比较，返回 `{"valid": true/false}`。

> [!tip] 为什么用 Python 做 scrypt？Node.js 的 crypto.scrypt 是这个格式的标准实现，PHP 原生没有 scrypt，为了与旧版 Node 后端的 `scrypt$...` 密码哈希兼容，MiLearn 用 Python 标准库 `hashlib.scrypt` 实现，PHP 通过 HTTP 调用。

---

### 3.7 AI 上游代理（第 394～491 行）

```python
def extract_upstream_error(text: str) -> str: …
def handle_ai_chat(payload: dict[str, Any], user_id: str) -> tuple[int, bytes, str]: …
```

**AI 代理流程**：
1. 检查 `user_id` 不为空，否则 401。
2. 按用户限流：`ai:{user_id}`，每分钟最多 40 次，否则 429。
3. 检查 `AI_UPSTREAM_URL` 是否配置，否则 503。
4. 校验 `messages`：必须是数组，长度 1–100，每个元素 role 在 system/user/assistant 中，content 是字符串或列表。
5. 构造上游请求体：
   - `model`：AI_MODEL 或 payload 里的 model。
   - `messages`：原始消息列表。
   - `temperature`：默认 0.6，范围 0–2。
   - `max_tokens`：默认 1400，范围 1–4096。
   - `stream: false`（非流式）。
6. 请求头：`Content-Type`, `Accept`, `User-Agent: MiLearn/1.0 backend`，如果配置了 `AI_API_KEY` 加 `Authorization: Bearer`，如果配置了 `AI_SECRET_HEADER/VALUE` 加自定义鉴权头。
7. 使用 `urllib.request.urlopen` POST 到 AI 上游，超时 `AI_TIMEOUT_MS`。
8. 上游返回 200 → 原样透传 body 和 content_type。
9. 上游返回 HTTPError → 提取错误消息，返回对应状态码和 JSON 错误。
10. 超时 → 504；网络错误 → 502。

**安全设计**：AI 上游的 Key 和鉴权头只在 Python 服务（服务器端）中配置，前端浏览器完全不知晓。前端只访问 `/api/ai/chat`（PHP 代理），PHP 再转发给 Python，Python 再转发给 AI 上游。

---

### 3.8 HTTP 服务器（第 498～649 行）

```python
class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "MiLearnPython/1.0"
```

- 自定义 HTTP 请求处理器，使用 HTTP/1.1（支持 keep-alive，但代码中每次响应后设置 `Connection: close`）。

```python
def _authorized(self) -> bool: …
def _send(self, status, body, content_type, extra_headers=None): …
def _send_json(self, status, payload, extra_headers=None): …
def _send_error(self, error: ApiError): …
def _require_auth(self): …
def _read_body(self, max_bytes: int) -> bytes: …
def _read_json(self, max_bytes=1024*1024) -> dict[str, Any]: …
```

- `_authorized`：检查 `X-MiLearn-Internal` 头是否等于 `INTERNAL_TOKEN`（`hmac.compare_digest` 防时序攻击）。
- `_send` / `_send_json`：发送响应，带 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`Connection: close`。
- `_require_auth`：未授权则抛 `ApiError(401)`。
- `_read_body` / `_read_json`：读取请求体，按大小限制，解析 JSON。

```python
def do_GET(self) -> None: …
def do_POST(self) -> None: …
```

- **GET**：只有 `/internal/health`（需认证），返回 `{"ok": true, "service": "milearn-python", "emailConfigured": ..., "aiConfigured": ..., "time": ...}`。
- **POST**（都需 `_require_auth()`）：
  - `/internal/rate-limit`：调用 `rate_limit`，返回 `{"allowed": bool}`。
  - `/internal/password/hash`：调用 `handle_password_hash`。
  - `/internal/password/verify`：调用 `handle_password_verify`。
  - `/internal/email-code/send`：调用 `handle_send_email_code`。
  - `/internal/email-code/verify`：调用 `handle_verify_email_code`。
  - `/internal/ai/chat`：读取原始 body（最大 24MB），从头部 `X-MiLearn-User` 获取用户 ID，调用 `handle_ai_chat`，原样返回状态码和 body。
  - 其他路径 → 404。

所有异常都被捕获，`ApiError` 返回对应状态码，其他异常返回 500，且不向客户端泄露堆栈（只在 stderr 记录类型名）。

---

### 3.9 服务器启动（第 652～674 行）

```python
class ServiceServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

def main() -> None:
    server = ServiceServer(("127.0.0.1", SERVICE_PORT), Handler)
    print(f"MiLearn Python helper listening on http://127.0.0.1:{SERVICE_PORT} ...", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == "__main__":
    main()
```

- `ThreadingHTTPServer`：每个请求一个线程，适合 AI 调用这种慢操作不会阻塞其他请求。
- 只监听 `127.0.0.1`，不绑定 `0.0.0.0`，外部无法直接访问。
- `serve_forever()` 阻塞运行，收到 Ctrl+C 时优雅关闭。

---

## 4. 与 PHP 的交互流程

```mermaid
sequenceDiagram
    participant PHP as PHP router.php
    participant Python as Python service.py
    participant Upstream as AI 上游 / SMTP

    PHP->>Python: POST /internal/password/hash {password}
    Python-->>PHP: {hash: "scrypt$..."}

    PHP->>Python: POST /internal/email-code/send {email, purpose}
    Python->>Upstream: SMTP 发送验证码邮件
    Python-->>PHP: {ok: true, expiresIn, cooldown}

    PHP->>Python: POST /internal/ai/chat {messages}
    Python->>Upstream: POST AI_UPSTREAM_URL
    Upstream-->>Python: AI 回复
    Python-->>PHP: AI 回复（原样透传）
    PHP-->>浏览器: /api/ai/chat 响应
```

---

## 5. 动手练习

> [!example] 练习 1：检查 Python 服务健康状态
> 启动后端后，通过 PHP 转发访问 Python 健康检查（需要内部令牌，不能直接访问 3101 端口）：
> ```bash
> curl http://127.0.0.1:3000/api/health
> ```
> 查看返回中的 `"pythonService": true` 和 `"emailConfigured"` / `"aiConfigured"`。
>
> [!success]- 预期结果
> `pythonService` 为 true 表示 Python 服务正常；`emailConfigured` 取决于 `.env` 中 SMTP 是否配置；`aiConfigured` 取决于 `AI_UPSTREAM_URL` 是否非空。

> [!question]- 为什么 Python 服务只监听 127.0.0.1，不监听 0.0.0.0？
> Python 服务处理密码哈希、验证码、AI 代理等敏感操作，且依赖简单的 `X-MiLearn-Internal` 令牌认证。如果暴露到公网，外部攻击者可能利用限流接口或探测 AI 代理。PHP 作为唯一的网关，负责对外提供 HTTPS 和完整的安全控制。

> [!question]- scrypt 参数 n=16384, r=8, p=1 有什么意义？
> 这是 scrypt 的标准参数组合，计算开销中等（约 64MB 内存），既能抵抗 GPU/ASIC 破解，又不会让服务器 CPU 过载。与旧 Node.js 后端使用相同参数，保证 `scrypt$...` 格式的密码可直接验证，无需用户重置密码。

---

## 6. 相关笔记

- [[逐行-后端-router.php]]：PHP 如何调用 Python 服务的 `/internal/*` 接口。
- [[逐行-后端-lib.php]]：lib.php 中的 `internal_request`、`python_hash_password`、`python_verify_email_code` 等函数就是调用本文件的接口。
- [[后端-Python辅助服务]]：Python 辅助服务的业务逻辑说明。
- [[后端-安全与配置]]：INTERNAL_TOKEN、AI 密钥、SMTP 授权码的安全配置。

返回 [[总览与文件清单]]。

#MiLearn #后端 #逐行代码精讲 #service.py #Python