---
title: 后端-Python辅助服务
tags:
  - MiLearn
  - 后端
  - Python
aliases:
  - Python 辅助服务
  - service.py
---

# 后端：Python 辅助服务

> [!abstract] 本篇目标
> 理解 `server/service.py` 为什么存在、如何只接受本机 PHP 的调用、四个内部接口分别做什么、验证码/限流状态为什么保存在内存，以及如何调试它。

## 1. 为什么单独有一个 Python 服务

它只处理 PHP 不方便或不适合直接做的事：

1. **兼容旧密码哈希**：`scrypt$salt$hash`，与旧 Node 后端参数一致，迁移不要求用户重置密码。
2. **发邮件**：Python 标准库 `smtplib` + `ssl` 支持 SMTP over SSL 和 STARTTLS；PHP 侧不需要额外邮件库。
3. **跨 PHP worker 共享状态**：PHP 内置服务器有多个 worker，IP/用户限流和验证码校验状态放在单进程 Python 内存里，所有 worker 看到同一份计数。
4. **AI 上游代理**：把上游密钥和鉴权头留在服务端，只让 PHP 转发已登录用户的请求。

它**不读也不写** `server/data/milearn.json`，不保存用户数据；持久化全部由 PHP 负责。

## 2. 进程与网络边界

```mermaid
flowchart LR
    Client[浏览器] -- Cookie /api/ai/chat --> PHP[PHP :3000]
    PHP -- 127.0.0.1:3101 + X-MiLearn-Internal --> Py[Python service.py]
    Py --> SMTP[SMTP 邮箱]
    Py --> AI[AI 上游]
```

- 监听地址固定 `127.0.0.1`，端口来自 `PYTHON_SERVICE_PORT`（默认 3101）。
- 使用标准库 `ThreadingHTTPServer`，每个请求在独立线程处理，共享状态用 `threading.Lock` 保护。
- 只接受内部请求：一般 POST 请求必须带正确的 `X-MiLearn-Internal` 请求头；`/internal/health` 用于存活探测。
- 内部令牌取值与 PHP 一致：`INTERNAL_API_TOKEN` → `EMAIL_CODE_SECRET` → 本地默认回退值。部署时建议在 `server/.env` 显式设置一个随机长字符串。
- 启动时打印一句状态，不打印密钥或密码。

```text
MiLearn Python helper listening on http://127.0.0.1:3101 (email=configured, ai=configured)
```

这里只显示“是否已配置”的布尔状态，不显示任何配置值。

## 3. 内部接口一览

| 方法与路径 | 请求体（示意） | 返回 | 调用方 |
| --- | --- | --- | --- |
| `GET /internal/health` | 无 | `{"ok":true,"service":"milearn-python",...}` | PHP 健康检查/启动探活 |
| `POST /internal/rate-limit` | `{key, limit, windowMs}` | `{allowed: boolean}` | PHP 发验证码、登录等 |
| `POST /internal/password/hash` | `{password}` | `{hash: "scrypt$..."}` | PHP 注册/重置密码 |
| `POST /internal/password/verify` | `{password, hash}` | `{valid: boolean}` | PHP 登录 |
| `POST /internal/email-code/send` | `{email, purpose}` | `{expiresIn, cooldown}` | PHP `/api/auth/email-code` |
| `POST /internal/email-code/verify` | `{email, purpose, code}` | `{ok: true}` 或错误 | PHP 注册/重置密码 |
| `POST /internal/ai/chat` | 原始 Chat Completions JSON | 上游状态码/body 透传 | PHP `/api/ai/chat` |

## 4. 兼容的密码哈希

### 4.1 生成

```python
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    return f"scrypt${salt.hex()}${derived.hex()}"
```

- 随机 16 字节盐（`secrets.token_bytes`，不是普通随机数）。
- 参数 `n=16384, r=8, p=1, dklen=64` 与旧 Node 实现一致。
- 输出格式 `scrypt$<盐十六进制>$<派生密钥十六进制>`。
- 不同密码/每次都加盐，数据库泄露也不能直接用彩虹表反推。

### 4.2 校验

- 解析 hash 的 `$` 分段，检查前缀 `scrypt`、盐和 hash 是合法十六进制。
- 用同一盐和参数重新计算 `hashlib.scrypt`。
- 用 `hmac.compare_digest` 做恒定时间比较，减少计时侧信道。
- 格式不合法或任何异常都返回 `valid: false`，不把内部异常细节返回给前端。

> [!note] 为什么不在 PHP 里做 scrypt？
> 旧版 Node 的 scrypt 参数与格式需要兼容；Python 标准库的 `hashlib.scrypt` 可直接用相同参数实现。历史原因 + 兼容性让密码处理集中到 Python，并通过内部接口让 PHP 调用。

## 5. 邮箱验证码与 SMTP

