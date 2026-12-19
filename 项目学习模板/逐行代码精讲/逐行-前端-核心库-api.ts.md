---
title: 逐行代码精讲 - src/lib/api.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - api.ts 逐行
---

# 逐行代码精讲 - src/lib/api.ts

> [!abstract] 本篇目标
> 把 `src/lib/api.ts` 的每一行都讲清楚：这是 MiLearn 前端的**API 客户端层**，负责与后端 `/api/*` 接口通信，包括认证（登录/注册/找回密码）、云端数据读写、资料文件上传下载、精选知识库查询。所有请求都携带 `credentials: 'include'`，以便发送 HttpOnly Session Cookie。

## 1. 文件定位

路径：`src/lib/api.ts`

共 277 行。主要包含：
- 接口类型定义（AuthUser、CloudDataResponse、LibraryKnowledgeItem 等）
- `ApiError` 自定义错误类
- `apiUrl()` 路径解析函数
- `parseResponse()` / `request()` 底层请求封装
- `authApi` 对象（认证接口）
- `cloudApi` 对象（云端数据和文件接口）
- `libraryApi` 对象（精选知识库接口）

## 2. 完整源码与逐行讲解

### 第 1～48 行：接口类型与 ApiError

```ts
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}
```

- 认证用户对象：ID、邮箱、昵称、创建时间。来自后端 `/api/auth/me`、`/api/auth/login` 等响应。

```ts
export type EmailCodePurpose = 'register' | 'reset';
```

- 验证码用途类型：注册或重置密码。

```ts
export interface EmailCodeResponse {
  expiresIn: number;
  cooldown: number;
}
```

- 获取验证码的响应：有效期秒数、冷却秒数。

```ts
export interface CloudDataResponse {
  snapshot: unknown | null;
  revision: number;
  updatedAt: string | null;
}
```

- 云端数据读取响应：快照内容、修订版本号、更新时间。

```ts
export interface CloudFileInfo {
  id: string;
  size: number;
  updatedAt: string;
}
```

- 云端文件信息：文件 ID、大小、更新时间。

```ts
export interface CloudWriteResponse {
  revision: number;
  updatedAt: string;
}
```

- 云端写入响应：返回新的 revision 和 updatedAt。

```ts
export interface LibraryKnowledgeItem {
  id: string;
  subjectId: string;
  title: string;
  content: string;
  source: string;
  qualityScore: number;
  authors: string[];
  createdAt: string;
  updatedAt: string;
}
```

- 精选知识库单项：ID、学科、标题、内容、来源、质量分、作者列表、时间。

```ts
export interface LibraryListResponse {
  items: LibraryKnowledgeItem[];
  total: number;
}
```

- 精选知识库列表响应：项列表、总数。

```ts
export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'request_error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}
```

- 自定义 API 错误类，继承 `Error`，增加 `status`（HTTP 状态码）和 `code`（业务错误码）。前端根据 `status` 和 `code` 做不同处理（如 401 自动退出登录，429 提示频繁）。

---

### 第 61～69 行：API 基础路径与路径解析

```ts
const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE ? `${API_BASE}${normalized}` : normalized;
}
```

**逐行解释**：
- **第 61 行**：`import.meta.env.VITE_API_BASE_URL` 读取 Vite 环境变量（只有以 `VITE_` 开头的才会暴露到前端）。如果未设置，则为空字符串，表示同源请求（当前域名下的 `/api/*`）。
- `.trim()` 去除首尾空格，`.replace(/\/+$/, '')` 去除末尾斜杠，避免 `https://example.com//api` 这种重复斜杠。
- **第 66～69 行**：`apiUrl(path)` 把相对路径（如 `/api/auth/login`）解析为完整 URL。如果配置了 `API_BASE`（跨部署），则拼接前缀；否则直接返回原始路径（同源）。

> [!tip] 跨部署场景：如果前端部署在 GitHub Pages，后端在独立域名，构建时设置 `VITE_API_BASE_URL=https://api.example.com`，所有 `/api/*` 请求会自动走跨域。

---

### 第 71～99 行：响应解析 `parseResponse`

```ts
async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    const message =
      (payload as { error?: { message?: string } } | null)?.error?.message ||
      text.slice(0, 240).trim() ||
      (response.status === 404 ? '后端接口未启用或地址不正确' : `请求失败（${response.status}）`);
    const code =
      (payload as { error?: { code?: string } } | null)?.error?.code || 'request_error';
    throw new ApiError(response.status, message, code);
  }
  const contentType = String(response.headers.get('content-type') || '');
  if (contentType.includes('text/html') || (text.trim() && payload === null)) {
    throw new ApiError(
      502,
      '后端接口返回了网页而不是 JSON；当前部署可能没有连接 MiLearn 后端',
      'invalid_backend_response',
    );
  }
  return payload;
}
```

