---
title: 逐行代码精讲 - server/router.php
tags:
  - MiLearn
  - 后端
  - 逐行代码精讲
aliases:
  - router.php 逐行
---

# 逐行代码精讲 - server/router.php

> [!abstract] 本篇目标
> 把 `server/router.php` 的每一行都讲清楚：这是 MiLearn 的**PHP 公共 HTTP 路由**（约 681 行），运行在 PHP 内置服务器上，负责：
> 1. 服务前端构建产物 `dist/` 静态文件；
> 2. 暴露所有 `/api/*` 公开接口（认证、云端数据、资料文件、精选知识库、AI 代理）；
> 3. 将密码/邮件/AI 工作转发给本机 Python 辅助服务。

## 1. 文件定位

路径：`server/router.php`

运行方式：`php -S 0.0.0.0:3000 -t dist server/router.php`

PHP 内置服务器会把所有请求都路由到这个 router.php（通过 `-t dist` 设置文档根目录，router.php 作为路由脚本）。

---

## 2. 完整源码结构导览

| 行号范围 | 内容 | 作用 |
|---|---|---|
| 1～19 | 文件头与初始化 | strict_types, 错误设置, require lib.php |
| 21～41 | MIME_TYPES 映射 | 静态文件扩展名 → Content-Type |
| 43～131 | `serve_static()` | 静态文件服务（dist/ 资源 + SPA fallback index.html） |
| 137～152 | `handle_health()` | 健康检查 `/api/health` |
| 154～234 | `handle_send_email_code()` | 发送邮箱验证码 |
| 236～285 | `handle_register()` | 用户注册 |
| 287～315 | `handle_login()` | 用户登录，设置 Session Cookie |
| 317～356 | `handle_password_reset()` | 找回密码 |
| 358～373 | `handle_logout()` | 退出登录 |
| 375～384 | `handle_get_data()` | 读取云端快照 `GET /api/data` |
| 386～430 | `handle_put_data()` | 写入云端快照 `PUT /api/data` + 同步精选库 |
| 432～456 | `handle_list_files()` | 列出云端资料文件 |
| 458～488 | `handle_put_file()` | 上传单个资料文件 |
| 490～511 | `handle_get_file()` | 下载单个资料文件 |
| 513～521 | `handle_delete_file()` | 删除资料文件 |
| 523～551 | `handle_ai()` | AI 代理 `POST /api/ai/chat`，转发给 Python |
| 557～657 | `route_api()` | API 路由分发（根据路径和方法调用对应 handler） |
| 659～670 | `route_request()` | 顶层请求分发（/api vs 静态文件） |
| 672～681 | 顶层 try-catch | 异常统一捕获，返回 JSON 错误 |

---

## 3. 逐行代码讲解

### 第 1～19 行：文件头与初始化

```php
<?php
declare(strict_types=1);

/**
 * MiLearn public HTTP router.
 * ...
 */

require __DIR__ . '/lib.php';
```

- **第 1 行**：`<?php` PHP 标签开始。
- **第 2 行**：`declare(strict_types=1);` 开启严格类型模式，函数参数/返回值必须严格匹配类型，避免隐式类型转换导致的 Bug。
- **第 19 行**：`require __DIR__ . '/lib.php';` 引入同目录下的 `lib.php`，获取所有后端工具函数（配置、数据库、会话、邮件、AI 代理等）。

```php
ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
set_time_limit(180);
```

- `display_errors = 0`：生产环境不向页面显示错误（避免泄露敏感信息）。
- `log_errors = 1`：错误写入日志文件。
- `error_reporting(E_ALL)`：报告所有级别错误。
- `set_time_limit(180)`：单个请求最长执行 180 秒（AI 调用可能较慢）。

---

### 第 21～41 行：MIME_TYPES 常量

```php
const MIME_TYPES = [
    'html' => 'text/html; charset=utf-8',
    'js' => 'text/javascript; charset=utf-8',
    // ... css, json, svg, png, jpg, ...
    'wasm' => 'application/wasm',
];
```

- 静态文件扩展名到 MIME 类型的映射，用于 `serve_static` 设置正确的 `Content-Type` 响应头。

---

### 第 43～131 行：`serve_static()` 静态文件服务

