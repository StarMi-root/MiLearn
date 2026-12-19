---
title: 逐行代码精讲 - src/lib/db.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - db.ts 逐行
---

# 逐行代码精讲 - src/lib/db.ts

> [!abstract] 本篇目标
> 把 `src/lib/db.ts` 的每一行都讲清楚：这是 MiLearn 前端的 **IndexedDB 本地数据库封装层**，定义了数据库结构（exams/materials/messages/knowledge/mistakes/settings/meta 七张表），并提供全部 CRUD 函数。AppStore 通过这些函数把数据持久化到浏览器本地。

## 1. 文件定位

路径：`src/lib/db.ts`

共 296 行。依赖 `idb` 库（IndexedDB 的 Promise 包装器），避免直接操作繁琐的 IndexedDB 事件回调。

## 2. 完整源码与逐行讲解

### 第 1～45 行：数据库 Schema 定义

```ts
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ChatMessage,
  Exam,
  KnowledgePoint,
  Material,
  Settings,
  StudyMistake,
} from '../types';

interface MiLearnDB extends DBSchema {
  exams: {
    key: string;
    value: Exam;
    indexes: { 'by-date': string };
  };
  materials: {
    key: string;
    value: Material;
    indexes: { 'by-date': string; 'by-category': string };
  };
  messages: {
    key: string;
    value: ChatMessage;
    indexes: { 'by-created': string };
  };
  knowledge: {
    key: string;
    value: KnowledgePoint;
    indexes: { 'by-subject': string; 'by-updated': string };
  };
  mistakes: {
    key: string;
    value: StudyMistake;
    indexes: { 'by-created': string; 'by-subject': string };
  };
  settings: {
    key: string;
    value: Settings;
  };
  meta: {
    key: string;
    value: { key: string; userId?: string };
  };
}
```

**逐行解释**：
- **第 1 行**：从 `idb` 库导入 `openDB`（打开数据库）和类型 `DBSchema`、`IDBPDatabase`。
- **第 2～8 行**：导入需要存储的数据类型。
- **第 10 行**：`interface MiLearnDB extends DBSchema` 定义数据库 Schema，`idb` 库依据此类型提供类型安全的数据库操作。
- **第 11～16 行**：`exams` 表：主键 `id`（字符串），值为 `Exam`，有一个索引 `by-date`（按 `date` 字段排序）。
- **第 17～21 行**：`materials` 表：主键 `id`，值为 `Material`，有两个索引：`by-date`（按 `createdAt`）、`by-category`（按 `category`）。
- **第 22～25 行**：`messages` 表：主键 `id`，值为 `ChatMessage`，索引 `by-created`（按 `createdAt`）。
- **第 26～30 行**：`knowledge` 表：主键 `id`，值为 `KnowledgePoint`，索引 `by-subject`（按学科）、`by-updated`（按更新时间）。
- **第 31～35 行**：`mistakes` 表：主键 `id`，值为 `StudyMistake`，索引 `by-created` 和 `by-subject`。
- **第 36～39 行**：`settings` 表：主键 `key`（固定为 `'app'`），值为 `Settings`。
- **第 40～43 行**：`meta` 表：主键 `key`，值为 `{ key: string; userId?: string }`，用于存储 `local-owner`（本地缓存所属账号），实现多账号设备隔离。

> [!tip] `idb` 库的好处：传统 IndexedDB 需要处理 `onsuccess`/`onerror` 事件和事务，`idb` 把它们封装成 Promise，代码更简洁，且 TypeScript 能根据 `MiLearnDB` 自动推断 `get('exams', id)` 的返回类型是 `Exam | undefined`。

---

### 第 47～87 行：数据库单例与初始化

```ts
let dbPromise: Promise<IDBPDatabase<MiLearnDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MiLearnDB>('mileen-db', 3, {
      upgrade(db, oldVersion) {
        if (!db.objectStoreNames.contains('exams')) {
          const store = db.createObjectStore('exams', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('materials')) {
          const store = db.createObjectStore('materials', { keyPath: 'id' });
          store.createIndex('by-date', 'createdAt');
          store.createIndex('by-category', 'category');
        }
        if (!db.objectStoreNames.contains('messages')) {
          const store = db.createObjectStore('messages', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
        }
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('knowledge')) {
            const store = db.createObjectStore('knowledge', { keyPath: 'id' });
            store.createIndex('by-subject', 'subjectId');
            store.createIndex('by-updated', 'updatedAt');
          }
          if (!db.objectStoreNames.contains('mistakes')) {
            const store = db.createObjectStore('mistakes', { keyPath: 'id' });
            store.createIndex('by-created', 'createdAt');
            store.createIndex('by-subject', 'subjectId');
          }
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}
```

