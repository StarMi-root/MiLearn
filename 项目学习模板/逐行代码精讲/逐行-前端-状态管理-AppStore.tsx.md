---
title: 逐行代码精讲 - src/store/AppStore.tsx
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - AppStore.tsx 逐行
---

# 逐行代码精讲 - src/store/AppStore.tsx

> [!abstract] 本篇目标
> 把 `src/store/AppStore.tsx` 的每一行都讲清楚：这是 MiLearn 的**全局状态仓库核心**（约 1311 行），负责本地 IndexedDB 数据、账号登录、云同步、自动防抖上传、路由守卫、弹层管理、设置与备份导入导出。理解它，就理解了 MiLearn 前端数据如何流转。

## 1. 文件定位

路径：`src/store/AppStore.tsx`

采用 **React Context + useState** 自行实现全局状态，不引入 Redux/Zustand。核心组件 `AppProvider` 包裹整个应用，子组件通过 `useApp()` 消费。

---

## 2. 文件结构导览（按行号分段）

| 行号范围 | 内容 | 作用 |
|---|---|---|
| 1～74 | 导入语句 | 导入 React Hook、常量、类型、库函数、钩子 |
| 76～210 | 接口定义 | `ToastState`、`ConfirmState`、`AccountStore`、`AppStore` |
| 212～276 | 状态声明与 Ref | `useState` 声明 UI/数据状态、`useRef` 声明缓存引用 |
| 278～311 | UI 工具函数 | `notify`、`resetCloudRefs`、`resetTransientUi`、`resetLocalViewData` |
| 313～347 | `prepareLocalDataForUser` | 账号隔离：不同账号登录时清除旧账号本地缓存 |
| 349～368 | `cloudErrorMessage` / `handleCloudFailure` | 云端错误处理，401 自动退出登录 |
| 370～389 | `downloadCloudMaterials` | 下载云端资料文件 Blob |
| 391～399 | `seedCloudFileIndex` | 缓存云端文件 ID→大小映射 |
| 401～414 | `syncCloudFiles` | 同步资料文件到云端（增量上传） |
| 416～469 | `applyCloudSnapshot` | 应用云端快照到本地（恢复数据） |
| 471～500 | `uploadOnce` | 单次上传快照 + 文件，带快照键比对避免重复上传 |
| 502～527 | `syncLatest` | 带并发保护的同步循环（单飞 + 补跑） |
| 529～573 | `connectCloud` | 初始化云端连接，读取云端数据，判断本地/云端冲突 |
| 575～600 | `bootstrapAccount` | 启动账户流程：检查会话、准备本地数据、连接云端 |
| 602～618 | `login` | 登录 |
| 620～622 | `requestEmailCode` | 发送邮箱验证码 |
| 624～650 | `register` | 注册 |
| 652～668 | `resetPassword` | 找回密码 |
| 670～691 | `logout` | 退出登录 |
| 693～706 | `backupNow` | 立即备份到云端 |
| 708～723 | `uploadLocalToCloud` | 本机数据覆盖云端 |
| 725～750 | `restoreFromCloud` | 从云端恢复数据 |
| 752～761 | `retrySync` | 重试同步 |
| 763～766 | `retryBackend` | 重试后端连接 |
| 768～774 | useEffect（启动账户） | `ready` 变 true 后调用 `bootstrapAccount` |
| 776～795 | useEffect（自动同步） | 数据变化后 1.4 秒防抖自动同步到云端 |
| 797～817 | `account` 对象构造 | 打包所有账户/同步动作供外部使用 |
| 819～880 | useEffect（本地初始化） | 组件挂载时从 IndexedDB 读取所有数据，合并默认设置 |
| 882～894 | useEffect（选中考试同步） | 路由为考试页时更新 `selectedExamId` |
| 896～907 | useEffect（路由守卫） | 模式切换时非法路由重定向到 home |
| 909～926 | `overlayOpen` 与滚动锁 | 任意弹层打开时锁定 body 滚动 |
| 928～934 | `selectedExam` 计算属性 | 选中考试或最新考试 |
| 936～946 | `updateSettings` | 更新设置，先改 ref 再改 state，最后写 IndexedDB |
| 948～957 | `switchMode` | 切换考试/辅助学习模式 |
| 959～963 | `selectExam` | 选择考试并可选跳转详情页 |
| 965～970 | `addExam` | 新增/更新考试，写库、改 state、通知 |
| 972～976 | `updateExam` | 更新考试 |
| 978～992 | `deleteExam` | 删除考试，并将关联资料的 examId 置 null |
| 994～1000 | `toggleExamFavorite` | 切换考试收藏 |
| 1002～1006 | `addMaterial` | 新增资料 |
| 1008～1015 | `updateMaterial` | 更新资料 |
| 1017～1022 | `deleteMaterial` | 删除资料，并从 Zomi 附件 ID 列表中移除 |
| 1024～1030 | `toggleMaterialFavorite` | 切换资料收藏 |
| 1032～1040 | `addKnowledge` | 新增知识点 |
| 1042～1050 | `updateKnowledge` | 更新知识点 |
| 1052～1056 | `deleteKnowledge` | 删除知识点 |
| 1058～1066 | `addMistake` | 新增错题 |
| 1068～1075 | `updateMistake` | 更新错题 |
| 1077～1081 | `deleteMistake` | 删除错题 |
| 1083～1091 | `appendMessage` | 追加对话消息，写入 IndexedDB |
| 1093～1097 | `clearChat` | 清空对话 |
| 1099～1103 | `openExamForm` / `closeExamForm` | 打开/关闭考试编辑弹层 |
| 1105～1113 | `openKnowledgeEditor` / `closeKnowledgeEditor` | 打开/关闭知识点编辑弹层 |
| 1115～1121 | `openStudyCapture` / `closeStudyCapture` | 打开/关闭拍照捕获弹层 |
| 1123～1127 | `openZomi` / `closeZomi` | 打开/关闭 Zomi 对话面板 |
| 1135 | `setZomiAttachmentIds` | 设置 Zomi 附件 ID 列表 |
| 1137～1141 | `openUpload` / `closeUpload` | 打开/关闭资料上传弹层 |
| 1143～1144 | `previewMaterial` / `closePreview` | 预览/关闭资料 |
| 1146～1147 | `requestConfirm` / `closeConfirm` | 打开/关闭确认对话框 |
| 1149～1167 | `exportData` | 导出 JSON 备份（不含文件本体和 AI Key） |
| 1169～1211 | `importData` | 导入 JSON 备份，带确认对话框 |
| 1213～1230 | `resetAll` | 清除所有本地数据 |
| 1232～1302 | `store` 对象 | 将所有状态和动作打包成 `AppStore` 对象 |
| 1304 | `AppContext.Provider` | 提供上下文 |
| 1307～1310 | `useApp` Hook | 消费上下文，未在 Provider 内使用会抛错 |

