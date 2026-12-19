---
title: 逐行代码精讲 - package.json
tags:
  - MiLearn
  - 前端
  - 工程配置
  - 逐行代码精讲
aliases:
  - package.json 逐行
---

# 逐行代码精讲 - package.json

> [!abstract] 本篇目标
> 把 `package.json` 的每一行都讲清楚：这是 Node.js 项目的**清单文件**，定义了项目名称、版本、脚本命令、运行时依赖和开发依赖，是 `npm ci` / `npm install` / `npm run` 的基础。

## 1. 文件定位

路径：项目根目录 `package.json`

## 2. 完整源码与逐行讲解

```json
{
  "name": "mileen",
  "private": true,
  "version": "1.0.4",
  "type": "module",
  "description": "MiLearn — 成绩分析与 AI 学习助手",
```

- **`name`**：npm 包名 `mileen`（注意早期拼写，与项目显示名 MiLearn 不同）。
- **`private: true`**：标记为私有包，防止意外发布到 npm 公共仓库。
- **`version`**：当前版本 `1.0.4`。
- **`type: "module"`**：使用 ES 模块（`.ts`/`.tsx` 默认当作 ESM），`import`/`export` 原生支持。
- **`description`**：项目描述。

```json
  "scripts": {
    "dev": "vite",
    "check": "tsc -b --force",
    "build": "npm run check && vite build",
    "preview": "vite preview",
    "serve": "vite preview --host 0.0.0.0 --port 4173",
    "start": "bash server/start.sh",
    "dev:server": "bash server/start.sh",
    "check:server": "php -l server/lib.php && php -l server/router.php && python3 -c '...'",
    "android:sync": "npm run build && cap sync android",
    "android:open": "cap open android",
    "android:apk": "npm run android:sync && cd android && ./gradlew assembleDebug"
  },
```

- **`dev`**：启动 Vite 开发服务器（前端热更新）。
- **`check`**：运行 TypeScript 项目引用构建（`tsc -b --force`），强制类型检查。
- **`build`**：先 `check` 类型检查，再 `vite build` 生产构建到 `dist/`。
- **`preview`**：本地预览构建产物。
- **`serve`**：预览构建产物，监听 `0.0.0.0:4173`，可用于局域网访问。
- **`start` / `dev:server`**：启动 `server/start.sh`，同时启动 Python + PHP 后端。
- **`check:server`**：检查 PHP 语法（`php -l`）和 Python 语法（`compile`）。
- **`android:sync`**：构建 Web 产物并用 Capacitor 同步到 Android 原生工程。
- **`android:open`**：用 Android Studio 打开 Android 原生工程。
- **`android:apk`**：构建调试 APK。

```json
  "dependencies": {
    "@capacitor/android": "^7.6.11",
    "@capacitor/core": "^7.6.11",
    "@capacitor/filesystem": "^7.1.9",
    "@capacitor/share": "^7.0.4",
    "@material/web": "^2.5.0",
    "idb": "^8.0.4",
    "material-symbols": "^0.49.0",
    "pdfjs-dist": "^4.10.38",
    "react": "^19.1.1",
    "react-dom": "^19.1.1"
  },
```

- **`dependencies`**：生产运行依赖：
  - `@capacitor/*`：Capacitor Android 原生封装（核心、文件系统、分享）。
  - `@material/web`：Google Material Design Web 组件库（按钮、输入框、开关等 Web Component）。
  - `idb`：IndexedDB 的 Promise 包装器，用于本地数据库。
  - `material-symbols`：Material 图标字体 CSS。
  - `pdfjs-dist`：PDF.js，用于前端解析 PDF 文件并提取文本。
  - `react` / `react-dom`：React 19 框架。

```json
  "devDependencies": {
    "@capacitor/assets": "^4.0.0",
    "@capacitor/cli": "^7.6.11",
    "@types/react": "^19.1.10",
    "@types/react-dom": "^19.1.7",
    "@vitejs/plugin-react": "^5.0.4",
    "typescript": "^5.9.3",
    "vite": "^7.1.7"
  }
}
```

- **`devDependencies`**：开发依赖（不打包到生产）：
  - `@capacitor/cli`：Capacitor 命令行工具。
  - `@types/react` / `@types/react-dom`：React TypeScript 类型定义。
  - `@vitejs/plugin-react`：Vite React 插件（JSX 转换）。
  - `typescript`：TypeScript 编译器。
  - `vite`：构建工具和开发服务器。

---

## 3. 版本号前缀 `^` 的含义

`^7.6.11` 表示兼容语义化版本，允许升级到不改变主版本号的版本（如 `7.7.0`），但不升到 `8.0.0`。若想锁定精确版本，应使用 `package-lock.json`（本项目已提交，`npm ci` 会严格按锁文件安装）。

---

## 4. 动手练习

> [!example] 练习 1：查看已安装依赖版本
> ```bash
> npm list --depth=0
> ```
>
> [!success]- 预期结果
> 列出顶层依赖及其实际安装版本，应与 `package.json` 和 `package-lock.json` 一致。

> [!question]- 为什么 `package-lock.json` 很重要？
> 它锁定了所有依赖的精确版本和依赖树，确保不同机器、不同时间 `npm ci` 安装出完全一致的 `node_modules`，避免"在我机器上能跑"的问题。本项目已提交 `package-lock.json`，应始终随代码一起提交。

---

## 5. 相关笔记

- [[开发环境与运行]]：如何安装依赖、构建、启动。
- [[构建部署与Android]]：Android APK 构建流程。
- [[项目架构总览]]：整体技术栈说明。

返回 [[总览与文件清单]]。

#MiLearn #前端 #工程配置 #package.json #依赖