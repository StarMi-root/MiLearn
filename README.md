# MiLearn

MiLearn 是一个需要登录使用的学习空间：登录后，考试与学习数据会保存到你自己部署的 PHP + Python 后端，同时在本机保留 IndexedDB 缓存。你既能记录考试、查看趋势与排名、分析优势 / 薄弱学科，也能切换到「辅助学习」模式，整理各科知识点、拍照让 Zomi 总结、AI 抽问复习、收集错题和拍照解题。

## 功能

- 学习模式：在「考试分析」和「辅助学习」之间切换；两种模式共用本地数据，但导航、首页和 Zomi 的关注点会随模式变化。辅助学习模式不展示或分析考试成绩、排名与考试数据。
- 界面语言：顶栏或「设置 → 界面语言」可在中文 / English 之间切换；界面文案随之切换，你录入的考试、知识点、对话内容保持原语言。
- 考试管理：支持初一、初二、初三、高中四种考试模式，自动匹配科目和满分；语文、数学、英语必填，其他科目按需填写；总分、得分率、班级 / 年级排名自动计算。
- 成绩分析：学情总览会合并全部考试，按得分率统一比较不同满分与考试模式；支持全部科目或单科分析，提供累计失分饼图、全量趋势折线图、学科累计表现表、排名变化与优势 / 薄弱学科建议。
- 辅助学习：用 Markdown 建立分学科知识库，支持手动录入、导入 / 导出 `.md`、单条与整科导出；拍照识别笔记后由在线 AI 整理成知识点。
- 精选知识库：用户可以在知识点编辑页主动打开「收入精选知识库」；云同步后，服务器按学科和标题自动合并各用户的优质内容，并保留作者昵称署名。其他用户可在「知识库 → 精选知识库」浏览并一键加入自己的知识库。未主动共享的知识点不会上传到精选库，取消共享或删除后会在下次同步时移除。
- 抽问复习：根据知识点生成问题，可自评「记住了 / 没答出来」；未答出的内容会进入错题簿，支持筛选、展开核对和标记已掌握。在线 AI 不可用时会使用本地出题回退。
- 拍照解题：上传题目照片，通过在线 AI 解析题目、步骤与答案，并保存到错题簿。
- 账户与云同步：启动后必须先登录或注册才能进入主界面；进入后考试、知识点、错题、对话、设置和资料文件会自动备份到服务器，支持换设备恢复。本机和云端都有数据时会暂停自动同步，由你选择保留哪一边。不同账号共用一台设备时，会清除上一个账号的本机缓存，避免数据串号。
- Zomi 助手：默认 AI 通过 MiLearn 后端转发，上游密钥只保存在服务器。也可在设置中切换为自己的 OpenAI 兼容 Chat Completions 接口。AI 高级参数默认折叠，避免误改。辅助学习模式下的对话与考试分析对话分开保存，且不会携带考试上下文。
- 学习资料：上传试卷、答题卡、答题规范、改卷标准和日常资料；支持图片、PDF、文本预览与全文检索。
- 搜索、收藏、备份导入导出。
- 视觉主题：在侧边栏「主题」页可在「默认」「赛博朋克」「蒸汽朋克」之间切换。「赛博朋克」以深夜蓝紫、霓虹粉青、透视网格和 HUD 仪表为灵感；「蒸汽朋克」以黄铜齿轮、压力表、羊皮纸和旧车票为灵感。夜城与机械插画使用项目内 SVG，其余图形由 CSS 自绘，不加载外部图片或网络资源。视觉主题与浅色 / 深色 / 跟随系统模式相互独立。
- 响应式布局：桌面端双导航轨，移动端底栏 + 抽屉；支持键盘操作和减弱动效偏好。

### 考试模式与默认满分

- 初一：语文、数学、英语、地理、历史、政治各 100 分，生物 90 分，共 7 科 690 分。
- 初二：在初一基础上增加物理 90 分，共 8 科 780 分。
- 初三：在初二基础上增加化学 90 分，共 9 科 870 分。
- 高中：语文、数学、英语各 150 分，物理、化学、生物、历史、地理、政治各 100 分，共 9 科 1050 分；未选科目可移除。

每科满分都能按实际试卷继续修改；旧考试没有模式字段时会根据科目和分值自动推断。

