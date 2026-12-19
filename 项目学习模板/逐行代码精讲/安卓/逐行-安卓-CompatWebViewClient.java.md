---
title: "逐行精讲：`android/app/src/main/java/com/starmi/milearn/CompatWebViewClient.java`"
tags:
  - MiLearn
  - 逐行代码精讲
  - 安卓
source_file: android/app/src/main/java/com/starmi/milearn/CompatWebViewClient.java
line_range: "1-159"
aliases:
  - CompatWebViewClient.java逐行精讲
---

# 逐行精讲：`android/app/src/main/java/com/starmi/milearn/CompatWebViewClient.java`

> [!abstract] 本篇讲什么
> 这个类在 Capacitor 默认 WebView 客户端之上加了一层“主文档拦截器”：当 WebView 要打开 MiLearn 线上首页时，它用原生 `HttpURLConnection` 自己把 HTML 取回来，在 `<head>` 开头插入 `compat_polyfill.js`，再把改好的 HTML 作为响应交还给 WebView。这样即使设备上的 Android System WebView 很旧、缺少 `Promise.allSettled`、`ResizeObserver` 等 API，页面脚本也有机会先拿到补丁。读完后你会理解拦截时机、请求头/Cookie 的转发、gzip 处理、HTML 注入位置，以及失败时为什么要“放行原页面”。

关联教程：[[构建部署与Android]]、[[项目架构总览]]、[[测试与排错指南]]

## 文件职责与整体流程

- **输入**：WebView 发出的 `WebResourceRequest`（这里只关心主框架、GET、目标主机为 `milearn.starmi.cc.cd`、路径为 `/` 或 `/index.html` 的请求）。
- **输出**：一个 `WebResourceResponse`，内容是“原 HTML + 注入的 `<script>polyfill</script>`”；如果任何一步失败，返回 `null`，让 WebView 按原样加载。
- **调用谁**：`super.shouldInterceptRequest()` 先让 Capacitor 的本地服务器处理本地资源；`fetchAndInject()` 用 `HttpURLConnection` 请求线上 HTML；`readPolyfill()` 读取 `res/raw/compat_polyfill.js`。
- **被谁调用**：`MainActivity.onCreate()` 里 `bridge.setWebViewClient(new CompatWebViewClient(...))` 把它安装到 WebView；之后 WebView 在后台线程回调 `shouldInterceptRequest`。
- **本段范围**：原文件第 1-159 行，即全文。

流程可以概括为：

1. 先问 Capacitor：这个请求是不是你的本地服务器要处理的？是就直接返回。
2. 只挑“主框架 + GET + 正确主机 + 首页路径”的请求。
3. 自己发 HTTP 请求，带上 WebView 的 UA 和 Cookie。
4. 读完整 HTML，处理 gzip，转成 UTF-8 字符串。
5. 在 `<head ...>` 后面插入 `<script>polyfill</script>`。
6. 用 `WebResourceResponse` 返回 200，并加上禁止缓存的响应头。
7. 任何异常都记录日志并返回 `null`，让原页面照常加载。

## 逐行讲解

### 第 1-6 行：包声明与 Android 基础导入
{{source}}
- **第 1 行** `package com.starmi.milearn;`：与目录和其他 Java 文件保持同一个包，`MainActivity` 才能直接引用这个类而不需要 import。
- **第 2 行**：空行。
- **第 3 行** `import android.content.Context;`：构造函数需要 `Context` 来访问 `Resources`，进而读取 `R.raw.compat_polyfill`。
- **第 4 行** `import android.net.Uri;`：`WebResourceRequest.getUrl()` 返回 `Uri`，后面用 `getHost()`、`getPath()` 做过滤。
- **第 5 行** `import android.util.Log;`：失败时用 `Log.w` 输出警告，方便在 Logcat 里定位兼容层问题。
- **第 6 行**：空行。

