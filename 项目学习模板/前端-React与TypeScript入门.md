---
title: 前端-React与TypeScript入门
tags:
  - MiLearn
  - 前端
  - React
  - TypeScript
aliases:
  - React 入门
  - TypeScript 入门
---

# 前端基础：React 与 TypeScript 入门

> [!abstract] 本篇目标
> 不要求你事先会 React。读完能看懂 `src/` 里大多数组件和类型定义，并知道如何避免最常见的类型错误和状态错误。

## 1. 先建立心智模型

### 1.1 React：界面是状态的函数

React 的核心想法可以用一句话概括：

```text
界面 UI = f(状态 state)
```

- **组件（Component）**：一个返回界面结构的函数，名字通常大写，例如 `AccountGate`、`HomePage`。
- **Props（属性）**：父组件传给子组件的参数，子组件只读，不应直接修改。
- **State（状态）**：组件或全局保存的“会变化的数据”，变化后 React 重新渲染界面。
- **事件（Event）**：用户点击、输入、提交等触发函数。
- **Effect（副作用）**：渲染之外的事情，例如读取数据库、监听事件、发请求。

一个极简例子：

```tsx
import { useState } from 'react';

function Counter({ label }: { label: string }) {
  const [count, setCount] = useState(0);

  return (
    <button type="button" onClick={() => setCount((value) => value + 1)}>
      {label}：{count}
    </button>
  );
}
```

- `label` 是 props。
- `count` 是 state，初始为 `0`。
- `onClick` 是事件。
- 调用 `setCount` 后，组件函数会重新执行，显示新数字。
- 不能写 `count += 1` 直接改状态；要通过 setter 触发更新。

### 1.2 TypeScript：给 JavaScript 加“类型说明书”

JavaScript 里变量类型是运行时才知道的；TypeScript 在写代码和构建时就能发现很多错误：

```ts
let score: number = 95;
score = '优秀'; // ❌ 类型检查报错：不能把字符串赋给 number
```

对初学者来说，TypeScript 最重要的价值是：

1. 编辑器能自动补全字段。
2. 拼错属性名、传错参数会提前报错。
3. 类型定义本身就是最好的文档。

本项目校验命令：

```bash
npm run check
```

## 2. 项目里的 TypeScript 用法

### 2.1 联合类型：限定只能是几个值之一

`src/types.ts`：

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

export type LearningMode = 'exam' | 'study';
```

意思是 `LearningMode` 只能是 `'exam'` 或 `'study'`，写别的值类型检查会报错。

### 2.2 `interface`：描述对象结构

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

拆开看：

- `score: number | null`：分数要么是数字，要么是 `null`（比如缺考/未填）。
- `fullScore: number`：必填数字。
- `gradeAverage?: number | null`：`?` 表示这个字段**可以不存在**；即使存在，也可能是 `null`。
- 注释写清楚每个字段的业务含义，对阅读者很友好。

### 2.3 `Record` 与 `Partial`：动态键的对象

`Exam` 里这样表示各科成绩：

```ts
export interface Exam {
  id: string;
  name: string;
  date: string;
  createdAt: string;
  updatedAt: string;
  stage?: ExamStage;
  subjects: Partial<Record<SubjectId, SubjectScore>>;
  classRank?: number | null;
  gradeRank?: number | null;
  notes?: string;
  favorite?: boolean;
}
```

- `Record<SubjectId, SubjectScore>` 表示“每个学科都必须有一份成绩”。
- 外面再套 `Partial<...>` 表示“每个学科都可以缺省”，因为不是每次考试所有科目都有成绩。
- 所以读取时要判断：

```ts
const math = exam.subjects.math; // SubjectScore | undefined
if (math?.score != null) {
  console.log(math.score);
}
```

### 2.4 数组方法与不可变更新

项目里大量使用数组方法处理状态，例如 `map`、`filter`、`sort`、`reduce`：

```ts
// 找考试
const exam = exams.find((item) => item.id === id);

// 新增或替换一场考试（不直接修改原数组）
const nextExams = sorted([...exams.filter((e) => e.id !== exam.id), exam]);

// 修改某场考试
const updated = exams.map((e) => (e.id === id ? { ...e, favorite: !e.favorite } : e));

// 求和
const total = scores.reduce((sum, score) => sum + score, 0);
```

> [!tip] 为什么不直接 `exams.push(...)`？
> React 靠“引用是否变化”判断要不要重新渲染。直接改原数组/原对象可能让界面不更新，也容易产生难以排查的 bug。项目里的写法是先 `saveExam(next)` 写库，再用新数组调用 `setExams`。

### 2.5 可选链与空值合并

```ts
const name = settings.studentName.trim() || '同学';
const score = exam.subjects.math?.score ?? 0;
```

- `?.`：左边不存在就返回 `undefined`，不会报错。
- `??`：左边是 `null` 或 `undefined` 时使用右边默认值（注意它和 `||` 不同，`0` 用 `??` 不会被当成空）。

## 3. 项目里的 React 常见模式

### 3.1 组件接收 props

```tsx
function StatusCard({ title, count }: { title: string; count: number }) {
  return (
    <section>
      <h3>{title}</h3>
      <p>{count} 条</p>
    </section>
  );
}
```

在 `App.tsx` 中，子组件（如 `AccountGate`、`NavRail`、`HomePage`）通常直接从全局 `useApp()` 获取需要的数据和动作，而不是层层传 props。这叫“使用 Context 共享全局状态”，详见 [[核心-状态管理与数据流]]。

### 3.2 条件渲染

```tsx
{items.length === 0 ? (
  <EmptyState title="暂无内容" />
) : (
  <ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul>
)}
```

项目里 `App.tsx` 根据登录状态、云端状态、学习模式和当前路由决定显示哪个页面或门禁。

### 3.3 列表与 key

渲染列表时，每个元素需要一个稳定且唯一的 `key`（项目一般用 `id`）：

```tsx
{exams.map((exam) => (
  <ExamCard key={exam.id} exam={exam} />
))}
```

不要用数组下标当 key，尤其是列表会增删排序的时候；那会让 React 复用错行，导致输入框内容串位。

### 3.4 受控表单与提交事件

`AccountGate` 用 `useState` 保存邮箱、密码、验证码，输入框的 `value` 绑定状态，`onChange` 更新状态，表单 `onSubmit` 统一校验和提交：

```tsx
const [email, setEmail] = useState('');

