---
title: 核心-IndexedDB本地数据库
tags:
  - MiLearn
  - 前端
  - IndexedDB
aliases:
  - 本地数据库
  - IndexedDB
---

# 核心：IndexedDB 本地数据库

> [!abstract] 本篇目标
> 理解浏览器里的 IndexedDB 是什么、MiLearn 的数据库表结构、CRUD 函数和事务如何写，以及为什么需要 `meta` 表防止账号串数据。

## 1. 为什么不用 localStorage 存业务数据

浏览器里常见的本地存储：

| 方式 | 能存什么 | 大小/同步 | 适合 |
| --- | --- | --- | --- |
| Cookie | 小字符串 | 每次请求自动携带，约 4KB | 登录会话（服务端 HttpOnly Cookie） |
| `localStorage` | 字符串键值 | 同步 API，容量小 | 主题偏好等少量字符串 |
| IndexedDB | 对象、数组、二进制 `Blob` | 异步、容量较大、支持索引和事务 | 考试、知识点、资料文件等业务数据 |

MiLearn 的资料 `Material` 里有 `blob: Blob`（图片/PDF 等），显然不适合塞进 `localStorage`；考试/知识点数量也会增长，还需要按学科、日期查询，所以选择 IndexedDB。项目通过 `idb` 库封装，让 IndexedDB 的 API 更像普通 Promise 函数。

`localStorage` 只用于主题偏好：

- `mileen-theme`
- `mileen-visual-theme`

## 2. 数据库 `mileen-db`

打开逻辑在 `src/lib/db.ts`：

```ts
dbPromise = openDB<MiLearnDB>('mileen-db', 3, {
  upgrade(db, oldVersion) {
    // 首次创建时创建所有需要的 store 和索引
    if (!db.objectStoreNames.contains('exams')) {
      const store = db.createObjectStore('exams', { keyPath: 'id' });
      store.createIndex('by-date', 'date');
    }
    // ...
  },
});
```

- 数据库名：`mileen-db`（字母顺序是 m-i-l-e-e-n）。
- 版本：3。
- `upgrade` 在数据库首次创建或版本升级时运行。
- 通过 `if (!db.objectStoreNames.contains(...))` 保证重复执行不会报错。
- `oldVersion < 2` 时补充 `knowledge` 和 `mistakes` 表，兼容旧数据。

### 2.1 表（Object Store）一览

| 表名 | 主键 `keyPath` | 索引 | 存什么 |
| --- | --- | --- | --- |
| `exams` | `id` | `by-date` → `date` | 考试 |
| `materials` | `id` | `by-date` → `createdAt`；`by-category` → `category` | 学习资料（含 Blob） |
| `messages` | `id` | `by-created` → `createdAt` | Zomi 对话消息 |
| `knowledge` | `id` | `by-subject` → `subjectId`；`by-updated` → `updatedAt` | 知识点 |
| `mistakes` | `id` | `by-created` → `createdAt`；`by-subject` → `subjectId` | 错题 |
| `settings` | `key` | 无 | 唯一一条设置记录，`key` 固定为 `'app'` |
| `meta` | `key` | 无 | 本机缓存归属（`local-owner`）等元信息 |

> [!tip] 主键 vs 索引
> 主键唯一标识一条记录；索引是为了按某个字段查询/排序更快，允许重复值。当前很多读取用 `getAll()` 后在 JS 里 `sort`，索引也为后续按学科/日期查询留好了空间。

## 3. 常用读写函数模式

`db.ts` 把 IndexedDB 操作封装成简洁函数，组件和 AppStore 不需要直接写 IDB 事务。

### 3.1 读取并排序

```ts
export async function loadExams(): Promise<Exam[]> {
  const db = await getDb();
  const exams = await db.getAll('exams');
  return exams.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}
```

- `getAll` 返回表里全部记录。
- 日期是 ISO 字符串，按字典序比较即可排序。
- 排序返回新数组，避免直接修改原始结果（虽然 IDB 返回的已经是副本）。

### 3.2 新增/更新：`put`

```ts
export async function saveExam(exam: Exam): Promise<void> {
  const db = await getDb();
  await db.put('exams', exam);
}

export async function saveKnowledgePoint(point: KnowledgePoint): Promise<void> {
  const db = await getDb();
  await db.put('knowledge', point);
}
```

`put` 的语义是“有相同主键就替换，没有就插入”，所以新增和编辑共用同一个函数。

### 3.3 删除，以及联动修改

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

删除考试时，原本挂在该考试下的资料不会被删除，只是把 `examId` 置空，避免资料丢失。

### 3.4 批量事务：要么都成功，要么都失败

`clearResolvedMistakes` 用了一个事务批量删除已掌握的错题：

