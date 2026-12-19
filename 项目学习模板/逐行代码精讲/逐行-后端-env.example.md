---
title: 逐行代码精讲 - server/.env.example
tags:
  - MiLearn
  - 后端
  - 逐行代码精讲
aliases:
  - .env.example 逐行
---

# 逐行代码精讲 - server/.env.example

> [!abstract] 本篇目标
> 把 `server/.env.example` 的每一行都讲清楚：这是后端的**环境变量模板**。部署时需要复制为 `server/.env` 并按需修改。`.env` 本身已在 `.gitignore` 中，**绝对不要提交到 Git**，因为其中包含 SMTP 授权码、AI 密钥等敏感信息。

## 1. 文件定位

路径：`server/.env.example`

## 2. 完整源码与逐行讲解

```bash
# MiLearn backend configuration
# Copy this file to server/.env and edit the values.
# Do not commit server/.env.
```

- 注释说明：这是配置模板，复制为 `server/.env` 编辑，不要提交 `.env` 到 Git。

```bash
# HTTP server (PHP public backend)
PORT=3000
HOST=0.0.0.0
# PHP built-in server worker count; keeps slow AI calls from blocking other requests.
PHP_CLI_SERVER_WORKERS=4
```

- `PORT`：PHP 公共后端监听端口，默认 3000。
- `HOST`：监听地址，默认 `0.0.0.0`（所有网卡）。VPS 用 Nginx 反向代理时建议改为 `127.0.0.1`，只接受本地连接。
- `PHP_CLI_SERVER_WORKERS`：PHP 内置服务器 worker 数量，默认 4。多 worker 可避免较慢的 AI 请求阻塞其他请求。

```bash
# Loopback Python helper service ...
PYTHON_SERVICE_PORT=3101
# Optional shared secret between PHP and Python. If omitted, EMAIL_CODE_SECRET is used.
# INTERNAL_API_TOKEN=replace-with-another-long-random-value
```

- `PYTHON_SERVICE_PORT`：Python 辅助服务端口，默认 3101，只绑定 `127.0.0.1`。
- `INTERNAL_API_TOKEN`：PHP 与 Python 之间的内部认证令牌，可选。未填时使用 `EMAIL_CODE_SECRET`，两者都没有时使用本地默认值 `milearn-local-internal`。生产环境建议改成一个长随机字符串。

```bash
# Where users, snapshots and material files are stored.
# Relative paths are resolved from the project root.
# DATA_DIR=./server/data
```

- `DATA_DIR`：数据目录，默认 `server/data`（相对路径按项目根目录解析）。VPS 部署时建议改为绝对路径如 `/var/lib/milearn`。

```bash
# Frontend build directory
# DIST_DIR=./dist
```

- `DIST_DIR`：前端构建目录，默认项目根目录的 `dist`。

```bash
# How long a login stays valid (days)
SESSION_DAYS=30
```

- `SESSION_DAYS`：登录会话有效期，默认 30 天。

```bash
# Set to 0 to close public registration after creating your account.
ALLOW_REGISTRATION=1
```

- `ALLOW_REGISTRATION`：`1` 开放公开注册，`0` 关闭注册（仅保留已有账号）。上线后建议改为 `0`。

```bash
# Cookie policy. Use "auto" behind Cloudflare Tunnel/Nginx so HTTPS gets Secure.
# For a frontend and API on different sites, set COOKIE_SAMESITE=none and use HTTPS.
COOKIE_SECURE=auto
COOKIE_SAMESITE=lax
```

- `COOKIE_SECURE`：`auto` 会根据 `X-Forwarded-Proto` 判断是否 HTTPS，从而决定 Cookie 是否加 Secure 标志；也可设为 `1`（始终 HTTPS）或 `0`（始终 HTTP）。
- `COOKIE_SAMESITE`：同源部署用 `lax`；前后端不同站点且使用 HTTPS 时用 `none`（此时必须 `COOKIE_SECURE=1`）。

```bash
# Optional: allow browser clients from another origin (comma separated).
# CORS_ORIGINS=https://milearn.example.com,https://localhost
```

- `CORS_ORIGINS`：允许跨域的前端来源，逗号分隔。同源部署不用填。前后端分开部署时需要填写前端域名，并配合 `COOKIE_SAMESITE=none`、`COOKIE_SECURE=1`。

```bash
# --- AI upstream -------------------------------------------------
AI_UPSTREAM_URL=https://project-ai.cc.cd
AI_MODEL=agnes-3.0-flash
AI_API_KEY=
AI_TIMEOUT_MS=120000
```