<form onSubmit={(event) => {
  event.preventDefault();
  // 校验并提交
}}>
  <input value={email} onChange={(event) => setEmail(event.target.value)} />
  <button type="submit">登录</button>
</form>
```

`event.preventDefault()` 阻止表单默认刷新页面行为。

### 3.5 `useEffect`：同步副作用

初始化时读取 IndexedDB：

```tsx
useEffect(() => {
  let cancelled = false;
  (async () => {
    const data = await loadExams();
    if (!cancelled) setExams(data);
  })();
  return () => {
    cancelled = true;
  };
}, []);
```

两个要点：

- 依赖数组 `[]` 表示只在组件挂载时执行一次。
- 返回的清理函数用于取消异步结果或移除监听，防止组件卸载后还更新状态。

在 `AppStore.tsx` 中，`useEffect` 还承担：

- 初始读取本地数据；
- 路由变化时关闭抽屉/Zomi、同步选中考试；
- 学习模式切换时把不允许的旧路由重定向到首页；
- 有弹层打开时锁定 `body` 滚动；
- 数据变化后防抖自动同步。

### 3.6 React 19 与 TypeScript 的配置

- `src/main.tsx` 使用 React DOM 客户端渲染。
- `npm run check` 运行 `tsc -b --force`。
- `npm run build` 先检查再调用 Vite 打包到 `dist/`。
- 不要用 `any` 逃避错误；先看类型定义，必要时使用 `unknown` 并做运行时判断（例如 `backup.ts` 的 `parseBackupPayload`）。

## 4. 从项目里挑一段来读

建议按顺序读这三段（不用一次全懂）：

1. **纯函数**：`src/lib/format.ts` 的日期、数字格式化函数；再看 `src/lib/analysis.ts` 开头的 `sortExams`、`computeTotal`。
2. **类型 + 纯函数**：`src/types.ts` 的 `Exam`、`KnowledgePoint`，对照 `src/constants.ts` 的 `SUBJECTS`。
3. **组件**：`src/components/EmptyState.tsx` 或 `src/components/Toast.tsx` 这种小展示组件，再看 `AccountGate.tsx` 的表单逻辑。

## 5. 常见错误与修复

| 现象 | 常见原因 | 修复方法 |
| --- | --- | --- |
| `Property 'x' does not exist on type ...` | 拼错字段名或类型不全 | 看类型定义；确认数据规范化逻辑是否漏字段 |
| `Object is possibly 'undefined'` | 访问了可选字段 | 用 `?.`、先判断、或提供默认值 |
| `Type 'string' is not assignable to type ...` | 字符串字面量不符合联合类型 | 使用允许的值，或加类型守卫 |
| 界面不更新 | 直接修改原数组/对象或漏调用 setter | 创建新对象/数组后调用 setState |
| 无限请求循环 | `useEffect` 依赖写错，每次设置新对象 | 检查依赖数组、用函数式更新、避免在 effect 中无意义地新建依赖 |
| `any` 遍地导致报错发现不了 | 偷懒跳过类型 | 给参数和返回值补类型，用 `unknown` 做校验 |

## 6. 动手练习

> [!example] 练习 1：读懂一个类型
> 在 `src/types.ts` 中找到 `KnowledgePoint`，用自己的话解释：哪些字段必填？哪些可选？`shared` 和 `authorName` 分别有什么业务含义？

> [!success]- 参考答案
> `id`、`subjectId`、`title`、`content`、`source`、`createdAt`、`updatedAt` 必填；`favorite`、`shared`、`sharedAt`、`authorName` 可选。`shared: true` 表示用户主动允许收入服务器精选知识库；`authorName` 用于从精选知识库加入时保留原作者署名。

> [!example] 练习 2：纯函数计算总分
> 不看源码，先用 TypeScript 写一个 `sumExam(exam)`：把 `exam.subjects` 中有数字 `score` 的科目分数相加，返回总分。然后与 `src/lib/analysis.ts` 的 `computeTotal` 对比。

> [!success]- 参考思路
> 遍历 `SUBJECTS`（或 `Object.values(exam.subjects)`），过滤出 `score !== null && score !== undefined && Number.isFinite(score)` 的项，累加 `score` 和 `fullScore`；`computeTotal` 还同时计算满分和得分率 `score / full`（满分为 0 时返回 0）。

> [!example] 练习 3：解释为什么需要 key
> 假设一个考试列表删除了第二项，如果使用数组下标作为 `key`，React 可能怎样复用组件？

> [!success]- 参考答案
> React 会把“原来第 2 个位置的组件”复用给“删除后新的第 2 项”（原来是第 3 项），导致局部 state、输入框内容或动画状态错位；使用稳定唯一的 `exam.id` 可以让 React 正确识别哪一项被删除。

## 7. 相关笔记

- [[前端-界面结构与路由]]
- [[前端-CSS设计与主题]]
- [[核心-状态管理与数据流]]
- [[核心-考试分析与成绩模型]]
- [[术语表]]

返回 [[学习地图]]。

#MiLearn #前端 #React #TypeScript
