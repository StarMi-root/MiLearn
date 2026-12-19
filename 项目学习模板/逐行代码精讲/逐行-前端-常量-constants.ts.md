---
title: 逐行代码精讲 - src/constants.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - constants.ts 逐行
---

# 逐行代码精讲 - src/constants.ts

> [!abstract] 本篇目标
> 把 `src/constants.ts` 的每一行都讲清楚：这是 MiLearn 的**常量与元数据中心**，定义了学科、考试模式、资料分类、导航项、视觉主题、AI 预设、默认设置等项目全局使用的“不可变”数据。

## 1. 文件定位

路径：`src/constants.ts`

共 357 行。不是普通的 `const` 堆砌，而是把“配置数据”与“辅助函数”混合在一起，供前端各模块引用。修改这里（比如增加一个学科、改一个默认满分）通常不需要动业务逻辑。

## 2. 完整源码分段与逐行讲解

### 第 1～10 行：导入类型与定义学科元数据接口

```ts
import type {
  Exam,
  ExamStage,
  LearningMode,
  MaterialCategory,
  RouteName,
  Settings,
  SubjectId,
  VisualTheme,
} from './types';

export interface SubjectMeta {
  id: SubjectId;
  name: string;
  short: string;
  icon: string;
  defaultFull: number;
  core: boolean;
}
```

**逐行解释**：
- **第 1～8 行**：`import type { … } from './types';` 仅导入类型，编译后会被删除，不产生运行时开销。导入的类型包括 `Exam`、`ExamStage`、`LearningMode`、`MaterialCategory`、`RouteName`、`Settings`、`SubjectId`、`VisualTheme`，都定义在 `src/types.ts`。
- **第 9 行**：`export interface SubjectMeta` 导出一个接口，描述单个学科的元信息。
- **第 10～15 行**：接口字段：
  - `id`：学科 ID（如 `'chinese'`）。
  - `name`：中文名称（如 `'语文'`）。
  - `short`：短名（如 `'语'`，用于空间紧张处）。
  - `icon`：Material 图标名。
  - `defaultFull`：默认满分（高中 150，初中 100/90）。
  - `core`：是否为必考核心科目（语数英为 true，其余 false）。

---

### 第 21～31 行：学科列表 SUBJECTS

```ts
export const SUBJECTS: SubjectMeta[] = [
  { id: 'chinese', name: '语文', short: '语', icon: 'menu_book', defaultFull: 150, core: true },
  { id: 'math', name: '数学', short: '数', icon: 'calculate', defaultFull: 150, core: true },
  { id: 'english', name: '英语', short: '英', icon: 'translate', defaultFull: 150, core: true },
  { id: 'physics', name: '物理', short: '物', icon: 'science', defaultFull: 100, core: false },
  { id: 'chemistry', name: '化学', short: '化', icon: 'experiment', defaultFull: 100, core: false },
  { id: 'biology', name: '生物', short: '生', icon: 'genetics', defaultFull: 100, core: false },
  { id: 'history', name: '历史', short: '史', icon: 'history_edu', defaultFull: 100, core: false },
  { id: 'geography', name: '地理', short: '地', icon: 'public', defaultFull: 100, core: false },
  { id: 'politics', name: '政治', short: '政', icon: 'account_balance', defaultFull: 100, core: false },
];
```

**逐行解释**：
- **第 21 行**：`export const SUBJECTS: SubjectMeta[]` 导出学科元数据数组，类型为 `SubjectMeta` 数组。
- **第 22～30 行**：9 个学科对象，每个对象包含 id、名称、短名、图标、默认满分、是否核心科目。
  - 语文、数学、英语：默认满分 150，核心科目。
  - 物理、化学、生物、历史、地理、政治：默认满分 100，非核心科目。

**注意**：这里写死的 defaultFull 只是“默认值”。用户在实际录入考试时可以修改每科满分（例如某次物理考试满分 120），考试对象里的 `fullScore` 才是实际使用的值。

---

### 第 33～34 行：核心科目与非核心科目

```ts
export const CORE_SUBJECTS = SUBJECTS.filter((s) => s.core);
export const OPTIONAL_SUBJECTS = SUBJECTS.filter((s) => !s.core);
```

