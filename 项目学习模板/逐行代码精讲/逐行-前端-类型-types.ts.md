---
title: 逐行代码精讲 - src/types.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - types.ts 逐行
---

# 逐行代码精讲 - src/types.ts

> [!abstract] 本篇目标
> 把 `src/types.ts` 的每一行都讲清楚：这是 MiLearn 前端的**TypeScript 类型定义中心**，定义了考试、知识点、资料、设置、对话、路由等所有核心数据结构。理解这些类型，就等于理解了项目的数据模型。

## 1. 文件定位

路径：`src/types.ts`

共 221 行。没有运行时代码，只有 `export type`、`export interface`、`export type` 联合类型。其他所有 `.ts` / `.tsx` 文件都会从这里导入类型。

> [!tip] 单一类型源：MiLearn 的数据结构在这里统一定义，前端状态管理（AppStore）、本地数据库（db.ts）、云端快照（backup.ts）都严格遵守这些类型。

## 2. 完整源码与逐行讲解

### 第 1～10 行：学科 ID 联合类型

```ts
export type SubjectId =
  | 'chinese'
  | 'math'
  | 'english'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'history'
  | 'geography'
  | 'politics';
```

**逐行解释**：
- **第 1 行**：`export type SubjectId` 导出一个联合类型别名。
- **第 2～10 行**：`SubjectId` 只能是 9 个学科 ID 之一。这是“单一事实来源”——如果要增加或删除学科，需要同时改这里、`constants.ts` 的 `SUBJECTS`、后端 `lib.php` 的 `LIBRARY_SUBJECTS`。

---

### 第 12 行：核心科目 ID 子类型

```ts
export type CoreSubjectId = 'chinese' | 'math' | 'english';
```

**作用**：语文、数学、英语三个核心必考科目的子类型，用于需要“仅限核心科目”的场景。

---

### 第 14～15 行：考试模式联合类型

```ts
export type ExamStage = 'junior1' | 'junior2' | 'junior3' | 'senior';
```

**作用**：四种考试模式：初一、初二、初三、高中。

---

### 第 17～30 行：SubjectScore 单科成绩接口

```ts
export interface SubjectScore {
  /** 得分 */
  score: number | null;
  /** 满分 */
  fullScore: number;
  /** 年级均分 */
  gradeAverage?: number | null;
  /** 年级最高分 */
  highest?: number | null;
  /** 班级排名 */
  classRank?: number | null;
  /** 年级排名 */
  gradeRank?: number | null;
}
```

**逐行解释**：
- **第 17 行**：`export interface SubjectScore` 单个学科的成绩数据。
- **第 18～19 行**：`score` 得分（可为 null，表示未填），`fullScore` 满分（必填）。
- **第 21～22 行**：`gradeAverage` 年级均分、`highest` 年级最高分，都是可选且可为 null。
- **第 24～25 行**：`classRank` 班级排名、`gradeRank` 年级排名，可选可为 null。
- 注释（`/** … */`）是 TypeScript 的 JSDoc 文档，在编辑器悬停时显示。

---

### 第 32～45 行：Exam 考试接口

```ts
export interface Exam {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  /** 考试模式；旧数据没有该字段时按科目自动推断 */
  stage?: ExamStage;
  subjects: Partial<Record<SubjectId, SubjectScore>>;
  classRank?: number | null;
  gradeRank?: number | null;
  notes?: string;
  favorite?: boolean;
}
```

**逐行解释**：
- **第 32 行**：`export interface Exam` 一场考试的完整数据结构。
- **第 33～35 行**：`id` 唯一标识，`name` 考试名称（如“期中考试”），`date` 考试日期（YYYY-MM-DD 格式）。
- **第 36～37 行**：`createdAt` 创建时间、`updatedAt` 更新时间（ISO 字符串）。
- **第 39～40 行**：`stage?` 考试模式，可选（旧数据可能没有）。`subjects` 各科成绩，类型是 `Partial<Record<SubjectId, SubjectScore>>`，表示只包含部分学科的成绩记录。
- **第 42～43 行**：`classRank?`、`gradeRank?` 整场考试的班级/年级排名。
- **第 44 行**：`notes?` 备注。
- **第 45 行**：`favorite?` 是否收藏。

---

### 第 47 行：MaterialCategory 资料分类类型

```ts
export type MaterialCategory = 'paper' | 'standard' | 'grading' | 'study';
```

**作用**：4 种资料分类，对应 `constants.ts` 的 `MATERIAL_CATEGORIES`。

