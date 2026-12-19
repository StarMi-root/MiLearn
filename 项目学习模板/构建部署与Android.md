---
title: 构建部署与Android
tags:
  - MiLearn
  - 部署
  - Android
aliases:
  - 部署
  - Android 打包
  - Capacitor
---

# 构建、部署与 Android 封装

> [!abstract] 本篇目标
> 理解从源码到线上可访问服务的完整流程：前端构建、PHP + Python 启动、反向代理/Tunnel、Termux 部署、VPS 部署，以及 Capacitor Android 壳的特点与更新方式。

## 1. 构建产物与运行关系

```mermaid
flowchart LR
    Src[src/ 源码] -->|npm run check + vite build| Dist[dist/ 静态文件]
    Dist --> PHP[PHP :3000 托管 dist + /api]
    Env[server/.env] --> PHP
    Env --> Py[Python 127.0.0.1:3101]
    PHP --> Py
    Edge[Cloudflare Tunnel / Nginx TLS] --> PHP
    Apk[Android Capacitor 壳] -->|加载线上 https 地址| Edge
```

- 开发：`npm run dev` + `npm run dev:server`。
- 生产：先 `npm run build` 生成 `dist/`，再 `bash server/start.sh`；PHP 同时托管静态文件和 API，同源最省心。
- 只更新前端：本地/服务器重新 `npm run build`（或部署新的 `dist/`），PHP 立即提供新资源；若 PHP 内置服务器不一定需要重启，但改后端代码或 `.env` 必须重启。

## 2. 本地构建与部署前验证

```bash
npm ci
npm run check:server
npm run build
# 构建完成后可在本地完整运行测试
bash server/start.sh
```

确认：

- `dist/index.html` 与 `dist/assets/` 存在；
- `/api/health` 返回 `ok: true`、`pythonService: true`；
- 登录、同步、上传、AI 任一关键流程可用（按实际配置）；
- `git status` 中没有把 `server/.env`、`server/data/`、备份文件加入待提交。

## 3. 部署文件布局

服务器上需要保留：

```text
MiLearn/
├── dist/                       # 新构建的前端
├── server/
│   ├── router.php              # 新代码
│   ├── lib.php                 # 新代码
│   ├── service.py              # 新代码
│   ├── start.sh                # 新代码
│   ├── .env                    # 线上自己的配置，保留，不要覆盖为示例！
│   └── data/                   # 线上数据，保留并备份！
│       ├── milearn.json
│       └── files/
└── package.json（如需运行 npm 脚本）
```

> [!danger] 部署时最容易犯的错
> 不要把本地空 `server/data/` 或本地 `server/.env` 覆盖到线上；不要删除线上 `data/`。发布前先备份，更新代码/静态产物即可。
> 不要用 `git clean -fdx` 清理线上目录，它可能删掉被忽略的 `.env` 和 `data/`。

### 3.1 典型更新步骤（通用示例）

```bash
# 在服务器上先备份
tar czf "$HOME/milearn-backup-$(date +%F-%H%M).tar.gz" server/data server/.env
chmod 600 "$HOME"/milearn-backup-*.tar.gz

# 停旧服务（如果使用了 nohup/进程管理）
pkill -f 'php.*server/router.php' || true
pkill -f 'server/service.py' || true

# 更新代码与 dist（具体命令按你的发布方式：git pull / scp / rsync）
# 确保保留 server/.env 与 server/data/

# 启动并验证
nohup bash server/start.sh >> milearn.log 2>&1 &
curl -s http://127.0.0.1:3000/api/health
```

如果是本地构建后上传，最小部署集合是：`dist/`、`server/router.php`、`server/lib.php`、`server/service.py`、`server/start.sh`（没有 Node 也能运行后端）。需要运行 `npm start` 或构建时再放 `package.json` 等。

## 4. Termux（安卓手机）部署

适合个人自用/内网/演示，注意手机省电策略可能杀后台。

```bash
pkg update && pkg upgrade -y
pkg install -y php python git nodejs-lts ca-certificates
termux-wake-lock

git clone <你的仓库地址> MiLearn
cd MiLearn
npm ci
npm run build
cp server/.env.example server/.env
# 只编辑 .env 中需要的变量，注意保护权限
chmod 600 server/.env
```

后台运行与日志：

```bash
nohup bash server/start.sh >> milearn.log 2>&1 &
tail -f milearn.log
```

可选开机自启：Termux:Boot 应用的脚本在 `~/.termux/boot/` 下，例如：

