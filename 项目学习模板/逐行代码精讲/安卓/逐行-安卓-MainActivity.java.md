---
title: "逐行精讲：`android/app/src/main/java/com/starmi/milearn/MainActivity.java`"
tags:
  - MiLearn
  - 逐行代码精讲
  - 安卓
source_file: android/app/src/main/java/com/starmi/milearn/MainActivity.java
line_range: "1-38"
aliases:
  - MainActivity.java逐行精讲
---

# 逐行精讲：`android/app/src/main/java/com/starmi/milearn/MainActivity.java`

> [!abstract] 本篇讲什么
> `MainActivity` 是 MiLearn 安卓壳的唯一 Activity，继承 Capacitor 的 `BridgeActivity`。它在 Capacitor 完成初始化后，给内嵌 WebView 关闭缓存并换上自定义的 `CompatWebViewClient`，让老版本 Android System WebView 也能加载线上页面；同时接管返回键，让 WebView 历史优先于直接退出 App。读完后你会明白安卓启动顺序、`super.onCreate()` 为什么不能省，以及返回键为什么要这样写。

关联教程：[[构建部署与Android]]、[[项目架构总览]]、[[测试与排错指南]]

## 文件职责与整体流程

- **输入**：Android 系统创建的 `Bundle savedInstanceState`，以及 Capacitor 在 `super.onCreate()` 中搭好的 `Bridge` 与 `WebView`。
- **输出**：一个配置过的 WebView：禁用缓存、使用兼容客户端，并在按下返回键时优先回退网页历史。
- **调用谁**：`super.onCreate()` 调用 `BridgeActivity` 的初始化；`bridge.setWebViewClient()` 把客户端交给 Capacitor；`CompatWebViewClient` 再去拦截主文档并注入 polyfill。
- **被谁调用**：`AndroidManifest.xml` 把 `.MainActivity` 声明为启动 Activity，桌面点击图标后由系统实例化它。
- **本段范围**：原文件第 1-38 行，即全文。

一个极简流程：

1. 系统创建 `MainActivity` → `onCreate()`。
2. `super.onCreate()` 让 `BridgeActivity` 创建 `Bridge`、`WebView`，并开始加载 `https://milearn.starmi.cc.cd`。
3. 本类拿到 `Bridge` / `WebView`，设置 `LOAD_NO_CACHE`，替换 `WebViewClient`。
4. 用户按返回键 → 能回退就 `goBack()`，否则交给系统结束 Activity。

## 逐行讲解

### 第 1-5 行：包声明与 Android 基础导入
{{source}}
- **第 1 行** `package com.starmi.milearn;`：声明 Java 包名。它必须与文件所在目录 `java/com/starmi/milearn/` 对应，也必须与 `app/build.gradle` 里的 `namespace "com.starmi.milearn"` 一致；否则 `R` 类生成位置和运行时类名都会对不上。
- **第 2 行**：空行，用来把包声明和 import 分开，纯风格问题，不影响编译。
- **第 3 行** `import android.os.Bundle;`：导入 `Bundle`。它是 Android 用来保存/恢复 Activity 状态的键值容器，`onCreate` 的参数类型就是它。
- **第 4 行** `import android.webkit.WebSettings;`：导入 WebView 的设置类。这里只用它的静态常量 `LOAD_NO_CACHE`，不直接 new 对象。
- **第 5 行** `import android.webkit.WebView;`：导入 WebView 类型，后面声明局部变量、调用 `getSettings()`、`canGoBack()` 都要用它。

### 第 6-9 行：空行与 Capacitor 桥接类导入
{{source}}
- **第 6 行**：空行，把 Android 原生 import 和 Capacitor import 分成两组，便于阅读。
- **第 7 行** `import com.getcapacitor.Bridge;`：`Bridge` 是 Capacitor 的核心对象，负责 WebView、插件、本地服务器、配置和生命周期。`getBridge()` 返回的就是它。
- **第 8 行** `import com.getcapacitor.BridgeActivity;`：`BridgeActivity` 是 Capacitor 提供的 Activity 基类，内部已经完成 `setContentView`、加载插件、创建 `Bridge`、加载配置 URL 等工作。
- **第 9 行**：空行，分隔 import 与类声明。

> [!tip] 为什么不用普通 `Activity`
> 普通 `Activity` 只得到一个空壳。`BridgeActivity` 会在 `onCreate` 里创建 Capacitor 的 `Bridge`，把 `WebView` 放进布局，读取 `capacitor.config.ts` 生成的配置，并加载远程地址。继承它等于“站在 Capacitor 已经搭好的舞台上做微调”。

