---
title: 逐行代码精讲 - src/App.tsx
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - App.tsx 逐行
---

# 逐行代码精讲 - src/App.tsx

> [!abstract] 本篇目标
> 把 `src/App.tsx` 的每一行都讲清楚：这是 MiLearn 的**根组件**，负责应用启动引导、登录门禁、页面路由分发、模式切换（考试分析/辅助学习）、顶部导航与侧边栏、浮动操作按钮（FAB）、各类弹层的统一管理。

## 1. 文件定位

路径：`src/App.tsx`

这是 React 应用的根组件，在 `main.tsx` 中被 `<AppProvider>` 包裹后渲染。它不直接负责业务数据（那些在 `AppStore` 里），而是负责“长什么样、跳到哪个页面、显示哪个弹层”。

## 2. 完整源码

```tsx
import { useEffect } from 'react';
import { useApp } from './store/AppStore';
import { AccountGate } from './components/AccountGate';
import { AppBar } from './components/AppBar';
import { NavRail } from './components/NavRail';
import { ExamRail } from './components/ExamRail';
import { MobileBottomBar } from './components/MobileBottomBar';
import { MobileDrawer } from './components/MobileDrawer';
import { ZomiDock } from './components/ZomiDock';
import { ZomiPanel } from './components/ZomiPanel';
import { ExamFormSheet } from './components/ExamFormSheet';
import { MaterialUploadSheet } from './components/MaterialUploadSheet';
import { MaterialPreviewSheet } from './components/MaterialPreviewSheet';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Toast } from './components/Toast';
import { TonalFab } from './components/Icon';
import { HomePage } from './pages/HomePage';
import { StudyHomePage } from './pages/StudyHomePage';
import { AnalysisPage } from './pages/AnalysisPage';
import { ExamDetailPage } from './pages/ExamDetailPage';
import { KnowledgePage } from './pages/KnowledgePage';
import { ReviewPage } from './pages/ReviewPage';
import { MistakesPage } from './pages/MistakesPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { SearchPage } from './pages/SearchPage';
import { ThemesPage } from './pages/ThemesPage';
import { SettingsPage } from './pages/SettingsPage';
import { KnowledgeEditorSheet } from './components/KnowledgeEditorSheet';
import { StudyCaptureSheet } from './components/StudyCaptureSheet';
import { Icon } from './components/Icon';

function BootScreen() {
  return (
    <div className="boot-screen">
      <div className="boot-orb">
        <Icon name="auto_stories" size={34} filled />
      </div>
      <h1>MiLearn</h1>
      <p>正在连接你的学习空间…</p>
      <div className="boot-loader">
        <span />
      </div>
    </div>
  );
}

export default function App() {
  const app = useApp();

  useEffect(() => {
    if (!app.ready) return;
    document.title =
      app.settings.learningMode === 'study'
        ? 'MiLearn · 辅助学习与 AI 学习伙伴'
        : 'MiLearn · 成绩分析与 AI 学习助手';
  }, [app.ready, app.settings.learningMode]);

  if (!app.ready) return <BootScreen />;

  if (
    !app.account.user ||
    app.account.checking ||
    app.account.cloudState === 'checking'
  ) {
    return <AccountGate />;
  }

  const studyMode = app.settings.learningMode === 'study';
  let page = studyMode ? <StudyHomePage /> : <HomePage />;
  if (studyMode) {
    if (app.route.name === 'knowledge') page = <KnowledgePage />;
    else if (app.route.name === 'review') page = <ReviewPage />;
    else if (app.route.name === 'mistakes') page = <MistakesPage />;
    else if (app.route.name === 'materials') page = <MaterialsPage />;
    else if (app.route.name === 'themes') page = <ThemesPage />;
    else if (app.route.name === 'settings') page = <SettingsPage />;
    else page = <StudyHomePage />;
  } else if (app.route.name === 'analysis') page = <AnalysisPage />;
  else if (app.route.name === 'exam') page = <ExamDetailPage />;
  else if (app.route.name === 'materials') page = <MaterialsPage />;
  else if (app.route.name === 'favorites') page = <FavoritesPage />;
  else if (app.route.name === 'search') page = <SearchPage />;
  else if (app.route.name === 'themes') page = <ThemesPage />;
  else if (app.route.name === 'settings') page = <SettingsPage />;

  const examForFab =
    !studyMode && app.route.name === 'exam'
      ? app.exams.find((exam) => exam.id === app.route.id) ?? null
      : null;

  let fab: { icon: string; label: string; onClick: () => void } | null = null;
  if (studyMode) {
    if (app.route.name === 'home' || app.route.name === 'knowledge') {
      fab = {
        icon: 'note_add',
        label: '新建知识点',
        onClick: () => app.openKnowledgeEditor(null),
      };
    } else if (app.route.name === 'review' || app.route.name === 'mistakes') {
      fab = {
        icon: app.route.name === 'review' ? 'photo_camera' : 'quiz',
        label: app.route.name === 'review' ? '拍照解析题目' : '去抽问',
        onClick: () =>
          app.route.name === 'review'
            ? app.openStudyCapture('question')
            : app.navigate('review'),
      };
    } else if (app.route.name === 'materials') {
      fab = { icon: 'upload_file', label: '上传资料', onClick: () => app.openUpload('study') };
    }
  } else if (app.route.name === 'home' || app.route.name === 'analysis') {
    fab = { icon: 'edit', label: '添加考试', onClick: () => app.openExamForm(null) };
  } else if (app.route.name === 'exam' && examForFab) {
    fab = { icon: 'edit', label: '编辑这场考试', onClick: () => app.openExamForm(examForFab) };
  } else if (app.route.name === 'materials') {
    fab = { icon: 'upload_file', label: '上传资料', onClick: () => app.openUpload('study') };
  }

  return (
    <div className={`app-shell ${app.navExpanded ? 'nav-expanded' : ''}`.trim()}>
      <a className="skip-link" href="#main-content">
        跳到主要内容
      </a>
      <div className="desktop-rails">
        <NavRail />
        {!studyMode ? <ExamRail /> : null}
      </div>
      <div className="main-column">
        <AppBar />
        {app.loadError ? (
          <div className="storage-warning" role="alert">
            <Icon name="warning" size={18} filled />
            {app.loadError}
          </div>
        ) : null}
        <main id="main-content" className="main-content">
          <div
            key={app.routeKey}
            className={`page-transition is-${app.direction}`.trim()}
          >
            {page}
          </div>
        </main>
      </div>
      <MobileBottomBar />
      {app.route.name === 'home' ? <ZomiDock /> : null}
      {fab ? (
        <TonalFab
          icon={fab.icon}
          label={fab.label}
          onClick={fab.onClick}
          className={`context-fab ${app.route.name === 'home' ? 'on-home' : ''}`.trim()}
        />
      ) : null}
      <MobileDrawer />
      <ZomiPanel />
      <KnowledgeEditorSheet />
      <StudyCaptureSheet />
      <ExamFormSheet />
      <MaterialUploadSheet />
      <MaterialPreviewSheet />
      <ConfirmDialog />
      <Toast />
    </div>
  );
}
```

