---
title: 后端-PHP公共接口
tags:
  - MiLearn
  - 后端
  - PHP
  - API
aliases:
  - PHP 后端
  - 公共接口
---

# 后端：PHP 公共接口

> [!abstract] 本篇目标
> 看懂 `server/router.php` 与 `server/lib.php` 的分工、公开 API 一览、请求如何鉴权、统一响应与错误格式，以及如何用 curl 验证接口。

## 1. PHP 层负责什么

```mermaid
flowchart LR
    Req[浏览器请求] --> Start[router.php]
    Start -->|非 /api/| Static[serve_static: dist/ 静态文件]
    Start -->|/api/*| Route[路由分发]
    Route --> Handlers[handle_* 处理函数]
    Handlers --> Lib[lib.php 工具函数]
    Lib --> DB[(milearn.json + flock)]
    Lib --> Files[(data/files/)]
    Lib --> Py[Python /internal/*]
```

| 文件 | 主要内容 |
| --- | --- |
| `server/router.php` | 错误显示关闭、MIME 表、静态文件服务、CORS、API 路由分发、各 `handle_*` 公开接口处理函数、统一异常捕获 |
| `server/lib.php` | `ApiException`、`InternalServiceException`、配置读取、响应/错误输出、请求体解析、输入校验、Cookie 会话、JSON 数据库与锁、资料文件、精选知识库、内部 HTTP 客户端 |

PHP 代码没有使用 Composer 框架，只依赖 PHP 8.1+ 标准函数；没有 `mbstring`/`intl`/`curl` 扩展时有回退实现（例如自己解析 HTTP 响应、全角字符转换、UTF-8 截断）。

## 2. 启动与配置读取

`server/start.sh` 在项目根目录执行：

```bash
php -d memory_limit=96M \
  -d post_max_size=40M \
  -d upload_max_filesize=40M \
  -d max_execution_time=180 \
  -d allow_url_fopen=1 \
  -d display_errors=0 \
  -S "${HOST}:${PORT}" \
  -t "$ROOT/dist" \
  "$ROOT/server/router.php"
```

- `router.php` 对所有请求都是入口（即使访问 `/` 也会先经过它）。
- `ini_set('display_errors', '0')`：错误不回显给浏览器，写入 PHP 日志，避免泄露内部路径/配置。
- `app_config()` 读取配置并缓存。`load_env_file` 只在操作系统环境变量中不存在该键时才使用 `server/.env` 的值，因此：
  - 显式 `export KEY=value` 环境变量优先于 `.env`；
  - 未设置时从 `server/.env` 读取。
- 配置中有布尔、整数和枚举规范化：端口范围夹取、`ALLOW_REGISTRATION`、`COOKIE_SECURE`（`auto`/`1`/`0`）、`COOKIE_SAMESITE`（`lax`/`strict`/`none`）、`CORS_ORIGINS` 列表等。

常用配置变量（不要写真实值到笔记）：`PORT`、`HOST`、`PHP_CLI_SERVER_WORKERS`、`PYTHON_SERVICE_PORT`、`PYTHON_SERVICE_URL`、`INTERNAL_API_TOKEN`、`EMAIL_CODE_SECRET`、`DATA_DIR`、`DIST_DIR`、`ALLOW_REGISTRATION`、`SESSION_DAYS`、`COOKIE_SECURE`、`COOKIE_SAMESITE`、`CORS_ORIGINS`、`AI_*`、`SMTP_*`、`EMAIL_CODE_*`。

## 3. 静态文件服务 `serve_static`

- 只允许 `GET`/`HEAD`，其他方法返回 405。
- 请求路径 `/` 映射到 `dist/index.html`。
- 防目录穿越：解析真实路径，确保目标位于 `dist` 目录内。
- 按扩展名设置 MIME：html、js、css、json、svg、png、jpg、webp、woff2、wasm 等。
- 给 HTML/JSON 等响应设置 `Cache-Control: no-cache`，带哈希的静态资源可以使用长期缓存。
- 找不到文件返回 404 纯文本；由于前端是 hash 路由，不需要服务器把未知路径重写到 `index.html`。

> [!note] `server/data`、`server/.env` 不在 `dist/` 下，也不会被静态服务暴露。

## 4. 公开 API 路由一览

`router.php` 的 `route_api($pathname, $method, $config)` 按顺序匹配：