**逐行解释**：
- **第 33 行**：`CORE_SUBJECTS` 从 SUBJECTS 过滤出 `core === true` 的学科（语文、数学、英语），用于需要“必填科目”的场景。
- **第 34 行**：`OPTIONAL_SUBJECTS` 过滤出 `core === false` 的学科（其余 6 科），用于可选科目管理。

---

### 第 36～38 行：subjectMeta 辅助函数

```ts
export function subjectMeta(id: SubjectId): SubjectMeta {
  return SUBJECTS.find((s) => s.id === id) ?? SUBJECTS[0];
}
```

**逐行解释**：
- **第 36 行**：`export function subjectMeta(id: SubjectId): SubjectMeta` 接收学科 ID，返回该学科的元数据。
- **第 37 行**：`SUBJECTS.find((s) => s.id === id)` 在数组中查找匹配的学科。
- `?? SUBJECTS[0]`：如果找不到（例如非法 ID），返回第一个学科（语文）作为 fallback，避免返回 `undefined` 导致后续属性访问报错。

---

### 第 40～49 行：考试模式元数据接口

```ts
export interface ExamStageMeta {
  id: ExamStage;
  label: string;
  short: string;
  hint: string;
  description: string;
  fullScores: Partial<Record<SubjectId, number>>;
  subjectIds: SubjectId[];
}
```

**逐行解释**：
- **第 40 行**：`export interface ExamStageMeta` 考试模式元数据接口。
- **第 41 行**：`id`：模式 ID，如 `'junior1'`、`'senior'`。
- **第 42 行**：`label`：显示名称，如 `'初一'`、`'高中'`。
- **第 43 行**：`short`：短名，如 `'初1'`、`'高'`。
- **第 44 行**：`hint`：简短提示，如 `'7 科 · 语数英 100'`。
- **第 45 行**：`description`：详细说明。
- **第 46 行**：`fullScores`：该模式下各科默认满分，类型是 `Partial<Record<SubjectId, number>>`，表示可能只包含部分学科。
- **第 47 行**：`subjectIds`：该模式包含的学科 ID 数组，由 `fullScores` 的键推导。

---

### 第 51～59 行：初中各年级默认满分

```ts
const JUNIOR_FULLS: Partial<Record<SubjectId, number>> = {
  chinese: 100,
  math: 100,
  english: 100,
  biology: 90,
  history: 100,
  geography: 100,
  politics: 100,
};

const JUNIOR2_FULLS: Partial<Record<SubjectId, number>> = {
  ...JUNIOR_FULLS,
  physics: 90,
};

const JUNIOR3_FULLS: Partial<Record<SubjectId, number>> = {
  ...JUNIOR2_FULLS,
  chemistry: 90,
};
```

**逐行解释**：
- **第 51～59 行**：`JUNIOR_FULLS` 初一默认满分：语数英地历政各 100，生物 90（共 7 科 690 分）。不包含物理、化学。
- **第 61～64 行**：`JUNIOR2_FULLS` 初二 = 初一 + 物理 90（共 8 科 780 分）。使用展开运算符 `...JUNIOR_FULLS` 复用初一配置。
- **第 66～69 行**：`JUNIOR3_FULLS` 初三 = 初二 + 化学 90（共 9 科 870 分）。

**注意**：这三个常量用 `const` 且未导出，仅在本文件内使用。

---

### 第 71～81 行：高中默认满分

```ts
const SENIOR_FULLS: Record<SubjectId, number> = {
  chinese: 150,
  math: 150,
  english: 150,
  physics: 100,
  chemistry: 100,
  biology: 100,
  history: 100,
  geography: 100,
  politics: 100,
};
```

**逐行解释**：
- `SENIOR_FULLS` 高中默认满分：语数英 150，其余 100（共 9 科 1050 分）。类型是 `Record<SubjectId, number>`（全部学科都有值，不是 Partial）。

---

### 第 83～102 行：stageMeta 工厂函数

