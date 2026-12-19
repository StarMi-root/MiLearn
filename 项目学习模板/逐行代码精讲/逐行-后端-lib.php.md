---
title: 逐行代码精讲 - server/lib.php
tags:
  - MiLearn
  - 后端
  - 逐行代码精讲
aliases:
  - lib.php 逐行
---

# 逐行代码精讲 - server/lib.php

> [!abstract] 本篇目标
> 把 `server/lib.php` 的每一行都讲清楚：这是 MiLearn 的 **PHP 后端核心库**（约 1434 行），包含应用配置、JSON 数据库与文件锁、Cookie 会话、Python 辅助服务通信、精选知识库合并、资料文件管理等所有服务端基础设施。

## 1. 文件定位

路径：`server/lib.php`

被 `server/router.php` 通过 `require` 引入。不直接处理 HTTP 请求，而是提供 router.php 调用的所有工具函数。

## 2. 文件结构导览（按功能分段）

| 行号范围 | 功能模块 | 核心函数 |
|---|---|---|
| 13～79 | 环境变量加载 | `load_env_file`, `env_value` |
| 80～97 | 数值工具 | `clamp_number`, `normalize_same_site`, `resolve_app_path` |
| 116～243 | 应用配置 | `app_config()`（读取 .env，生成完整配置数组） |
| 245～275 | 时间工具 | `now_iso`, `now_ms`, `safe_library_iso`, `iso_from_timestamp`, `utf8_length`, `utf8_substr`, `strtolower_unicode` |
| 309～400 | 用户验证 | `normalize_email`, `normalize_display_name`, `validate_email_address`, `validate_password_value`, `normalize_code`, `public_user`, `display_name_exists`, `validate_registration`, `uuid_v4`, `base64url_encode` |
| 419～504 | HTTP 工具 | `request_method`, `request_header`, `request_path`, `request_query`, `client_ip`, `send_json`, `send_error`, `apply_cors`, `read_raw_body`, `read_json_body` |
| 569～689 | Cookie 与会话 | `parse_cookies`, `wants_secure_cookie`, `session_cookie_value`, `set_session_cookie`, `hash_token`, `cleanup_expired_sessions`, `create_session`, `find_session_user` |
| 695～830 | JSON 数据库与锁 | `default_db`, `ensure_data_dirs`, `open_db_lock`, `normalize_db`, `read_db_unlocked`, `db_encode`, `write_db_unlocked`, `db_read`, `db_mutate` |
| 836～948 | Python 内部请求 | `internal_request`, `internal_json`, `internal_expect_ok`, `rate_limit`, `python_hash_password`, `python_verify_password`, `python_verify_email_code`, `python_health` |
| 1021～1351 | 精选知识库 | `fullwidth_ascii_fallback`, `normalize_library_title`, `library_key`, `library_item_id`, `knowledge_quality_score`, `sanitize_shared_knowledge`, `is_better_contribution`, `refresh_library_item`, `library_author_names`, `public_library_item`, `sync_library_from_snapshot`, `list_library` |
| 1357～1394 | 资料文件 | `safe_material_id`, `prune_user_files`, `snapshot_material_ids` |
| 1396～1434 | 用户查找与快照规范化 | `find_user_index_by_email`, `find_user_by_email`, `normalize_snapshot_objects`, `snapshot_for_output` |

> [!note] 由于 lib.php 篇幅很大，本笔记按函数模块逐行讲解，建议和 [[逐行-后端-router.php]] 对照阅读。

---

## 3. 逐行代码讲解

### 3.1 环境变量与配置（第 13～243 行）

```php
const COOKIE_NAME = 'milearn_session';
const MAX_JSON_BYTES = 32 * 1024 * 1024;
const MAX_AI_BYTES = 24 * 1024 * 1024;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_SMALL_BYTES = 64 * 1024;
const LIBRARY_MAX_CONTENT_CHARS = 50000;
const LIBRARY_MAX_TITLE_CHARS = 200;
const LIBRARY_MIN_CONTENT_CHARS = 40;
const LIBRARY_MAX_ITEMS = 600;
const LIBRARY_SUBJECTS = [ 'chinese', 'math', ..., 'politics' ];
```