登录后，考试、知识点、错题、文件、对话与设置会写入当前设备的 IndexedDB，并自动同步到你自己部署的 MiLearn 后端；资料文件本体单独上传，不写入 JSON 快照。未登录或后端不可用时不会进入主界面，只显示登录页和连接提示。在线 AI 仅在用户主动发送消息、整理照片或解析题目时调用；默认 AI 先经过后端代理，自定义接口则直接由浏览器请求。图片整理与拍照解题必须启用在线 AI，未启用时界面会明确提示。视觉主题与明暗模式也会随设置保存并纳入本地 JSON 备份。

## 📁 项目结构

```
MiLearn/
├── src/                          # 前端 React 源码（Vite + TypeScript）
│   ├── main.tsx                  # 应用入口，注册 Material Web 组件并渲染 App
│   ├── App.tsx                   # 根组件：登录门禁、页面路由、弹层与 FAB 统一管理
│   ├── constants.ts              # 学科、考试模式、资料分类、导航项、视觉主题、AI 预设等常量
│   ├── types.ts                  # TypeScript 类型定义（Exam, KnowledgePoint, Material, Settings...）
│   ├── store/AppStore.tsx        # 全局状态仓库（Context + useState）：数据、账号、云同步、弹层
│   ├── lib/                      # 核心库：api/db/backup/i18n/ai/zomi/analysis/overview/study/files/format
│   ├── pages/                    # 12 个页面（Home/Analysis/ExamDetail/Knowledge/Review/Mistakes/...）
│   ├── components/               # 25 个组件（ZomiPanel/ExamFormSheet/NavRail/Charts/...）
│   ├── hooks/                    # useHashRoute / useOverlay / useTheme / useTranslation
│   └── styles/                   # CSS Token / 布局 / 页面 / 视觉主题（default/cyberpunk/steampunk）
├── server/                       # 后端（PHP + Python）
│   ├── router.php                # 公共 HTTP 路由与 /api 接口分发
│   ├── lib.php                   # 配置、JSON 数据库/文件锁、会话、精选知识库合并、资料文件
│   ├── service.py                # Python 辅助服务（127.0.0.1:3101）：scrypt、邮件、限流、AI 代理
│   ├── start.sh                  # 启动脚本：先启 Python 后启 PHP，退出时一起清理
│   └── .env.example              # 环境变量模板（复制为 server/.env 后编辑，不提交 Git）
├── android/                      # Capacitor Android 原生工程
├── public/                       # 静态资源（favicon.svg）
├── assets/                       # 应用图标与启动画面
├── dist_backup/                  # 前端构建产物备份
├── 项目学习模板/                 # 📚 Obsidian 学习知识库（逐行代码精讲、教程、练习）
│   ├── 逐行代码精讲/             # 每个源文件的逐行代码讲解
│   ├── 核心-*.md                 # 状态管理、云同步、IndexedDB、Zomi AI 等核心功能
│   ├── 后端-*.md                 # PHP 接口、Python 服务、安全配置、数据持久化
│   ├── 前端-*.md                 # React 入门、界面路由、CSS 主题
│   └── 模板/                     # 可复制到其他项目的空白笔记模板
├── README.md
├── DEPLOY_BACKEND.md             # 后端部署指南（VPS / Termux / Cloudflare Tunnel / Nginx）
├── capacitor.config.ts
├── vite.config.ts
└── package.json
```

## 常用命令

构建前端需要 Node.js 20+；运行后端需要 PHP 8.1+ 与 Python 3.9+（Debian / Ubuntu 可执行 `sudo apt install php-cli python3`，Termux 可执行 `pkg install php python`）。后端运行本身不依赖 Node.js；没有 Node.js 时也可以在构建好 `dist/` 后直接运行 `bash server/start.sh`。

```bash
# 按 package-lock.json 安装依赖
npm ci

# TypeScript 类型检查
npm run check

# 生产构建（会先执行类型检查）
npm run build

# 预览 dist 中的生产构建，地址 http://localhost:4173
npm run serve

# 启动前后端一体的生产服务，地址 http://localhost:3000
npm start
```

开发模式：

```bash
# 终端 1：启动 PHP + Python 后端（修改后端代码后需重启）
npm run dev:server

# 终端 2：Vite 前端，/api 会代理到 3000 端口
npm run dev
```

构建产物在 `dist/`。Vite 使用根路径 `base: '/'`，路由为 hash 模式，可部署到独立域名或 Termux 根目录，无需服务器重写。`npm run serve` 只预览已经构建好的 `dist/`，不包含 `/api` 后端；需要登录、云同步或默认 AI 时请使用 `npm start`。

## 后端、账户与云同步

后端采用 PHP + Python 分层架构，提供邮箱验证码注册、密码找回、按用户保存数据、资料文件同步、精选知识库和默认 AI 代理：

