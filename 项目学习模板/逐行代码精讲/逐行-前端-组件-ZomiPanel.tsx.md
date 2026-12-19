---
title: 逐行代码精讲 - src/components/ZomiPanel.tsx
tags:
  - MiLearn
  - 前端
  - 组件
  - 逐行代码精讲
aliases:
  - ZomiPanel.tsx 逐行
---

# 逐行代码精讲 - src/components/ZomiPanel.tsx

> [!abstract] 本篇目标
> 把 `src/components/ZomiPanel.tsx` 的每一行都讲清楚：这是 MiLearn 的 **Zomi 助手对话面板**，负责与 Zomi 对话、支持在线/本地 AI 切换、附件选择、消息历史按学习模式隔离。它是"辅助学习"和"考试分析"两种模式下 Zomi 交互的核心 UI。

## 1. 文件定位

路径：`src/components/ZomiPanel.tsx`

在 `App.tsx` 中始终渲染（`<ZomiPanel />`），由 `app.zomiOpen` 控制显示/隐藏。

---

## 2. 完整源码结构导览

| 行号范围 | 内容 | 作用 |
|---|---|---|
| 1～11 | 导入 | React Hook、AppStore、Zomi 逻辑、AI 客户端、UI 组件 |
| 13～37 | 状态与计算属性 | draft/sending/picker/attach 等 UI 状态；attachments/scopedMessages/online 等计算属性 |
| 39～100+ | sendMessage 发送逻辑 | 构造用户消息、调用在线 AI 或本地回复、处理错误、滚动到底部 |
| 后续 | 渲染 UI | 面板标题、消息列表、输入框、附件选择器、建议提示词 |

> [!note] 由于文件较长，本笔记重点讲解前 100 行的核心逻辑，其余 UI 渲染部分遵循相同的 React 模式，可参照 [[逐行-前端-组件-ExamFormSheet.tsx]]。

---

## 3. 逐行代码讲解

### 第 1～11 行：导入

```ts
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../store/AppStore';
import { localZomiReply, buildWelcomePromptSuggestions } from '../lib/zomi';
import { isOnlineAiReady, requestOnlineZomi } from '../lib/ai';
import { uid } from '../lib/format';
import { Icon, IconButton, PrimaryButton, SecondaryButton } from './Icon';
import { Field } from './Field';
import { Modal, SheetHeader } from './Menu';
import { MenuAnchor } from './Menu';
import { RichText } from './RichText';
import { isBackendAiEndpoint, materialCategoryMeta } from '../constants';
```

- **React Hooks**：`useState`（UI 状态）、`useRef`（DOM 引用、防重复发送）、`useMemo`（计算属性）、`useEffect`（副作用，如滚动到底部）。
- **`useApp`**：从全局状态仓库获取 `app` 对象（包含 messages、settings、materials、account 等）。
- **`localZomiReply`**：本地离线回复逻辑（在线 AI 不可用时的 fallback）。
- **`buildWelcomePromptSuggestions`**：根据当前模式和数据状态，生成欢迎提示词建议。
- **`isOnlineAiReady` / `requestOnlineZomi`**：判断在线 AI 是否可用，以及调用在线 AI。
- **`uid`**：生成消息唯一 ID。
- **UI 组件**：`Icon`、`Field`（表单字段）、`Modal`/`SheetHeader`（面板弹层）、`RichText`（Markdown 渲染）。
- **常量**：`isBackendAiEndpoint`（判断是否走后端代理）、`materialCategoryMeta`（资料分类元数据）。

---

### 第 13～22 行：组件声明与 UI 状态

```tsx
export function ZomiPanel() {
  const app = useApp();
  const open = app.zomiOpen;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoSentRef = useRef<string | null>(null);
```