### 第 7-13 行：WebView 相关导入与 Capacitor 基类
{{source}}
- **第 7 行** `import android.webkit.WebResourceRequest;`：新版 `shouldInterceptRequest` 的参数类型，包含 URL、方法、是否主框架等信息。
- **第 8 行** `import android.webkit.WebResourceResponse;`：拦截成功后要构造的响应对象，可以携带状态码、头、MIME 和输入流。
- **第 9 行** `import android.webkit.WebView;`：方法参数类型，也用来读取 `WebSettings` 里的 User-Agent。
- **第 10 行**：空行，分隔 Android WebKit 与 Capacitor。
- **第 11 行** `import com.getcapacitor.Bridge;`：构造函数把它传给父类，父类用它访问 Capacitor 的本地服务器和监听器。
- **第 12 行** `import com.getcapacitor.BridgeWebViewClient;`：本类继承它，从而保留 Capacitor 默认的本地资源处理、错误页和页面生命周期回调。
- **第 13 行**：空行。

### 第 14-25 行：Java IO、网络与字符集导入
{{source}}
- **第 14 行** `import java.io.ByteArrayInputStream;`：把注入后的 HTML 字节数组包装成 `InputStream`，交给 `WebResourceResponse`。
- **第 15 行** `import java.io.ByteArrayOutputStream;`：在内存里累积从网络读到的字节；HTML 只有几十 KB，放内存没问题。
- **第 16 行** `import java.io.IOException;`：`fetchAndInject` 声明可能抛出 IO 异常，由上层统一捕获。
- **第 17 行** `import java.io.InputStream;`：网络流和 gzip 包装流都用这个类型接收。
- **第 18 行** `import java.net.HttpURLConnection;`：用 JDK 自带的 HTTP 客户端发请求，不引入 OkHttp 等额外依赖。
- **第 19 行** `import java.net.URL;`：把字符串 URL 转成可 `openConnection()` 的对象。
- **第 20 行** `import java.nio.charset.StandardCharsets;`：用 `UTF_8` 常量做字节与字符串转换，避免平台默认编码差异。
- **第 21 行** `import java.util.HashMap;`：构造响应头 `Map`。
- **第 22 行** `import java.util.Locale;`：`toLowerCase(Locale.US)` 做与语言环境无关的大小写转换，避免土耳其语等 Locale 把 `I` 转成奇怪字符。
- **第 23 行** `import java.util.Map;`：`WebResourceResponse` 的响应头参数类型。
- **第 24 行** `import java.util.zip.GZIPInputStream;`：服务器即使返回 gzip，也能在本地解压。
- **第 25 行**：空行。

### 第 26-33 行：类级 Javadoc
{{source}}
- **第 26 行** `/**`：Javadoc 注释开始，描述这个类的用途。
- **第 27 行**：说明它给“实时页面”加一个很小的兼容垫片，面向老 Android WebView。
- **第 28 行**：空注释行，分段。
- **第 29 行**：说明主文档由原生层抓取一次。
- **第 30 行**：说明 polyfill 被插入到应用模块之前。
- **第 31 行**：说明修改后的 HTML 交还给 WebView。
- **第 32 行**：说明抓取失败时返回 `null`，让 WebView 加载原始文档。
- **第 33 行** `*/`：注释结束。Javadoc 不参与运行，但它准确概括了“成功注入、失败放行”的设计。

### 第 34-39 行：类声明与字段
{{source}}
- **第 34 行** `public class CompatWebViewClient extends BridgeWebViewClient {`：继承 Capacitor 的客户端。这样 `super.shouldInterceptRequest()` 仍然能处理 `capacitor://localhost` 等本地请求，不会因为自定义而丢掉 Capacitor 的能力。
- **第 35 行** `private static final String TAG = "MiLearnCompat";`：Logcat 过滤标签。`static final` 表示所有实例共享、不可变。
- **第 36 行** `private static final String REMOTE_HOST = "milearn.starmi.cc.cd";`：只拦截这个主机。它与 `capacitor.config.ts` 里的 `server.url` 对应；换域名时这里必须同步修改，否则注入不会发生。
- **第 37 行**：空行。
- **第 38 行** `private final Context context;`：保存 Context，当前只在构造函数里读 polyfill 时使用；保留字段方便以后扩展。
- **第 39 行** `private final String polyfill;`：启动时一次性读入的 JS 文本。之后每次拦截都复用，避免反复读磁盘。

> [!warning] 主机名是硬编码的
> 如果线上域名从 `milearn.starmi.cc.cd` 换成别的地址，`REMOTE_HOST` 不同步就会“静默失效”：页面照常打开，但老 WebView 仍可能因为缺 API 白屏。排查时先确认 `capacitor.config.ts` 的 `server.url` 与这里一致。