```ts
function stageMeta(
  id: ExamStage,
  label: string,
  short: string,
  hint: string,
  description: string,
  fullScores: Partial<Record<SubjectId, number>>,
): ExamStageMeta {
  return {
    id,
    label,
    short,
    hint,
    description,
    fullScores,
    subjectIds: SUBJECTS.filter((subject) => fullScores[subject.id] != null).map(
      (subject) => subject.id,
    ),
  };
}
```

**逐行解释**：
- **第 83～90 行**：`stageMeta` 工厂函数，接收模式的所有属性，返回 `ExamStageMeta` 对象。
- **第 91～101 行**：构造返回对象：
  - `subjectIds`：遍历所有学科，保留那些在 `fullScores` 中有定义（`!= null`）的学科 ID。
  - 例如 `JUNIOR_FULLS` 没有 `physics` 和 `chemistry`，所以初一的 `subjectIds` 只有 7 个。

**注意**：这是内部函数（未 `export`），仅用于本文件构建 `EXAM_STAGES`。

---

### 第 104～137 行：EXAM_STAGES 考试模式列表

```ts
export const EXAM_STAGES: ExamStageMeta[] = [
  stageMeta(
    'junior1',
    '初一',
    '初1',
    '7 科 · 语数英 100',
    '语文、数学、英语、地理、历史、政治各 100 分；生物 90 分。',
    JUNIOR_FULLS,
  ),
  stageMeta(
    'junior2',
    '初二',
    '初2',
    '8 科 · 增加物理',
    '在初一基础上增加物理 90 分；其他科目分值不变。',
    JUNIOR2_FULLS,
  ),
  stageMeta(
    'junior3',
    '初三',
    '初3',
    '9 科 · 增加化学',
    '在初二基础上增加化学 90 分；其他科目分值不变。',
    JUNIOR3_FULLS,
  ),
  stageMeta(
    'senior',
    '高中',
    '高',
    '9 科 · 语数英 150',
    '语文、数学、英语各 150 分；物理、化学、生物、历史、地理、政治各 100 分，未选科目可移除。',
    SENIOR_FULLS,
  ),
];
```

**逐行解释**：
- **第 104 行**：`export const EXAM_STAGES: ExamStageMeta[]` 导出四种考试模式的元数据数组。
- **第 105～112 行**：初一模式，7 科，共 690 分。
- **第 113～120 行**：初二模式，8 科，共 780 分。
- **第 121～128 行**：初三模式，9 科，共 870 分。
- **第 129～137 行**：高中模式，9 科，共 1050 分。

---

### 第 139 行：默认考试模式

```ts
export const DEFAULT_EXAM_STAGE: ExamStage = 'junior1';
```

**作用**：新用户或旧数据没有模式字段时，默认使用初一模式。

---

### 第 141～143 行：examStageMeta 查找函数

```ts
export function examStageMeta(id: ExamStage | null | undefined): ExamStageMeta {
  return EXAM_STAGES.find((stage) => stage.id === id) ?? EXAM_STAGES[0];
}
```

**逐行解释**：
- 接收可能为 null/undefined 的模式 ID，找到对应元数据，找不到则返回第一个（初一）作为 fallback。

---

### 第 145～147 行：isExamStage 类型守卫

```ts
export function isExamStage(value: unknown): value is ExamStage {
  return EXAM_STAGES.some((stage) => stage.id === value);
}
```

**逐行解释**：
- TypeScript 类型守卫函数。如果 `value` 是四个合法模式之一，返回 true 并将 `value` 缩窄为 `ExamStage` 类型；否则返回 false。
- 用于运行时检查后端返回或本地缓存的 `stage` 字段是否合法。

---

### 第 149～151 行：stageFullScore 获取单科满分

```ts
export function stageFullScore(stage: ExamStage | null | undefined, subjectId: SubjectId): number {
  return examStageMeta(stage).fullScores[subjectId] ?? subjectMeta(subjectId).defaultFull;
}
```

**逐行解释**：
- 获取指定模式下指定学科的满分。
- 优先用 `examStageMeta(stage).fullScores[subjectId]`（该模式下的配置）。
- 如果该模式没定义这科（如初一没有物理），则退回到 `subjectMeta(subjectId).defaultFull`（学科的默认满分，通常 100 或 150）。