### 5.1 内存状态

`email_codes` 字典按 `(email, purpose)` 保存验证码状态：

- 只保存验证码的 HMAC 摘要，不保存明文验证码；
- 使用 `EMAIL_CODE_SECRET` 作为 HMAC 密钥：`hmac.new(secret, f"{email}\n{purpose}\n{code}", sha256)`；
- 保存 `expiresAt`、`sentAt`、`attempts`。

重要性质：

- 验证码只在 Python 进程内存中；重启 Python 后未使用的验证码失效，用户重新获取即可。
- 同一时间一个 `(email, purpose)` 只有一个有效验证码；重新发送会替换旧码。
- 默认有效期 600 秒（`EMAIL_CODE_TTL_SECONDS`），发送冷却 60 秒（`EMAIL_CODE_COOLDOWN_SECONDS`），最多错误 5 次（`EMAIL_CODE_MAX_ATTEMPTS`）。

### 5.2 发送 `handle_send_email_code`

1. 校验邮箱地址：去空格、转小写、长度合理、格式正确；purpose 只能是 `register` 或 `reset`。
2. 同一邮箱冷却检查：若上次发送时间在冷却期内返回 `429 rate_limited` 或相应的 `cooldown` 错误信息（PHP 也会把它转成用户提示）。
3. 生成 6 位数字验证码（`secrets.randbelow(1000000)` 补零到 6 位）。
4. 调用 `send_verification_email` 发送邮件；只有发送成功才写入/替换内存状态（避免发信失败但用户被冷却）。
5. 返回 `{expiresIn, cooldown}`。

### 5.3 SMTP 配置行为

- `SMTP_HOST`、`SMTP_USER`、`SMTP_PASS`、`MAIL_FROM` 齐全才算配置了邮箱。
- `SMTP_SECURE=1`（默认）：`smtplib.SMTP_SSL`，常用 465 端口。
- `SMTP_SECURE=0`：普通 `SMTP` 后尝试 `starttls()`，常用 587 端口。
- 设置超时（避免 SMTP 卡死占用线程）。
- 邮件正文包含验证码、用途说明和有效期；不包含密码或密钥。
- 发信失败只记录错误类型，不打印 `SMTP_PASS`、完整服务器响应中可能包含的凭据或用户敏感信息。

> [!warning] 不要把授权码当登录密码
> `SMTP_PASS` 是邮箱服务商生成的 SMTP 授权码。若它出现在聊天、截图、日志或 Git 历史中，应立即去邮箱后台重置授权码，更新服务器 `.env` 并重启后端。

### 5.4 校验 `handle_verify_email_code`

1. 规范化邮箱和 purpose，校验验证码格式（通常是 6 位数字）。
2. 查找状态：不存在或已过期返回失败并清理。
3. 若连续错误达到最大次数，拒绝并删除该验证码，需要重新获取。
4. 用 HMAC 和 `hmac.compare_digest` 比较；错误则增加计数并返回失败。
5. 成功则删除验证码状态（一次性使用），返回成功。

## 6. 共享限流 `rate_limit`

PHP 多个 worker 共用一个 Python 限流函数：

```python
def rate_limit(key: str, limit: int, window_ms: int) -> bool:
    now = time.time() * 1000
    with state_lock:
        bucket = rate_buckets.get(key)
        if bucket is None or bucket["resetAt"] <= now:
            bucket = {"count": 0.0, "resetAt": now + window_ms}
            rate_buckets[key] = bucket
        bucket["count"] += 1
        # 避免无限增长：条目超过 5000 时清理过期桶
        ...
        return bucket["count"] <= limit
```

使用场景：

- 发验证码：按客户端 IP，15 分钟 12 次（PHP 层）以及按邮箱的冷却（Python 层）。
- 登录/注册/重置密码：PHP 通过 `/internal/rate-limit` 共享计数，防止多 worker 绕过单进程限流。
- AI：Python 按 `ai:<user_id>` 每分钟 40 次。

注意：

- 限流状态在内存中，Python 重启后清零；这是个人应用可接受的简单方案。
- 获取真实客户端 IP 会考虑代理头（如 `X-Forwarded-For`）；部署在 Cloudflare/反向代理后需要确保代理正确设置头，避免所有用户被识别为同一个 IP 或可被伪造头绕过。

## 7. AI 上游代理 `handle_ai_chat`

### 7.1 输入与校验

PHP 把原始请求体交给 Python，并外加 `X-MiLearn-User`：