---

## 3. 逐行代码讲解（关键段落）

### 3.1 导入部分（第 1～74 行）

```ts
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
```

**逐行解释**：
- `createContext` / `useContext`：创建和消费 React 上下文，用于全局状态共享。
- `useEffect`：副作用钩子，用于启动账户流程、自动同步、滚动锁等。
- `useMemo`：缓存计算属性（如 `selectedExam`），避免重复计算。
- `useRef`：保存不触发重渲染的引用（如最新设置、同步锁、定时器）。
- `useState`：声明响应式状态。
- `type ReactNode`：类型导入，用于 `AppProvider` 的 children 参数。

```ts
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_SETTINGS,
  normalizeLearningMode,
  normalizeVisualTheme,
  shouldAdoptDefaultAi,
} from '../constants';
```

- 从常量文件导入默认 AI 配置、默认设置、模式/主题规范化函数、是否采用默认 AI 的判断函数。

```ts
import type {
  ChatMessage,
  Exam,
  KnowledgeDraft,
  KnowledgePoint,
  LearningMode,
  Material,
  MaterialCategory,
  Route,
  RouteName,
  Settings,
  StudyCaptureKind,
  StudyMistake,
} from '../types';
```

- 导入所有需要的类型，仅用于类型检查，编译后擦除。

```ts
import {
  clearAllData,
  loadExams,
  loadKnowledge,
  loadLocalOwner,
  loadMaterials,
  loadMessages,
  loadMistakes,
  loadSettings,
  removeExam,
  removeKnowledgePoint,
  removeMaterial,
  removeMistake,
  replaceBackup,
  replaceCloudData,
  saveExam,
  saveKnowledgePoint,
  saveLocalOwner,
  saveMaterial,
  saveMessage,
  saveMistake,
  saveSettings,
  clearMessages,
} from '../lib/db';
```

- 从 IndexedDB 库导入所有 CRUD 函数，用于本地数据读写。

```ts
import { getExamById, getLatestExam, sortExams } from '../lib/analysis';
```
- 从分析库导入考试查找和排序函数。

```ts
import { downloadBlob } from '../lib/files';
import { todayISO } from '../lib/format';
```
- 文件下载和日期工具。

```ts
import {
  ApiError,
  authApi,
  cloudApi,
  type AuthUser,
  type EmailCodePurpose,
  type EmailCodeResponse,
} from '../lib/api';
```
- API 层：错误类、认证 API（登录/注册/找回）、云端 API（读写快照/文件）。

```ts
import {
  buildCloudSnapshot,
  hasLocalData,
  parseBackupPayload,
  snapshotKey,
  type CloudMaterial,
} from '../lib/backup';
```
- 备份库：构建云端快照、判断是否有本地数据、解析备份负载、计算快照稳定键。

```ts
import { useHashRoute } from '../hooks/useHashRoute';
import { useTheme } from '../hooks/useTheme';
```
- 路由钩子和主题钩子。

---

### 3.2 接口定义（第 76～210 行）

```ts
interface ToastState {
  id: number;
  message: string;
  tone: 'default' | 'error' | 'success';
}
```

- Toast 提示的状态：唯一 ID、消息文本、语气（默认/错误/成功）。

```ts
interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface ConfirmState extends ConfirmOptions {
  open: boolean;
}
```

