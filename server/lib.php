<?php
declare(strict_types=1);

/**
 * MiLearn PHP backend library.
 *
 * PHP owns the public HTTP API, authentication sessions, JSON database,
 * cloud snapshots, material files and the shared knowledge library.
 * Password scrypt, email verification codes/SMTP and the AI upstream proxy
 * live in the loopback Python service (server/service.py).
 */

const COOKIE_NAME = 'milearn_session';
const MAX_JSON_BYTES = 32 * 1024 * 1024;
const MAX_AI_BYTES = 24 * 1024 * 1024;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_SMALL_BYTES = 64 * 1024;
const LIBRARY_MAX_CONTENT_CHARS = 50000;
const LIBRARY_MAX_TITLE_CHARS = 200;
const LIBRARY_MIN_CONTENT_CHARS = 40;
const LIBRARY_MAX_ITEMS = 600;
const LIBRARY_SUBJECTS = [
    'chinese',
    'math',
    'english',
    'physics',
    'chemistry',
    'biology',
    'history',
    'geography',
    'politics',
];

final class ApiException extends RuntimeException
{
    public int $status;
    public string $errorCode;

    public function __construct(int $status, string $message, string $errorCode = 'request_error')
    {
        parent::__construct($message);
        $this->status = $status;
        $this->errorCode = $errorCode;
    }
}

final class InternalServiceException extends RuntimeException
{
}

function load_env_file(string $file): array
{
    $env = getenv();
    if (!is_array($env)) {
        $env = [];
    }
    if (is_file($file)) {
        $lines = @file($file, FILE_IGNORE_NEW_LINES);
        if (is_array($lines)) {
            foreach ($lines as $line) {
                if (!preg_match('/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/', $line, $match)) {
                    continue;
                }
                $name = $match[1];
                if (array_key_exists($name, $env)) {
                    continue;
                }
                $value = $match[2];
                if (
                    (str_starts_with($value, '"') && str_ends_with($value, '"')) ||
                    (str_starts_with($value, "'") && str_ends_with($value, "'"))
                ) {
                    $value = substr($value, 1, -1);
                }
                $env[$name] = $value;
            }
        }
    }
    return $env;
}

function env_value(array $env, string $key, mixed $default = null): mixed
{
    return array_key_exists($key, $env) ? $env[$key] : $default;
}

function clamp_number(float|int|string|null $value, float|int $min, float|int $max): float|int
{
    if ($value === null || $value === '' || !is_numeric($value)) {
        return $min;
    }
    $number = (float) $value;
    if (!is_finite($number)) {
        return $min;
    }
    return min($max, max($min, $number));
}

function normalize_same_site(string $value): string
{
    $normalized = strtolower($value);
    return in_array($normalized, ['strict', 'none'], true) ? $normalized : 'lax';
}

function resolve_app_path(string $root, string $value): string
{
    if ($value === '') {
        return $root;
    }
    if (str_starts_with($value, '/')) {
        return rtrim($value, '/');
    }
    return rtrim($root . '/' . $value, '/');
}

