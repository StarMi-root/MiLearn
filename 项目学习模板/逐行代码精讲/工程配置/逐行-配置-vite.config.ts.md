---
title: "逐行精讲：`vite.config.ts`"
tags:
  - MiLearn
  - 逐行代码精讲
source_file: vite.config.ts
line_range: "1-21"
aliases:
  - vite.config.ts逐行精讲
---

# 逐行精讲：`vite.config.ts`

> [!abstract] 本篇讲什么
> 这是 Vite 的配置文件，只有 21 行却决定了三件事：构建产物用相对路径引用资源、开发服务器把 `/api` 转发给本机 PHP 后端、生产构建目标降到 ES2019 并放宽单文件体积警告。读完你会理解本地开发时浏览器为什么能“同源”调用 3000 端口的接口，以及为什么构建产物能放在 GitHub Pages 的子路径下。

关联教程：[[构建部署与Android]]、[[前端-React与TypeScript入门]]、[[从访问到登录-全栈链路]]

## 文件职责与整体流程

- **输入**：`vite` 开发命令、`vite build` 生产构建命令、`vite preview` 预览命令都会自动读取本文件（TypeScript 由 Vite 自己加载，不需要先手动编译）。
- **输出**：
  - 开发模式：启动带 React 插件与 `/api` 代理的开发服务器；
  - 构建模式：把 `index.html` 和 `src/` 打成 `dist/`，资源引用写成相对路径 `./assets/...`。
- **调用谁**：`vite.config.ts` 本身不被应用代码导入，而是 Vite 进程读取；其中代理目标连向 `server/start.sh` 启动的 PHP 服务。
- **本段范围**：原文件第 1-21 行，即整个 `vite.config.ts`。

```mermaid
flowchart LR
  A[浏览器<br/>localhost:5173] -- /api 请求 --> B[Vite 开发服务器<br/>server.proxy]
  B -- 转发到 --> C[PHP 后端<br/>127.0.0.1:3000]
  D[src + index.html] -- vite build<br/>base './' --> E[dist/assets + dist/index.html]
  E --> F[PHP -t dist 直接托管]
```

## 逐行讲解

### 第 1-4 行：导入配置辅助函数与 React 插件
{{source}}
- **第 1 行** `import { defineConfig } from 'vite'`：导入 `defineConfig`。它本身几乎只是“原样返回参数”的工具函数，但能让编辑器根据参数类型提示所有可用配置项，写错字段名时会报错；也支持异步函数形式的配置。
- **第 2 行** `import react from '@vitejs/plugin-react'`：导入 React 插件。它负责 JSX 转换、开发时的 Fast Refresh（修改组件后只热更新组件状态），以及 React 19 自动 JSX 运行时。
- **第 3 行**：空行。
- **第 4 行**：英文注释，说明 `base` 用相对路径，是为了构建产物能放在 GitHub Pages 的任意仓库子路径下（例如 `https://user.github.io/仓库名/`），也能适应 PHP 部署在子目录的场景。

### 第 5-7 行：相对 `base` 与 React 插件
{{source}}
- **第 5 行** `export default defineConfig({`：默认导出配置对象。Vite 支持 `.ts` 配置文件，会在 Node 中加载它并使用项目里的 TypeScript。
- **第 6 行** `base: './'`：资源基础路径设为相对路径。构建后 `dist/index.html` 里会写成 `./assets/index-xxxx.js` 和 `./favicon.svg`，而不是写死 `/assets/...`。这样放到 GitHub Pages 子路径、任意目录或 Capacitor 的 WebView 里都能找到资源。代价是：如果以后浏览器直接访问 `/foo/bar` 这种深层 URL，相对路径会从 `/foo/` 解析而找不到资源；本项目主要用应用内状态切换页面，不依赖 History 路由，所以不受影响。
- **第 7 行** `plugins: [react()]`：注册 React 插件实例。没有它，`.tsx` 无法编译，开发时会有 React 未定义或 JSX 语法错误。

### 第 8-16 行：开发服务器代理 `/api`
{{source}}
- **第 8 行**：`server` 对象，只影响 `vite` 开发服务器（以及按文档传入的部分预览行为），不影响真正的生产托管。
- **第 9 行**：注释提醒本地开发时要在另一个终端运行 `npm run dev:server`，让 3000 端口有 PHP 后端。
- **第 10 行**：`proxy` 配置代理表，键是“需要拦截的路径前缀”，值是转发规则。
- **第 11 行**：`'/api'`：只要浏览器请求以 `/api` 开头（如 `/api/health`、`/api/login`、`/api/ai/chat`），开发服务器就把请求转发出去，而不是当作前端文件找。
- **第 12 行**：`target: 'http://127.0.0.1:3000'`：转发目标，对应 `start.sh` 启动的 PHP 公共后端默认端口。改 `PORT` 时这里必须同步改；用 `127.0.0.1` 而不是 `localhost`，可以避免 Node 把 `localhost` 解析到 IPv6 `::1` 而后端只监听 IPv4 的连接失败。
- **第 13 行**：`changeOrigin: false`：不改变发给后端的 `Host` 请求头，仍是浏览器访问的 `localhost:5173`。PHP 后端不依赖 Host 做域名校验；同时浏览器视角下请求始终是 `http://localhost:5173/api/...`，Cookie 的 Host 也是 `localhost`（Cookie 不区分端口），所以登录会话在开发模式下能正常保存。如果以后后端需要基于 Host 的虚拟主机路由，才考虑改成 `true`。
- **第 14 行**：结束 `/api` 规则对象。
- **第 15 行**：结束 `proxy` 对象。
- **第 16 行**：结束 `server` 对象。