- **`app`**：全局状态对象。
- **`open`**：面板是否打开（来自 `app.zomiOpen`，由 AppStore 控制）。
- **`draft`**：用户输入框的草稿文本。
- **`sending`**：是否正在发送/等待 AI 回复，用于禁用重复发送。
- **`pickerOpen`**：附件选择器是否打开。
- **`attachMenuOpen`**：附件菜单是否打开。
- **`scrollRef`**：消息列表容器的 DOM 引用，用于发送后自动滚动到底部。
- **`autoSentRef`**：防止重复自动发送的标记（如从外部预填消息时）。

---

### 第 23～32 行：计算属性（attachments / scopedMessages）

```tsx
  const attachments = useMemo(
    () => app.materials.filter((m) => app.zomiAttachmentIds.includes(m.id)),
    [app.materials, app.zomiAttachmentIds],
  );
  const scopedMessages = useMemo(
    () =>
      app.messages.filter(
        (message) => (message.mode ?? 'exam') === app.settings.learningMode,
      ),
    [app.messages, app.settings.learningMode],
  );
```

- **`attachments`**：从全部资料中筛选出当前选中附加到 Zomi 对话的材料（按 `zomiAttachmentIds` 匹配）。
- **`scopedMessages`**：按**学习模式隔离**的消息历史。`message.mode ?? 'exam'`：旧消息没有 `mode` 字段时默认视为考试分析模式。只有与当前 `learningMode` 匹配的消息才会显示，确保辅助学习模式不会看到考试模式的对话，反之亦然。

---

### 第 33～37 行：AI 可用性判断

```tsx
  const online = isOnlineAiReady(app.settings, Boolean(app.account.user));
  const usingBackend = app.settings.aiEnabled && isBackendAiEndpoint(app.settings.aiEndpoint);
  const backendUnavailable = usingBackend && app.account.backendAvailable === false;
  const backendNeedsLogin = usingBackend && !app.account.user && !backendUnavailable;
  const studyMode = app.settings.learningMode === 'study';
```

- **`online`**：在线 AI 是否就绪（`aiEnabled` 且端点和模型已填；如果是后端代理，还需要已登录）。
- **`usingBackend`**：是否使用 MiLearn 自身后端代理 `/api/ai/chat`。
- **`backendUnavailable`**：使用后端代理但后端不可用。
- **`backendNeedsLogin`**：使用后端代理但尚未登录（需先登录才能用默认 AI）。
- **`studyMode`**：是否为辅助学习模式。

---

### 第 39～61 行：sendMessage（构造用户消息）

```tsx
  const sendMessage = async (raw?: string) => {
    const text = (raw ?? draft).trim();
    if (!text || sending) return;
    const activeMode = app.settings.learningMode;
    const attachmentSnapshot = [...attachments];
    const userMessage = {
      id: uid('msg'),
      role: 'user' as const,
      content: text,
      createdAt: new Date().toISOString(),
      mode: activeMode,
      attachments: attachmentSnapshot.map((m) => ({
        materialId: m.id,
        name: m.name,
        mimeType: m.mimeType,
      })),
    };
    setDraft('');
    setSending(true);
    setAttachMenuOpen(false);
    await app.appendMessage(userMessage);
    app.setZomiAttachmentIds([]);
    const history = app.messages.filter(
      (message) => (message.mode ?? 'exam') === activeMode,
    );
```

- **`raw ?? draft`**：支持外部预填内容（如从首页 FAB 点击"问 Zomi"时带入文本），否则用当前草稿。
- **`trim()` 并判空**：空消息或正在发送时直接返回，不做任何操作。
- **`attachmentSnapshot`**：快照当前附件，避免后续异步操作中附件列表变化。
- **`userMessage`**：构造用户消息对象，包含 `id`（`uid('msg')`）、`role: 'user'`、`content`、`createdAt`（当前时间 ISO 字符串）、`mode`（当前学习模式，实现模式隔离）、`attachments`（附加的资料元数据列表）。
- **`setDraft('')`**：清空输入框。
- **`setSending(true)`**：设置发送中，禁用重复点击。
- **`await app.appendMessage(userMessage)`**：把用户消息追加到 UI 列表，并写入 IndexedDB。
- **`app.setZomiAttachmentIds([])`**：发送后清空附件选择。
- **`history`**：重新获取当前模式下的消息历史，作为发送给 AI 的上下文。

