---
title: "逐行精讲：`server/.env.example`"
tags:
  - MiLearn
  - 逐行代码精讲
source_file: server/.env.example
line_range: "1-67"
aliases:
  - env.example逐行精讲
---

# 逐行精讲：`server/.env.example`

> [!abstract] 本篇讲什么
> 这是 MiLearn 后端的配置模板，列出了端口、数据目录、会话、Cookie、跨域、AI 上游、SMTP 邮件和邮箱验证码的全部环境变量。它只包含占位值，真正生效的是你复制出来的 `server/.env`。读完你会知道每个变量控制什么、默认值是什么、改错会出什么问题，以及哪些值绝对不能提交到 Git。

关联教程：[[后端-安全与配置]]、[[后端-PHP公共接口]]、[[后端-Python辅助服务]]、[[构建部署与Android]]

## 文件职责与整体流程

- **输入**：部署者按模板创建 `server/.env` 并填写。
- **读取者**：`server/start.sh`（只读 `HOST`、`PORT`、`PYTHON_SERVICE_PORT`、`PHP_CLI_SERVER_WORKERS`）、`server/lib.php`（PHP 公共后端的大部分配置）、`server/service.py`（Python 辅助服务的端口、SMTP、AI 与验证码配置）。
- **优先级**：真实环境变量 > `server/.env` > 代码内默认值。PHP 的 `load_env_file()` 遇到已存在的环境变量会跳过 `.env` 同名项；`start.sh` 的 `resolve_config()` 也是环境变量优先。
- **本段范围**：原文件第 1-67 行，即整个 `.env.example`。

```mermaid
flowchart LR
  A[server/.env.example] -- 复制并填写 --> B[server/.env]
  B --> C[start.sh<br/>HOST/PORT/Python 端口/worker]
  B --> D[lib.php<br/>PHP 公共后端]
  B --> E[service.py<br/>Python 辅助服务]
  C --> D
  D -- HTTP 127.0.0.1:3101 --> E
```

## 逐行讲解

### 第 1-3 行：文件头与使用说明
{{source}}
- **第 1 行**：注释，说明这是 MiLearn 后端配置文件模板。以 `#` 开头的行不会被 PHP/Python 的解析器当成配置。
- **第 2 行**：注释，告诉你把它复制成 `server/.env` 再改值。实际命令是 `cp server/.env.example server/.env`，然后按需编辑。
- **第 3 行**：注释，强调不要把 `server/.env` 提交到仓库。`.gitignore` 第 8 行已经忽略了它；`.env.example` 本身可以提交，因为它只有占位值。

> [!warning] 先改权限再填密钥
> 建议创建后执行 `chmod 600 server/.env`，让只有服务运行用户能读。文件里有 SMTP 授权码、AI 密钥和验证码签名密钥，权限过宽等于把这些能力交给同机器上的其他用户。

### 第 4-9 行：PHP 公共后端的监听地址与 worker 数
{{source}}
- **第 4 行**：空行。
- **第 5 行**：注释，标明下面属于“HTTP 服务器（PHP 公共后端）”。
- **第 6 行** `PORT=3000`：PHP 内置服务器的监听端口。`start.sh` 用它拼 `-S "${HOST}:${PORT}"`；`lib.php` 也会读取它放进配置数组。改成 8080 后，反向代理和前端开发代理的目标也要一起改。
- **第 7 行** `HOST=0.0.0.0`：监听所有网卡，手机、局域网和其他机器都能访问。若前面有 Nginx/Cloudflare Tunnel，建议改成 `127.0.0.1`，只让本机反向代理转发，减少暴露面。
- **第 8 行**：注释，解释下一行是 PHP 内置服务器的 worker 数量，并说明多 worker 是为了“慢 AI 调用不阻塞其他请求”。
- **第 9 行** `PHP_CLI_SERVER_WORKERS=4`：PHP CLI 服务器专用的环境变量。每个 worker 是独立进程，能并发处理多个请求；代价是内存成倍增加。它只对 `php -S` 生效，Nginx + PHP-FPM 部署时由 FPM 的 `pm.max_children` 控制，不看你这一行。

