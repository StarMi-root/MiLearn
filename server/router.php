<?php
declare(strict_types=1);

/**
 * MiLearn public HTTP router.
 *
 * Run with the PHP built-in server:
 *   php -S 0.0.0.0:3000 -t dist server/router.php
 *
 * The router serves the built Vite frontend, exposes the public JSON API,
 * and forwards password/email/AI work to the loopback Python service.
 */

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
set_time_limit(180);

require __DIR__ . '/lib.php';

const MIME_TYPES = [
    'html' => 'text/html; charset=utf-8',
    'js' => 'text/javascript; charset=utf-8',
    'mjs' => 'text/javascript; charset=utf-8',
    'css' => 'text/css; charset=utf-8',
    'json' => 'application/json; charset=utf-8',
    'svg' => 'image/svg+xml',
    'png' => 'image/png',
    'jpg' => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'webp' => 'image/webp',
    'gif' => 'image/gif',
    'ico' => 'image/x-icon',
    'woff' => 'font/woff',
    'woff2' => 'font/woff2',
    'ttf' => 'font/ttf',
    'otf' => 'font/otf',
    'txt' => 'text/plain; charset=utf-8',
    'map' => 'application/json; charset=utf-8',
    'wasm' => 'application/wasm',
];

function serve_static(string $pathname, string $method, array $config): void
{
    if ($method !== 'GET' && $method !== 'HEAD') {
        send_error(405, '请求方法不支持', 'method_not_allowed');
        return;
    }
    $decoded = rawurldecode($pathname);
    if (str_contains($decoded, "\0")) {
        send_error(400, '路径不正确', 'invalid_path');
        return;
    }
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
    $relative = ltrim($decoded, '/');
    $candidate = $relative === '' ? $realDist . '/index.html' : $realDist . '/' . $relative;
    $realTarget = realpath($candidate);
    if ($realTarget !== false) {
        $prefix = $realDist . DIRECTORY_SEPARATOR;
        if ($realTarget !== $realDist && !str_starts_with($realTarget, $prefix)) {
            send_error(400, '路径不正确', 'invalid_path');
            return;
        }
        if (is_file($realTarget)) {
            $extension = strtolower(pathinfo($realTarget, PATHINFO_EXTENSION));
            $isHashedAsset = str_starts_with($pathname, '/assets/');
            $size = filesize($realTarget);
            http_response_code(200);
            header('Content-Type: ' . (MIME_TYPES[$extension] ?? 'application/octet-stream'));
            header('Content-Length: ' . ($size === false ? 0 : $size));
            header(
                'Cache-Control: ' . ($isHashedAsset
                    ? 'public, max-age=31536000, immutable'
                    : 'no-cache'),
            );
            header('X-Content-Type-Options: nosniff');
            header('Referrer-Policy: strict-origin-when-cross-origin');
            header('X-Frame-Options: SAMEORIGIN');
            if ($method !== 'HEAD') {
                $handle = @fopen($realTarget, 'rb');
                if ($handle !== false) {
                    fpassthru($handle);
                    fclose($handle);
                }
            }
            return;
        }
    }

    $looksLikeAsset = pathinfo($relative, PATHINFO_EXTENSION) !== '';
    if ($looksLikeAsset) {
        send_error(404, '文件不存在', 'not_found');
        return;
    }

    $index = $realDist . '/index.html';
    if (!is_file($index)) {
        send_json(503, [
            'error' => [
                'message' => '前端尚未构建，请先在项目根目录运行 npm run build',
                'code' => 'frontend_not_built',
            ],
        ]);
        return;
    }
    $size = filesize($index);
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Content-Length: ' . ($size === false ? 0 : $size));
    header('Cache-Control: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('X-Frame-Options: SAMEORIGIN');
    if ($method !== 'HEAD') {
        $handle = @fopen($index, 'rb');
        if ($handle !== false) {
            fpassthru($handle);
            fclose($handle);
        }
    }
}

/* ------------------------------------------------------------------ */
/* Public API handlers                                                 */
/* ------------------------------------------------------------------ */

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

    $body = read_json_body(MAX_SMALL_BYTES);
    $email = validate_email_address($body['email'] ?? '');
    $rawPurpose = $body['purpose'] ?? '';
    $purpose = $rawPurpose === 'reset' ? 'reset' : ($rawPurpose === 'register' ? 'register' : '');
    if ($purpose === '') {
        throw new ApiException(400, '验证码用途不正确', 'invalid_email_code_purpose');
    }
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
    if (!rate_limit('email-code-address:' . $purpose . ':' . $email, 5, 15 * 60 * 1000)) {
        send_error(429, '这个邮箱获取验证码过于频繁，请稍后再试', 'rate_limited');
        return;
    }

    if ($purpose === 'reset' && $existingUser === null) {
        // Do not reveal whether a password-reset address exists.
        send_json(200, [
            'ok' => true,
            'expiresIn' => $config['email_code_ttl_seconds'],
            'cooldown' => $config['email_code_cooldown_seconds'],
        ]);
        return;
    }

    try {
        $response = internal_json('POST', '/internal/email-code/send', [
            'email' => $email,
            'purpose' => $purpose,
        ], 35.0);
    } catch (Throwable) {
        send_error(502, '验证码邮件发送失败，请稍后再试', 'email_send_failed');
        return;
    }
    if ($response['status'] >= 400) {
        $error = $response['json']['error'] ?? null;
        $message = is_array($error) && is_string($error['message'] ?? null)
            ? $error['message']
            : '验证码邮件发送失败，请稍后再试';
        $code = is_array($error) && is_string($error['code'] ?? null)
            ? $error['code']
            : 'email_send_failed';
        if (($code === 'code_cooldown' || $code === 'rate_limited') && isset($response['json']['retryAfter'])) {
            $retryAfter = (int) $response['json']['retryAfter'];
            if ($retryAfter > 0) {
                header('Retry-After: ' . $retryAfter);
            }
        }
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
        // The account could only be changed by an admin editing the JSON file;
        // keep the returned user from the read above for response consistency.
        return create_session($db, (string) $user['id'], $config);
    });
    set_session_cookie($config, $token);
    send_json(200, ['user' => public_user($user)]);
}