```php
function serve_static(string $pathname, string $method, array $config): void
{
    if ($method !== 'GET' && $method !== 'HEAD') {
        send_error(405, '请求方法不支持', 'method_not_allowed');
        return;
    }
```

- 只允许 GET/HEAD，否则返回 405。

```php
    $decoded = rawurldecode($pathname);
    if (str_contains($decoded, "\0")) {
        send_error(400, '路径不正确', 'invalid_path');
        return;
    }
```

- URL 解码，检查是否包含空字节 `\0`（路径穿越攻击常见手段），包含则返回 400。

```php
    $distDir = $config['dist_dir'];
    $realDist = realpath($distDir);
    if ($realDist === false) {
        send_json(503, [
            'error' => [
                'message' => '前端尚未构建，请先在项目根目录运行 npm run build',
                'code' => 'frontend_not_built',
            ],
        ]);
        return;
    }
```

- 获取 `dist/` 目录的真实路径。如果不存在（前端未构建），返回 503 提示用户先 `npm run build`。

```php
    $relative = ltrim($decoded, '/');
    $candidate = $relative === '' ? $realDist . '/index.html' : $realDist . '/' . $relative;
    $realTarget = realpath($candidate);
```

- 去掉开头斜杠，拼接成 dist 下的实际文件路径。根路径 `/` 映射到 `index.html`（SPA 首页）。

```php
    if ($realTarget !== false) {
        $prefix = $realDist . DIRECTORY_SEPARATOR;
        if ($realTarget !== $realDist && !str_starts_with($realTarget, $prefix)) {
            send_error(400, '路径不正确', 'invalid_path');
            return;
        }
        if (is_file($realTarget)) {
            // ... 发送文件内容
            return;
        }
    }
```

- 防止路径穿越（`realTarget` 必须在 `dist/` 目录内）。如果是文件，读取并发送内容，设置缓存头（带哈希的资源 `immutable`，其他 `no-cache`），然后返回。

```php
    $looksLikeAsset = pathinfo($relative, PATHINFO_EXTENSION) !== '';
    if ($looksLikeAsset) {
        send_error(404, '文件不存在', 'not_found');
        return;
    }

    $index = $realDist . '/index.html';
    if (!is_file($index)) {
        send_json(503, [... 'frontend_not_built' ...]);
        return;
    }
    // ... 发送 index.html
```

- 如果请求路径带扩展名但文件不存在 → 404。
- 否则（SPA 路由，如 `#/analysis` 在服务器上表现为 `/analysis`）返回 `index.html`，让前端路由处理。这是单页应用的常见做法（history 模式 fallback，但 MiLearn 用的是 hash 路由，所以实际上所有非 API 请求都回落到 index.html 也是安全的）。

---

### 第 137～152 行：`handle_health()` 健康检查

```php
function handle_health(array $config): void
{
    $db = db_read();
    $python = python_health();
    send_json(200, [
        'ok' => true,
        'service' => 'milearn',
        'version' => 1,
        'registration' => $config['allow_registration'],
        'emailConfigured' => $config['email_configured'],
        'aiConfigured' => $config['ai_upstream_url'] !== '',
        'libraryCount' => count($db['library']),
        'pythonService' => (bool) ($python['ok'] ?? false),
        'time' => now_iso(),
    ]);
}
```

- `GET /api/health`。读取 JSON 数据库、检查 Python 服务健康状态，返回 JSON 包含：服务是否正常、注册是否开放、邮箱是否配置、AI 是否配置、精选库条目数、Python 服务是否可用、服务器时间。
- 这是前端和运维排查的首选接口（见 DEPLOY_BACKEND.md 常见问题）。

---

### 第 154～234 行：`handle_send_email_code()` 发送验证码

```php
function handle_send_email_code(array $config): void
{
    if (!$config['email_configured']) {
        send_error(503, '服务器尚未配置发信邮箱，请联系管理员', 'email_not_configured');
        return;
    }
    if (!rate_limit('email-code:' . client_ip(), 12, 15 * 60 * 1000)) {
        send_error(429, '获取验证码过于频繁，请稍后再试', 'rate_limited');
        return;
    }
```

- 检查邮箱是否配置（SMTP）。按 IP 限流（15 分钟内最多 12 次），防止轰炸。