### 第 10-15 行：Python 辅助服务端口与内部令牌
{{source}}
- **第 10 行**：空行。
- **第 11 行**：注释，说明下面是“回环地址上的 Python 辅助服务”，负责密码 scrypt 哈希、邮箱验证码/SMTP、AI 代理。
- **第 12 行**：注释，强调 Python 只绑定 `127.0.0.1`，PHP 默认访问 `http://127.0.0.1:<port>`。这解释了为什么这个端口不需要在防火墙开放。
- **第 13 行** `PYTHON_SERVICE_PORT=3101`：Python 的监听端口，也是 PHP 拼内部 URL 用的端口。`start.sh` 会把它 export 给两个子进程，保证两边一致。改端口后要重启整个后端。
- **第 14 行**：注释，说明下一行是 PHP 与 Python 之间的可选共享密钥；不填时回退到 `EMAIL_CODE_SECRET`。
- **第 15 行**：被注释掉的 `INTERNAL_API_TOKEN` 示例。启用后，PHP 在内部请求头 `X-MiLearn-Internal` 里带上这个值，Python 校验通过才处理请求。它防的是“本机其他程序/误配置的反向代理”直接调用 Python 端口，不是给浏览器用的。占位值只是示意，部署时请生成一段足够长的随机字符串，并保证 PHP 与 Python 读到同一个值。

> [!tip] 不设置 `INTERNAL_API_TOKEN` 会怎样
> `lib.php` 会依次回退到 `EMAIL_CODE_SECRET`，再回退到一个本机默认值；`service.py` 的回退顺序类似。也就是说，只要 `EMAIL_CODE_SECRET` 足够随机，内部调用也能工作。但如果你把 `EMAIL_CODE_SECRET` 换掉却只重启了 Python 没重启 PHP，两边令牌会不一致，表现为 `internal_service_unavailable` 或内部 401。

### 第 16-19 行：数据目录
{{source}}
- **第 16 行**：空行。
- **第 17 行**：注释，说明用户、快照和资料文件存放的位置。
- **第 18 行**：注释，说明相对路径以项目根目录为基准。`lib.php` 的 `resolve_app_path()` 会把 `/` 开头的值当绝对路径，否则拼到项目根目录后面。
- **第 19 行**：被注释掉的 `DATA_DIR=./server/data`，即默认值。目录里会有 `milearn.json`（用户、考试、知识点等快照）、`files/`（上传的资料文件）和 `.milearn.lock`（写入锁）。生产环境可以把 `DATA_DIR` 指到 `/var/lib/milearn` 这类独立数据盘，升级代码时不容易误删。该目录必须对 PHP/Python 运行用户可写，且不应被 Web 直接暴露。

### 第 20-23 行：前端构建目录
{{source}}
- **第 20 行**：空行。
- **第 21 行**：注释，标明“前端构建目录”。
- **第 22 行**：注释，示例值 `./dist` 被注释掉，因为默认就是项目根下的 `dist`。
- **第 23 行**：`DIST_DIR` 的默认值说明。PHP 的 `router.php` 把它作为静态文件根目录；目录不存在或没有 `index.html` 时，会返回 503 并提示先运行 `npm run build`。如果你的构建产物放在别处（例如 CI 下载到 `/opt/milearn/dist`），可以在这里用绝对路径覆盖。

