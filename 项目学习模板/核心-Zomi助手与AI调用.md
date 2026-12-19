---
title: 核心-Zomi助手与AI调用
tags:
  - MiLearn
  - 核心功能
  - AI
aliases:
  - Zomi
  - AI 调用
---

# 核心：Zomi 助手与 AI 调用

> [!abstract] 本篇目标
> 理解 Zomi 在“本地规则回复”和“在线 AI”之间如何选择、两种学习模式的提示词如何隔离、一次 AI 请求如何从浏览器经过 PHP 和 Python 到上游，以及为什么密钥永远不进前端。

## 1. Zomi 的两层能力

### 1.1 本地回复 `localZomiReply`

文件 `src/lib/zomi.ts`。它不依赖网络，用规则 + 本地数据生成回答：

- 能回答学习/成绩概览、某科情况、优势薄弱、排名、趋势、学习计划。
- 能根据知识点内容解释、统计错题、给出复习建议、引导抽问。
- 能读取资料文本的相关片段（按关键词匹配）并引用。
- 默认欢迎语和快捷问题建议也由本地函数提供。

在以下情况会使用或回退到本地回复：

- 用户在设置里关闭了在线 AI；
- 网络请求失败/超时；
- 自定义接口配置不完整；
- 后端不可用或未配置 AI 上游；
- 普通文本问答中在线请求失败时自动回退，并提示原因。

### 1.2 在线 AI

`src/lib/ai.ts` 提供：

- `requestOnlineZomi`：Zomi 对话
- `testAiConnection`：测试接口连通性
- `requestKnowledgeFromImage`：图片 → Markdown 知识点
- `requestQuestionFromImage`：题目图片 → 题目/答案/解析
- `requestQuizQuestions`：根据知识点生成问答题
- `isOnlineAiReady(settings, hasAccount)`：判断当前配置是否满足在线请求条件

图片整理和拍照解题**必须**启用在线 AI；普通 Zomi 文本对话和本地抽问出题有本地回退。

## 2. 两种模式的提示词隔离

`buildAiSystemPrompt(ctx)` 根据 `ctx.settings.learningMode` 分支：

### 2.1 考试分析模式

- 注入全部考试记录（按日期排序，每科分数/满分、总排名）。
- 注入当前焦点考试的分析：总分/满分/得分率、本地洞察、各科数据。
- 注入资料库索引（最多 30 条）。
- 要求 Zomi 基于真实数据、先结论后依据再行动建议、不编造、控制在约 450 字内。

### 2.2 辅助学习模式 `buildStudyAiSystemPrompt`

- 只注入：知识点库（最多 12 条摘要，每条正文截断 900 字符）、待复习错题（最多 8 条）、资料库索引（最多 20 条）、学生称呼/班级信息。
- 明确写：

```text
当前是「辅助学习」模式。这个模式只帮助理解、整理、背诵和抽问知识点，
不要分析考试成绩、排名或试卷分数。如果学生问成绩分析，提醒他切换到「考试分析」模式。
```

- 要求用“一句话结论 + 关键词 + 易错点 + 一个自测问题”的结构，回答控制在 500 字内。

> [!important] 模式隔离不只是在界面上藏菜单
> 数据上下文、系统提示词、路由守卫和保存的消息 `mode` 一起保证辅助学习模式不会携带考试分数/排名给 AI。

## 3. 一次在线对话的完整链路

```mermaid
sequenceDiagram
    participant U as 用户
    participant Z as ZomiPanel / ai.ts
    participant P as PHP router.php
    participant Y as Python service.py
    participant A as AI 上游

    U->>Z: 发送问题（可带资料附件）
    Z->>Z: buildAiSystemPrompt(ctx)
    Z->>Z: 拼接最近 10 条历史 + 当前问题 + 附件文本/图片
    Z->>P: POST /api/ai/chat（Cookie）
    P->>P: 校验登录，读取原始 JSON
    P->>Y: POST /internal/ai/chat（X-MiLearn-Internal + X-MiLearn-User）
    Y->>Y: 校验内部令牌、user_id、限流 40 次/分钟、消息格式
    Y->>A: POST AI_UPSTREAM_URL（带服务端密钥/鉴权头）
    A-->>Y: Chat Completions 响应
    Y-->>P: 透传状态码/响应体
    P-->>Z: 透传响应
    Z->>Z: 提取 choices[0].message.content
    Z-->>U: 显示回复并保存到 IndexedDB/对话列表
```

