# MiLearn 后端部署指南

MiLearn 后端采用 **PHP + Python 分层架构**：

- **PHP 公共后端**（`server/router.php`、`server/lib.php`）：运行在 PHP 内置 HTTP 服务器上，负责对外 `/api` 路由、前端 `dist/` 静态文件、账号与 HttpOnly Cookie 会话、JSON 数据库和文件锁、云端快照、资料文件，以及精选知识库的合并与查询。
- **Python 辅助服务**（`server/service.py`）：只监听本机回环地址 `127.0.0.1:3101`，由 PHP 通过内部请求调用，负责与旧 Node 后端兼容的 scrypt 密码哈希、邮箱验证码与 SMTP 发信、PHP 多 worker 共享的限流状态，以及默认 AI 的上游代理。
- **启动脚本**（`server/start.sh`）：先启动 Python 辅助服务，确认端口就绪后再启动 PHP 公共后端；收到退出信号时会一起停止两个服务。

公开 API 包括：

- 邮箱验证码注册 / 登录 / 找回密码（scrypt 哈希，HttpOnly Cookie 会话；昵称全局唯一）
- 每个用户的考试、知识点、错题、对话、设置云快照
- 资料库文件的上传、列表、下载和清理
- 精选知识库的共享合并与查询（只包含用户主动共享的知识点）
- 默认 AI 的服务端代理：浏览器只请求 `/api/ai/chat`，上游密钥只放在服务器环境变量里
- 托管构建后的前端 `dist/`

MiLearn 启动后强制登录：浏览器会先请求 `/api/auth/me`，没有有效会话时只显示登录 / 注册页；后端不可用时也只显示连接提示，不会进入学习界面。

数据目录结构（与旧版 Node 后端完全兼容）：

```text
server/data/
├── milearn.json          # 用户、会话、每个用户的数据快照、精选知识库
├── .milearn.lock         # PHP 写数据库时使用的 flock 锁文件
└── files/<userId>/       # 资料库文件本体
```

> `server/data` 和 `server/.env` 已在 `.gitignore` 中，不要提交到 Git。
> 从旧 Node 后端迁移时不需要转换数据库：现有 `milearn.json`、`scrypt$...` 密码哈希和会话 Cookie 可以直接沿用。

## 一、本机试跑

构建前端需要 Node.js 20+；运行后端需要 **PHP 8.1+ CLI** 和 **Python 3.9+**。PHP 不需要 `mbstring`、`intl` 或 `curl` 扩展（代码包含回退实现），只使用标准库函数；Python 发信和 AI 代理使用标准库 `ssl` / `smtplib` / `urllib`。

Debian / Ubuntu 安装运行依赖：

```bash
sudo apt install -y php-cli python3
```

Termux 安装运行依赖：

```bash
pkg install php python
```

构建并启动：

```bash
npm ci
npm run build
cp server/.env.example server/.env
# 编辑 server/.env，至少确认 AI 上游配置；需要注册验证码/找回密码时再配置 SMTP
npm start
```

`npm start` 会调用 `bash server/start.sh`，同时启动 Python 辅助服务和 PHP 公共后端。没有 Node.js 也可以直接运行 `bash server/start.sh`（需要已经存在 `dist/`）。打开：

```text
http://127.0.0.1:3000
```

第一次打开后先注册自己的账号（需先配置 SMTP，注册时输入邮箱验证码），注册成功后才能进入主界面；如果不想继续开放注册，把 `server/.env` 里的 `ALLOW_REGISTRATION` 改成 `0`，再重启服务。已有账号可以在登录页使用「忘记密码」通过邮箱验证码重置密码。

开发时前后端分开运行：

```bash
# 终端 1：启动 PHP + Python 后端（修改后端文件后需要重启）
npm run dev:server

# 终端 2：前端，Vite 会把 /api 代理到 http://127.0.0.1:3000
npm run dev
```

## 二、配置项

复制 `server/.env.example` 为 `server/.env`，常用配置：