### 第 24-28 行：登录有效期与注册开关
{{source}}
- **第 24 行**：空行。
- **第 25 行**：注释，说明下一行是登录保持天数。
- **第 26 行** `SESSION_DAYS=30`：会话有效期，默认 30 天。`lib.php` 会把它限制在 1-365 天，并换算成毫秒用于 Cookie 的 `Max-Age` 和服务端会话判断。调得太长会增加 Cookie 被盗后的风险窗口。
- **第 27 行**：空行。
- **第 28 行** `ALLOW_REGISTRATION=1`：`1` 允许公开注册；改成 `0` 后，注册接口和“注册用途”的邮箱验证码会被拒绝，但已有账号仍能登录。常见做法是部署后先注册自己的账号，再改成 `0` 关闭公开注册。

### 第 29-33 行：Cookie 安全策略
{{source}}
- **第 29 行**：空行。
- **第 30 行**：注释，说明 Cookie 策略；在 Cloudflare Tunnel/Nginx 后面用 `auto`，让 HTTPS 请求自动带上 `Secure`。
- **第 31 行**：注释，说明前后端不同站点时要把 `COOKIE_SAMESITE` 设为 `none` 并使用 HTTPS。因为浏览器规定 `SameSite=None` 必须同时带 `Secure`。
- **第 32 行** `COOKIE_SECURE=auto`：`auto` 会根据 `X-Forwarded-Proto`、`$_SERVER['HTTPS']`、`REQUEST_SCHEME` 判断是否 HTTPS；也可以显式写 `1`/`true` 或 `0`/`false`。本地 HTTP 开发用 `auto` 最方便，生产 HTTPS 不要强行写 `0`。
- **第 33 行** `COOKIE_SAMESITE=lax`：可选 `lax`、`strict`、`none`（大小写不敏感，其他值会被归为 `lax`）。同源部署用 `lax` 即可；把前端放到另一个域名时，跨站请求需要 `none`，同时必须 HTTPS。`none` 会强制给 Cookie 加 `Secure`。

### 第 34-37 行：跨域来源白名单
{{source}}
- **第 34 行**：空行。
- **第 35 行**：注释，说明可以允许另一个源的浏览器客户端访问，多个源用逗号分隔。
- **第 36 行**：被注释掉的示例，展示“一个正式域名 + 一个本地地址”的写法。实际值必须是完整的 `协议://主机[:端口]`，不能只写域名。
- **第 37 行**：空行，作为下一段的间隔。

> [!warning] 跨域不是“填了就能随便访问”
> `lib.php` 的 `apply_cors()` 只在请求的 `Origin` 精确出现在白名单里（或白名单含 `*`）时，才回写 `Access-Control-Allow-Origin` 和 `Access-Control-Allow-Credentials: true`。同源部署（前端和 `/api` 同一个域名）根本不需要配置它。不要把 `*` 和带 Cookie 的登录接口一起用，浏览器会拒绝这种组合。

### 第 38-44 行：AI 上游地址、模型、密钥与超时
{{source}}
- **第 38 行**：空行。
- **第 39 行**：注释，划分“AI 上游”配置段。
- **第 40-41 行**：注释解释调用链：浏览器只请求本服务器的 `/api/ai/chat`，服务器再转发给上游；真实的上游密钥只放服务器，绝不能写进前端。第 41 行是上游 Chat Completions 兼容地址。
- **第 42 行** `AI_MODEL=agnes-3.0-flash`：默认模型名。前端设置里显示的名字只是界面提示，真正决定模型的是这里（或用户自定义接口的请求体）。换模型要确认上游支持该名称。
- **第 43 行** `AI_API_KEY=`：上游提供商密钥，默认为空。为空时 Python 不会发送 `Authorization: Bearer ...`，适合只靠网关共享头鉴权的部署；如果你的上游要求 Bearer Key，就在这里填写。它是敏感信息，只能存在于 `server/.env`。
- **第 44 行** `AI_TIMEOUT_MS=120000`：等待上游响应的超时，单位毫秒，默认 120 秒。`service.py` 会把它限制在 5000-300000 毫秒；PHP 的 `max_execution_time` 是 180 秒，所以默认值留有余量。调得比 PHP 上限还大没有意义，请求会先被 PHP 截断。