### 第 40-46 行：构造函数与预读 polyfill
{{source}}
- **第 40 行**：空行。
- **第 41 行** `public CompatWebViewClient(Bridge bridge, Context context) {`：`MainActivity` 用 `new CompatWebViewClient(bridge, this)` 创建它。
- **第 42 行** `super(bridge);`：必须先调用父类构造，把 `Bridge` 交给 `BridgeWebViewClient`，否则父类的本地服务器逻辑没有依赖。
- **第 43 行** `this.context = context;`：保存 Context。这里传进来的是 Activity，生命周期与 WebView 一致，不会造成长期泄漏。
- **第 44 行** `this.polyfill = readPolyfill(context);`：在构造时同步读取 `res/raw/compat_polyfill.js`。文件只有十几 KB，放在主线程读一次可以接受；如果以后变成大文件，应该改成懒加载或后台预读。
- **第 45 行** `}`：构造函数结束。
- **第 46 行**：空行。

### 第 47-52 行：重写拦截入口并先让父类处理
{{source}}
- **第 47 行** `@Override`：重写 `WebViewClient.shouldInterceptRequest(WebView, WebResourceRequest)`。这个回调可能在工作线程执行，不能假设自己在主线程。
- **第 48 行** `public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {`：返回非 `null` 表示“我来提供响应”，WebView 不再走网络；返回 `null` 表示“按正常流程加载”。
- **第 49 行** `WebResourceResponse localResponse = super.shouldInterceptRequest(view, request);`：先让 Capacitor 的 `WebViewLocalServer` 处理。它会识别本地资源、Capacitor 内部代理等请求。
- **第 50 行** `if (localResponse != null) return localResponse;`：父类已经给出响应就直接返回。这样本地资源、插件注入等逻辑保持原样，不会被我们的远程 HTML 逻辑覆盖。
- **第 51 行**：空行。
- **第 52 行** `if (request == null || !request.isForMainFrame()) return null;`：只处理主框架文档。`isForMainFrame()` 为 `false` 的 iframe、图片、XHR 等一律放行；`request` 为空时也放行，避免空指针。

> [!tip] 为什么先调用 `super`
> 如果反过来先判断远程主机，再调用 `super`，那么所有非远程请求都会绕过 Capacitor 的本地服务器。当前顺序保证：Capacitor 优先，兼容层只处理“父类不处理、且是 MiLearn 首页主文档”的那一类请求。

### 第 53-57 行：只接受 GET 与目标主机
{{source}}
- **第 53 行** `if (!"GET".equalsIgnoreCase(request.getMethod())) return null;`：只拦截 GET。POST、HEAD 等不碰；把常量写在前面可以避免 `getMethod()` 为 `null` 时抛空指针。
- **第 54 行**：空行。
- **第 55 行** `Uri uri = request.getUrl();`：取出请求地址。`Uri` 包含 scheme、host、path、query 等部分。
- **第 56 行** `if (uri == null || !REMOTE_HOST.equalsIgnoreCase(uri.getHost())) return null;`：主机必须完全匹配（忽略大小写）。这里没有检查 scheme 和端口：理论上 `http://milearn.starmi.cc.cd:8080/` 也会被拦截，但 Manifest 默认禁止明文 HTTP，实际影响很小；更严谨可以再加 `https` 和端口判断。
- **第 57 行**：空行。

### 第 58-64 行：只处理首页路径，并确认 polyfill 可用
{{source}}
- **第 58 行** `String path = uri.getPath();`：取路径部分，例如 `/`、`/index.html`、`/api/login`。
- **第 59 行** `if (path != null && !path.isEmpty() && !"/".equals(path) && !"/index.html".equals(path)) {`：如果不是根路径、不是空路径、也不是 `/index.html`，就进入分支。
- **第 60 行** `return null;`：其他路径不注入。这样 `/api/...`、静态资源、SPA 深链接都不会被误当成 HTML 主文档。代价是：如果用户直接从 `https://milearn.starmi.cc.cd/some/deep/link` 冷启动，兼容补丁不会注入；当前 App 入口是根路径，所以不受影响。
- **第 61 行** `}`：`if` 结束。
- **第 62 行**：空行。
- **第 63 行** `if (polyfill.isEmpty()) return null;`：如果读取资源失败（`readPolyfill` 返回空串），就不要做无意义的抓取，直接让 WebView 正常加载。这是“失败开放”而不是“失败拦截”。
- **第 64 行**：空行。