---

### 第 153～155 行：stageSubjectIds 获取模式包含的学科

```ts
export function stageSubjectIds(stage: ExamStage | null | undefined): SubjectId[] {
  return examStageMeta(stage).subjectIds;
}
```

**作用**：简单包装，返回模式包含的学科 ID 数组。

---

### 第 158～165 行：stageFromGradeName 根据年级名称推断模式

```ts
export function stageFromGradeName(gradeName: string): ExamStage {
  const value = gradeName.trim();
  if (/高一|高二|高三|高中/.test(value)) return 'senior';
  if (/初三|九年级/.test(value)) return 'junior3';
  if (/初二|八年级/.test(value)) return 'junior2';
  if (/初一|七年级/.test(value)) return 'junior1';
  return DEFAULT_EXAM_STAGE;
}
```

**逐行解释**：
- 接收用户输入的年级名称（如“初二”、“高一”、“九年级”），通过正则匹配推断考试模式。
- 顺序很重要：先匹配高中，再初三、初二、初一，避免“初三”被“初一”正则误匹配（虽然 `test` 是部分匹配，但这里顺序是合理的）。
- 都不匹配则返回默认模式 `junior1`。

---

### 第 168～177 行：inferExamStage 旧考试推断模式

```ts
export function inferExamStage(exam: Pick<Exam, 'stage' | 'subjects'> | null | undefined): ExamStage {
  if (!exam) return DEFAULT_EXAM_STAGE;
  if (isExamStage(exam.stage)) return exam.stage;

  const chineseFull = exam.subjects.chinese?.fullScore ?? 0;
  if (chineseFull >= 120) return 'senior';
  if (exam.subjects.chemistry) return 'junior3';
  if (exam.subjects.physics) return 'junior2';
  return 'junior1';
}
```

**逐行解释**：
- **第 168 行**：`Pick<Exam, 'stage' | 'subjects'>` 只取 Exam 类型的 stage 和 subjects 两个字段，兼容旧数据。
- **第 169 行**：`if (!exam) return DEFAULT_EXAM_STAGE;` 没有考试对象则返回默认。
- **第 170 行**：`if (isExamStage(exam.stage)) return exam.stage;` 如果已有合法 stage 字段，直接使用。
- **第 172～176 行**：没有 stage 时，根据科目和满分推断：
  - 语文满分 >= 120 → 高中（高中语文 150，初中 100）。
  - 有化学科目 → 初三。
  - 有物理科目 → 初二。
  - 否则 → 初一。

**这是旧版数据兼容的关键函数**，旧考试没有 `stage` 字段时通过此函数自动补全。

---

### 第 179～182 行：examStageFullTotal 计算模式总分

```ts
export function examStageFullTotal(stage: ExamStage | null | undefined): number {
  const meta = examStageMeta(stage);
  return meta.subjectIds.reduce((sum, id) => sum + (meta.fullScores[id] ?? 0), 0);
}
```

**逐行解释**：
- 计算该模式下所有学科满分之和（如初一 690，高中 1050）。
- `reduce` 累加 `fullScores[id]`，没有定义的按 0 计。

---

### 第 184～219 行：MATERIAL_CATEGORIES 资料分类

```ts
export const MATERIAL_CATEGORIES: {
  id: MaterialCategory;
  label: string;
  short: string;
  icon: string;
  description: string;
}[] = [
  {
    id: 'paper',
    label: '试卷 / 答题卡',
    short: '试卷',
    icon: 'description',
    description: '上传试卷或答题卡照片，让 Zomi 帮你逐题复盘',
  },
  {
    id: 'standard',
    label: '答题规范',
    short: '规范',
    icon: 'fact_check',
    description: '整理答题格式与书写要求，考试时少丢冤枉分',
  },
  {
    id: 'grading',
    label: '改卷标准',
    short: '改卷',
    icon: 'grading',
    description: '研究评分细则，明确得分点与失分点',
  },
  {
    id: 'study',
    label: '日常学习资料',
    short: '资料',
    icon: 'menu_book',
    description: '笔记、错题本、知识清单都可以放在这里',
  },
];
```

