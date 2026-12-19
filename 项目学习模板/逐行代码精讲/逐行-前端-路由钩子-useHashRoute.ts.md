---
title: 逐行代码精讲 - src/hooks/useHashRoute.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - useHashRoute.ts 逐行
---

# 逐行代码精讲 - src/hooks/useHashRoute.ts

> [!abstract] 本篇目标
> 把 `src/hooks/useHashRoute.ts` 的每一行都讲清楚：这是 MiLearn 的**哈希路由钩子**（81 行），基于 URL 的 `hash` 片段（如 `#/analysis`、`#/exam/xxx`）实现单页应用页面切换，无需服务器配置重写规则，可直接部署到 GitHub Pages 子路径。

## 1. 文件定位

路径：`src/hooks/useHashRoute.ts`

## 2. 完整源码与逐行讲解

### 第 1～4 行：导入

```ts
import { useEffect, useState } from 'react';
import type { Route, RouteName } from '../types';
import { parseHash } from '../lib/format';
```

- `useEffect`、`useState`：React 基础 Hook。
- `Route`、`RouteName`：路由类型，定义在 `src/types.ts`。
- `parseHash`：从 `src/lib/format` 导入，把 `#/exam/abc` 解析为 `{ route: 'exam', id: 'abc' }`。

---

### 第 5～17 行：合法路由列表与解析函数

```ts
const ROUTES: RouteName[] = [
  'home', 'analysis', 'knowledge', 'review', 'mistakes',
  'materials', 'favorites', 'search', 'themes', 'settings', 'exam',
];

function readRoute(): Route {
  const { route, id } = parseHash(window.location.hash);
  if (!ROUTES.includes(route as RouteName)) return { name: 'home' };
  if (route === 'exam' && !id) return { name: 'home' };
  return { name: route as RouteName, id };
}
```

- `ROUTES`：11 个合法路由名称。`exam` 路由必须带 `id`（考试 ID），否则回退到 `home`。
- `readRoute()`：读取当前 `window.location.hash`，解析出路由名和 ID。如果路由不合法或 `exam` 缺少 ID，返回 `{ name: 'home' }`。

---

### 第 18～28 行：路径生成与状态接口

```ts
export function pathFor(route: RouteName, id?: string): string {
  return id ? `#/${route}/${encodeURIComponent(id)}` : `#/${route}`;
}

export interface RouteState {
  route: Route;
  direction: 'forward' | 'back';
  key: number;
}
```

- `pathFor(route, id?)`：生成 hash 路径字符串。有 ID 时生成 `#/exam/xxx`，没有则 `#/home`。`encodeURIComponent` 确保 ID 中的特殊字符被编码。
- `RouteState`：路由状态接口，包含当前路由、导航方向（forward/back，用于页面切换动画）、key（用于 React 强制重新挂载页面）。

---

### 第 30～63 行：useHashRoute 钩子主体

```ts
export function useHashRoute() {
  const [state, setState] = useState<RouteState>(() => ({
    route: readRoute(),
    direction: 'forward',
    key: 0,
  }));

  useEffect(() => {
    let internal = false;
    const handleHash = () => {
      setState((prev) => ({
        route: readRoute(),
        direction: internal ? 'forward' : 'back',
        key: prev.key + 1,
      }));
      internal = false;
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    const markInternal = () => {
      internal = true;
    };
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('mileen:navigate', markInternal);
    return () => {
      window.removeEventListener('hashchange', handleHash);
      window.removeEventListener('mileen:navigate', markInternal);
    };
  }, []);
```

- **初始状态**：调用 `readRoute()` 读取当前 hash，方向 `forward`，key `0`。
- **监听 `hashchange`**：用户点击浏览器前进/后退或手动修改地址栏 hash 时触发。`direction` 标记为 `back`（浏览器原生行为），`key` 加 1 导致 App 组件中 `page-transition` div 重新挂载，触发页面切换动画。
- **监听 `mileen:navigate`**：这是 App 组件内部通过 `window.dispatchEvent(new Event('mileen:navigate'))` 触发的"内部导航"事件，`direction` 标记为 `forward`（程序化导航）。
- **滚动到顶部**：每次路由变化后 `window.scrollTo({ top: 0 })`，保证新页面从顶部开始。
- **清理函数**：组件卸载时移除事件监听器，避免内存泄漏。

```ts
  const navigate = (route: RouteName, id?: string) => {
    const target = pathFor(route, id);
    if (window.location.hash === target) return;
    window.dispatchEvent(new Event('mileen:navigate'));
    window.location.hash = target;
  };

  const back = (fallback: RouteName = 'home') => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate(fallback);
    }
  };

  return { ...state, navigate, back };
}
```

- `navigate(route, id?)`：程序化跳转。先派发 `mileen:navigate` 事件（标记为内部导航，direction=forward），再修改 `window.location.hash` 触发 `hashchange`。如果目标与当前 hash 相同，不做任何事（避免重复刷新）。
- `back(fallback?)`：浏览器后退。如果历史记录超过 1 条，用 `history.back()`；否则（只有一页）导航到 fallback（默认 home）。
- 返回 `{ ...state, navigate, back }`，供 AppStore 和页面组件使用。

---

## 3. 路由流程图

```mermaid
sequenceDiagram
    participant UI as 页面组件
    participant Hook as useHashRoute
    participant Browser as 浏览器地址栏
    participant App as App 组件

    UI->>Hook: navigate('exam', 'abc123')
    Hook->>Browser: dispatchEvent('mileen:navigate')
    Hook->>Browser: window.location.hash = '#/exam/abc123'
    Browser->>Hook: hashchange 事件
    Hook->>Hook: setState(route={exam, id:abc123}, direction=forward, key+1)
    Hook-->>App: state 更新
    App->>App: 渲染 ExamDetailPage (key 变化，重新挂载)
```

---

## 4. 动手练习

> [!example] 练习 1：手动修改地址栏 hash
> 在应用运行时，手动将地址栏改为 `#/analysis`，观察页面是否自动切换到成绩分析页。
>
> [!success]- 预期结果
> `hashchange` 事件触发，`useHashRoute` 重新解析路由，App 组件重新渲染 `AnalysisPage`。

> [!question]- 为什么不直接用 React Router，而是自己实现 hash 路由？
> 1. 项目依赖少（不需要 `react-router-dom`）；
> 2. hash 路由不需要服务器配置重写规则，可直接部署到 GitHub Pages 子路径；
> 3. MiLearn 的路由非常简单（11 个页面），不需要嵌套路由等高级特性；
> 4. `key` 机制配合 `page-transition` 实现简单的页面切换动画。

---

## 5. 相关笔记

- [[逐行-前端-根-App.tsx]]：App 组件如何使用 `useHashRoute` 的 `navigate` 和 `route`。
- [[前端-界面结构与路由]]：路由设计和响应式布局说明。
- [[src/lib/format.ts]]：`parseHash` 函数的实现。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #useHashRoute #路由