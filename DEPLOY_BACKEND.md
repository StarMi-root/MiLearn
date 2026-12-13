# MiLearn 后端部署指南

这个后端是一个零依赖的 Node.js 服务，负责：

- 邮箱 + 密码注册 / 登录（scrypt 哈希，HttpOnly Cookie 会话）
- 每个用户的考试、知识点、错题、对话、设置快照
- 资料库文件的分片上传和恢复
- 默认 AI 的服务端代理：浏览器只请求 `/api/ai/chat`，上游密钥只放在服务器环境变量里
- 托管构建后的前端 `dist/`

MiLearn 启动后强制登录：浏览器会先请求 `/api/auth/me`，没有有效会话时只显示登录 / 注册页；后端不可用时也只显示连接提示，不会进入学习界面。

数据目录结构：

```text
server/data/
├── milearn.json          # 用户、会话、每个用户的数据快照
└── files/<userId>/       # 资料库文件本体
```

> `server/data` 和 `server/.env` 已在 `.gitignore` 中，不要提交到 Git。

## 一、本机试跑

需要 Node.js 20+。

```bash
npm ci
npm run build
cp server/.env.example server/.env
# 编辑 server/.env，至少确认 AI 上游配置；需要注册验证码/找回密码时再配置 SMTP
npm start
```

然后打开：

```text
http://127.0.0.1:3000
```

`npm start` 会同时提供前端和 `/api` 接口。第一次打开后先注册自己的账号（需先配置 SMTP，注册时输入邮箱验证码），注册成功后才能进入主界面；如果不想继续开放注册，把 `server/.env` 里的 `ALLOW_REGISTRATION` 改成 `0`，再重启服务。已有账号可以在登录页使用「忘记密码」通过邮箱验证码重置密码。

开发时前后端分开运行：

```bash
# 终端 1：后端
npm run dev:server

# 终端 2：前端，Vite 会把 /api 代理到 http://127.0.0.1:3000
npm run dev
```

## 二、配置项

复制 `server/.env.example` 为 `server/.env`，常用配置：

| 变量 | 说明 |
| --- | --- |
| `PORT` | 监听端口，默认 `3000` |
| `HOST` | 监听地址，默认 `0.0.0.0` |
| `DATA_DIR` | 数据目录，默认 `server/data` |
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
| `EMAIL_CODE_SECRET` | 验证码签名密钥，建议设置为长随机字符串 |
| `EMAIL_CODE_TTL_SECONDS` | 验证码有效期，默认 600 秒 |
| `EMAIL_CODE_COOLDOWN_SECONDS` | 同一邮箱重新获取验证码的间隔，默认 60 秒 |
| `EMAIL_CODE_MAX_ATTEMPTS` | 同一验证码允许的错误次数，默认 5 次 |

前端默认 AI 的模型名只是界面显示。真正的模型、Key 和鉴权头由后端决定。

邮箱验证码功能需要邮箱服务商开启 SMTP，并使用授权码。注册和找回密码的验证码都发送到用户填写的邮箱；密码找回不会泄露邮箱是否已注册。昵称在注册时做全局唯一校验，比较时忽略大小写和多余空格。

### 必读安全事项

1. 上线后尽快把 `ALLOW_REGISTRATION=0`，只保留自己的账号。
2. 不要把 `server/.env` 发到群里、提交到 Git 或放进前端构建。
3. 使用 HTTPS。HttpOnly Cookie 在 HTTPS 下更安全；`COOKIE_SECURE=auto` 需要反向代理正确传递 `X-Forwarded-Proto`。
4. `server/data` 中有密码哈希和全部用户数据，它没有做磁盘加密。请限制文件权限，并使用可信服务器 / 磁盘加密。
5. 邮箱 SMTP 授权码只填在 `server/.env` 的 `SMTP_PASS`。如果授权码曾出现在聊天记录、截图或日志里，请在网易邮箱中重置授权码，再把新值写回 `.env` 并重启服务。
6. 定期备份：

```bash
tar czf "milearn-backup-$(date +%F).tar.gz" server/data server/.env
```

## 三、部署到 Termux（安卓手机）

Termux 可以运行这个 Node 服务，但不建议把它当作长期生产服务器：手机可能被系统杀进程、休眠或切换网络。适合个人自用、内网访问或临时演示。

```bash
pkg update && pkg upgrade -y
pkg install nodejs-lts git

termux-wake-lock

git clone https://github.com/starmi-root/MiLearn.git
cd MiLearn

npm ci
npm run build

cp server/.env.example server/.env
nano server/.env
```

