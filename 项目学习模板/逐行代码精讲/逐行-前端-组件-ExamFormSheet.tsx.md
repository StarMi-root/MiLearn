---
title: 逐行代码精讲 - src/components/ExamFormSheet.tsx
tags:
  - MiLearn
  - 前端
  - 组件
  - 逐行代码精讲
aliases:
  - ExamFormSheet.tsx 逐行
---

# 逐行代码精讲 - src/components/ExamFormSheet.tsx

> [!abstract] 本篇目标
> 把 `src/components/ExamFormSheet.tsx` 的每一行都讲清楚：这是 MiLearn 的 **考试新建/编辑弹层**（728 行），负责：
> 1. 选择考试模式（初一/初二/初三/高中），自动匹配科目和默认满分；
> 2. 填写各科成绩（语数英必填，其余选填）、班级/年级排名、备注；
> 3. 表单验证（分数范围、排名正整数、同一天同名考试冲突）；
> 4. 保存到本地 IndexedDB 并自动触发云同步。

## 1. 文件定位

路径：`src/components/ExamFormSheet.tsx`

在 `App.tsx` 中始终渲染（`<ExamFormSheet />`），由 `app.examForm.open` 控制显示/隐藏。点击首页"添加考试"或考试详情页的"编辑"会打开它。

---

## 2. 文件结构导览

| 行号范围 | 内容 | 作用 |
|---|---|---|
| 1～19 | 导入 | 常量、分析工具、格式工具、AppStore、类型、UI 组件 |
| 21～31 | 草稿类型定义 | `SubjectDraft`、`DraftMap`（单科成绩的表单草稿） |
| 32～64 | 草稿辅助函数 | `emptySubjectDraft`、`draftFromScore`、`hasDraftData`、`initialDrafts` |
| 85～113 | 组件声明与 UI 状态 | name/date/rank/stage/drafts/errors/saving 等状态 |
| 115～134 | 初始化 Effect | 打开弹层时从编辑对象或默认设置初始化所有字段 |
| 136～151 | 计算属性 | stageMeta、availableSubjects、activeMeta/activeDraft、filledCount |
| 153～165 | setSubjectField | 修改单科某个字段，并清除相关错误 |
| 167～171 | addSubject | 添加可选科目 |
| 173～216 | switchStage | 切换考试模式，处理科目移除确认和分数迁移 |
| 218～241 | removeSubject | 移除单个科目，有内容时需要确认 |
| 243～299 | validate | 表单验证（名称、日期、排名、各科分数范围、均分/最高分逻辑） |
| 301～376 | save | 保存逻辑：验证 → 构建 Exam 对象 → 检查同名冲突 → 调用 addExam/updateExam |
| 378～390 | totalPreview | 当前总分/总满分预览（用于 UI 显示） |
| 392～728 | JSX 渲染 | Modal 弹层、考试模式选择、基本信息、学科成绩编辑、保存按钮 |

> [!note] 由于文件很长，本笔记重点讲解第 1～390 行的核心逻辑，第 392 行以后主要是 JSX UI 渲染，遵循标准 React 模式，可参照讲解。

---

## 3. 逐行代码讲解

### 第 1～19 行：导入

```tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EXAM_STAGES,
  OPTIONAL_SUBJECTS,
  SUBJECTS,
  examStageFullTotal,
  examStageMeta,
  inferExamStage,
  stageFromGradeName,
  stageFullScore,
  subjectMeta,
} from '../constants';
import { computeTotal } from '../lib/analysis';
import { todayISO, uid } from '../lib/format';
import { useApp } from '../store/AppStore';
import type { Exam, ExamStage, SubjectId, SubjectScore } from '../types';
import { Field } from './Field';
import { Icon, IconButton, PrimaryButton, SecondaryButton } from './Icon';
import { MenuAnchor, Modal, SheetHeader } from './Menu';
```