- `AI_UPSTREAM_URL`：AI 上游完整地址，默认 `https://project-ai.cc.cd`（MiLearn 默认 AI 上游）。
- `AI_MODEL`：服务端实际使用的模型，默认 `agnes-3.0-flash`。前端设置的模型名仅为显示，真正调用用这个。
- `AI_API_KEY`：上游 Bearer Key，不需要可留空。
- `AI_TIMEOUT_MS`：AI 超时毫秒数，默认 120000（2 分钟）。

```bash
# The current Cloudflare-side project expects this shared header.
# Change it if your gateway uses a different header/value.
AI_SECRET_HEADER=X-MiLearn-Secret
AI_SECRET_VALUE=milearn-secret-2024
```

- `AI_SECRET_HEADER` / `AI_SECRET_VALUE`：上游额外鉴权头，当前 Cloudflare 端使用 `X-MiLearn-Secret`。如果你的网关用不同的头/值，在这里修改。

```bash
# --- Email verification and password reset ------------------------
# NetEase (163/126/yeah.net) SMTP over SSL. Use the SMTP authorization
# code from the mailbox settings, not the normal login password.
# The sender must normally be the same address as SMTP_USER.
SMTP_HOST=smtp.163.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=your-account@163.com
SMTP_PASS=your-netease-authorization-code
MAIL_FROM=your-account@163.com
```

- 邮箱配置（用于注册验证码和找回密码）：
  - `SMTP_HOST`：SMTP 服务器，163 用 `smtp.163.com`，126 用 `smtp.126.com`。
  - `SMTP_PORT`：SSL 默认 `465`，STARTTLS 通常 `587`。
  - `SMTP_SECURE`：`1` 使用 465 SSL；`0` 使用 587 STARTTLS。
  - `SMTP_USER`：完整发件邮箱地址，例如 `name@163.com`。
  - `SMTP_PASS`：网易邮箱设置中生成的 **SMTP 授权码**，不是登录密码。
  - `MAIL_FROM`：发件地址，通常与 `SMTP_USER` 相同。

```bash
# Signs the 6-digit email codes. Generate a long random value and keep it
# private; changing it invalidates codes that have not been used yet.
EMAIL_CODE_SECRET=replace-with-a-long-random-value
EMAIL_CODE_TTL_SECONDS=600
EMAIL_CODE_COOLDOWN_SECONDS=60
EMAIL_CODE_MAX_ATTEMPTS=5
```

- 验证码配置：
  - `EMAIL_CODE_SECRET`：验证码签名密钥，也作为未设置 `INTERNAL_API_TOKEN` 时的内部令牌。建议生成长随机字符串，更改后未使用的验证码会失效。
  - `EMAIL_CODE_TTL_SECONDS`：验证码有效期，默认 600 秒（10 分钟）。
  - `EMAIL_CODE_COOLDOWN_SECONDS`：同一邮箱重新获取验证码的间隔，默认 60 秒。
  - `EMAIL_CODE_MAX_ATTEMPTS`：同一验证码允许的错误次数，默认 5 次。

---

## 3. 部署时的修改建议

| 场景 | 需要修改的项 |
|---|---|
| 本机试跑 | 至少确认 `AI_UPSTREAM_URL`；需要注册/找回密码时配置 SMTP |
| VPS + Nginx | `HOST=127.0.0.1`、`DATA_DIR=/var/lib/milearn`、`COOKIE_SECURE=auto` |
| 前后端不同域 | `CORS_ORIGINS=https://前端域名`、`COOKIE_SAMESITE=none`、`COOKIE_SECURE=1` |
| 关闭注册 | `ALLOW_REGISTRATION=0` |

---

## 4. 动手练习

> [!example] 练习 1：复制并配置 .env
> ```bash
> cp server/.env.example server/.env
> # 用文本编辑器打开 server/.env，修改 SMTP_USER / SMTP_PASS（如需邮件功能）
> # 修改 AI_UPSTREAM_URL / AI_MODEL（如需更换 AI 上游）
> ```
>
> [!success]- 预期结果
> `server/.env` 文件存在，且不在 Git 跟踪中（`.gitignore` 已忽略 `server/.env`）。

> [!warning] 安全底线
> `server/.env` 中的 `SMTP_PASS`、`EMAIL_CODE_SECRET`、`INTERNAL_API_TOKEN`、`AI_API_KEY` 都是敏感信息，**绝对不要**粘贴到聊天记录、截图、公开仓库或发给他人。如果不小心泄露，请立即在邮箱服务商重置 SMTP 授权码，并重新生成密钥。

---

## 5. 相关笔记

- [[逐行-后端-start.sh]]：启动脚本如何读取 `.env` 配置。
- [[逐行-后端-lib.php]]：`app_config()` 函数如何解析 `.env` 中的每个变量。
- [[后端-安全与配置]]：上线前的安全检查清单。
- [[DEPLOY_BACKEND.md]]：完整的后端部署指南。

返回 [[总览与文件清单]]。

#MiLearn #后端 #逐行代码精讲 #env #配置