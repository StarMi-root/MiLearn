---
title: "逐行精讲：`android/app/src/main/res/raw/compat_polyfill.js`"
tags:
  - MiLearn
  - 逐行代码精讲
  - 安卓
source_file: android/app/src/main/res/raw/compat_polyfill.js
line_range: "1-373"
aliases:
  - compat_polyfill.js逐行精讲
---

# 逐行精讲：`android/app/src/main/res/raw/compat_polyfill.js`

> [!abstract] 本篇讲什么
> 这是 MiLearn 的 WebView 兼容垫片（polyfill/shim）。它被 `CompatWebViewClient` 注入到线上首页的 `<head>` 最前面，在老版本 Android System WebView 上补齐 `globalThis`、`Promise.allSettled`、`queueMicrotask`、`ResizeObserver`、`MediaQueryList.addEventListener`、`ElementInternals` 等 API，并额外安装一个可见的启动错误浮层。读完后你会知道每个补丁解决什么问题、有哪些简化与边界，以及为什么它必须用老语法编写。

关联教程：[[构建部署与Android]]、[[前端-React与TypeScript入门]]、[[测试与排错指南]]

## 文件职责与整体流程

- **输入**：由原生层 `CompatWebViewClient` 读取后拼进 `<script>`，在页面任何业务模块之前执行。
- **输出**：向 `window` 挂载缺失的 API；安装错误/未处理 Promise 拒绝的监听器；必要时显示红色错误浮层。
- **调用谁**：调用浏览器已有的 `Promise`、`Object.defineProperty`、`document.createElement` 等；不依赖任何第三方库。
- **被谁调用**：`CompatWebViewClient.fetchAndInject()` 把本文件内容插入 HTML；`MainActivity` 负责安装客户端。
- **本段范围**：原文件第 1-373 行，即全文。

整体是“先检查、再补缺”的结构：

1. 用 IIFE 包住全部代码，避免污染全局变量（只挂载明确的 API）。
2. 用一个 `__milearnCompatInstalled` 标志防止重复执行。
3. 按 API 逐个判断：不存在才安装，存在就完全不动。
4. 最后安装错误监听器，把老 WebView 里看不到的启动错误显示到页面上。

> [!tip] 为什么强调 ES5
> 这段脚本要在“缺少新 API 的老 WebView”上运行，所以主体使用 `var`、`function`、`for` 循环，避免箭头函数、`let`/`const`、模板字符串等新语法。真正需要这些补丁的 WebView 通常已支持尾逗号等少量 ES2017 语法，但语法基线仍然越老越安全。

## 逐行讲解

### 第 1-10 行：文件头注释与兼容目标
{{source}}
- **第 1 行** `/*`：块注释开始。注释不会被浏览器执行。
- **第 2 行**：标题，说明这是 MiLearn 的 WebView 兼容垫片。
- **第 3 行**：空注释行。
- **第 4 行**：说明线上 MiLearn 客户端使用了一些老 Android System WebView 缺失的 API。
- **第 5 行**：说明脚本会在 Web 客户端模块之前注入。
- **第 6 行**：说明目的是让登录页在这些设备上仍能启动。
- **第 7 行**：空注释行。
- **第 8 行**：要求保持 ES5 兼容，因为它要运行在“最老的、仍想支持的 WebView”上。
- **第 9 行**：继续说明这个约束的原因。
- **第 10 行** `*/`：注释结束。

### 第 11-17 行：IIFE、严格模式与防重复执行
{{source}}
- **第 11 行** `(function () {`：立即调用函数表达式（IIFE）的开始。函数定义后马上执行，内部变量不会泄漏到全局。
- **第 12 行** `'use strict';`：开启严格模式。它会禁止隐式创建全局变量、给只读属性赋值等危险操作，让错误更早暴露。
- **第 13 行**：空行。
- **第 14 行** `var w = typeof window !== 'undefined' ? window : null;`：安全地取得 `window`。`typeof window` 在变量不存在时不会抛错；如果连 `window` 都没有（例如被误拿到 Worker/Node 环境执行），就得到 `null`。
- **第 15 行** `if (!w || w.__milearnCompatInstalled) return;`：没有 `window` 就直接退出；已经安装过也退出。后者防止同一页面被注入两次时重复包装 API。
- **第 16 行** `w.__milearnCompatInstalled = true;`：打上“已安装”标记。注意它在所有补丁之前设置：如果后面的补丁中途抛异常，页面会留下“部分安装”的状态，第二次注入也不会重试。这是用简单换稳定的取舍。
- **第 17 行**：空行。

### 第 18-21 行：补 `globalThis`
{{source}}
- **第 18 行**：注释说明 Chromium 71 之前没有 `globalThis`。
- **第 19 行** `if (typeof w.globalThis === 'undefined') {`：只有确实缺失时才补，避免覆盖原生实现。用 `typeof` 判断也避免访问不存在的标识符时报错。
- **第 20 行** `w.globalThis = w;`：把 `window` 赋给 `globalThis`。在浏览器主线程里，全局对象就是 `window`，所以这是正确的等价物。
- **第 21 行** `}`：`if` 结束。

> [!note] 为什么业务代码需要它
> 一些现代库（包括打包后的依赖）会用 `globalThis` 访问全局对象。老 WebView 没有这个标识符时，模块一加载就抛 `ReferenceError`，整个 React 应用起不来。补上后，这些库就能正常初始化。

