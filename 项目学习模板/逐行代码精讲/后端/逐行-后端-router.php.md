---
title: "逐行精讲：`server/router.php`"
tags:
  - MiLearn
  - 逐行代码精讲
  - 后端
  - PHP
source_file: server/router.php
line_range: "1-681"
aliases:
  - router.php逐行精讲
---

# 逐行精讲：`server/router.php`

> [!abstract] 本篇讲什么
> `server/router.php` 是 MiLearn 后端唯一的 HTTP 入口：它既给构建后的前端提供静态文件，也分发 `/api/*` 公共接口，并在 Cookie 会话鉴权后处理云端快照、资料文件和 AI 代理请求。
> 读完本篇，你能逐行看懂静态文件的安全与缓存策略、公开/受保护路由的边界、各 `handle_*` 函数的校验顺序、统一 JSON 错误格式、CORS 与 Cookie 细节，以及最外层异常兜底如何把内部异常转成用户能看懂的响应。

关联教程：[[后端-PHP公共接口]]、[[后端-Python辅助服务]]、[[后端-数据结构与持久化]]、[[后端-安全与配置]]、[[从访问到登录-全栈链路]]

## 文件职责与整体流程

- **输入**：PHP 内置服务器把每个 HTTP 请求都交给本文件；请求信息来自 `$_SERVER`，请求体来自 `php://input`，配置与数据库/文件操作由 `server/lib.php` 提供。
- **输出**：静态资源直接输出 HTML/JS/CSS/图片等字节流；接口通过 `send_json`/`send_error` 输出统一 JSON，AI 与文件下载则原样透传响应体。
- **协作关系**：本文件依赖 `lib.php` 中的 `db_read`、`db_mutate`、会话/Cookie 工具、`internal_*` HTTP 客户端等；密码哈希、邮箱验证码和 AI 上游由本机 Python 服务完成；快照持久化到 `server/data/milearn.json`，资料文件落到 `server/data/files/<用户ID>/`。
- **本段范围**：原文件第 1–681 行，也就是整个 `server/router.php`，没有分段。
- **阅读主线**：先看顶部环境与静态文件服务，再看各个公开 API 处理函数，最后看 `route_api` 的路由顺序和文件末尾的统一异常捕获。

```mermaid
flowchart TD
    A[HTTP 请求] --> B[route_request]
    B --> C[app_config 读取配置]
    C --> D[apply_cors 按 Origin 加 CORS 头]
    D --> E{路径以 /api/ 开头?}
    E -- 否 --> F[serve_static<br/>GET/HEAD 静态文件与 index.html]
    E -- 是 --> G[route_api]
    G --> H[OPTIONS 预检 204]
    G --> I[公开认证路由<br/>health / email-code / register / login / reset / logout / me]
    G --> J[统一从 Cookie 查会话用户]
    J -- 无会话 --> K[401 unauthorized]
    J -- 有会话 --> L[受保护路由<br/>library / data / files / ai]
    L --> M[handle_* 处理函数]
    M --> N[(milearn.json + 文件目录)]
    M --> O[Python 本机服务]
    F/G/M --> P[顶层 try/catch<br/>ApiException / InternalServiceException / Throwable]
```

## 逐行讲解

### 第 1-20 行：入口声明、错误显示与加载公共库
{{source}}
- **第 1 行 `<?php`**：打开 PHP 模式。本文件作为内置服务器的路由脚本运行，每次请求都会从头执行。
- **第 2 行 `declare(strict_types=1);`**：开启严格标量类型模式。此后本文件内调用带 `string`/`int` 等类型声明的函数时，不会悄悄把 `"1"` 转成 `1`；注意这个声明只约束本文件中的调用，`lib.php` 自己也单独声明了严格模式。
- **第 3 行**：空行，仅作视觉分隔。
- **第 4–12 行**：块注释说明文件用途和启动方式：`php -S 0.0.0.0:3000 -t dist server/router.php`。它概括了三大职责——提供构建好的 Vite 前端、暴露公共 JSON API、把密码/邮箱/AI 工作转交给只监听本机的 Python 服务。项目的 `start.sh` 会加上更多 `-d` 参数来启动同一入口。
- **第 13 行**：空行。
- **第 14 行 `ini_set('display_errors', '0');`**：关闭“把 PHP 错误详情输出到响应”。否则未捕获的警告或路径信息可能直接泄露给浏览器，也会破坏 JSON 格式。
- **第 15 行 `ini_set('log_errors', '1');`**：仍然把错误写入 PHP 错误日志，方便管理员排查，做到“对用户隐藏、对运维保留”。
- **第 16 行 `error_reporting(E_ALL);`**：让 PHP 报告所有级别错误。配合上一行的“只记录不显示”，既能留下诊断信息，又不会污染响应。
- **第 17 行 `set_time_limit(180);`**：把脚本最长执行时间设为 180 秒，给大文件上传、同步和 AI 请求留出时间；它只影响 PHP 进程等待/执行时长，不等于客户端超时。
- **第 18 行**：空行。
- **第 19 行 `require __DIR__ . '/lib.php';`**：引入同目录的公共库。`__DIR__` 是当前文件所在绝对目录，因此不依赖启动时的当前工作目录。`require` 失败会直接终止；加载后本文件才能使用 `ApiException`、`COOKIE_NAME`、`MAX_*` 常量以及各类工具函数。
- **第 20 行**：空行，分隔常量定义。

### 第 21-42 行：静态文件 MIME 类型表
{{source}}
- **第 21 行**：声明全局常量数组 `MIME_TYPES`，键是“不带点的小写扩展名”，值是响应头中的 `Content-Type`。使用 `const` 而不是变量，表示这份映射在整次请求中不可修改。
- **第 22–25 行**：网页与脚本类型。`html` 用 `text/html; charset=utf-8`；`js` 和 `mjs` 都使用现代标准值 `text/javascript; charset=utf-8`；`css` 用 `text/css; charset=utf-8`。显式写出 UTF-8，避免中文页面乱码。
- **第 26–27 行**：`json` 用 `application/json; charset=utf-8`；`svg` 用 `image/svg+xml`（SVG 本质是 XML 图片，不带脚本上下文语义）。
- **第 28–33 行**：常见图片类型：`png`、`jpg`、`jpeg`、`webp`、`gif`、`ico` 分别对应标准 MIME；`jpg` 与 `jpeg` 两种写法都覆盖到。
- **第 34–37 行**：字体类型：`woff`、`woff2`、`ttf`、`otf`，让浏览器正确识别字体文件。
- **第 38–39 行**：`txt` 使用纯文本且标明 UTF-8；`map` 是构建产物里的 Source Map，内容实际是 JSON，因此也用 `application/json; charset=utf-8`。
- **第 40 行**：`wasm` 使用 `application/wasm`，浏览器会据此启用 WebAssembly 流式编译。
- **第 41–42 行**：第 41 行用 `];` 结束数组；第 42 行是空行。表中没有的扩展名不会报错，`serve_static` 第 79 行会回退成 `application/octet-stream`。

### 第 43-64 行：`serve_static` 方法限制、路径解码与构建目录检查
{{source}}
- **第 43 行**：定义 `serve_static(string $pathname, string $method, array $config): void`。三个参数分别是 URL 中的路径、已转大写的 HTTP 方法、应用配置；`void` 表示直接向客户端写响应，不返回值。
- **第 44 行 `{`**：函数体开始。
- **第 45–48 行**：只允许 `GET` 和 `HEAD`；其他方法（如 `POST`、`DELETE`）统一返回 `405`，消息“请求方法不支持”，错误码 `method_not_allowed`，然后 `return`。`HEAD` 的含义是“只要响应头、不要响应体”，后面的输出逻辑会专门处理。
- **第 49 行 `$decoded = rawurldecode($pathname);`**：把 `%20`、`%E4%B8%AD` 这类百分号编码解码成真实字符，用于匹配磁盘文件名。这里用 `rawurldecode` 而不是 `urldecode`，所以路径里的 `+` 不会被错误转换成空格。
- **第 50–53 行**：解码后若包含 NUL 字节 `\0`（例如请求 `/a%00b`），立即返回 `400`、消息“路径不正确”、错误码 `invalid_path`。这是防御性检查，避免空字节造成底层文件接口对路径截断或行为不一致。
- **第 54–55 行**：取出配置里的 `dist_dir`（前端构建输出目录，默认项目根的 `dist`），再用 `realpath` 解析成真实绝对路径并确认目录存在。`realpath` 会展开 `..` 和符号链接。
- **第 56–64 行**：如果 `$realDist === false`，说明目录不存在，返回 `503` JSON，说明“前端尚未构建，请先在项目根目录运行 npm run build”，错误码 `frontend_not_built`。注意这里直接用 `send_json` 手写完整 `error` 对象，而不是 `send_error`，但最终 JSON 结构与其他错误一致。第 64 行 `}` 结束这个判断，随后继续处理静态文件。