- **React Hooks**：`useState`（表单状态）、`useRef`（输入框聚焦）、`useEffect`（初始化）、`useMemo`（计算属性）。
- **常量**：`EXAM_STAGES`（四种考试模式元数据）、`SUBJECTS`（9 个学科）、`OPTIONAL_SUBJECTS`（非核心科目）、`examStageFullTotal`（模式总分）、`examStageMeta`（模式元数据查找）、`inferExamStage`（旧考试推断模式）、`stageFromGradeName`（按年级名称推断模式）、`stageFullScore`（单科满分）、`subjectMeta`（学科元数据查找）。
- **工具**：`computeTotal`（计算考试总分）、`todayISO`（今天日期字符串）、`uid`（生成唯一 ID）。
- **状态**：`useApp` 获取全局 `app` 对象。
- **类型**：`Exam`、`ExamStage`、`SubjectId`、`SubjectScore`。
- **UI 组件**：`Field`（表单字段封装）、`Icon` 系列、`Modal`/`SheetHeader`（弹层标准结构）、`MenuAnchor`（下拉菜单锚点）。

---

### 第 21～31 行：表单草稿类型

```tsx
interface SubjectDraft {
  score: string;
  fullScore: string;
  gradeAverage: string;
  highest: string;
  classRank: string;
  gradeRank: string;
}

type DraftMap = Partial<Record<SubjectId, SubjectDraft>>;
```

- `SubjectDraft`：单个学科在表单中的草稿状态，**所有字段都是字符串**（因为 `<input>` 的 value 是字符串），验证后再转为数字存入 `Exam` 对象。
- `DraftMap`：以学科 ID 为键的草稿映射，部分学科可有可无（`Partial`）。

---

### 第 32～83 行：草稿辅助函数

```tsx
function emptySubjectDraft(fullScore: number): SubjectDraft {
  return {
    score: '',
    fullScore: String(fullScore),
    gradeAverage: '',
    highest: '',
    classRank: '',
    gradeRank: '',
  };
}

function draftFromScore(data: SubjectScore): SubjectDraft {
  return {
    score: data.score === null || data.score === undefined ? '' : String(data.score),
    fullScore: String(data.fullScore),
    gradeAverage: data.gradeAverage == null ? '' : String(data.gradeAverage),
    highest: data.highest == null ? '' : String(data.highest),
    classRank: data.classRank == null ? '' : String(data.classRank),
    gradeRank: data.gradeRank == null ? '' : String(data.gradeRank),
  };
}

function hasDraftData(draft: SubjectDraft): boolean {
  return DRAFT_DATA_FIELDS.some((field) => draft[field].trim() !== '');
}

function initialDrafts(exam: Exam | null, stage: ExamStage): DraftMap {
  const map: DraftMap = {};
  for (const subject of SUBJECTS) {
    if (!examStageMeta(stage).subjectIds.includes(subject.id)) continue;
    const existing = exam?.subjects[subject.id];
    map[subject.id] = existing
      ? draftFromScore(existing)
      : emptySubjectDraft(stageFullScore(stage, subject.id));
  }
  // 旧数据可能包含当前模式下没有的科目，先保留，避免编辑时丢分。
  if (exam) {
    for (const subject of SUBJECTS) {
      const existing = exam.subjects[subject.id];
      if (existing && !map[subject.id]) map[subject.id] = draftFromScore(existing);
    }
  }
  return map;
}
```

- **`emptySubjectDraft`**：创建一个空草稿，`fullScore` 预填该模式下该学科的默认满分，其余为空字符串。
- **`draftFromScore`**：把 `SubjectScore`（数字或 null）转为 `SubjectDraft`（字符串），null 变成空字符串。
- **`hasDraftData`**：判断一个草稿是否填写了任何有效数据（score/gradeAverage/highest/classRank/gradeRank 中有一个非空）。
- **`initialDrafts`**：根据考试模式初始化所有该模式包含的学科草稿。如果是编辑现有考试，则从现有数据填充；如果是新建，则用默认满分。旧数据中当前模式不包含但有数据的学科，会被保留（避免编辑时丢分）。

```tsx
const DRAFT_DATA_FIELDS: (keyof SubjectDraft)[] = [
  'score', 'gradeAverage', 'highest', 'classRank', 'gradeRank',
];
```

- 参与“有数据”判断的字段列表（不包括 `fullScore`，因为它总有默认值）。

```tsx
function parseNumber(value: string): number | null { … }
function parseRank(value: string): number | null { … }
```

- **`parseNumber`**：把字符串转为数字，空字符串或非法数字返回 `null`。
- **`parseRank`**：同 `parseNumber`，用于排名字段。

