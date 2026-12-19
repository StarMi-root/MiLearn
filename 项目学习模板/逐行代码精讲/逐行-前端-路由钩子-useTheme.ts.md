---
title: 逐行代码精讲 - src/hooks/useTheme.ts
tags:
  - MiLearn
  - 前端
  - 逐行代码精讲
aliases:
  - useTheme.ts 逐行
---

# 逐行代码精讲 - src/hooks/useTheme.ts

> [!abstract] 本篇目标
> 把 `src/hooks/useTheme.ts` 的每一行都讲清楚：这是 MiLearn 的**主题钩子**（73 行），负责根据 `themeMode`（系统/浅色/深色）和 `visualTheme`（默认/赛博朋克/蒸汽朋克）给 `<html>` 元素设置数据属性、颜色方案和主题色 Meta 标签，并把选择持久化到 `localStorage`。

## 1. 文件定位

路径：`src/hooks/useTheme.ts`

## 2. 完整源码与逐行讲解

### 第 1～8 行：导入与主题颜色映射

```ts
import { useEffect, useState } from 'react';
import type { ThemeMode, VisualTheme } from '../types';

const THEME_COLORS: Record<VisualTheme, { light: string; dark: string }> = {
  default: { light: '#F8F9FF', dark: '#121317' },
  cyberpunk: { light: '#f4f1ff', dark: '#08060f' },
  steampunk: { light: '#f2e8d5', dark: '#17110b' },
};
```

- `THEME_COLORS`：三种视觉主题在浅色和深色下的主色调，用于设置 `<meta name="theme-color">`（移动端浏览器地址栏颜色）。
  - default：浅色 `#F8F9FF`，深色 `#121317`；
  - cyberpunk：浅色 `#f4f1ff`，深色 `#08060f`（深夜蓝紫）；
  - steampunk：浅色 `#f2e8d5`，深色 `#17110b`（黄铜/羊皮纸）。

---

### 第 10～15 行：resolveTheme（解析明暗模式）

```ts
export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}
```

- 如果 `mode` 是 `'system'`，根据 `window.matchMedia('(prefers-color-scheme: dark)')` 判断系统偏好，返回 `'dark'` 或 `'light'`。
- 否则直接返回 `mode`（`'light'` 或 `'dark'`）。
- 这是一个纯函数，不带副作用，方便在渲染时调用。

---

### 第 17～59 行：useTheme 主钩子

```ts
export function useTheme(
  mode: ThemeMode,
  visualTheme: VisualTheme = 'default',
  enabled = true,
) {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() => resolveTheme(mode));

  useEffect(() => {
    if (!enabled) return;
    const apply = () => {
      const next = resolveTheme(mode);
      const root = document.documentElement;
      setResolved(next);
      root.dataset.theme = next;
      root.dataset.visualTheme = visualTheme;
      root.style.colorScheme = next;
      try {
        localStorage.setItem('mileen-theme', mode);
        localStorage.setItem('mileen-visual-theme', visualTheme);
      } catch {
        // Storage may be unavailable in some private browsing modes.
      }
      const palette = THEME_COLORS[visualTheme] ?? THEME_COLORS.default;
      const lightColor = palette.light;
      const darkColor = palette.dark;
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
        const media = meta.getAttribute('media');
        if (media?.includes('dark')) meta.setAttribute('content', darkColor);
        else if (media?.includes('light')) meta.setAttribute('content', lightColor);
        else meta.setAttribute('content', next === 'dark' ? darkColor : lightColor);
      });
    };
    apply();

    if (mode !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [enabled, mode, visualTheme]);

  return resolved;
}
```