### 第 65-99 行：解析目标文件、防目录穿越并输出静态资源
{{source}}
- **第 65 行**：`ltrim($decoded, '/')` 去掉开头的斜杠，得到相对 `dist` 的路径。例如 `/assets/app.js` 变成 `assets/app.js`，根路径 `/` 变成空字符串。
- **第 66 行**：拼出候选磁盘路径。相对路径为空（访问根路径）时映射到 `dist/index.html`；否则拼接为 `dist/<相对路径>`。这里只把根路径直接映射到首页，后续还有“找不到再回退首页”的逻辑。
- **第 67 行**：`realpath($candidate)` 解析候选路径的 `..`、符号链接并确认文件/目录是否真实存在；不存在或无法解析时返回 `false`。
- **第 68 行**：当真实路径存在时进入处理分支；不存在则跳过整个块，去后面判断 404 或回退首页。
- **第 69 行**：构造目录前缀 `$realDist . DIRECTORY_SEPARATOR`，末尾带路径分隔符，防止用字符串前缀误判同级目录（例如 `/app/dist2` 不能被当成 `/app/dist` 内部）。
- **第 70–73 行**：如果目标不等于 `dist` 目录本身，且真实路径不以 `$prefix` 开头，说明路径穿越到了 `dist` 之外（例如 `/../server/.env` 或符号链接指向外部），返回 `400`“路径不正确”/`invalid_path` 并返回。允许等于 `$realDist` 只是让目录路径继续往下走，后面 `is_file` 不会把它当文件输出。
- **第 74–75 行**：确认目标是普通文件后，取真实路径的小写扩展名。使用 `$realTarget` 而不是用户输入路径，保证判定基于最终文件。
- **第 76 行**：`$isHashedAsset = str_starts_with($pathname, '/assets/');` 判断请求路径是否位于 Vite 构建输出常见的 `/assets/` 下。构建工具会给这些文件名加内容哈希，因此内容变化时文件名也变化，可以长期缓存。
- **第 77 行**：读取文件大小，`filesize` 在失败时可能返回 `false`，下一行会兜底成 0。
- **第 78 行**：设置状态码 `200`。
- **第 79 行**：根据扩展名查 `MIME_TYPES`，没有命中就用 `application/octet-stream` 作为下载型二进制流，避免浏览器猜测类型。
- **第 80 行**：设置 `Content-Length`，告诉客户端响应体的确切字节数；`$size === false` 时写 0。
- **第 81–85 行**：设置 `Cache-Control`：`/assets/` 下使用 `public, max-age=31536000, immutable`（缓存一年且不再验证）；其他静态文件（如根目录图标、未哈希文件）使用 `no-cache`，意思是“可以缓存，但每次使用前要向服务器确认有没有更新”，不是完全不保存。这样发布新版本后 `index.html` 不会被旧缓存长期卡住。
- **第 86 行 `X-Content-Type-Options: nosniff`**：禁止浏览器无视 `Content-Type` 去嗅探内容，降低把文本当脚本执行的风险。
- **第 87 行 `Referrer-Policy: strict-origin-when-cross-origin`**：跨站跳转时只发送来源站点信息，减少完整 URL 泄露。
- **第 88 行 `X-Frame-Options: SAMEORIGIN`**：只允许同源页面用 `<iframe>` 嵌入，防止点击劫持。
- **第 89–95 行**：如果不是 `HEAD`（也就是 `GET`），用 `@fopen(..., 'rb')` 以二进制只读打开文件；成功时 `fpassthru` 直接把文件内容流式写出并 `fclose`，不把整个文件一次性读进内存。`@` 抑制文件系统警告，避免破坏响应；如果打开失败，状态码和头部已经发送，函数仍会返回空正文，这是实现上的一个小边界。
- **第 96 行**：文件已处理完毕，直接 `return`，不再走后面的 404 或首页回退。
- **第 97 行 `}`**：结束 `is_file` 分支。
- **第 98 行 `}`**：结束 `realpath !== false` 分支。
- **第 99 行**：空行，分隔下一段兜底逻辑。

### 第 100-115 行：带扩展名缺失文件返回 404，以及首页文件缺失的 503
{{source}}
- **第 100 行 `$looksLikeAsset = pathinfo($relative, PATHINFO_EXTENSION) !== '';`**：检查请求的相对路径是否带扩展名。像 `/assets/index-abc.js`、`/favicon.ico`、`/foo.png` 都算“看起来像资源文件”；像 `/`、`/settings` 这种无扩展名路径不算。
- **第 101–104 行**：如果它“看起来像文件”但前面 `realpath` 没找到，就返回 `404`、消息“文件不存在”、错误码 `not_found`，并结束。这样可以避免请求不存在的 JS/CSS 时错误地拿到一份 HTML，导致浏览器报语法错误。注意这里静态路径的 404 也是 JSON 错误格式。
- **第 105 行**：空行。
- **第 106 行**：计算首页文件的磁盘路径 `dist/index.html`。
- **第 107–115 行**：如果首页也不存在（例如 `dist` 目录存在但没有构建产物），返回 `503` 和 `frontend_not_built` 的同一套提示。这里分两种情况：整个 `dist` 不存在时在第 56–64 行就报错；`dist` 存在但 `index.html` 缺失时在这里报错。第 115 行结束该判断。

### 第 116-131 行：输出 `index.html`（GET/HEAD 与安全响应头）
{{source}}
- **第 116 行**：取首页文件大小，准备写入 `Content-Length`。
- **第 117 行**：设置 `200` 状态码。
- **第 118 行**：指定 `Content-Type: text/html; charset=utf-8`，保证 HTML 中的中文正常显示。
- **第 119 行**：写入 `Content-Length`，`filesize` 失败时回退为 0。
- **第 120 行**：`Cache-Control: no-cache`。首页引用了带哈希的 JS/CSS 文件名，发布后必须让浏览器重新获取最新 HTML，所以不能给长期强缓存。
- **第 121–123 行**：分别加 `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: SAMEORIGIN`，与静态文件分支保持一致的安全基线。
- **第 124–130 行**：`HEAD` 请求只发头部不发正文；其他允许的方法（这里是 `GET`）用 `@fopen` 二进制打开、`fpassthru` 输出、`fclose` 关闭。失败时同样已经被前面的状态码“锁定”，不会改成 500。
- **第 131 行 `}`**：结束 `serve_static` 函数。

### 第 132-152 行：公开 API 分隔注释与健康检查 `handle_health`
{{source}}
- **第 132 行**：空行。
- **第 133–135 行**：视觉分隔注释，标记下面开始是公开 API 的处理函数。它们不在本节被调用，而是在后面的 `route_api` 中分发。
- **第 136 行**：空行。
- **第 137 行**：定义 `handle_health(array $config): void`。这是健康检查处理函数，路由层仅允许 `GET /api/health`，且不需要登录。
- **第 138 行 `{`**：函数体开始。
- **第 139 行 `$db = db_read();`**：以共享锁读取当前 JSON 数据库（会经过 `normalize_db` 规范化），用于返回精选知识库条目数量。读取也会获取锁并确保数据目录/锁文件可用。
- **第 140 行 `$python = python_health();`**：调用 Python 服务 `/internal/health`，超时 2 秒；`python_health` 内部吞掉异常，失败时返回 `['ok' => false]`，所以健康检查本身不会因此 500。
- **第 141–151 行**：以 `200` 返回健康信息 JSON：
  - **第 142–143 行**：`ok: true`、`service: 'milearn'`，表示 PHP 路由进程可响应。
  - **第 144 行**：`version: 1`，接口版本号。
  - **第 145 行**：`registration` 表示是否允许注册，来自配置 `allow_registration`。
  - **第 146 行**：`emailConfigured` 表示 SMTP 发信配置是否齐全，来自配置计算好的布尔值，不会暴露账号密码。
  - **第 147 行**：`aiConfigured` 仅判断 `ai_upstream_url` 是否非空，并不真正探测上游 AI 是否可用，也不暴露 API Key。
  - **第 148 行**：`libraryCount` 返回共享精选知识库条目总数。
  - **第 149 行**：`pythonService` 把 `python_health()` 的 `ok` 强转布尔，前端/运维可据此判断辅助服务是否在线。
  - **第 150 行**：`time` 用 `now_iso()` 返回 UTC ISO 8601 时间（带毫秒和 `Z`），统一时间格式。
  - **第 151–152 行**：第 151 行结束 `send_json` 调用，第 152 行结束函数。健康检查即便 Python 不在线也返回 200，只是 `pythonService` 为 `false`，监控时要看字段而不是只看 HTTP 状态码。