**逐行解释**：
- **第 71 行**：`async function parseResponse(response: Response)` 异步解析 fetch 响应。
- **第 72～76 行**：先读取响应文本，尝试 JSON.parse，失败则设为 null。
- **第 78～88 行**：如果 HTTP 不成功（`!response.ok`）：
  - 优先从 JSON 的 `error.message` 读取错误信息；
  - 否则截取前 240 个字符作为消息；
  - 404 时给特定提示“后端接口未启用或地址不正确”；
  - 错误码优先从 `error.code` 读取，默认 `'request_error'`。
  - 抛出 `ApiError`，由调用方捕获。
- **第 90～97 行**：如果内容类型是 HTML（后端返回了错误页面而不是 JSON），或者文本非空但 JSON 解析为 null，抛出 502 错误 `invalid_backend_response`。这能帮助用户快速定位“前端没有连到正确的 PHP 后端”。

---

### 第 101～123 行：底层请求函数 `request`

```ts
async function request(path: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...(init.body && !(init.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      0,
      API_BASE
        ? '无法连接后端，请检查 VITE_API_BASE_URL 和服务器状态'
        : '无法连接后端，请确认服务已启动',
      'network_error',
    );
  }
  return parseResponse(response);
}
```

**逐行解释**：
- **第 101 行**：`async function request(path, init = {})` 所有 API 请求的统一入口。
- **第 104～112 行**：`fetch(apiUrl(path), { … })`：
  - `...init`：展开调用方传入的 method、body 等。
  - `credentials: 'include'`：**关键**，表示发送 Cookie（包括 HttpOnly Session Cookie），跨域请求时后端需配置 `Access-Control-Allow-Credentials: true`。
  - `cache: 'no-store'`：不使用缓存，每次请求都到后端获取最新数据。
  - Headers：如果 body 存在且不是 Blob（即 JSON 请求），设置 `Content-Type: application/json`；Blob 上传（如文件）由浏览器自动设置 multipart，不强制 JSON。
- **第 113～121 行**：如果 `fetch` 本身抛出异常（网络断开、DNS 失败、CORS 拦截），捕获并抛出 `ApiError(0, …, 'network_error')`，区分“后端返回了错误响应”和“根本连不上后端”。
- **第 123 行**：最后调用 `parseResponse(response)` 解析成功或失败的响应。

---

### 第 125～183 行：authApi 对象（认证接口）

```ts
export const authApi = {
  async me(): Promise<AuthUser | null> {
    try {
      const payload = (await request('/api/auth/me')) as { user?: AuthUser } | null;
      return payload?.user ?? null;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  // ... sendEmailCode, register, login, resetPassword, logout
};
```

**逐行解释**：
- **`me()`**：`GET /api/auth/me`，检查当前登录状态。如果 401（未登录/会话过期），返回 `null` 而不是抛错，方便 AppStore 区分“未登录”和“后端不可用”。
- **`sendEmailCode(email, purpose)`**：`POST /api/auth/email-code`，发送 6 位邮箱验证码，返回 `expiresIn` 和 `cooldown`。
- **`register(email, password, displayName, code)`**：`POST /api/auth/register`，注册账号，返回 `AuthUser`。
- **`login(email, password)`**：`POST /api/auth/login`，登录，后端设置 HttpOnly Session Cookie，返回 `AuthUser`。
- **`resetPassword(email, code, password)`**：`POST /api/auth/password-reset`，找回密码，重置后使其他旧会话失效。
- **`logout()`**：`POST /api/auth/logout`，退出登录，清除会话。401 错误被静默忽略（可能已经是未登录状态）。

每个函数都用 `request()` 发送，并将响应类型断言为对应的接口类型。

---

### 第 185～245 行：cloudApi 对象（云端数据和文件接口）

```ts
export const cloudApi = {
  async read(): Promise<CloudDataResponse> {
    const payload = (await request('/api/data')) as Partial<CloudDataResponse> | null;
    return {
      snapshot: payload?.snapshot ?? null,
      revision: Number(payload?.revision || 0),
      updatedAt: typeof payload?.updatedAt === 'string' ? payload.updatedAt : null,
    };
  },
  // ... write, listFiles, uploadFile, downloadFile, deleteFile
};
```

**逐行解释**：
- **`read()`**：`GET /api/data`，读取当前用户的云端快照。返回 `snapshot`、`revision`、`updatedAt`。类型做了防御性转换（`Number()`、`typeof` 检查），防止后端返回格式异常导致前端崩溃。
- **`write(snapshot)`**：`PUT /api/data`，上传完整快照 JSON，返回新的 `revision` 和 `updatedAt`。
- **`listFiles()`**：`GET /api/files`，列出当前用户云端资料文件列表（ID、大小、更新时间）。
- **`uploadFile(id, blob)`**：`PUT /api/files/:id`，上传单个资料文件 Blob，`Content-Type: application/octet-stream`。
- **`downloadFile(id, mimeType)`**：`GET /api/files/:id`，下载单个资料文件 Blob。注意这里直接用 `fetch` 而不是 `request()`，因为返回的是二进制流而不是 JSON。如果响应不 OK，先尝试 `parseResponse` 读取错误信息，再抛出 `ApiError`。
- **`deleteFile(id)`**：`DELETE /api/files/:id`，删除云端资料文件。