### 第 22-39 行：补 `Promise.allSettled`
{{source}}
- **第 22 行**：空行。
- **第 23 行**：注释说明 Chromium 76 之前没有 `Promise.allSettled`。
- **第 24 行** `if (w.Promise && !w.Promise.allSettled) {`：先确认 `Promise` 存在，再确认方法缺失。没有 `Promise` 的远古环境无法用这个补丁拯救，直接跳过。
- **第 25 行** `w.Promise.allSettled = function (iterable) {`：定义与原生同名的静态方法，接收一个可迭代对象（这里实际按数组处理）。
- **第 26 行** `return w.Promise.all(`：用 `Promise.all` 等待所有“已包装”的 Promise。关键在于每个包装后的 Promise 都不会 reject，所以 `all` 最终一定 resolve。
- **第 27 行** `Array.prototype.map.call(iterable, function (item) {`：借用数组的 `map` 遍历。`call` 让类数组/数组都能用；但它依赖 `length`，对 `Set`、生成器等真正的可迭代对象会得到空结果，这是简化版的限制。
- **第 28 行** `return w.Promise.resolve(item).then(`：把每个元素转成 Promise（如果本来就是 Promise 就原样返回），然后挂成功/失败两个回调。
- **第 29 行** `function (value) {`：成功回调。
- **第 30 行** `return { status: 'fulfilled', value: value };`：按规范返回 `fulfilled` 描述对象，而不是把值直接透传。
- **第 31 行** `},`：成功回调结束，尾逗号分隔下一个参数。
- **第 32 行** `function (reason) {`：失败回调。
- **第 33 行** `return { status: 'rejected', reason: reason };`：把拒绝原因包成 `rejected` 描述对象。因为这里“处理了”拒绝，外层 Promise 变成成功。
- **第 34 行** `},`：失败回调结束。
- **第 35 行** `);`：`then` 调用结束。
- **第 36 行** `}),`：`map` 的回调结束。
- **第 37 行** `);`：`Promise.all` 调用结束。
- **第 38 行** `};`：`allSettled` 函数定义结束。
- **第 39 行** `}`：`if` 结束。

> [!warning] 与原生行为的差异
> 原生 `allSettled` 接受任意可迭代对象，并且传入 `null` 时返回一个 rejected Promise；这个简化版只按 `length` 遍历，遇到 `Set` 会当成空集合，遇到 `null` 会在 `map.call` 处同步抛错。MiLearn 目前传数组，所以够用；写通用库时不能照搬。

### 第 40-52 行：补 `queueMicrotask`
{{source}}
- **第 40 行**：空行。
- **第 41 行**：注释说明 Chromium 71 之前没有 `queueMicrotask`，并提示用 Promise 兜底。
- **第 42 行** `if (!w.queueMicrotask) {`：只在缺失时安装。
- **第 43 行** `w.queueMicrotask = function (callback) {`：定义同名函数，接收一个无参回调。
- **第 44 行** `w.Promise.resolve()`：创建一个已解决的 Promise。
- **第 45 行** `.then(callback)`：把回调排进微任务队列。它会在当前同步代码执行完、浏览器渲染之前运行，语义接近 `queueMicrotask`。
- **第 46 行** `.catch(function (error) {`：如果回调抛错，`then` 返回的 Promise 会 reject，这里接住。
- **第 47 行** `w.setTimeout(function () {`：用宏任务把错误重新抛出。
- **第 48 行** `throw error;`：在定时器回调里抛出，成为“未捕获异常”，会出现在控制台/错误监听器里，而不是被 Promise 静默吞掉。
- **第 49 行** `}, 0);`：0 毫秒延迟，尽快执行。
- **第 50 行** `});`：`catch` 结束。
- **第 51 行** `};`：函数定义结束。
- **第 52 行** `}`：`if` 结束。

> [!note] 为什么不用 `setTimeout(callback, 0)`
> `setTimeout` 是宏任务，会排在渲染之后，时序比原生 `queueMicrotask` 晚很多。用 `Promise.then` 才能保持“当前任务结束、渲染之前”的微任务语义。只有错误上报才退回 `setTimeout`。

### 第 53-90 行：`ResizeObserver` 的共享状态与测量函数
{{source}}
- **第 53 行**：空行。
- **第 54 行**：注释说明 Chromium 64 之前没有 `ResizeObserver`。
- **第 55 行**：说明 MiLearn 只需要被观察元素的宽度，所以用窗口 resize 驱动的简化版就够。
- **第 56 行** `if (!w.ResizeObserver && w.document) {`：原生没有且文档存在时才安装。没有 `document` 就无法测量元素。
- **第 57 行** `var resizeObservers = [];`：保存所有仍存活的 observer 实例。闭包让下面的函数共享这个数组。
- **第 58 行**：空行。
- **第 59 行** `var emitResize = function () {`：定义“通知所有 observer”的函数。
- **第 60 行** `var observers = resizeObservers.slice();`：复制一份数组再遍历。这样回调里调用 `disconnect()` 修改原数组时，不会打乱本次循环。
- **第 61 行** `for (var i = 0; i < observers.length; i += 1) {`：逐个处理 observer。
- **第 62 行** `var observer = observers[i];`：取出当前实例。
- **第 63 行** `if (!observer || !observer.targets || observer.targets.length === 0) continue;`：跳过无效或没有目标的 observer。
- **第 64 行** `var entries = [];`：为当前 observer 收集本轮的所有条目。
- **第 65 行** `for (var j = 0; j < observer.targets.length; j += 1) {`：遍历它观察的每个元素。
- **第 66 行** `var target = observer.targets[j];`：当前被观察元素。
- **第 67 行** `var rect = target.getBoundingClientRect`：先检查元素是否有测量方法。
- **第 68 行** `? target.getBoundingClientRect()`：有就取真实布局矩形，包含宽高和相对视口的位置。
- **第 69 行** `: { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 };`：没有就退化为全 0，保证后续代码不因缺方法崩溃。
- **第 70 行** `entries.push({`：构造一个类似 `ResizeObserverEntry` 的对象。
- **第 71 行** `target: target,`：原生条目也有 `target`，指回被观察元素。
- **第 72 行** `contentRect: {`：原生条目最重要的字段之一，图表代码通常读 `entries[0].contentRect.width`。
- **第 73 行** `width: rect.width,`：元素宽度。
- **第 74 行** `height: rect.height,`：元素高度。
- **第 75 行** `top: rect.top,`：相对视口顶部的位置。
- **第 76 行** `left: rect.left,`：相对视口左侧的位置。
- **第 77 行** `right: rect.right,`：右边界。
- **第 78 行** `bottom: rect.bottom,`：下边界。
- **第 79 行** `x: rect.x || 0,`：`x` 不存在时补 0；`x` 为 0 时也得到 0，结果一样。
- **第 80 行** `y: rect.y || 0,`：同上，补 `y`。
- **第 81 行** `},`：`contentRect` 结束。
- **第 82 行** `});`：条目对象结束并推入数组。
- **第 83 行** `}`：内层 `for` 结束。
- **第 84 行** `try {`：保护回调，避免某个图表报错影响其他 observer。
- **第 85 行** `observer.callback(entries, observer);`：按原生签名调用回调，第一个参数是条目数组，第二个是 observer 自身。
- **第 86 行** `} catch (error) {`：捕获回调里的异常。
- **第 87 行**：注释说明不要让图表渲染错误破坏整个 App。
- **第 88 行** `}`：`catch` 结束，异常被有意吞掉。
- **第 89 行** `}`：外层 `for` 结束。
- **第 90 行** `};`：`emitResize` 函数定义结束。