### 第 153-176 行：发送邮箱验证码（配置、IP 限流、用途校验与注册开关）
{{source}}
- **第 153 行**：空行。
- **第 154 行**：定义 `handle_send_email_code(array $config): void`，对应 `POST /api/auth/email-code`。
- **第 155 行 `{`**：函数体开始。
- **第 156–159 行**：先检查 `email_configured`。如果 SMTP 主机、账号、密码、发件人任一未配置，直接返回 `503`、消息“服务器尚未配置发信邮箱，请联系管理员”、错误码 `email_not_configured`，避免继续做无意义的限流和解析。
- **第 160–163 行**：按客户端 IP 限流：键是 `email-code:<客户端IP>`，15 分钟内最多 12 次（`15 * 60 * 1000` 毫秒）。`rate_limit` 返回 `false` 就返回 `429`、消息“获取验证码过于频繁，请稍后再试”、错误码 `rate_limited`。`client_ip()` 会优先取 `X-Forwarded-For` 第一段，否则用 `REMOTE_ADDR`；部署时要注意可信代理边界。
- **第 164 行**：空行。
- **第 165 行**：`read_json_body(MAX_SMALL_BYTES)` 读取请求体，上限 64 KB。它要求 `Content-Type` 包含 `application/json`（否则 415），解析失败抛 `ApiException(400, ..., 'invalid_json')`。
- **第 166 行**：用 `validate_email_address` 校验并规范化邮箱（去空格转小写），格式不对会抛 `ApiException(400, ..., 'invalid_email')`，被顶层捕获。
- **第 167–168 行**：取 `purpose` 并做白名单映射：只接受字符串 `'reset'` 或 `'register'`，其他值（包括大小写不一致、缺失、非字符串）统一定为 `''`。用三元表达式嵌套避免把任意输入传透给 Python。
- **第 169–171 行**：用途为空时抛 `ApiException(400, '验证码用途不正确', 'invalid_email_code_purpose')`。这里用 `throw` 而不是 `send_error`+`return`，效果相同：顶层 `catch (ApiException)` 会转成同样的错误 JSON。
- **第 172–175 行**：如果用途是注册且服务器关闭了注册，返回 `403`、消息“当前服务器未开放注册”、错误码 `registration_disabled`。这样在发邮件之前就拒绝。
- **第 176 行**：空行，函数后面的逻辑继续。

### 第 177-197 行：查重、邮箱级限流与重置密码的防枚举响应
{{source}}
- **第 177 行**：`$db = db_read();` 读取用户表，用于查找邮箱是否已注册。
- **第 178 行**：`find_user_by_email($db, $email)` 用规范化邮箱比较（内部把库中邮箱也转为小写去空格），返回用户数组或 `null`。
- **第 179–182 行**：如果用途是 `register` 且邮箱已存在，返回 `409`、消息“这个邮箱已经注册过了，请直接登录或找回密码”、错误码 `email_exists`，避免重复注册。
- **第 183–186 行**：再做一次按“用途 + 邮箱”维度的限流：键为 `email-code-address:<purpose>:<email>`，15 分钟最多 5 次。它和 IP 限流叠加，既限制单 IP 总请求量，也限制对同一邮箱反复发信；超限返回 `429 rate_limited`。
- **第 188–196 行**：如果用途是 `reset` 但邮箱不存在，不报错，而是返回 `200`：
  - **第 190–194 行**：`ok: true`、`expiresIn` 取配置的验证码有效期秒数、`cooldown` 取配置的冷却秒数。
  - **第 189 行注释**：明确写着“Do not reveal whether a password-reset address exists”，即防止攻击者通过接口判断哪些邮箱已注册。
  - **第 195 行**：`return` 结束，不调用 Python 发信服务，节省资源。
  - 需要注意：这个“假成功”分支同样消耗了第 160 行和第 183 行的限流配额，因此不能被无限用来探测；但跳过 Python 发信可能带来耗时差异，生产环境若担心计时侧信道还需进一步统一处理时间。
- **第 197 行**：空行。

### 第 198-223 行：调用 Python 发信服务及错误透传
{{source}}
- **第 198–202 行**：`try` 内调用 `internal_json('POST', '/internal/email-code/send', ['email' => $email, 'purpose' => $purpose], 35.0)`。`internal_json` 会向配置的 Python 服务发内部 HTTP 请求，自动带上内部令牌头 `X-MiLearn-Internal`，JSON 编码请求体并设置 `Content-Type: application/json`，超时 35 秒，最后把响应解析成 `['status', 'json', 'body', 'content_type']`。如果连不上（`status === 0`），`internal_json` 会抛 `InternalServiceException`。
- **第 203–206 行**：捕获所有 `Throwable`（包含 `InternalServiceException` 和意外错误），统一下发 `502`“验证码邮件发送失败，请稍后再试”/`email_send_failed` 并返回。这样外部只看到发信失败，不会暴露内部地址或堆栈。
- **第 207 行**：如果 Python 返回的状态码 `>= 400`，进入错误映射分支。
- **第 208 行**：读取 Python JSON 中的 `error` 字段；约定格式是 `{"error": {"message": "...", "code": "..."}}`，但这里做了防御：可能不存在或不是数组。
- **第 209–211 行**：仅当 `error` 是数组且 `error.message` 是字符串时采用它，否则使用兜底文案“验证码邮件发送失败，请稍后再试”。
- **第 212–214 行**：同理提取字符串错误码，缺失时兜底为 `email_send_failed`。
- **第 215–220 行**：当错误码是 `code_cooldown` 或 `rate_limited`，并且响应 JSON 顶层存在 `retryAfter` 时，转换成整数；若大于 0，就写 `Retry-After: <秒数>` 响应头，告诉客户端何时可以再试。非正数或不存在时不写。
- **第 221–222 行**：用 `send_error($response['status'], $message, $code)` 把 Python 的状态码、消息、错误码原样转成统一 JSON 错误，然后返回。也就是说上游的 400/429 等会保留下来。
- **第 223 行 `}`**：结束错误分支。

### 第 224-235 行：发信成功响应与函数收尾
{{source}}
- **第 224 行**：取 `$data = $response['json'];`。注意这是 `internal_json` 解码后的结果；若响应体不是合法 JSON 或不是数组/对象，可能是 `null`。
- **第 225–228 行**：若 `$data` 不是数组，认为 Python 成功状态但格式不正确，返回 `502 email_send_failed` 并退出，防止把空数据当成功。
- **第 229–233 行**：返回 `200` JSON：
  - `ok: true`；
  - `expiresIn` 取 Python 返回的 `expiresIn` 转整数，缺失时回退配置的 `email_code_ttl_seconds`；
  - `cooldown` 取 Python 返回的 `cooldown` 转整数，缺失时回退配置的 `email_code_cooldown_seconds`。
  - 强制 `(int)` 是为了保证 JSON 中是数字而非字符串，方便前端直接用秒数做倒计时。
- **第 234 行 `}`**：结束 `handle_send_email_code`。
- **第 235 行**：空行。

### 第 236-259 行：注册接口的开关、限流、解析与预检查
{{source}}
- **第 236 行**：定义 `handle_register(array $config): void`，对应 `POST /api/auth/register`。
- **第 237 行 `{`**：函数体开始。
- **第 238–241 行**：若配置不允许注册，返回 `403 registration_disabled`“当前服务器未开放注册”。这个检查在限流之前，关闭注册时不会消耗限流额度。
- **第 242–245 行**：按 IP 对注册限流：键 `register:<IP>`，15 分钟最多 8 次；超限返回 `429 rate_limited`“注册尝试过于频繁，请稍后再试”。
- **第 246 行**：读取 JSON 请求体，上限 `MAX_SMALL_BYTES`（64 KB），同样要求 `application/json`。
- **第 247 行**：`db_read()` 读取当前数据库快照，用于校验邮箱/昵称是否已被占用。
- **第 248 行**：`validate_registration($db, $body)` 返回三元组 `[$email, $password, $displayName]`。内部会校验邮箱格式、密码长度 8–128 个 UTF-8 字符、规范化昵称；昵称留空时取邮箱 `@` 前的本地部分，仍为空则用“同学”，最终昵称长度必须 1–60 个字符。`$db` 参数目前在校验函数体内未使用，属于接口签名保留。
- **第 249 行**：`normalize_code($body['code'] ?? '')` 校验验证码：去首尾空格后必须是 6 位数字，否则抛 `ApiException(400, '请输入 6 位邮箱验证码', 'invalid_code')`。
- **第 250 行**：空行。
- **第 251–254 行**：预检查邮箱是否已被注册；若已存在返回 `409 email_exists`“这个邮箱已经注册过了”。这能尽早给用户友好提示，但高并发下仍可能被其他请求抢先。
- **第 255–258 行**：用 `display_name_exists($db, $displayName)` 检查昵称是否重复（比较时会转小写并折叠空白，忽略大小写和多余空格）；重复则返回 `409 display_name_exists`“这个昵称已经被使用了，请换一个”。
- **第 259 行**：空行。