### 3.1 消息如何组装

`requestOnlineZomi`：

- 取 `history` 中非错误、非空的消息，最近 10 条，每条内容截断到 6000 字符。
- 当前问题加上附带资料名和可读取的文字内容（最多 18,000 字符）。
- 如果附件里有图片（最多 3 张），使用 `imageToDataUrl` 缩放转换成 JPEG data URL，作为多模态消息的 `image_url` 内容发送。
- 调用 `callChat(settings, messages)`。

### 3.2 `callChat` 如何区分默认与自定义 AI

```ts
const backend = isBackendAiEndpoint(settings.aiEndpoint);
const normalized = normalizeEndpoint(settings.aiEndpoint);
const endpoint = backend ? apiUrl(normalized) : normalized;
```

- **默认 AI**：`aiEndpoint` 是 `/api/ai/chat` 或 `/api/ai/chat/completions`。
  - 请求同源 `apiUrl(...)`，`credentials: 'include'` 自动带登录 Cookie。
  - **不发送 Authorization 或伪造 Key**；注释明确说明后端负责添加供应商凭据。
- **自定义 OpenAI 兼容接口**：
  - 需要非空 API Key，发送 `Authorization: Bearer <用户填写 Key>`。
  - 请求直接由浏览器发往第三方地址，要求第三方允许 CORS。
  - API Key 只存在本机 IndexedDB，快照/JSON 备份均清空。
- 请求体包含 `model`、`messages`、`temperature: 0.6`、`max_tokens`（默认 1400）、`stream: false`。
- 用 `AbortController` 设置超时（普通 75 秒，出题 90 秒等），超时显示“请求超时”。

### 3.3 环境变量与真正生效的模型

`server/.env`：

- `AI_UPSTREAM_URL`：上游完整地址。
- `AI_MODEL`：服务端实际使用的模型（Python 会用 `AI_MODEL` 覆盖请求里的 model 字段）。
- `AI_API_KEY`：上游 Bearer Key（可留空）。
- `AI_SECRET_HEADER` / `AI_SECRET_VALUE`：上游额外鉴权头。
- `AI_TIMEOUT_MS`：后端等待上游的超时，默认 120000 毫秒。

前端设置里的 `aiModel` 在默认后端模式下主要作为界面显示；真正决定上游模型的是服务器 `.env`。不要在教程或前端中写真实密钥。

## 4. PHP 与 Python 在 AI 请求中的职责

### 4.1 PHP `handle_ai`

- 要求已登录（路由入口已经统一校验），且请求 `Content-Type` 包含 `application/json`，否则 415。
- 读取原始请求体（上限 24 MB），不做业务解析，直接转给 Python `/internal/ai/chat`。
- 传递 `X-MiLearn-User: <user id>` 给 Python，内部令牌由 `internal_request` 自动加。
- 透传上游状态码、Content-Type 和响应体，`Cache-Control: no-store`。
- 无法连接 Python 返回 502 `ai_network_error`，内部服务异常返回 502 `internal_service_unavailable`。

### 4.2 Python `handle_ai_chat`

检查顺序：

1. `user_id` 必须非空，否则 401（即使有人绕过 PHP 直接访问内部端口，内部令牌验证在更外层）。
2. 限流：每个用户 `ai:<user_id>` 每分钟最多 40 次，超出返回 429 `rate_limited`。
3. `AI_UPSTREAM_URL` 非空，否则 503 `ai_not_configured`。
4. 校验 `messages` 是长度 1~100 的数组，每条有 role（system/user/assistant）和 content（字符串或数组）。
5. 规范化 `temperature`（0~2，默认 0.6）和 `max_tokens`（1~4096，默认 1400）。
6. 构造上游请求头：内容类型、Accept、User-Agent，有配置时才加 `Authorization: Bearer ...` 和自定义 secret header。
7. `urllib.request.urlopen` 带超时调用上游；成功透传响应。
8. 上游 HTTP 错误：提取错误信息，返回状态码和 `ai_upstream_error`；超时返回 504 `ai_timeout`；网络错误返回 502 `ai_network_error`。