- 确认对话框选项：标题、消息、确认按钮标签、是否危险操作、确认回调。`ConfirmState` 增加 `open` 字段控制显示。

```ts
interface ExamFormState {
  open: boolean;
  exam: Exam | null;
}
interface UploadState {
  open: boolean;
  category: MaterialCategory;
  attachToZomi: boolean;
}
interface KnowledgeEditorState {
  open: boolean;
  point: KnowledgePoint | null;
  draft: KnowledgeDraft | null;
}
interface StudyCaptureState {
  open: boolean;
  kind: StudyCaptureKind;
}
```

- 各类弹层的开关状态，都包含 `open` 布尔值和相关数据。

```ts
type CloudState = 'idle' | 'checking' | 'ready' | 'conflict' | 'error' | 'unavailable';
```

- 云同步状态枚举：闲置/检查中/就绪/冲突/错误/不可用。

```ts
interface AccountStore {
  user: AuthUser | null;
  checking: boolean;
  busy: boolean;
  backendAvailable: boolean | null;
  cloudState: CloudState;
  cloudUpdatedAt: string | null;
  cloudRevision: number;
  cloudError: string | null;
  syncing: boolean;
  login: (email: string, password: string) => Promise<void>;
  // ... 更多账户/同步动作
}
```

- 账户子对象，包含用户信息、同步状态，以及所有账户相关动作（login/register/logout/backup/restore 等）。

```ts
interface AppStore {
  ready: boolean;
  loadError: string | null;
  exams: Exam[];
  materials: Material[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
  settings: Settings;
  route: Route;
  direction: 'forward' | 'back';
  routeKey: number;
  selectedExam: Exam | null;
  navExpanded: boolean;
  drawerOpen: boolean;
  zomiOpen: boolean;
  zomiPrefill: string;
  zomiAttachmentIds: string[];
  examForm: ExamFormState;
  upload: UploadState;
  knowledgeEditor: KnowledgeEditorState;
  studyCapture: StudyCaptureState;
  previewMaterialId: string | null;
  confirm: ConfirmState | null;
  toast: ToastState | null;
  account: AccountStore;
  // ... 所有动作函数
}
```

- 主状态接口，定义 AppStore 对外暴露的所有字段和函数。

---

### 3.3 状态声明与 Ref（第 217～276 行）

```tsx
export function AppProvider({ children }: { children: ReactNode }) {
  const { route, direction, key: routeKey, navigate, back } = useHashRoute();
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  // ... 材料、消息、知识点、错题、设置等 useState
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useTheme(settings.themeMode, settings.visualTheme, ready);
```

**逐行解释**：
- `useHashRoute()`：获取当前哈希路由（`#/analysis` 等）和导航函数。
- `ready`：本地 IndexedDB 是否已初始化完成，false 时显示 BootScreen 引导屏。
- `loadError`：本地数据库读取错误信息。
- `exams`、`materials`、`messages`、`knowledge`、`mistakes`：各类数据的 React state，变化后页面重新渲染。
- `settings`：设置 state，初始值 `DEFAULT_SETTINGS`。
- `useTheme(settings.themeMode, settings.visualTheme, ready)`：调用主题钩子，根据设置应用明暗模式和视觉主题到 `<html>` 元素。`ready` 为 false 时不执行，避免在引导阶段操作 DOM。

```tsx
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [cloudState, setCloudState] = useState<CloudState>('idle');
  const [cloudUpdatedAt, setCloudUpdatedAt] = useState<string | null>(null);
  const [cloudRevision, setCloudRevision] = useState(0);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
```

- 账户与云同步相关的状态：当前用户、是否正在检查登录、是否正在登录/注册、后端是否可用、云同步状态、云端更新时间、修订版本号、云端错误、是否正在同步。

```tsx
  const [navExpanded, setNavExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [zomiOpen, setZomiOpen] = useState(false);
  const [zomiPrefill, setZomiPrefill] = useState('');
  const [zomiAttachmentIds, setZomiAttachmentIdsState] = useState<string[]>([]);
  const [examForm, setExamForm] = useState<ExamFormState>({ open: false, exam: null });
  const [knowledgeEditor, setKnowledgeEditor] = useState<KnowledgeEditorState>({ open: false, point: null, draft: null });
  const [studyCapture, setStudyCapture] = useState<StudyCaptureState>({ open: true, kind: 'knowledge' });
  const [upload, setUpload] = useState<UploadState>({ open: false, category: 'study', attachToZomi: false });
  const [previewMaterialId, setPreviewMaterialId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
```

- 各类 UI 临时状态：导航展开、抽屉、Zomi 面板、各类弹层、预览、确认框、Toast。

```tsx
  const toastTimer = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const dataRef = useRef({ exams, materials, messages, knowledge, mistakes, settings });
  dataRef.current = { exams, materials, messages, knowledge, mistakes, settings };
  const userRef = useRef<AuthUser | null>(user);
  userRef.current = user;
  const cloudStateRef = useRef<CloudState>(cloudState);
  cloudStateRef.current = cloudState;
  const lastUploadedSnapshotRef = useRef('');
  const fileIndexRef = useRef<Map<string, number> | null>(null);
  const syncInFlightRef = useRef(false);
  const syncPendingRef = useRef(false);
  const autoSyncTimerRef = useRef<number | null>(null);
  const authStartedRef = useRef(false);
```