function app_config(): array
{
    static $config = null;
    if ($config !== null) {
        return $config;
    }

    $serverDir = __DIR__;
    $rootDir = dirname($serverDir);
    $env = load_env_file($serverDir . '/.env');

    $portRaw = env_value($env, 'PORT', 3000);
    if ($portRaw === null || trim((string) $portRaw) === '') {
        $portRaw = 3000;
    }
    $port = (int) clamp_number($portRaw, 1, 65535);
    $hostRaw = env_value($env, 'HOST', '0.0.0.0');
    $host = ($hostRaw === null || trim((string) $hostRaw) === '') ? '0.0.0.0' : (string) $hostRaw;
    $dataDir = resolve_app_path(
        $rootDir,
        (string) env_value($env, 'DATA_DIR', $serverDir . '/data'),
    );
    $distDir = resolve_app_path(
        $rootDir,
        (string) env_value($env, 'DIST_DIR', $rootDir . '/dist'),
    );
    $sessionDaysRaw = env_value($env, 'SESSION_DAYS', 30);
    if ($sessionDaysRaw === null || trim((string) $sessionDaysRaw) === '') {
        $sessionDaysRaw = 30;
    }
    $sessionDays = (int) clamp_number($sessionDaysRaw, 1, 365);
    $cookieSecureMode = strtolower((string) env_value($env, 'COOKIE_SECURE', 'auto'));
    $cookieSameSite = normalize_same_site((string) env_value($env, 'COOKIE_SAMESITE', 'lax'));
    $corsOrigins = array_values(
        array_filter(
            array_map(
                'trim',
                explode(',', (string) env_value($env, 'CORS_ORIGINS', '')),
            ),
            static fn (string $value): bool => $value !== '',
        ),
    );

    $smtpPortRaw = env_value($env, 'SMTP_PORT', 465);
    if ($smtpPortRaw === null || trim((string) $smtpPortRaw) === '') {
        $smtpPortRaw = 465;
    }
    $smtpPort = (int) clamp_number($smtpPortRaw, 1, 65535);
    $smtpSecureRaw = env_value($env, 'SMTP_SECURE', $smtpPort === 465 ? '1' : '0');
    $smtpSecure = !in_array(strtolower((string) $smtpSecureRaw), ['0', 'false', 'no'], true);
    $smtpHostRaw = trim((string) env_value($env, 'SMTP_HOST', 'smtp.163.com'));
    $smtpHost = $smtpHostRaw !== '' ? $smtpHostRaw : 'smtp.163.com';
    $smtpUser = trim((string) env_value($env, 'SMTP_USER', ''));
    $smtpPass = trim((string) env_value($env, 'SMTP_PASS', ''));
    $mailFromRaw = trim((string) env_value($env, 'MAIL_FROM', $smtpUser));
    $mailFrom = $mailFromRaw !== '' ? $mailFromRaw : $smtpUser;
    $emailConfigured = $smtpHost !== '' && $smtpUser !== '' && $smtpPass !== '' && $mailFrom !== '';

    $emailCodeSecret = (string) env_value($env, 'EMAIL_CODE_SECRET', '');
    $internalToken = (string) env_value($env, 'INTERNAL_API_TOKEN', '');
    if ($internalToken === '') {
        $internalToken = $emailCodeSecret !== '' ? $emailCodeSecret : 'milearn-local-internal';
    }

    $pythonPort = (int) clamp_number(env_value($env, 'PYTHON_SERVICE_PORT', 3101), 1, 65535);
    $pythonUrl = trim((string) env_value($env, 'PYTHON_SERVICE_URL', ''));
    if ($pythonUrl === '') {
        $pythonUrl = 'http://127.0.0.1:' . $pythonPort;
    }
    $pythonUrl = rtrim($pythonUrl, '/');

    $aiTimeoutRaw = env_value($env, 'AI_TIMEOUT_MS', 120000);
    if ($aiTimeoutRaw === null || trim((string) $aiTimeoutRaw) === '') {
        $aiTimeoutRaw = 120000;
    }
    $aiTimeoutMs = (int) clamp_number($aiTimeoutRaw, 5000, 300000);
    $aiUpstreamRaw = trim((string) env_value($env, 'AI_UPSTREAM_URL', 'https://project-ai.cc.cd'));
    $aiUpstreamUrl = $aiUpstreamRaw !== '' ? $aiUpstreamRaw : 'https://project-ai.cc.cd';
    $aiModelRaw = trim((string) env_value($env, 'AI_MODEL', 'agnes-3.0-flash'));
    $aiModel = $aiModelRaw !== '' ? $aiModelRaw : 'agnes-3.0-flash';
    $emailTtlRaw = env_value($env, 'EMAIL_CODE_TTL_SECONDS', 600);
    if ($emailTtlRaw === null || trim((string) $emailTtlRaw) === '') {
        $emailTtlRaw = 600;
    }
    $emailCooldownRaw = env_value($env, 'EMAIL_CODE_COOLDOWN_SECONDS', 60);
    if ($emailCooldownRaw === null || trim((string) $emailCooldownRaw) === '') {
        $emailCooldownRaw = 60;
    }

    $config = [
        'root_dir' => $rootDir,
        'server_dir' => $serverDir,
        'port' => $port,
        'host' => $host,
        'data_dir' => $dataDir,
        'db_file' => $dataDir . '/milearn.json',
        'files_dir' => $dataDir . '/files',
        'lock_file' => $dataDir . '/.milearn.lock',
        'dist_dir' => $distDir,
        'session_days' => $sessionDays,
        'session_ms' => $sessionDays * 24 * 60 * 60 * 1000,
        'allow_registration' => (string) env_value($env, 'ALLOW_REGISTRATION', '1') !== '0',
        'cookie_secure_mode' => $cookieSecureMode,
        'cookie_same_site' => $cookieSameSite,
        'cors_origins' => $corsOrigins,
        'ai_upstream_url' => $aiUpstreamUrl,
        'ai_model' => $aiModel,
        'ai_api_key' => (string) env_value($env, 'AI_API_KEY', ''),
        'ai_secret_header' => (string) env_value($env, 'AI_SECRET_HEADER', 'X-MiLearn-Secret'),
        'ai_secret_value' => array_key_exists('AI_SECRET_VALUE', $env)
            ? (string) $env['AI_SECRET_VALUE']
            : 'milearn-secret-2024',
        'ai_timeout_ms' => $aiTimeoutMs,
        'smtp_host' => $smtpHost,
        'smtp_port' => $smtpPort,
        'smtp_secure' => $smtpSecure,
        'smtp_user' => $smtpUser,
        'smtp_pass' => $smtpPass,
        'mail_from' => $mailFrom,
        'email_configured' => $emailConfigured,
        'email_code_ttl_seconds' => (int) clamp_number($emailTtlRaw, 60, 3600),
        'email_code_cooldown_seconds' => (int) clamp_number($emailCooldownRaw, 10, 600),
        'internal_token' => $internalToken,
        'python_service_url' => $pythonUrl,
    ];

    return $config;
}

function now_iso(): string
{
    $now = DateTimeImmutable::createFromFormat('U.u', sprintf('%.6F', microtime(true)));
    if (!$now) {
        return gmdate('Y-m-d\TH:i:s') . '.000Z';
    }
    return $now->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s.v\Z');
}

function now_ms(): int
{
    return (int) floor(microtime(true) * 1000);
}

function safe_library_iso(mixed $value): string
{
    $text = trim((string) ($value ?? ''));
    if ($text === '') {
        return now_iso();
    }
    $timestamp = strtotime($text);
    if ($timestamp === false) {
        return now_iso();
    }
    return gmdate('Y-m-d\TH:i:s', $timestamp) . '.000Z';
}

function iso_from_timestamp(int $timestamp): string
{
    return gmdate('Y-m-d\TH:i:s', $timestamp) . '.000Z';
}

function utf8_length(string $value): int
{
    if (function_exists('mb_strlen')) {
        return (int) mb_strlen($value, 'UTF-8');
    }
    $count = preg_match_all('/./us', $value, $matches);
    return $count === false ? strlen($value) : (int) $count;
}

function utf8_substr(string $value, int $start, ?int $length = null): string
{
    if (function_exists('mb_substr')) {
        return $length === null
            ? mb_substr($value, $start, null, 'UTF-8')
            : mb_substr($value, $start, $length, 'UTF-8');
    }
    $chars = preg_split('//u', $value, -1, PREG_SPLIT_NO_EMPTY);
    if ($chars === false) {
        return $length === null ? substr($value, $start) : substr($value, $start, $length);
    }
    $slice = $length === null ? array_slice($chars, $start) : array_slice($chars, $start, $length);
    return implode('', $slice);
}