## 3. 逐行讲解

### 第 1 行：`import { useEffect } from 'react';`

```ts
import { useEffect } from 'react';
```

**作用**：从 React 导入副作用钩子 `useEffect`。

**逐行解释**：
- `useEffect`：React 内置 Hook，在组件渲染后执行副作用（如修改 `document.title`、订阅事件、发请求）。
- 这里只导入 `useEffect`，因为 App 组件只需要一个副作用：根据模式设置页面标题。

---

### 第 2 行：`import { useApp } from './store/AppStore';`

```ts
import { useApp } from './store/AppStore';
```

**作用**：导入消费全局状态的 Hook。

**逐行解释**：
- `useApp`：自定义 Hook，定义在 `src/store/AppStore.tsx`，用于从 `AppContext` 中取出 `AppStore` 对象。
- 调用 `useApp()` 后，组件可以访问 `app.exams`、`app.settings`、`app.account`、`app.navigate` 等所有状态和动作。
- 如果在 `AppProvider` 之外调用，会抛错（见 AppStore 的实现）。

---

### 第 3～31 行：导入所有子组件与页面

这 29 行是**静态导入**，把 MiLearn 所有 UI 部件引入当前文件：

| 行 | 导入 | 用途 |
|---|---|---|
| 3 | `AccountGate` | 登录/注册门禁页，未登录时显示 |
| 4 | `AppBar` | 顶部导航栏（返回、标题、模式切换） |
| 5 | `NavRail` | 桌面端左侧导航轨 |
| 6 | `ExamRail` | 桌面端考试快速切换轨（仅考试模式） |
| 7 | `MobileBottomBar` | 移动端底部导航栏 |
| 8 | `MobileDrawer` | 移动端侧边抽屉菜单 |
| 9 | `ZomiDock` | 首页悬浮的 Zomi 助手入口 |
| 10 | `ZomiPanel` | Zomi 对话面板（可展开/收起） |
| 11 | `ExamFormSheet` | 考试新建/编辑弹层 |
| 12 | `MaterialUploadSheet` | 资料上传弹层 |
| 13 | `MaterialPreviewSheet` | 资料预览弹层 |
| 14 | `ConfirmDialog` | 确认对话框（删除、导入等危险操作） |
| 15 | `Toast` | 轻量提示 toast |
| 16 | `TonalFab` | 来自 Icon 组件的色调浮动按钮 |
| 17 | `HomePage` | 考试模式首页 |
| 18 | `StudyHomePage` | 辅助学习模式首页 |
| 19 | `AnalysisPage` | 成绩分析页 |
| 20 | `ExamDetailPage` | 单场考试详情页 |
| 21 | `KnowledgePage` | 知识库页 |
| 22 | `ReviewPage` | 抽问复习页 |
| 23 | `MistakesPage` | 错题簿页 |
| 24 | `MaterialsPage` | 资料库页 |
| 25 | `FavoritesPage` | 收藏页 |
| 26 | `SearchPage` | 搜索页 |
| 27 | `ThemesPage` | 主题页 |
| 28 | `SettingsPage` | 设置页 |
| 29 | `KnowledgeEditorSheet` | 知识点编辑弹层 |
| 30 | `StudyCaptureSheet` | 拍照/抽问捕获弹层 |
| 31 | `Icon` | 图标组件封装 |