function handle_password_reset(array $config): void
{
    if (!rate_limit('password-reset:' . client_ip(), 10, 15 * 60 * 1000)) {
        send_error(429, '重置密码尝试过于频繁，请稍后再试', 'rate_limited');
        return;
    }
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
        if ($index === null) {
            throw new ApiException(400, '验证码不正确或已过期', 'invalid_code');
        }
        $user = $db['users'][$index];
        $user['passwordHash'] = $passwordHash;
        $user['emailVerified'] = true;
        $db['users'][$index] = $user;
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

function handle_put_data(array $user, array $config): void
{
    $body = read_json_body(MAX_JSON_BYTES);
    $snapshot = $body['snapshot'] ?? null;
    if (!is_array($snapshot) || ($snapshot['app'] ?? null) !== 'MiLearn') {
        send_error(400, '云端数据格式不正确', 'invalid_snapshot');
        return;
    }
    if (
        array_key_exists('materials', $snapshot)
        && $snapshot['materials'] !== null
        && !is_array($snapshot['materials'])
    ) {
        send_error(400, '资料列表格式不正确', 'invalid_snapshot');
        return;
    }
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

    send_json(200, [
        'revision' => (int) $record['revision'],
        'updatedAt' => $record['updatedAt'],
    ]);
}

function handle_list_files(array $user, array $config): void
{
    $directory = $config['files_dir'] . '/' . $user['id'];
    $files = [];
    if (is_dir($directory)) {
        $entries = @scandir($directory);
        if (is_array($entries)) {
            foreach ($entries as $file) {
                if (!safe_material_id($file)) {
                    continue;
                }
                $path = $directory . '/' . $file;
                if (!is_file($path)) {
                    continue;
                }
                $files[] = [
                    'id' => $file,
                    'size' => filesize($path) ?: 0,
                    'updatedAt' => iso_from_timestamp((int) filemtime($path)),
                ];
            }
        }
    }
    send_json(200, ['files' => $files]);
}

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
    $directory = $config['files_dir'] . '/' . $user['id'];
    if (!is_dir($directory) && !@mkdir($directory, 0700, true)) {
        throw new RuntimeException('无法创建资料目录');
    }
    $target = $directory . '/' . $materialId;
    $temp = $target . '.upload-' . getmypid() . '-' . (int) floor(microtime(true) * 1000);
    if (@file_put_contents($temp, $buffer, LOCK_EX) === false) {
        throw new RuntimeException('无法写入资料文件');
    }
    @chmod($temp, 0600);
    if (!@rename($temp, $target)) {
        @unlink($temp);
        throw new RuntimeException('无法保存资料文件');
    }
    send_json(200, [
        'id' => $materialId,
        'size' => strlen($buffer),
        'updatedAt' => now_iso(),
    ]);
}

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
    header('Content-Length: ' . (filesize($target) ?: 0));
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    $handle = @fopen($target, 'rb');
    if ($handle !== false) {
        fpassthru($handle);
        fclose($handle);
    }
}