> [!warning] 这不是完整的 `ResizeObserver`
> 真正的 `ResizeObserver` 会在元素尺寸因内容、字体、布局变化时触发；这个版本只在窗口 `resize` / `orientationchange` 时重新测量。MiLearn 的图表容器宽度基本跟随窗口，所以够用；如果以后有侧边栏折叠、字体缩放等“不改变窗口但改变元素宽度”的场景，图表可能不会立即重绘。

### 第 91-100 行：`ResizeObserver` 构造函数与 `observe`
{{source}}
- **第 91 行**：空行。
- **第 92 行** `w.ResizeObserver = function (callback) {`：定义构造函数，调用方式是 `new ResizeObserver(fn)`。
- **第 93 行** `this.callback = callback;`：保存回调。`this` 是新建的实例。
- **第 94 行** `this.targets = [];`：每个实例维护自己的目标列表。
- **第 95 行** `resizeObservers.push(this);`：把实例登记到全局数组，窗口变化时才能找到它。
- **第 96 行** `};`：构造函数结束。
- **第 97 行** `w.ResizeObserver.prototype.observe = function (target) {`：在原型上定义 `observe`，所有实例共享。
- **第 98 行** `if (this.targets.indexOf(target) === -1) this.targets.push(target);`：去重，避免同一元素被观察多次导致重复条目。
- **第 99 行** `emitResize();`：立即测量并回调一次。原生 `observe()` 也会异步触发一次初始回调；这里改成了同步，React 在 `useEffect` 里调用时可能立刻触发一次 `setState`，通常没问题，但时序与原生不同。
- **第 100 行** `};`：`observe` 结束。

> [!tip] 对应 MiLearn 的哪里
> `src/components/Charts.tsx` 里用 `new ResizeObserver(...)` 观察图表容器，读取 `entries[0]?.contentRect.width` 来设置 SVG 宽度。没有这个补丁，老 WebView 会在图表组件挂载时直接抛 `ReferenceError`。

### 第 101-113 行：`unobserve`、`disconnect` 与窗口监听
{{source}}
- **第 101 行** `w.ResizeObserver.prototype.unobserve = function (target) {`：定义取消观察单个元素的方法。
- **第 102 行** `var index = this.targets.indexOf(target);`：查找下标。
- **第 103 行** `if (index !== -1) this.targets.splice(index, 1);`：找到才删除，避免 `splice(-1, 1)` 误删最后一个。
- **第 104 行** `};`：`unobserve` 结束。
- **第 105 行** `w.ResizeObserver.prototype.disconnect = function () {`：定义断开全部观察的方法。
- **第 106 行** `this.targets.length = 0;`：清空目标列表。把 `length` 设为 0 会原地清空数组，保留数组引用。
- **第 107 行** `var index = resizeObservers.indexOf(this);`：在全局登记表中查找自己。
- **第 108 行** `if (index !== -1) resizeObservers.splice(index, 1);`：从全局表移除，之后窗口变化不再处理它。
- **第 109 行** `};`：`disconnect` 结束。
- **第 110 行**：空行。
- **第 111 行** `w.addEventListener('resize', emitResize, false);`：窗口尺寸变化时重新测量。第三个参数 `false` 表示冒泡阶段（`resize` 不冒泡，但这是常见写法）。
- **第 112 行** `w.addEventListener('orientationchange', emitResize, false);`：屏幕旋转时也重新测量；部分老 WebView 旋转后 `resize` 触发不可靠。
- **第 113 行** `}`：`if (!w.ResizeObserver && w.document)` 结束。

### 第 114-128 行：给老 `MediaQueryList` 补 `addEventListener`
{{source}}
- **第 114 行**：空行。
- **第 115 行**：注释说明老实现只有 `addListener()`。
- **第 116 行** `if (w.MediaQueryList && w.MediaQueryList.prototype) {`：确认构造函数和原型都存在。
- **第 117 行** `var mediaQueryList = w.MediaQueryList.prototype;`：缓存原型，后面反复用。
- **第 118 行** `if (!mediaQueryList.addEventListener) {`：只有缺失时才补，现代浏览器保持原生。
- **第 119 行** `mediaQueryList.addEventListener = function (type, listener) {`：定义兼容方法，签名模仿原生。
- **第 120 行** `if (type === 'change' && this.addListener) this.addListener(listener);`：只处理 `change` 事件，并调用老的 `addListener`。`this` 是具体的 `MediaQueryList` 实例。
- **第 121 行** `};`：方法结束。
- **第 122 行** `}`：`addEventListener` 判断结束。
- **第 123 行** `if (!mediaQueryList.removeEventListener) {`：同样补移除方法。
- **第 124 行** `mediaQueryList.removeEventListener = function (type, listener) {`：定义兼容方法。
- **第 125 行** `if (type === 'change' && this.removeListener) this.removeListener(listener);`：只处理 `change`，调用老的 `removeListener`。
- **第 126 行** `};`：方法结束。
- **第 127 行** `}`：`removeEventListener` 判断结束。
- **第 128 行** `}`：外层 `if` 结束。