| 方法与路径 | 登录 | 作用 | 主要处理函数 |
| --- | --- | --- | --- |
| `GET /api/health` | 否 | 健康检查（不泄露密钥） | `handle_health` |
| `POST /api/auth/email-code` | 否 | 发送注册/重置密码 6 位邮箱验证码 | `handle_send_email_code` |
| `POST /api/auth/register` | 否 | 验证码注册（自动登录） | `handle_register` |
| `POST /api/auth/login` | 否 | 邮箱 + 密码登录 | `handle_login` |
| `POST /api/auth/password-reset` | 否 | 验证码重置密码（自动登录） | `handle_password_reset` |
| `POST /api/auth/logout` | 否/有会话均可 | 注销当前会话并清除 Cookie | `handle_logout` |
| `GET /api/auth/me` | 否 | 返回当前用户或 `user: null` | `handle_me` |
| `GET /api/data` | **是** | 读取当前用户云快照、revision、updatedAt | `handle_get_data` |
| `PUT /api/data` | **是** | 保存快照，更新精选库，清理孤儿文件 | `handle_put_data` |
| `GET /api/files` | **是** | 列出当前用户云端资料文件 | `handle_list_files` |
| `GET /api/files/{id}` | **是** | 下载资料文件本体 | `handle_get_file` |
| `PUT /api/files/{id}` | **是** | 上传/覆盖资料文件 | `handle_put_file` |
| `DELETE /api/files/{id}` | **是** | 删除资料文件 | `handle_delete_file` |
| `GET /api/library` | **是** | 查询精选知识库 | `handle_library` |
| `POST /api/ai/chat` 或 `/api/ai/chat/completions` | **是** | 默认 AI 的服务端代理 | `handle_ai` |
| `OPTIONS /api/*` | 否 | CORS 预检，返回 204 | — |

未匹配的 `/api/*` 返回 `404` 和错误码 `not_found`；非 API 路径走静态文件或 404。

### 4.1 路由处理流程

```php
// 简化后的流程
$pathname = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if (str_starts_with($pathname, '/api/')) {
    route_api($pathname, $method, $config);
    return;
}
serve_static($pathname, $method, $config);
```

`route_api` 开头处理 `OPTIONS`；公开路由在前；到 `/api/library` 等受保护路由前，统一从 Cookie 查找当前会话用户：

```php
$user = current_user($config); // 无有效会话时抛出 401
```

> [!note] `/api/auth/me` 为什么在路由里特殊对待？
> 它不抛出 401，而是返回 `200 {\"user\": null}`，用于前端启动时探测会话；只有真正的受保护业务接口才返回 401。

## 5. 请求与响应约定

### 5.1 请求体

`read_json_body(int $maxBytes = MAX_JSON_BYTES)`：

1. 检查 `Content-Length`，超过上限抛 `413 request_too_large`。
2. 读取 `php://input`，超过上限同样拒绝。
3. `json_decode(..., true)`；不是对象/数组或 JSON 错误抛 `400 invalid_json`。
4. 返回数组。

发送验证码/登录等小接口用较小的上限（`MAX_SMALL_BYTES = 64 KB`），快照用 32 MB，AI 用 24 MB，文件上传另走原始字节读取（30 MB）。

### 5.2 成功响应

`send_json($status, $data)`：

- 状态码默认为 200/201 等；
- `Content-Type: application/json; charset=utf-8`；
- `Cache-Control: no-store`；
- `X-Content-Type-Options: nosniff`；
- 可选的 CORS 头由 `apply_cors` 添加。

### 5.3 错误响应

所有 API 错误统一为：

```json
{
  "error": {
    "message": "面向用户的中文说明",
    "code": "machine_readable_code"
  }
}
```

`ApiException` 携带 HTTP 状态码、消息和错误码，在 `router.php` 最外层 `try/catch` 中转成 `send_error`：

```php
try {
    route_api($pathname, $method, $config);
} catch (ApiException $error) {
    send_error($error->status, $error->getMessage(), $error->errorCode);
} catch (InternalServiceException $error) {
    send_error(502, '后端辅助服务暂时不可用，请稍后再试', 'internal_service_unavailable');
} catch (Throwable $error) {
    error_log('MiLearn public API error: ' . get_class($error) . ': ' . $error->getMessage());
    send_error(500, '服务器内部错误', 'internal_error');
}
```

常见错误码：

| 错误码 | 状态码 | 场景 |
| --- | --- | --- |
| `invalid_json` | 400 | 请求体不是合法 JSON |
| `invalid_email` / `invalid_code` / `invalid_display_name` | 400 | 输入不合法 |
| `invalid_credentials` | 401 | 登录邮箱或密码错误（统一提示） |
| `unauthorized` | 401 | 未登录或会话过期 |
| `display_name_exists` | 409 | 昵称已被占用（忽略大小写/首尾空格后比较） |
| `rate_limited` | 429 | 验证码、登录或 AI 过于频繁 |
| `file_too_large` / `request_too_large` | 413 | 文件或请求体超过限制 |
| `internal_service_unavailable` | 502 | PHP 无法连接/调用 Python 辅助服务 |
| `ai_upstream_error` / `ai_timeout` | 上游/504/502 | AI 上游失败或超时 |
| `not_found` | 404 | 路由、文件不存在 |
| `method_not_allowed` | 405 | 方法不支持 |
| `invalid_snapshot` | 400 | 快照格式不对 |
| `invalid_subject` | 400 | 精选库学科筛选不合法 |

