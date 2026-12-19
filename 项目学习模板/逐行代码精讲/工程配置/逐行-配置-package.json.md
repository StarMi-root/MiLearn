---
title: "逐行精讲：`package.json`"
tags:
  - MiLearn
  - 逐行代码精讲
source_file: package.json
line_range: "1-41"
aliases:
  - package.json逐行精讲
---

# 逐行精讲：`package.json`

> [!abstract] 本篇讲什么
> `package.json` 是 MiLearn 的 Node 工程清单：它记录包名、版本、模块类型，提供开发、类型检查、构建、预览、启动后端和打包 Android 的脚本，并列出前端与 Capacitor 的依赖。读完你会知道每条 `npm run ...` 实际执行什么、每个依赖在项目里负责什么，以及哪些脚本适合本地、哪些会改动产物。

关联教程：[[构建部署与Android]]、[[目录结构与代码地图]]、[[测试与排错指南]]、[[开发环境与运行]]

## 文件职责与整体流程

- **输入**：开发者执行 `npm run <脚本>`，或 `npm ci` / `npm install` 读取依赖。
- **输出**：依赖安装到 `node_modules/`；脚本产出类型检查结果、`dist/` 构建产物、`android/` 同步结果或 APK。
- **与其他文件的关系**：`tsconfig.json` 及其子配置控制 `npm run check`；`vite.config.ts` 控制 `dev`/`build`/`preview`；`server/start.sh` 是 `start`/`dev:server` 的目标；`capacitor.config.ts` 配合 `cap sync android`。
- **本段范围**：原文件第 1-41 行，即整个 `package.json`。

## 逐行讲解

### 第 1-6 行：包的身份与模块类型
{{source}}
- **第 1 行** `{`：JSON 对象开始。`package.json` 必须是严格 JSON，不能写注释或尾随逗号，教程里的说明只能放在笔记中。
- **第 2 行** `"name": "mileen"`：npm 包标识，只能用小写字母、数字、连字符等。`mileen` 是项目内部的代号；界面显示名是 MiLearn（例如 `index.html`、`capacitor.config.ts` 里的 `appName`），本地存储键也用 `mileen-` 前缀，例如 `mileen-theme`、数据库名 `mileen-db`。
- **第 3 行** `"private": true`：标记私有包，防止误执行 `npm publish` 把项目发到公共 npm 仓库。它不影响安装依赖或本地构建。
- **第 4 行** `"version": "1.0.4"`：语义化版本号，仅作标识。`package-lock.json` 根条目的版本可能与这里不同步（当前 lock 里写的是旧版本号），这不影响 `npm ci` 安装依赖，但提交前可运行 `npm install --package-lock-only` 让两者一致。
- **第 5 行** `"type": "module"`：让 `.js` 文件按 ES Module 解析（`import`/`export`），而不是 CommonJS 的 `require`。Vite 7 和现代构建工具都按 ESM 工作；TypeScript 文件由各自的 `tsconfig` 和 Vite 处理。注意它不会改变 `server/*.php`、`server/*.py` 或 shell 脚本的运行时。
- **第 6 行** `"description": "MiLearn — 成绩分析与 AI 学习助手"`：包描述，和 `index.html` 的初始标题、`README.md` 的主题一致，方便 npm 工具和仓库页面展示。