> [!tip] 对应 MiLearn 的哪里
> `src/hooks/useTheme.ts` 里用 `window.matchMedia('(prefers-color-scheme: dark)')` 监听系统深浅色变化，并调用 `media.addEventListener('change', onChange)` / `removeEventListener`。老 WebView 只有 `addListener`，没有这段补丁就会在主题 Hook 里报错。

### 第 129-152 行：`ElementInternals` 的 ARIA 属性映射
{{source}}
- **第 129 行**：空行。
- **第 130 行**：注释说明 Chromium 77 之前没有 `ElementInternals`。
- **第 131 行**：说明 Material Web 只用其中一小部分，主要是 ARIA 反射和表单值记录。
- **第 132 行** `if (w.HTMLElement && w.HTMLElement.prototype) {`：确认 `HTMLElement` 存在，后面要往它的原型上挂 `attachInternals`。
- **第 133 行** `var ariaAttributes = {`：建立“JS 属性名 → HTML 属性名”的映射表。
- **第 134 行** `role: 'role',`：`internals.role` 对应元素的 `role` 属性（严格说 `role` 不是 ARIA 属性，但 Material 会这样用）。
- **第 135 行** `ariaLabel: 'aria-label',`：无障碍名称。
- **第 136 行** `ariaChecked: 'aria-checked',`：复选框/开关的选中状态。
- **第 137 行** `ariaDisabled: 'aria-disabled',`：禁用状态。
- **第 138 行** `ariaExpanded: 'aria-expanded',`：展开/折叠状态。
- **第 139 行** `ariaHasPopup: 'aria-haspopup',`：是否弹出菜单/对话框。
- **第 140 行** `ariaHidden: 'aria-hidden',`：是否对辅助技术隐藏。
- **第 141 行** `ariaInvalid: 'aria-invalid',`：输入是否无效。
- **第 142 行** `ariaPressed: 'aria-pressed',`：切换按钮的按下状态。
- **第 143 行** `ariaRequired: 'aria-required',`：是否必填。
- **第 144 行** `ariaSelected: 'aria-selected',`：选项卡/选项是否选中。
- **第 145 行** `ariaValueMax: 'aria-valuemax',`：范围控件最大值。
- **第 146 行** `ariaValueMin: 'aria-valuemin',`：范围控件最小值。
- **第 147 行** `ariaValueNow: 'aria-valuenow',`：范围控件当前值。
- **第 148 行** `ariaValueText: 'aria-valuetext',`：当前值的可读文本。
- **第 149 行** `ariaDescription: 'aria-description',`：补充描述（较新的 ARIA 属性）。
- **第 150 行** `ariaLabelledBy: 'aria-labelledby',`：由哪些元素提供标签。
- **第 151 行** `ariaControls: 'aria-controls',`：控制的是哪些元素。
- **第 152 行** `};`：映射表结束。

> [!note] 为什么需要这层映射
> Material Web 的组件是自定义元素，内部会通过 `this.internals.ariaLabel = '...'` 这类属性同步无障碍信息。老 WebView 没有 `ElementInternals`，组件访问 `this.internals` 会得到 `undefined`。补一个“假 internals”，把属性读写转发到真实 HTML 属性上，组件就能继续工作。

### 第 153-170 行：创建 internals 与 validity 初始值
{{source}}
- **第 153 行**：空行。
- **第 154 行** `var createInternals = function (element) {`：为某个元素创建（或取出缓存的）internals 对象。
- **第 155 行** `if (element.__milearnInternals) return element.__milearnInternals;`：每个元素只创建一次。原生 `attachInternals()` 对同一元素重复调用会抛错，这里用缓存模拟“只附加一次”的效果。
- **第 156 行**：空行。
- **第 157 行** `var validity = {`：模拟 `ValidityState` 对象。
- **第 158 行** `valueMissing: false,`：必填但为空——初始为 false。
- **第 159 行** `typeMismatch: false,`：类型不匹配（如 email 格式错误）。
- **第 160 行** `patternMismatch: false,`：不匹配 `pattern`。
- **第 161 行** `tooLong: false,`：超过最大长度。
- **第 162 行** `tooShort: false,`：低于最小长度。
- **第 163 行** `rangeUnderflow: false,`：小于最小值。
- **第 164 行** `rangeOverflow: false,`：大于最大值。
- **第 165 行** `stepMismatch: false,`：不符合步长。
- **第 166 行** `badInput: false,`：浏览器无法解析输入。
- **第 167 行** `customError: false,`：自定义校验错误。
- **第 168 行** `valid: true,`：整体是否有效，初始为 true。
- **第 169 行** `};`：`validity` 对象结束。
- **第 170 行** `var validationMessage = '';`：保存校验错误消息，初始为空串。

> [!warning] `setValidity` 只改 `valid`
> 后面的 `setValidity(flags, message)` 只会把 `validity.valid` 设为 false/true，并不会把 `flags` 里的 `valueMissing` 等字段同步到 `validity` 对象。依赖具体字段的组件可能读不到细节；MiLearn 使用的 Material 组件主要看 `valid`，所以目前够用。