**逐行解释**：
- 定义 4 种资料分类：试卷/答题卡、答题规范、改卷标准、日常学习资料。
- 每个分类有 id、显示名、短名、图标、描述，用于资料库页面和上传表单。

---

### 第 221～223 行：materialCategoryMeta 查找函数

```ts
export function materialCategoryMeta(id: MaterialCategory) {
  return MATERIAL_CATEGORIES.find((c) => c.id === id) ?? MATERIAL_CATEGORIES[3];
}
```

**作用**：按 ID 查找资料分类元数据，找不到则返回第 4 个（日常学习资料）作为 fallback。

---

### 第 225～238 行：NAV_ITEMS 考试模式导航项

```ts
export const NAV_ITEMS: {
  id: RouteName;
  label: string;
  icon: string;
  activeIcon: string;
}[] = [
  { id: 'home', label: '首页', icon: 'home', activeIcon: 'home' },
  { id: 'analysis', label: '成绩分析', icon: 'monitoring', activeIcon: 'monitoring' },
  { id: 'materials', label: '资料库', icon: 'folder_open', activeIcon: 'folder_open' },
  { id: 'favorites', label: '收藏', icon: 'star', activeIcon: 'star' },
  { id: 'search', label: '搜索', icon: 'search', activeIcon: 'search' },
  { id: 'themes', label: '主题', icon: 'palette', activeIcon: 'palette' },
  { id: 'settings', label: '设置', icon: 'settings', activeIcon: 'settings' },
];
```

**逐行解释**：
- 考试模式下的 7 个导航项，每个包含路由 ID、标签、默认图标、激活图标。
- 用于 `NavRail` 桌面导航和 `MobileBottomBar` 移动底栏。

---

### 第 240～248 行：STUDY_NAV_ITEMS 辅助学习模式导航项

```ts
export const STUDY_NAV_ITEMS: typeof NAV_ITEMS = [
  { id: 'home', label: '学习', icon: 'school', activeIcon: 'school' },
  { id: 'knowledge', label: '知识库', icon: 'menu_book', activeIcon: 'menu_book' },
  { id: 'review', label: '抽问复习', icon: 'quiz', activeIcon: 'quiz' },
  { id: 'mistakes', label: '错题簿', icon: 'error_med', activeIcon: 'error_med' },
  { id: 'materials', label: '资料库', icon: 'folder_open', activeIcon: 'folder_open' },
  { id: 'themes', label: '主题', icon: 'palette', activeIcon: 'palette' },
  { id: 'settings', label: '设置', icon: 'settings', activeIcon: 'settings' },
];
```

**逐行解释**：
- 辅助学习模式下的 7 个导航项，首页标签改为“学习”，增加了知识库、抽问复习、错题簿，去掉了成绩分析和收藏（辅助模式不展示考试数据）。

---

### 第 250～252 行：navItemsFor 根据模式返回导航项

```ts
export function navItemsFor(mode: LearningMode) {
  return mode === 'study' ? STUDY_NAV_ITEMS : NAV_ITEMS;
}
```

**作用**：根据当前学习模式返回对应的导航项数组。

---

### 第 254 行：VISUAL_THEME_IDS 视觉主题列表

```ts
export const VISUAL_THEME_IDS: VisualTheme[] = ['default', 'cyberpunk', 'steampunk'];
```

**作用**：三种视觉主题：默认、赛博朋克、蒸汽朋克。

---

### 第 256～258 行：normalizeVisualTheme 规范化视觉主题

```ts
export function normalizeVisualTheme(value: unknown): VisualTheme {
  return value === 'cyberpunk' || value === 'steampunk' ? value : 'default';
}
```

**逐行解释**：
- 接收任意值，如果是 `'cyberpunk'` 或 `'steampunk'` 则返回该值，否则返回 `'default'`。
- 用于从本地缓存或云端读取视觉主题时，过滤非法值。

---

### 第 260～262 行：normalizeLearningMode 规范化学习模式

```ts
export function normalizeLearningMode(value: unknown): LearningMode {
  return value === 'study' ? 'study' : 'exam';
}
```

**逐行解释**：
- 接收任意值，如果是 `'study'` 返回 `'study'`，否则返回 `'exam'`（默认考试分析模式）。