- **PHP 公共后端**（`server/router.php`、`server/lib.php`）：运行在 PHP 8.1+ 内置服务器上，负责公开的 `/api` 路由、`dist/` 静态文件、账号与 HttpOnly Cookie 会话、`server/data/milearn.json` 文件锁持久化、云端快照、资料文件和精选知识库合并。
- **Python 辅助服务**（`server/service.py`）：只监听 `127.0.0.1:3101`，由 PHP 通过内部令牌调用，负责与旧数据兼容的 scrypt 密码哈希、邮箱验证码与 SMTP 发信、共享限流和 AI 上游代理。
- **启动脚本**（`server/start.sh`）：同时启动 Python 辅助服务和 PHP 公共后端；`npm start` / `npm run dev:server` 都会调用它。

旧版 Node 后端写入的 `server/data/milearn.json`、会话 Cookie 和 `scrypt$...` 密码哈希保持兼容，可以直接沿用现有数据目录。前端和 API 默认同源：

```bash
cp server/.env.example server/.env
# 编辑 server/.env，配置 AI_UPSTREAM_URL / AI_MODEL / AI_SECRET_* 等
# 如需注册验证码和密码找回，还要配置 SMTP_HOST / SMTP_USER / SMTP_PASS 等
npm run build
npm start
# 打开 http://localhost:3000
```

注册时需要先输入邮箱并获取 6 位验证码；昵称在全部账号中不能重复（忽略大小写和首尾空格）。忘记密码时使用注册邮箱接收验证码，重置后会自动登录，并让该账号的其他旧会话失效。邮件发送使用网易邮箱 SMTP，授权码只放在 `server/.env` 的 `SMTP_PASS` 中，不会进入浏览器。

精选知识库通过 `GET /api/library` 提供登录用户浏览。内容来源只包括用户主动标记 `shared: true` 并完成云同步的知识点；服务器会按「学科 + 规范化标题」去重合并、保留全部贡献者昵称，并优先采用质量评分更高的正文。精选库会写入 `server/data/milearn.json` 的 `library` 字段，不需要额外数据库。

需要在 `server/.env` 中配置 AI 上游和密钥；这些信息不会再进入浏览器。PHP 与 Python 服务通过 `PYTHON_SERVICE_PORT`（默认 `3101`）和可选 `INTERNAL_API_TOKEN` 通信，完整配置、Termux、VPS、Nginx、Cloudflare Tunnel、HTTPS Cookie、进程管理与备份说明见 **[DEPLOY_BACKEND.md](./DEPLOY_BACKEND.md)**。

## Android APK

项目使用 Capacitor 封装 Android 应用，原生工程位于 `android/`。构建环境需要 Node.js 20+、JDK 21，以及 Android SDK Platform 35 / Build Tools 35。

```bash
# 构建 Web 产物并同步到 Android 工程
npm run android:sync

# 用 Android Studio 打开原生工程
npm run android:open

# 生成调试 APK
npm run android:apk
```

APK 默认输出到 `android/app/build/outputs/apk/debug/app-debug.apk`。Android 端的 Markdown、JSON 备份和资料导出会写入应用缓存，再通过系统分享面板保存到「文件」或发送到其他应用。

如果需要让 APK 连接远程后端，构建时设置 `VITE_API_BASE_URL`，并在后端配置对应的 `CORS_ORIGINS` 与 Cookie 策略：

```bash
VITE_API_BASE_URL=https://learn.example.com npm run android:sync
```

Android WebView 可能限制第三方 Cookie，优先推荐同源部署或在手机浏览器中使用。

## 部署到 静态站点

`dist/` 是构建产物，不需要提交到 Git。项目部署到自有域名或 Termux 时，直接运行后端和生成的前端产物。

1. 在仓库 **Settings → Pages** 中把发布来源设为 **GitHub Actions**。

3. 打开 Pages 地址。刷新页面不会 404；登录状态、云同步和默认 AI 需要连接后端。若前端和 API 不同源，需要让构建环境带上 `VITE_API_BASE_URL`（例如 `https://learn.example.com`）；当前仓库工作流没有内置读取仓库变量，可在 GitHub 网页里给构建步骤添加环境变量，或本地构建后发布 `dist/`。



> 静态站点 只能托管静态文件，不能运行后端。因为 MiLearn 现在要求登录，未配置 `VITE_API_BASE_URL` 的 Pages 版本只会显示“无法连接后端”，不能进入学习界面。请按 `DEPLOY_BACKEND.md` 部署 PHP + Python 后端，并把 Pages 构建连接到该后端；跨域部署需要同时配置后端 `CORS_ORIGINS`、`COOKIE_SAMESITE=none` 和 `COOKIE_SECURE=1`。