- 常量定义：Cookie 名、各类请求体大小限制（JSON 32MB、AI 24MB、文件 30MB、小请求 64KB）、精选库限制（内容 5 万字、标题 200 字、最少 40 字、最多 600 条）、精选库支持的 9 个学科 ID。

```php
final class ApiException extends RuntimeException { … }
final class InternalServiceException extends RuntimeException { … }
```

- 两个自定义异常类：`ApiException` 带 HTTP 状态码和错误码；`InternalServiceException` 表示 Python 辅助服务内部错误。

```php
function load_env_file(string $file): array { … }
function env_value(array $env, string $key, mixed $default = null): mixed { … }
```

- `load_env_file`：解析 `.env` 文件，支持引号包裹的值，不覆盖已有环境变量。
- `env_value`：从数组中获取键值，没有则返回默认值。

```php
function clamp_number(float|int|string|null $value, float|int $min, float|int $max): float|int { … }
function normalize_same_site(string $value): string { … }
function resolve_app_path(string $root, string $value): string { … }
```

- `clamp_number`：把数值限制在 [min, max] 范围内，非法则返回 min。
- `normalize_same_site`：SameSite Cookie 值规范化（strict/none/lax）。
- `resolve_app_path`：把相对路径解析为基于项目根目录的绝对路径。

```php
function app_config(): array { … }
```

**核心配置函数（约 116～243 行）**：读取 `server/.env`，生成完整配置数组，包含：
- 服务器：PORT（默认 3000）、HOST（默认 0.0.0.0）、PHP_CLI_SERVER_WORKERS（默认 4）
- 数据目录：DATA_DIR（默认 `server/data`）、DIST_DIR（默认 `dist`）
- 会话：SESSION_DAYS（默认 30 天）、COOKIE_SECURE（auto/1/0）、COOKIE_SAMESITE（lax/none/strict）、CORS_ORIGINS
- 邮箱：SMTP_HOST/PORT/SECURE/USER/PASS/MAIL_FROM、EMAIL_CONFIGURED
- 内部令牌：INTERNAL_API_TOKEN（默认用 EMAIL_CODE_SECRET 或本地默认值）
- Python 服务：PYTHON_SERVICE_PORT（3101）、PYTHON_SERVICE_URL
- AI：AI_TIMEOUT_MS（120 秒）、AI_UPSTREAM_URL（默认 `https://project-ai.cc.cd`）、AI_MODEL（默认 `agnes-3.0-flash`）、AI_API_KEY、AI_SECRET_HEADER/VALUE
- 邮箱验证码：EMAIL_CODE_SECRET、TTL（600 秒）、COOLDOWN（60 秒）、MAX_ATTEMPTS（5 次）
- 注册：ALLOW_REGISTRATION（默认 1 开放）

配置被 `static $config` 缓存，只解析一次。

---

### 3.2 时间与字符串工具（第 245～275 行）

```php
function now_iso(): string { … }
function now_ms(): int { … }
function safe_library_iso(mixed $value): string { … }
function iso_from_timestamp(int $timestamp): string { … }
function utf8_length(string $value): int { … }
function utf8_substr(string $value, int $start, ?int $length = null): string { … }
function strtolower_unicode(string $value): string { … }
```

- `now_iso()`：返回当前 UTC ISO 8601 时间（带毫秒，Z 结尾）。
- `now_ms()`：当前 Unix 毫秒时间戳。
- `safe_library_iso()`：把任意时间值转为安全的库时间格式，失败则返回当前时间。
- `utf8_length` / `utf8_substr`：多字节安全的字符串长度和截断（优先用 `mb_*` 函数，否则正则回退）。
- `strtolower_unicode`：Unicode 小写转换。

---

### 3.3 用户验证与注册工具（第 309～400 行）

```php
function normalize_email(mixed $value): string { … }
function normalize_display_name(mixed $value): string { … }
function validate_email_address(mixed $value): string { … }
function validate_password_value(mixed $value): string { … }
function normalize_code(mixed $value): string { … }
```

- 邮箱小写去空格、验证格式；密码长度 8–128 字符；验证码必须是 6 位数字。

```php
function public_user(array $user): array { … }
function display_name_exists(array $db, string $displayName, ?string $exceptUserId = null): bool { … }
function validate_registration(array $db, array $body): array { … }
```

