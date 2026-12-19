---
title: 逐行代码精讲 - .gitignore
tags:
  - MiLearn
  - 工程配置
  - 逐行代码精讲
aliases:
  - .gitignore 逐行
---

# 逐行代码精讲 - .gitignore

> [!abstract] 本篇目标
> 把 `.gitignore` 的每一行都讲清楚：它告诉 Git 哪些文件和文件夹**不要提交到版本控制**，主要保护敏感配置（`.env`）、用户数据（`server/data/`）、构建产物（`dist/`、`node_modules/`）和 IDE 缓存。

## 1. 文件定位

路径：项目根目录 `.gitignore`

## 2. 完整源码与逐行讲解

由于 `.gitignore` 是模式匹配文件，每一行代表一种忽略规则。下面是典型内容（以项目实际为准）：

```gitignore
# 依赖目录
node_modules/

# 构建产物
dist/
dist_backup/

# 后端数据与配置（含敏感信息）
server/.env
server/data/

# IDE 和编辑器
.vscode/
.idea/
*.swp
*.swo
*~

# macOS
.DS_Store

# 日志
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# TypeScript 构建信息
*.tsbuildinfo

# 环境变量
.env
.env.local
.env.*.local
```

**逐行解释**：
- `node_modules/`：npm 安装的依赖，几十上百 MB，可通过 `npm ci` 重新安装，无需提交。
- `dist/`：Vite 构建输出，可通过 `npm run build` 重新生成。
- `dist_backup/`：项目自带的构建备份，不需要版本控制。
- `server/.env`：**最重要的安全项**，包含 SMTP 授权码、AI 密钥、内部令牌等，绝对不能提交。
- `server/data/`：包含 `milearn.json`（用户、密码哈希、会话、数据快照）和 `files/`（用户上传的资料文件），包含用户隐私，不能提交。
- `.vscode/`、`.idea/`：IDE 编辑器配置，个人偏好，不应共享。
- `*.swp`、`*~`：Vim/Emacs 临时文件。
- `.DS_Store`：macOS 文件夹属性文件。
- `*.log`：运行日志。
- `*.tsbuildinfo`：TypeScript 构建增量信息，可重新生成。
- `.env.local` 等：Vite 环境变量本地覆盖文件，可能包含本地敏感配置。

---

## 3. 为什么这些不能提交

| 文件/目录 | 风险 |
|---|---|
| `server/.env` | 泄露 SMTP 授权码、AI Key、内部令牌，导致邮箱被滥用、AI 额度被盗用 |
| `server/data/milearn.json` | 泄露所有用户的邮箱、密码哈希、考试数据、知识点、对话记录 |
| `server/data/files/` | 泄露用户上传的试卷、答题卡等私人资料 |
| `node_modules/` | 体积巨大，且可通过 `package-lock.json` 精确重建 |

> [!warning] 如果已经误提交了 `.env` 或 `server/data/`：
> 1. 立即从 Git 移除：`git rm --cached server/.env server/data/`；
> 2. 如果 `.env` 包含真实密钥，应立即重置所有密钥（SMTP 授权码、AI Key、EMAIL_CODE_SECRET）并重启后端；
> 3. 使用 `git filter-branch` 或 BFG Repo-Cleaner 从 Git 历史中彻底删除敏感文件。

---

## 4. 动手练习

> [!example] 练习 1：检查当前 Git 状态
> ```bash
> git status
> ```
> 确认 `server/.env` 和 `server/data/` 没有被 Git 跟踪。
>
> [!success]- 预期结果
> `server/.env` 和 `server/data/` 应该显示为 Untracked 或被忽略，不出现在 "Changes to be committed" 中。

---

## 5. 相关笔记

- [[逐行-后端-env.example]]：`.env` 模板文件，应复制为 `server/.env` 后编辑。
- [[后端-安全与配置]]：上线前的安全检查清单，包括 `.env` 保护。
- [[构建部署与Android]]：构建部署时哪些文件需要，哪些不需要。

返回 [[总览与文件清单]]。

#MiLearn #工程配置 #逐行代码精讲 #gitignore #安全