启动：

```bash
npm start
```

在手机浏览器打开 `http://127.0.0.1:3000`。同一局域网的其他设备可以打开 `http://手机局域网IP:3000`。

让服务在 Termux 会话中持续运行：

```bash
termux-wake-lock
nohup npm start >> milearn.log 2>&1 &
```

查看日志：

```bash
tail -f milearn.log
```

注意：

- 不要在 Termux 里使用 1Panel。Termux 没有 systemd、root 或 Docker，1Panel 无法按常规方式运行。
- 手机清理后台后进程可能停止，需要重新执行 `npm start`。
- 不要把 Termux 直接暴露到公网。用 Cloudflare Tunnel 或 Tailscale 做 HTTPS / 内网穿透。

### 用 Cloudflare Tunnel 暴露到公网

在 Termux 安装 Cloudflare Tunnel 客户端，然后：

```bash
cloudflared tunnel --url http://127.0.0.1:3000
```

临时隧道会给一个随机 HTTPS 地址。长期使用建议在 Cloudflare 后台配置命名隧道，绑定自己的域名，并把源站指向 `http://127.0.0.1:3000`。Cloudflare 会传递 HTTPS 的 `X-Forwarded-Proto`，所以 `COOKIE_SECURE=auto` 通常可以直接工作。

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
sudo apt install -y nodejs npm nginx
# 建议把 Node 升级到 22 LTS

git clone https://github.com/starmi-root/MiLearn.git /opt/milearn
cd /opt/milearn
npm ci
npm run build
cp server/.env.example server/.env
sudo nano server/.env
sudo mkdir -p /var/lib/milearn
sudo chown -R www-data:www-data /var/lib/milearn
```

把 `server/.env` 里的 `DATA_DIR` 设为：

```env
DATA_DIR=/var/lib/milearn
```

systemd：

```ini
# /etc/systemd/system/milearn.service
[Unit]
Description=MiLearn backend
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/milearn
EnvironmentFile=/opt/milearn/server/.env
ExecStart=/usr/bin/node /opt/milearn/server/index.mjs
Restart=always
RestartSec=3
User=www-data
Group=www-data

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now milearn
sudo systemctl status milearn
```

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
https://learn.example.com/api/*  -> Node 后端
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

## 六、GitHub Pages 的限制

GitHub Pages 只能托管静态文件，不能运行 `server/index.mjs`。由于 MiLearn 启动后强制登录，未配置 API 的 Pages 版本只会显示“无法连接后端”，不能进入学习界面。

如果要用 Pages 作为前端：

1. 让构建环境带上 `VITE_API_BASE_URL=https://api.example.com`。当前仓库工作流没有内置读取仓库变量，需要在 GitHub 网页里给构建步骤手动添加环境变量，或本地构建后发布 `dist/`。
2. 后端设置 `CORS_ORIGINS=https://你的用户名.github.io`、`COOKIE_SAMESITE=none`、`COOKIE_SECURE=1`，并通过 HTTPS 提供服务。
3. 重新发布 Pages。构建时会把 API 地址写入前端。

如果不想处理跨域 Cookie，直接把前端和 API 部署在同一个域名下（例如都通过 Nginx 反向代理）会更稳定。

## 七、常见问题

### 打开页面后停在「无法连接后端」

说明当前访问的是纯静态部署，或 `/api` 没有代理到 Node。登录页会阻止进入学习界面。检查：

```bash
curl https://你的域名/api/health
```

应返回 `{"ok":true,...}`。

### 默认 AI 返回 401

默认 AI 需要登录；登录后再试。若登录后仍 401，检查 Cookie 是否被 HTTPS / 跨域策略拦截。

### AI 返回 502 / 504

后端能收到请求，但连不上上游或超时。检查 `AI_UPSTREAM_URL`、服务器出网、`AI_API_KEY` 和 `AI_SECRET_*`。

### 上传资料返回 413

资料文件最大 30 MB。若用了 Nginx，还要确认 `client_max_body_size` 至少为 `35m`。

### 恢复云端后资料文件缺失

检查服务器 `data/files/<userId>/` 是否存在。云端快照和文件是分开保存的，备份时要同时备份 `server/data`。

### 本机和云端都有数据时没有自动同步

这是故意的保护。登录后如果检测到两边都有数据，账户卡片会显示「需要选择」，请选择使用云端数据或使用本机数据，避免误覆盖。