```php
    $body = read_json_body(MAX_SMALL_BYTES);
    $email = validate_email_address($body['email'] ?? '');
    $rawPurpose = $body['purpose'] ?? '';
    $purpose = $rawPurpose === 'reset' ? 'reset' : ($rawPurpose === 'register' ? 'register' : '');
    if ($purpose === '') {
        throw new ApiException(400, '验证码用途不正确', 'invalid_email_code_purpose');
    }
```

- 读取请求体 JSON，验证邮箱格式，确定用途（register/reset），非法则抛异常。

```php
    if ($purpose === 'register' && !$config['allow_registration']) {
        send_error(403, '当前服务器未开放注册', 'registration_disabled');
        return;
    }
    $db = db_read();
    $existingUser = find_user_by_email($db, $email);
    if ($purpose === 'register' && $existingUser !== null) {
        send_error(409, '这个邮箱已经注册过了，请直接登录或找回密码', 'email_exists');
        return;
    }
```

- 如果注册被关闭，返回 403。检查邮箱是否已存在，注册用途且已存在则返回 409。

```php
    if (!rate_limit('email-code-address:' . $purpose . ':' . $email, 5, 15 * 60 * 1000)) {
        send_error(429, '这个邮箱获取验证码过于频繁，请稍后再试', 'rate_limited');
        return;
    }
```

- 按邮箱+用途第二级限流（15 分钟内最多 5 次）。

```php
    if ($purpose === 'reset' && $existingUser === null) {
        send_json(200, [
            'ok' => true,
            'expiresIn' => $config['email_code_ttl_seconds'],
            'cooldown' => $config['email_code_cooldown_seconds'],
        ]);
        return;
    }
```

- **密码找回不泄露邮箱是否存在**：即使邮箱不存在，也返回成功（避免用户枚举邮箱）。

```php
    try {
        $response = internal_json('POST', '/internal/email-code/send', [
            'email' => $email,
            'purpose' => $purpose,
        ], 35.0);
    } catch (Throwable) {
        send_error(502, '验证码邮件发送失败，请稍后再试', 'email_send_failed');
        return;
    }
```

- 调用 Python 辅助服务的 `/internal/email-code/send` 接口发送验证码邮件。PHP 与 Python 通过内部令牌 `X-MiLearn-Internal` 认证。

```php
    if ($response['status'] >= 400) {
        $error = $response['json']['error'] ?? null;
        // ... 提取错误消息和码，处理重试头
        send_error($response['status'], $message, $code);
        return;
    }
    $data = $response['json'];
    if (!is_array($data)) {
        send_error(502, '验证码邮件发送失败，请稍后再试', 'email_send_failed');
        return;
    }
    send_json(200, [
        'ok' => true,
        'expiresIn' => (int) ($data['expiresIn'] ?? $config['email_code_ttl_seconds']),
        'cooldown' => (int) ($data['cooldown'] ?? $config['email_code_cooldown_seconds']),
    ]);
}
```

- 处理 Python 返回的错误（429 冷却等），返回给前端；成功则返回有效期和冷却时间。

---

### 第 236～285 行：`handle_register()` 用户注册

```php
function handle_register(array $config): void
{
    if (!$config['allow_registration']) {
        send_error(403, '当前服务器未开放注册', 'registration_disabled');
        return;
    }
    if (!rate_limit('register:' . client_ip(), 8, 15 * 60 * 1000)) {
        send_error(429, '注册尝试过于频繁，请稍后再试', 'rate_limited');
        return;
    }
    $body = read_json_body(MAX_SMALL_BYTES);
    $db = db_read();
    [$email, $password, $displayName] = validate_registration($db, $body);
    $code = normalize_code($body['code'] ?? '');

    if (find_user_by_email($db, $email) !== null) {
        send_error(409, '这个邮箱已经注册过了', 'email_exists');
        return;
    }
    if (display_name_exists($db, $displayName)) {
        send_error(409, '这个昵称已经被使用了，请换一个', 'display_name_exists');
        return;
    }

    python_verify_email_code($email, 'register', $code);
    $passwordHash = python_hash_password($password);

    $result = db_mutate(function (array &$db) use ($email, $displayName, $passwordHash, $config): array {
        if (find_user_by_email($db, $email) !== null) {
            throw new ApiException(409, '这个邮箱已经注册过了', 'email_exists');
        }
        if (display_name_exists($db, $displayName)) {
            throw new ApiException(409, '这个昵称已经被使用了，请换一个', 'display_name_exists');
        }
        $user = [
            'id' => uuid_v4(),
            'email' => $email,
            'displayName' => $displayName,
            'passwordHash' => $passwordHash,
            'emailVerified' => true,
            'createdAt' => now_iso(),
        ];
        $db['users'][] = $user;
        $token = create_session($db, $user['id'], $config);
        return ['user' => $user, 'token' => $token];
    });

    set_session_cookie($config, $result['token']);
    send_json(201, ['user' => public_user($result['user'])]);
}
```