### 第 171-186 行：internals 的只读 getter
{{source}}
- **第 171 行** `var internals = {`：创建模拟的 `ElementInternals` 对象。
- **第 172 行** `get form() {`：定义 `form` 属性的读取器（ES5 的 getter 语法）。
- **第 173 行** `return element.form || null;`：元素有关联表单就返回，否则返回 `null`，与原生类型一致。
- **第 174 行** `},`：`form` getter 结束。
- **第 175 行** `get labels() {`：定义 `labels` 读取器。
- **第 176 行** `return element.labels || [];`：返回关联的 `<label>` 列表；没有就返回空数组，避免调用方对 `undefined` 做遍历。
- **第 177 行** `},`：`labels` getter 结束。
- **第 178 行** `get willValidate() {`：定义“是否会参与校验”的读取器。
- **第 179 行** `return true;`：简化处理，永远返回 true。真实实现会根据 `disabled`、`readonly` 等变化。
- **第 180 行** `},`：`willValidate` getter 结束。
- **第 181 行** `get validity() {`：定义 `validity` 读取器。
- **第 182 行** `return validity;`：返回上面创建的对象。注意每次读都是同一个引用，`setValidity` 修改后调用方能立即看到。
- **第 183 行** `},`：`validity` getter 结束。
- **第 184 行** `get validationMessage() {`：定义错误消息读取器。
- **第 185 行** `return validationMessage;`：返回闭包变量当前值。
- **第 186 行** `},`：`validationMessage` getter 结束。

### 第 187-208 行：表单值与校验方法
{{source}}
- **第 187 行** `setFormValue: function () {`：模拟原生 `setFormValue()`，用于把自定义元素的值提交给表单。
- **第 188 行**：注释说明 MiLearn 通过 React 事件处理提交，不使用原生表单提交。
- **第 189 行** `},`：空实现结束。它接受任意参数但不做任何事，避免 Material 调用时抛“不是函数”。
- **第 190 行** `setValidity: function (flags, message) {`：模拟设置校验状态。
- **第 191 行** `var valid = true;`：先假设有效。
- **第 192 行** `if (flags) {`：允许 `flags` 为 `null`/`undefined`。
- **第 193 行** `for (var key in flags) {`：遍历传入的标志对象。
- **第 194 行** `if (Object.prototype.hasOwnProperty.call(flags, key) && flags[key]) {`：只处理对象自身的属性，且值为真才认为有错。用 `call` 是为了防止对象伪造 `hasOwnProperty`。
- **第 195 行** `valid = false;`：任意一个标志为真，整体无效。
- **第 196 行** `}`：内层 `if` 结束。
- **第 197 行** `}`：`for` 结束。
- **第 198 行** `}`：外层 `if` 结束。
- **第 199 行** `validity.valid = valid;`：更新整体有效性。
- **第 200 行** `validationMessage = message || '';`：保存消息；传入空值就存空串。
- **第 201 行** `},`：`setValidity` 结束。
- **第 202 行** `checkValidity: function () {`：模拟“检查是否有效”。
- **第 203 行** `return validity.valid;`：只返回布尔值。原生还会在无效时触发 `invalid` 事件，这里省略。
- **第 204 行** `},`：`checkValidity` 结束。
- **第 205 行** `reportValidity: function () {`：模拟“检查并报告”。
- **第 206 行** `return validity.valid;`：原生会弹出浏览器校验提示；这里只返回结果，不显示 UI。
- **第 207 行** `},`：`reportValidity` 结束。
- **第 208 行** `};`：`internals` 对象字面量结束。

### 第 209-224 行：把 ARIA 属性代理到真实 DOM
{{source}}
- **第 209 行**：空行。
- **第 210 行** `Object.keys(ariaAttributes).forEach(function (key) {`：遍历映射表的所有 JS 属性名。`Object.keys` 是 ES5 API，老 WebView 支持。
- **第 211 行** `var attribute = ariaAttributes[key];`：取出对应的 HTML 属性名，例如 `ariaLabel` → `aria-label`。
- **第 212 行** `Object.defineProperty(internals, key, {`：在 `internals` 上定义属性，用 getter/setter 代理，而不是存普通值。
- **第 213 行** `get: function () {`：读取时执行。
- **第 214 行** `return element.getAttribute(attribute) || '';`：从真实元素读属性；不存在时返回空串（原生很多 ARIA 反射返回 `null`，这里做了简化）。
- **第 215 行** `},`：getter 结束。
- **第 216 行** `set: function (value) {`：写入时执行。
- **第 217 行** `if (value === null || value === undefined || value === '') {`：空值表示“移除属性”。
- **第 218 行** `element.removeAttribute(attribute);`：删除 HTML 属性。
- **第 219 行** `} else {`：有值。
- **第 220 行** `element.setAttribute(attribute, String(value));`：转成字符串后写入。布尔值会变成 `"true"`/`"false"`，符合 ARIA 属性的字符串表示。
- **第 221 行** `}`：`if/else` 结束。
- **第 222 行** `},`：setter 结束。
- **第 223 行** `});`：`defineProperty` 调用结束。
- **第 224 行** `});`：`forEach` 结束。

### 第 225-243 行：最小 `CustomStateSet` 与缓存
{{source}}
- **第 225 行**：空行。
- **第 226 行**：注释说明这是一个最小的 `CustomStateSet` 类似物。
- **第 227 行**：说明 MiLearn UI 不需要 CSS 自定义状态，但引用不能是 `undefined`。
- **第 228 行** `var states = {};`：用普通对象当内部存储，键是状态名。
- **第 229 行** `internals.states = {`：挂上 `states` 属性。
- **第 230 行** `add: function (value) {`：添加状态。
- **第 231 行** `states[String(value)] = true;`：把状态名转字符串后记为 true。
- **第 232 行** `},`：`add` 结束。
- **第 233 行** `delete: function (value) {`：删除状态。
- **第 234 行** `delete states[String(value)];`：用 `delete` 移除键。
- **第 235 行** `},`：`delete` 结束。
- **第 236 行** `has: function (value) {`：查询状态。
- **第 237 行** `return Boolean(states[String(value)]);`：转成布尔值，避免返回 `undefined`。
- **第 238 行** `},`：`has` 结束。
- **第 239 行** `};`：`states` 对象结束。
- **第 240 行**：空行。
- **第 241 行** `element.__milearnInternals = internals;`：把创建好的对象缓存到元素上，下次直接复用。
- **第 242 行** `return internals;`：返回给调用方。
- **第 243 行** `};`：`createInternals` 函数结束。