```bash
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
cd "$HOME/MiLearn" || exit 1
# 如果进程未运行则启动（注意 pgrep 匹配写法避免匹配到自身）
pgrep -f "[b]ash server/start.sh" >/dev/null || nohup bash server/start.sh >> "$HOME/milearn.log" 2>&1 &
# 如果同时配置了 Cloudflare 命名隧道：
pgrep -f "[c]loudflared tunnel run <隧道名>" >/dev/null || nohup cloudflared tunnel run <隧道名> >> "$HOME/cloudflared.log" 2>&1 &
```

脚本中不要写任何密钥值；隧道凭据由 cloudflared 自己的配置/凭据文件管理。

### 4.1 Cloudflare Tunnel（线上 HTTPS 入口）

- 临时隧道：`cloudflared tunnel --url http://127.0.0.1:3000` 会得到随机 HTTPS 地址，适合测试。
- 长期使用：在 Cloudflare 配置命名隧道，绑定自己的域名/子域名，源站指向 `http://127.0.0.1:3000`。
- 只需把 PHP 的 3000 暴露给隧道；Python 3101 只监听 `127.0.0.1`，不要配置到隧道路由。
- Cloudflare 会传递 HTTPS 的 `X-Forwarded-Proto`，因此 `COOKIE_SECURE=auto` 通常可直接工作；若登录后无法保持会话，先检查这个头及 Cookie 属性。
- 当前项目的线上入口采用 **Cloudflare 命名隧道 + 自有子域名**；Tailscale 不是必需项，可以保持暂停/不启用。

### 4.2 Termux 注意事项

- 不要在 Termux 尝试 systemd、Docker 或 1Panel：通常没有 root/systemd。
- PHP 内置服务器多 worker 可能出现 `Failed to poll event` 日志，通常不影响功能；日志太大可以清空或截断。
- 手机切网、清理后台、电池优化可能杀进程；生产更推荐 VPS。
- 备份 `server/data` 和 `server/.env`；升级代码前先停旧进程。

## 5. VPS 部署（长期推荐）

以 Ubuntu + Nginx + systemd 为例（示例思路，具体按你的系统调整）。

### 5.1 安装和构建

```bash
sudo apt update
sudo apt install -y php-cli python3 nginx rsync
# 需要构建前端时再安装 Node 20/22 LTS
cd /opt/milearn
npm ci
npm run build
```

### 5.2 配置文件与环境变量

- 复制 `server/.env.example` 为 `/opt/milearn/server/.env`，设置真实配置。
- 数据目录可放到 `/var/lib/milearn`，在 `.env` 设置 `DATA_DIR=/var/lib/milearn`，并让运行用户有读写权限。
- VPS 位于 Nginx 后面时，设置 `HOST=127.0.0.1`（只让 Nginx 访问 PHP 端口），或按文档设置防火墙只允许本机/代理访问。
- `.env` 权限 600，数据目录 700。

### 5.3 Nginx 反向代理示例

```nginx
server {
    listen 443 ssl http2;
    server_name your-domain.example;

    # 证书配置按实际环境填写
    ssl_certificate     /path/fullchain.pem;
    ssl_certificate_key /path/privkey.pem;

    # 至少覆盖资料文件 30MB + 表单开销
    client_max_body_size 40m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
        proxy_send_timeout 180s;
    }
}

server {
    listen 80;
    server_name your-domain.example;
    return 301 https://$host$request_uri;
}
```

要点：

- `proxy_set_header X-Forwarded-Proto $scheme;` 影响 `COOKIE_SECURE=auto`。
- AI 请求可能需要较长时间，读超时要足够（但请求本身有超时控制）。
- 只反代 PHP 3000；不要为 Python 3101 建 location。

### 5.4 systemd 用户服务示例

```ini
# /etc/systemd/system/milearn.service
[Unit]
Description=MiLearn PHP + Python backend
After=network.target

[Service]
Type=simple
User=milearn
WorkingDirectory=/opt/milearn
EnvironmentFile=/opt/milearn/server/.env
ExecStart=/usr/bin/bash /opt/milearn/server/start.sh
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

> [!note] `EnvironmentFile` 与 `.env` 的数值读取
> 如果同时用 systemd `EnvironmentFile` 和项目自己的 `.env`，显示值可能以环境变量优先；请确保两处没有冲突的值。改完配置执行 `systemctl restart milearn`。

## 6. Android：Capacitor 壳

### 6.1 当前配置

`capacitor.config.ts`：

```ts
const config: CapacitorConfig = {
  appId: 'com.starmi.milearn',
  appName: 'MiLearn',
  webDir: 'dist',
  server: {
    url: 'https://milearn.starmi.cc.cd',
    cleartext: false,
  },
  android: {
    adjustMarginsForEdgeToEdge: 'auto',
  },
};
```

- `appId` 是 Android 包名。
- `appName` 是应用名。
- `server.url` 指向线上 HTTPS 地址：APK 只是一个 WebView 壳，实际页面、API、Cookie 都来自同一个线上源。
- `cleartext: false`：只允许 HTTPS，禁止明文 HTTP。
- `adjustMarginsForEdgeToEdge: 'auto'`：适配 Android 边到边显示。

### 6.2 为什么网页更新不需要重装 APK

因为壳加载的是线上 `https://...`，而不是打包在 APK 内的本地页面：

