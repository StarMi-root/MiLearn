---
title: 逐行代码精讲 - src/lib/backup.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - backup.ts 逐行
---

# 逐行代码精讲 - src/lib/backup.ts

> [!abstract] 本篇目标
> 把 `src/lib/backup.ts` 的每一行都讲清楚：这是 MiLearn 前端的**数据序列化层**，负责把本地 IndexedDB 数据转换为云端可上传的 JSON 快照，以及把云端/备份 JSON 还原为本地可用的数据。核心函数是 `buildCloudSnapshot`（构建上传快照）和 `parseBackupPayload`（解析恢复快照）。所有序列化都**刻意排除 API Key 和文件 Blob**。

## 1. 文件定位

路径：`src/lib/backup.ts`

共 266 行。主要包含：
- `CloudSnapshot` / `ParsedBackup` / `SnapshotSource` 类型
- `CloudMaterial`（不含 blob 的资料元数据）
- 各类 `normalize*Array` 函数（规范化考试/知识点/错题/消息/资料/设置）
- `parseBackupPayload`：解析导入/云端 JSON
- `buildCloudSnapshot`：构建上传快照
- `snapshotKey`：计算快照稳定键（用于冲突检测）
- `hasLocalData`：判断本地是否有数据

## 2. 完整源码与逐行讲解

### 第 1～17 行：导入与类型定义

```ts
import {
  DEFAULT_SETTINGS,
  normalizeLearningMode,
  normalizeVisualTheme,
} from '../constants';
import type {
  ChatMessage,
  Exam,
  KnowledgePoint,
  Material,
  MaterialCategory,
  Settings,
  StudyMistake,
} from '../types';
import { todayISO } from './format';
import { uid } from './format';

export type CloudMaterial = Omit<Material, 'blob'>;

export interface CloudSnapshot {
  app: 'MiLearn';
  version: number;
  settings: Settings;
  exams: Exam[];
  materials: CloudMaterial[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
}

export interface ParsedBackup {
  settings: Settings;
  exams: Exam[];
  materials: CloudMaterial[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
}

interface SnapshotSource {
  settings: Settings;
  exams: Exam[];
  materials: Material[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
}

const MATERIAL_CATEGORY_IDS: MaterialCategory[] = ['paper', 'standard', 'grading', 'study'];
```

**逐行解释**：
- **第 1～10 行**：导入常量、类型、工具函数（`todayISO` 生成今天日期字符串，`uid` 生成唯一 ID）。
- **第 12 行**：`CloudMaterial = Omit<Material, 'blob'>`：资料元数据类型，去掉 `blob` 字段（Blob 不能序列化为 JSON，云端只传元数据，文件本体单独通过 `/api/files` 上传）。
- **第 14～21 行**：`CloudSnapshot` 云端快照接口：`app: 'MiLearn'` 标记来源，`version: 3` 当前快照版本，包含设置、考试、资料元数据、消息、知识点、错题。
- **第 23～30 行**：`ParsedBackup` 解析后的备份接口，结构和 CloudSnapshot 一样，用于 `parseBackupPayload` 的返回。
- **第 32～37 行**：`SnapshotSource` 内部接口，描述 `buildCloudSnapshot` 的输入源（含完整 `Material`，带 blob）。
- **第 39 行**：`MATERIAL_CATEGORY_IDS` 四种合法资料分类，用于规范化材料分类。

---

### 第 51～65 行：基础辅助函数

```ts
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object');
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function isoValue(value: unknown, fallback = new Date().toISOString()): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}
```

**逐行解释**：
- **`isRecord`**：判断值是否为普通对象（用于校验 JSON 条目）。
- **`asArray`**：把任意值安全转为数组，不是数组则返回空数组（防御性编程，防止后端返回非数组导致崩溃）。
- **`stringValue`**：如果是字符串则返回，否则返回 fallback（默认空字符串）。
- **`isoValue`**：如果是非空字符串则返回，否则返回当前 ISO 时间（用于缺失时间字段时的默认值）。

---

### 第 67～81 行：normalizeExamArray（规范化考试数组）

```ts
function normalizeExamArray(value: unknown): Exam[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(isRecord(entry) && typeof entry.id === 'string' && typeof entry.name === 'string');
    })
    .map((exam) => ({
      ...(exam as unknown as Exam),
      id: String(exam.id),
      name: String(exam.name),
      date: stringValue(exam.date, todayISO()),
      subjects: isRecord(exam.subjects) ? exam.subjects : {},
      createdAt: isoValue(exam.createdAt),
      updatedAt: isoValue(exam.updatedAt, isoValue(exam.createdAt)),
    }));
}
```