### 第 65-72 行：抓取并注入，异常时放行原页面
{{source}}
- **第 65 行** `try {`：把网络和字符串处理包在异常保护里。`shouldInterceptRequest` 抛异常会破坏 WebView 加载，所以必须兜底。
- **第 66 行** `return fetchAndInject(view, uri.toString());`：真正干活的方法，传入 WebView（为了读 UA）和完整 URL（保留 query）。
- **第 67 行** `} catch (Exception error) {`：捕获所有异常，包括 `IOException`、`ClassCastException`、内存不足以外的运行时异常。
- **第 68 行** `Log.w(TAG, "Could not inject the WebView compatibility shim", error);`：用警告级别记录，附带异常堆栈。Logcat 里过滤 `MiLearnCompat` 就能看到。
- **第 69 行** `return null;`：返回 `null` 后 WebView 会自己重新请求原地址。也就是说失败时最多多一次请求，页面仍能打开（只是没有补丁）。
- **第 70 行** `}`：`catch` 结束。
- **第 71 行** `}`：方法结束。
- **第 72 行**：空行。

> [!warning] 失败会“请求两次”
> 原生层已经抓过一次 HTML，失败后返回 `null`，WebView 还会再抓一次。网络差时用户可能感觉首屏更慢。这是为了保证“兼容层坏了也不能让 App 打不开”而做的取舍。

### 第 73-82 行：建立连接与基础请求头
{{source}}
- **第 73 行** `private WebResourceResponse fetchAndInject(WebView view, String url) throws IOException {`：私有方法，声明可能抛 `IOException`，由上面的 `try/catch` 统一处理。
- **第 74 行** `HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();`：打开连接并强转。HTTPS 时实际对象是 `HttpsURLConnection`，它是 `HttpURLConnection` 的子类，所以强转安全。
- **第 75 行** `connection.setConnectTimeout(15000);`：建立 TCP 连接最多等 15 秒。
- **第 76 行** `connection.setReadTimeout(20000);`：连接建立后，两次读取之间最多等 20 秒。两者共同避免无限卡住。
- **第 77 行** `connection.setInstanceFollowRedirects(true);`：让 `HttpURLConnection` 自动跟随 3xx 重定向。最终拿到的通常是 200。
- **第 78 行** `connection.setRequestMethod("GET");`：显式声明 GET。虽然默认就是 GET，写出来更清晰。
- **第 79 行** `connection.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");`：告诉服务器优先返回 HTML，和浏览器的主文档请求类似。
- **第 80 行** `connection.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");`：声明中文优先。MiLearn 主要面向中文用户，服务端可能据此返回中文页面或做内容协商。
- **第 81 行** `connection.setRequestProperty("Accept-Encoding", "identity");`：要求服务器不要压缩。这样大多数情况下拿到的是明文 HTML，省去解压步骤；后面的 gzip 判断仍然保留，作为服务器不听话时的兜底。
- **第 82 行**：空行。

### 第 83-92 行：转发 WebView 的 User-Agent 与 Cookie
{{source}}
- **第 83 行** `String userAgent = view.getSettings().getUserAgentString();`：读取当前 WebView 的 UA。它通常包含 `; wv` 和 Android 版本，服务器可能据此返回移动端页面或做兼容判断。
- **第 84 行** `if (userAgent != null && !userAgent.isEmpty()) {`：UA 可能为空，先判断。
- **第 85 行** `connection.setRequestProperty("User-Agent", userAgent);`：把 UA 原样转发。若不转发，服务器会看到 Java 默认 UA，可能返回桌面版或直接拒绝。
- **第 86 行** `}`：`if` 结束。
- **第 87 行**：空行。
- **第 88 行** `String cookie = CookieManager.getInstance().getCookie(url);`：从 WebView 的 Cookie 管理器取出该 URL 对应的 Cookie。登录态、语言偏好等可能都在里面。
- **第 89 行** `if (cookie != null && !cookie.isEmpty()) {`：没有 Cookie 就不加头，避免发送空 `Cookie:`。
- **第 90 行** `connection.setRequestProperty("Cookie", cookie);`：转发 Cookie，保证服务端认为这是同一个会话。
- **第 91 行** `}`：`if` 结束。
- **第 92 行**：空行。

