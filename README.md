# MiLearn | MiLearn 双语说明

[中文](#中文) | [English](#english)

---

## 中文

MiLearn 是一个登录使用的学习空间：考试与学习数据保存在当前设备的 IndexedDB，并通过 PHP + Python 后端同步到云端。支持考试分析、辅助学习、知识点、错题、资料、Zomi AI 和中英文界面切换。

### 功能

- 者考试和辅助学习两种学习模式
- 考试管理、成绩趋势、排名、优势与薄弱学科分析
- Markdown 知识库、精选知识库、AI 抽问与错题簿
- 拍照整理知识点、拍照解析题目
- 资料上传、全文检索、收藏与备份恢复
- 中英文界面切换；浅色、深色、跟随系统三种明暗模式
- 账户登录、云端同步、资料文件同步

### 项目结构

```text
MiLearn/
├── src/                  # React + TypeScript 前端
├── server/               # PHP + Python 后端
├── android/              # Capacitor Android 工程
├── assets/               # 图标与启动图资源
├── public/               # 静态资源
├── 项目学习模板/         # 逐行代码精讲与学习笔记
├── README.md
├── DEPLOY_BACKEND.md
├── run.sh                # Termux 一键启动脚本
├── package.json
└── vite.config.ts
```

### 常用命令

```bash
npm ci
npm run check
npm run build
npm start
# Termux 一键启动（自动构建/后台运行/健康检查）：
./run.sh
```

开发模式：

```bash
npm run dev:server
npm run dev
```

### 后端与部署

后端运行需要 PHP 8.1+、Python 3.9+：

```bash
cp server/.env.example server/.env
npm run build
npm start
```

默认地址：`http://localhost:3000`。

Termux 部署可参考 `DEPLOY_BACKEND.md`。公网域名可通过 Cloudflare Tunnel 或反向代理接入：前端和 API 优先使用同源域名，以避免第三方 Cookie 与跨域问题。

当前域名示例：`https://milearn.starmi.cc.cd`

### 账户与 SMTP

注册需要邮箱验证码和发信邮箱配置。配置项位于 `server/.env`：

```text
SMTP_HOST=smtp.163.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=发信邮箱
SMTP_PASS=邮箱授权码
MAIL_FROM=发信邮箱
```

`SMTP_PASS`、AI 密钥和内部令牌只保存在服务器，不要提交到 Git。

### Android

```bash
npm run android:sync
npm run android:open
npm run android:apk
```

调试 APK 位于 `android/app/build/outputs/apk/debug/app-debug.apk`。

### 学习资料

`项目学习模板/` 包含逐行代码精讲、前端、后端、云同步、账户、资料与 AI 教程。推荐从 `项目学习模板/开始这里.md` 阅读。

---

## English

MiLearn is a login-required learning workspace. Exams and study data are cached in IndexedDB and synchronized to a PHP + Python backend. It supports exam analysis, assisted study, knowledge points, mistakes, materials, Zomi AI and bilingual interface switching.

### Features

- Exam analysis and assisted study modes
- Exam records, trends, ranks and subject strength/weakness analysis
- Markdown knowledge base, curated library, AI review and mistakes book
- Organize knowledge points or solve questions from photos
- Material uploads, full-text search, favorites and backup restore
- Chinese/English interface and system/light/dark appearance modes
- Account login and cloud synchronization

### Project Structure

```text
MiLearn/
├── src/                  # React + TypeScript frontend
├── server/               # PHP + Python backend
├── android/              # Capacitor Android project
├── assets/               # App icons and splash resources
├── public/               # Static resources
├── 项目学习模板/         # Code walkthrough and study notes
├── README.md
├── DEPLOY_BACKEND.md
├── run.sh                # one-command Termux launcher
├── package.json
└── vite.config.ts
```

### Common Commands

```bash
npm ci
npm run check
npm run build
npm start
# One-command Termux launcher (auto build/background/health check):
./run.sh
```

Development mode:

```bash
npm run dev:server
npm run dev
```

### Backend and Deployment

Backend requirements: PHP 8.1+ and Python 3.9+:

```bash
cp server/.env.example server/.env
npm run build
npm start
```

Default address: `http://localhost:3000`.

See `DEPLOY_BACKEND.md` for Termux, VPS, reverse proxy and Cloudflare Tunnel deployment. Prefer the same domain for the frontend and API to avoid third-party Cookie and cross-origin issues.

Example domain: `https://milearn.starmi.cc.cd`

### Accounts and SMTP

Registration requires email verification codes and SMTP configuration in `server/.env`:

```text
SMTP_HOST=smtp.163.com
SMTP_PORT=465
SMTP_SECURE=1
SMTP_USER=sender-email
SMTP_PASS=email-authorization-code
MAIL_FROM=sender-email
```

Never commit `SMTP_PASS`, AI keys or internal tokens to Git.

### Android

```bash
npm run android:sync
npm run android:open
npm run android:apk
```

Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`.

### Learning Resources

The `项目学习模板/` directory contains source walkthroughs and tutorials for the frontend, backend, cloud sync, accounts, materials and Zomi AI. Start with `项目学习模板/开始这里.md`.

## License

Add a license file before publishing or redistributing MiLearn publicly.