### 第 45-50 行：网关共享请求头
{{source}}
- **第 45 行**：空行。
- **第 46 行**：注释，说明当前 Cloudflare 侧的项目期望一个共享请求头。
- **第 47 行**：注释，提醒如果你的网关用不同的头名/值，要同步修改下面两行。
- **第 48 行** `AI_SECRET_HEADER=X-MiLearn-Secret`：发给上游的请求头名称。它和 `AI_API_KEY` 是两套机制：前者是网关自定义的共享密钥，后者是标准的 Bearer 鉴权，可以同时存在。
- **第 49 行** `AI_SECRET_VALUE=...`：共享请求头的值，模板里是一个演示用的占位值。**部署时一定要换成自己的长随机值**，并且和网关侧配置一致。它不是真实的生产密钥，但也不要直接沿用模板值上线。
- **第 50 行**：空行。

> [!warning] 这两个值会同时影响 PHP 和 Python
> `lib.php` 把 `AI_SECRET_HEADER`/`AI_SECRET_VALUE` 放进配置，`service.py` 也从环境读取并加到上游请求头。只改一边会导致网关拒绝请求。修改后要重启整个后端，因为两个进程都只在启动时读取。

### 第 51-54 行：邮件验证码与 SMTP 说明
{{source}}
- **第 51 行**：空行。
- **第 52 行**：注释，划分“邮箱验证与密码重置”配置段。
- **第 53 行**：注释，说明使用网易（163/126/yeah.net）的 SSL SMTP。
- **第 54 行**：注释，强调要用邮箱设置里的“SMTP 授权码”，不是日常登录密码；发件人通常要和 `SMTP_USER` 一致。这是新手最容易踩的坑：拿登录密码去连 SMTP，服务器会直接拒绝认证。

### 第 55-60 行：SMTP 连接参数
{{source}}
- **第 55 行** `SMTP_HOST=smtp.163.com`：SMTP 服务器地址。126/yeah.net 要换成对应域名；其他邮件服务商同理。
- **第 56 行** `SMTP_PORT=465`：SSL 端口。`service.py` 在未显式设置 `SMTP_SECURE` 时，会根据端口是否为 465 推断是否用 SSL。
- **第 57 行** `SMTP_SECURE=1`：是否使用 SSL。解析规则是“除了 `0`/`false`/`no` 之外都算真”，所以 `1`、`true`、`yes` 都行。用 587 端口的 STARTTLS 时要按服务商要求调整。
- **第 58 行** `SMTP_USER=your-account@163.com`：登录 SMTP 的完整邮箱地址，是占位值，部署时替换成自己的。
- **第 59 行** `SMTP_PASS=your-netease-authorization-code`：SMTP 授权码占位符，不是登录密码。它是敏感信息，只能放在 `server/.env`，不要写进教程、截图或仓库。
- **第 60 行** `MAIL_FROM=your-account@163.com`：发件人地址，通常与 `SMTP_USER` 相同。`lib.php` 和 `service.py` 在它为空时会回退到 `SMTP_USER`。有些服务商要求 `MAIL_FROM` 必须是已认证的地址，否则会拒信。

> [!tip] 怎么判断邮件功能是否配好
> 只有 `SMTP_HOST`、`SMTP_USER`、`SMTP_PASS`、`MAIL_FROM` 都不为空，`email_configured` 才为真。可以访问 `/api/health` 看 `emailConfigured` 是否为 `true`。如果为 `false`，注册/重置密码会返回“服务器尚未配置发信邮箱”。