| 变量 | 说明 |
| --- | --- |
| `PORT` | PHP 公共后端监听端口，默认 `3000` |
| `HOST` | PHP 公共后端监听地址，默认 `0.0.0.0`；VPS 用 Nginx 反向代理时建议设为 `127.0.0.1` |
| `PHP_CLI_SERVER_WORKERS` | PHP 内置服务器 worker 数量，默认 `4`；多 worker 可避免较慢的 AI 请求阻塞其他请求 |
| `PYTHON_SERVICE_PORT` | Python 辅助服务端口，默认 `3101`；只绑定 `127.0.0.1`，PHP 默认访问 `http://127.0.0.1:<port>` |
| `PYTHON_SERVICE_URL` | 可选：覆盖 PHP 访问 Python 辅助服务的地址；通常不需要设置，应与 `PYTHON_SERVICE_PORT` 一致 |
| `INTERNAL_API_TOKEN` | 可选：PHP 与 Python 之间的内部认证令牌；不填时使用 `EMAIL_CODE_SECRET`，两者都没有时使用本地默认值 |
| `DATA_DIR` | 数据目录，默认 `server/data`；相对路径按项目根目录解析 |
| `DIST_DIR` | 前端构建目录，默认项目根目录的 `dist` |
| `ALLOW_REGISTRATION` | `0` 关闭公开注册 |
| `COOKIE_SECURE` | `auto` 会按 `X-Forwarded-Proto` 判断 HTTPS；也可设为 `1` / `0` |
| `COOKIE_SAMESITE` | 同源部署用 `lax`；前后端不同站点且使用 HTTPS 时用 `none` |
| `CORS_ORIGINS` | 允许跨域的前端来源，逗号分隔；同源部署不用填 |
| `SESSION_DAYS` | 登录有效期，默认 30 天 |
| `AI_UPSTREAM_URL` | AI 上游完整地址，默认 `https://project-ai.cc.cd` |
| `AI_MODEL` | 服务端实际使用的模型，默认 `agnes-3.0-flash` |
| `AI_API_KEY` | 上游 Bearer Key；不需要可留空 |
| `AI_SECRET_HEADER` / `AI_SECRET_VALUE` | 上游额外鉴权头；当前 Cloudflare 端使用 `X-MiLearn-Secret` |
| `AI_TIMEOUT_MS` | AI 超时，默认 120 秒 |
| `SMTP_HOST` | 网易 SMTP 地址：163 用 `smtp.163.com`，126 用 `smtp.126.com` |
| `SMTP_PORT` | SMTP 端口，SSL 默认 `465` |
| `SMTP_SECURE` | `1` 使用 465 SSL；`0` 使用 STARTTLS（通常配合 587） |
| `SMTP_USER` | 完整发件邮箱地址，例如 `name@163.com` |
| `SMTP_PASS` | 网易邮箱设置中生成的 SMTP 授权码，不是登录密码 |
| `MAIL_FROM` | 发件地址，通常与 `SMTP_USER` 相同 |
| `EMAIL_CODE_SECRET` | 验证码签名密钥，也作为未设置 `INTERNAL_API_TOKEN` 时的内部令牌；建议设置为长随机字符串 |
| `EMAIL_CODE_TTL_SECONDS` | 验证码有效期，默认 600 秒 |
| `EMAIL_CODE_COOLDOWN_SECONDS` | 同一邮箱重新获取验证码的间隔，默认 60 秒 |
| `EMAIL_CODE_MAX_ATTEMPTS` | 同一验证码允许的错误次数，默认 5 次 |

前端默认 AI 的模型名只是界面显示。真正的模型、Key 和鉴权头由 Python 辅助服务从 `server/.env` 读取并决定。修改 `.env` 后需要重启整个后端（`start.sh` 会同时重启 PHP 和 Python）。

邮箱验证码功能需要邮箱服务商开启 SMTP，并使用授权码。注册和找回密码的验证码都发送到用户填写的邮箱；密码找回不会泄露邮箱是否已注册。昵称在注册时做全局唯一校验，比较时忽略大小写和多余空格。

### 必读安全事项