### 第 260-286 行：校验验证码与哈希密码、写锁内创建用户和会话
{{source}}
- **第 260 行**：`python_verify_email_code($email, 'register', $code)` 调用 Python `/internal/email-code/verify` 校验并消费注册验证码。验证失败时 `internal_expect_ok` 会把 Python 返回的错误转成 `ApiException` 抛出，由顶层输出；若 Python 不可达会抛 `502 internal_service_unavailable`。放在写数据库之前，避免无效验证码占用写锁。
- **第 261 行**：`python_hash_password($password)` 调用 Python 生成 scrypt 密码哈希，返回如哈希字符串；**不在写锁里执行这种耗时的外部计算**，减少其他请求等待。若返回异常会抛 `502`。
- **第 262 行**：空行。
- **第 263 行**：`$result = db_mutate(function (array &$db) use ($email, $displayName, $passwordHash, $config): array { ... });`：获取数据库排他锁，读取最新数据库、清理过期会话，把 `$db` 以引用传给回调，回调返回的数组保存在 `$result`。如果回调抛出异常，`db_mutate` 不会写入文件并把异常继续抛给顶层。
- **第 264–266 行**：在写锁内再次检查邮箱唯一性，若已被并发请求抢先注册就 `throw new ApiException(409, '这个邮箱已经注册过了', 'email_exists')`；这是对前面预检查的“锁内复核”，保证唯一性。
- **第 267–269 行**：在写锁内再次检查昵称唯一性，重复则抛 `409 display_name_exists`。因为只有锁内数据是最新一致的，这两次检查不能省。
- **第 270–277 行**：组装新用户记录：
  - `id` 用 `uuid_v4()` 生成随机 UUID；
  - `email`、`displayName` 使用已校验规范化的值；
  - `passwordHash` 只存 Python 生成的哈希，绝不存明文密码；
  - `emailVerified` 设为 `true`，因为刚刚成功验证了邮箱验证码；
  - `createdAt` 用 `now_iso()` 写入 UTC ISO 时间。
- **第 278 行**：把新用户追加到 `$db['users']` 数组。
- **第 279 行**：`create_session($db, $user['id'], $config)` 在同一个写锁事务内创建会话：生成 32 字节随机 token，数据库只保存其 SHA-256 哈希，并记录 `userId`、创建时间与过期时间；返回给 `$result` 的是原始 token。
- **第 280–281 行**：回调返回 `['user' => $user, 'token' => $token]`；第 281 行的 `});` 结束 `db_mutate` 调用。`db_mutate` 会在返回前原子写入数据库，因此用户和会话要么一起保存，要么因异常都不保存。
- **第 282 行**：空行。
- **第 283 行**：`set_session_cookie($config, $result['token'])` 写 `Set-Cookie` 头，把会话 token 放进名为 `milearn_session` 的 Cookie；库中的构造逻辑会带上 `Path=/`、`HttpOnly`、`SameSite` 和按 `SESSION_DAYS` 计算的 `Max-Age`，HTTPS 场景或配置要求时带 `Secure`。
- **第 284 行**：返回 `201 Created` JSON `{"user": public_user(...)}`。`public_user` 只挑出 `id`、`email`、`displayName`、`createdAt`，不会把 `passwordHash` 等内部字段发给客户端；token 只在 Cookie 里，不出现在 JSON 正文。
- **第 285–286 行**：第 285 行结束函数，第 286 行空行。

### 第 287-307 行：登录接口的限流、密码验证与统一失败提示
{{source}}
- **第 287–288 行**：定义 `handle_login(array $config): void` 并开始函数体，对应 `POST /api/auth/login`。
- **第 289–292 行**：按客户端 IP 限流：键 `login:<IP>`，15 分钟最多 15 次；超限返回 `429 rate_limited`“登录尝试过于频繁，请稍后再试”。限流放在解析请求体之前，避免暴力尝试绕过。
- **第 293 行**：读取最多 64 KB 的 JSON 请求体；非 JSON `Content-Type` 或非法 JSON 会由 `read_json_body` 抛异常并统一转为错误响应。
- **第 294 行**：`normalize_email($body['email'] ?? '')` 只做去空格和小写化，不在此校验邮箱格式；如果为空或格式不对，后续查不到用户也同样按凭据错误处理。
- **第 295 行**：`$password = (string) ($body['password'] ?? '');` 直接转字符串，登录阶段不检查密码长度，避免把“长度不符合规则”与“密码错误”区分开泄露信息。
- **第 296 行**：读取数据库。
- **第 297 行**：按规范化邮箱查找用户，结果可能为 `null`。
- **第 298 行**：`$valid = false;` 先设为无效，只有找到用户并验证通过才改成 `true`。
- **第 299–302 行**：如果用户存在，取出 `passwordHash`（缺省为空字符串），调用 `python_verify_password($password, $stored)` 让 Python 执行 scrypt 验证。该调用在数据库锁之外进行，避免慢哈希阻塞写锁；Python 不可用时 `internal_expect_ok` 会抛 `ApiException(502 ...)`。
- **第 303–306 行**：如果用户不存在或密码不匹配，统一返回 `401`、消息“邮箱或密码不正确”、错误码 `invalid_credentials`。不区分“邮箱没注册”和“密码错”，防止账号枚举；第 306 行结束判断。
- **第 307 行**：空行。

### 第 308-316 行：登录成功后创建会话并写 Cookie
{{source}}
- **第 308 行**：`$token = db_mutate(function (array &$db) use ($user, $config): string { ... });` 在排他写锁内创建会话。闭包返回类型声明为 `string`，即返回原始会话 token。
- **第 309–310 行**：注释解释：账号数据理论上只可能被管理员直接改 JSON 文件，因此不在锁内重新读取用户，而是沿用上面读到的 `$user` 生成响应，保持返回内容一致。
- **第 311 行**：`return create_session($db, (string) $user['id'], $config);` 生成新的随机会话 token，把其哈希和过期时间写入 `$db['sessions']`，并返回原始 token。由于是 `db_mutate`，写锁释放前会原子落盘。
- **第 312 行**：结束 `db_mutate` 调用。
- **第 313 行**：`set_session_cookie($config, $token)` 写 `Set-Cookie`，覆盖浏览器中的同名 Cookie。这里不会删除该用户的其他旧会话，因此同一账号可以在多个设备/浏览器同时登录，直到退出、过期或重置密码清理。
- **第 314 行**：返回 `200` JSON `{"user": public_user($user)}`，同样隐藏密码哈希；响应正文中不返回 token。
- **第 315–316 行**：第 315 行结束 `handle_login`，第 316 行空行。

### 第 317-333 行：重置密码接口的输入校验与验证码验证
{{source}}
- **第 317–318 行**：定义 `handle_password_reset(array $config): void`，对应 `POST /api/auth/password-reset`。
- **第 319–322 行**：按 IP 限流：键 `password-reset:<IP>`，15 分钟最多 10 次；超限返回 `429 rate_limited`“重置密码尝试过于频繁，请稍后再试”。重置密码涉及邮箱验证码，限制比登录更严格一些。
- **第 323 行**：读取最多 64 KB 的 JSON 请求体。
- **第 324 行**：校验并规范化邮箱，格式不对抛 `400 invalid_email`。
- **第 325 行**：用 `validate_password_value` 校验新密码：按 UTF-8 字符数计算，必须在 8–128 位之间，否则抛 `400 invalid_password`“密码长度需要为 8–128 位”。
- **第 326 行**：规范化 6 位数字验证码，格式不对抛 `400 invalid_code`。
- **第 327 行**：空行。
- **第 328 行**：读取数据库，检查邮箱对应的用户是否存在。
- **第 329–332 行**：如果邮箱没有对应用户，返回 `400`、消息“验证码不正确或已过期”、错误码 `invalid_code`，而不是 404“用户不存在”。这样和验证码错误保持同一种提示，不泄露哪些邮箱已注册。
- **第 333 行**：`python_verify_email_code($email, 'reset', $code)` 调 Python 验证并消费重置验证码。验证码错误/过期会抛 `ApiException`，中断后面的哈希和改密流程；验证成功后才继续。
- 这一段结束于第 333 行行尾，下一步是第 334 行的密码哈希计算（属于下一节）。

### 第 334-357 行：哈希新密码、事务内更新并吊销旧会话
{{source}}
- **第 334 行**：`python_hash_password($password)` 调用 Python 生成新的 scrypt 密码哈希。耗时操作放在写锁外，减少锁竞争；失败会抛出 `502`。
- **第 335 行**：空行。
- **第 336 行**：`$result = db_mutate(function (array &$db) use ($email, $passwordHash, $config): array { ... });` 开启排他写锁事务，成功返回 `['user' => ..., 'token' => ...]`，失败抛异常则不写入数据库。
- **第 337–340 行**：在锁内通过 `find_user_index_by_email` 重新定位用户索引；如果此时用户已被删除，抛 `ApiException(400, '验证码不正确或已过期', 'invalid_code')`，保持与验证码失效相同的外部表现。
- **第 341 行**：取出用户记录副本 `$user = $db['users'][$index];`。
- **第 342–344 行**：把新密码哈希写入 `passwordHash`，同时把 `emailVerified` 设为 `true`（能够完成邮箱验证码重置也证明邮箱可用），再写回数组。
- **第 345–349 行**：清理该用户的所有旧会话：
  - `array_filter($db['sessions'], ...)` 的条件是 `!is_array($session) || (string)($session['userId'] ?? '') !== (string)$user['id']`，即“保留非数组的异常项，以及属于其他用户的会话”，等价于删除所有属于当前 `userId` 的会话。
  - `array_values(...)` 重新索引，保证序列化为 JSON 数组而不是带空洞的对象。删除旧会话是为了防止旧密码/旧 token 被继续使用。
- **第 350 行**：`$token = create_session($db, (string) $user['id'], $config);` 为当前用户新建会话，实现重置密码后自动登录，同时顺带清理已过期会话。
- **第 351–352 行**：返回新用户记录和新 token；第 352 行的 `});` 结束并执行 `db_mutate` 写盘。
- **第 353 行**：空行。
- **第 354 行**：`set_session_cookie($config, $result['token'])` 把新会话 token 写入 Cookie，覆盖原来的 Cookie。
- **第 355 行**：返回 `200` JSON `{"user": public_user($result['user'])}`。
- **第 356–357 行**：第 356 行结束函数，第 357 行空行。