**逐行解释**：
- 把原始 JSON 数组转为合法的 `Exam[]`：
  1. `asArray`：不是数组则返回 `[]`。
  2. `filter`：只保留是对象且有 `id`、`name` 字符串字段的条目（剔除脏数据）。
  3. `map`：展开原始对象，强制 `id`、`name` 为字符串；`date` 缺失则用今天；`subjects` 不是对象则置为 `{}`；`createdAt`/`updatedAt` 缺失则用 ISO 时间或回退到 `createdAt`。
- **防御性设计**：后端或备份文件可能因版本差异缺少字段，这里不会抛错，而是用默认值兜底。

---

### 第 83～115 行：normalizeKnowledgeArray（规范化知识点数组）

```ts
function normalizeKnowledgeArray(value: unknown): KnowledgePoint[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.title === 'string' &&
          typeof entry.content === 'string' &&
          typeof entry.subjectId === 'string',
      );
    })
    .map((point) => {
      const source =
        point.source === 'photo' || point.source === 'import' || point.source === 'library'
          ? point.source
          : 'manual';
      return {
        ...(point as unknown as KnowledgePoint),
        id: String(point.id),
        title: String(point.title || '未命名知识点'),
        content: String(point.content || ''),
        source,
        createdAt: isoValue(point.createdAt),
        updatedAt: isoValue(point.updatedAt, isoValue(point.createdAt)),
        shared: point.shared === true || undefined,
        sharedAt: typeof point.sharedAt === 'string' ? point.sharedAt : undefined,
        authorName:
          typeof point.authorName === 'string'
            ? point.authorName.trim().slice(0, 120) || undefined
            : undefined,
      };
    });
}
```

**逐行解释**：
- **filter**：只保留有 `id`、`title`、`content`、`subjectId` 字符串字段的知识点。
- **map**：
  - `source`：如果是 `photo`/`import`/`library` 保留，否则改为 `manual`。
  - `title` 缺失则默认“未命名知识点”。
  - `content` 缺失则默认空字符串。
  - `shared`：只有严格等于 `true` 才保留为 `true`，否则设为 `undefined`（不共享）。
  - `sharedAt`：只有字符串才保留。
  - `authorName`：字符串则 trim 并截断到 120 字符，否则 `undefined`。

---

### 第 117～138 行：normalizeMistakeArray（规范化错题数组）

```ts
function normalizeMistakeArray(value: unknown): StudyMistake[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.question === 'string' &&
          typeof entry.answer === 'string' &&
          typeof entry.subjectId === 'string',
      );
    })
    .map((mistake) => ({
      ...(mistake as unknown as StudyMistake),
      id: String(mistake.id),
      question: String(mistake.question || ''),
      answer: String(mistake.answer || ''),
      source: mistake.source === 'photo' ? 'photo' : 'quiz',
      resolved: Boolean(mistake.resolved),
      createdAt: isoValue(mistake.createdAt),
      updatedAt: isoValue(mistake.updatedAt, isoValue(mistake.createdAt)),
    }));
}
```

- 错题规范化：`source` 只有 `photo` 才保留，否则默认 `quiz`（抽问）；`resolved` 强制布尔值。

---

### 第 140～157 行：normalizeMessages（规范化消息数组）

```ts
function normalizeMessages(value: unknown): ChatMessage[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) &&
          (entry.role === 'user' || entry.role === 'assistant') &&
          typeof entry.content === 'string',
      );
    })
    .map((message) => ({
      ...(message as unknown as ChatMessage),
      id: typeof message.id === 'string' && message.id ? message.id : uid('msg'),
      role: message.role as 'user' | 'assistant',
      content: String(message.content || ''),
      createdAt: isoValue(message.createdAt),
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
```

- 消息规范化：`role` 必须是 `user` 或 `assistant`，`content` 必须是字符串。缺失的 `id` 用 `uid('msg')` 生成。最后按 `createdAt` **升序**排列（对话流按时间先后）。

---

### 第 159～188 行：normalizeMaterialMetadata（规范化资料元数据）