---

### 第 264～275 行：DEFAULT_AI_CONFIG 默认 AI 配置

```ts
export const DEFAULT_AI_CONFIG = {
  endpoint: '/api/ai/chat',
  apiKey: '',
  model: 'agnes-3.0-flash',
} as const;

export function isBackendAiEndpoint(endpoint: string): boolean {
  const value = String(endpoint || '').trim().replace(/\/+$/, '');
  return value === '/api/ai/chat' || value === '/api/ai/chat/completions';
}
```

**逐行解释**：
- **第 264～269 行**：`DEFAULT_AI_CONFIG` 默认 AI 接口配置：
  - `endpoint`：后端代理地址 `/api/ai/chat`（同源，浏览器不需要知道上游 Key）。
  - `apiKey`：空字符串，因为默认端由后端处理鉴权。
  - `model`：默认模型 `agnes-3.0-flash`。
  - `as const`：TypeScript 常量断言，使对象属性成为只读字面量类型。
- **第 272～275 行**：`isBackendAiEndpoint` 判断给定端点是否是 MiLearn 自身后端代理。用于决定是否发送客户端 API Key（非后端端点才需要发 key）。

---

### 第 277～291 行：DEFAULT_SETTINGS 默认设置

```ts
export const DEFAULT_SETTINGS: Settings = {
  key: 'app',
  themeMode: 'system',
  visualTheme: 'default',
  learningMode: 'exam',
  studentName: '',
  className: '',
  gradeName: '',
  schoolName: '',
  selectedExamId: null,
  aiEnabled: true,
  aiEndpoint: DEFAULT_AI_CONFIG.endpoint,
  aiApiKey: DEFAULT_AI_CONFIG.apiKey,
  aiModel: DEFAULT_AI_CONFIG.model,
};
```

**逐行解释**：
- 应用设置的默认值，类型为 `Settings`（见 `src/types.ts`）。
- 关键字段：
  - `key: 'app'`：IndexedDB settings 表的主键固定为 `'app'`。
  - `themeMode: 'system'`：跟随系统明暗模式。
  - `learningMode: 'exam'`：默认进入考试分析模式。
  - `aiEnabled: true`：默认启用在线 AI。
  - `selectedExamId: null`：初始不选中任何考试。
  - AI 配置全部使用 `DEFAULT_AI_CONFIG`。

---

### 第 293～296 行：旧版 AI 端点常量

```ts
const LEGACY_AI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const LEGACY_AI_MODEL = 'gpt-4o-mini';
const LEGACY_PROJECT_ENDPOINT = 'https://project-ai.cc.cd';
const LEGACY_PLACEHOLDER_KEY = 'sk-20120602';
```

**作用**：旧版项目中使用的 AI 端点和模型常量，用于 `shouldAdoptDefaultAi` 判断是否需要迁移到新的后端代理。

---

### 第 298～312 行：shouldAdoptDefaultAi 判断是否采用默认 AI 配置

```ts
export function shouldAdoptDefaultAi(settings: Partial<Settings>): boolean {
  const endpoint = typeof settings.aiEndpoint === 'string' ? settings.aiEndpoint.trim() : '';
  const model = typeof settings.aiModel === 'string' ? settings.aiModel.trim() : '';
  const apiKey = typeof settings.aiApiKey === 'string' ? settings.aiApiKey.trim() : '';

  if (endpoint === LEGACY_PROJECT_ENDPOINT) return true;
  if (endpoint === DEFAULT_AI_CONFIG.endpoint) return false;
  if (apiKey && apiKey !== LEGACY_PLACEHOLDER_KEY) return false;
  return (
    (!endpoint || endpoint === LEGACY_AI_ENDPOINT) &&
    (!model || model === LEGACY_AI_MODEL)
  );
}
```