---

### 第 85～113 行：组件声明与 UI 状态

```tsx
export function ExamFormSheet() {
  const app = useApp();
  const open = app.examForm.open;
  const editing = app.examForm.exam;
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayISO());
  const [classRank, setClassRank] = useState('');
  const [gradeRank, setGradeRank] = useState('');
  const [notes, setNotes] = useState('');
  const [stage, setStage] = useState<ExamStage>('junior1');
  const [drafts, setDrafts] = useState<DraftMap>({});
  const [activeSubject, setActiveSubject] = useState<SubjectId>('chinese');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
```

- **`open` / `editing`**：弹层是否打开、正在编辑的考试对象（新建时为 null）。
- **`name` / `date` / `classRank` / `gradeRank` / `notes`**：考试基本信息的表单状态。
- **`stage`**：当前选中的考试模式，默认 `junior1`（初一）。
- **`drafts`**：各学科成绩草稿映射。
- **`activeSubject`**：当前选中编辑的学科标签页，默认 `chinese`（语文）。
- **`errors`**：字段级错误信息映射，key 为 `字段名` 或 `学科id.字段名`。
- **`saving`**：是否正在保存，用于禁用按钮防止重复提交。
- **`addMenuOpen`**："添加科目"下拉菜单是否打开。
- **`saveError`**：全局保存错误提示（如同一天同名冲突）。
- **`nameRef`**：考试名称输入框的 DOM 引用，用于打开弹层后自动聚焦。

---

### 第 115～134 行：初始化 Effect

```tsx
  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? '');
    setDate(editing?.date ?? todayISO());
    setClassRank(editing?.classRank == null ? '' : String(editing.classRank));
    setGradeRank(editing?.gradeRank == null ? '' : String(editing.gradeRank));
    setNotes(editing?.notes ?? '');
    const nextStage = editing
      ? inferExamStage(editing)
      : app.exams.length
        ? inferExamStage(app.exams[app.exams.length - 1])
        : stageFromGradeName(app.settings.gradeName);
    setStage(nextStage);
    setDrafts(initialDrafts(editing, nextStage));
    setActiveSubject('chinese');
    setErrors({});
    setSaveError('');
    setSaving(false);
    setAddMenuOpen(false);
  }, [open, editing]);
```

- 每次弹层打开（`open` 变为 true）或编辑对象变化时，重置所有表单字段。
- **`nextStage` 推断逻辑**：
  1. 如果正在编辑现有考试 → 用 `inferExamStage(editing)` 推断（优先用现有 `stage` 字段，没有则按科目推断）；
  2. 否则如果已有考试记录 → 推断最近一场考试的模式；
  3. 否则 → 根据用户设置的 `gradeName`（年级名称）推断。
- **`initialDrafts(editing, nextStage)`**：根据推断的模式初始化各学科草稿。
- 其他字段重置为默认值，错误清空。

---

### 第 136～151 行：计算属性

```tsx
  const stageMeta = examStageMeta(stage);
  const availableSubjects = useMemo(() => {
    const present = SUBJECTS.filter((s) => drafts[s.id]);
    const missingOptional = OPTIONAL_SUBJECTS.filter(
      (s) => stageMeta.subjectIds.includes(s.id) && !drafts[s.id],
    );
    return { present, missingOptional };
  }, [drafts, stageMeta]);
  const activeMeta = subjectMeta(activeSubject);
  const activeDraft = drafts[activeSubject];
  const filledCount = availableSubjects.present.filter((s) => {
    const d = drafts[s.id];
    return d && d.score.trim() !== '';
  }).length;
```

- **`stageMeta`**：当前模式的元数据（标题、提示、描述等）。
- **`availableSubjects.present`**：当前已加入草稿的学科列表（可编辑的）。
- **`availableSubjects.missingOptional`**：当前模式包含但尚未加入草稿的可选学科（用于"添加科目"菜单）。
- **`filledCount`**：已填写得分的学科数量，用于显示进度（如 "3/7 科已填"）。

---

### 第 153～165 行：setSubjectField