```ts
function normalizeMaterialMetadata(value: unknown): CloudMaterial[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) && typeof entry.id === 'string' && typeof entry.name === 'string',
      );
    })
    .map((material) => {
      const category = MATERIAL_CATEGORY_IDS.includes(material.category as MaterialCategory)
        ? (material.category as MaterialCategory)
        : 'study';
      const extractionStatus =
        material.extractionStatus === 'ok' || material.extractionStatus === 'failed'
          ? material.extractionStatus
          : 'none';
      return {
        id: String(material.id),
        name: String(material.name || '未命名资料'),
        mimeType: stringValue(material.mimeType, 'application/octet-stream'),
        size: Number(material.size || 0),
        category,
        examId: typeof material.examId === 'string' ? material.examId : null,
        notes: typeof material.notes === 'string' ? material.notes : undefined,
        createdAt: isoValue(material.createdAt),
        favorite: Boolean(material.favorite),
        text: typeof material.text === 'string' ? material.text : undefined,
        extractionStatus,
      };
    });
}
```

- 资料元数据规范化：
  - `category` 非法则默认 `'study'`。
  - `extractionStatus` 非法则默认 `'none'`。
  - `examId` 非字符串则 `null`。
  - 注意：这里返回的是 `CloudMaterial`，**不含 `blob`**，因为 Blob 不能序列化。

---

### 第 190～208 行：normalizeSettings（规范化设置）

```ts
function normalizeSettings(value: unknown, currentSettings: Settings, exams: Exam[]): Settings {
  const source = isRecord(value) ? value : {};
  const merged = {
    ...DEFAULT_SETTINGS,
    ...source,
    key: 'app' as const,
    aiApiKey: currentSettings.aiApiKey,
    visualTheme: normalizeVisualTheme(source.visualTheme),
    learningMode: normalizeLearningMode(source.learningMode),
    themeMode: ['system', 'light', 'dark'].includes(String(source.themeMode))
      ? (source.themeMode as Settings['themeMode'])
      : 'system',
  } as Settings;
  if (!exams.some((exam) => exam.id === merged.selectedExamId)) {
    merged.selectedExamId = exams[0]?.id ?? null;
  }
  return merged;
}
```

**逐行解释**：
- **`source`**：如果备份里的 settings 是对象则使用，否则空对象。
- **`merged`**：默认设置 + 备份设置 + 强制 `key: 'app'`。
- **关键：`aiApiKey: currentSettings.aiApiKey`**：从备份/云端恢复时，**不接受外部的 `aiApiKey`**，保留本机当前已有的 API Key。这是为了防止密钥泄露或被误覆盖。
- `visualTheme` 和 `learningMode` 通过规范化函数过滤非法值。
- `themeMode` 必须是 `system`/`light`/`dark` 之一，否则默认 `system`。
- `selectedExamId` 如果指向的考试不存在，则重置为第一个考试 ID 或 `null`。

---

### 第 214～225 行：parseBackupPayload（解析备份负载）

```ts
export function parseBackupPayload(raw: unknown, currentSettings: Settings): ParsedBackup {
  if (!isRecord(raw) || raw.app !== 'MiLearn') {
    throw new Error('这不是有效的 MiLearn 数据文件');
  }
  const exams = normalizeExamArray(raw.exams);
  const knowledge = normalizeKnowledgeArray(raw.knowledge);
  const mistakes = normalizeMistakeArray(raw.mistakes);
  const messages = normalizeMessages(raw.messages);
  const materials = normalizeMaterialMetadata(raw.materials);
  const settings = normalizeSettings(raw.settings, currentSettings, exams);
  return { settings, exams, materials, messages, knowledge, mistakes };
}
```

**逐行解释**：
- **校验**：`raw` 必须是对象且 `raw.app === 'MiLearn'`，否则抛错“这不是有效的 MiLearn 数据文件”，防止导入错误文件。
- 依次调用各类 `normalize*Array` 函数解析考试、知识点、错题、消息、资料。
- `settings` 规范化时传入 `currentSettings`（保留本机 AI Key）和 `exams`（验证 selectedExamId）。
- 返回 `ParsedBackup`，供 AppStore 的 `importData` 和 `applyCloudSnapshot` 使用。

---

### 第 227～238 行：buildCloudSnapshot（构建上传快照）

```ts
export function buildCloudSnapshot(source: SnapshotSource): CloudSnapshot {
  return {
    app: 'MiLearn',
    version: 3,
    settings: { ...source.settings, aiApiKey: '' },
    exams: source.exams,
    materials: source.materials.map(({ blob: _blob, ...metadata }) => metadata),
    messages: source.messages,
    knowledge: source.knowledge,
    mistakes: source.mistakes,
  };
}
```