**逐行解释**：
- **`useState`**：初始化 `resolved` 为 `resolveTheme(mode)` 的结果。
- **`useEffect`**：依赖 `enabled`、`mode`、`visualTheme`，任一变化都重新应用主题。
- **`if (!enabled) return`**：在 `AppProvider` 初始化阶段 `ready` 为 false 时不执行，避免在引导屏操作 DOM。
- **`apply()` 内部函数**：
  1. `next = resolveTheme(mode)`：解析当前明暗模式。
  2. `root = document.documentElement`：获取 `<html>` 元素。
  3. `setResolved(next)`：更新 React state，供组件读取当前明暗模式。
  4. `root.dataset.theme = next`：设置 `data-theme="light"` 或 `data-theme="dark"`，CSS 根据此变量切换颜色。
  5. `root.dataset.visualTheme = visualTheme`：设置 `data-visual-theme="default"` / `"cyberpunk"` / `"steampunk"`，CSS 根据此切换主题美术。
  6. `root.style.colorScheme = next`：设置 CSS `color-scheme`，影响浏览器原生表单控件的外观。
  7. `localStorage.setItem(...)`：把 `themeMode` 和 `visualTheme` 持久化，刷新后保持用户选择。（私密浏览模式可能不可用，用 try/catch 包裹）
  8. `THEME_COLORS[visualTheme]`：获取当前视觉主题的浅色/深色主色。
  9. `querySelectorAll('meta[name="theme-color"]')`：找到所有 theme-color Meta 标签，根据 `media` 属性分别设置深色/浅色内容，否则根据当前 `next` 设置。这控制移动端浏览器地址栏颜色。
- **系统模式监听**：如果 `mode === 'system'`，监听 `window.matchMedia('(prefers-color-scheme: dark)')` 的 `change` 事件，系统主题切换时自动重新应用。组件卸载时移除监听器。
- **返回值**：`resolved`，当前解析后的明暗模式（`'light'` | `'dark'`），供组件条件渲染使用。

---

### 第 61～73 行：useMediaQuery（媒体查询钩子）

```ts
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
```

- 通用媒体查询钩子，用于响应式布局（如区分桌面端和移动端）。
- 初始值考虑 SSR（`typeof window !== 'undefined'`），避免服务端渲染不一致（虽然 MiLearn 是纯客户端渲染，但保留防御性写法）。
- 监听媒体查询变化，组件卸载时清理。

---

## 3. 主题应用流程

```mermaid
flowchart TD
    A[AppProvider 读取 settings.themeMode / visualTheme] --> B[useTheme(mode, visualTheme, ready)]
    B --> C[resolveTheme(mode)]
    C --> D[root.dataset.theme = light/dark]
    C --> E[root.dataset.visualTheme = default/cyberpunk/steampunk]
    D --> F[CSS 变量切换颜色/间距]
    E --> G[CSS 切换主题美术（赛博/蒸汽/默认）]
    C --> H[localStorage 持久化]
    C --> I[meta theme-color 更新]
```

---

## 4. 动手练习

> [!example] 练习 1：切换视觉主题
> 在设置页或主题页，把视觉主题从"默认"切到"赛博朋克"，观察：
> 1. `<html>` 元素的 `data-visual-theme` 变为 `cyberpunk`；
> 2. 页面背景变为深夜蓝紫，出现霓虹色和透视网格；
> 3. 刷新页面后主题保持不变（因为 localStorage 持久化）。
>
> [!success]- 预期结果
> 符合上述所有现象。

> [!question]- `themeMode` 和 `visualTheme` 有什么区别？
> - `themeMode`（system/light/dark）：控制明暗模式，影响所有颜色的亮暗；
> - `visualTheme`（default/cyberpunk/steampunk）：控制视觉风格（美术风格），与明暗独立。你可以在"深色 + 赛博朋克"或"浅色 + 蒸汽朋克"等组合中切换。

---

## 5. 相关笔记

- [[逐行-前端-根-App.tsx]]：App 组件通过 `useApp().settings.themeMode` / `visualTheme` 调用 useTheme。
- [[前端-CSS设计与主题]]：CSS 变量和主题样式的详细说明。
- [[src/styles/visual-themes.css]]：视觉主题的具体 CSS 实现。

返回 [[总览与文件清单]]。

#MiLearn #前端 #逐行代码精讲 #useTheme #主题