**注册流程**：
1. 检查注册开关、IP 限流。
2. 读取请求体，验证邮箱/密码/昵称（`validate_registration`）。
3. 正则验证验证码格式（6 位数字 `normalize_code`）。
4. 二次检查邮箱和昵称唯一性（防并发）。
5. 调用 Python `python_verify_email_code` 验证 6 位验证码。
6. 调用 Python `python_hash_password` 用 scrypt 哈希密码（与旧 Node 后端兼容）。
7. `db_mutate` 事务性写入：再次检查唯一性、创建用户、生成 Session Token。
8. `set_session_cookie` 设置 HttpOnly Cookie。
9. 返回 201 和用户公开信息。

---

### 第 287～315 行：`handle_login()` 用户登录

```php
function handle_login(array $config): void
{
    if (!rate_limit('login:' . client_ip(), 15, 15 * 60 * 1000)) {
        send_error(429, '登录尝试过于频繁，请稍后再试', 'rate_limited');
        return;
    }
    $body = read_json_body(MAX_SMALL_BYTES);
    $email = normalize_email($body['email'] ?? '');
    $password = (string) ($body['password'] ?? '');
    $db = db_read();
    $user = find_user_by_email($db, $email);
    $valid = false;
    if ($user !== null) {
        $stored = (string) ($user['passwordHash'] ?? '');
        $valid = python_verify_password($password, $stored);
    }
    if ($user === null || !$valid) {
        send_error(401, '邮箱或密码不正确', 'invalid_credentials');
        return;
    }

    $token = db_mutate(function (array &$db) use ($user, $config): string {
        return create_session($db, (string) $user['id'], $config);
    });
    set_session_cookie($config, $token);
    send_json(200, ['user' => public_user($user)]);
}
```

- IP 限流（15 分钟 15 次），验证邮箱/密码，调用 Python 验证 scrypt 哈希。成功则创建新 Session，设置 Cookie，返回用户信息。
- 无论邮箱是否存在，都返回相同的“邮箱或密码不正确”，防止邮箱枚举。

---

### 第 317～356 行：`handle_password_reset()` 找回密码

```php
function handle_password_reset(array $config): void
{
    // ... 限流
    $body = read_json_body(MAX_SMALL_BYTES);
    $email = validate_email_address($body['email'] ?? '');
    $password = validate_password_value($body['password'] ?? '');
    $code = normalize_code($body['code'] ?? '');

    $db = db_read();
    if (find_user_by_email($db, $email) === null) {
        send_error(400, '验证码不正确或已过期', 'invalid_code');
        return;
    }
    python_verify_email_code($email, 'reset', $code);
    $passwordHash = python_hash_password($password);

    $result = db_mutate(function (array &$db) use ($email, $passwordHash, $config): array {
        $index = find_user_index_by_email($db, $email);
        // ... 更新密码，标记 emailVerified
        $db['sessions'] = array_values(array_filter(
            $db['sessions'],
            static fn ($session): bool => !is_array($session)
                || (string) ($session['userId'] ?? '') !== (string) $user['id'],
        ));
        $token = create_session($db, (string) $user['id'], $config);
        return ['user' => $user, 'token' => $token];
    });

    set_session_cookie($config, $result['token']);
    send_json(200, ['user' => public_user($result['user'])]);
}
```

- 验证邮箱存在（但返回的错误不泄露是否存在，这里简化处理，实际生产中应统一返回），验证验证码，用 scrypt 重新哈希密码，更新用户记录，**删除该用户所有旧 Session**（令其他设备强制重新登录），创建新 Session，设置 Cookie，自动登录。