function strtolower_unicode(string $value): string
{
    if (function_exists('mb_strtolower')) {
        return mb_strtolower($value, 'UTF-8');
    }
    return strtolower($value);
}

function normalize_email(mixed $value): string
{
    return strtolower(trim((string) ($value ?? '')));
}

function normalize_display_name(mixed $value): string
{
    $text = trim((string) ($value ?? ''));
    if ($text === '') {
        return '';
    }
    $collapsed = preg_replace('/\s+/u', ' ', $text);
    return $collapsed === null ? $text : $collapsed;
}

function validate_email_address(mixed $value): string
{
    $email = normalize_email($value);
    if ($email === '' || strlen($email) > 254 || !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u', $email)) {
        throw new ApiException(400, '请输入有效的邮箱地址', 'invalid_email');
    }
    return $email;
}

function validate_password_value(mixed $value): string
{
    $password = (string) ($value ?? '');
    $length = utf8_length($password);
    if ($length < 8 || $length > 128) {
        throw new ApiException(400, '密码长度需要为 8–128 位', 'invalid_password');
    }
    return $password;
}

function normalize_code(mixed $value): string
{
    $code = trim((string) ($value ?? ''));
    if (!preg_match('/^\d{6}$/', $code)) {
        throw new ApiException(400, '请输入 6 位邮箱验证码', 'invalid_code');
    }
    return $code;
}

function public_user(array $user): array
{
    return [
        'id' => (string) ($user['id'] ?? ''),
        'email' => (string) ($user['email'] ?? ''),
        'displayName' => (string) ($user['displayName'] ?? ''),
        'createdAt' => (string) ($user['createdAt'] ?? ''),
    ];
}

function display_name_exists(array $db, string $displayName, ?string $exceptUserId = null): bool
{
    $normalized = strtolower_unicode(normalize_display_name($displayName));
    if ($normalized === '') {
        return false;
    }
    foreach (($db['users'] ?? []) as $user) {
        if (!is_array($user)) {
            continue;
        }
        if ($exceptUserId !== null && (string) ($user['id'] ?? '') === $exceptUserId) {
            continue;
        }
        $existing = strtolower_unicode(normalize_display_name($user['displayName'] ?? ''));
        if ($existing === $normalized) {
            return true;
        }
    }
    return false;
}

function validate_registration(array $db, array $body): array
{
    $email = validate_email_address($body['email'] ?? '');
    $password = validate_password_value($body['password'] ?? '');
    $displayName = normalize_display_name($body['displayName'] ?? '');
    if ($displayName === '') {
        $local = explode('@', $email)[0] ?? '';
        $displayName = normalize_display_name($local);
    }
    if ($displayName === '') {
        $displayName = '同学';
    }
    $length = utf8_length($displayName);
    if ($length < 1 || $length > 60) {
        throw new ApiException(400, '昵称长度需要为 1–60 个字符', 'invalid_display_name');
    }
    return [$email, $password, $displayName];
}

function uuid_v4(): string
{
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function base64url_encode(string $value): string
{
    return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

function request_method(): string
{
    return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
}

function request_header(string $name): string
{
    $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    if (isset($_SERVER[$serverKey])) {
        return (string) $_SERVER[$serverKey];
    }
    $upper = strtoupper(str_replace('-', '_', $name));
    if (isset($_SERVER[$upper])) {
        return (string) $_SERVER[$upper];
    }
    if ($name === 'Content-Type' && isset($_SERVER['CONTENT_TYPE'])) {
        return (string) $_SERVER['CONTENT_TYPE'];
    }
    if ($name === 'Content-Length' && isset($_SERVER['CONTENT_LENGTH'])) {
        return (string) $_SERVER['CONTENT_LENGTH'];
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $key => $value) {
                if (strcasecmp((string) $key, $name) === 0) {
                    return (string) $value;
                }
            }
        }
    }
    return '';
}

function request_path(): string
{
    $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
    $path = parse_url($uri, PHP_URL_PATH);
    return is_string($path) && $path !== '' ? $path : '/';
}

function request_query(): array
{
    $query = [];
    $uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
    $queryString = parse_url($uri, PHP_URL_QUERY);
    if (is_string($queryString) && $queryString !== '') {
        parse_str($queryString, $query);
    }
    return $query;
}