**Ref 的作用详解**（这是理解 AppStore 并发控制的关键）：

| Ref | 作用 |
|---|---|
| `toastTimer` | 保存 Toast 自动关闭的定时器 ID，方便清除和重置 |
| `settingsRef` | 始终指向最新的 `settings` 对象，避免异步回调中读到旧值 |
| `dataRef` | 始终指向最新的全部数据快照，用于构建云端上传 payload |
| `userRef` | 始终指向最新的用户对象 |
| `cloudStateRef` | 始终指向最新的云同步状态 |
| `lastUploadedSnapshotRef` | 上一次上传的快照稳定键，用于比对是否需要重复上传 |
| `fileIndexRef` | 云端文件 ID → 大小的映射缓存，避免重复请求文件列表 |
| `syncInFlightRef` | 当前是否有同步请求在进行中（单飞锁） |
| `syncPendingRef` | 同步期间是否有新修改，同步结束后需要补跑一轮 |
| `autoSyncTimerRef` | 自动同步防抖定时器 ID |
| `authStartedRef` | 启动账户流程是否已开始（防止重复启动） |

> [!tip] State vs Ref：需要在界面上显示、变化时触发重渲染的用 `state`；只需要在异步逻辑中读取“最新值”、不驱动界面的用 `ref`。

---

### 3.4 通知与 UI 重置工具（第 278～347 行）

```ts
const notify = (message: string, tone: ToastState['tone'] = 'default') => {
  if (toastTimer.current) window.clearTimeout(toastTimer.current);
  const next = { id: Date.now(), message, tone };
  setToast(next);
  toastTimer.current = window.setTimeout(() => setToast(null), 4200);
};
```

- 显示 Toast 提示，4.2 秒后自动消失。如果有旧定时器，先清除再设置新的，避免叠加。

```ts
const resetCloudRefs = () => {
  lastUploadedSnapshotRef.current = '';
  fileIndexRef.current = null;
  syncPendingRef.current = false;
  if (autoSyncTimerRef.current) {
    window.clearTimeout(autoSyncTimerRef.current);
    autoSyncTimerRef.current = null;
  }
};
```

- 重置云同步相关的 Ref：清空上传快照键、文件索引、待同步标记、自动同步定时器。在切换账号或退出登录时调用。

```ts
const resetTransientUi = () => {
  if (toastTimer.current) { window.clearTimeout(toastTimer.current); toastTimer.current = null; }
  setToast(null);
  setDrawerOpen(false);
  setZomiOpen(false);
  setZomiPrefill('');
  setZomiAttachmentIdsState([]);
  setExamForm({ open: false, exam: null });
  setKnowledgeEditor({ open: false, point: null, draft: null });
  setStudyCapture({ open: false, kind: 'knowledge' });
  setUpload({ open: false, category: 'study', attachToZomi: false });
  setPreviewMaterialId(null);
  setConfirm(null);
};
```

- 一次性关闭所有临时 UI（Toast、抽屉、Zomi、各类弹层、确认框）。在退出登录或切换账号时调用，避免敏感内容残留。

```ts
const resetLocalViewData = () => {
  setExams([]);
  setMaterials([]);
  setMessages([]);
  setKnowledge([]);
  setMistakes([]);
  const fresh = { ...DEFAULT_SETTINGS };
  setSettings(fresh);
  settingsRef.current = fresh;
  dataRef.current = { exams: [], materials: [], messages: [], knowledge: [], mistakes: [], settings: fresh };
  resetCloudRefs();
};
```

- 重置所有本地数据状态为空，设置恢复默认，并清理云同步 Ref。在不同账号切换时调用。

```ts
const prepareLocalDataForUser = async (userId: string) => {
  const owner = await loadLocalOwner();
  if (owner && owner !== userId) {
    await clearAllData();
    resetLocalViewData();
    resetTransientUi();
    navigate('home');
  }
  await saveLocalOwner(userId);
};
```

**账号隔离逻辑（关键）**：
1. 读取 `local-owner`（本地缓存所属账号 ID）。
2. 如果已有 owner 且与当前登录用户不同 → 清空全部 IndexedDB 数据、重置 UI 状态、导航到首页，防止新账号继承旧账号数据（数据串号）。
3. 保存当前用户 ID 为 `local-owner`。

---

### 3.5 云端错误处理（第 349～368 行）

```ts
const cloudErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : '云端同步失败，请稍后重试';

const handleCloudFailure = (error: unknown, silent = false) => {
  const message = cloudErrorMessage(error);
  if (error instanceof ApiError && error.status === 401) {
    setUser(null);
    userRef.current = null;
    setCloudState('idle');
    cloudStateRef.current = 'idle';
    setCloudError('登录已过期，请重新登录');
    resetTransientUi();
    if (!silent) notify('登录已过期，请重新登录', 'error');
    return;
  }
  setCloudState('error');
  cloudStateRef.current = 'error';
  setCloudError(message);
  if (!silent) notify(message, 'error');
};
```