1. 上线后尽快把 `ALLOW_REGISTRATION=0`，只保留自己的账号。
2. 不要把 `server/.env` 发到群里、提交到 Git 或放进前端构建。
3. 使用 HTTPS。HttpOnly Cookie 在 HTTPS 下更安全；`COOKIE_SECURE=auto` 需要反向代理正确传递 `X-Forwarded-Proto`。
4. **只暴露 PHP 公共端口**。Python 辅助服务只绑定 `127.0.0.1`，不要用防火墙、端口转发或反向代理把它暴露到公网；它依赖 `X-MiLearn-Internal` 内部令牌认证。
5. `server/data` 中有密码哈希和全部用户数据，它没有做磁盘加密。请限制文件权限（数据目录建议 `700`），并使用可信服务器 / 磁盘加密。
6. 邮箱 SMTP 授权码只填在 `server/.env` 的 `SMTP_PASS`。如果授权码曾出现在聊天记录、截图或日志里，请在网易邮箱中重置授权码，再把新值写回 `.env` 并重启服务。
7. 定期备份：

```bash
tar czf "milearn-backup-$(date +%F).tar.gz" server/data server/.env
```

## 三、部署到 Termux（安卓手机）

Termux 可以运行 PHP + Python 后端，但不建议把它当作长期生产服务器：手机可能被系统杀进程、休眠或切换网络。适合个人自用、内网访问或临时演示。

```bash
pkg update && pkg upgrade -y
pkg install php python git nodejs-lts
# 如果只在手机运行已构建好的 dist，可省略 nodejs-lts；需要本地构建前端时再安装。

termux-wake-lock

git clone https://github.com/starmi-root/MiLearn.git
cd MiLearn

npm ci
npm run build

cp server/.env.example server/.env
nano server/.env
```

> 如果 `npm run build` 的 SMTP/HTTPS 证书校验遇到问题，可在 Termux 安装 `pkg install ca-certificates`。Python 的 `ssl`、`smtplib` 和 PHP 的 JSON / 哈希功能均来自标准安装。

### 一键启动脚本（Termux 推荐）

在项目根目录执行：

```bash
chmod +x run.sh
./run.sh
```

`run.sh` 会自动检查依赖（Termux 缺少 PHP/Python 时尝试通过 `pkg install` 安装）、在缺少 `dist/index.html` 时安装 Node.js 并构建前端、首次运行时从 `.env.example` 创建 `server/.env`、获取 `termux-wake-lock`，然后后台启动 PHP + Python 服务并等待 `/api/health` 通过。若检测到 `~/.cloudflared/config.yml` 或 `.yaml`，还会自动启动 Cloudflare Tunnel。

常用命令：

```bash
./run.sh              # 启动（后台运行）
./run.sh --build      # 强制重新构建前端后启动
./run.sh status       # 查看状态
./run.sh restart      # 重启
./run.sh stop         # 停止服务及由脚本启动的 Tunnel
./run.sh logs         # 查看后端日志
./run.sh foreground   # 前台运行
./run.sh build        # 只构建前端
```

后端日志默认位于 `~/milearn.log`，Tunnel 日志位于 `~/milearn-tunnel.log`。设置 `MILEARN_TUNNEL=0` 可关闭 Tunnel 自动启动。

手动启动：

```bash
npm start
# 或直接运行（不需要 npm）：
bash server/start.sh
```

在手机浏览器打开 `http://127.0.0.1:3000`。同一局域网的其他设备可以打开 `http://手机局域网IP:3000`。

让服务在 Termux 会话中持续运行：

```bash
termux-wake-lock
nohup bash server/start.sh >> milearn.log 2>&1 &
```

查看日志：

```bash
tail -f milearn.log
```

重启或更新后端代码时，先停止旧的 PHP 和 Python 进程再启动：

```bash
pkill -f 'php.*server/router.php' || true
pkill -f 'server/service.py' || true
nohup bash server/start.sh >> milearn.log 2>&1 &
```

> 从旧版 Node 后端迁移时，先停止旧的 `node server/index.mjs` 进程，保留原来的 `server/.env` 和 `server/data/`，再放入新的 PHP/Python 文件并用上面的命令启动。启动后访问 `/api/health`，确认 `"pythonService":true`；原有账号和会话可以直接继续使用。

注意：

