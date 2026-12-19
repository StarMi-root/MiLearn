---
title: 前端-CSS设计与主题
tags:
  - MiLearn
  - 前端
  - CSS
  - 主题
aliases:
  - CSS 与主题
  - 响应式设计
---

# 前端 CSS、响应式设计与主题

> [!abstract] 本篇目标
> 理解项目为什么不用现成 UI 组件库、CSS 文件如何分工、颜色变量如何让三套视觉主题共存，以及如何保证移动端不横向溢出。

## 1. 样式文件分工

项目样式都在 `src/styles/`，按职责拆分：

| 文件 | 职责 | 你可以在这里找什么 |
| --- | --- | --- |
| `index.css` | 汇总引入其他样式 | 样式加载顺序 |
| `tokens.css` | Material 3 设计令牌、字体、圆角、阴影、按钮/输入框变量 | 颜色与基础尺寸变量 |
| `base.css` | 全局重置、字体、基础元素、滚动条、减弱动效 | 通用基础规则 |
| `layout.css` | 应用外壳、导航轨、顶栏、页面容器、移动端框架 | 大布局 |
| `components.css` | 卡片、按钮、表单、弹层、图标等通用组件 | 组件级样式 |
| `pages.css` | 各业务页面专属布局（首页、分析、主题页等） | 页面样式 |
| `study.css` | 辅助学习模式页面的样式 | 知识库、抽问、错题等 |
| `visual-themes.css` | 赛博朋克、蒸汽朋克对 Material 令牌和装饰的覆盖 | 换肤细节 |

这样分工的好处是：找样式时先判断“是全局变量、布局、通用组件还是某个页面”，不用在一个巨大 CSS 文件里翻找。

## 2. 设计令牌：不要到处写死颜色

`tokens.css` 里定义了 Material 3 语义角色，例如：

```css
:root {
  --md-sys-color-primary: #155db2;
  --md-sys-color-on-primary: #ffffff;
  --md-sys-color-primary-container: #dbe2fd;
  --md-sys-color-surface: #f8f9ff;
  --md-sys-color-on-surface: #1a1b1f;
  --md-sys-color-outline-variant: #c3c6d3;
  --md-sys-color-error: #b3261e;

  --mileen-shadow-2: 0 4px 14px color-mix(in srgb, var(--md-sys-color-shadow) 10%, transparent);
  --md-sys-shape-corner-medium: 16px;
}
```

组件样式应该使用 `var(--md-sys-color-surface)` 这样的变量，而不是写死 `#fff`。这样：

- 深色模式只需在 `[data-theme='dark']` 下覆盖令牌，组件样式不用重写。
- 视觉主题只需覆盖同一组令牌，保证所有组件自动换色。
- 语义清楚：`primary` 是主色，`on-primary` 是“放在主色上的文字/图标颜色”，`container` 是容器色。

可以把它想成装修时的“墙面漆色卡”：房间里的家具都引用“主墙色”，换整本色卡就能换风格，不用每件家具重新刷。

## 3. 明暗模式与视觉主题是两条独立轴

MiLearn 有两组独立设置：

1. **明暗模式** `themeMode`: `'system' | 'light' | 'dark'`
2. **视觉主题** `visualTheme`: `'default' | 'cyberpunk' | 'steampunk'`

`src/hooks/useTheme.ts` 负责应用：

```ts
root.dataset.theme = next;                 // data-theme="light|dark"
root.dataset.visualTheme = visualTheme;    // data-visual-theme="default|cyberpunk|steampunk"
root.style.colorScheme = next;
```

同时把偏好写入 `localStorage`：

- `mileen-theme`
- `mileen-visual-theme`

还会更新多个 `<meta name="theme-color">`，让浏览器地址栏/状态栏颜色跟随主题。

### 3.1 `system` 模式如何工作

`resolveTheme('system')` 使用：

```ts
window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
```

并监听媒体查询的 `change` 事件：系统切换深色时页面实时更新。非 `system` 模式不监听。

### 3.2 两套视觉主题

- **默认**：Material 3 蓝紫色系，干净、清晰。
- **赛博朋克**（`src/assets/themes/cyberpunk-city.svg`）：以深夜蓝紫、霓虹粉青、透视网格、HUD 仪表为灵感，颜色覆盖 + 直角/细边装饰。
- **蒸汽朋克**（`src/assets/themes/steampunk-clockwork.svg`）：黄铜齿轮、压力表、羊皮纸、旧车票风格，颜色与装饰叠加。

视觉主题与明暗模式可以自由组合：例如“赛博朋克 + 浅色”“蒸汽朋克 + 深色”。`visual-themes.css` 中既有 `:root[data-visual-theme='cyberpunk']`，也有 `:root[data-visual-theme='cyberpunk'][data-theme='dark']` 深层覆盖。

> [!tip] 为什么插画用本地 SVG？
> 不依赖外部图片或网络资源，离线/弱网也能显示，也不会因为第三方资源失效破坏主题。项目中两套主题的插画位于 `src/assets/themes/`，其余装饰主要由 CSS 绘制。

## 4. 响应式布局与“不横向溢出”

### 4.1 常见断点