### 第 358-374 行：退出登录并清理当前会话
{{source}}
- **第 358–359 行**：定义 `handle_logout(array $config): void` 并开始函数体，对应 `POST /api/auth/logout`。它位于统一鉴权之前，所以未登录或会话已失效也能调用。
- **第 360 行**：`parse_cookies()[COOKIE_NAME] ?? ''` 直接解析请求的 `Cookie` 头，取出名为 `milearn_session` 的原始 token；不存在则为空字符串。这里没有用 `find_session_user`，因为即使 token 已过期或无效，退出接口也应幂等成功并清除 Cookie。
- **第 361 行**：只有 token 非空才尝试删数据库会话。
- **第 362 行**：`hash_token($token)` 计算 SHA-256 哈希。数据库里只存 token 的哈希，所以不能直接拿原始 token 比对。
- **第 363–369 行**：进入 `db_mutate`，在写锁内筛选会话：
  - 条件是 `!is_array($session) || !hash_equals((string)($session['tokenHash'] ?? ''), $tokenHash)`，保留非数组项以及哈希不等于当前 token 哈希的所有会话，也就是只删除与当前 token 匹配的那一条会话。
  - `hash_equals` 做恒定时间比较，避免哈希比较的计时侧信道。
  - `array_values` 重新索引为 JSON 数组。
- **第 370 行**：空行。
- **第 371 行**：`set_session_cookie($config, '', true)` 传入 `$clear = true`，生成清空 Cookie 的响应头：值置空、`Max-Age=0`、并带 1970 年的 `Expires`。无论原 token 是否有效，浏览器都会丢掉这个 Cookie。
- **第 372 行**：返回 `200 {"ok": true}`，不暴露“token 是否存在”之类的细节。
- **第 373–374 行**：第 373 行结束函数，第 374 行空行。

### 第 375-385 行：读取当前用户云快照 `handle_get_data`
{{source}}
- **第 375 行**：定义 `handle_get_data(array $user): void`。它只接收已鉴权的用户数组，不接收其他用户 ID，因此天然只能读取自己的数据。
- **第 376 行 `{`**：函数体开始。
- **第 377 行**：`$db = db_read();` 共享锁读取最新数据库。
- **第 378 行**：`$record = $db['data'][$user['id']] ?? null;` 从 `data` 映射中按当前用户 ID 取云端记录，没有保存过则为 `null`。
- **第 379–383 行**：返回 `200` JSON，包含三个字段：
  - **第 380 行 `snapshot`**：如果记录是数组，取 `snapshot` 并调用 `snapshot_for_output`。它内部调用 `normalize_snapshot_objects`，把 `settings` 以及每个 `exams[].subjects` 从 PHP 关联数组转成对象，确保空对象编码为 JSON `{}` 而不是 `[]`，保持与前端 TypeScript 数据结构一致；没有记录时为 `null`。
  - **第 381 行 `revision`**：如果有记录，取整数 `revision`，缺失按 0；没有记录也返回 0，客户端可据此判断首次上传。
  - **第 382 行 `updatedAt`**：有记录时返回最后更新时间字符串，没有记录时为 `null`。
  - **第 383–385 行**：第 383 行结束 JSON 数组，第 384 行结束函数，第 385 行空行。这个接口没有 `Cache-Control` 以外的特殊处理，`send_json` 会自动加 `no-store` 禁止缓存。

### 第 386-403 行：保存云快照 `handle_put_data` 的格式校验与规范化
{{source}}
- **第 386–387 行**：定义 `handle_put_data(array $user, array $config): void` 并开始函数体，对应需要登录的 `PUT /api/data`。
- **第 388 行**：`read_json_body(MAX_JSON_BYTES)` 读取 JSON，上限 32 MB（`MAX_JSON_BYTES = 32 * 1024 * 1024`），用于容纳较大的学习快照。`Content-Type` 不对返回 415，JSON 非法返回 400，超出上限返回 413（由库里的 `read_raw_body` 抛 `ApiException`）。
- **第 389 行**：从请求体取 `snapshot` 字段，缺失则 `null`。
- **第 390–393 行**：校验 `snapshot` 必须是数组（解码 JSON 对象或列表在 PHP 里都是数组），且其中 `app` 字段必须严格等于 `'MiLearn'`。不满足就返回 `400`、消息“云端数据格式不正确”、错误码 `invalid_snapshot`。这个标记用来拒绝误传的任意 JSON。
- **第 394–401 行**：检查 `materials` 字段的边界：如果该键存在、且值不是 `null`、且不是数组，就返回 `400 invalid_snapshot`“资料列表格式不正确”。允许字段不存在、显式 `null` 或数组三种情况；非数组的字符串/数字会被拒绝。第 401 行结束该条件。
- **第 402 行**：`$snapshot = normalize_snapshot_objects($snapshot);` 在落库前把 `settings` 和每个考试记录的 `subjects` 关联数组转成对象，防止 PHP 把空数组再次编码为 JSON 数组，导致前端读取对象字段时出错。
- **第 403 行**：空行。

### 第 404-431 行：写锁内保存快照、同步共享知识库并清理孤儿文件
{{source}}
- **第 404 行**：`$record = db_mutate(function (array &$db) use ($user, $snapshot): array { ... });` 在排他写锁内读取最新数据库并修改，闭包返回本次新记录；返回值即事务提交后的结果。
- **第 405 行**：取该用户之前的云端记录 `$db['data'][$user['id']] ?? null`，可能不存在。
- **第 406–410 行**：构造新记录：
  - `snapshot` 保存规范化后的快照；
  - `revision` 在旧记录是数组时取旧 `revision`（缺省 0）加 1，否则从 0 加 1，即每次成功保存递增 1。写锁让并发 PUT 串行执行，因此不会出现两个请求拿到相同 revision；
  - `updatedAt` 用 `now_iso()` 记录本次保存的 UTC 时间。
- **第 411 行**：把记录写回 `$db['data'][$user['id']]`。如果用户还没有记录就是新增，已有则覆盖整个记录。
- **第 412–416 行**：`try` 中调用 `sync_library_from_snapshot($db, $user, $snapshot)`，从快照的 `knowledge` 字段提取“共享到精选库”的知识点，清洗后按学科+规范化标题合并贡献，并刷新知识库条目。若同步过程抛出任何 `Throwable`，只调用 `error_log('同步精选知识库失败：' . $error->getMessage())` 记录日志，不中断外层流程。这体现“快照保存是主目标，精选库同步是派生增强”，同步失败不应让用户丢失自己的快照。
- **第 417 行**：返回 `$record` 给外层使用；`db_mutate` 随后把包含用户快照和知识库变化的 `$db` 原子写入 `milearn.json`。
- **第 418 行**：`});` 结束 `db_mutate`，释放文件锁。此前的异常如果发生（例如校验失败）不会写库。
- **第 419 行**：空行。
- **第 420–424 行**：锁外执行孤儿文件清理：`prune_user_files($config, (string)$user['id'], snapshot_material_ids($snapshot))`。`snapshot_material_ids` 收集快照 `materials` 中合法且存在的资料 ID，`prune_user_files` 扫描该用户文件目录并删除不在集合里的文件；如果清理出错，只记录日志“清理云端资料文件失败：…”，不影响已经成功的快照保存。注意这里在写锁外，若恰有并发文件上传且尚未写入新快照，理论上存在被误删的竞态窗口，部署多并发时需留意。
- **第 425 行**：空行。
- **第 426–429 行**：返回 `200` JSON：`revision` 强转为整数，`updatedAt` 为本次保存时间。接口不返回整份快照，节省带宽。
- **第 430–431 行**：第 430 行结束函数，第 431 行空行。

### 第 432-457 行：列出用户云端资料文件 `handle_list_files`
{{source}}
- **第 432–433 行**：定义 `handle_list_files(array $user, array $config): void` 并开始函数体，对应 `GET /api/files`。
- **第 434 行**：拼出当前用户资料目录 `$config['files_dir'] . '/' . $user['id']`。用户 ID 来自已鉴权会话，不是请求参数，所以不会列出别人的目录。
- **第 435 行**：初始化空数组 `$files = []`。
- **第 436 行**：如果目录不存在（用户还没上传过文件），直接跳过扫描，最终返回空列表而不是报错。
- **第 437–438 行**：`@scandir($directory)` 读取目录项；失败或屏蔽警告后得到 `false`，检查 `is_array` 再遍历。
- **第 439–442 行**：遍历每个文件名，用 `safe_material_id($file)` 过滤。该函数要求匹配 `^[A-Za-z0-9_-]{1,120}$`，因此自动跳过 `.`、`..`、合法上传之外的文件名以及带点号的临时上传文件（如 `id.upload-...`），防止元数据泄漏或把临时文件展示给用户。
- **第 443–446 行**：拼接完整路径，若不是普通文件（比如子目录）则跳过。只有普通文件才加入结果。
- **第 447–451 行**：为每个文件生成元数据数组：
  - `id` 是文件名（即资料 ID）；
  - `size` 用 `filesize` 取字节数，`false`/失败时用 `?: 0` 兜底为 0；
  - `updatedAt` 用 `iso_from_timestamp((int) filemtime($path))` 把文件修改时间转成 UTC 的 `Y-m-d\TH:i:s.000Z` 格式；若 `filemtime` 失败会转为时间戳 0。