```tsx
  const setSubjectField = (field: keyof SubjectDraft, value: string) => {
    setDrafts((prev) => {
      const current = prev[activeSubject];
      if (!current) return prev;
      return { ...prev, [activeSubject]: { ...current, [field]: value } };
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[`${activeSubject}.${field}`];
      delete next['form'];
      return next;
    });
  };
```

- 修改当前活跃学科的某个字段值（如分数、满分），同时清除该字段之前的错误提示（用户重新输入后应移除错误）。

---

### 第 167～171 行：addSubject

```tsx
  const addSubject = (id: SubjectId) => {
    setDrafts((prev) => ({ ...prev, [id]: emptySubjectDraft(stageFullScore(stage, id)) }));
    setActiveSubject(id);
    setAddMenuOpen(false);
  };
```

- 添加一个可选学科到草稿中，使用该模式下的默认满分初始化，切换到该学科标签页，关闭下拉菜单。

---

### 第 173～216 行：switchStage（切换考试模式）

```tsx
  const switchStage = (nextStage: ExamStage) => {
    if (nextStage === stage) return;
    const nextMeta = examStageMeta(nextStage);
    const nextIds = new Set(nextMeta.subjectIds);
    const removed = SUBJECTS.filter((subject) => {
      const draft = drafts[subject.id];
      return draft && !nextIds.has(subject.id) && hasDraftData(draft);
    });

    const apply = () => {
      setStage(nextStage);
      setDrafts((prev) => { … });
      setActiveSubject((current) => (nextIds.has(current) ? current : 'chinese'));
      setErrors({});
      setAddMenuOpen(false);
    };

    if (removed.length) {
      app.requestConfirm({
        title: `切换到${nextMeta.label}模式？`,
        message: `${removed.map((subject) => subject.name).join('、')}的成绩会从这场考试中移除，其他已填成绩会保留。`,
        confirmLabel: '切换模式',
        danger: true,
        onConfirm: apply,
      });
    } else {
      apply();
    }
  };
```

- 切换考试模式（如从初一切到高中）：
  1. 计算新模式包含的学科 ID 集合 `nextIds`。
  2. 找出会被移除的学科（当前有草稿、且新模式不包含、且填写了数据的学科）。
  3. `apply()`：更新模式、重建草稿映射（保留共有学科的数据，更新满分）、重置活跃学科和错误。
  4. 如果有学科会被移除，先显示确认对话框（`app.requestConfirm`），用户确认后再执行 `apply`；否则直接执行。

---

### 第 218～241 行：removeSubject（移除学科）

```tsx
  const removeSubject = (id: SubjectId) => {
    const meta = subjectMeta(id);
    const draft = drafts[id];
    const hasContent = draft && hasDraftData(draft);
    const remove = () => {
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (activeSubject === id) setActiveSubject('chinese');
    };
    if (hasContent) {
      app.requestConfirm({ … onConfirm: remove });
    } else {
      remove();
    }
  };
```

- 移除一个学科。如果该学科已填写数据，先要求用户确认（防止误删）；否则直接删除。如果移除的是当前活跃学科，切回语文。

---

### 第 243～299 行：validate（表单验证）

```tsx
  const validate = (): { ok: boolean; nextErrors: Record<string, string> } => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = '请填写考试名称';
    if (!date) nextErrors.date = '请选择考试日期';
    if (classRank.trim()) {
      const value = parseRank(classRank);
      if (value === null || value < 1 || !Number.isInteger(value)) {
        nextErrors.classRank = '请输入正整数排名';
      }
    }
    // ...  gradeRank 类似验证

    for (const subject of availableSubjects.present) {
      const draft = drafts[subject.id];
      if (!draft) continue;
      const isCore = subject.core;
      const hasAny = hasDraftData(draft);
      const full = parseNumber(draft.fullScore);
      const score = parseNumber(draft.score);
      if ((isCore || hasAny) && (score === null || draft.score.trim() === '')) {
        nextErrors[`${subject.id}.score`] = `请填写${subject.name}得分`;
      }
      if ((isCore || hasAny) && (full === null || full <= 0)) {
        nextErrors[`${subject.id}.fullScore`] = '满分需大于 0';
      }
      if (score !== null && full !== null && full > 0 && (score < 0 || score > full)) {
        nextErrors[`${subject.id}.score`] = `得分应在 0–${full} 之间`;
      }
      const avg = parseNumber(draft.gradeAverage);
      if (draft.gradeAverage.trim() && (avg === null || full === null || avg < 0 || avg > full)) {
        nextErrors[`${subject.id}.gradeAverage`] = '均分应在 0 到满分之间';
      }
      const highest = parseNumber(draft.highest);
      if (draft.highest.trim() && (highest === null || full === null || highest < 0 || highest > full)) {
        nextErrors[`${subject.id}.highest`] = '最高分应在 0 到满分之间';
      }
      if (avg !== null && highest !== null && highest < avg) {
        nextErrors[`${subject.id}.highest`] = '最高分不能低于均分';
      }
      for (const rankField of ['classRank', 'gradeRank'] as const) {
        const raw = draft[rankField];
        if (!raw.trim()) continue;
        const value = parseRank(raw);
        if (value === null || value < 1 || !Number.isInteger(value)) {
          nextErrors[`${subject.id}.${rankField}`] = '请输入正整数排名';
        }
      }
    }

    const ok = Object.keys(nextErrors).length === 0;
    return { ok, nextErrors };
  };
```