> [!warning] 代理只在 `npm run dev` 时生效
> `vite preview`（`npm run serve`）和上传到静态托管的 `dist/` 都不会读取 `server.proxy`。在预览里请求 `/api/...` 会得到 404 或 HTML；要完整联调，请使用 `npm run dev` + `npm run dev:server`，或者直接运行 `npm start` 让 PHP 同源提供页面和接口。

### 第 17-20 行：构建目标与体积警告阈值
{{source}}
- **第 17 行**：`build` 对象，只在 `vite build` 时生效。
- **第 18 行** `target: 'es2019'`：让打包器把语法降级到 ES2019 兼容级别，覆盖较旧的 Android System WebView 和浏览器。注意这和 `tsconfig.app.json` 的 `target: "ES2022"` 是两件事：后者只影响 TypeScript 检查和类型假设，真正写进 `dist/` 的转译结果由 Vite 这里的 `target` 决定。如果用了较新的运行时 API（如 `Array.prototype.at`、`structuredClone`），降级语法并不会自动补 polyfill，需要自己确认 WebView 支持情况。
- **第 19 行** `chunkSizeWarningLimit: 1400`：把“单个构建块超过 500 kB 就警告”的默认阈值提高到 1400 kB。项目里有 `pdfjs-dist`、`@material/web` 等大依赖，按需拆分后仍有些块较大；提高阈值只是减少构建日志噪声，并不会减小产物大小，也不会让加载变快。如果某块异常涨到几 MB，还是应该回头检查是否误把 PDF 或全部图标打进了首屏包。
- **第 20 行**：结束 `build` 对象。

### 第 21 行：结束配置导出
{{source}}
- **第 21 行** `});`：依次关闭 `defineConfig({ ... })` 的对象与函数调用，结束 `export default`。这一行每个字符都不可少：少一个括号 Vite 启动时会报配置解析失败。

## 易错点与修改建议

- **改了 `.env` 的 `PORT`，忘了改代理和反向代理**：`vite.config.ts` 的 `target` 是写死的 3000；`.env` 改端口后，开发模式的 `/api` 会连不上。可以把目标端口也做成环境变量读取，但要保证和后端一致。
- **把 `base` 改成 `'/'`**：在根域名部署没问题，但 GitHub Pages 子路径或 Capacitor 里会全部 404。除非明确只部署在站点根目录，否则保持 `'./'`。
- **以为 `target: 'es2019'` 会补全所有新 API**：它只转译语法（如可选链、空值合并等），不会自动加 `core-js` polyfill；使用 `Array.prototype.at`、`structuredClone` 等 API 前要确认目标 WebView 的版本。
- **在 `vite.config.ts` 里使用 Node 内置模块**：例如 `import path from 'node:path'` 需要安装 `@types/node`，否则 `npm run check` 会报找不到类型定义；当前配置只用了 Vite 和 React 插件，所以没引入 Node 类型。
- **把开发代理当成后端安全边界**：代理只是开发便利，不能阻止别人直接访问 3000 端口；生产环境要靠 PHP 路由、Cookie 和反向代理来保护。

## 自测

> [!question]- 点击查看答案
> 1. 为什么 `base` 设为 `'./'` 后，构建产物能直接拷贝到任意子目录？
>    答：`index.html` 里的脚本、样式、图标都写成相对路径 `./assets/...` 和 `./favicon.svg`，浏览器按当前页面所在目录解析，不依赖站点根路径。
> 2. 开发模式下 `changeOrigin: false` 意味着后端收到的 `Host` 是什么？
>    答：仍是浏览器请求的 `localhost:5173`。后端不依赖 Host 校验，而 Cookie 只按主机名（localhost）识别、不区分端口，所以会话能正常工作。
> 3. `vite preview` 能通过这个代理访问 `/api` 吗？
>    答：不能。`server.proxy` 是开发服务器配置，预览服务不会把 `/api` 转发到 3000；需要 `npm run dev` 或由 PHP 同源提供，或者另配反向代理。
> 4. `tsconfig.app.json` 的 `target: "ES2022"` 和这里的 `build.target: 'es2019'` 冲突吗？
>    答：不冲突，各管一段。TypeScript 的 target 影响类型检查与默认库，不产出运行文件（项目 `noEmit`）；Vite 的 build.target 决定最终打包输出的语法级别。