**逐行解释**：
- 把本地完整数据（含 `Material` 的 `blob`）转换为云端快照：
  - `app: 'MiLearn'` 标记来源。
  - `version: 3` 当前版本。
  - `settings`：展开设置，**强制 `aiApiKey: ''`**，确保 AI 密钥不上传到云端。
  - `materials`：使用解构 `{ blob: _blob, ...metadata }` 去掉每个材料的 `blob` 字段（文件本体单独通过 `/api/files` 上传）。
  - 其他数据直接引用。
- 返回 `CloudSnapshot`，由 AppStore 调用 `cloudApi.write(payload)` 上传。

---

### 第 240～251 行：sortForComparison（递归排序）

```ts
function sortForComparison(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortForComparison);
  if (isRecord(value)) {
    return Object.keys(value)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = sortForComparison(value[key]);
        return result;
      }, {});
  }
  return value;
}
```

- 递归地把数组和对象的键按字母顺序排序，生成确定性的结构。用于 `snapshotKey` 计算快照指纹，避免对象属性顺序不同导致误判为“数据有变化”。

---

### 第 253～256 行：snapshotKey（快照稳定键）

```ts
export function snapshotKey(value: unknown): string {
  return JSON.stringify(sortForComparison(value));
}
```

- 把数据经过 `sortForComparison` 规范化后 `JSON.stringify`，得到一个字符串指纹。两个快照如果指纹相同，说明实质数据一致（忽略属性顺序），可以跳过重复上传。

---

### 第 258～266 行：hasLocalData（判断是否有本地数据）

```ts
export function hasLocalData(source: Omit<SnapshotSource, 'settings'>): boolean {
  return Boolean(
    source.exams.length ||
      source.materials.length ||
      source.messages.length ||
      source.knowledge.length ||
      source.mistakes.length,
  );
}
```

- 检查考试、资料、消息、知识点、错题是否有一个非空。用于 `connectCloud` 中判断本地是否有数据，从而决定是上传本地还是下载云端。

---

## 3. 备份与云端快照的区别

| 特性 | 本地导出备份 (`exportData`) | 云端快照 (`buildCloudSnapshot`) |
|---|---|---|
| `app` 标记 | `'MiLearn'` | `'MiLearn'` |
| `version` | `2` | `3` |
| `settings.aiApiKey` | `''`（置空） | `''`（置空） |
| `materials` | 不包含（note 说明） | 包含元数据，不含 blob |
| `blob` | 不包含 | 不包含 |
| 用途 | 用户手动导出/导入 | 自动云同步 `PUT /api/data` |

> [!warning] AI Key 永远不上传：`buildCloudSnapshot` 和 `exportData` 都把 `aiApiKey` 强制置空。从云端/备份恢复时，`normalizeSettings` 保留 `currentSettings.aiApiKey`，不会被外部文件覆盖。

---

## 4. 动手练习

> [!example] 练习 1：检查备份文件结构
> 在设置页点击“导出备份”，保存 JSON 文件，用文本编辑器打开。检查：
> 1. `app` 字段是否为 `'MiLearn'`；
> 2. `settings.aiApiKey` 是否为 `''`；
> 3. `materials` 数组里每个对象是否**没有** `blob` 字段；
> 4. `version` 是 `2`。
>
> [!success]- 预期结果
> 符合上述所有条件，证明备份不含密钥和文件本体。

> [!question]- `snapshotKey` 为什么要对对象键排序？
> JavaScript 对象属性顺序在不同环境下可能不同，直接 `JSON.stringify` 可能因为键顺序不同而得到不同字符串，导致“数据其实一样但指纹不同”，触发不必要的重复上传或冲突判断。`sortForComparison` 保证指纹只与数据内容相关，与键顺序无关。

---

## 5. 相关笔记

- [[逐行-前端-核心库-db.ts]]：`replaceBackup` / `replaceCloudData` 是把解析后数据写入 IndexedDB 的底层函数。
- [[逐行-前端-状态管理-AppStore.tsx]]：`importData`、`exportData`、`applyCloudSnapshot`、`uploadOnce` 调用 backup.ts 的函数。
- [[核心-备份导入导出]]：JSON 备份与云端快照的业务差异。
- [[核心-云同步与冲突处理]]：快照键如何用于冲突检测。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #backup.ts #序列化