> [!note] 只实现了三个方法
> 原生 `CustomStateSet` 还支持 `clear()`、`forEach()`、`size`、迭代器等。Material 当前只用到 `add`/`delete`/`has`，所以这里够用；如果组件开始遍历 states，就会缺方法。

### 第 244-259 行：安装/包装 `attachInternals`
{{source}}
- **第 244 行**：空行。
- **第 245 行** `var nativeAttachInternals = w.HTMLElement.prototype.attachInternals;`：先保存原生方法（可能为 `undefined`）。后面要包装它，不能直接覆盖后丢失原实现。
- **第 246 行** `if (!nativeAttachInternals) {`：完全没有原生实现。
- **第 247 行** `w.HTMLElement.prototype.attachInternals = function () {`：直接安装兼容版本。
- **第 248 行** `return createInternals(this);`：为当前元素创建/取出假 internals。
- **第 249 行** `};`：函数结束。
- **第 250 行** `} else {`：有原生实现。
- **第 251 行** `w.HTMLElement.prototype.attachInternals = function () {`：仍然包一层，因为原生方法在某些情况下会抛错。
- **第 252 行** `try {`：先尝试原生行为。
- **第 253 行** `return nativeAttachInternals.apply(this, arguments);`：用当前元素和原始参数调用原生方法，保留完整语义。
- **第 254 行** `} catch (error) {`：原生抛错时兜底。
- **第 255 行** `return createInternals(this);`：返回假 internals，保证组件不崩。
- **第 256 行** `}`：`catch` 结束。
- **第 257 行** `};`：包装函数结束。
- **第 258 行** `}`：`if/else` 结束。
- **第 259 行** `}`：`if (w.HTMLElement...)` 结束。

> [!warning] 原生方法为什么会抛错
> 原生 `attachInternals()` 只能对自定义元素调用，而且同一元素重复调用会抛 `NotSupportedError`。Material 组件在某些生命周期里可能重复取 internals；包装后第一次走原生，后续抛错时回退到缓存的假对象，页面不会崩。

### 第 260-270 行：补 `Object.fromEntries`
{{source}}
- **第 260 行**：空行。
- **第 261 行**：注释说明同一批老 WebView 也可能缺一些 ES2019 小方法。
- **第 262 行** `if (!Object.fromEntries) {`：只在缺失时补。
- **第 263 行** `Object.fromEntries = function (entries) {`：接收“键值对数组”。
- **第 264 行** `var result = {};`：结果对象。
- **第 265 行** `for (var i = 0; i < entries.length; i += 1) {`：按数组下标遍历。原生支持任意可迭代对象，这里只支持有 `length` 的数组/类数组。
- **第 266 行** `result[entries[i][0]] = entries[i][1];`：第一个元素当键，第二个当值；重复键后面的覆盖前面的。
- **第 267 行** `}`：`for` 结束。
- **第 268 行** `return result;`：返回新对象。
- **第 269 行** `};`：函数结束。
- **第 270 行** `}`：`if` 结束。

> [!tip] 对应 MiLearn 的哪里
> `src/pages/KnowledgePage.tsx` 用 `Object.fromEntries(SUBJECTS.map((subject) => [subject.id, 0]))` 初始化各科计数。传入的是真正的数组，所以这个简化版完全够用。

### 第 271-279 行：补 `Array.prototype.flatMap`
{{source}}
- **第 271 行**：空行。
- **第 272 行** `if (!Array.prototype.flatMap) {`：只在缺失时补。
- **第 273 行** `Array.prototype.flatMap = function (callback, thisArg) {`：定义与原生同名的方法，支持第二个 `thisArg` 参数。
- **第 274 行** `return Array.prototype.concat.apply(`：用 `concat` 把映射结果“拍平”一层。`apply` 的第一个参数是 `this`，第二个是参数数组。
- **第 275 行** `[],`：以空数组作为 `concat` 的起点，避免修改原数组。
- **第 276 行** `Array.prototype.map.call(this, callback, thisArg),`：先对当前数组做 `map`，得到“每个元素一个结果”的数组。
- **第 277 行** `);`：`concat.apply` 结束。
- **第 278 行** `};`：函数结束。
- **第 279 行** `}`：`if` 结束。

> [!note] 拍平规则
> `concat` 只会展开真正的数组，不会展开任意可迭代对象；这与原生 `flatMap` 的“只拍平一层数组”基本一致。它也不处理 `Symbol.species`，对 MiLearn 的普通数组没有影响。

### 第 280-288 行：补 `String.prototype.replaceAll`
{{source}}
- **第 280 行**：空行。
- **第 281 行** `if (!String.prototype.replaceAll) {`：只在缺失时补。
- **第 282 行** `String.prototype.replaceAll = function (search, replacement) {`：定义方法，`this` 是调用它的字符串。
- **第 283 行** `if (search instanceof RegExp) {`：原生允许用全局正则；这个简化版不支持。
- **第 284 行** `throw new TypeError('replaceAll with a RegExp is not supported by this shim');`：明确抛错，避免用 `split` 处理正则时产生难以理解的结果。
- **第 285 行** `}`：`if` 结束。
- **第 286 行** `return this.split(search).join(replacement);`：用“按搜索串切分，再用替换串连接”实现全部替换。
- **第 287 行** `};`：函数结束。
- **第 288 行** `}`：`if` 结束。

> [!warning] 与原生 `replaceAll` 的差异
> - 搜索串为空时，原生会在首尾也插入替换串；`split('')` 不会。
> - 替换串里的 `$&`、`$$` 等特殊模式，原生会解释，`join` 不会。
> - 替换参数是函数时，原生会逐个调用；`join` 会把函数转成字符串。
> MiLearn 只用简单的字符串替换，所以这些差异暂时不影响。