**逐行解释**：
- **第 47 行**：`dbPromise` 数据库连接 Promise 单例，避免每次打开数据库。
- **第 49～86 行**：`getDb()` 获取数据库连接：
  - `openDB<MiLearnDB>('mileen-db', 3, { … })`：打开名为 `mileen-db` 的数据库，版本号 3。
  - `upgrade(db, oldVersion)`：只有数据库首次创建或版本升级时才执行，用于创建对象存储（objectStore）和索引。
  - 每个 `if (!db.objectStoreNames.contains('…'))` 检查表是否已存在，避免重复创建报错。
  - `knowledge` 和 `mistakes` 表放在 `if (oldVersion < 2)` 中，表示它们是版本 2 才加入的，升级时才创建，兼容旧版数据库。
  - `settings` 和 `meta` 表不在版本判断中，表示从版本 1 起就有，或者每次打开都确保存在。

**数据库名**：`mileen-db`（注意是 mileen，不是 milearn，保留早期项目名称）。

**版本号**：当前是 3，以后如果需要新增表或字段，需要增加版本号并在 `upgrade` 中添加迁移逻辑。

---

### 第 90～94 行：loadExams（加载所有考试）

```ts
export async function loadExams(): Promise<Exam[]> {
  const db = await getDb();
  const exams = await db.getAll('exams');
  return exams.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}
```

**逐行解释**：
- 从 `exams` 表取出所有记录。
- 按 `date`（考试日期）升序排序，日期相同则按 `createdAt`（创建时间）升序。保证考试列表按时间先后显示。

---

### 第 96～99 行：saveExam（保存考试）

```ts
export async function saveExam(exam: Exam): Promise<void> {
  const db = await getDb();
  await db.put('exams', exam);
}
```

- `db.put`：如果 ID 已存在则更新，不存在则插入（upsert）。

---

### 第 101～110 行：removeExam（删除考试）

```ts
export async function removeExam(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('exams', id);
  const materials = await db.getAll('materials');
  for (const material of materials) {
    if (material.examId === id) {
      await db.put('materials', { ...material, examId: null });
    }
  }
}
```

- 删除考试记录后，把所有关联该考试的资料的 `examId` 设为 `null`，避免资料变成“孤儿”指向不存在的考试。

---

### 第 112～116 行：loadMaterials / saveMaterial

```ts
export async function loadMaterials(): Promise<Material[]> {
  const db = await getDb();
  const materials = await db.getAll('materials');
  return materials.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveMaterial(material: Material): Promise<void> {
  const db = await getDb();
  await db.put('materials', material);
}
```

- `loadMaterials`：按 `createdAt` **降序**排列（最新的在前面）。
- `saveMaterial`：upsert 资料。

---

### 第 118～126 行：removeMaterial

```ts
export async function removeMaterial(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('materials', id);
}
```

- 单纯删除资料记录。**注意**：资料文件本体（Blob）也随 IndexedDB 记录一起丢失，云端文件需要单独调用 `cloudApi.deleteFile`（由 AppStore 负责，此处不处理）。

---

### 第 128～142 行：messages 表 CRUD

```ts
export async function loadMessages(): Promise<ChatMessage[]> {
  const db = await getDb();
  const messages = await db.getAll('messages');
  return messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveMessage(message: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.put('messages', message);
}

export async function removeMessage(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('messages', id);
}

export async function clearMessages(): Promise<void> {
  const db = await getDb();
  await db.clear('messages');
}
```

- 消息按 `createdAt` **升序**排列（最早的在前面，适合对话流展示）。
- `clearMessages()` 清空整张表，用于“清空对话”功能。

---

### 第 144～179 行：knowledge / mistakes 表 CRUD

```ts
export async function loadKnowledge(): Promise<KnowledgePoint[]> {
  const db = await getDb();
  const points = await db.getAll('knowledge');
  return points.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
// ... saveKnowledgePoint, removeKnowledgePoint

export async function loadMistakes(): Promise<StudyMistake[]> {
  const db = await getDb();
  const mistakes = await db.getAll('mistakes');
  return mistakes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
// ... saveMistake, removeMistake, clearResolvedMistakes
```

- 知识点按 `updatedAt` 降序（最近更新的在前面）。
- 错题按 `createdAt` 降序（最近加入的在前面）。
- `clearResolvedMistakes()`：删除所有 `resolved === true` 的错题（已掌握的错题清理）。

---

### 第 181～200 行：settings 表 CRUD

```ts
export async function loadSettings(): Promise<Settings | null> {
  const db = await getDb();
  const settings = await db.get('settings', 'app');
  return settings ?? null;
}

export async function saveSettings(settings: Settings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings);
}
```

- settings 表只有一条记录，主键固定为 `'app'`。`loadSettings` 读取，不存在返回 `null`。

---

### 第 202～212 行：meta 表（本地所有者）

```ts
export async function loadLocalOwner(): Promise<string | null> {
  const db = await getDb();
  const record = await db.get('meta', 'local-owner');
  return typeof record?.userId === 'string' ? record.userId : null;
}

export async function saveLocalOwner(userId: string): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'local-owner', userId });
}
```

- 记录哪个账号拥有本地缓存。用于 `prepareLocalDataForUser`（见 AppStore）实现多账号设备隔离。