**为什么全部集中在 App.tsx 导入**：因为路由分发和 FAB 显示逻辑需要在根组件里统一决定，子组件只负责渲染自身。

---

### 第 33～46 行：BootScreen 引导组件

```tsx
function BootScreen() {
  return (
    <div className="boot-screen">
      <div className="boot-orb">
        <Icon name="auto_stories" size={34} filled />
      </div>
      <h1>MiLearn</h1>
      <p>正在连接你的学习空间…</p>
      <div className="boot-loader">
        <span />
      </div>
    </div>
  );
}
```

**逐行解释**：
- **第 33 行**：`function BootScreen()` 声明一个内部函数组件，只有 App.tsx 内部使用，不导出。
- **第 34 行**：`<div className="boot-screen">` 引导层容器，CSS 控制居中动画。
- **第 35 行**：`<div className="boot-orb">` 圆形装饰元素（ orb = 球体）。
- **第 36 行**：`<Icon name="auto_stories" size={34} filled />` 显示一个 34 像素的填充图标 `auto_stories`，作为启动图标。
- **第 37 行**：`<h1>MiLearn</h1>` 标题。
- **第 38 行**：`<p>正在连接你的学习空间…</p>` 提示语。
- **第 39 行**：`<div className="boot-loader">` 加载动画容器。
- **第 40 行**：`<span />` 动画点，CSS 会让它闪烁或旋转。

**什么时候显示**：当 `app.ready === false` 时（即 IndexedDB 还没初始化完成），App 组件先渲染这个屏幕，而不是直接显示空白。

---

### 第 48 行：App 根组件声明

```tsx
export default function App() {
```

**作用**：定义并导出根组件 `App`。

**逐行解释**：
- `export default`：默认导出，`main.tsx` 中用 `import App from './App'` 接收。
- `function App()`：函数组件，不接收 props（所有数据通过 `useApp()` 从 Context 获取）。
- 花括号 `{` 开始组件体。

---

### 第 49 行：获取全局状态

```tsx
const app = useApp();
```

**作用**：从 `AppContext` 中取出 `AppStore` 对象，赋给变量 `app`。

**逐行解释**：
- `useApp()`：自定义 Hook，返回包含所有状态（`exams`、`settings`、`account`…）和动作（`login`、`addExam`、`navigate`…）的对象。
- 后面所有 `app.xxx` 都是对这个对象的访问。

---

### 第 51～57 行：设置页面标题的副作用