- `public_user`：脱敏用户信息（只返回 id/email/displayName/createdAt，不含密码哈希）。
- `display_name_exists`：检查昵称是否已被其他用户占用（忽略大小写和多余空格，支持排除当前用户）。
- `validate_registration`：验证注册请求体，返回 [email, password, displayName]，昵称为空时用邮箱前缀或默认“同学”。

```php
function uuid_v4(): string { … }
function base64url_encode(string $value): string { … }
```

- 生成 UUID v4（用于用户 ID），Base64URL 编码（用于 Session Token）。

---

### 3.4 HTTP 工具（第 419～504 行）

```php
function request_method(): string { … }
function request_header(string $name): string { … }
function request_path(): string { … }
function request_query(): array { … }
function client_ip(): string { … }
```

- 从 `$_SERVER` 读取请求方法、头、路径、查询参数、客户端 IP（支持 `X-Forwarded-For`）。

```php
function send_json(int $status, mixed $payload): void { … }
function send_error(int $status, string $message, string $code = 'request_error'): void { … }
```

- `send_json`：设置状态码、Content-Type、Cache-Control: no-store，输出 JSON（Unicode 不转义，斜杠不转义）。
- `send_error`：标准错误格式 `{"error": {"message": ..., "code": ...}}`。

```php
function apply_cors(array $config): void { … }
function read_raw_body(int $maxBytes, …): string { … }
function read_json_body(int $maxBytes = MAX_JSON_BYTES): array { … }
```

- `apply_cors`：根据 `CORS_ORIGINS` 配置和请求 Origin，返回匹配的 CORS 头（不支持 `*` 除非显式配置）。
- `read_raw_body`：读取原始请求体，按 `MAX_JSON_BYTES` 等限制大小。
- `read_json_body`：读取并解析 JSON 请求体，要求 Content-Type 为 application/json。

---

### 3.5 Cookie 与会话（第 569～689 行）

```php
function parse_cookies(): array { … }
function wants_secure_cookie(array $config): bool { … }
function session_cookie_value(array $config, string $token, bool $clear = false): string { … }
function set_session_cookie(array $config, string $token, bool $clear = false): void { … }
function hash_token(string $token): string { … }
function cleanup_expired_sessions(array &$db): void { … }
function create_session(array &$db, string $userId, array $config): string { … }
function find_session_user(array $db, ?array &$authOut = null): ?array { … }
```

- **会话机制**：登录后生成随机 Token（base64url 32 字节），存 SHA256 哈希到数据库 `sessions` 表，设置 HttpOnly Cookie `milearn_session`。
- `wants_secure_cookie`：`auto` 模式下根据 `X-Forwarded-Proto` / `HTTPS` 判断是否启用 Secure 标志。
- `session_cookie_value`：构造 Set-Cookie 字符串，包含 Path=/、HttpOnly、SameSite、Max-Age、可选 Secure。
- `create_session`：先清理过期 Session，再插入新 Session（tokenHash、userId、createdAt、expiresAt）。
- `find_session_user`：根据 Cookie Token 查找当前登录用户，检查 Session 是否过期，返回用户数组和 auth 元信息。

> [!warning] 安全关键：Cookie 是 HttpOnly，JavaScript 无法读取，防止 XSS 窃取 Session。SameSite 默认 Lax，跨站请求不会带 Cookie；如果前后端不同域，需设置 `COOKIE_SAMESITE=none` + `COOKIE_SECURE=1`（必须 HTTPS）。

---

### 3.6 JSON 数据库与文件锁（第 695～830 行）

```php
function default_db(): array { … }
function ensure_data_dirs(array $config): void { … }
function open_db_lock(array $config, int $operation) { … }
function normalize_db(mixed $parsed): array { … }
function read_db_unlocked(array $config): array { … }
function db_encode(array $db): string { … }
function write_db_unlocked(array $config, array $db): void { … }
function db_read(): array { … }
function db_mutate(callable $fn): mixed { … }
```