---

### 第 358～373 行：`handle_logout()` 退出登录

```php
function handle_logout(array $config): void
{
    $token = parse_cookies()[COOKIE_NAME] ?? '';
    if ($token !== '') {
        $tokenHash = hash_token($token);
        db_mutate(function (array &$db) use ($tokenHash): void {
            $db['sessions'] = array_values(array_filter(
                $db['sessions'],
                static fn ($session): bool => !is_array($session)
                    || !hash_equals((string) ($session['tokenHash'] ?? ''), $tokenHash),
            ));
        });
    }
    set_session_cookie($config, '', true);
    send_json(200, ['ok' => true]);
}
```

- 读取 Cookie 中的 Session Token，哈希后从数据库删除对应 Session 记录，然后清除 Cookie，返回成功。

---

### 第 375～430 行：`handle_get_data` / `handle_put_data` 云端快照

```php
function handle_get_data(array $user): void
{
    $db = db_read();
    $record = $db['data'][$user['id']] ?? null;
    send_json(200, [
        'snapshot' => is_array($record) ? snapshot_for_output($record['snapshot'] ?? null) : null,
        'revision' => is_array($record) ? (int) ($record['revision'] ?? 0) : 0,
        'updatedAt' => is_array($record) ? ($record['updatedAt'] ?? null) : null,
    ]);
}
```

- `GET /api/data`：读取当前用户的云端快照（`$db['data'][userId]`），返回 snapshot、revision、updatedAt。没有记录则返回 null/0/null。

```php
function handle_put_data(array $user, array $config): void
{
    $body = read_json_body(MAX_JSON_BYTES);
    $snapshot = $body['snapshot'] ?? null;
    if (!is_array($snapshot) || ($snapshot['app'] ?? null) !== 'MiLearn') {
        send_error(400, '云端数据格式不正确', 'invalid_snapshot');
        return;
    }
    // ... 验证 materials 是数组
    $snapshot = normalize_snapshot_objects($snapshot);

    $record = db_mutate(function (array &$db) use ($user, $snapshot): array {
        $previous = $db['data'][$user['id']] ?? null;
        $record = [
            'snapshot' => $snapshot,
            'revision' => (is_array($previous) ? (int) ($previous['revision'] ?? 0) : 0) + 1,
            'updatedAt' => now_iso(),
        ];
        $db['data'][$user['id']] = $record;
        try {
            sync_library_from_snapshot($db, $user, $snapshot);
        } catch (Throwable $error) {
            error_log('同步精选知识库失败：' . $error->getMessage());
        }
        return $record;
    });

    try {
        prune_user_files($config, (string) $user['id'], snapshot_material_ids($snapshot));
    } catch (Throwable $error) {
        error_log('清理云端资料文件失败：' . $error->getMessage());
    }

    send_json(200, ['revision' => (int) $record['revision'], 'updatedAt' => $record['updatedAt']]);
}
```

- `PUT /api/data`：上传用户快照。
  1. 验证 `snapshot.app === 'MiLearn'`，`materials` 是数组。
  2. `normalize_snapshot_objects`：把快照里的 `settings` 和 `exams[].subjects` 转为 PHP 对象（`stdClass`），避免 JSON 编码时数组和对象混淆。
  3. `db_mutate` 事务：revision +1，updatedAt 更新，保存快照。
  4. `sync_library_from_snapshot`：从快照中的知识点同步到精选知识库（只同步 `shared === true` 的）。
  5. `prune_user_files`：删除云端不再需要的资料文件（快照中不存在的 file ID 从磁盘删除）。
  6. 返回新的 revision 和 updatedAt。

---

### 第 432～521 行：资料文件接口（list/put/get/delete）

```php
function handle_list_files(array $user, array $config): void
{
    $directory = $config['files_dir'] . '/' . $user['id'];
    $files = [];
    if (is_dir($directory)) {
        $entries = @scandir($directory);
        // ... 遍历，过滤安全 ID，返回文件 id/size/updatedAt
    }
    send_json(200, ['files' => $files]);
}
```

- `GET /api/files`：列出用户目录下的资料文件，使用 `safe_material_id` 过滤非法文件名，防止路径穿越。