## Zomi 在线 AI

默认 AI 的浏览器请求地址是 `/api/ai/chat`，由 MiLearn 后端转发到 `AI_UPSTREAM_URL`（默认 `https://project-ai.cc.cd`，默认模型 `agnes-3.0-flash`）。上游 Key 和 `X-MiLearn-Secret` 只放在 `server/.env`，浏览器不需要填写。默认 AI 需要登录；设置页的高级参数默认折叠，可在 **设置 → Zomi 在线 AI → 配置 AI 接口** 中关闭在线 AI，或切换为以下自定义配置：

- OpenAI 兼容接口地址
- API Key
- 模型名称

自定义接口需要允许浏览器跨域请求（CORS）。如果在线请求失败，Zomi 会自动回退到本地分析并明确提示原因。图片总结知识点、拍照解析题目和 AI 出题也使用这套配置。自定义 API Key 只保存在本机 IndexedDB，导出的 JSON 备份和云端快照都不包含 Key。

## 📚 学习与教程

如果你是初学者，或希望深入理解 MiLearn 的每一行代码，可以使用仓库中附带的 **Obsidian 项目学习知识库**（位于 `项目学习模板/` 文件夹）。它把 MiLearn 拆成一篇篇可独立阅读、互相双向链接的教程，适合在 Obsidian 中打开文件夹作为仓库阅读。

### 推荐阅读路线

| 阶段 | 内容 | 对应笔记 |
|---|---|---|
| 认识项目 | 项目是什么、整体架构、代码在哪 | [[项目基本信息]] → [[项目架构总览]] → [[目录结构与代码地图]] |
| 把项目跑起来 | 安装依赖、构建、启动前后端 | [[开发环境与运行]] |
| 全栈主线 | 从输入网址到看到首页，中间发生了什么 | [[从访问到登录-全栈链路]] → [[核心-账户与登录流程]] → [[后端-PHP公共接口]] |
| 前端基础 | React/TypeScript 入门、页面路由、CSS 主题 | [[前端-React与TypeScript入门]] → [[前端-界面结构与路由]] → [[前端-CSS设计与主题]] |
| 数据与同步 | IndexedDB 本地库、云端快照、冲突处理、备份导入导出 | [[核心-IndexedDB本地数据库]] → [[核心-云同步与冲突处理]] → [[核心-备份导入导出]] → [[后端-数据结构与持久化]] |
| 学习功能 | 考试分析模型、辅助学习与知识库、精选知识库合并、学习资料文件 | [[核心-考试分析与成绩模型]] → [[核心-辅助学习与知识库]] → [[核心-精选知识库共享与合并]] → [[核心-学习资料与文件处理]] |
| AI 服务 | Zomi 助手、本地回复与在线 AI、Python 辅助服务、安全配置 | [[核心-Zomi助手与AI调用]] → [[后端-Python辅助服务]] → [[后端-安全与配置]] |
| 验证与部署 | 测试排错、VPS/Termux 部署、静态站点、Android APK | [[测试与排错指南]] → [[构建部署与Android]] → [[DEPLOY_BACKEND.md](./DEPLOY_BACKEND.md)] |

### 逐行代码精讲

`项目学习模板/逐行代码精讲/` 目录下提供了**每个核心源文件的逐行代码讲解**，适合把源码文件和笔记并排阅读：

- [[逐行-前端-入口-main.tsx]]
- [[逐行-前端-根-App.tsx]]
- [[逐行-前端-常量-constants.ts]]
- [[逐行-前端-类型-types.ts]]
- [[逐行-前端-状态管理-AppStore.tsx]]
- [[逐行-前端-核心库-api.ts]]
- [[逐行-前端-核心库-db.ts]]
- [[逐行-前端-核心库-backup.ts]]
- [[逐行-后端-router.php]]
- [[逐行-后端-lib.php]]
- [[逐行-后端-service.py]]
- [[逐行-后端-start.sh]]
- [[逐行-后端-env.example]]

完整文件清单请见 [[逐行代码精讲总览]]。

> [!info] 使用方法
> 在 Obsidian 中选择“打开文件夹作为仓库”，指向 `项目学习模板/` 文件夹；从 [[开始这里]] 或 [[学习地图]] 开始阅读。所有笔记使用 Obsidian 原生语法（双链、Callout、Mermaid 图），无需安装社区插件。