> [!warning] 响应里的 `Set-Cookie` 没有被同步
> 这段代码只把请求 Cookie 带过去，没有把原生响应的 `Set-Cookie` 写回 `CookieManager`，而且最终返回给 WebView 的响应头只保留了 `Content-Type` 和 `Cache-Control`。如果服务器在“主文档响应”里下发新 Cookie，WebView 可能收不到。MiLearn 的登录 Cookie 主要由 API 请求建立，所以目前可用；以后若改成服务端渲染登录态，需要显式同步 `Set-Cookie`。

### 第 93-98 行：检查 HTTP 状态码
{{source}}
- **第 93 行** `int statusCode = connection.getResponseCode();`：真正发起请求并拿到状态码。这一步可能阻塞，直到收到响应头。
- **第 94 行** `if (statusCode < 200 || statusCode >= 300) {`：只接受 2xx。3xx 已经被自动跟随；4xx/5xx 不注入。
- **第 95 行** `connection.disconnect();`：释放连接，避免泄漏。
- **第 96 行** `return null;`：让 WebView 自己加载原始地址。这样错误页（例如 404、502）由 WebView/服务器正常呈现，而不是被我们包装成 200。
- **第 97 行** `}`：`if` 结束。
- **第 98 行**：空行。

### 第 99-104 行：取得输入流并处理 gzip
{{source}}
- **第 99 行** `InputStream stream = connection.getInputStream();`：取得响应体。只有 2xx 才能安全调用；非 2xx 会抛 `FileNotFoundException`，所以上面先检查状态码。
- **第 100 行** `String contentEncoding = connection.getContentEncoding();`：读取 `Content-Encoding` 响应头，可能是 `null`、`gzip`、`br` 等。
- **第 101 行** `if (contentEncoding != null && contentEncoding.toLowerCase(Locale.US).contains("gzip")) {`：用与 Locale 无关的小写转换，判断是否包含 `gzip`。有些服务器会返回 `gzip, ...` 这样的组合值。
- **第 102 行** `stream = new GZIPInputStream(stream);`：用 gzip 解压流包一层。之后读到的就是解压后的 HTML。
- **第 103 行** `}`：`if` 结束。
- **第 104 行**：空行。

> [!note] 为什么请求头写了 `identity` 还要判断 gzip
> `Accept-Encoding: identity` 只是“请求”服务器不要压缩，服务器可以不遵守，代理也可能自行压缩。保留判断能让代码更稳；如果遇到 `br`（Brotli），当前代码不会解压，会得到乱码，这是已知限制。

### 第 105-116 行：把响应体完整读入内存
{{source}}
- **第 105 行** `ByteArrayOutputStream buffer = new ByteArrayOutputStream();`：创建内存缓冲区。默认容量会按需增长。
- **第 106 行** `try {`：保证无论读取成功还是抛异常，都能关闭流和连接。
- **第 107 行** `byte[] chunk = new byte[8192];`：每次读 8 KB，兼顾系统调用次数和内存占用。
- **第 108 行** `int read;`：保存本次实际读到的字节数。
- **第 109 行** `while ((read = stream.read(chunk)) != -1) {`：`read` 返回 `-1` 表示流结束；否则返回本次读到的字节数（可能小于 8192）。
- **第 110 行** `buffer.write(chunk, 0, read);`：只写入实际读到的 `read` 个字节，不能写整个 8 KB 数组，否则末尾会混入旧数据。
- **第 111 行** `}`：`while` 结束。
- **第 112 行** `} finally {`：无论是否异常都执行。
- **第 113 行** `stream.close();`：关闭输入流。若流是 `GZIPInputStream`，它会继续关闭底层的网络流。
- **第 114 行** `connection.disconnect();`：断开连接，释放 socket 资源。
- **第 115 行** `}`：`finally` 结束。
- **第 116 行**：空行。

### 第 117-119 行：字节转字符串并准备注入片段
{{source}}
- **第 117 行** `String html = new String(buffer.toByteArray(), StandardCharsets.UTF_8);`：把字节按 UTF-8 解码成字符串。这里假定服务器返回 UTF-8；MiLearn 的 HTML 声明了 UTF-8，所以正确。如果服务器返回 GBK，中文会乱码，需要改为读取 `Content-Type` 的 charset。
- **第 118 行** `String injected = "<script>" + polyfill + "</script>";`：把整个 polyfill 包进一个内联 `<script>`。它会在 HTML 解析到该位置时立即执行，早于页面底部的 `type="module"` 应用脚本。
- **第 119 行**：空行。