### 第 289-306 行：补 `Promise.prototype.finally`
{{source}}
- **第 289 行**：空行。
- **第 290 行** `if (w.Promise && !w.Promise.prototype.finally) {`：确认 Promise 存在且 `finally` 缺失。
- **第 291 行** `w.Promise.prototype.finally = function (callback) {`：在原型上定义方法。
- **第 292 行** `var Constructor = this.constructor || w.Promise;`：取出当前 Promise 的构造函数，支持子类；取不到就用全局 Promise。
- **第 293 行** `return this.then(`：`finally` 不改变原 Promise 的值/拒绝原因，所以基于 `then` 实现。
- **第 294 行** `function (value) {`：原 Promise 成功时。
- **第 295 行** `return Constructor.resolve(callback()).then(function () {`：先执行回调，等它返回的 Promise（或值）完成，再继续。
- **第 296 行** `return value;`：把原来的成功值透传下去。
- **第 297 行** `});`：内层 `then` 结束。
- **第 298 行** `},`：成功分支结束。
- **第 299 行** `function (reason) {`：原 Promise 失败时。
- **第 300 行** `return Constructor.resolve(callback()).then(function () {`：同样先执行回调并等待。
- **第 301 行** `throw reason;`：回调完成后重新抛出原来的拒绝原因，保持失败状态。
- **第 302 行** `});`：内层 `then` 结束。
- **第 303 行** `},`：失败分支结束。
- **第 304 行** `);`：外层 `then` 结束。
- **第 305 行** `};`：函数结束。
- **第 306 行** `}`：`if` 结束。

> [!note] 非函数回调
> 原生 `finally(非函数)` 会直接透传，不报错；这个实现会调用 `callback()`，如果传入 `undefined` 就抛 `TypeError`。业务代码应传函数。

### 第 307-318 行：补 `Element.prototype.replaceChildren`
{{source}}
- **第 307 行**：空行。
- **第 308 行** `if (w.Element && !w.Element.prototype.replaceChildren) {`：确认 `Element` 存在且方法缺失。
- **第 309 行** `w.Element.prototype.replaceChildren = function () {`：定义方法，参数是任意个新子节点/文本。
- **第 310 行** `while (this.firstChild) this.removeChild(this.firstChild);`：逐个删除现有子节点，直到没有第一个子节点。不能直接 `innerHTML = ''`，因为那会销毁事件监听并重新解析。
- **第 311 行** `for (var i = 0; i < arguments.length; i += 1) {`：遍历传入的每个参数。
- **第 312 行** `var child = arguments[i];`：当前参数。
- **第 313 行** `this.appendChild(`：把新节点追加到末尾。
- **第 314 行** `child && child.nodeType ? child : w.document.createTextNode(String(child)),`：如果参数是 DOM 节点（有 `nodeType`）就直接用；否则转成字符串并创建文本节点。`null` 会变成文本 `"null"`，与原生 DOMString 转换一致。
- **第 315 行** `);`：`appendChild` 结束。
- **第 316 行** `}`：`for` 结束。
- **第 317 行** `};`：函数结束。
- **第 318 行** `}`：`if` 结束。

### 第 319-351 行：可见的启动错误浮层
{{source}}
- **第 319 行**：空行。
- **第 320 行**：注释说明 MiLearn 自带的启动页把真正的错误藏在 `title` 属性里。
- **第 321 行**：说明这个固定浮层故意做成可见，方便没有 USB 调试时诊断老 WebView。
- **第 322 行**：注释结束。
- **第 323 行** `var showBootError = function (detail) {`：定义显示错误的函数，`detail` 是错误描述。
- **第 324 行** `try {`：诊断代码本身绝不能再把页面弄崩。
- **第 325 行** `if (!w.document || !w.document.documentElement) return;`：文档还没准备好就直接退出。
- **第 326 行** `var existing = w.document.getElementById('milearn-compat-error');`：查找之前是否已经显示过。
- **第 327 行** `if (existing && existing.parentNode) existing.parentNode.removeChild(existing);`：有就移除，保证只显示最新一条，避免叠一堆。
- **第 328 行**：空行。
- **第 329 行** `var box = w.document.createElement('div');`：创建浮层容器。
- **第 330 行** `box.id = 'milearn-compat-error';`：设置固定 id，方便下次查找/测试。
- **第 331 行** `box.setAttribute(`：开始设置内联样式。
- **第 332 行** `'style',`：属性名。
- **第 333 行** `'position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;' +`：固定在底部，左右留 8px，`z-index` 取 32 位有符号整数最大值，尽量盖住所有内容。
- **第 334 行** `'background:#fff3f3;color:#8b1a1a;border:1px solid #e7a0a0;' +`：浅红背景、深红文字、红色边框。
- **第 335 行** `'border-radius:10px;padding:10px;font:12px/1.55 system-ui,sans-serif;' +`：圆角、内边距、12px 字体和 1.55 行高。
- **第 336 行** `'white-space:pre-wrap;word-break:break-word;box-shadow:0 4px 18px rgba(0,0,0,.18);',`：保留换行、长单词换行、加阴影。
- **第 337 行** `);`：`setAttribute` 结束。
- **第 338 行** `var heading = w.document.createElement('strong');`：创建加粗标题。
- **第 339 行** `heading.textContent = 'MiLearn 启动错误';`：设置标题文本。用 `textContent` 而不是 `innerHTML`，避免把错误内容当 HTML 执行。
- **第 340 行** `var body = w.document.createElement('div');`：创建正文容器。
- **第 341 行** `body.textContent =`：开始设置正文文本。
- **第 342 行** `String(detail) +`：把错误详情转成字符串。
- **第 343 行** `'\nWebView: ' +`：换行后附上 WebView 标识。
- **第 344 行** `(w.navigator && w.navigator.userAgent ? w.navigator.userAgent : 'unknown');`：有 UA 就显示，方便判断 Chromium 版本；没有就写 `unknown`。
- **第 345 行** `box.appendChild(heading);`：标题加入浮层。
- **第 346 行** `box.appendChild(body);`：正文加入浮层。
- **第 347 行** `(w.document.body || w.document.documentElement).appendChild(box);`：优先挂到 `<body>`；如果 body 还没解析出来，就挂到 `<html>`。
- **第 348 行** `} catch (error) {`：诊断代码自身出错时捕获。
- **第 349 行**：注释说明绝不能让诊断逻辑掩盖原始错误。
- **第 350 行** `}`：`catch` 结束，异常被静默吞掉。
- **第 351 行** `};`：`showBootError` 函数结束。