项目在 `layout.css`、`pages.css`、`study.css` 中使用多档 `@media` 查询（例如 1180px、980px、900px、700px、600px、420px、390px 等）逐步调整：

- 桌面多栏 → 平板/窄屏单栏；
- 侧边导航收起 → 移动端改底栏和抽屉；
- 卡片网格列数减少或改横向滚动列表；
- 弹层从侧边/居中改为底部 Sheet；
- 字体、内边距、图标按钮尺寸缩小但保持可点击。

### 4.2 移动端横屏溢出的常见原因

横向滚动条通常不是“屏幕太小”，而是某个元素比屏幕宽：

1. 固定宽度（如 `width: 720px`）没有 `max-width: 100%`。
2. Flex/Grid 子项默认 `min-width: auto`，长内容不肯收缩。
3. 超长英文单词、URL、无空格字符串不换行。
4. `padding`/`border` 在 `content-box` 下撑大宽度。
5. 绝对定位元素、负边距或过宽的 `100vw` 元素。

排查时可以：

```js
// 在浏览器控制台临时找出比视口宽的元素
[...document.querySelectorAll('*')]
  .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
  .slice(0, 20)
  .map((el) => [el.tagName, el.className, el.getBoundingClientRect().width]);
```

常见修复原则：

- 容器 `max-width: 100%`，需要时 `min-width: 0`（Flex/Grid 子项）。
- 长文本使用 `overflow-wrap: anywhere; word-break: break-word;` 或合理的截断省略。
- 表格/代码/公式区域允许局部横向滚动，而不是撑宽整个页面。
- 弹层宽度用 `min(100% - 32px, 720px)` 之类的自适应写法。
- 使用 `box-sizing: border-box`（项目基础样式应已设置）。
- 修改布局后，在真实手机或开发者工具的设备模式下，用 **390px / 360px / 320px** 宽度检查所有主要页面和弹层。

> [!warning] 不要用 `overflow-x: hidden` 掩盖问题
> 它可能让内容被裁掉而不是真正适配。优先找到超宽元素并让布局自适应；仅对确实需要装饰裁切的容器局部使用。

## 5. 动效与可访问性

- **过渡动画**：项目定义 `--mileen-ease-spring`、`--mileen-ease-emphasized` 等缓动变量，页面切换和侧边栏展开使用过渡。
- **减弱动效**：`base.css` 和 `pages.css` 里有 `@media (prefers-reduced-motion: reduce)`，当用户系统设置“减少动态效果”时缩短/取消动画。
- **焦点可见**：交互元素保留 `:focus-visible` 样式，键盘 Tab 能看到当前位置。
- **触控目标**：移动端按钮保持足够尺寸；底部栏考虑安全区 `env(safe-area-inset-bottom)` 一类留白。
- **颜色对比**：Material 3 的 `on-*` 角色就是为保证在对应背景上可读；新增颜色时尽量成对覆盖。
- **主题不破坏语义**：背景、文字、描边、错误色一一对应，不要只改 `primary` 不改 `on-primary`。

## 6. 修改样式的推荐流程

1. 确定你改的是哪一层：全局令牌、布局、通用组件，还是某页面。
2. 优先复用现有 CSS 变量和工具类；确实需要新颜色时同时提供浅色/深色/三套主题的值。
3. 不写超长选择器、少用 `!important`；优先提高结构清晰度。
4. 检查浅色、深色、默认、赛博朋克、蒸汽朋克五组组合中的至少典型组合。
5. 检查桌面、390px、360px 窄屏，尤其是弹层打开时的滚动与关闭按钮是否可见。
6. 运行 `npm run check` 和 `npm run build` 确认没有破坏构建。

> [!example] 给卡片加一个新的信息块
> 优先使用已有的 `.card`、圆角/阴影/表面色变量，而不是重新写一套背景和边框；这样它会自动跟随深浅模式和视觉主题。

## 7. 动手练习

> [!example] 练习 1：追踪一个颜色变量
> 在 `tokens.css` 找到 `--md-sys-color-primary`，再在 `src/styles` 中搜索谁使用了它，并打开浏览器 Elements 面板查看 `:root` 上的 CSS 变量当前值。

> [!success]- 参考观察
> 默认浅色主题下 `--md-sys-color-primary` 是蓝色系；切换到深色或赛博朋克后，`:root` 上的同名变量被覆盖为新的值，按钮/导航高亮等使用该变量的组件会自动变色。

> [!example] 练习 2：找出横向溢出
> 打开任意页面，切到窄屏（例如 360px），在控制台运行上面的排查代码，记录是否有元素超出视口。再检查弹出层打开时是否仍能正常滚动。

> [!question]- 为什么主题切换要同时设置 `data-theme` 和 `data-visual-theme`？
> `data-theme` 只表达明暗模式，`data-visual-theme` 表达视觉风格；CSS 可以分别匹配两者，也能组合匹配（如赛博朋克+深色），互相独立、互不覆盖设置状态。

## 8. 相关笔记

- [[前端-界面结构与路由]]
- [[核心-状态管理与数据流]]
- [[综合练习-从零添加小功能]]

返回 [[学习地图]]。

#MiLearn #前端 #CSS #主题