- 不要在 Termux 里使用 1Panel。Termux 没有 systemd、root 或 Docker，1Panel 无法按常规方式运行。
- 手机清理后台后进程可能停止，需要重新执行 `bash server/start.sh` 或 `nohup bash server/start.sh >> milearn.log 2>&1 &`。
- 不要把 Termux 直接暴露到公网。用 Cloudflare Tunnel 或 Tailscale 做 HTTPS / 内网穿透。
- PHP 内置服务器在多个 worker 下可能向日志打印 `Failed to poll event`，这是其 poll 的提示信息，不影响请求处理；如果日志很大，可以清空 `milearn.log`。

### 用 Cloudflare Tunnel 暴露到公网

在 Termux 安装 Cloudflare Tunnel 客户端，然后：

```bash
cloudflared tunnel --url http://127.0.0.1:3000
```

临时隧道会给一个随机 HTTPS 地址。长期使用建议在 Cloudflare 后台配置命名隧道，绑定自己的域名，并把源站指向 `http://127.0.0.1:3000`。Cloudflare 会传递 HTTPS 的 `X-Forwarded-Proto`，所以 `COOKIE_SECURE=auto` 通常可以直接工作。只需要把 PHP 的 3000 端口交给 Tunnel，不需要也不能暴露 Python 的 3101 端口。

### 用 Tailscale 做内网访问

```bash
pkg install tailscale
tailscaled
tailscale up
```

然后通过 Tailscale 分配的设备 IP 访问 `http://手机IP:3000`。如果要用 Tailscale Funnel 暴露公网，需要 HTTPS 和对应域名配置。

## 四、部署到 VPS（推荐长期使用）

以 Ubuntu + Nginx + systemd 为例：

```bash
sudo apt update
sudo apt install -y nodejs npm nginx php-cli python3
# 建议把 Node 升级到 22 LTS（Node 只用于构建前端和运行 npm 脚本；后端运行时只需要 PHP + Python）

git clone https://github.com/starmi-root/MiLearn.git /opt/milearn
cd /opt/milearn
npm ci
npm run build
cp server/.env.example server/.env
sudo nano server/.env
sudo mkdir -p /var/lib/milearn
sudo chown -R www-data:www-data /var/lib/milearn
sudo chown www-data:www-data /opt/milearn/server/.env
sudo chmod 600 /opt/milearn/server/.env
```

把 `server/.env` 里的 `DATA_DIR` 设为：

```env
DATA_DIR=/var/lib/milearn
```

如果前面通过 Nginx 反向代理访问，建议把监听地址限制为本机：

```env
HOST=127.0.0.1
PORT=3000
```

> `server/start.sh` 和 `server/router.php` 由 `www-data` 读取，`.env` 需要属于 `www-data` 且权限为 `600`；`/var/lib/milearn` 也必须可由 `www-data` 写入。

systemd：

```ini
# /etc/systemd/system/milearn.service
[Unit]
Description=MiLearn PHP + Python backend
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/milearn
ExecStart=/bin/bash /opt/milearn/server/start.sh
Restart=always
RestartSec=3
User=www-data
Group=www-data
KillMode=mixed
TimeoutStopSec=10

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now milearn
sudo systemctl status milearn
```

`start.sh` 会读取 `server/.env` 并在收到 systemd 的停止信号时清理 PHP 和 Python 两个子进程。`PYTHON_SERVICE_PORT` 默认 `3101`，只监听回环地址，不需要在防火墙中开放；只需要让 Nginx 访问 PHP 的 `127.0.0.1:3000`。

Nginx：

```nginx
server {
    listen 80;
    server_name learn.example.com;

    client_max_body_size 35m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
    }
}
```

然后用 Certbot 或 Cloudflare 把域名切到 HTTPS。HTTPS 配好后：

```env
COOKIE_SECURE=auto
COOKIE_SAMESITE=lax
```

## 五、把前端和 API 分开部署

默认推荐前端和 API 在同一个域名下，例如：

```text
https://learn.example.com/       -> 前端 dist
https://learn.example.com/api/*  -> PHP 公共后端
```

这样 Cookie、同源策略和静态资源都最简单。

如果确实要把前端放在 `https://www.example.com`、API 放在 `https://api.example.com`：

1. 构建前端时设置 API 地址：