> [!tip] 这段与 `index.html` 的启动提示配合
> `index.html` 里有一个 `#app-boot-fallback` 提示和 `fail()` 函数，会把错误写进 `title`。这个浮层则直接把错误和 UA 显示在屏幕底部，解决“手机上没法开 DevTools”的问题。两者一个温和、一个强制可见。

### 第 352-367 行：捕获脚本加载错误与运行时错误
{{source}}
- **第 352 行**：空行。
- **第 353 行** `w.addEventListener(`：开始注册 `error` 事件。
- **第 354 行** `'error',`：事件名。
- **第 355 行** `function (event) {`：事件处理函数。
- **第 356 行** `if (event && event.target && event.target !== w) {`：资源加载错误的目标是具体元素（如 `<script>`），而运行时错误的目标通常是 `window`。这里先区分。
- **第 357 行** `if (event.target.tagName === 'SCRIPT') {`：只关心脚本加载失败；图片、样式失败不弹浮层。
- **第 358 行** `showBootError('应用脚本加载失败：' + (event.target.src || ''));`：把脚本 URL 一起显示，方便判断是哪个 bundle 没加载。
- **第 359 行** `}`：内层 `if` 结束。
- **第 360 行** `return;`：资源错误处理完就返回，不再走下面的运行时错误分支。
- **第 361 行** `}`：外层 `if` 结束。
- **第 362 行** `if (event && event.message) {`：运行时错误通常有 `message`。
- **第 363 行** `showBootError(event.message);`：显示错误消息。
- **第 364 行** `}`：`if` 结束。
- **第 365 行** `},`：处理函数结束。
- **第 366 行** `true,`：使用捕获阶段。资源加载错误不冒泡，必须在捕获阶段才能监听到。
- **第 367 行** `);`：`addEventListener` 结束。

> [!note] 为什么用捕获
> `window.addEventListener('error', handler, true)` 的第三个参数为 `true` 时，事件从 `window` 向下捕获，能收到 `<script>`、`<img>` 等资源元素的加载失败。若用默认冒泡，很多资源错误根本到不了 `window`。

### 第 368-373 行：捕获未处理的 Promise 拒绝并收尾
{{source}}
- **第 368 行**：空行。
- **第 369 行** `w.addEventListener('unhandledrejection', function (event) {`：监听没有被 `.catch()` 处理的 Promise 拒绝。老 WebView 可能不支持这个事件，不支持时 `addEventListener` 只是不触发，不会报错。
- **第 370 行** `var reason = event && event.reason;`：取出拒绝原因，可能是 `Error`、字符串或任意值。
- **第 371 行** `showBootError(reason && reason.message ? reason.message : '初始化异常');`：有 `message` 就显示，否则用通用文案。
- **第 372 行** `});`：监听器结束。
- **第 373 行** `})();`：IIFE 调用结束。整个兼容层执行完毕。

> [!warning] 不会阻止控制台报错
> 这里没有调用 `event.preventDefault()`，所以未处理的 Promise 拒绝仍会在控制台显示。浮层只是“多一双眼睛”，不是错误处理器；真正的业务错误还是应该在前端代码里 `catch` 并给出用户提示。

## 易错点与修改建议

- **不要用新语法改写这个文件**：它要在老 WebView 上运行，箭头函数、`let`/`const`、可选链、模板字符串都可能直接导致语法错误，连补丁本身都执行不了。
- **`__milearnCompatInstalled` 设置得太早**：如果某个补丁初始化到一半抛异常，页面会认为“已安装”，不会重试。修改补丁时要保证各段尽量独立、失败可降级。
- **`ResizeObserver` 只在窗口变化时触发**：侧边栏折叠、字体变化等不会触发。若图表宽度出现“不跟随容器”的问题，优先检查这里，或改用真正的 polyfill。
- **`ElementInternals` 是简化实现**：`setValidity` 不同步具体 flags，`reportValidity` 不弹提示，`states` 只有三个方法。Material 升级后如果用到更多 API，需要补全。
- **`replaceAll` 不支持正则和特殊替换模式**：业务代码若传入正则或 `$&`，行为会与原生不同；要么避开，要么换用完整 polyfill。
- **错误浮层可能重复/遮挡**：每次错误都会先删旧的再建新的，只保留最新一条；它固定在底部且 `z-index` 很大，调试完应通过更新 WebView 或修复根因让它不再出现。

## 自测

> [!question]- 点击查看答案
> 1. 为什么整个文件要包在 `(function () { ... })();` 里？
>    答：形成独立作用域，内部变量（如 `resizeObservers`、`ariaAttributes`）不会变成全局变量，只把需要补的 API 明确挂到 `window` 上，避免污染页面和第三方库。
> 2. `Promise.allSettled` 的补丁如何保证“永远不会 reject”？
>    答：它把每个元素用 `Promise.resolve(item).then(成功回调, 失败回调)` 包一层，两个回调都返回普通描述对象（`fulfilled`/`rejected`），所以每个包装后的 Promise 都会 resolve；外层 `Promise.all` 自然也不会 reject。
> 3. `ResizeObserver` 补丁在什么时机通知回调？和原生有什么不同？
>    答：它在 `observe()` 时立即同步通知一次，并在窗口 `resize`/`orientationchange` 时通知；原生会在元素尺寸真正变化后异步通知。它不监听元素自身的内容/布局变化，所以侧边栏折叠等场景可能不触发。
> 4. 为什么错误监听器要用捕获阶段（第三个参数 `true`）？
>    答：脚本、图片等资源加载错误不冒泡，只有在捕获阶段经过 `window` 时才能被监听到；否则 `<script>` 加载失败时无法显示浮层。