- 统一处理云端请求失败。如果是 401 未授权，自动清除用户状态并提示重新登录；否则设置云端错误状态。

---

### 3.6 资料文件云端同步（第 370～414 行）

```ts
const downloadCloudMaterials = async (metadata: CloudMaterial[]): Promise<Material[]> => {
  const materials: Material[] = [];
  let missing = 0;
  for (const item of metadata) {
    try {
      const blob = await cloudApi.downloadFile(item.id, item.mimeType);
      materials.push({ ...item, blob });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        missing += 1;
        continue;
      }
      throw error;
    }
  }
  if (missing > 0) {
    notify(`云端有 ${missing} 份资料文件缺失，已跳过这些文件`, 'error');
  }
  return materials;
};
```

- 批量下载云端资料文件元数据对应的 Blob。如果某个文件 404（云端缺失），跳过并计数，最后提示用户。

```ts
const seedCloudFileIndex = async () => {
  try {
    const files = await cloudApi.listFiles();
    fileIndexRef.current = new Map(files.map((file) => [file.id, file.size]));
  } catch (error) {
    fileIndexRef.current = null;
    throw error;
  }
};
```

- 从云端获取所有文件列表，建立 ID→大小的 Map 缓存到 `fileIndexRef`，用于后续增量上传比对。

```ts
const syncCloudFiles = async (sourceMaterials: Material[], force = false) => {
  if (!fileIndexRef.current) await seedCloudFileIndex();
  const index = fileIndexRef.current ?? new Map<string, number>();
  const wantedIds = new Set(sourceMaterials.map((material) => material.id));
  for (const id of [...index.keys()]) {
    if (!wantedIds.has(id)) index.delete(id);
  }
  for (const material of sourceMaterials) {
    if (!force && index.get(material.id) === material.size) continue;
    const uploaded = await cloudApi.uploadFile(material.id, material.blob);
    index.set(material.id, uploaded.size);
  }
  fileIndexRef.current = index;
};
```

**增量文件同步逻辑**：
1. 如果文件索引为空，先获取云端文件列表。
2. 删除索引中不再需要的文件 ID（本地已删除但云端还在）。
3. 对每个本地材料：如果非强制且云端大小已等于本地大小，跳过（无需重传）；否则调用 `cloudApi.uploadFile` 上传，并更新索引大小。

---

### 3.7 云端快照应用与上传（第 416～527 行）

```ts
const applyCloudSnapshot = async (snapshot: unknown, revision: number, updatedAt: string | null) => {
  const parsed = parseBackupPayload(snapshot, settingsRef.current);
  const downloadedMaterials = await downloadCloudMaterials(parsed.materials);
  const sortedExams = sortExams(parsed.exams);
  // ... 各类数据排序
  await replaceCloudData(sortedExams, sortedMaterials, sortedMessages, parsed.settings, sortedKnowledge, sortedMistakes);
  // ... 更新 React state 和 Ref
  setCloudState('ready');
  notify('已从云端恢复数据', 'success');
};
```

- **`parseBackupPayload`**：校验和规范化云端 JSON 快照（见 backup.ts 讲解）。
- **`downloadCloudMaterials`**：下载资料文件 Blob（云端快照只含元数据，文件本体单独下载）。
- **`replaceCloudData`**：原子性地替换 IndexedDB 中的所有数据（见 db.ts）。
- 排序：考试按日期倒序、消息按创建时间升序、知识点/错题按更新时间倒序。
- 应用后更新所有 React state、Ref，设置 `cloudState = 'ready'`，并提示用户。

```ts
const uploadOnce = async (silent = true, forceFiles = false): Promise<boolean> => {
  if (!userRef.current) return false;
  const source = dataRef.current;
  const payload = buildCloudSnapshot(source);
  const currentSnapshotKey = snapshotKey(payload);
  const filesReady = fileIndexRef.current !== null && source.materials.every(...);
  if (!forceFiles && currentSnapshotKey === lastUploadedSnapshotRef.current && filesReady) {
    return false; // 快照未变且文件已就绪，无需上传
  }
  setCloudSyncing(true);
  try {
    const result = await cloudApi.write(payload);
    await syncCloudFiles(source.materials, forceFiles);
    lastUploadedSnapshotRef.current = currentSnapshotKey;
    setCloudRevision(result.revision);
    setCloudUpdatedAt(result.updatedAt);
    setCloudState('ready');
    return true;
  } catch (error) {
    handleCloudFailure(error, silent);
    throw error;
  } finally {
    setCloudSyncing(false);
  }
};
```

**单次上传逻辑**：
1. 检查是否有用户登录。
2. 用 `dataRef.current`（最新数据）构建云端快照。
3. 计算快照稳定键 `snapshotKey(payload)`（排序后的 JSON 字符串，避免属性顺序导致 false 冲突）。
4. 如果快照键未变且文件都已就绪，返回 false（无需上传，节省流量）。
5. 否则调用 `cloudApi.write(payload)` PUT 到 `/api/data`，然后同步文件。
6. 更新 `lastUploadedSnapshotRef`、`cloudRevision`、`cloudUpdatedAt`，设置云端就绪。