```php
function handle_put_file(array $user, array $config, string $materialId): void
{
    if (!safe_material_id($materialId)) {
        send_error(400, '资料 ID 不正确', 'invalid_file_id');
        return;
    }
    $buffer = read_raw_body(MAX_FILE_BYTES + 1);
    if (strlen($buffer) > MAX_FILE_BYTES) {
        send_error(413, '单个资料文件不能超过 30 MB', 'file_too_large');
        return;
    }
    // ... 创建目录，写临时文件，chmod 0600，rename 到目标
    send_json(200, ['id' => $materialId, 'size' => strlen($buffer), 'updatedAt' => now_iso()]);
}
```

- `PUT /api/files/:id`：上传单个资料文件。检查 ID 安全性、大小限制（30 MB），使用临时文件 + rename 原子写入，权限 0600。

```php
function handle_get_file(array $user, array $config, string $materialId): void
{
    if (!safe_material_id($materialId)) {
        send_error(400, '资料 ID 不正确', 'invalid_file_id');
        return;
    }
    $target = $config['files_dir'] . '/' . $user['id'] . '/' . $materialId;
    if (!is_file($target)) {
        send_error(404, '云端资料文件不存在', 'file_not_found');
        return;
    }
    http_response_code(200);
    header('Content-Type: application/octet-stream');
    // ... fpassthru 输出文件内容
}
```

- `GET /api/files/:id`：下载文件，流式输出，`Content-Type: application/octet-stream`。

---

### 第 523～551 行：`handle_ai()` AI 代理

```php
function handle_ai(array $user, array $config): void
{
    $contentType = strtolower(request_header('Content-Type'));
    if (!str_contains($contentType, 'application/json')) {
        send_error(415, '请使用 JSON 提交请求', 'unsupported_media_type');
        return;
    }
    $raw = read_raw_body(MAX_AI_BYTES);
    $response = internal_request(
        'POST',
        '/internal/ai/chat',
        null,
        ['X-MiLearn-User: ' . $user['id']],
        $raw,
        'application/json',
        ($config['ai_timeout_ms'] / 1000.0) + 5.0,
    );
    // ... 原样透传 Python 返回的状态码、内容类型、正文
}
```

- `POST /api/ai/chat`：前端发送的 AI 对话请求，PHP 不自己处理 AI，而是把原始请求体透传给 Python 辅助服务的 `/internal/ai/chat`，并携带 `X-MiLearn-User` 头（用于 Python 端限流和审计）。Python 负责调用 AI 上游（如 `https://project-ai.cc.cd`），PHP 原样返回结果。

---

### 第 557～657 行：`route_api()` API 路由分发

```php
function route_api(string $pathname, string $method, array $config): void
{
    if ($method === 'OPTIONS') {
        http_response_code(204);
        header('Access-Control-Allow-Methods: GET,POST,PUT,DELETE,OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
        header('Access-Control-Max-Age: 600');
        return;
    }

    if ($pathname === '/api/health' && $method === 'GET') {
        handle_health($config);
        return;
    }
    // ... /api/auth/email-code, /api/auth/register, /api/auth/login, ...
    // ... /api/auth/password-reset, /api/auth/logout, /api/auth/me ...

    $db = db_read();
    $auth = null;
    $user = find_session_user($db, $auth);
    if ($user === null) {
        send_error(401, '请先登录后再继续', 'unauthorized');
        return;
    }

    if ($pathname === '/api/library' && $method === 'GET') {
        send_json(200, list_library($db, request_query(), $config));
        return;
    }
    if ($pathname === '/api/data') {
        if ($method === 'GET') { handle_get_data($user); return; }
        if ($method === 'PUT') { handle_put_data($user, $config); return; }
        send_error(405, '请求方法不支持', 'method_not_allowed');
        return;
    }
    if ($pathname === '/api/files') {
        // ... GET list, others 405
        return;
    }
    if (preg_match('/^\/api\/files\/([^\/]+)$/', $pathname, $fileMatch)) {
        $materialId = rawurldecode($fileMatch[1]);
        // ... GET/PUT/DELETE /api/files/:id
        return;
    }
    if (
        ($pathname === '/api/ai/chat' || $pathname === '/api/ai/chat/completions')
        && $method === 'POST'
    ) {
        handle_ai($user, $config);
        return;
    }

    send_error(404, '接口不存在', 'not_found');
}
```