> [!warning] 不要给用户返回内部异常细节
> PHP 内部错误只记录到服务器日志，响应是通用 `内部错误`；数据库路径、PHP 堆栈、SMTP 密码等都不应该出现在 API 响应里。

## 6. 鉴权与会话

### 6.1 Cookie

- 名称：`milearn_session`。
- 原始随机 token 只存在用户浏览器 Cookie 里；`Set-Cookie` 带 `HttpOnly`。
- 属性：
  - `Path=/`
  - `Max-Age` 由 `SESSION_DAYS`（默认 30 天）计算
  - `SameSite` 由 `COOKIE_SAMESITE` 决定，默认 `Lax`
  - `Secure`：`COOKIE_SECURE=auto` 时根据请求的 `X-Forwarded-Proto` 是否为 `https` 判断；`1` 强制；`0` 关闭（仅本地 HTTP 开发）
- 登录/注册/重置密码会 `Set-Cookie` 新 token；退出会清空 Cookie。

### 6.2 会话验证

`current_user($config)`：

1. 从 `$_COOKIE[COOKIE_NAME]` 取 token；没有就返回 `null`（受保护路由随后抛 401）。
2. 在数据库写锁/读锁中查 `sessions` 表，匹配 `hash_token($token)`。
3. 检查 `expiresAt > now`；过期视为无效并可在后续清理中删除。
4. 找到对应 `userId` 后从 `users` 找用户，返回用户记录内部结构（不会把密码哈希发给前端）。

### 6.3 密码处理交给 Python

PHP 不直接实现 scrypt：

- 注册/重置密码：`internal_password_hash($password)` → Python `/internal/password/hash` → 保存返回的 `scrypt$salt$hash`。
- 登录：`internal_password_verify($password, $storedHash)` → Python `/internal/password/verify`。

Python 使用与旧 Node 版本兼容的参数 `hashlib.scrypt(n=16384, r=8, p=1, dklen=64)` 和相同格式，所以迁移后老账号密码仍可登录。

## 7. 几个重要处理函数

### 7.1 `handle_get_data` 与 `handle_put_data`

`GET /api/data` 只返回当前 `$user['id']` 对应记录，默认不返回其他用户数据。`PUT` 关键步骤：

1. 读取 JSON（最大 32 MB）。
2. 校验 `snapshot.app === 'MiLearn'`，`materials` 缺省/null/数组合法。
3. `normalize_snapshot_objects($snapshot)`：修复空 `settings` 和 `exams[].subjects` 为对象。
4. `db_mutate` 写锁内保存快照、`revision = prev + 1`、更新时间、调用 `sync_library_from_snapshot`。
5. 锁外调用 `prune_user_files` 清理不再被引用的资料文件。
6. 返回 `{revision, updatedAt}`。

### 7.2 账号接口要点

- **发验证码** `handle_send_email_code`：先检查 `email_configured`、IP 限流（15 分钟 12 次），再验证请求体与 purpose（`register`/`reset`），最后调用 Python `/internal/email-code/send`。对于 `reset`，无论邮箱是否存在都返回成功响应，避免枚举账号。
- **注册** `handle_register`：检查允许注册 → 验证邮箱/昵称/密码 → 调 Python 校验验证码 → 用 `display_name_exists` 查昵称全局唯一（`normalize_display_name` 折叠空白 + 转小写后比较）→ 调 Python `/internal/password/hash` 生成 scrypt 哈希 → 在写锁内再次检查唯一性并创建用户和会话。
- **登录** `handle_login`：IP 限流 → 查找用户 → 验证密码（用户不存在也走失败逻辑，统一 `invalid_credentials`）→ 创建会话。
- **重置密码** `handle_password_reset`：验证码校验 → 更新密码哈希 → 删除该用户所有旧会话 → 创建新会话。
- **退出** `handle_logout`：若有当前会话则从 `sessions` 删除并清 Cookie。

### 7.3 资料文件处理