```tsx
useEffect(() => {
  if (!app.ready) return;
  document.title =
    app.settings.learningMode === 'study'
      ? 'MiLearn · 辅助学习与 AI 学习伙伴'
      : 'MiLearn · 成绩分析与 AI 学习助手';
}, [app.ready, app.settings.learningMode]);
```

**逐行解释**：
- **第 51 行**：`useEffect(() => { … }, …)` 声明副作用。
- **第 52 行**：`if (!app.ready) return;` 如果应用还未初始化完成（IndexedDB 尚未读取），不改标题，避免在引导页显示错误标题。
- **第 53～56 行**：根据 `learningMode` 设置 `document.title`：
  - `study` 模式 → “MiLearn · 辅助学习与 AI 学习伙伴”
  - `exam` 模式（默认）→ “MiLearn · 成绩分析与 AI 学习助手”
- **第 57 行**：依赖数组 `[app.ready, app.settings.learningMode]`，只有这两个值变化时才重新执行。

---

### 第 59 行：未初始化时显示引导屏

```tsx
if (!app.ready) return <BootScreen />;
```

**作用**：如果本地数据库还没加载完毕，渲染引导屏，不显示后续内容。

---

### 第 61～69 行：登录门禁（Account Gate）

```tsx
if (
  !app.account.user ||
  app.account.checking ||
  app.account.cloudState === 'checking'
) {
  return <AccountGate />;
}
```

**逐行解释**：
- **第 61 行**：`!app.account.user` —— 当前没有登录用户（未登录或会话已过期）。
- **第 62 行**：`app.account.checking` —— 正在检查登录状态（调用 `/api/auth/me` 中）。
- **第 63 行**：`app.account.cloudState === 'checking'` —— 正在检查云端同步状态。
- 只要满足任一条件，就渲染 `<AccountGate />` 登录页，并**阻止渲染主界面**。
- 这是 MiLearn “必须先登录才能使用”的核心门禁逻辑。

> [!warning] 安全门禁：这行代码是前端强制登录的第一道防线。后端 `/api/*` 接口也会独立验证 Cookie，前端门禁只是为了用户体验，不能替代后端鉴权。

---

### 第 71 行：判断当前是否为辅助学习模式

```tsx
const studyMode = app.settings.learningMode === 'study';
```

**作用**：把 `learningMode` 是否等于 `'study'` 缓存到布尔变量，后面多次复用。

---

### 第 72～87 行：页面路由分发

```tsx
let page = studyMode ? <StudyHomePage /> : <HomePage />;
if (studyMode) {
  if (app.route.name === 'knowledge') page = <KnowledgePage />;
  else if (app.route.name === 'review') page = <ReviewPage />;
  else if (app.route.name === 'mistakes') page = <MistakesPage />;
  else if (app.route.name === 'materials') page = <MaterialsPage />;
  else if (app.route.name === 'themes') page = <ThemesPage />;
  else if (app.route.name === 'settings') page = <SettingsPage />;
  else page = <StudyHomePage />;
} else if (app.route.name === 'analysis') page = <AnalysisPage />;
else if (app.route.name === 'exam') page = <ExamDetailPage />;
else if (app.route.name === 'materials') page = <MaterialsPage />;
else if (app.route.name === 'favorites') page = <FavoritesPage />;
else if (app.route.name === 'search') page = <SearchPage />;
else if (app.route.name === 'themes') page = <ThemesPage />;
else if (app.route.name === 'settings') page = <SettingsPage />;
```

**逐行解释**：
- **第 72 行**：根据模式设置默认页面。辅助学习模式默认显示 `StudyHomePage`，考试模式默认显示 `HomePage`。
- **第 73～80 行**：辅助学习模式下的路由分支：
  - `knowledge` → 知识库
  - `review` → 抽问复习
  - `mistakes` → 错题簿
  - `materials` → 资料库
  - `themes` → 主题
  - `settings` → 设置
  - 其他（包括 `home`）→ 回退到 `StudyHomePage`
- **第 81～87 行**：考试模式下的路由分支：
  - `analysis` → 成绩分析
  - `exam` → 考试详情
  - `materials`、`favorites`、`search`、`themes`、`settings` → 对应页面

**注意**：考试模式下没有 `knowledge`、`review`、`mistakes` 路由（这些在辅助学习模式才有）。如果在考试模式下手动输入这些路由，AppStore 中的路由守卫（第 896～907 行）会把它重定向回 `home`。