> [!warning] 日志中不会记录密钥
> Python 只打印错误类型/上游状态码，不打印请求头、消息体或密钥。前端也不应把真实 Key 写进笔记或控制台。

## 5. 首页 Zomi 与界面

- 首页显示 `ZomiDock` 作为入口；`ZomiPanel` 是对话面板。
- 对话消息显示角色、内容、附件、`engine: 'local' | 'online'` 和错误标记。
- 消息保存到 IndexedDB `messages` 表，并随快照同步（注意：对话内容会进入你的云快照，包含你问过的问题和附件元数据，但不会有自定义 API Key）。
- 清空对话调用 `clearChat`，清空 `messages` 表。
- 设置页有“测试连接”按钮，调用 `testAiConnection` 发送极短测试请求（“请只回复四个字：连接成功。”）。

## 6. 失败与回退行为

| 情况 | 行为 |
| --- | --- |
| 在线 AI 被关闭 | 普通对话用本地回复；图片整理/解题提示必须启用在线 AI |
| 默认后端 AI 未登录 | `isOnlineAiReady` 返回 false；提示登录或无法使用 |
| 后端不可用 | 提示无法连接后端/回退本地 |
| 上游超时/报错 | 显示错误原因；普通对话回退本地并标记提示 |
| AI 返回题目 JSON 解析失败 | 抛出错误，抽问界面回退本地出题 |
| 自定义接口缺少 API Key | 不发送请求，提示尚未填写 API Key |
| AI 返回空内容 | `callChat` 抛出“接口返回了空内容” |

## 7. 隐私提醒

- 使用默认 AI 时，问题、上下文摘要、资料提取文本或图片会经你的后端发送给上游服务。
- 上下文不是完整数据库导出，而是按规则截断的摘要（例如知识点最多 12 条、每条 900 字符；最近对话 10 条；资料附件 18,000 字符）。但附件图片会以压缩后 data URL 完整发送给模型，请勿上传隐私图片。
- 自定义接口的 Key 保存在本机浏览器 IndexedDB，仍要注意设备安全；公共电脑使用后应退出登录并清理浏览器站点数据。

## 8. 动手练习与自测

> [!example] 练习：追踪“默认 AI 为什么不发送 Key”
> 在 `src/lib/ai.ts` 找 `callChat` 里设置 headers 的代码，在 `src/constants.ts` 找 `isBackendAiEndpoint`，说明浏览器在默认模式下发了什么请求头、登录凭据如何传递。

> [!success]- 参考答案
> 默认后端模式下 headers 只有 `Content-Type: application/json`，不设置 `Authorization`；`fetch` 使用 `credentials: 'include'` 同源自动携带 `milearn_session` HttpOnly Cookie，PHP 校验登录后把请求交给 Python，由 Python 添加上游 Key/secret header。

> [!example] 练习：模拟辅助学习提问
> 在辅助学习模式问“帮我分析一下我这次考试排名变化”，根据 `buildStudyAiSystemPrompt` 预测在线 AI 会如何回应。

> [!success]- 参考答案
> 提示词明确说明当前是辅助学习模式、不要分析考试成绩/排名、如果学生问成绩分析就提醒切换到考试分析模式；因此 AI 应礼貌拒绝分析排名并提示切换模式。

> [!question]- 为什么 Python 要校验 `X-MiLearn-User` 非空并再次限流？
> PHP 已经校验登录并传入用户 ID，Python 再检查可以防止内部调用遗漏用户身份或绕过限流；按用户限流可避免单个账号耗尽 AI 配额，同时不影响其他用户。

## 9. 相关笔记

- [[核心-辅助学习与知识库]]
- [[后端-PHP公共接口]]
- [[后端-Python辅助服务]]
- [[后端-安全与配置]]
- [[核心-学习资料与文件处理]]

返回 [[学习地图]]。

#MiLearn #核心功能 #AI