### 第 7-19 行：`scripts` 命令表
{{source}}
- **第 7-8 行**：`scripts` 开始；`dev: "vite"` 启动 Vite 开发服务器（默认 `http://localhost:5173`），提供热更新和 `/api` 代理。它只启动前端，后端要在另一个终端运行 `npm run dev:server` 或 `npm start`。
- **第 9 行**：`check: "tsc -b --force"` 用 TypeScript 的 build 模式按 `tsconfig.json` 的 `references` 检查所有子项目（其实都是 `noEmit`，只做类型检查）。`--force` 忽略 `.tsbuildinfo` 缓存，强制全量重新检查，避免改过配置后还读旧结果。
- **第 10 行**：`build: "npm run check && vite build"` 先做类型检查，通过后才用 Vite 构建到 `dist/`。`&&` 表示前一步失败就不执行后一步，保证不会产出带类型错误的“看起来成功”的包。
- **第 11 行**：`preview: "vite preview"` 本地预览 `dist/`，默认只监听 localhost。它不包含开发代理，前后端分离时 `/api` 需要另外处理。
- **第 12 行**：`serve: "vite preview --host 0.0.0.0 --port 4173"` 把预览服务暴露到所有网卡、固定 4173 端口。适合给同一局域网的设备临时看构建结果；它没有后端 API、没有登录，只用于静态预览，不要长期对外。
- **第 13 行**：`start: "bash server/start.sh"` 一键启动 Python 辅助服务和 PHP 公共后端，PHP 直接托管 `dist/` 并处理 `/api`。需要 Python 3、PHP 8.1+ 和已经构建好的 `dist/`，不依赖 Node 运行时。
- **第 14 行**：`dev:server: "bash server/start.sh"` 与 `start` 相同，只是命名上用于和 `dev` 配对：终端 1 跑后端，终端 2 跑 Vite。
- **第 15 行**：`check:server` 用 `php -l` 检查 `server/lib.php`、`server/router.php` 的 PHP 语法，再用 `python3 -c '...'` 里的 `compile()` 检查 `server/service.py` 的 Python 语法。`compile(source, filename, "exec")` 只编译成字节码，不执行模块、不检查运行时依赖；PHP 的 `-l` 也只是语法检查。脚本里的引号嵌套是 JSON 转义后的写法，真正传给 shell 时内层是单引号包起来的 Python 代码。
- **第 16 行**：`android:sync: "npm run build && cap sync android"` 先重新构建 Web 产物，再让 Capacitor 把 `dist/`、配置和插件同步到 Android 工程（对应 `android/`）。改了前端或 `capacitor.config.ts` 后通常都要运行它。
- **第 17 行**：`android:open: "cap open android"` 用 Android Studio 打开 `android/` 工程，适合调试原生侧；没有安装 Android Studio 的环境可以不用。
- **第 18 行**：`android:apk: "npm run android:sync && cd android && ./gradlew assembleDebug"` 同步后进入 `android/` 执行 Gradle 生成 Debug APK。产物通常在 `android/app/build/outputs/apk/debug/`。Debug 包用于本地安装测试，正式发布还需要签名配置。
- **第 19 行**：`}` 结束 `scripts` 对象。

> [!tip] 没有测试脚本不代表没有验收手段
> 这个项目没有配置 Jest/Vitest，质量闸门主要是 `npm run check`（类型）+ `npm run check:server`（语法）+ 手动跑通 `npm run build` 和 `npm start`。`.gitignore` 忽略了 `dist/`，所以部署机器要先构建，或把构建好的 `dist/` 单独放进服务器。

### 第 20-31 行：运行时依赖 `dependencies`
{{source}}
- **第 20 行**：`dependencies` 是运行应用必需的包。版本前的 `^` 表示允许升级到同一主版本内的最新版本（例如 `^7.6.11` 可装 7.x 最新）；真正装的精确版本由 `package-lock.json` 固定。
- **第 21 行** `@capacitor/android`：Capacitor 的 Android 原生运行库，提供 WebView 桥接。`cap sync android` 会把它作为 Android 依赖加入 Gradle 工程。
- **第 22 行** `@capacitor/core`：Capacitor 核心 API。`src/lib/files.ts` 用 `Capacitor.isNativePlatform()` 判断当前是原生 App 还是浏览器，从而决定资料文件走原生文件系统还是浏览器下载。
- **第 23 行** `@capacitor/filesystem`：原生文件系统插件，在 Android 上把导出的备份/资料写入设备目录；`src/lib/files.ts` 里用 `Filesystem.writeFile`。
- **第 24 行** `@capacitor/share`：原生分享面板插件，`src/lib/files.ts` 用它把导出的文件分享给其他应用。它与 `filesystem`、`core` 必须保持同一大版本，当前都是 Capacitor 7。
- **第 25 行** `@material/web`：Google Material 3 的 Web Components。`src/main.tsx` 在入口处逐个导入按钮、输入框、开关、进度条、选择框、分割线等组件，HTML 里用 `<md-filled-button>` 之类的自定义标签。
- **第 26 行** `idb`：对浏览器 IndexedDB 的 Promise 封装，`src/lib/db.ts` 用 `openDB` 创建 `mileen-db`，避免手写繁琐的 `indexedDB.open` 回调。
- **第 27 行** `material-symbols`：Material Symbols 图标字体及 CSS，`src/main.tsx` 导入 `material-symbols/rounded.css`，`Icon` 组件用字体连字显示图标。这是本地 npm 包，不依赖外网字体 CDN。
- **第 28 行** `pdfjs-dist`：PDF.js 的构建产物，`src/lib/files.ts` 在预览 PDF 时动态 `import('pdfjs-dist')` 并加载 worker，所以它不会全部打进首屏主包。
- **第 29 行** `react`、**第 30 行** `react-dom`：React 19 核心与 DOM 渲染器，`src/main.tsx` 用 `createRoot(...).render(...)` 挂载应用。版本必须成对保持 19.x。
- **第 31 行**：`}` 结束 `dependencies`。