> [!warning] 内联脚本与 CSP
> 如果原页面有严格的 `Content-Security-Policy` 禁止 `unsafe-inline`，这个内联脚本会被浏览器拦截。当前实现返回响应时没有复制原响应的 CSP 头，所以通常能执行；但这也意味着原页面的 CSP 保护被削弱。更安全的做法是使用 nonce/hash，或通过 WebView 的文档启动脚本注入。

### 第 120-131 行：把脚本插到 `<head>` 开始标签之后
{{source}}
- **第 120 行** `int headStart = html.toLowerCase(Locale.US).indexOf("<head");`：忽略大小写查找 `<head`。返回的是小写字符串中的下标；因为大小写转换不改变长度，这个下标可以直接用于原字符串。
- **第 121 行** `if (headStart >= 0) {`：找到了 `<head` 才进入。
- **第 122 行** `int headEnd = html.indexOf('>', headStart);`：从 `<head` 开始找第一个 `>`，也就是开始标签的结尾。这样 `<head lang="zh">` 这类带属性的写法也能处理。
- **第 123 行** `if (headEnd >= 0) {`：正常情况下一定能找到；找不到说明 HTML 畸形。
- **第 124 行** `html = html.substring(0, headEnd + 1) + injected + html.substring(headEnd + 1);`：在 `>` 之后、原 `<head>` 内容之前插入脚本。`headEnd + 1` 表示保留 `>` 本身。
- **第 125 行** `} else {`：有 `<head` 但没有 `>` 的异常情况。
- **第 126 行** `html = injected + html;`：把脚本放到整个文档最前面，至少让它有机会执行。
- **第 127 行** `}`：内层 `if` 结束。
- **第 128 行** `} else {`：完全没有 `<head` 的情况。
- **第 129 行** `html = injected + html;`：同样前置。浏览器解析时会自己补 `<head>`，脚本会落在文档开头附近。
- **第 130 行** `}`：外层 `if` 结束。
- **第 131 行**：空行。

> [!note] 这是一个“字符串拼接式”注入
> 它不解析 DOM，优点是快、依赖少；缺点是如果 HTML 里在真正的 `<head>` 之前出现 `<header>` 或注释中的 `<head`，`indexOf` 可能找错位置。对 MiLearn 自己可控的页面足够用；如果要处理任意网页，应该用 HTML 解析器。

### 第 132-143 行：构造并返回 `WebResourceResponse`
{{source}}
- **第 132 行** `Map<String, String> headers = new HashMap<>();`：创建响应头容器。
- **第 133 行** `headers.put("Content-Type", "text/html; charset=utf-8");`：告诉 WebView 这是 UTF-8 的 HTML。它与构造参数里的 MIME/encoding 相互配合。
- **第 134 行** `headers.put("Cache-Control", "no-cache, no-store, must-revalidate");`：禁止缓存这份“加工过的 HTML”。`no-store` 最严格，确保下次仍然走拦截逻辑。
- **第 135 行** `return new WebResourceResponse(`：构造响应对象，参数依次是 MIME、编码、状态码、原因短语、头、输入流。
- **第 136 行** `"text/html",`：MIME 类型。
- **第 137 行** `"utf-8",`：字符编码。WebView 会结合 `Content-Type` 使用。
- **第 138 行** `200,`：状态码。注意这里**总是 200**，即使原始响应是 201、204 等 2xx；对 HTML 主文档来说通常无影响。
- **第 139 行** `"OK",`：原因短语，仅用于展示/日志。
- **第 140 行** `headers,`：上面构造的响应头。
- **第 141 行** `new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8))`：把最终 HTML 再编码回 UTF-8 字节流。这里会再复制一份字节数组，HTML 不大，可以接受。
- **第 142 行** `);`：构造调用结束。
- **第 143 行** `}`：`fetchAndInject` 方法结束。

> [!warning] 只保留了两个响应头
> 原服务器的 `Set-Cookie`、`Content-Security-Policy`、`Content-Language`、`ETag` 等都没有复制。这样做让注入更简单，但也改变了页面行为。若以后出现“登录后刷新丢 Cookie”或“页面语言不对”，优先检查这里。