```bash
VITE_API_BASE_URL=https://api.example.com npm run build
```

2. 后端设置：

```env
CORS_ORIGINS=https://www.example.com
COOKIE_SAMESITE=none
COOKIE_SECURE=1
```

3. 两个域名都必须是 HTTPS，否则浏览器不会发送 `SameSite=None` 的 Cookie。

Android APK 如果加载的是本地 `https://localhost` 页面，也可以使用 `VITE_API_BASE_URL` 指向远程后端；但部分 WebView 会限制第三方 Cookie。优先推荐把网页放在浏览器中使用，或让前后端保持同源。

## 六、静态站点 的限制

静态站点 只能托管静态文件，不能运行 PHP + Python 后端（也不能运行旧版 Node 后端）。由于 MiLearn 启动后强制登录，未配置 API 的 Pages 版本只会显示“无法连接后端”，不能进入学习界面。

如果要用 Pages 作为前端：

1. 让构建环境带上 `VITE_API_BASE_URL=https://api.example.com`。当前仓库工作流没有内置读取仓库变量，需要在 GitHub 网页里给构建步骤手动添加环境变量，或本地构建后发布 `dist/`。
2. 后端设置 `CORS_ORIGINS=https://你的域名`、`COOKIE_SAMESITE=none`、`COOKIE_SECURE=1`，并通过 HTTPS 提供服务。
3. 重新发布 Pages。构建时会把 API 地址写入前端。

如果不想处理跨域 Cookie，直接把前端和 API 部署在同一个域名下（例如都通过 Nginx 反向代理）会更稳定。

## 七、常见问题

### 打开页面后停在「无法连接后端」

说明当前访问的是纯静态部署，或 `/api` 没有代理到 PHP 后端。登录页会阻止进入学习界面。检查：

```bash
curl http://127.0.0.1:3000/api/health
```

正常应返回 `{"ok":true,...,"pythonService":true}`。如果是在远程域名下检查：

```bash
curl https://你的域名/api/health
```

如果命令提示没有 `php` 或 `python3`，请安装运行依赖；如果提示 Python 辅助服务未能启动，检查 `PYTHON_SERVICE_PORT` 是否被其他程序占用，以及 `server/service.py` 是否能正常运行。

### `emailConfigured` / `aiConfigured` 为 false

检查 `server/.env` 中的 SMTP 和 AI 上游配置是否填写完整，修改后重启整个后端。注意只有 PHP 公共后端读取 `.env` 配置并返回健康状态，Python 辅助服务也读取同一份 `.env`。

### 默认 AI 返回 401

默认 AI 需要登录；登录后再试。若登录后仍 401，检查 Cookie 是否被 HTTPS / 跨域策略拦截。

### AI 返回 502 / 504

PHP 已把请求交给 Python 辅助服务，但 Python 连不上 AI 上游或超时。检查 `AI_UPSTREAM_URL`、服务器出网、`AI_API_KEY` 和 `AI_SECRET_*`；`/api/health` 的 `aiConfigured` 只检查是否配置了上游地址，不检查网络连通性。

### 验证码发送失败

确认 `/api/health` 中 `emailConfigured` 为 `true`，`SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` 正确，且 Termux 或 VPS 能访问 `SMTP_HOST` 对应端口。如果日志中出现 SSL 证书错误，确认服务器已安装 CA 证书（Debian 通常已有 `ca-certificates`；Termux 可执行 `pkg install ca-certificates`）。如果提示 `internal_service_unavailable`，检查 Python 辅助服务是否正在监听 `127.0.0.1:${PYTHON_SERVICE_PORT}`，以及 PHP 与 Python 是否读取同一份 `.env`。

### 上传资料返回 413

资料文件最大 30 MB。若用了 Nginx，还要确认 `client_max_body_size` 至少为 `35m`。

### 恢复云端后资料文件缺失

检查服务器 `data/files/<userId>/` 是否存在。云端快照和文件是分开保存的，备份时要同时备份 `server/data`。

### 本机和云端都有数据时没有自动同步

这是故意的保护。登录后如果检测到两边都有数据，账户卡片会显示「需要选择」，请选择使用云端数据或使用本机数据，避免误覆盖。