---

### 第 49～63 行：Material 资料接口

```ts
export interface Material {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: MaterialCategory;
  examId?: string | null;
  notes?: string;
  createdAt: string;
  favorite?: boolean;
  blob: Blob;
  /** Text extracted locally for search and AI context (text files, PDFs). */
  text?: string;
  extractionStatus?: 'none' | 'ok' | 'failed';
}
```

**逐行解释**：
- **第 49 行**：`export interface Material` 一份上传资料的完整数据。
- **第 50～54 行**：`id`、`name`、`mimeType`（MIME 类型）、`size`（字节大小）、`category`（分类）。
- **第 56 行**：`examId?` 关联的考试 ID（可为 null，表示未关联具体考试）。
- **第 57 行**：`notes?` 备注。
- **第 58 行**：`createdAt` 创建时间。
- **第 59 行**：`favorite?` 是否收藏。
- **第 60 行**：`blob: Blob` 浏览器中的文件二进制对象，**只在本地 IndexedDB 中保存，不会上传到云端 JSON 快照**（云端只保存元数据，文件本体单独通过 `/api/files` 上传）。
- **第 62～63 行**：`text?` 本地提取的可读文本（用于搜索和 AI 上下文），`extractionStatus?` 提取状态（none/ok/failed）。

---

### 第 65 行：ChatRole 对话角色

```ts
export type ChatRole = 'user' | 'assistant';
```

**作用**：对话消息的发送方，用户或助手。

---

### 第 67～71 行：ChatAttachment 对话附件

```ts
export interface ChatAttachment {
  materialId: string;
  name: string;
  mimeType: string;
}
```

**作用**：Zomi 对话中附带的资料文件引用。

---

### 第 73～83 行：ChatMessage 对话消息

```ts
export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  attachments?: ChatAttachment[];
  engine?: 'local' | 'online';
  error?: boolean;
  /** 消息所属学习模式；旧消息没有该字段时视为考试分析模式。 */
  mode?: LearningMode;
}
```

**逐行解释**：
- **第 73 行**：`export interface ChatMessage` 一条对话消息。
- **第 74～77 行**：`id`、`role`（用户/助手）、`content` 内容、`createdAt` 时间。
- **第 78 行**：`attachments?` 附带的资料文件。
- **第 79 行**：`engine?` 生成引擎（本地 `local` 或在线 `online`）。
- **第 80 行**：`error?` 是否为错误消息（AI 调用失败时显示）。
- **第 82～83 行**：`mode?` 消息所属学习模式，旧消息没有此字段时默认视为考试分析模式。

---

### 第 85～87 行：主题与模式类型

```ts
export type ThemeMode = 'system' | 'light' | 'dark';
export type VisualTheme = 'default' | 'cyberpunk' | 'steampunk';
export type LearningMode = 'exam' | 'study';
```

**逐行解释**：
- `ThemeMode`：明暗模式（跟随系统/浅色/深色）。
- `VisualTheme`：视觉主题（默认/赛博朋克/蒸汽朋克）。
- `LearningMode`：学习模式（考试分析/辅助学习）。

---

### 第 89～103 行：Settings 应用设置接口

```ts
export interface Settings {
  key: 'app';
  themeMode: ThemeMode;
  visualTheme: VisualTheme;
  learningMode: LearningMode;
  studentName: string;
  className: string;
  gradeName: string;
  schoolName: string;
  selectedExamId: string | null;
  aiEnabled: boolean;
  aiEndpoint: string;
  aiApiKey: string;
  aiModel: string;
}
```

**逐行解释**：
- **第 89 行**：`export interface Settings` 应用全局设置，保存在 IndexedDB 的 `settings` 表，主键固定为 `'app'`。
- **第 90 行**：`key: 'app'` 字面量类型，固定值。
- **第 91～93 行**：`themeMode`、`visualTheme`、`learningMode` 界面与模式设置。
- **第 94～97 行**：`studentName`、`className`、`gradeName`、`schoolName` 学生个人信息，用于 Zomi 系统 Prompt 中展示。
- **第 98 行**：`selectedExamId: string | null` 当前选中的考试 ID。
- **第 99～102 行**：`aiEnabled`、`aiEndpoint`、`aiApiKey`、`aiModel` AI 相关设置。`aiApiKey` 仅保存在本地，不会上传云端或备份。

---

### 第 105 行：KnowledgeSource 知识点来源