function handle_delete_file(array $user, array $config, string $materialId): void
{
    if (!safe_material_id($materialId)) {
        send_error(400, '资料 ID 不正确', 'invalid_file_id');
        return;
    }
    @unlink($config['files_dir'] . '/' . $user['id'] . '/' . $materialId);
    send_json(200, ['ok' => true]);
}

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
    if ($response['status'] === 0) {
        send_error(502, '无法连接 AI 服务，请检查后端网络', 'ai_network_error');
        return;
    }
    $status = $response['status'] >= 100 && $response['status'] <= 599 ? $response['status'] : 502;
    http_response_code($status);
    header('Content-Type: ' . ($response['content_type'] ?: 'application/json; charset=utf-8'));
    header('Content-Length: ' . strlen($response['body']));
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo $response['body'];
}

/* ------------------------------------------------------------------ */
/* API routing                                                         */
/* ------------------------------------------------------------------ */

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
    if ($pathname === '/api/auth/email-code' && $method === 'POST') {
        handle_send_email_code($config);
        return;
    }
    if ($pathname === '/api/auth/register' && $method === 'POST') {
        handle_register($config);
        return;
    }
    if ($pathname === '/api/auth/login' && $method === 'POST') {
        handle_login($config);
        return;
    }
    if ($pathname === '/api/auth/password-reset' && $method === 'POST') {
        handle_password_reset($config);
        return;
    }
    if ($pathname === '/api/auth/logout' && $method === 'POST') {
        handle_logout($config);
        return;
    }
    if ($pathname === '/api/auth/me' && $method === 'GET') {
        $db = db_read();
        $auth = null;
        $user = find_session_user($db, $auth);
        send_json(200, ['user' => $user !== null ? public_user($auth['user']) : null]);
        return;
    }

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
        if ($method === 'GET') {
            handle_get_data($user);
            return;
        }
        if ($method === 'PUT') {
            handle_put_data($user, $config);
            return;
        }
        send_error(405, '请求方法不支持', 'method_not_allowed');
        return;
    }
    if ($pathname === '/api/files') {
        if ($method === 'GET') {
            handle_list_files($user, $config);
            return;
        }
        send_error(405, '请求方法不支持', 'method_not_allowed');
        return;
    }
    if (preg_match('/^\/api\/files\/([^\/]+)$/', $pathname, $fileMatch)) {
        $materialId = rawurldecode($fileMatch[1]);
        if ($method === 'GET') {
            handle_get_file($user, $config, $materialId);
            return;
        }
        if ($method === 'PUT') {
            handle_put_file($user, $config, $materialId);
            return;
        }
        if ($method === 'DELETE') {
            handle_delete_file($user, $config, $materialId);
            return;
        }
        send_error(405, '请求方法不支持', 'method_not_allowed');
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