---

### 第 64～80 行：调用 AI（在线或本地）

```tsx
    try {
      let content = '';
      let engine: 'local' | 'online' = 'local';
      let isError = false;
      if (online) {
        try {
          content = await requestOnlineZomi({
            settings: app.settings,
            exams: app.exams,
            materials: app.materials,
            knowledge: app.knowledge,
            mistakes: app.mistakes,
            attachments: attachmentSnapshot,
            question: text,
            history,
          });
          engine = 'online';
        } catch (error) {
          // 在线 AI 失败时回退到本地
          isError = true;
          content = localZomiReply(text, { ... });
        }
      } else {
        content = localZomiReply(text, { ... });
      }
      // ... 构造 assistant 消息并 appendMessage
    } catch (error) {
      // ... 错误处理
    } finally {
      setSending(false);
    }
  };
```

- **`engine`**：记录本次回复是 `local`（本地）还是 `online`（在线），消息中会保存此字段。
- **`if (online)`**：如果在线 AI 就绪，调用 `requestOnlineZomi`，传入完整上下文（设置、考试、资料、知识点、错题、附件、问题、历史）。
- **在线 AI 失败时**：捕获异常，回退到 `localZomiReply`（本地规则引擎回复），并标记 `isError = true`，前端会显示"在线 AI 不可用，已使用本地分析"的提示。
- **`else`**：在线 AI 未就绪时，直接使用本地回复。
- **`finally`**：无论成功失败，都把 `sending` 设为 false，恢复输入框可用。

> [!tip] 优雅降级：MiLearn 的核心设计之一是"在线 AI 不可用时不阻塞核心功能"。本地回复虽然不如 AI 智能，但可以处理成绩分析、知识点查询、错题复习等常见问题。

---

### 3.2 UI 渲染部分（概述）

文件剩余部分主要是 JSX 渲染：

- 面板标题（"Zomi 助手"）、关闭按钮、模式标识（辅助学习/考试分析）
- 消息列表容器（`scrollRef`），渲染 `scopedMessages`，用户消息右对齐、助手消息左对齐
- `RichText` 渲染助手消息的 Markdown 内容
- 错误提示（在线 AI 失败时显示）
- 输入区域：`Field` 文本输入框、发送按钮（`PrimaryButton`，`sending` 时禁用）、附件按钮（打开 `pickerOpen`）、建议提示词列表（`buildWelcomePromptSuggestions`）

---

## 4. 动手练习

> [!example] 练习 1：验证模式隔离
> 1. 在考试分析模式下，和 Zomi 说"我的数学怎么样"；
> 2. 切换到辅助学习模式，打开 Zomi，说"我的数学怎么样"；
> 3. 观察 Zomi 的回答是否不同（考试模式会分析成绩，辅助模式会提示切换回考试分析模式）。
>
> [!success]- 预期结果
> 两个模式下的消息历史完全隔离，Zomi 的回答侧重点不同，验证了 `scopedMessages` 按 `learningMode` 过滤的正确性。

> [!question]- 为什么 `sendMessage` 里要先 `setSending(true)`，再 `await appendMessage`？
> 先设置 `sending=true` 可以立即禁用发送按钮，防止用户在 AI 回复前快速多次点击发送同一条消息，避免产生重复消息和多次 AI 调用。

---

## 5. 相关笔记

- [[逐行-前端-核心库-zomi.ts]]：Zomi 的本地回复逻辑和系统 Prompt 构建。
- [[逐行-前端-核心库-ai.ts]]：`requestOnlineZomi` 在线 AI 调用实现。
- [[核心-Zomi助手与AI调用]]：Zomi 助手的业务逻辑说明。
- [[核心-辅助学习与知识库]]：辅助学习模式与考试分析模式的隔离说明。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #ZomiPanel #组件