- **数据库文件**：`server/data/milearn.json`，结构为 `{"version":1,"users":[],"sessions":[],"data":{},"library":[]}`。
- **文件锁**：`open_db_lock` 使用 `flock(LOCK_SH)` 读锁 / `flock(LOCK_EX)` 写锁，防止多个 PHP 进程并发写入导致数据损坏。
- **`db_read()`**：加共享锁，读取 JSON 文件，解析、归一化，返回数据库数组。
- **`db_mutate(callable $fn)`**：加独占锁，读取数据库、执行回调（可修改数据）、写回文件、释放锁。这是所有写操作（注册、登录、保存快照）的入口，保证原子性。
- **`db_encode`**：JSON 编码数据库，把空的 `data` 数组转为 `stdClass` 对象，并对每个用户快照调用 `normalize_snapshot_objects`（把 settings/exams.subjects 转为对象，避免 PHP 数组和对象在 JSON 编码时的歧义）。
- **`write_db_unlocked`**：先写临时文件，chmod 0600，再 rename 替换原文件（原子写入，避免崩溃导致文件损坏）。

---

### 3.7 Python 辅助服务通信（第 836～948 行）

```php
function internal_request(string $method, string $path, …): array { … }
function internal_json(string $method, string $path, …): array { … }
function internal_expect_ok(…): array { … }
function rate_limit(string $key, int $limit, int $windowMs): bool { … }
function python_hash_password(string $password): string { … }
function python_verify_password(string $password, string $hash): bool { … }
function python_verify_email_code(string $email, string $purpose, string $code): void { … }
function python_health(): array { … }
```

- PHP 通过 `file_get_contents` + stream context 调用 Python 服务 `http://127.0.0.1:3101/internal/*`，头部带 `X-MiLearn-Internal: <token>` 认证。
- `rate_limit`：调用 Python 的内存限流（多 PHP worker 共享状态）。
- `python_hash_password` / `python_verify_password`：scrypt 哈希（n=16384, r=8, p=1, dklen=64），与旧 Node 后端兼容。
- `python_verify_email_code`：验证 6 位邮箱验证码。
- `python_health`：检查 Python 服务是否存活（用于 `/api/health`）。

---

### 3.8 精选知识库（第 1021～1351 行）

这是 lib.php 最复杂的部分，负责把用户共享的知识点合并到全局精选库。

```php
function fullwidth_ascii_fallback(string $text): string { … }
function normalize_library_title(mixed $value): string { … }
function library_key(string $subjectId, string $title): string { … }
function library_item_id(string $subjectId, string $title): string { … }
function knowledge_quality_score(string $content): int { … }
```

- `normalize_library_title`：把标题规范化（全角转半角、去除标点空格、小写），用于按“学科+标题”去重。
- `library_key`：`subjectId:normalizedTitle`，作为精选库项的唯一键。
- `library_item_id`：`lib_` + sha256 前 18 位，作为精选库项 ID。
- `knowledge_quality_score`：根据内容长度、是否有标题、列表、易错/公式/定义等关键词打分（0–5 分），用于多个用户共享同一知识点时选出质量最高的版本。

```php
function sanitize_shared_knowledge(mixed $value): ?array { … }
function is_better_contribution(array $candidate, ?array $current): bool { … }
function refresh_library_item(array &$item): void { … }
```

- `sanitize_shared_knowledge`：只保留 `shared === true` 的知识点，校验学科合法、标题非空、内容至少 40 字，截断到最大长度，返回规范化的贡献项。
- `is_better_contribution`：比较两个贡献项，质量分高的胜出；分相同则内容长的胜出；再相同则更新时间晚的胜出。
- `refresh_library_item`：根据所有贡献项，把精选库项的内容、标题、质量分更新为最佳贡献的版本。

```php
function library_author_names(array $db, array $item): array { … }
function public_library_item(array $db, array $item): array { … }
```

- `library_author_names`：收集所有贡献者的昵称（去重），未找到用户则显示“匿名同学”。
- `public_library_item`：对外输出的精选库项（不含内部的 contributions 细节，只包含公开字段和作者列表）。

```php
function sync_library_from_snapshot(array &$db, array $user, array $snapshot): void { … }
function list_library(array $db, array $query, array $config): array { … }
```