### 第 61-67 行：验证码签名密钥、有效期、冷却与尝试次数
{{source}}
- **第 61 行**：空行。
- **第 62 行**：注释，说明下一行用于给 6 位邮箱验证码签名；要生成一段长随机值并保密；更换后，尚未使用的验证码会全部失效。
- **第 63 行**：注释继续提醒保密和更换的影响。
- **第 64 行** `EMAIL_CODE_SECRET=replace-with-a-long-random-value`：HMAC 签名密钥的占位符。`service.py` 用它对验证码做签名，防止攻击者伪造；如果不设置，Python 每次启动会随机生成一个，重启后旧验证码自然失效。生产环境应显式设置一个稳定的长随机值。
- **第 65 行** `EMAIL_CODE_TTL_SECONDS=600`：验证码有效期，默认 600 秒（10 分钟）。代码会把值限制在 60-3600 秒。
- **第 66 行** `EMAIL_CODE_COOLDOWN_SECONDS=60`：同一邮箱两次发送之间的冷却时间，默认 60 秒，限制在 10-600 秒。它和 PHP 侧按 IP 的限流一起防止刷邮件。
- **第 67 行** `EMAIL_CODE_MAX_ATTEMPTS=5`：同一个验证码最多允许尝试几次，默认 5，限制在 1-20。超过后该验证码作废，必须重新发送。

> [!warning] 不要把“示例值”当成生产配置
> 这个文件里所有看起来像密钥、邮箱、授权码的内容都是占位符或演示值。复制成 `.env` 后，请逐项替换：SMTP 授权码、`EMAIL_CODE_SECRET`、`AI_API_KEY`（如需要）、`AI_SECRET_VALUE`。任何真实密钥都不要写进笔记、聊天记录或提交历史；一旦泄露，应立即在服务商后台轮换。

## 易错点与修改建议

- **行内注释会被当成值**：PHP 的解析器会把 `KEY=value # 说明` 里的 `# 说明` 一起保留，`start.sh` 的 `sed` 也不会删除它。注释请单独占一行。
- **改了 `.env` 只重启了 PHP**：Python 也读同一份文件，但它是独立进程。修改 SMTP、AI、验证码相关配置后，要重启整个 `start.sh`，让两个进程都重新加载。
- **`COOKIE_SAMESITE=none` 却没上 HTTPS**：浏览器会拒绝写入 `SameSite=None` 且没有 `Secure` 的 Cookie，表现为“登录成功但刷新又变成未登录”。跨站部署必须全程 HTTPS。
- **`DATA_DIR` 指向了 Web 可访问目录**：`server/data` 里有用户成绩和上传文件，绝不能被 Nginx 直接当静态目录暴露。用独立数据盘或确保反向代理只转发 `/api` 和 `dist`。
- **端口改了但代理没改**：`PORT`、`PYTHON_SERVICE_PORT`、Vite 的 `server.proxy.target`、Nginx 的 `proxy_pass` 是四处独立的配置，改端口时要一起检查。

## 自测

> [!question]- 点击查看答案
> 1. 真实环境变量和 `server/.env` 同时设置了 `PORT`，谁生效？
>    答：真实环境变量优先。`start.sh` 的 `resolve_config()` 先看环境变量；`lib.php` 的 `load_env_file()` 也会跳过已存在的环境变量。
> 2. 为什么 `PYTHON_SERVICE_PORT` 不需要在防火墙开放？
>    答：`service.py` 只绑定 `127.0.0.1`，只有本机的 PHP 能访问；外部机器即使知道端口也连不上，所以不需要对外开端口。
> 3. `EMAIL_CODE_SECRET` 留空会怎样？
>    答：Python 每次启动会随机生成一个签名密钥，验证码仍能工作，但重启后此前未使用的验证码全部失效；多实例部署时各实例的密钥还不一致，所以生产环境应显式设置。
> 4. `COOKIE_SECURE=auto` 是怎么判断的？
>    答：它依次检查 `X-Forwarded-Proto` 是否为 `https`、`$_SERVER['HTTPS']` 是否为真、`REQUEST_SCHEME` 是否为 `https`；满足任一条件就给 Cookie 加 `Secure`。也可以显式写 `1`/`0` 强制开关。