```ts
const syncLatest = async (silent = true, forceFiles = false): Promise<boolean> => {
  if (!userRef.current) return false;
  if (syncInFlightRef.current) {
    syncPendingRef.current = true;
    return false;
  }
  syncInFlightRef.current = true;
  let uploadedAny = false;
  try {
    do {
      syncPendingRef.current = false;
      const uploaded = await uploadOnce(silent, forceFiles);
      uploadedAny = uploadedAny || uploaded;
      forceFiles = false;
    } while (syncPendingRef.current && Boolean(userRef.current) && cloudStateRef.current === 'ready');
    return uploadedAny;
  } catch {
    return false;
  } finally {
    syncInFlightRef.current = false;
  }
};
```

**带并发保护的同步循环（单飞 + 补跑）**：
- 如果已有同步在跑（`syncInFlightRef` 为 true），标记 `syncPendingRef = true` 并返回，表示“等当前同步完后再跑一轮”。
- 否则进入 `do-while` 循环：上传一次，如果同步期间又有新修改（`syncPendingRef` 变为 true），且用户仍在线且云端就绪，则继续循环上传。
- 这保证同一时刻只有一个 `PUT /api/data` 请求，但不会丢掉同步期间发生的修改。

---

### 3.8 云端连接与账户启动（第 529～600 行）

```ts
const connectCloud = async () => {
  setCloudState('checking');
  try {
    const cloud = await cloudApi.read();
    setCloudRevision(cloud.revision);
    setCloudUpdatedAt(cloud.updatedAt);
    const localEmpty = !hasLocalData(dataRef.current);

    if (!cloud.snapshot) {
      setCloudState('ready');
      if (!localEmpty) await syncLatest(true);
      return;
    }

    if (localEmpty) {
      await applyCloudSnapshot(cloud.snapshot, cloud.revision, cloud.updatedAt);
      return;
    }

    const localKey = snapshotKey(buildCloudSnapshot(dataRef.current));
    if (snapshotKey(cloud.snapshot) === localKey) {
      lastUploadedSnapshotRef.current = localKey;
      await seedCloudFileIndex();
      setCloudState('ready');
      // 修复缺失文件
      if (dataRef.current.materials.some(...)) {
        await syncLatest(true);
      }
      return;
    }

    setCloudState('conflict');
  } catch (error) {
    handleCloudFailure(error, true);
  }
};
```

**云端连接逻辑**：
1. 读取云端数据 `GET /api/data`。
2. 如果云端没有快照：
   - 本地也空 → 云端就绪，无需同步。
   - 本地有数据 → 上传本地到云端（`syncLatest`）。
3. 如果云端有快照：
   - 本地空 → 应用云端快照到本地（恢复数据）。
   - 本地不空：
     - 本地快照键 == 云端快照键 → 数据一致，只修复缺失文件。
     - 不一致 → 设置 `cloudState = 'conflict'`，等待用户在 UI 中选择保留云端或本地。

```ts
const bootstrapAccount = async () => {
  setAuthChecking(true);
  try {
    const me = await authApi.me();
    setBackendAvailable(true);
    if (!me) {
      setCloudState('idle');
      return;
    }
    await prepareLocalDataForUser(me.id);
    resetTransientUi();
    setUser(me);
    userRef.current = me;
    resetCloudRefs();
    await connectCloud();
  } catch (error) {
    setBackendAvailable(false);
    setCloudState('unavailable');
    setCloudError(...);
  } finally {
    setAuthChecking(false);
  }
};
```

**账户启动流程（应用加载后第一个运行）**：
1. 调用 `GET /api/auth/me` 检查是否有有效会话。
2. 如果后端不可用（抛错），设置 `backendAvailable = false`，云端不可用。
3. 如果没有用户（未登录），云端闲置，等待用户登录。
4. 如果有用户：
   - `prepareLocalDataForUser`：账号隔离，不同账号清本地缓存。
   - `setUser`：设置当前用户。
   - `connectCloud`：连接云端，执行本地/云端数据协调。

---

### 3.9 登录/注册/找回/登出（第 602～691 行）

这些函数高度相似，模式如下：

```ts
const login = async (email: string, password: string) => {
  setAuthBusy(true);
  setCloudError(null);
  try {
    const nextUser = await authApi.login(email.trim(), password);
    setBackendAvailable(true);
    await prepareLocalDataForUser(nextUser.id);
    resetTransientUi();
    navigate('home');
    setUser(nextUser);
    userRef.current = nextUser;
    resetCloudRefs();
    await connectCloud();
  } finally {
    setAuthBusy(false);
  }
};
```

**逐行解释**：
1. 设置登录忙状态，清除云端错误。
2. 调用 `POST /api/auth/login` 验证凭据，后端设置 HttpOnly Session Cookie。
3. `prepareLocalDataForUser`：账号隔离。
4. `navigate('home')`：跳转首页。
5. `setUser` / `userRef.current`：设置用户状态。
6. `resetCloudRefs`：清理同步 Ref。
7. `connectCloud`：连接云端同步。
8. `finally`：无论成功失败，都关闭忙状态。