### 第 144-159 行：读取 `res/raw` 里的 polyfill
{{source}}
- **第 144 行**：空行。
- **第 145 行** `public static String readPolyfill(Context context) {`：静态工具方法，方便测试或其他类复用。返回 JS 文本；失败返回空串。
- **第 146 行** `try (InputStream stream = context.getResources().openRawResource(R.raw.compat_polyfill)) {`：用 try-with-resources 自动关闭流。`R.raw.compat_polyfill` 对应 `app/src/main/res/raw/compat_polyfill.js`，资源名必须小写、不能带 `.js` 后缀。
- **第 147 行** `ByteArrayOutputStream buffer = new ByteArrayOutputStream();`：累积文件内容。
- **第 148 行** `byte[] chunk = new byte[4096];`：每次读 4 KB。
- **第 149 行** `int read;`：本次读取的字节数。
- **第 150 行** `while ((read = stream.read(chunk)) != -1) {`：读到文件末尾。
- **第 151 行** `buffer.write(chunk, 0, read);`：只写有效字节。
- **第 152 行** `}`：`while` 结束。
- **第 153 行** `return new String(buffer.toByteArray(), StandardCharsets.UTF_8);`：按 UTF-8 转成字符串。polyfill 里有中文错误提示，必须用 UTF-8。
- **第 154 行** `} catch (Exception error) {`：资源缺失、读取失败、内存问题等都在这里兜底。
- **第 155 行** `Log.w(TAG, "Could not read the WebView compatibility shim", error);`：记录警告和堆栈。
- **第 156 行** `return "";`：返回空串。上层看到 `polyfill.isEmpty()` 就跳过注入，页面仍能加载。
- **第 157 行** `}`：`catch` 结束。
- **第 158 行** `}`：方法结束。
- **第 159 行** `}`：类结束。

## 易错点与修改建议

- **域名/路径过滤太窄会“静默不生效”**：只拦截 `milearn.starmi.cc.cd` 的 `/` 和 `/index.html`。换域名、加子路径部署、或用 `www` 前缀时，必须同步修改 `REMOTE_HOST` 和路径判断。
- **不要丢掉 `super.shouldInterceptRequest()`**：Capacitor 的本地服务器、插件注入和错误页都依赖它；直接返回自定义响应会让本地资源失效。
- **Cookie 只转发不回收**：当前没有把 `Set-Cookie` 写回 `CookieManager`，也没有复制其他响应头。需要服务端在 HTML 响应里设置 Cookie 时，要补上同步逻辑。
- **注入位置是字符串查找**：`indexOf("<head")` 可能命中 `<header>` 或注释。页面结构由自己控制时没问题；要处理第三方页面就改用 HTML 解析器。
- **网络失败会重复请求**：`fetchAndInject` 失败返回 `null` 后 WebView 会重新加载。若想减少等待，可以缩短超时，或在失败时返回一个带错误提示的本地页面（但会改变错误呈现）。
- **大 HTML 全量放内存**：当前 MiLearn 首页很小；如果以后首页变成几 MB，应该流式处理或限制最大读取字节数，防止内存压力。

## 自测

> [!question]- 点击查看答案
> 1. 为什么 `shouldInterceptRequest` 第一件事是调用 `super.shouldInterceptRequest()`？
>    答：先让 Capacitor 的本地服务器处理本地资源、内部代理等请求；如果父类返回了响应，就直接使用，保证插件和本地资源链路不被破坏。只有父类不处理的请求才进入 MiLearn 的远程 HTML 注入逻辑。
> 2. 哪些请求会被注入 polyfill？
>    答：主框架（`isForMainFrame()` 为真）、方法为 GET、主机等于 `milearn.starmi.cc.cd`、路径为 `/`、空或 `/index.html`，并且 polyfill 非空的请求。其他请求一律返回 `null`。
> 3. 如果服务器返回 gzip 压缩的 HTML，这段代码怎么处理？
>    答：请求头写了 `Accept-Encoding: identity`，但响应仍可能带 `Content-Encoding: gzip`；代码用 `getContentEncoding()` 判断，包含 `gzip` 就用 `GZIPInputStream` 包一层再读。
> 4. 为什么最终响应要设置 `Cache-Control: no-cache, no-store, must-revalidate`？
>    答：这份 HTML 是被本地加工过的，不能缓存旧版本，否则下次可能绕过注入逻辑，老 WebView 又拿到没有 polyfill 的页面。