**验证规则**：
1. 考试名称和日期必填。
2. 班级/年级排名若填写，必须是正整数。
3. 核心学科（语数英）或已填写数据的可选学科：得分和满分必填，满分 > 0，得分在 0–满分之间。
4. 年级均分若填写，需在 0–满分之间。
5. 年级最高分若填写，需在 0–满分之间，且不能低于均分。
6. 各科班级/年级排名若填写，需是正整数。

返回 `{ ok, nextErrors }`，`ok` 为 true 表示通过验证。

---

### 第 301～376 行：save（保存）

```tsx
  const save = async () => {
    const { ok, nextErrors } = validate();
    if (!ok) {
      setErrors(nextErrors);
      setSaveError('还有几项需要检查，已为你定位到第一个问题。');
      const firstKey = Object.keys(nextErrors)[0];
      const [subjectId] = firstKey.split('.');
      if (SUBJECTS.some((s) => s.id === subjectId)) setActiveSubject(subjectId as SubjectId);
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>('.exam-sheet [data-field-error="true"]');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 80);
      return;
    }

    const subjects: Partial<Record<SubjectId, SubjectScore>> = {};
    for (const subject of availableSubjects.present) {
      const draft = drafts[subject.id];
      if (!draft) continue;
      const isCore = subject.core;
      const hasAny = hasDraftData(draft);
      if (!isCore && !hasAny) continue;
      const score = parseNumber(draft.score);
      const fullScore = parseNumber(draft.fullScore);
      if (score === null || fullScore === null) continue;
      // ... 构建 SubjectScore 对象
      subjects[subject.id] = {
        score, fullScore,
        gradeAverage: gradeAverage ?? null,
        highest: highest ?? null,
        classRank: subjectClassRank ?? null,
        gradeRank: subjectGradeRank ?? null,
      };
    }

    const now = new Date().toISOString();
    const sameDay = app.exams.find(
      (e) => e.date === date && e.name.trim() === name.trim() && e.id !== editing?.id,
    );
    if (sameDay) {
      setSaveError('同一天已有同名考试，请修改名称或日期。');
      return;
    }

    const exam: Exam = {
      id: editing?.id ?? uid('exam'),
      name: name.trim(),
      date,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
      stage,
      subjects,
      classRank: parseRank(classRank) ?? null,
      gradeRank: parseRank(gradeRank) ?? null,
      notes: notes.trim() || undefined,
      favorite: editing?.favorite ?? false,
    };

    try {
      setSaving(true);
      setSaveError('');
      if (editing) await app.updateExam(exam);
      else await app.addExam(exam);
      app.closeExamForm();
      if (!editing || app.route.name !== 'exam') app.navigate('exam', exam.id);
    } catch (error) {
      console.error(error);
      setSaveError(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  };
```