```ts
export async function clearResolvedMistakes(): Promise<void> {
  const db = await getDb();
  const mistakes = await db.getAll('mistakes');
  const tx = db.transaction('mistakes', 'readwrite');
  for (const mistake of mistakes) {
    if (mistake.resolved) await tx.store.delete(mistake.id);
  }
  await tx.done;
}
```

事务的意义：把多个操作作为整体提交；中途失败不会留下“删了一半”的中间状态。

### 3.5 清空所有业务数据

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

注意它没有清空 `meta` 表，因为随后会写入新的 `local-owner`。

## 4. 两种“整库替换”事务

### 4.1 `replaceBackup`：导入本地 JSON 备份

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
  // 清空这五张表，再逐条 put
  // ...
  await tx.done;
}
```

它不碰 `materials` 表：JSON 备份不含资料文件本体，导入时保留现有资料。

### 4.2 `replaceCloudData`：用云端快照整体替换

```ts
export async function replaceCloudData(
  exams: Exam[],
  materials: Material[],
  messages: ChatMessage[],
  settings: Settings,
  knowledge: KnowledgePoint[],
  mistakes: StudyMistake[],
): Promise<void> {
  // 事务包含 exams、materials、messages、knowledge、mistakes、settings 六张表
  // 全部 clear 后逐条 put，最后 await tx.done
}
```

从云端恢复时，快照元数据和下载下来的文件 Blob 已合并成完整 `Material[]`，所以会在一个事务里替换资料表。

> [!note] 为什么要把整库替换放进一个事务？
> 如果先清空再逐条写，中途刷新页面或报错可能留下空库或半份数据。事务保证要么旧数据仍完整，要么新数据整体生效。

## 5. `meta` 表与账号隔离

`meta` 表很简单，但作用关键：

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

登录后 `AppStore.prepareLocalDataForUser(userId)`：

- 如果 `local-owner` 存在且不等于当前用户：调用 `clearAllData()` 清空本地数据并重置界面，防止上一个账号的考试/资料被新账号看到。
- 如果相同，继续用缓存。
- 如果没有（旧版升级），直接记录当前用户，保留升级前本地数据并在之后与云端比较。

> [!warning] 注意“退出登录”与“换账号”的区别
> 退出登录只清除会话并回到登录页，不删除本机缓存；同一账号再登录可以沿用。只有检测到不同账号登录才清空旧账号缓存。

## 6. 存储容量与 `Blob`

`db.ts` 末尾提供：

```ts
export async function estimateStorage(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false };
  const estimate = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
}
```

设置页可以据此展示存储使用情况。`Material.blob` 存的是真实二进制，上传大文件或很多 PDF 会占用浏览器配额；如果浏览器处于隐私模式或存储空间不足，写入可能失败。

## 7. 用开发者工具查看

1. 打开应用并登录。
2. F12 → **Application（应用）** → Storage → **IndexedDB** → `mileen-db`。
3. 展开 `exams`、`knowledge`、`materials` 等表查看记录；`materials` 里能看到 `blob` 类型。
4. 修改一项数据后刷新表视图，确认已持久化。

> [!warning] 清理浏览器站点数据会删除本地缓存
> 如果已经同步到云端，清除站点数据后重新登录可以从云端恢复数据快照和资料文件；如果还没同步过，未上传的修改会丢失。

## 8. 动手练习与自测

> [!example] 练习 1：预测删除考试后的资料状态
> 一场考试 `exam-1` 下挂了两份资料。删除 `exam-1` 后，在 IndexedDB 里这两份资料会怎样？前端 `deleteExam` 还做了什么？

> [!success]- 参考答案
> `removeExam` 会把这两份资料的 `examId` 改为 `null`，资料本身保留。`AppStore.deleteExam` 同时更新内存中的 `exams` 和 `materials` 状态、必要时更新 `selectedExamId`、提示并回到首页，随后自动同步快照。

> [!example] 练习 2：为什么 `settings` 表主键是 `key` 而不是 `id`？
> 因为整个应用只保存一份设置，记录形如 `{ key: 'app', themeMode, learningMode, ... }`；用固定字符串 `'app'` 作为主键，`put` 就可以直接覆盖更新唯一设置。

> [!question]- 为什么知识库表要有 `by-subject` 索引，但目前 `loadKnowledge` 却不用它？
> 当前数据量通常不大，`getAll` 后内存排序实现简单；索引为将来按学科查询或大数据量优化预留了可能，不影响正确性。

## 9. 相关笔记

- [[核心-状态管理与数据流]]
- [[核心-云同步与冲突处理]]
- [[核心-备份导入导出]]
- [[核心-学习资料与文件处理]]

返回 [[学习地图]]。

#MiLearn #前端 #IndexedDB