`register`、`resetPassword`、`logout` 遵循相同模式。`logout` 会额外调用 `resetCloudRefs()`、`resetTransientUi()`，把用户设为 null，云端状态设为 idle。

---

### 3.10 自动同步 Effect（第 776～795 行）

```tsx
useEffect(() => {
  if (!ready || !user || cloudState !== 'ready') return;
  if (syncInFlightRef.current) {
    syncPendingRef.current = true;
    return;
  }
  if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
  autoSyncTimerRef.current = window.setTimeout(() => {
    autoSyncTimerRef.current = null;
    void syncLatest(true);
  }, 1400);
  return () => {
    if (autoSyncTimerRef.current) {
      window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  };
}, [ready, user, cloudState, exams, materials, messages, knowledge, mistakes, settings]);
```

**自动防抖同步**：
- 只有 `ready` 且登录且 `cloudState === 'ready'` 时才安排同步。
- 任何受跟踪数据（`exams`、`materials`、`messages`、`knowledge`、`mistakes`、`settings`）变化时，重置 1.4 秒定时器。
- 1.4 秒内无新修改，则调用 `syncLatest(true)` 上传最新快照。
- 组件卸载或依赖变化时清除定时器，避免内存泄漏。

---

### 3.11 本地初始化 Effect（第 819～880 行）

```tsx
useEffect(() => {
  let cancelled = false;
  (async () => {
    try {
      const [loadedExams, loadedMaterials, loadedMessages, loadedSettings, loadedKnowledge, loadedMistakes] = await Promise.all([
        loadExams(), loadMaterials(), loadMessages(), loadSettings(), loadKnowledge(), loadMistakes(),
      ]);
      // ... 合并设置，应用默认 AI 迁移逻辑
      setExams(loadedExams);
      setMaterials(loadedMaterials);
      setMessages(loadedMessages);
      setKnowledge(loadedKnowledge);
      setMistakes(loadedMistakes);
      setSettings(merged);
      // ... 保存设置（如果需要）
    } catch (error) {
      console.error(error);
      if (!cancelled) setLoadError('无法读取本地数据库，你的浏览器可能禁用了 IndexedDB。');
    } finally {
      if (!cancelled) setReady(true);
    }
  })();
  return () => { cancelled = true; };
}, []);
```

**组件挂载时从 IndexedDB 批量读取所有数据**：
- `Promise.all` 并行加载考试、资料、消息、设置、知识点、错题。
- 处理设置：应用 `shouldAdoptDefaultAi` 判断是否需要把旧 AI 配置迁移到后端代理；规范化视觉主题和学习模式。
- 如果保存的 `selectedExamId` 不在当前考试列表中，重置为最新考试 ID。
- `cancelled` 标记：组件卸载时取消，避免在卸载后调用 `setState` 报错。
- 最后 `setReady(true)`，App 组件从 BootScreen 切换到登录门禁或主界面。

---

### 3.12 CRUD 动作模式（第 965～1081 行）

所有数据的新增/更新/删除遵循统一模式，以 `addExam` 为例：

```ts
const addExam = async (exam: Exam) => {
  await saveExam(exam);
  setExams((prev) => sortExams([...prev.filter((e) => e.id !== exam.id), exam]));
  await updateSettings({ selectedExamId: exam.id });
  notify('考试已保存', 'success');
};
```

**三步走模式**：
1. `await saveExam(exam)`：先写入 IndexedDB（本地持久化）。
2. `setExams(...)`：更新 React state，页面重新渲染。
3. `await updateSettings(...)`：更新相关设置（如选中新考试）。
4. `notify(...)`：提示用户。

删除操作类似，先 `removeExam` 删库，再 `setExams` 过滤状态，并处理关联数据（如将该考试的资料 `examId` 置 null）。

---

### 3.12 对话与设置（第 1083～946 行）

```ts
const appendMessage = async (message: ChatMessage) => {
  setMessages((prev) => [...prev, message]);
  try {
    await saveMessage(message);
  } catch (error) {
    console.error(error);
    notify('对话记录保存失败', 'error');
  }
};
```

- 先乐观地将消息加到 UI 列表，再异步写入 IndexedDB。如果写库失败，只给错误提示，不回滚 UI（消息已显示，下次刷新可能丢失，这是权衡）。

```ts
const updateSettings = async (patch: Partial<Settings>) => {
  const next = { ...settingsRef.current, ...patch, key: 'app' as const };
  settingsRef.current = next;
  setSettings(next);
  try {
    await saveSettings(next);
  } catch (error) {
    console.error(error);
    notify('设置保存失败，请检查浏览器存储空间。', 'error');
  }
};
```

- 基于 `settingsRef.current`（最新设置）合并补丁，强制 `key: 'app'`，先更新 Ref（供后续异步读取最新值），再更新 state，最后写 IndexedDB。

---

### 3.13 备份导入导出（第 1149～1211 行）