**逐行解释**：
- 用于本地初始化时，判断旧设置是否应该被“升级”为默认 AI 配置（即走后端代理 `/api/ai/chat`）。
- 逻辑：
  1. 如果端点是旧项目端点 `https://project-ai.cc.cd` → 采用默认（返回 true）。
  2. 如果端点已经是 `/api/ai/chat` → 不需要采用（返回 false）。
  3. 如果有自定义 API Key 且不是占位符 → 用户自行配置过，不覆盖（返回 false）。
  4. 否则（端点为空或 OpenAI 旧端点，且模型为空或 gpt-4o-mini）→ 采用默认（返回 true）。

**这是旧版数据向新版后端代理 AI 平滑迁移的逻辑。**

---

### 第 314～320 行：AiPreset 接口

```ts
export interface AiPreset {
  id: 'default' | 'openai' | 'deepseek' | 'custom';
  label: string;
  endpoint: string;
  model: string;
  apiKey?: string;
}
```

**作用**：AI 预设配置接口，用于设置页的 AI 接口预选列表。

---

### 第 322～348 行：AI_PRESETS 预设列表

```ts
export const AI_PRESETS: AiPreset[] = [
  {
    id: 'default',
    label: '默认',
    endpoint: DEFAULT_AI_CONFIG.endpoint,
    apiKey: DEFAULT_AI_CONFIG.apiKey,
    model: DEFAULT_AI_CONFIG.model,
  },
  {
    id: 'openai',
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/chat/completions',
    model: 'deepseek-chat',
  },
  {
    id: 'custom',
    label: '自定义',
    endpoint: '',
    model: '',
  },
];
```

**逐行解释**：
- 4 个 AI 接口预设：
  - `default`：MiLearn 后端代理，无需 API Key。
  - `openai`：OpenAI 官方接口，模型 gpt-4o-mini。
  - `deepseek`：DeepSeek 接口，模型 deepseek-chat。
  - `custom`：用户自定义端点和模型。

---

### 第 350～354 行：SUBJECT_CHART_VARS 学科图表颜色变量

```ts
export const SUBJECT_CHART_VARS = [
  'var(--md-sys-color-primary)',
  'var(--md-sys-color-tertiary)',
  'var(--md-sys-color-secondary)',
];
```

**作用**：图表中用于不同学科的 CSS 颜色变量（主色、第三色、次色）。

---

### 第 356～357 行：文件与文本限制常量

```ts
export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_TEXT_CHARS = 120_000;
```

**逐行解释**：
- **第 356 行**：`MAX_FILE_BYTES` 单个资料文件最大 30 MB（30 × 1024 × 1024 字节）。前端和后端都有此限制。
- **第 357 行**：`MAX_TEXT_CHARS` 文本提取最大 120,000 字符（PDF 和文本文件内容截断）。

---

## 3. 动手练习

> [!example] 练习 1：增加一个新学科“科学”
> 在 `SUBJECTS` 数组中添加：
> ```ts
> { id: 'science', name: '科学', short: '科', icon: 'science', defaultFull: 100, core: false },
> ```
> 然后在 `types.ts` 的 `SubjectId` 联合类型中加入 `'science'`，最后运行 `npm run check` 看看哪些地方需要同步更新（提示：`EXAM_STAGES` 的 `fullScores`、`lib.php` 的 `LIBRARY_SUBJECTS` 等）。
>
> [!success]- 预期结果
> TypeScript 会在多处报错，因为学科 ID 改变会影响常量、类型、后端库等多个文件，这体现了“单一数据源”设计的好处：只在 `constants.ts` 和 `types.ts` 改，其他地方通过类型检查暴露出需要同步的位置。

> [!question]- 为什么 `DEFAULT_AI_CONFIG` 用 `as const`？
> `as const` 让 TypeScript 把对象属性推断为字面量类型（如 `'/api/ai/chat'` 而不是 `string`），这样 `aiEndpoint: DEFAULT_AI_CONFIG.endpoint` 赋值给 `Settings.aiEndpoint` 时类型更精确，且对象属性不可重新赋值。

## 4. 相关笔记

- [[逐行-前端-类型-types.ts]]：下一步阅读，了解这里用到的所有类型定义。
- [[前端-React与TypeScript入门]]：了解 TypeScript 接口、联合类型、类型守卫。
- [[核心-考试分析与成绩模型]]：了解 `stageFullScore`、`inferExamStage` 如何用于成绩计算。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #constants.ts