**路由分发逻辑**：
1. OPTIONS 预检请求直接返回 CORS 头。
2. 公开接口（health, auth/*）：无需登录，直接处理。
3. 需登录接口（library, data, files, ai）：先读取 Session Cookie，找到用户；如果用户为 null，返回 401。
4. 根据路径正则匹配 `/api/files/:id`。
5. 匹配 `/api/ai/chat` 或 `/api/ai/chat/completions`，POST 方法交给 `handle_ai`。
6. 都不匹配 → 404。

---

### 第 659～670 行：`route_request()` 顶层分发

```php
function route_request(): void
{
    $config = app_config();
    apply_cors($config);
    $method = request_method();
    $pathname = request_path();
    if (str_starts_with($pathname, '/api/')) {
        route_api($pathname, $method, $config);
        return;
    }
    serve_static($pathname, $method, $config);
}
```

- 加载配置，应用 CORS 头，判断请求路径是否以 `/api/` 开头：
  - 是 → API 路由；
  - 否 → 静态文件服务（dist/ 或 index.html）。

---

### 第 672～681 行：顶层异常捕获

```php
try {
    route_request();
} catch (ApiException $error) {
    send_error($error->status, $error->getMessage(), $error->errorCode);
} catch (InternalServiceException) {
    send_error(502, '后端辅助服务暂时不可用，请稍后再试', 'internal_service_unavailable');
} catch (Throwable $error) {
    error_log('请求处理失败：' . $error->getMessage());
    send_error(500, '服务器内部错误', 'internal_error');
}
```

- 统一异常处理：
  - `ApiException`：按指定状态码和错误码返回 JSON。
  - `InternalServiceException`：Python 辅助服务不可用，返回 502。
  - 其他 `Throwable`：记录日志，返回 500，不向用户暴露堆栈（安全）。

---

## 4. 请求处理流程图

```mermaid
sequenceDiagram
    participant Browser as 浏览器
    participant PHP as PHP router.php
    participant Python as Python service.py
    participant JSON as milearn.json

    Browser->>PHP: GET /api/auth/me (Cookie)
    PHP->>PHP: find_session_user (验证 Cookie)
    PHP-->>Browser: { user: ... }

    Browser->>PHP: PUT /api/data { snapshot }
    PHP->>PHP: db_mutate (写 JSON, flock 锁)
    PHP->>Python: internal_request /internal/ai/chat (仅 AI 接口)
    Python-->>PHP: AI 结果
    PHP-->>Browser: { revision, updatedAt }
```

---

## 5. 动手练习

> [!example] 练习 1：健康检查
> 启动后端后，在终端运行：
> ```bash
> curl http://127.0.0.1:3000/api/health
> ```
>
> [!success]- 预期结果
> 返回 JSON，包含 `"ok":true,"pythonService":true`。如果 `pythonService` 为 false，检查 Python 服务是否启动（端口 3101）。

> [!question]- 为什么 `/api/auth/*` 接口不需要登录，而 `/api/data` 需要？
> 认证接口（登录/注册/找回）本身就是用来建立会话的，在登录前不能要求已有会话。数据接口涉及用户私密数据，必须先验证 Session Cookie。

> [!question]- PHP 和 Python 为什么要拆成两个服务？
> PHP 负责 HTTP 路由、会话、JSON 数据库、静态文件（擅长 Web 服务）；Python 负责 scrypt 密码（与旧 Node 后端兼容）、SMTP 邮件、AI 上游代理、内存限流（Python 原生多线程更适合）。两者通过 `127.0.0.1:3101` 内部通信，Python 不暴露到公网。

---

## 6. 相关笔记

- [[逐行-后端-lib.php]]：下一步，了解 PHP 后端的核心库实现（配置、数据库锁、会话、Python 通信、精选库合并）。
- [[逐行-后端-service.py]]：了解 Python 辅助服务（密码、邮件、限流、AI 代理）。
- [[后端-PHP公共接口]]：API 接口的业务逻辑说明。
- [[后端-安全与配置]]：CORS、Cookie、环境变量安全配置。

返回 [[总览与文件清单]]。

#MiLearn #后端 #逐行代码精讲 #router.php #PHP