### 第 32-41 行：开发依赖 `devDependencies`
{{source}}
- **第 32 行**：`devDependencies` 只在安装依赖、构建、类型检查和打包 Android 时使用；构建后的前端产物不需要它们。但 `npm ci` 在服务器上默认也会装 dev 依赖，所以生产构建通常需要完整安装。
- **第 33 行** `@capacitor/assets`：Capacitor 的图标/启动图生成工具，根据源图片生成 Android 各尺寸资源；不参与运行时逻辑。
- **第 34 行** `@capacitor/cli`：`cap` 命令的来源（`cap sync`、`cap open`）。它与 `@capacitor/core`、`@capacitor/android` 同为 7.x 大版本，保证插件协议兼容。
- **第 35 行** `@types/react`、**第 36 行** `@types/react-dom`：React 19 的 TypeScript 类型声明。没有它们，`tsc -b` 会报无法找到 `react` 模块类型，JSX 属性也失去补全。
- **第 37 行** `@vitejs/plugin-react`：Vite 的 React 插件，提供 JSX 转换、开发时 Fast Refresh，并在 `vite.config.ts` 里通过 `react()` 注册。
- **第 38 行** `typescript`：TypeScript 编译器 `tsc`，是 `npm run check` 的核心；也只用于检查，真正转译和打包由 Vite/esbuild 完成。
- **第 39 行** `vite`：前端开发服务器与生产打包器，版本 7.x 要求 Node.js 20.19+ 或 22.12+。`vite.config.ts` 配置它的 `base`、代理和构建目标。
- **第 40 行**：`}` 结束 `devDependencies`。
- **第 41 行**：`}` 结束整个 JSON 对象。

> [!warning] Capacitor 与 Vite 的大版本要成组升级
> `@capacitor/core`、`@capacitor/cli`、`@capacitor/android` 以及各插件共享原生桥接协议，单独把某一个升到新大版本很容易出现原生端和 JS 端不匹配。升级时按 Capacitor 官方迁移指南成套升级，再执行 `npm run android:sync` 并重新构建 APK。

## 易错点与修改建议

- **只跑 `vite build` 没做类型检查**：`npm run build` 才会先执行 `npm run check`。手动直接 `npx vite build` 会跳过类型检查，类型错误可能拖到运行时才暴露。
- **改了 `src` 但没重新构建就刷新生产页面**：`npm start` 提供的是 `dist/` 里的旧产物。改完前端要重新 `npm run build`，然后刷新浏览器；如果是开发模式，则让 Vite 的 `dev` 负责热更新。
- **在服务器上把 `serve` 当正式服务**：`vite preview` 只适合看静态页面，没有 `/api`、登录、数据库和 AI 代理。正式使用请用 `npm start` 或反向代理到 PHP 后端。
- **忘记同步 Android 原生配置**：修改 `capacitor.config.ts`、前端代码或插件后，APK 里仍是旧内容。执行 `npm run android:sync` 或直接 `npm run android:apk` 重新打包。
- **把 `version` 当成功能版本控制依据**：这个版本号只是包元数据，应用内部没有从这里读取版本显示；改动它不会改变缓存策略或数据库版本（IndexedDB 版本在 `src/lib/db.ts` 里单独定义）。

## 自测

> [!question]- 点击查看答案
> 1. `npm run build` 和 `npx vite build` 的区别是什么？
>    答：`npm run build` 先跑 `npm run check`（`tsc -b --force` 类型检查），通过后才 `vite build`；直接 `vite build` 跳过类型检查。
> 2. `type: "module"` 对后端脚本有影响吗？
>    答：没有。它只决定 Node 如何解析 `.js` 文件；PHP、Python 和 shell 脚本由各自解释器运行。
> 3. `check:server` 能保证 `service.py` 运行时不缺依赖吗？
>    答：不能。它只用 `compile()` 检查 Python 语法、用 `php -l` 检查 PHP 语法，不导入模块也不连接数据库，运行时问题仍要靠启动和接口测试发现。
> 4. `pdfjs-dist` 为什么放在 `dependencies` 而不是 `devDependencies`？
>    答：浏览器在预览 PDF 时会运行时动态加载它，它是实际运行所需的代码，不只是构建工具；Vite 会为动态导入单独拆包并输出到 `dist/assets`。