### 第 10-14 行：类声明、`onCreate` 入口与父类初始化
{{source}}
- **第 10 行** `public class MainActivity extends BridgeActivity {`：定义公开类并继承 `BridgeActivity`。因为 Manifest 里写的是 `.MainActivity`，系统会按包名找到这个类；类必须是 `public`，并且要有无参构造（Java 默认提供），否则系统无法反射实例化。
- **第 11 行** `@Override`：告诉编译器下面的方法重写了父类方法。若方法名或参数拼错，编译器会报错，而不是悄悄变成一个新方法。
- **第 12 行** `protected void onCreate(Bundle savedInstanceState) {`：重写 Activity 的生命周期入口。`protected` 与父类保持一致；`Bundle` 可能为 `null`（首次创建）或包含上次保存的状态。这里没有读取它，只是原样传给父类。
- **第 13 行** `super.onCreate(savedInstanceState);`：**最关键的一行**。它调用 `BridgeActivity.onCreate()`，后者会设置主题、加载 `capacitor_bridge_layout_main` 布局、读取插件、创建 `Bridge`，并在 `Bridge` 构造过程中调用 `webView.loadUrl(appUrl)` 开始加载线上页面。没有这一行，`getBridge()` 会返回 `null`，后面全部失效。
- **第 14 行**：空行，分隔父类初始化与本类的微调逻辑。此时 WebView 已经存在，但网络请求通常还没真正完成，所以下面替换客户端还来得及。

> [!warning] 顺序不能反
> 不能把 `getBridge()` 放到 `super.onCreate()` 之前。`Bridge` 是在父类 `onCreate` 里创建的；提前调用只会拿到 `null`。同样，`setContentView` 也不该在本类里再调用，否则会把 Capacitor 准备好的 WebView 布局替换掉。

### 第 15-20 行：取得 `Bridge` 与 `WebView` 并做空值保护
{{source}}
- **第 15 行** `Bridge bridge = getBridge();`：从父类取得 Capacitor 桥接对象。`getBridge()` 是 `BridgeActivity` 提供的 getter，返回字段 `bridge`。
- **第 16 行** `if (bridge == null) return;`：防御性检查。正常情况下 `super.onCreate()` 后不会为 `null`；但如果 Capacitor 初始化失败、布局加载失败或未来框架行为变化，直接返回可以避免空指针崩溃。代价是后面的兼容补丁不会生效，App 会以“没有自定义客户端”的默认状态继续。
- **第 17 行**：空行。
- **第 18 行** `WebView webView = bridge.getWebView();`：从 `Bridge` 取出真正的 WebView。Capacitor 的布局里有一个 `WebView`，`Bridge` 持有它的引用。
- **第 19 行** `if (webView == null) return;`：再次防御。若 WebView 没创建成功，后面的 `getSettings()` 会抛 `NullPointerException`，所以先挡掉。
- **第 20 行**：空行。

> [!note] 这两个 `return` 不是“正常业务分支”
> 它们更像安全带：正常用户永远不该走到。真的走到时，App 可能显示空白页或 Capacitor 的错误页，但至少不会立刻崩溃。排查时可以在 `return` 前加日志，确认是哪一步为空。

### 第 21-27 行：禁用缓存并替换 WebViewClient
{{source}}
- **第 21 行**：注释开始，说明老版本 Android System WebView 缺少当前 MiLearn 前端包使用的几个 API。
- **第 22 行**：继续说明要在“实时页面加载之前”安装 shim（兼容垫片）。
- **第 23 行**：说明首次加载绕过 WebView 缓存，这样即使之前缓存过旧版页面，补丁也会生效。
- **第 24 行**：注释结束。
- **第 25 行** `webView.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);`：把 WebView 缓存模式设为“不使用缓存，尽量走网络”。`getSettings()` 返回 `WebSettings`，`LOAD_NO_CACHE` 是静态常量。这样主文档会重新请求，`CompatWebViewClient` 才有机会拦截并注入 polyfill。
- **第 26 行** `bridge.setWebViewClient(new CompatWebViewClient(bridge, this));`：创建自定义客户端并交给 Capacitor。`setWebViewClient` 不只是保存字段，它内部还会调用 `webView.setWebViewClient(client)`，所以新的拦截逻辑立即生效。传入 `bridge` 让子类能调用 `super` 的本地服务器逻辑，传入 `this` 作为 `Context` 用来读取 `res/raw/compat_polyfill.js`。
- **第 27 行** `}`：`onCreate` 方法结束。

> [!warning] `LOAD_NO_CACHE` 是全局设置
> 注释说的是“首次加载”，但 `setCacheMode` 会一直影响这个 WebView 后续的加载：图片、JS、CSS 也可能每次都走网络，流量和首屏时间会增加。它换来的是“旧页面缓存不会绕过补丁”。如果以后要优化，可以只在启动阶段临时禁用缓存，页面加载完成后再恢复 `LOAD_DEFAULT`。