function client_ip(): string
{
    $forwarded = request_header('X-Forwarded-For');
    if ($forwarded !== '') {
        $first = trim(explode(',', $forwarded)[0]);
        if ($first !== '') {
            return $first;
        }
    }
    return (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

function send_json(int $status, mixed $payload): void
{
    http_response_code($status);
    $body = json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE,
    );
    if ($body === false) {
        $body = '{"error":{"message":"服务器内部错误","code":"internal_error"}}';
        http_response_code(500);
    }
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Length: ' . strlen($body));
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo $body;
}

function send_error(int $status, string $message, string $code = 'request_error'): void
{
    send_json($status, ['error' => ['message' => $message, 'code' => $code]]);
}

function apply_cors(array $config): void
{
    $origin = request_header('Origin');
    if ($origin === '') {
        return;
    }
    if (in_array('*', $config['cors_origins'], true) || in_array($origin, $config['cors_origins'], true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Credentials: true');
        header('Vary: Origin');
    }
}

function read_raw_body(int $maxBytes, string $tooLargeMessage = '请求内容过大', string $tooLargeCode = 'payload_too_large'): string
{
    $declared = (int) request_header('Content-Length');
    if ($declared > $maxBytes) {
        throw new ApiException(413, $tooLargeMessage, $tooLargeCode);
    }
    $stream = fopen('php://input', 'rb');
    if ($stream === false) {
        return '';
    }
    $body = '';
    try {
        while (!feof($stream)) {
            $chunk = fread($stream, 8192);
            if ($chunk === false) {
                break;
            }
            $body .= $chunk;
            if (strlen($body) > $maxBytes) {
                throw new ApiException(413, $tooLargeMessage, $tooLargeCode);
            }
        }
    } finally {
        fclose($stream);
    }
    return $body;
}

function read_json_body(int $maxBytes = MAX_JSON_BYTES): array
{
    $contentType = strtolower(request_header('Content-Type'));
    if (!str_contains($contentType, 'application/json')) {
        throw new ApiException(415, '请使用 JSON 提交请求', 'unsupported_media_type');
    }
    $raw = read_raw_body($maxBytes);
    if (trim($raw) === '') {
        return [];
    }
    try {
        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (Throwable) {
        throw new ApiException(400, '请求 JSON 格式不正确', 'invalid_json');
    }
    return is_array($decoded) ? $decoded : [];
}

/* ------------------------------------------------------------------ */
/* Cookie and session helpers                                          */
/* ------------------------------------------------------------------ */

function parse_cookies(): array
{
    $header = request_header('Cookie');
    $cookies = [];
    foreach (explode(';', $header) as $part) {
        $index = strpos($part, '=');
        if ($index === false) {
            continue;
        }
        $key = trim(substr($part, 0, $index));
        $value = trim(substr($part, $index + 1));
        if ($key !== '') {
            $cookies[$key] = $value;
        }
    }
    return $cookies;
}

function wants_secure_cookie(array $config): bool
{
    $mode = $config['cookie_secure_mode'];
    if ($mode === '1' || $mode === 'true') {
        return true;
    }
    if ($mode === '0' || $mode === 'false') {
        return false;
    }
    $forwardedProto = trim(explode(',', request_header('X-Forwarded-Proto'))[0] ?? '');
    if (strtolower($forwardedProto) === 'https') {
        return true;
    }
    $https = strtolower((string) ($_SERVER['HTTPS'] ?? ''));
    if ($https !== '' && $https !== 'off' && $https !== '0') {
        return true;
    }
    return strtolower((string) ($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https';
}

function session_cookie_value(array $config, string $token, bool $clear = false): string
{
    $secure = wants_secure_cookie($config) || $config['cookie_same_site'] === 'none';
    $sameSite = $config['cookie_same_site'] === 'lax'
        ? 'Lax'
        : ($config['cookie_same_site'] === 'strict' ? 'Strict' : 'None');
    $pieces = [
        COOKIE_NAME . '=' . ($clear ? '' : $token),
        'Path=/',
        'HttpOnly',
        'SameSite=' . $sameSite,
        $clear ? 'Max-Age=0' : 'Max-Age=' . (int) floor($config['session_ms'] / 1000),
    ];
    if ($clear) {
        $pieces[] = 'Expires=Thu, 01 Jan 1970 00:00:00 GMT';
    }
    if ($secure) {
        $pieces[] = 'Secure';
    }
    return implode('; ', $pieces);
}

function set_session_cookie(array $config, string $token, bool $clear = false): void
{
    header('Set-Cookie: ' . session_cookie_value($config, $token, $clear), false);
}

function hash_token(string $token): string
{
    return hash('sha256', $token);
}

function cleanup_expired_sessions(array &$db): void
{
    $now = now_ms();
    $db['sessions'] = array_values(array_filter(
        $db['sessions'],
        static fn ($session): bool => is_array($session) && (int) ($session['expiresAt'] ?? 0) > $now,
    ));
}

function create_session(array &$db, string $userId, array $config): string
{
    $token = base64url_encode(random_bytes(32));
    $tokenHash = hash_token($token);
    $now = now_ms();
    cleanup_expired_sessions($db);
    $db['sessions'][] = [
        'tokenHash' => $tokenHash,
        'userId' => $userId,
        'createdAt' => $now,
        'expiresAt' => $now + (int) $config['session_ms'],
    ];
    return $token;
}

function find_session_user(array $db, ?array &$authOut = null): ?array
{
    $cookies = parse_cookies();
    $token = $cookies[COOKIE_NAME] ?? '';
    if ($token === '') {
        return null;
    }
    $tokenHash = hash_token($token);
    $session = null;
    foreach (($db['sessions'] ?? []) as $entry) {
        if (is_array($entry) && hash_equals((string) ($entry['tokenHash'] ?? ''), $tokenHash)) {
            $session = $entry;
            break;
        }
    }
    if (!$session || (int) ($session['expiresAt'] ?? 0) <= now_ms()) {
        return null;
    }
    $userId = (string) ($session['userId'] ?? '');
    foreach (($db['users'] ?? []) as $user) {
        if (is_array($user) && (string) ($user['id'] ?? '') === $userId) {
            $authOut = ['user' => $user, 'session' => $session, 'tokenHash' => $tokenHash];
            return $user;
        }
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* JSON database and locks                                             */
/* ------------------------------------------------------------------ */

function default_db(): array
{
    return [
        'version' => 1,
        'users' => [],
        'sessions' => [],
        'data' => [],
        'library' => [],
    ];
}

function ensure_data_dirs(array $config): void
{
    if (!is_dir($config['data_dir'])) {
        @mkdir($config['data_dir'], 0700, true);
    }
    if (!is_dir($config['files_dir'])) {
        @mkdir($config['files_dir'], 0700, true);
    }
}

function open_db_lock(array $config, int $operation)
{
    ensure_data_dirs($config);
    $handle = @fopen($config['lock_file'], 'c');
    if ($handle === false) {
        throw new RuntimeException('无法打开数据库锁文件');
    }
    if (!@flock($handle, $operation)) {
        fclose($handle);
        throw new RuntimeException('无法锁定数据库');
    }
    return $handle;
}

function normalize_db(mixed $parsed): array
{
    if (!is_array($parsed)) {
        return default_db();
    }
    return [
        'version' => 1,
        'users' => is_array($parsed['users'] ?? null) ? array_values($parsed['users']) : [],
        'sessions' => is_array($parsed['sessions'] ?? null) ? array_values($parsed['sessions']) : [],
        'data' => is_array($parsed['data'] ?? null) ? $parsed['data'] : [],
        'library' => is_array($parsed['library'] ?? null) ? array_values($parsed['library']) : [],
    ];
}

function read_db_unlocked(array $config): array
{
    if (!is_file($config['db_file'])) {
        return default_db();
    }
    $text = @file_get_contents($config['db_file']);
    if ($text === false || trim($text) === '') {
        return default_db();
    }
    try {
        $parsed = json_decode($text, true, 512, JSON_THROW_ON_ERROR);
    } catch (Throwable $error) {
        error_log('无法读取数据库文件，将使用空数据库：' . $error->getMessage());
        return default_db();
    }
    return normalize_db($parsed);
}

function db_encode(array $db): string
{
    $payload = $db;
    if (empty($payload['data'])) {
        $payload['data'] = new stdClass();
    }
    if (isset($payload['data']) && is_array($payload['data'])) {
        foreach ($payload['data'] as $userId => $record) {
            if (!is_array($record)) {
                continue;
            }
            $snapshot = $record['snapshot'] ?? null;
            if (is_array($snapshot)) {
                $payload['data'][$userId]['snapshot'] = normalize_snapshot_objects($snapshot);
            }
        }
    }
    $json = json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE,
    );
    if ($json === false) {
        throw new RuntimeException('无法编码数据库');
    }
    return $json;
}

function write_db_unlocked(array $config, array $db): void
{
    ensure_data_dirs($config);
    $json = db_encode($db);
    $temp = $config['db_file'] . '.' . getmypid() . '.' . (int) floor(microtime(true) * 1000) . '.tmp';
    if (@file_put_contents($temp, $json, LOCK_EX) === false) {
        throw new RuntimeException('无法写入数据库');
    }
    @chmod($temp, 0600);
    if (!@rename($temp, $config['db_file'])) {
        @unlink($temp);
        throw new RuntimeException('无法替换数据库文件');
    }
}

function db_read(): array
{
    $config = app_config();
    $lock = open_db_lock($config, LOCK_SH);
    try {
        return read_db_unlocked($config);
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function db_mutate(callable $fn): mixed
{
    $config = app_config();
    $lock = open_db_lock($config, LOCK_EX);
    try {
        $db = read_db_unlocked($config);
        cleanup_expired_sessions($db);
        $result = $fn($db);
        write_db_unlocked($config, $db);
        return $result;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/* ------------------------------------------------------------------ */
/* Internal Python service                                             */
/* ------------------------------------------------------------------ */

function internal_request(
    string $method,
    string $path,
    mixed $payload = null,
    array $extraHeaders = [],
    ?string $rawBody = null,
    string $contentType = 'application/json',
    ?float $timeout = null,
): array {
    $config = app_config();
    $url = $config['python_service_url'] . $path;
    $headers = array_merge([
        'X-MiLearn-Internal: ' . $config['internal_token'],
        'Accept: application/json',
        'Connection: close',
    ], $extraHeaders);

    $body = '';
    if ($rawBody !== null) {
        $body = $rawBody;
        $headers[] = 'Content-Type: ' . $contentType;
    } elseif ($payload !== null) {
        $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($body === false) {
            $body = '{}';
        }
        $headers[] = 'Content-Type: application/json';
    }

    $http = [
        'method' => strtoupper($method),
        'header' => implode("\r\n", $headers),
        'ignore_errors' => true,
        'follow_location' => 0,
        'max_redirects' => 0,
        'timeout' => $timeout ?? 25.0,
    ];
    if ($body !== '' || in_array(strtoupper($method), ['POST', 'PUT', 'PATCH'], true)) {
        $http['content'] = $body;
    }
    $context = stream_context_create(['http' => $http]);
    $previousTimeout = ini_set('default_socket_timeout', (string) max(5, (int) ceil($timeout ?? 25.0)));
    $responseBody = @file_get_contents($url, false, $context);
    if ($previousTimeout !== false) {
        ini_set('default_socket_timeout', $previousTimeout);
    }
    $responseHeaders = $http_response_header ?? [];
    if ($responseBody === false || !is_array($responseHeaders) || count($responseHeaders) === 0) {
        return ['status' => 0, 'body' => '', 'content_type' => '', 'headers' => []];
    }
    $status = 0;
    $parsedHeaders = [];
    foreach ($responseHeaders as $line) {
        if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $line, $match)) {
            $status = (int) $match[1];
            $parsedHeaders = [];
            continue;
        }
        $pos = strpos($line, ':');
        if ($pos !== false) {
            $key = strtolower(trim(substr($line, 0, $pos)));
            $parsedHeaders[$key] = trim(substr($line, $pos + 1));
        }
    }
    return [
        'status' => $status,
        'body' => (string) $responseBody,
        'content_type' => (string) ($parsedHeaders['content-type'] ?? 'application/json; charset=utf-8'),
        'headers' => $parsedHeaders,
    ];
}

function internal_json(string $method, string $path, mixed $payload = null, ?float $timeout = null): array
{
    $response = internal_request($method, $path, $payload, [], null, 'application/json', $timeout);
    if ($response['status'] === 0) {
        throw new InternalServiceException('后端辅助服务暂时不可用，请稍后再试');
    }
    $decoded = json_decode($response['body'], true);
    return [
        'status' => $response['status'],
        'json' => is_array($decoded) ? $decoded : null,
        'body' => $response['body'],
        'content_type' => $response['content_type'],
    ];
}

function internal_expect_ok(
    string $method,
    string $path,
    mixed $payload = null,
    ?float $timeout = null,
): array {
    try {
        $response = internal_json($method, $path, $payload, $timeout);
    } catch (Throwable) {
        throw new ApiException(502, '后端辅助服务暂时不可用，请稍后再试', 'internal_service_unavailable');
    }
    if ($response['status'] >= 400 || $response['status'] < 200 || $response['status'] >= 300) {
        $error = $response['json']['error'] ?? null;
        $message = is_array($error) && is_string($error['message'] ?? null)
            ? $error['message']
            : '后端辅助服务暂时不可用，请稍后再试';
        $code = is_array($error) && is_string($error['code'] ?? null)
            ? $error['code']
            : 'internal_service_unavailable';
        throw new ApiException($response['status'] >= 400 ? $response['status'] : 502, $message, $code);
    }
    if (!is_array($response['json'])) {
        throw new ApiException(502, '后端辅助服务返回格式不正确', 'internal_service_unavailable');
    }
    return $response['json'];
}

function rate_limit(string $key, int $limit, int $windowMs): bool
{
    $config = app_config();
    try {
        $response = internal_json('POST', '/internal/rate-limit', [
            'key' => $key,
            'limit' => $limit,
            'window_ms' => $windowMs,
        ], 5.0);
    } catch (Throwable) {
        throw new ApiException(502, '后端辅助服务暂时不可用，请稍后再试', 'internal_service_unavailable');
    }
    if ($response['status'] !== 200 || !is_array($response['json'])) {
        throw new ApiException(502, '后端辅助服务暂时不可用，请稍后再试', 'internal_service_unavailable');
    }
    return (bool) ($response['json']['allowed'] ?? false);
}

function python_hash_password(string $password): string
{
    $data = internal_expect_ok('POST', '/internal/password/hash', ['password' => $password], 15.0);
    if (!is_string($data['hash'] ?? null) || $data['hash'] === '') {
        throw new ApiException(502, '密码服务返回异常', 'internal_service_unavailable');
    }
    return $data['hash'];
}

function python_verify_password(string $password, string $hash): bool
{
    $data = internal_expect_ok('POST', '/internal/password/verify', [
        'password' => $password,
        'hash' => $hash,
    ], 15.0);
    return (bool) ($data['valid'] ?? false);
}

function python_verify_email_code(string $email, string $purpose, string $code): void
{
    internal_expect_ok('POST', '/internal/email-code/verify', [
        'email' => $email,
        'purpose' => $purpose,
        'code' => $code,
    ], 10.0);
}

function python_health(): array
{
    try {
        $response = internal_request(
            'GET',
            '/internal/health',
            null,
            [],
            null,
            'application/json',
            2.0,
        );
        if ($response['status'] !== 200) {
            return ['ok' => false];
        }
        $decoded = json_decode($response['body'], true);
        return is_array($decoded) ? $decoded : ['ok' => false];
    } catch (Throwable) {
        return ['ok' => false];
    }
}

/* ------------------------------------------------------------------ */
/* Shared knowledge library                                            */
/* ------------------------------------------------------------------ */

function fullwidth_ascii_fallback(string $text): string
{
    $text = str_replace("\xE3\x80\x80", ' ', $text);
    $converted = preg_replace_callback(
        '/[\x{FF01}-\x{FF5E}]/u',
        static function (array $match): string {
            $ch = $match[0];
            if (strlen($ch) !== 3) {
                return $ch;
            }
            $code = ((ord($ch[0]) & 0x0f) << 12)
                | ((ord($ch[1]) & 0x3f) << 6)
                | (ord($ch[2]) & 0x3f);
            return chr($code - 0xfee0);
        },
        $text,
    );
    return is_string($converted) ? $converted : $text;
}

function normalize_library_title(mixed $value): string
{
    $text = (string) ($value ?? '');
    if (class_exists('Normalizer')) {
        $normalized = Normalizer::normalize($text, Normalizer::FORM_KC);
        if (is_string($normalized)) {
            $text = $normalized;
        }
    } else {
        $text = fullwidth_ascii_fallback($text);
    }
    $stripped = preg_replace('/[\s\p{P}\p{S}]+/u', '', $text);
    if ($stripped === null) {
        $stripped = preg_replace('/\s+/', '', $text) ?? $text;
    }
    $lower = strtolower_unicode($stripped);
    return utf8_substr($lower, 0, LIBRARY_MAX_TITLE_CHARS);
}

function library_key(string $subjectId, string $title): string
{
    $normalized = normalize_library_title($title);
    if ($normalized === '') {
        return '';
    }
    return $subjectId . ':' . $normalized;
}

function library_item_id(string $subjectId, string $title): string
{
    $hash = hash('sha256', $subjectId . "\n" . normalize_library_title($title));
    return 'lib_' . substr($hash, 0, 18);
}

function knowledge_quality_score(string $content): int
{
    $score = 0;
    $length = utf8_length($content);
    if ($length >= 80) {
        $score++;
    }
    if ($length >= 200) {
        $score++;
    }
    if ($length >= 400) {
        $score++;
    }
    if (preg_match('/^#{1,4}\s+\S/mu', $content)) {
        $score++;
    }
    if (preg_match('/^\s*(?:[-*]|\d+[.、])\s+\S/mu', $content)) {
        $score++;
    }
    if (preg_match('/(易错|公式|定义|条件|自测|例题)/u', $content)) {
        $score++;
    }
    return $score;
}

function sanitize_shared_knowledge(mixed $value): ?array
{
    if (!is_array($value) || ($value['shared'] ?? null) !== true) {
        return null;
    }
    $subjectId = (string) ($value['subjectId'] ?? '');
    if (!in_array($subjectId, LIBRARY_SUBJECTS, true)) {
        return null;
    }
    $title = trim((string) ($value['title'] ?? ''));
    $title = preg_replace('/\s+/u', ' ', $title) ?? $title;
    $title = utf8_substr($title, 0, LIBRARY_MAX_TITLE_CHARS);
    $content = str_replace("\r\n", "\n", (string) ($value['content'] ?? ''));
    $content = trim($content);
    $content = utf8_substr($content, 0, LIBRARY_MAX_CONTENT_CHARS);
    if ($title === '' || utf8_length($content) < LIBRARY_MIN_CONTENT_CHARS) {
        return null;
    }
    $source = (string) ($value['source'] ?? 'manual');
    if (!in_array($source, ['manual', 'photo', 'import', 'library'], true)) {
        $source = 'manual';
    }
    $rawId = (string) ($value['id'] ?? '');
    $knowledgeId = preg_match('/^[A-Za-z0-9_-]{1,120}$/', $rawId)
        ? $rawId
        : 'shared_' . substr(hash('sha256', $subjectId . "\n" . $title . "\n" . $content), 0, 18);
    return [
        'knowledgeId' => $knowledgeId,
        'subjectId' => $subjectId,
        'title' => $title,
        'content' => $content,
        'source' => $source,
        'updatedAt' => safe_library_iso($value['updatedAt'] ?? $value['createdAt'] ?? null),
        'qualityScore' => knowledge_quality_score($content),
    ];
}

function is_better_contribution(array $candidate, ?array $current): bool
{
    if ($current === null) {
        return true;
    }
    $candidateQuality = (int) ($candidate['qualityScore'] ?? 0);
    $currentQuality = (int) ($current['qualityScore'] ?? 0);
    if ($candidateQuality !== $currentQuality) {
        return $candidateQuality > $currentQuality;
    }
    $candidateLength = utf8_length((string) ($candidate['content'] ?? ''));
    $currentLength = utf8_length((string) ($current['content'] ?? ''));
    if ($candidateLength !== $currentLength) {
        return $candidateLength > $currentLength;
    }
    return (string) ($candidate['updatedAt'] ?? '') > (string) ($current['updatedAt'] ?? '');
}

function refresh_library_item(array &$item): void
{
    $contributions = is_array($item['contributions'] ?? null) ? $item['contributions'] : [];
    if (count($contributions) === 0) {
        return;
    }
    $best = null;
    $updatedAt = '';
    foreach ($contributions as $contribution) {
        if (!is_array($contribution)) {
            continue;
        }
        if (is_better_contribution($contribution, $best)) {
            $best = $contribution;
        }
        $stamp = (string) ($contribution['updatedAt'] ?? '');
        if ($stamp > $updatedAt) {
            $updatedAt = $stamp;
        }
    }
    if ($best === null) {
        return;
    }
    $item['title'] = $best['title'] ?? '';
    $item['content'] = $best['content'] ?? '';
    $item['source'] = $best['source'] ?? 'manual';
    $item['qualityScore'] = (int) ($best['qualityScore'] ?? 0);
    $item['updatedAt'] = $updatedAt !== '' ? $updatedAt : ($best['updatedAt'] ?? now_iso());
    if (empty($item['createdAt'])) {
        $item['createdAt'] = $best['updatedAt'] ?? now_iso();
    }
}

function library_author_names(array $db, array $item): array
{
    $names = [];
    $seen = [];
    foreach (($item['contributions'] ?? []) as $contribution) {
        if (!is_array($contribution)) {
            continue;
        }
        $userId = (string) ($contribution['userId'] ?? '');
        $currentUser = null;
        foreach (($db['users'] ?? []) as $user) {
            if (is_array($user) && (string) ($user['id'] ?? '') === $userId) {
                $currentUser = $user;
                break;
            }
        }
        $displayName = $currentUser['displayName'] ?? $contribution['displayName'] ?? '';
        $name = normalize_display_name($displayName);
        if ($name === '') {
            $name = '匿名同学';
        }
        if (!isset($seen[$name])) {
            $seen[$name] = true;
            $names[] = $name;
        }
    }
    return $names;
}

function public_library_item(array $db, array $item): array
{
    return [
        'id' => (string) ($item['id'] ?? ''),
        'subjectId' => (string) ($item['subjectId'] ?? ''),
        'title' => (string) ($item['title'] ?? ''),
        'content' => (string) ($item['content'] ?? ''),
        'source' => (string) ($item['source'] ?? 'manual'),
        'qualityScore' => (int) ($item['qualityScore'] ?? 0),
        'authors' => library_author_names($db, $item),
        'createdAt' => (string) ($item['createdAt'] ?? ''),
        'updatedAt' => (string) ($item['updatedAt'] ?? ''),
    ];
}

function sync_library_from_snapshot(array &$db, array $user, array $snapshot): void
{
    if (!array_key_exists('knowledge', $snapshot) || !is_array($snapshot['knowledge'])) {
        return;
    }
    $incoming = [];
    foreach ($snapshot['knowledge'] as $raw) {
        $point = sanitize_shared_knowledge($raw);
        if ($point === null) {
            continue;
        }
        $key = library_key($point['subjectId'], $point['title']);
        if ($key === '') {
            continue;
        }
        $contribution = $point;
        $contribution['userId'] = (string) ($user['id'] ?? '');
        $contribution['displayName'] = (string) ($user['displayName'] ?? '');
        if (!isset($incoming[$key]) || is_better_contribution($contribution, $incoming[$key])) {
            $incoming[$key] = $contribution;
        }
    }

    $userId = (string) ($user['id'] ?? '');
    foreach ($db['library'] as &$item) {
        if (!is_array($item)) {
            $item = [];
        }
        $contributions = is_array($item['contributions'] ?? null) ? $item['contributions'] : [];
        $item['contributions'] = array_values(array_filter(
            $contributions,
            static fn ($contribution): bool => is_array($contribution)
                && (string) ($contribution['userId'] ?? '') !== $userId,
        ));
    }
    unset($item);

    foreach ($incoming as $key => $contribution) {
        $foundIndex = null;
        foreach ($db['library'] as $index => $item) {
            if (is_array($item) && (string) ($item['key'] ?? '') === $key) {
                $foundIndex = $index;
                break;
            }
        }
        if ($foundIndex === null) {
            $db['library'][] = [
                'id' => library_item_id($contribution['subjectId'], $contribution['title']),
                'key' => $key,
                'subjectId' => $contribution['subjectId'],
                'title' => $contribution['title'],
                'content' => $contribution['content'],
                'source' => $contribution['source'],
                'qualityScore' => $contribution['qualityScore'],
                'contributions' => [],
                'createdAt' => now_iso(),
                'updatedAt' => $contribution['updatedAt'],
            ];
            $foundIndex = count($db['library']) - 1;
        }
        $db['library'][$foundIndex]['contributions'][] = $contribution;
        refresh_library_item($db['library'][$foundIndex]);
    }

    $db['library'] = array_values(array_filter(
        $db['library'],
        static fn ($item): bool => is_array($item)
            && is_array($item['contributions'] ?? null)
            && count($item['contributions']) > 0,
    ));

    if (count($db['library']) > LIBRARY_MAX_ITEMS) {
        usort($db['library'], static function (array $a, array $b): int {
            $qa = (int) ($a['qualityScore'] ?? 0);
            $qb = (int) ($b['qualityScore'] ?? 0);
            if ($qa !== $qb) {
                return $qb <=> $qa;
            }
            return strcmp((string) ($b['updatedAt'] ?? ''), (string) ($a['updatedAt'] ?? ''));
        });
        $db['library'] = array_slice($db['library'], 0, LIBRARY_MAX_ITEMS);
    }
}

function list_library(array $db, array $query, array $config): array
{
    $subject = trim((string) ($query['subject'] ?? ''));
    if ($subject !== '' && !in_array($subject, LIBRARY_SUBJECTS, true)) {
        throw new ApiException(400, '学科筛选不正确', 'invalid_subject');
    }
    $needle = strtolower_unicode(trim((string) ($query['q'] ?? '')));
    $limit = (int) clamp_number($query['limit'] ?? 500, 1, LIBRARY_MAX_ITEMS);
    $items = [];
    foreach ($db['library'] as $item) {
        if (!is_array($item)) {
            continue;
        }
        $public = public_library_item($db, $item);
        if ($subject !== '' && $public['subjectId'] !== $subject) {
            continue;
        }
        if ($needle !== '') {
            $haystack = strtolower_unicode(
                $public['title'] . "\n" . $public['content'] . "\n" . implode("\n", $public['authors']),
            );
            if (!str_contains($haystack, $needle)) {
                continue;
            }
        }
        $items[] = $public;
    }
    usort($items, static function (array $a, array $b): int {
        if ($b['qualityScore'] !== $a['qualityScore']) {
            return $b['qualityScore'] <=> $a['qualityScore'];
        }
        return strcmp((string) $b['updatedAt'], (string) $a['updatedAt']);
    });
    $total = count($items);
    return ['items' => array_slice($items, 0, $limit), 'total' => $total];
}

/* ------------------------------------------------------------------ */
/* Material files                                                      */
/* ------------------------------------------------------------------ */

function safe_material_id(mixed $value): bool
{
    return (bool) preg_match('/^[A-Za-z0-9_-]{1,120}$/', (string) ($value ?? ''));
}

function prune_user_files(array $config, string $userId, array $keepIds): void
{
    $directory = $config['files_dir'] . '/' . $userId;
    if (!is_dir($directory)) {
        return;
    }
    $entries = @scandir($directory);
    if (!is_array($entries)) {
        return;
    }
    foreach ($entries as $file) {
        if ($file === '.' || $file === '..') {
            continue;
        }
        if (!isset($keepIds[$file])) {
            @unlink($directory . '/' . $file);
        }
    }
}

function snapshot_material_ids(mixed $snapshot): array
{
    $ids = [];
    if (!is_array($snapshot) || !is_array($snapshot['materials'] ?? null)) {
        return $ids;
    }
    foreach ($snapshot['materials'] as $material) {
        if (is_array($material) && is_string($material['id'] ?? null) && safe_material_id($material['id'])) {
            $ids[$material['id']] = true;
        }
    }
    return $ids;
}

function find_user_index_by_email(array $db, string $email): ?int
{
    $normalized = normalize_email($email);
    foreach (($db['users'] ?? []) as $index => $user) {
        if (is_array($user) && normalize_email($user['email'] ?? '') === $normalized) {
            return (int) $index;
        }
    }
    return null;
}

function find_user_by_email(array $db, string $email): ?array
{
    $index = find_user_index_by_email($db, $email);
    return $index === null ? null : $db['users'][$index];
}

function normalize_snapshot_objects(mixed $snapshot): mixed
{
    if (!is_array($snapshot)) {
        return $snapshot;
    }
    if (array_key_exists('settings', $snapshot) && is_array($snapshot['settings'])) {
        $snapshot['settings'] = (object) $snapshot['settings'];
    }
    if (isset($snapshot['exams']) && is_array($snapshot['exams'])) {
        foreach ($snapshot['exams'] as $index => $exam) {
            if (is_array($exam) && array_key_exists('subjects', $exam) && is_array($exam['subjects'])) {
                $snapshot['exams'][$index]['subjects'] = (object) $exam['subjects'];
            }
        }
    }
    return $snapshot;
}

function snapshot_for_output(mixed $snapshot): mixed
{
    return normalize_snapshot_objects($snapshot);
}