---

### 第 89～92 行：确定 FAB 对应的考试对象

```tsx
const examForFab =
  !studyMode && app.route.name === 'exam'
    ? app.exams.find((exam) => exam.id === app.route.id) ?? null
    : null;
```

**作用**：如果当前在考试模式的考试详情页，找出对应的考试对象，供 FAB（浮动按钮）使用“编辑这场考试”。

**逐行解释**：
- `!studyMode && app.route.name === 'exam'`：仅在考试模式且路由是 `exam` 时才查找。
- `app.exams.find((exam) => exam.id === app.route.id)`：在本地考试数组中按 ID 查找。
- `?? null`：如果找不到（例如考试已被删除），返回 `null`。
- 否则（非考试模式或非考试页）直接返回 `null`。

---

### 第 94～120 行：确定浮动操作按钮（FAB）的内容

```tsx
let fab: { icon: string; label: string; onClick: () => void } | null = null;
if (studyMode) {
  if (app.route.name === 'home' || app.route.name === 'knowledge') {
    fab = {
      icon: 'note_add',
      label: '新建知识点',
      onClick: () => app.openKnowledgeEditor(null),
    };
  } else if (app.route.name === 'review' || app.route.name === 'mistakes') {
    fab = {
      icon: app.route.name === 'review' ? 'photo_camera' : 'quiz',
      label: app.route.name === 'review' ? '拍照解析题目' : '去抽问',
      onClick: () =>
        app.route.name === 'review'
          ? app.openStudyCapture('question')
          : app.navigate('review'),
    };
  } else if (app.route.name === 'materials') {
    fab = { icon: 'upload_file', label: '上传资料', onClick: () => app.openUpload('study') };
  }
} else if (app.route.name === 'home' || app.route.name === 'analysis') {
  fab = { icon: 'edit', label: '添加考试', onClick: () => app.openExamForm(null) };
} else if (app.route.name === 'exam' && examForFab) {
  fab = { icon: 'edit', label: '编辑这场考试', onClick: () => app.openExamForm(examForFab) };
} else if (app.route.name === 'materials') {
  fab = { icon: 'upload_file', label: '上传资料', onClick: () => app.openUpload('study') };
}
```

**逐行解释**：
- **第 94 行**：声明 `fab` 变量，类型是 `{ icon, label, onClick } | null`，初始为 `null`（表示不显示 FAB）。
- **第 95～103 行**：辅助学习模式，首页/知识库 → “新建知识点” FAB，点击打开知识编辑器（空草稿）。
- **第 104～110 行**：辅助学习模式，抽问/错题 → 图标和标签随页面不同（相机/问号、拍照解析/去抽问），点击分别打开拍照捕获或进入复习页。
- **第 111 行**：辅助学习模式，资料库 → “上传资料” FAB。
- **第 114～115 行**：考试模式，首页/分析 → “添加考试” FAB，打开考试编辑弹层（新建）。
- **第 116～117 行**：考试模式，考试详情页 → “编辑这场考试” FAB，传入当前考试对象。
- **第 118～119 行**：考试模式，资料库 → “上传资料” FAB。

**FAB 的设计意图**：每个页面显示一个最常用的操作，减少用户寻找功能的时间。

---

### 第 122～169 行：渲染应用外壳

```tsx
return (
  <div className={`app-shell ${app.navExpanded ? 'nav-expanded' : ''}`.trim()}>
    <a className="skip-link" href="#main-content">
      跳到主要内容
    </a>
    <div className="desktop-rails">
      <NavRail />
      {!studyMode ? <ExamRail /> : null}
    </div>
    <div className="main-column">
      <AppBar />
      {app.loadError ? (
        <div className="storage-warning" role="alert">
          <Icon name="warning" size={18} filled />
          {app.loadError}
        </div>
      ) : null}
      <main id="main-content" className="main-content">
        <div
          key={app.routeKey}
          className={`page-transition is-${app.direction}`.trim()}
        >
          {page}
        </div>
      </main>
    </div>
    <MobileBottomBar />
    {app.route.name === 'home' ? <ZomiDock /> : null}
    {fab ? (
      <TonalFab … />
    ) : null}
    <MobileDrawer />
    <ZomiPanel />
    <KnowledgeEditorSheet />
    <StudyCaptureSheet />
    <ExamFormSheet />
    <MaterialUploadSheet />
    <MaterialPreviewSheet />
    <ConfirmDialog />
    <Toast />
  </div>
);
```