```ts
export type KnowledgeSource = 'manual' | 'photo' | 'import' | 'library';
```

**作用**：知识点的录入方式：手动录入、拍照整理、导入 Markdown、从精选知识库加入。

---

### 第 107～122 行：KnowledgePoint 知识点接口

```ts
export interface KnowledgePoint {
  id: string;
  subjectId: SubjectId;
  title: string;
  /** Markdown 原文，同时作为导出 .md 的内容。 */
  content: string;
  source: KnowledgeSource;
  createdAt: string;
  updatedAt: string;
  favorite?: boolean;
  /** 用户主动允许收入服务器精选知识库。 */
  shared?: boolean;
  sharedAt?: string;
  /** 从精选知识库加入时保留的原作者署名。 */
  authorName?: string;
}
```

**逐行解释**：
- **第 107 行**：`export interface KnowledgePoint` 一条知识点。
- **第 108～112 行**：`id`、`subjectId`（所属学科）、`title` 标题、`content` Markdown 原文（同时是导出 .md 的内容）、`source` 来源。
- **第 113～114 行**：`createdAt`、`updatedAt` 时间。
- **第 115 行**：`favorite?` 是否收藏。
- **第 117～119 行**：`shared?` 是否主动分享到精选知识库、`sharedAt?` 分享时间。
- **第 121～122 行**：`authorName?` 从精选库加入时保留的原作者署名。

---

### 第 124～131 行：KnowledgeDraft 知识点草稿

```ts
export interface KnowledgeDraft {
  subjectId?: SubjectId;
  title?: string;
  content?: string;
  source?: KnowledgeSource;
  shared?: boolean;
  authorName?: string;
}
```

**作用**：新建/编辑知识点时的临时草稿，所有字段可选，用于弹层表单的受控状态。

---

### 第 133 行：MistakeSource 错题来源

```ts
export type MistakeSource = 'quiz' | 'photo';
```

**作用**：错题来源：抽问答错（quiz）或拍照解析（photo）。

---

### 第 135～148 行：StudyMistake 错题接口

```ts
export interface StudyMistake {
  id: string;
  subjectId: SubjectId;
  knowledgePointId?: string | null;
  knowledgeTitle?: string;
  question: string;
  answer: string;
  userAnswer?: string;
  explanation?: string;
  source: MistakeSource;
  resolved: boolean;
  createdAt: string;
  updatedAt: string;
}
```

**逐行解释**：
- **第 135 行**：`export interface StudyMistake` 一条错题记录。
- **第 136～137 行**：`id`、`subjectId` 所属学科。
- **第 138～139 行**：`knowledgePointId?` 关联的知识点 ID（可为 null）、`knowledgeTitle?` 知识点标题（冗余存储，方便展示）。
- **第 140～141 行**：`question` 题目、`answer` 参考答案。
- **第 142 行**：`userAnswer?` 用户的回答（用于自评）。
- **第 143 行**：`explanation?` 解析。
- **第 144 行**：`source` 来源（抽问或拍照）。
- **第 145 行**：`resolved` 是否已掌握（布尔值，必填）。
- **第 146～147 行**：`createdAt`、`updatedAt` 时间。

---

### 第 150～158 行：QuizQuestion 抽问题目

```ts
export interface QuizQuestion {
  id: string;
  knowledgePointId: string;
  knowledgeTitle: string;
  subjectId: SubjectId;
  prompt: string;
  answer: string;
  explanation?: string;
}
```

**作用**：Zomi 生成的抽问题目，包含问题、答案、关联的知识点 ID。

---

### 第 160 行：StudyCaptureKind 捕获类型

```ts
export type StudyCaptureKind = 'knowledge' | 'question';
```

**作用**：拍照捕弹层的模式：整理知识点（knowledge）或解析题目（question）。

---

### 第 162～173 行：RouteName 与 Route 路由类型

```ts
export type RouteName =
  | 'home'
  | 'analysis'
  | 'knowledge'
  | 'review'
  | 'mistakes'
  | 'materials'
  | 'favorites'
  | 'search'
  | 'themes'
  | 'settings'
  | 'exam';

export interface Route {
  name: RouteName;
  id?: string;
}
```

**逐行解释**：
- **第 162～172 行**：`RouteName` 所有合法路由名称的联合类型（11 个）。
- **第 173～175 行**：`Route` 路由对象，包含 `name` 和可选的 `id`（用于考试详情页 `/exam/:id`）。

---