**保存流程**：
1. 调用 `validate()`，如果不通过，显示错误、切换到第一个出错的学科标签页，并平滑滚动到出错字段。
2. 构建 `subjects` 对象：只保留已加入草稿的学科，核心学科或有数据的可选学科才进入最终对象。
3. **同一天同名冲突检查**：如果同一天已有同名考试（且不是当前编辑的考试本身），拒绝保存并提示。
4. 构建 `Exam` 对象：新建时用 `uid('exam')` 生成 ID，编辑时保留原 ID 和 `createdAt`。
5. 调用 `app.updateExam`（编辑）或 `app.addExam`（新建）：写入 IndexedDB、更新全局状态、触发自动云同步。
6. 关闭弹层，并导航到考试详情页。

---

### 第 378～390 行：totalPreview（总分预览）

```tsx
  const totalPreview = useMemo(() => {
    let score = 0;
    let full = 0;
    for (const subject of availableSubjects.present) {
      const draft = drafts[subject.id];
      if (!draft) continue;
      const s = parseNumber(draft.score);
      const f = parseNumber(draft.fullScore);
      if (s !== null && s >= 0) score += s;
      if (f !== null && f > 0) full += f;
    }
    return { score, full };
  }, [drafts, availableSubjects.present]);
```

- 实时计算当前已填写学科的总分和总满分，在 UI 中显示"当前总分 X / Y"，帮助用户了解进度。

---

### 第 392～728 行：JSX 渲染

```tsx
  if (!open) return null;

  return (
    <Modal open={open} onClose={app.closeExamForm} className="exam-sheet" …>
      <SheetHeader title={editing ? '编辑考试' : '添加考试'} … />
      <div className="exam-form-body">
        {/* 考试模式选择区 */}
        <section className="exam-stage-card">…</section>
        {/* 基本信息区：名称、日期、排名、总分预览 */}
        <section className="exam-basic-card">…</section>
        {/* 学科成绩区：标签页 + 各科输入 */}
        <section className="subject-editor">…</section>
        {/* 备注区 */}
        <section className="exam-notes">…</section>
        {/* 全局错误提示 */}
        {saveError ? <div className="form-alert" role="alert">…</div> : null}
      </div>
      <footer className="sheet-footer">
        <SecondaryButton onClick={app.closeExamForm} disabled={saving}>取消</SecondaryButton>
        <PrimaryButton onClick={() => void save()} disabled={saving}>
          {saving ? '保存中…' : editing ? '保存修改' : '添加考试'}
        </PrimaryButton>
      </footer>
    </Modal>
  );
}
```

- 如果 `open` 为 false，返回 `null`（不渲染 anything，避免 DOM 占用）。
- 使用 `Modal` 标准弹层结构，`closeOnScrim={false}` 表示点击遮罩层不关闭（防止误操作丢失未保存的表单）。
- `SheetHeader` 显示标题、副标题、图标、关闭按钮和进度（如 "3/7 科已填"）。
- 各区块使用 `Field` 组件统一渲染输入框，带错误提示和辅助说明文字。
- 底部"取消"和"保存"按钮，保存时 `saving` 为 true 显示"保存中…"并禁用。

---

## 4. 动手练习

> [!example] 练习 1：切换考试模式
> 1. 打开"添加考试"弹层，默认是初一模式（7 科）。
> 2. 切换到高中模式，观察科目列表变为 9 科，语数英满分自动变为 150。
> 3. 再切回初一，观察已填写的语数英分数是否保留，物理/化学是否被移除（如果之前填了）。
>
> [!success]- 预期结果
> 模式切换时，共有学科的分数保留；新模式不包含的学科若有数据会弹出确认框；确认后移除，不包含的学科不再显示。

> [!question]- 为什么表单草稿用字符串而不是数字？
> HTML `<input>` 的 `value` 和 `onChange` 事件天然是字符串。用字符串草稿可以避免频繁的字符串↔数字转换，且空字符串可以自然表示"未填写"，验证时再统一转为数字。

---

## 5. 相关笔记

- [[逐行-前端-常量-constants.ts]]：`EXAM_STAGES`、`SUBJECTS`、`inferExamStage` 等常量和函数的定义。
- [[逐行-前端-状态管理-AppStore.tsx]]：`addExam` / `updateExam` 的底层实现和自动云同步。
- [[核心-考试分析与成绩模型]]：考试成绩如何计算总分、得分率、优势/薄弱学科。
- [[前端-界面结构与路由]]：弹层在 App 整体布局中的位置。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #ExamFormSheet #组件