> [!tip] 为什么客户端要继承 `BridgeWebViewClient`
> Capacitor 的默认客户端负责把 `capacitor://localhost`、`https://localhost` 等本地请求交给 `WebViewLocalServer`，还负责插件注入、错误页和页面监听。`CompatWebViewClient` 继承它并在 `super.shouldInterceptRequest()` 之后做文章，才不会把 Capacitor 自己的请求链路弄丢。

### 第 28-38 行：返回键优先回退网页历史
{{source}}
- **第 28 行**：空行，分隔两个生命周期方法。
- **第 29 行** `@Override`：表示重写父类的 `onBackPressed()`。
- **第 30 行** `public void onBackPressed() {`：Android 旧版返回键回调。用户按系统返回键/返回手势时，系统会调用它。
- **第 31 行** `WebView webView = getBridge() != null ? getBridge().getWebView() : null;`：三元表达式先判断 `Bridge` 是否存在，再取 WebView，否则给 `null`。这样即使 Bridge 还没建好或已销毁，也不会空指针。这里调用了两次 `getBridge()`，逻辑上可以改成局部变量，但当前写法很短，性能影响可以忽略。
- **第 32 行** `if (webView != null && webView.canGoBack()) {`：只有 WebView 存在且确实有历史记录时才进入。`canGoBack()` 由 WebView 维护的浏览历史决定。
- **第 33 行** `webView.goBack();`：回退一页。对 SPA 来说，这会触发浏览器的 `popstate`，前端路由据此切换页面；如果是普通多页导航，则回到上一张页面。
- **第 34 行** `return;`：回退后直接结束方法，**不能**再调用 `super.onBackPressed()`，否则 Activity 会同时被关闭。
- **第 35 行** `}`：`if` 结束。
- **第 36 行** `super.onBackPressed();`：没有网页历史时交给父类。默认行为是结束当前 Activity；因为 Manifest 用了 `singleTask`，任务会被移到后台，而不是把整个任务栈清空。
- **第 37 行** `}`：`onBackPressed` 方法结束。
- **第 38 行** `}`：`MainActivity` 类结束。

> [!warning] `onBackPressed()` 已标记为废弃
> 在 Android 13（API 33）以后，系统推荐使用 `OnBackInvokedDispatcher` / 预测性返回。当前 Manifest 没有显式开启 `android:enableOnBackInvokedCallback`，所以这套旧回调仍然工作。若未来开启预测性返回，需要把这段逻辑迁到 `OnBackPressedCallback`，否则可能收不到返回事件。

## 易错点与修改建议

- **不要删掉 `super.onCreate(savedInstanceState)`**：`Bridge`、WebView、插件都在父类里创建；删掉后 `getBridge()` 为 `null`，App 直接白屏。
- **不要在 `super.onCreate()` 之前取 Bridge**：那时字段还没赋值。所有微调都应放在 `super` 之后。
- **不要把 `CompatWebViewClient` 改成普通 `WebViewClient`**：会丢掉 Capacitor 的本地服务器、错误页和页面监听，插件与本地资源可能失效。
- **`LOAD_NO_CACHE` 会影响所有资源**：如果以后发现流量大、页面慢，可以改成只对主文档做 `no-store`（客户端已经设置了响应头），加载完成后再恢复默认缓存模式。
- **返回键逻辑要保留 `return`**：回退网页后继续执行 `super.onBackPressed()` 会直接把 App 关掉，表现为“按一下返回，页面退一格但 App 也退出”。

## 自测

> [!question]- 点击查看答案
> 1. 为什么 `onCreate` 里必须先调用 `super.onCreate(savedInstanceState)`？
>    答：`BridgeActivity` 在它的 `onCreate` 中创建 `Bridge`、加载布局和 WebView、读取插件并开始加载页面。不调用父类，`getBridge()` 就是 `null`，后面的缓存和客户端设置都无从谈起。
> 2. `setCacheMode(LOAD_NO_CACHE)` 与 `CompatWebViewClient` 是什么关系？
>    答：前者保证主文档尽量重新走网络，避免 WebView 直接拿旧缓存；后者拦截这次主文档请求，在 HTML 的 `<head>` 里注入 polyfill。两者配合，才能确保老 WebView 拿到带补丁的页面。
> 3. 用户按返回键时，什么时候 App 会真正退出？
>    答：当 `webView` 为 `null`，或 `canGoBack()` 为 `false`（没有可回退的网页历史）时，会执行 `super.onBackPressed()`，默认结束当前 Activity，App 退到后台/关闭。