- **`sync_library_from_snapshot`**（核心，每次 `PUT /api/data` 都会调用）：
  1. 遍历快照中的知识点，筛选出 `shared === true` 的，转为贡献项（带 userId、displayName）。
  2. 对当前用户已有的精选库贡献，先移除该用户的旧贡献（支持取消共享后移除）。
  3. 对每个新贡献，按 `library_key` 查找是否已有精选库项，没有则创建，有则加入贡献列表并刷新为最佳版本。
  4. 删除所有贡献为空的库项（所有作者都取消共享后，库项移除）。
  5. 如果库项超过 `LIBRARY_MAX_ITEMS`（600），按质量分和更新时间排序，保留前 600。
- **`list_library`**：按学科和关键词过滤，按质量分降序、更新时间降序排序，返回分页列表。

---

### 3.9 资料文件管理（第 1357～1394 行）

```php
function safe_material_id(mixed $value): bool { … }
function prune_user_files(array $config, string $userId, array $keepIds): void { … }
function snapshot_material_ids(mixed $snapshot): array { … }
```

- `safe_material_id`：资料文件 ID 必须匹配 `^[A-Za-z0-9_-]{1,120}$`，防止路径穿越。
- `prune_user_files`：删除用户目录中不在 `keepIds` 集合里的文件（快照更新后清理孤立文件）。
- `snapshot_material_ids`：从快照中提取所有资料 ID，用于 `prune_user_files`。

---

### 3.10 用户查找与快照规范化（第 1396～1434 行）

```php
function find_user_index_by_email(array $db, string $email): ?int { … }
function find_user_by_email(array $db, string $email): ?array { … }
function normalize_snapshot_objects(mixed $snapshot): mixed { … }
function snapshot_for_output(mixed $snapshot): mixed { … }
```

- `find_user_by_email`：按邮箱查找用户。
- `normalize_snapshot_objects`：把快照里的 `settings` 和每个考试的 `subjects` 转为 `(object)`（PHP stdClass），这样 `json_encode` 时会输出 JSON 对象而非数组，保持结构稳定。
- `snapshot_for_output`：对外输出快照时调用规范化。

---

## 4. 数据库结构图

```mermaid
classDiagram
    class milearn.json {
        <<JSON>>
        version: int
        users: []
        sessions: []
        data: { userId: { snapshot, revision, updatedAt } }
        library: []
    }
    class Session {
        tokenHash: string
        userId: string
        createdAt: int
        expiresAt: int
    }
    class LibraryItem {
        id: string
        key: string
        subjectId: string
        title: string
        content: string
        qualityScore: int
        contributions: []
        createdAt: string
        updatedAt: string
    }
    milearn.json --> Session : 存储
    milearn.json --> LibraryItem : 存储
```

---

## 5. 动手练习

> [!example] 练习 1：查看 milearn.json 结构
> 启动后端并注册登录后，查看 `server/data/milearn.json`：
> ```bash
> cat server/data/milearn.json | python3 -m json.tool | head -50
> ```
>
> [!success]- 预期结果
> 看到 `users`、`sessions`、`data`（按 userId 分隔的快照）、`library` 四个顶层字段。

> [!question]- 为什么 `db_mutate` 要用文件锁 `flock(LOCK_EX)`？
> PHP 内置服务器可以开多个 worker（`PHP_CLI_SERVER_WORKERS=4`），多个请求可能并发写入 `milearn.json`。如果没有锁，两个请求同时读取、修改、写回，后写入的会覆盖先写入的，导致数据丢失。`flock` 保证同一时刻只有一个写操作。

> [!question]- 精选知识库怎么防止同一知识点被多个用户重复添加？
> 通过 `library_key(subjectId, normalizedTitle)` 做去重键。同一学科+同一标题（规范化后）的不同用户贡献会合并到同一条 `library` 项中，保留质量分最高的内容，并列出所有作者昵称。

---

## 6. 相关笔记

- [[逐行-后端-router.php]]：上一步，了解 router.php 如何调用 lib.php 的函数。
- [[逐行-后端-service.py]]：下一步，了解 Python 辅助服务（lib.php 通过 internal_request 调用它）。
- [[后端-PHP公共接口]]：API 接口业务逻辑。
- [[后端-安全与配置]]：环境变量、Cookie、CORS 安全配置。
- [[核心-精选知识库共享与合并]]：精选库合并与署名的业务逻辑。

返回 [[总览与文件清单]]。

#MiLearn #后端 #逐行代码精讲 #lib.php #PHP