```ts
const exportData = () => {
  const payload = {
    app: 'MiLearn',
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: { ...settings, aiApiKey: '' },
    exams, messages, knowledge, mistakes,
    note: '资料库中的文件本体不会包含在 JSON 备份中；...',
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  void downloadBlob(blob, `MiLearn-backup-${todayISO()}.json`).then(...);
};
```

- 导出 JSON 备份：`aiApiKey` 强制置空（密钥不备份）、不含 `materials` 的 blob（文件本体不备份）、包含考试/消息/知识点/错题/设置。

```ts
const importData = async (file: File) => {
  try {
    const text = await file.text();
    const parsed: unknown = JSON.parse(text);
    const imported = parseBackupPayload(parsed, settingsRef.current);
    // ... 验证有数据
    requestConfirm({
      title: '导入备份？',
      message: '...',
      onConfirm: async () => {
        await replaceBackup(importedExams, importedMessages, merged, importedKnowledge, importedMistakes);
        // ... 更新 state
        notify('备份导入成功', 'success');
        navigate('home');
      },
    });
  } catch (error) {
    notify(error instanceof Error ? error.message : '导入失败，请检查文件格式', 'error');
  }
};
```

- 导入流程：读取文件文本 → JSON.parse → `parseBackupPayload` 规范化 → 显示确认框 → 用户确认后 `replaceBackup` 替换 IndexedDB 数据 → 更新 React state → 提示成功。

> [!warning] AI Key 不会被导入/导出：`exportData` 中 `settings.aiApiKey` 置空，`importData` 中 `normalizeSettings` 保留 `currentSettings.aiApiKey`，防止密钥泄露或被误覆盖。

---

### 3.14 store 对象与 useApp（第 1232～1310 行）

```ts
const store: AppStore = {
  ready, loadError, exams, materials, messages, knowledge, mistakes, settings,
  route, direction, routeKey, selectedExam, navExpanded, drawerOpen, zomiOpen,
  zomiPrefill, zomiAttachmentIds, examForm, upload, knowledgeEditor, studyCapture,
  previewMaterialId, confirm, toast, account, navigate, back,
  toggleNav: () => setNavExpanded((v) => !v),
  setNavExpanded, setDrawerOpen, selectExam, addExam, updateExam, deleteExam,
  toggleExamFavorite, addMaterial, updateMaterial, deleteMaterial, toggleMaterialFavorite,
  addKnowledge, updateKnowledge, deleteKnowledge, addMistake, updateMistake, deleteMistake,
  appendMessage, clearChat, updateSettings, switchMode,
  openExamForm, closeExamForm, openKnowledgeEditor, closeKnowledgeEditor,
  openStudyCapture, closeStudyCapture, openZomi, closeZomi, setZomiAttachmentIds,
  openUpload, closeUpload, previewMaterial, closePreview,
  requestConfirm, closeConfirm, notify, dismissToast: () => setToast(null),
  exportData, importData, resetAll,
};

return <AppContext.Provider value={store}>{children}</AppContext.Provider>;

export function useApp(): AppStore {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used within AppProvider');
  return value;
}
```

- 将所有状态和动作打包成 `store` 对象，通过 `AppContext.Provider` 提供给子组件。
- `useApp()` 消费上下文，如果不在 Provider 内使用会抛明确错误，防止误用。

---

## 4. 动手练习

> [!example] 练习 1：追踪一次“新增考试”的完整流程
> 打开 `src/store/AppStore.tsx`，找到 `addExam` 函数，回答：
> 1. 第一步做什么？（写 IndexedDB）
> 2. 第二步做什么？（更新 React state，触发重渲染）
> 3. 第三步做什么？（更新 `selectedExamId` 设置）
> 4. 第四步做什么？（Toast 提示）
> 5. 第五步什么时候发生？（自动同步 Effect 1.4 秒后 `PUT /api/data`）

> [!question]- 为什么 `addExam` 要 `await saveExam` 再 `setExams`，而不是反过来？
> 先写库再改 state，确保本地持久化成功后才让界面显示“已保存”。如果写库失败（如 IndexedDB 配额不足），catch 会抛错，state 不会更新，用户看到错误提示而不是假的成功状态。

> [!question]- `syncInFlightRef` 和 `syncPendingRef` 配合解决了什么问题？
> `syncInFlightRef` 保证同一时刻只有一个 `PUT /api/data` 请求（避免并发覆盖）；`syncPendingRef` 保证同步期间发生的新修改不会丢失（当前同步结束后会补跑一轮）。这是轻量级的“单飞 + 补跑”队列。

---

## 5. 相关笔记

- [[逐行-前端-核心库-db.ts]]：IndexedDB CRUD 的底层实现。
- [[逐行-前端-核心库-backup.ts]]：云端快照的序列化与反序列化。
- [[逐行-前端-核心库-api.ts]]：`cloudApi.write` / `cloudApi.read` 的 HTTP 实现。
- [[核心-云同步与冲突处理]]：本地/云端冲突处理的业务逻辑说明。
- [[核心-备份导入导出]]：JSON 备份与云端快照的异同。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #AppStore.tsx #状态管理