1. 检查内部令牌（服务入口统一做）。
2. `user_id` 非空，否则 401 `unauthorized`。
3. 限流：`ai:<user_id>` 40 次/分钟。
4. `AI_UPSTREAM_URL` 非空，否则 503 `ai_not_configured`。
5. JSON 解析请求体，校验 `messages` 是 1~100 条数组，每条 role 属于 `system/user/assistant`，content 是字符串或内容块数组。
6. 规范化 `temperature`（0~2，默认 0.6）和 `max_tokens`（1~4096，默认 1400）。
7. 使用 `AI_MODEL` 覆盖请求中的 `model`（服务端决定实际模型）。
8. 可选的 `stream` 等字段如何处理以源码为准；当前前端固定 `stream: false`。

### 7.2 调用上游

- 构造请求体（JSON 编码），设置 `Content-Type: application/json`、`Accept: application/json`、`User-Agent`。
- 只有当对应环境变量非空时才添加：
  - `AI_API_KEY` → `Authorization: Bearer <key>`
  - `AI_SECRET_HEADER` / `AI_SECRET_VALUE` → 自定义鉴权头（例如某些网关使用 `X-MiLearn-Secret`）
- 使用 `urllib.request.urlopen(request, timeout=AI_TIMEOUT_MS/1000)`。
- 成功：读取状态码、响应体与 Content-Type，原样返回。
- HTTPError：读取上游错误体（限制长度），返回对应状态码和 `ai_upstream_error`（不再透传敏感响应头）。
- 超时：504 `ai_timeout`；连接失败：502 `ai_network_error`。
- 任何日志只记录状态/错误类别，不打印请求头、密钥、完整用户消息或图片内容。

> [!warning] 不要把 Python 3101 端口暴露公网
> Python 服务依赖内部令牌，但最佳实践仍是只绑定 `127.0.0.1`，由 PHP 作为唯一公共入口。反向代理和 Cloudflare Tunnel 都只指向 PHP 的 3000 端口。

## 8. 启动、探活与日志

`server/start.sh` 的执行顺序：

1. 找到 `python3`（或 `python`）和 `php`；缺失则提示并退出。
2. 读取 `server/.env` 或环境变量决定 `PYTHON_SERVICE_PORT`、`PHP_CLI_SERVER_WORKERS` 等。
3. 创建并收紧 `server/data` 权限。
4. 后台启动 `python3 server/service.py`，保存 PID。
5. 循环最多 5 秒（50 × 0.1s）用 PHP `fsockopen("127.0.0.1", $port)` 探活；失败则清理退出。
6. 启动 PHP 内置服务器；循环监控两个 PID，任一退出时清理另一个并退出。

查看 Python 状态：

```bash
# 看启动日志
tail -n 50 milearn.log

# 健康接口（通过 PHP）
curl -s http://127.0.0.1:3000/api/health
```

如果 `pythonService` 为 `false`：

- 确认 `python3 --version`；
- 执行 `npm run check:server` 或 `python3 -m py_compile server/service.py` 检查语法；
- 确认 `.env` 中 `PYTHON_SERVICE_PORT` 和 `PYTHON_SERVICE_URL` 一致；
- 检查 3101 端口是否被占用：`ss -ltnp | grep 3101` 或 `lsof -i :3101`。

## 9. 动手练习与自测

> [!example] 练习 1：读懂密码哈希格式
> 假设数据库里保存 `scrypt$abcd1234$ef5678...`，盐和派生密钥分别是什么？如果两个用户密码相同，他们的哈希会相同吗？

> [!success]- 参考答案
> 第一个 `$` 后到第二个 `$` 前是盐（十六进制字符串，例如 `abcd1234`），第二个 `$` 后是派生密钥。每次注册都会生成随机盐，即使密码相同，盐不同导致派生密钥不同，所以哈希也不同。

> [!example] 练习 2：验证码为什么不能用重启前收到的码？
> 解释 `email_codes` 保存在哪里，以及这对部署和调试意味着什么。

> [!success]- 参考答案
> 它保存在 Python 进程内存中，不写磁盘。因此重启后端（包括运行 `start.sh`）后，未使用的验证码失效；限流计数也会清零。测试时若重启过服务需要重新获取验证码。

> [!question]- 为什么 Python 不直接把用户数据写入数据库，而要 PHP 写？
> 如果两个进程同时读写同一个 JSON 文件，需要跨进程锁和统一格式逻辑；把持久化集中在 PHP 的 `db_mutate`（单锁）里，边界清晰、迁移风险更小。Python 只做无状态或有短期内存状态的辅助计算。

> [!question]- 邮箱发信失败时为什么不在内存里留下验证码状态？
> 否则用户没收到邮件，却进入冷却期无法立刻重试；发送成功后再记录更符合预期。同时应给用户清晰错误提示，不暴露 SMTP 凭据细节。

## 10. 相关笔记

- [[项目架构总览]]
- [[核心-账户与登录流程]]
- [[核心-Zomi助手与AI调用]]
- [[后端-PHP公共接口]]
- [[后端-安全与配置]]
- [[测试与排错指南]]

返回 [[学习地图]]。

#MiLearn #后端 #Python