---

### 第 247～277 行：libraryApi 对象（精选知识库接口）

```ts
export const libraryApi = {
  async list(): Promise<LibraryListResponse> {
    const payload = (await request('/api/library?limit=500')) as
      | { items?: Partial<LibraryKnowledgeItem>[]; total?: number }
      | null;
    const items = Array.isArray(payload?.items)
      ? payload.items
          .filter(
            (item): item is Partial<LibraryKnowledgeItem> & { id: string; title: string } =>
              Boolean(item && typeof item.id === 'string' && typeof item.title === 'string'),
          )
          .map((item) => ({
            id: item.id,
            subjectId: typeof item.subjectId === 'string' ? item.subjectId : '',
            title: item.title,
            content: typeof item.content === 'string' ? item.content : '',
            source: typeof item.source === 'string' ? item.source : 'manual',
            qualityScore: Number(item.qualityScore || 0),
            authors: Array.isArray(item.authors)
              ? item.authors.filter((name): name is string => typeof name === 'string' && Boolean(name.trim()))
              : [],
            createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
          }))
      : [];
    return {
      items,
      total: Number.isFinite(Number(payload?.total)) ? Number(payload?.total) : items.length,
    };
  },
};
```

**逐行解释**：
- **`list()`**：`GET /api/library?limit=500`，获取精选知识库列表（最多 500 条）。
- 对返回的 `items` 做严格校验：
  - 必须是数组；
  - 每一项必须有 `id`（字符串）和 `title`（字符串），否则过滤掉；
  - 其他字段缺失或类型不对时使用默认值（如 `subjectId` 默认空字符串、`qualityScore` 默认 0、`authors` 默认空数组）。
- `total` 如果不是有限数字，则用 `items.length` 兜底。

**防御性解析说明**：后端返回的 JSON 可能因版本不一致而字段缺失，前端这层 `filter` + `map` + 默认值确保不会因 `undefined` 属性访问而崩溃。

---

## 3. 请求流程图

```mermaid
sequenceDiagram
    participant UI as 页面组件
    participant Store as AppStore
    participant API as api.ts
    participant Browser as 浏览器 (fetch)
    participant Backend as PHP /api/*

    UI->>Store: app.account.login(email, pwd)
    Store->>API: authApi.login(...)
    API->>Browser: fetch('/api/auth/login', { credentials: 'include' })
    Browser->>Backend: POST /api/auth/login + Cookie
    Backend-->>Browser: Set-Cookie + JSON { user }
    Browser-->>API: Response
    API-->>Store: AuthUser
    Store-->>UI: 登录成功，跳转首页
```

---

## 4. 动手练习

> [!example] 练习 1：模拟后端不可用
> 在开发模式下不启动 `npm run dev:server`，只运行 `npm run dev`，打开页面，观察控制台和页面提示。
>
> [!success]- 预期结果
> `bootstrapAccount` 中 `authApi.me()` 抛出 `network_error`，`AppStore` 捕获后设置 `backendAvailable = false`、`cloudState = 'unavailable'`，页面显示“当前页面没有连接 MiLearn 后端”，渲染 `AccountGate` 连接提示。

> [!question]- 为什么 `downloadFile` 不使用 `request()` 函数，而是直接用 `fetch()`？
> 因为 `downloadFile` 返回的是 `Blob`（二进制文件流），而 `request()` 内部调用 `parseResponse` 会尝试 `JSON.parse` 响应文本，二进制文件不是合法 JSON，会解析失败。文件下载需要直接处理 `Response` 的 `arrayBuffer()`。

> [!question]- 所有请求为什么都要 `credentials: 'include'`？
> 后端用 HttpOnly Cookie 存储 Session Token，前端必须发送 Cookie 后端才能识别当前用户。`credentials: 'include'` 是 fetch 发送 Cookie 的必要选项；跨域时还需要后端返回 `Access-Control-Allow-Credentials: true` 且 `Access-Control-Allow-Origin` 不能是 `*`。

---

## 5. 相关笔记

- [[逐行-后端-router.php]]：后端对应的 `/api/*` 路由实现。
- [[逐行-前端-状态管理-AppStore.tsx]]：AppStore 如何调用 authApi/cloudApi/libraryApi。
- [[核心-账户与登录流程]]：登录注册的完整业务流程。
- [[核心-云同步与冲突处理]]：云端快照读写的业务流程。
- [[后端-安全与配置]]：CORS、Cookie 跨域配置。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #api.ts #API客户端