### 第 175～195 行：SubjectComparison 与 ExamAnalysis 分析结果

```ts
export interface SubjectComparison {
  id: SubjectId;
  name: string;
  score: number;
  fullScore: number;
  rate: number;
  gradeAverage: number | null;
  highest: number | null;
  deltaAvg: number | null; // in raw points
  deltaAvgRate: number | null; // 0..1
  classRank: number | null;
  gradeRank: number | null;
  previousRate: number | null;
  rateTrend: number | null;
  hasMetrics: boolean;
}

export interface ExamAnalysis {
  exam: Exam;
  totalScore: number;
  totalFull: number;
  totalRate: number;
  gradeAverageTotal: number | null;
  highestTotal: number | null;
  deltaAvgTotal: number | null;
  deltaAvgRateTotal: number | null;
  subjects: SubjectComparison[];
  strengths: SubjectComparison[];
  weaknesses: SubjectComparison[];
  previous: Exam | null;
  scoreTrend: number | null; // rate delta vs previous exam
  rankTrend: number | null; // gradeRank improvement (positive = better)
  classRankTrend: number | null;
}
```

**逐行解释**：
- **SubjectComparison**：单科对比分析结果，包含得分、满分、得分率、与年级均分差值、排名、与上次趋势等。
- **ExamAnalysis**：单场考试的完整分析结果，包含总分、总满分、总得分率、各科对比、优势/薄弱学科、上一场考试、趋势等。由 `src/lib/analysis.ts` 的 `analyzeExam` 函数生成。

---

### 第 197～220 行：ZomiAttachmentInput AI 附件输入

```ts
export interface ZomiAttachmentInput {
  materialId?: string;
  file?: File;
  name: string;
  mimeType: string;
  category?: MaterialCategory;
}
```

**作用**：发送给 Zomi AI 时的附件输入，可以是已上传的资料 ID，也可以是新选择的 File 对象。

---

## 3. 类型关系图

```mermaid
classDiagram
    class SubjectScore {
        <<interface>>
        score: number | null
        fullScore: number
        gradeAverage?: number | null
        classRank?: number | null
        gradeRank?: number | null
    }
    class Exam {
        <<interface>>
        id: string
        name: string
        date: string
        subjects: Partial<Record<SubjectId, SubjectScore>>
        stage?: ExamStage
    }
    class Material {
        <<interface>>
        id: string
        name: string
        blob: Blob
        text?: string
    }
    class KnowledgePoint {
        <<interface>>
        id: string
        title: string
        content: string
        shared?: boolean
    }
    class StudyMistake {
        <<interface>>
        question: string
        answer: string
        resolved: boolean
    }
    class ChatMessage {
        <<interface>>
        role: ChatRole
        content: string
        mode?: LearningMode
    }
    class Settings {
        <<interface>>
        key: 'app'
        aiApiKey: string
        learningMode: LearningMode
    }
    Exam --> SubjectScore : contains
    Material --> Exam : examId?
    KnowledgePoint --> SubjectId : subjectId
    StudyMistake --> SubjectId : subjectId
```

---

## 4. 动手练习

> [!example] 练习 1：为 Exam 增加“总评”字段
> 在 `Exam` 接口中添加：
> ```ts
> comment?: string;
> ```
> 然后搜索全项目中 `Exam` 类型的使用位置，特别是 `src/lib/backup.ts` 的 `normalizeExamArray` 和 `src/store/AppStore.tsx` 的 `addExam`，确认新字段是否需要在备份/恢复逻辑中处理。
>
> [!success]- 预期结果
> TypeScript 不会强制要求处理可选字段，但为了数据完整性，建议在 `backup.ts` 的规范化函数中添加对 `comment` 的处理。

> [!question]- 为什么 `Material.blob` 不会被包含在云端快照中？
> 因为 `Blob` 是浏览器运行时对象，不能序列化为 JSON。云端快照使用 `CloudMaterial = Omit<Material, 'blob'>`（见 `backup.ts`），文件本体通过 `/api/files` 接口单独上传。

## 5. 相关笔记

- [[逐行-前端-常量-constants.ts]]：上一步，了解这里导入的类型如何被常量使用。
- [[逐行-前端-核心库-backup.ts]]：了解云端快照如何基于这些类型序列化。
- [[逐行-前端-核心库-db.ts]]：了解 IndexedDB 如何基于这些类型存储数据。
- [[核心-考试分析与成绩模型]]：了解 `ExamAnalysis` 如何计算。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #types.ts