- `GET /api/files`：读取用户目录，过滤合法 ID（`safe_material_id`），返回 `{files: [{id, size, updatedAt}]}`。
- `PUT /api/files/{id}`：校验 ID、用户目录；限制 `MAX_FILE_BYTES`；原始体读取（`php://input`）；临时文件 + `rename` 原子写入，权限 0600。
- `GET /api/files/{id}`：用户目录下文件存在则返回字节流；`Cache-Control: private, no-store`、`nosniff`。
- `DELETE /api/files/{id}`：删除文件（不存在也按幂等返回或 404，具体看实现）。
- 路径拼接始终基于 `files_dir/<userId>/`，并校验 ID 正则，防止 `../`。

### 7.4 精选知识库

`GET /api/library`：

- 鉴权；
- 读取查询参数 `subject`、`q`、`limit`；
- 非法学科抛 `400 invalid_subject`；
- 调用 `list_library($db, ...)`，返回 `{items, total}`。

合并发生在 `PUT /api/data` 内，不在单独接口里；这样共享状态始终跟随用户最新快照。

### 7.5 AI 代理 `handle_ai`

- 必须已登录（在受保护路由组）。
- 要求请求体 `Content-Type` 包含 `application/json`，否则 `415`。
- 读取原始请求体（最大 24 MB），不解析其业务结构，直接 `internal_request('POST', '/internal/ai/chat', $rawBody, ..., 'application/json', 130.0)`。
- 添加 `X-MiLearn-User` 和内部令牌（由 `internal_request` 自动加 `X-MiLearn-Internal`）。
- 将 Python 返回的状态码、Content-Type 和 body 透传给前端；`Cache-Control: no-store`。

> [!important] PHP 不保存 AI 上游密钥
> 浏览器 → PHP → Python → AI 上游。密钥只在 Python 读取的 `.env` 中；PHP 不需要知道 `AI_API_KEY` 的具体值（只读取 `AI_UPSTREAM_URL` 是否存在来决定健康检查的 `aiConfigured` 布尔值）。

## 8. 用 curl 做接口验证

以下命令只使用占位符，不需要也不应该填写真实账号密码到笔记。

```bash
# 健康检查
curl -s http://127.0.0.1:3000/api/health

# 未登录开启登录态检查：预期 200 {"user":null}
curl -s http://127.0.0.1:3000/api/auth/me

# 未登录访问受保护接口：预期 401 unauthorized
curl -s -i http://127.0.0.1:3000/api/library

# 未登录请求 AI：预期 401 unauthorized
curl -s -i -X POST http://127.0.0.1:3000/api/ai/chat \
  -H 'Content-Type: application/json' \
  -d '{"model":"test","messages":[{"role":"user","content":"hi"}]}'

# 无效验证码请求：预期 400 invalid_email
curl -s -i -X POST http://127.0.0.1:3000/api/auth/email-code \
  -H 'Content-Type: application/json' \
  -d '{"email":"not-an-email","purpose":"register"}'
```

登录测试时可以把 Cookie 保存到临时文件（不要提交或分享）：

```bash
curl -s -c /tmp/milearn-cookies.txt -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"<测试邮箱>","password":"<测试密码>"}'

curl -s -b /tmp/milearn-cookies.txt http://127.0.0.1:3000/api/data
```

## 9. 动手练习与自测

> [!example] 练习 1：找到所有受保护的接口
> 打开 `server/router.php`，找到统一鉴权的那一行，列出它之后自动受保护的路由。为什么 `/api/auth/me` 在它前面？

> [!success]- 参考答案
> 受保护路由包括 `/api/library`、`/api/data`（GET/PUT）、`/api/files` 及 `/api/files/{id}`（GET/PUT/DELETE）、`/api/ai/chat` 和 `/api/ai/chat/completions`。`/api/auth/me` 需要返回“未登录 null”而不是 401，所以放在统一鉴权之前并且自身可选地读取当前用户。

> [!example] 练习 2：不要看答案，设计一个 404 测试
> 用 curl 访问一个不存在的 `/api/xxx`，预测状态码和响应体，然后实际验证。

> [!success]- 参考结果
> 状态码 `404`，响应体类似 `{"error":{"message":"接口不存在","code":"not_found"}}`（消息文案以实际代码为准，但结构固定是 `error.message` 和 `error.code`）。

> [!question]- 为什么文件上传接口和普通 JSON 接口不共用 `read_json_body`？
> 文件是原始二进制（图片/PDF），不能按 JSON 文本解析；直接读 `php://input` 并写入文件更合适，也能单独控制字节上限和原子写入。

## 10. 相关笔记

- [[项目架构总览]]
- [[核心-账户与登录流程]]
- [[后端-Python辅助服务]]
- [[后端-数据结构与持久化]]
- [[后端-安全与配置]]
- [[测试与排错指南]]

返回 [[学习地图]]。

#MiLearn #后端 #PHP