**逐行解释**（关键部分）：

- **第 122 行**：`<div className="app-shell …">` 最外层容器。`app.navExpanded` 为 true 时追加 `nav-expanded` 类，CSS 会调整布局（侧边栏展开时主内容区收缩）。
- **第 124～126 行**：`<a className="skip-link" href="#main-content">跳到主要内容</a>` 无障碍跳转链接，键盘用户可直接跳过导航到达主内容。
- **第 128～131 行**：桌面端双轨布局容器 `desktop-rails`，包含 `NavRail`（主导航）和条件渲染的 `ExamRail`（仅考试模式显示考试快速切换轨）。
- **第 133～139 行**：主内容列 `main-column`，包含 `AppBar` 顶部栏、存储错误提示（如果有）、主内容 `main`。
- **第 140～145 行**：`<div key={app.routeKey} className="page-transition …">` 页面切换容器，`key` 变化时 React 会重新挂载页面，`direction` 控制进入/退出动画方向。
- **第 146 行**：`{page}` 渲染当前路由对应的页面组件。
- **第 149 行**：`<MobileBottomBar />` 移动端底栏（桌面端 CSS 隐藏）。
- **第 150 行**：`{app.route.name === 'home' ? <ZomiDock /> : null}` 仅在首页显示 Zomi 悬停入口。
- **第 151～158 行**：如果 `fab` 不为 null，渲染 `TonalFab` 浮动按钮，首页时追加 `on-home` 类。
- **第 160 行**：`<MobileDrawer />` 移动端抽屉（桌面端隐藏）。
- **第 161～167 行**：各类全局弹层组件，始终渲染在 DOM 中，由 AppStore 控制 `open` 状态显示/隐藏：
  - `ZomiPanel`：Zomi 对话面板
  - `KnowledgeEditorSheet`：知识点编辑
  - `StudyCaptureSheet`：拍照/抽问捕获
  - `ExamFormSheet`：考试编辑
  - `MaterialUploadSheet` / `MaterialPreviewSheet`：资料上传/预览
  - `ConfirmDialog`：确认框
  - `Toast`：提示

---

## 4. 数据流图

```mermaid
flowchart TD
    User[用户操作] --> AppStore[AppStore 状态]
    AppStore --> Route[app.route 路由]
    AppStore --> Mode[app.settings.learningMode]
    Route --> Page[页面组件]
    Mode --> Page
    Mode --> FAB[FAB 按钮内容]
    AppStore --> Nav[NavRail / ExamRail]
    AppStore --> Sheet[各类弹层]
```

---

## 5. 动手练习

> [!example] 练习 1：在路由分发中添加新页面
> 假设你要新增一个“统计报表”页 `ReportPage.tsx`，请在 `src/App.tsx` 中：
> 1. 导入 `ReportPage` 组件；
> 2. 在考试模式路由分支中添加 `else if (app.route.name === 'report') page = <ReportPage />;`；
> 3. 在 `src/constants.ts` 的 `NAV_ITEMS` 中添加导航项；
> 4. 在 `src/types.ts` 的 `RouteName` 联合类型中添加 `'report'`。
>
> [!success]- 预期结果
> 点击导航项后，主内容区切换到 `ReportPage`。

> [!question]- 为什么所有弹层（Sheet/Dialog/Toast）都在 App.tsx 中统一渲染，而不是在各自页面里渲染？
> 因为弹层需要脱离页面内容流、覆盖全屏或固定定位。统一在根组件渲染，由 AppStore 控制 `open` 状态，可以确保：
> 1. 切换页面时弹层不会被意外卸载；
> 2. 任何页面都能通过 `useApp().openXXX()` 打开同一个弹层；
> 3. 退出登录时统一 `resetTransientUi()` 关闭所有弹层，避免敏感内容残留。

## 6. 相关笔记

- [[逐行-前端-入口-main.tsx]]：上一步，了解应用如何启动并渲染 App。
- [[逐行-前端-状态管理-AppStore.tsx]]：下一步，了解 `useApp()` 返回的 `app` 对象包含什么。
- [[前端-界面结构与路由]]：了解路由设计和响应式布局。
- [[核心-状态管理与数据流]]：了解 AppStore 整体设计。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #App.tsx