- **第 452–454 行**：依次结束内层循环、数组判断和目录判断。
- **第 455 行**：返回 `200` JSON `{"files": [...]}`。文件顺序来自 `scandir` 默认排序，接口没有额外按时间排序。
- **第 456–457 行**：第 456 行结束函数，第 457 行空行。

### 第 458-489 行：上传/覆盖资料文件 `handle_put_file`
{{source}}
- **第 458–459 行**：定义 `handle_put_file(array $user, array $config, string $materialId): void` 并开始函数体，对应 `PUT /api/files/{id}`。
- **第 460–463 行**：校验资料 ID：不满足 `^[A-Za-z0-9_-]{1,120}$`（也就是 `safe_material_id` 返回 `false`）时，返回 `400`、消息“资料 ID 不正确”、错误码 `invalid_file_id`。这挡住 `..`、斜杠、空字节等路径穿越字符。
- **第 464 行**：`read_raw_body(MAX_FILE_BYTES + 1)` 从 `php://input` 读取原始二进制字节流，最大允许多读 1 字节，总上限是 30 MB + 1。它不要求 JSON `Content-Type`，因此图片、PDF 等任意资料都能上传。注意 `read_raw_body` 会先检查 `Content-Length`：如果声明长度已经大于这个上限，它会直接抛 `413 payload_too_large`（默认文案“请求内容过大”）；如果实际读到 30 MB + 1 字节，则由下一行转成更精确的 `file_too_large`。
- **第 465–468 行**：如果缓冲区长度超过 `MAX_FILE_BYTES`（30 MB），返回 `413`、消息“单个资料文件不能超过 30 MB”、错误码 `file_too_large`。恰好 30 MB 是允许的，`+1` 的妙处是能判断“越界了”而不必把更大的文件全部读入内存。
- **第 469 行**：计算用户资料目录 `$config['files_dir'] . '/' . $user['id']`。
- **第 470–472 行**：目录不存在则尝试 `@mkdir($directory, 0700, true)` 递归创建并设为仅所有者可访问；创建失败抛 `RuntimeException('无法创建资料目录')`，由顶层转成通用 500。如果目录已存在则跳过。
- **第 473 行**：目标文件路径为 `$directory . '/' . $materialId`。
- **第 474 行**：构造同目录临时文件名：`目标.upload-进程ID-毫秒时间戳`。放在同一目录是为了让后面的 `rename` 能在同一文件系统内原子替换；PID + 毫秒减少并发冲突。
- **第 475–477 行**：用 `@file_put_contents($temp, $buffer, LOCK_EX)` 写临时文件（带排他锁），失败抛 `RuntimeException('无法写入资料文件')`，由顶层变成 500，且因为写入失败不会生成目标文件。
- **第 478 行**：`@chmod($temp, 0600)` 把临时文件权限收紧为仅所有者读写。
- **第 479–482 行**：用 `@rename($temp, $target)` 把临时文件原子重命名到目标位置；若目标已存在则覆盖。如果失败，先 `@unlink($temp)` 清理临时文件，再抛 `RuntimeException('无法保存资料文件')`，避免留下垃圾文件。
- **第 483–487 行**：返回 `200` JSON：`id` 为资料 ID，`size` 为实际字节数 `strlen($buffer)`，`updatedAt` 为 `now_iso()`。新建和覆盖都返回 200（不是 201）。
- **第 488–489 行**：第 488 行结束函数，第 489 行空行。

### 第 490-512 行：下载资料文件 `handle_get_file`
{{source}}
- **第 490–491 行**：定义 `handle_get_file(array $user, array $config, string $materialId): void` 并开始函数体，对应 `GET /api/files/{id}`。
- **第 492–495 行**：再次校验资料 ID，非法时返回 `400 invalid_file_id`“资料 ID 不正确”。即便路由层已经解码过一次 URL，这里仍然校验最终字符串。
- **第 496 行**：目标路径固定为当前用户目录下的 `<materialId>`，不会跨用户。
- **第 497–500 行**：如果文件不存在或不是普通文件，返回 `404`、消息“云端资料文件不存在”、错误码 `file_not_found`。注意这个接口的错误响应仍是 JSON，而成功响应是二进制。
- **第 501 行**：设置状态码 `200`。
- **第 502 行**：`Content-Type: application/octet-stream`，统一按二进制流处理，不给浏览器猜测成 HTML/JS 执行的机会。
- **第 503 行**：设置 `Content-Length` 为 `filesize($target) ?: 0`。
- **第 504 行**：`Cache-Control: private, no-store`，既禁止共享缓存存储，也禁止浏览器本地缓存，保护用户资料隐私。
- **第 505 行**：`X-Content-Type-Options: nosniff`，禁止 MIME 嗅探。
- **第 506–510 行**：用 `@fopen($target, 'rb')` 二进制只读打开；如果成功，`fpassthru` 原样输出字节流并 `fclose`。没有设置 `Content-Disposition`，前端拿到后按自己的逻辑保存/预览。若打开失败，状态码与长度头已经发送，可能得到空正文，这是与静态文件类似的边界。
- **第 511–512 行**：第 511 行结束函数，第 512 行空行。

### 第 513-522 行：删除资料文件 `handle_delete_file`
{{source}}
- **第 513–514 行**：定义 `handle_delete_file(array $user, array $config, string $materialId): void` 并开始函数体，对应 `DELETE /api/files/{id}`。
- **第 515–518 行**：校验资料 ID，不合法返回 `400 invalid_file_id`“资料 ID 不正确”，避免删除路径穿越到其他目录。
- **第 519 行**：`@unlink($config['files_dir'] . '/' . $user['id'] . '/' . $materialId)` 删除当前用户目录下对应文件。`@` 抑制“文件不存在/无权限”的警告；即使文件本来不存在也当作成功处理，体现幂等删除语义。如果实际删除失败（例如权限问题）这里也不会报错，仍会返回成功，这是实现上的宽松点。
- **第 520 行**：返回 `200 {"ok": true}`。
- **第 521–522 行**：第 521 行结束函数，第 522 行空行。

### 第 523-552 行：AI 代理 `handle_ai` 的媒体类型校验、转发与透传
{{source}}
- **第 523–524 行**：定义 `handle_ai(array $user, array $config): void` 并开始函数体，对应受保护的 `POST /api/ai/chat` 和 `/api/ai/chat/completions`。
- **第 525 行**：通过 `request_header('Content-Type')` 取请求的 Content-Type 并转小写，便于包含大小写和参数（如 `application/json; charset=utf-8`）时检查。
- **第 526–529 行**：如果不包含 `application/json`，返回 `415`、消息“请使用 JSON 提交请求”、错误码 `unsupported_media_type`。这里只做粗粒度媒体类型检查，具体 JSON 是否合法交给 Python 服务处理。
- **第 530 行**：`read_raw_body(MAX_AI_BYTES)` 读取原始请求体，上限 24 MB（`MAX_AI_BYTES = 24 * 1024 * 1024`）；超过上限抛 `ApiException(413, ..., 'payload_too_large')`。这里不调用 `read_json_body`，所以不会在 PHP 侧解析 JSON，也不用担心把大对话重新编码变形。
- **第 531–539 行**：调用 `internal_request(...)` 向 Python `/internal/ai/chat` 代理请求，参数逐项对应：
  - 方法 `'POST'`，路径 `'/internal/ai/chat'`；
  - 第 534 行第三个参数 `payload` 传 `null`，因为下面使用原始体；
  - 第 535 行额外头 `X-MiLearn-User: <用户ID>`，告诉 Python 是哪个已登录用户发起的请求（身份由 PHP 会话鉴权确认，不信任浏览器自带头）；
  - 第 536 行原始体 `$raw`，第 537 行 Content-Type `'application/json'`；
  - 第 538 行超时为 `($config['ai_timeout_ms'] / 1000.0) + 5.0` 秒，即配置的 AI 上游超时（毫秒转秒）再留 5 秒余量；`internal_request` 内部还会自动附加内部令牌头 `X-MiLearn-Internal`、`Accept: application/json` 与 `Connection: close`。