```mermaid
flowchart LR
    APK[APK 版本 1.0.4<br/>同源远程壳] -->|WebView| Live[线上 Web 应用]
    WebUpdate[更新 dist/ 和 PHP 代码] --> Live
```

只要：

- 域名/协议/端口不变；
- 后端 API 同源可用；
- 网页本身兼容 WebView；
- 没有新增/升级 Capacitor 原生插件或修改原生工程配置；

那么更新线上 Web 后，用户重新打开/刷新即可看到新版本，无需重新安装 APK。

### 6.3 什么时候需要重新构建 APK

- 修改 `capacitor.config.ts` 的 `appId`、`appName`、`server.url`、`cleartext` 等原生配置；
- 升级 Capacitor 或添加/升级原生插件；
- 修改 `android/` 下权限、图标、启动页、SDK 配置、签名等；
- 需要离线内置资源或其他原生能力。

> [!warning] 用户要求“更新 apk”才重建 APK
> 如果只是网页/后端更新，只需要构建并部署 `dist/` 与后端代码。不要无授权改动 APK 产物或签名；更新 APK 前确认原生配置与签名方案，保持兼容性（例如调试签名升级要保证同签名可覆盖安装）。

### 6.4 构建命令

需要 JDK 21 和 Android SDK（Android Studio 或命令行工具）：

```bash
npm ci
npm run android:sync   # npm run build && cap sync android
npm run android:open   # 可选：用 Android Studio 打开

# 命令行生成 debug APK
npm run android:apk    # android:sync 后执行 cd android && ./gradlew assembleDebug
```

产物通常在：

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

- `android:sync` 会执行前端构建并把 `dist/` 同步进 Android 工程，更新任何本地资源；即使远程加载，也保持工程与 Web 资源一致。
- 发布/长期使用可考虑正式签名 release 构建，但本项目约定保留调试签名/已有产物兼容性，改签名会导致旧安装无法直接覆盖。

## 7. 部署后的冒烟检查

```bash
# 本机或服务器上
curl -s http://127.0.0.1:3000/api/health

# 公网域名（把示例域名换成实际域名）
curl -s https://milearn.starmi.cc.cd/api/health
```

- 静态首页是否 200；
- `/api/health`：`ok: true`、`pythonService: true`，邮箱/AI 配置符合预期；
- 登录/注册/刷新保持登录；
- 同步测试：新增数据 → 等 1.4s 看 `PUT /api/data` → 刷新仍在；
- 上传资料 → `PUT /api/files`；
- 共享开关 → 精选库查询；
- 手机浏览器/APK 打开正常，无横向溢出；
- 日志没有 PHP 致命错误、Python 异常或密钥泄露。

## 8. 动手练习与自测

> [!example] 练习：画出你的发布流程
> 根据你实际使用 Termux 还是 VPS，写出从“改完代码”到“线上可见”的命令清单，要求包含：备份、构建、部署、重启、健康检查、回滚方法。不要包含真实密钥。

> [!question]- 为什么改后端代码必须重启，而 `dist/` 里的新文件可能不用重启 PHP？
> PHP 内置服务器每个请求会重新执行 `router.php`/加载相关代码，但长驻的 Python 进程不会自动重载 `service.py`，`.env` 也是在进程启动/配置缓存时读取；所以改后端代码/配置要重启整个 `start.sh`。前端静态文件由 PHP 按请求从磁盘读取，替换 `dist/` 后通常立即生效（浏览器缓存可能需刷新）。

> [!question]- APK 加载线上页面有什么好处和代价？
> 好处是网页更新无需重装 APK、登录态和 API 同源简单；代价是没网时无法打开完整应用（除非另有离线壳设计），并且线上地址/HTTPS 证书必须稳定可用。

> [!question]- 发布前为什么不能覆盖线上 `server/data/`？
> 那里面有全部用户、会话和云快照；覆盖会导致账号无法登录、数据丢失。部署脚本应只更新代码和 `dist/`，并把 `.env` 与 `data/` 列为保护/备份对象。

## 9. 相关笔记

- [[开发环境与运行]]
- [[后端-安全与配置]]
- [[后端-数据结构与持久化]]
- [[测试与排错指南]]
- [[项目基本信息]]

返回 [[学习地图]]。

#MiLearn #部署 #Android