---

### 第 214～224 行：clearAllData（清空全部数据）

```ts
export async function clearAllData(): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('exams'),
    db.clear('materials'),
    db.clear('messages'),
    db.clear('knowledge'),
    db.clear('mistakes'),
    db.clear('settings'),
  ]);
}
```

- 一次性清除所有业务表（**不包括 `meta` 表**，所以 `local-owner` 会保留，但这不会导致问题，因为 `prepareLocalDataForUser` 会重新写 owner）。

> [!warning] 注意：`clearAllData` 不清 `meta` 表，因此切换账号后旧 owner 会被覆盖，不会残留。但如果只想彻底重置设备，可能需要手动清 `meta`。

---

### 第 226～254 行：replaceBackup（替换备份数据）

```ts
export async function replaceBackup(
  exams: Exam[],
  messages: ChatMessage[],
  settings: Settings,
  knowledge: KnowledgePoint[],
  mistakes: StudyMistake[],
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    ['exams', 'messages', 'knowledge', 'mistakes', 'settings'],
    'readwrite',
  );
  const examStore = tx.objectStore('exams');
  // ... 5 个 store
  await examStore.clear();
  await messageStore.clear();
  await knowledgeStore.clear();
  await mistakeStore.clear();
  await settingsStore.clear();
  for (const exam of exams) await examStore.put(exam);
  for (const message of messages) await messageStore.put(message);
  for (const point of knowledge) await knowledgeStore.put(point);
  for (const mistake of mistakes) await mistakeStore.put(mistake);
  await settingsStore.put(settings);
  await tx.done;
}
```

- 使用 **IndexedDB 事务**原子性地替换 5 张表的数据（不包括 materials，因为备份不含文件本体）。
- 先 `clear` 每张表，再 `put` 所有新数据。`await tx.done` 确保事务提交。
- 用于“从备份导入”和“从云端快照恢复”。

---

### 第 256～289 行：replaceCloudData（替换云端数据）

```ts
export async function replaceCloudData(
  exams: Exam[],
  materials: Material[],
  messages: ChatMessage[],
  settings: Settings,
  knowledge: KnowledgePoint[],
  mistakes: StudyMistake[],
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    ['exams', 'materials', 'messages', 'knowledge', 'mistakes', 'settings'],
    'readwrite',
  );
  // ... 6 个 store clear + put
  await tx.done;
}
```

- 和 `replaceBackup` 几乎相同，但多处理 `materials` 表（包含 Blob），用于从云端快照恢复时一次性写入所有数据（包括资料元数据，Blob 已通过 `downloadCloudMaterials` 单独下载并附带）。

---

### 第 291～296 行：estimateStorage（存储预估）

```ts
export async function estimateStorage(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false };
  const estimate = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
}
```

- 调用浏览器 `navigator.storage.estimate()` API 获取 IndexedDB 已使用和可用配额，以及是否持久化。用于设置页显示存储使用情况。

---

## 3. 事务与并发说明

IndexedDB 是异步的，`db.ts` 的每个函数都是 `async`，内部 `await getDb()` 获取数据库连接，再执行操作。

- **单个操作**（如 `saveExam`）：隐式事务，自动提交。
- **多个操作原子性**（如 `replaceBackup`、`replaceCloudData`）：显式创建 `readwrite` 事务，5~6 个 store 的操作要么全部成功，要么全部回滚。

> [!tip] 没有并发锁：`db.ts` 本身不实现数据库锁，IndexedDB 的事务提供了一定程度的并发隔离。App 层面的同步并发控制由 `AppStore` 中的 `syncInFlightRef` 负责（见 AppStore 讲解）。

---

## 4. 动手练习

> [!example] 练习 1：查看 IndexedDB 内容
> 在浏览器打开 MiLearn 应用，按 F12 打开开发者工具 → Application 面板 → IndexedDB → `mileen-db`，可以看到 `exams`、`knowledge`、`settings` 等表及其记录。
>
> [!success]- 预期结果
> `settings` 表有一条记录，key 为 `'app'`，value 是完整设置对象；`meta` 表有一条记录，key 为 `'local-owner'`，value 是当前登录用户 ID。

> [!question]- 为什么 `materials` 表里要存 `blob`，而云端快照里不存？
> `Blob` 是浏览器运行时对象，无法序列化为 JSON，所以不能放进云端 JSON 快照。资料文件本体通过 `/api/files` 接口单独上传到服务器文件系统；云端快照只保存资料元数据（不含 blob）。

---

## 5. 相关笔记

- [[逐行-前端-核心库-backup.ts]]：备份/快照序列化，与 db.ts 的 `replaceBackup`/`replaceCloudData` 配合使用。
- [[逐行-前端-状态管理-AppStore.tsx]]：AppStore 如何调用 db.ts 的 CRUD 函数。
- [[核心-IndexedDB本地数据库]]：本地数据库的业务逻辑说明。
- [[核心-云同步与冲突处理]]：本地数据如何同步到云端。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #db.ts #IndexedDB