- **第 540–543 行**：`internal_request` 在连接失败/超时得不到 HTTP 响应时返回 `status === 0`，此时返回 `502`、消息“无法连接 AI 服务，请检查后端网络”、错误码 `ai_network_error`。
- **第 544 行**：只有状态码在 100–599 闭区间内才采用，否则一律规范成 `502`，避免非法状态码导致 PHP 警告或异常响应码。
- **第 545 行**：设置最终 HTTP 状态码为 `$status`（保留上游的 200、4xx、5xx 等）。
- **第 546 行**：透传 Python 返回的 `Content-Type`，若为空则回退 `application/json; charset=utf-8`。
- **第 547 行**：`Content-Length` 使用响应体字节长度；说明整个响应已经在 PHP 内存中缓冲（不是流式逐块转发）。
- **第 548 行**：`Cache-Control: no-store` 禁止缓存 AI 回答。
- **第 549 行**：`X-Content-Type-Options: nosniff`。
- **第 550 行**：`echo $response['body'];` 原样输出 Python 响应体。若 Python 返回的是 4xx/5xx JSON 错误，也会原样透传而不是改成 `router.php` 的 `send_error` 格式；只有 PHP 自身连不上时才是 `ai_network_error` 统一错误格式。
- **第 551–552 行**：第 551 行结束函数，第 552 行空行。

### 第 553-566 行：API 路由入口与 `OPTIONS` 预检响应
{{source}}
- **第 553–556 行**：注释分隔线，标记下面开始 API 路由分发部分。
- **第 557 行**：定义 `route_api(string $pathname, string $method, array $config): void`。`$pathname` 来自 `request_path()`（只含路径、不含查询串），`$method` 已转大写。
- **第 558 行 `{`**：函数体开始。
- **第 559–565 行**：如果方法是 `OPTIONS`，无论路径具体是什么（只要外层因 `/api/` 前缀进入了本函数），统一返回：
  - 第 560 行 `204 No Content`；
  - 第 561 行 `Access-Control-Allow-Methods: GET,POST,PUT,DELETE,OPTIONS`；
  - 第 562 行 `Access-Control-Allow-Headers: Content-Type, Authorization`；
  - 第 563 行 `Access-Control-Max-Age: 600`，让浏览器缓存预检结果 10 分钟；
  - 第 564 行 `return`，不发响应体。
  - CORS 的 `Access-Control-Allow-Origin` 与 `Allow-Credentials` 不在这里写，而是由外层 `route_request` 调用的 `apply_cors` 根据 `Origin` 是否在白名单中添加；若来源不允许，浏览器仍会拦截预检。预检在任何鉴权和路由匹配之前处理，所以未登录也能完成 CORS 预检。
- **第 566 行**：空行，分隔下面的实际路由。

### 第 567-598 行：公开路由与 `/api/auth/me` 的“可选登录”探测
{{source}}
- **第 567–570 行**：`GET /api/health` → 调 `handle_health($config)` 后返回。
- **第 571–574 行**：`POST /api/auth/email-code` → 调 `handle_send_email_code($config)` 后返回。
- **第 575–578 行**：`POST /api/auth/register` → 调 `handle_register($config)` 后返回。
- **第 579–582 行**：`POST /api/auth/login` → 调 `handle_login($config)` 后返回。
- **第 583–586 行**：`POST /api/auth/password-reset` → 调 `handle_password_reset($config)` 后返回。
- **第 587–590 行**：`POST /api/auth/logout` → 调 `handle_logout($config)` 后返回。以上这些都逐个判断“精确路径 + 精确方法”，命中后立即处理并 `return`。
- **第 591–597 行**：`GET /api/auth/me` 特殊处理：
  - 第 592 行：重新 `db_read()` 读取数据库；
  - 第 593 行：`$auth = null;` 初始化为下面按引用传出的变量做准备；
  - 第 594 行：`find_session_user($db, $auth)` 从 Cookie 解析 token、哈希后匹配会话、检查是否过期，并找到用户；有效时把 `['user', 'session', 'tokenHash']` 写入 `$auth`，无效时返回 `null`；
  - 第 595 行：始终返回 `200`：有效会话时 `{"user": public_user(...)}`，无会话或已过期时 `{"user": null}`。这样前端启动时可以安静地探测登录状态，而不必把未登录当错误；
  - 第 596–597 行：第 596 行 `return`，第 597 行结束判断。
- **第 598 行**：空行。
- 注意：公开路由的条件都包含方法检查，例如 `GET /api/auth/login` 不会返回 405，而是继续往下走到统一鉴权：未登录得到 401，已登录则最终落到 404。若希望所有已知路径的方法错误统一返回 405，需要额外的方法匹配分支。

### 第 599-606 行：受保护路由的统一会话鉴权
{{source}}
- **第 599 行**：`$db = db_read();` 读取一次数据库供鉴权和后面的 `/api/library` 复用，避免每个判断重复加锁。
- **第 600 行**：`$auth = null;` 为 `find_session_user` 的引用输出参数准备初始值。
- **第 601 行**：`$user = find_session_user($db, $auth);` 从请求 Cookie 中的 `milearn_session` 令牌查找会话：只比较 token 的 SHA-256 哈希，验证 `expiresAt > now_ms()`，再按 `userId` 找用户。过期或无会话时返回 `null`。
- **第 602–605 行**：未找到有效用户时一律返回 `401`、消息“请先登录后再继续”、错误码 `unauthorized` 并 `return`。这里没有查询字符串 token 或其他认证方式，Cookie 是唯一凭据。
- **第 606 行**：空行。
- 由于这道鉴权闸门放在具体受保护路由判断之前：未登录访问任何未列出的 `/api/xxx` 也会先得到 401；只有已登录用户才会走到最后的 404。这能减少未授权探测暴露的路由信息，但也意味着“未登录 + 不存在路径”返回 401 而不是 404，测试时需要预期这一点。

### 第 607-622 行：精选知识库与云端数据路由
{{source}}
- **第 607–610 行**：`GET /api/library` 调用 `list_library($db, request_query(), $config)`，把结果用 `200` JSON 返回后结束。
  - `request_query()` 从原始请求 URI 解析查询串为关联数组（如 `?subject=math&q=函数&limit=20`）。
  - `list_library` 在 `lib.php` 中会校验 `subject` 必须是合法学科枚举，否则抛 `400 invalid_subject`；`q` 会对标题、内容和作者名做忽略大小写匹配；`limit` 默认 500 并被限制在 1–600；返回 `{items, total}`，`total` 是过滤后总数（截断前）。`$config` 参数在当前库实现中未直接使用，但保持统一接口传入。
- **第 611–622 行**：处理精确路径 `/api/data`：
  - 第 612–615 行：`GET` 调 `handle_get_data($user)` 后返回；
  - 第 616–619 行：`PUT` 调 `handle_put_data($user, $config)` 后返回；
  - 第 620–621 行：其他方法（如 `POST`、`DELETE`、`PATCH`）明确返回 `405 method_not_allowed`“请求方法不支持”，而不是落到最终 404；
  - 第 622 行结束该路径判断。注意带尾斜杠的 `/api/data/` 不等于 `/api/data`，会继续往下走最终 404。

### 第 623-630 行：资料文件集合 `/api/files` 路由
{{source}}
- **第 623 行**：精确匹配 `/api/files`。
- **第 624–627 行**：只有 `GET` 被支持，调用 `handle_list_files($user, $config)` 列出当前用户文件并返回；`PUT` 不能直接上传到集合路径，必须带具体文件 ID。
- **第 628–629 行**：其他方法（`POST`、`PUT`、`DELETE` 等）返回 `405`、消息“请求方法不支持”、错误码 `method_not_allowed`，然后 `return`。
- **第 630 行**：结束 `/api/files` 判断。这一分支已经在统一鉴权之后，因此只有已登录用户能得到这里的 405。

### 第 631-647 行：单个资料文件 `/api/files/{id}` 的正则路由与权限边界
{{source}}
- **第 631 行**：用正则 `/^\/api\/files\/([^\/]+)$/` 匹配单段 ID：`^` 和 `$` 要求整个路径完全吻合，`([^\/]+)` 捕获一个或多个非斜杠字符。因此 `/api/files/abc` 匹配并存入 `$fileMatch[1]`；`/api/files/`（空 ID）或 `/api/files/a/b`（多级）不匹配，继续走到最终 404。
- **第 632 行**：`$materialId = rawurldecode($fileMatch[1]);` 对捕获的原始路径段做一次百分号解码，例如 `%E8%B5%84%E6%96%99` 变成中文，`%2F` 会变成 `/`。即使解码出斜杠，后续 `safe_material_id` 也会拒绝，不会造成目录穿越；并且不会重复解码，避免二次解码绕过。
- **第 633–636 行**：`GET` 调用 `handle_get_file($user, $config, $materialId)` 下载文件并返回。
- **第 637–640 行**：`PUT` 调用 `handle_put_file($user, $config, $materialId)` 上传或覆盖文件并返回。
- **第 641–644 行**：`DELETE` 调用 `handle_delete_file($user, $config, $materialId)` 删除文件并返回。
- **第 645–646 行**：其他方法返回 `405 method_not_allowed` 并返回。
- **第 647 行**：结束正则分支。每个 `handle_*` 内部都再次用 `safe_material_id` 校验，并以会话用户 ID 作为目录名，所以就算路由将来放宽，仍有两层保护。

### 第 648-658 行：AI 路由与受保护区最终 404
{{source}}
- **第 648–651 行**：当路径等于 `/api/ai/chat` 或 `/api/ai/chat/completions`，且方法为 `POST` 时命中，两个路径都映射到同一个 `handle_ai` 处理函数，方便兼容不同客户端协议。
- **第 652–654 行**：调用 `handle_ai($user, $config)` 并 `return`。此分支也在统一鉴权之后，未登录不会到达这里。
- **第 655 行**：空行。
- **第 656–657 行**：已登录但没有任何条件命中的 `/api/*` 请求，返回 `404`、消息“接口不存在”、错误码 `not_found` 并 `return`；第 657 行结束 `route_api` 函数。注意 AI 路径如果用了 `GET`，因为条件要求 `POST`，不会像 `/api/data` 那样返回 405，而是落在这里返回 404（已登录时）。

### 第 659-671 行：总入口 `route_request`、配置读取与 CORS
{{source}}
- **第 659–660 行**：定义 `route_request(): void` 并开始函数体。它是每次请求调用的统一入口。
- **第 661 行**：`$config = app_config();` 读取配置。`app_config` 会加载 `server/.env`（但不覆盖已存在的系统环境变量），合并默认值、做范围夹取和类型规范化，并用函数内 `static` 缓存，同一进程后续请求直接复用；它提供 `dist_dir`、`files_dir`、`cors_origins`、`session_ms`、`ai_timeout_ms` 等字段。
- **第 662 行**：`apply_cors($config);` 在路由之前处理跨域。它读取请求的 `Origin` 头：若为空白就什么都不做；若配置的 `cors_origins` 里有 `*` 或精确包含该 Origin，就写入 `Access-Control-Allow-Origin: <该 Origin>`（反射具体来源而不是字面 `*`）、`Access-Control-Allow-Credentials: true` 和 `Vary: Origin`。因为放在最前面，后面接口抛异常时这些响应头也已经加上。没有 `Origin` 或不在白名单时不会添加允许头，浏览器会阻止跨域读取。
- **第 663 行**：`$method = request_method();` 从 `$_SERVER['REQUEST_METHOD']` 取方法并转大写，统一成 `GET`、`POST` 等。
- **第 664 行**：`$pathname = request_path();` 用 `parse_url` 从 `REQUEST_URI` 取路径部分，去掉查询串和片段；如果没有路径则回退为 `/`。路径中的百分号编码此时尚未解码。
- **第 665–668 行**：如果路径以 `/api/` 开头，调用 `route_api($pathname, $method, $config)` 并 `return`。判断区分大小写且要求末尾斜杠，所以 `/api`、`/API/health` 不会进入 API 路由，而 `/api/health?x=1` 的路径已去掉查询串，仍能匹配。
- **第 669 行**：其余所有请求交给 `serve_static($pathname, $method, $config)`，包括 `/`、`/assets/*`、`/favicon.ico` 等。
- **第 670–671 行**：第 670 行结束 `route_request`，第 671 行空行。

### 第 672-681 行：最外层异常捕获与统一错误响应
{{source}}
- **第 672–673 行**：`try { route_request(); }` 包裹整个请求处理。下面三组 `catch` 负责把不同层级的异常转成规范 HTTP 响应。
- **第 674–675 行**：捕获 `ApiException $error`。这是 `lib.php` 定义的自定义异常，携带 `status`、`errorCode` 和消息文本；`send_error($error->status, $error->getMessage(), $error->errorCode)` 输出统一格式 `{"error":{"message":"...","code":"..."}}`。各类校验（`validate_*`）、限流封装、Python 调用失败等都用它，因此业务错误不需要每个处理函数重复写响应格式。
- **第 676–677 行**：捕获 `InternalServiceException`（不写变量名是 PHP 8 支持的非捕获式 catch）。它通常由 `internal_json` 在连接 Python 服务失败（`status === 0`）时抛出；这里返回 `502`、消息“后端辅助服务暂时不可用，请稍后再试”、错误码 `internal_service_unavailable`，不暴露内部服务地址或异常细节。部分处理函数（如发验证码）会在内部先捕获并换成更具体的文案。
- **第 678–681 行**：最后的 `catch (Throwable $error)` 兜住所有其他 `Throwable`（包括 `RuntimeException`、`TypeError`、PHP 的 `Error` 等）：
  - 第 679 行：`error_log('请求处理失败：' . $error->getMessage())` 把错误信息写入服务器日志，便于排查；由于第 14 行关闭了 `display_errors`，堆栈不会回显给浏览器。
  - 第 680 行：向客户端返回 `500`、消息“服务器内部错误”、错误码 `internal_error`，不包含文件路径、SQL/数据库细节或堆栈。
  - 第 681 行：`}` 结束异常处理块，文件也就此结束。

## 易错点与修改建议

- **未登录访问不存在的 `/api/*` 得到的是 401 而不是 404**：统一鉴权（599–605 行）放在受保护路由匹配之前，只有通过鉴权才走到 656 行的 `not_found`；公开认证路由的“路径匹配但方法不对”（例如 `GET /api/auth/login`）也会继续落入鉴权。测接口时应先登录再测 404/405，或给已知路径补方法分支。
- **静态文件并不是“任何找不到的路径都返回 index.html”**：只有无扩展名的路径会回退首页（100、106–131 行）；带扩展名但文件不存在的路径会返回 JSON 404。因为未知无扩展名路径也会拿到首页，不要把任何敏感文件放在 `dist` 中；反过来前端做资源探测时应依靠 `Content-Type` 和状态码区分。
- **上传文件“超限错误码”可能有两种**：`read_raw_body(MAX_FILE_BYTES + 1)`（464 行）会在 `Content-Length` 超过上限时先抛默认的 `payload_too_large`/“请求内容过大”；只有实际长度正好多出 1 字节时才会触发 466 行的 `file_too_large`/“单个资料文件不能超过 30 MB”。如果前端需要按错误码显示不同文案，要么统一这两个码，要么在库调用处传入自定义的过大消息与错误码。
- **耗时的外部调用要放在写锁之外**：注册和重置密码都刻意把 Python 验证码校验、密码哈希和外部 HTTP 调用放在 `db_mutate` 之前，锁内只做短小的校验与数据库改动（260–281、334–352 行）。如果后续在数据库回调里加网络请求，会阻塞所有写操作；同时 `handle_put_data` 在写锁内的精选库同步目前只记录日志不阻断保存（412–416 行），扩展时要保持“快照必保存、派生同步可失败”的边界。
- **CORS 与 Cookie 安全要一起看**：`apply_cors` 只在 Origin 命中白名单时反射该 Origin 并允许携带凭证（Sets `Access-Control-Allow-Credentials: true`）；若把 `CORS_ORIGINS` 配成 `*` 就等于允许任意站点带 Cookie 访问，生产环境务必使用精确来源。会话 Cookie 的 `HttpOnly`、`SameSite`、`Secure` 由 `lib.php` 的 `set_session_cookie` 统一组装，本文件只负责在注册/登录/重置后写入、在退出时清空。

## 自测

> [!question]- 点击查看答案
> 1. 为什么 `handle_send_email_code` 在“重置密码但邮箱不存在”时返回 `200` 而不是 `404`？
>    答：为了避免账号枚举（第 188–196 行注释明确说明），让攻击者无法从响应区分某个邮箱是否注册。该分支同样经过 IP 和邮箱维度限流，返回结构与真实发信成功一致。
> 2. 未登录请求 `GET /api/library` 和已登录请求 `GET /api/ai/chat` 分别会得到什么结果？为什么？
>    答：未登录访问 `/api/library` 会在第 602–605 行统一鉴权处得到 `401 unauthorized`；已登录的 `GET /api/ai/chat` 不满足第 649–650 行的 POST 条件，会走到第 656 行得到 `404 not_found`（不是 405）。
> 3. `handle_put_data` 保存快照时，如果 `sync_library_from_snapshot` 抛异常会怎样？数据库快照还会保存吗？
>    答：第 412–416 行只捕获异常并 `error_log`，不重新抛出，也不改变 `$record`；因此回调继续返回，`db_mutate` 仍会把新快照和递增的 revision 写入数据库。精选库同步是派生功能，失败不会阻断快照保存。
> 4. 静态文件服务如何防止访问 `dist` 目录之外的文件？`/assets/app-abc.js` 和 `/index.html` 的缓存策略有什么不同？
>    答：第 49–53 行拒绝解码后的 NUL 字节，第 65–67 行拼接候选路径后用 `realpath` 解析，第 69–73 行再检查真实路径必须位于 `$realDist . DIRECTORY_SEPARATOR` 前缀内（或等于目录本身），从而阻断 `..` 和符号链接逃逸。`/assets/` 下文件按内容哈希命名，使用 `public, max-age=31536000, immutable` 长期缓存；首页等非 `/assets/` 文件使用 `no-cache`，每次先向服务器确认更新。
> 5. `OPTIONS /api/anything` 会返回什么？`Access-Control-Allow-Origin` 是谁添加的？
>    答：`route_api` 在方法为 `OPTIONS` 时直接返回 `204` 并带 `Access-Control-Allow-Methods`、`Access-Control-Allow-Headers`、`Access-Control-Max-Age: 600`，不要求登录。`Access-Control-Allow-Origin`、`Access-Control-Allow-Credentials` 和 `Vary: Origin` 是由 `route_request` 在路由前调用 `apply_cors` 根据 `Origin` 与配置白名单添加的，不在 `OPTIONS` 分支里写。
