---
title: "逐行精讲：`android/app/src/main/AndroidManifest.xml`"
tags:
  - MiLearn
  - 逐行代码精讲
  - 安卓
source_file: android/app/src/main/AndroidManifest.xml
line_range: "1-35"
aliases:
  - AndroidManifest.xml逐行精讲
---

# 逐行精讲：`android/app/src/main/AndroidManifest.xml`

> [!abstract] 本篇讲什么
> `AndroidManifest.xml` 是安卓应用的“总说明书”：系统靠它知道应用叫什么、用哪个图标、启动哪个 Activity、需要什么权限，以及哪些组件可以和其他应用交换文件。MiLearn 的这份清单很短，但包含了启动页、`singleTask` 启动模式、屏幕旋转不重建、FileProvider 和联网权限等关键配置。读完后你能逐项说出每个属性的作用，以及改错时会出现什么现象。

关联教程：[[构建部署与Android]]、[[项目架构总览]]、[[后端-安全与配置]]

## 文件职责与整体流程

- **输入**：Android 构建工具（AAPT2）读取本文件，与依赖库的 Manifest 合并。
- **输出**：最终 APK 里的合并 Manifest，系统安装时据此注册组件和权限。
- **调用谁**：声明 `.MainActivity`，系统启动应用时实例化它；声明 `FileProvider`，其他应用通过 `content://` URI 读取 MiLearn 分享的文件。
- **被谁调用**：`app/build.gradle` 的 `applicationId`、`namespace` 和资源文件（图标、主题、字符串）共同决定这里的占位符和引用能否解析。
- **本段范围**：原文件第 1-35 行，即全文。

可以把它分成四块：

1. `<application>` 的应用级外观与行为。
2. `<activity>` 启动页及其 `intent-filter`。
3. `<provider>` 文件共享入口。
4. `<uses-permission>` 联网权限。

## 逐行讲解

### 第 1-2 行：XML 声明与 Manifest 根元素
{{source}}
- **第 1 行** `<?xml version="1.0" encoding="utf-8" ?>`：XML 声明，指定版本 1.0 和 UTF-8 编码。文件里有中文注释，编码必须正确，否则构建时可能乱码或报错。
- **第 2 行** `<manifest xmlns:android="http://schemas.android.com/apk/res/android">`：Manifest 的根元素。`xmlns:android` 声明 `android:` 前缀对应的命名空间；没有它，所有 `android:xxx` 属性都无法被识别。

### 第 3-9 行：`<application>` 的应用级属性
{{source}}
- **第 3 行** `<application`：应用级配置开始。它包裹 Activity、Provider 等组件，也定义图标、名称、主题等全局信息。
- **第 4 行** `android:allowBackup="true"`：允许 Android 自动备份应用数据（在支持备份的设备/账户上）。WebView 的本地存储、登录态等也可能被备份，涉及隐私；如果应用处理敏感成绩数据，生产环境可以考虑改为 `false` 或配置 `fullBackupContent` 排除敏感文件。
- **第 5 行** `android:icon="@mipmap/ic_launcher"`：应用图标，引用 `res/mipmap-*` 下的 `ic_launcher`。Android 8.0+ 会优先使用 `mipmap-anydpi-v26/ic_launcher.xml` 的自适应图标。
- **第 6 行** `android:label="@string/app_name"`：应用在桌面/设置里显示的名称，解析到 `strings.xml` 的 `MiLearn`。
- **第 7 行** `android:roundIcon="@mipmap/ic_launcher_round"`：圆形图标，供使用圆形遮罩的启动器使用。它与 `ic_launcher` 指向不同的资源名，但两个自适应 XML 内容相同。
- **第 8 行** `android:supportsRtl="true"`：支持从右到左（RTL）布局。阿拉伯语、希伯来语等语言下，系统会镜像部分布局；MiLearn 目前主要是中文，但开启它不会有害。
- **第 9 行** `android:theme="@style/AppTheme">`：应用默认主题，解析到 `styles.xml` 的 `AppTheme`。注意启动 Activity 自己又指定了 `AppTheme.NoActionBarLaunch`，所以实际启动瞬间用的是启动主题。

### 第 10-16 行：启动 Activity 的声明
{{source}}
- **第 10 行** `<activity`：声明一个 Activity 组件。
- **第 11 行** `android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation"`：告诉系统：这些配置变化时**不要重建 Activity**，而是回调 `onConfigurationChanged`。对 WebView 应用很重要——旋转屏幕、弹出/收起键盘、切换深色模式时如果重建 Activity，WebView 可能重新加载页面、丢失表单状态。列表覆盖了方向、键盘、屏幕尺寸、语言、UI 模式、导航方式等。
- **第 12 行** `android:name=".MainActivity"`：类名。开头的 `.` 表示相对于 Manifest 的 `package`（现代 AGP 用 `namespace`/`applicationId` 推导），最终是 `com.starmi.milearn.MainActivity`。类必须存在且继承 Activity。
- **第 13 行** `android:label="@string/title_activity_main"`：Activity 自己的标题，解析为 `MiLearn`。如果 Activity 显示 ActionBar，标题会用它；当前是无 ActionBar 主题，主要用于任务切换器/无障碍信息。
- **第 14 行** `android:theme="@style/AppTheme.NoActionBarLaunch"`：Activity 主题，解析到启动主题。它把窗口背景设为 `@drawable/splash`，在 Capacitor 初始化、WebView 加载前显示启动图。
- **第 15 行** `android:launchMode="singleTask"`：任务栈中只保留一个实例。再次启动（例如点击通知、深链接）不会新建 Activity，而是把已有任务带到前台并回调 `onNewIntent`。这避免多个 WebView 实例和重复登录态。
- **第 16 行** `android:exported="true">`：允许其他应用/系统启动这个 Activity。带 `MAIN`/`LAUNCHER` 的启动 Activity 在 Android 12+ 必须显式声明 `exported`，否则安装/构建会报错。`true` 是桌面启动器能拉起应用的必要条件。

> [!warning] `configChanges` 不是“万能免重建”
> 它只拦截列出的配置变化；进程被系统回收、语言切换未列全、字体大小变化等仍可能重建。WebView 应用还应确保前端状态持久化（IndexedDB/本地存储），不能完全依赖“Activity 不重建”。

### 第 17-21 行：启动器 Intent Filter
{{source}}
- **第 17 行** `<intent-filter>`：声明这个 Activity 能响应哪些隐式 Intent。
- **第 18 行** `<action android:name="android.intent.action.MAIN" />`：表示这是应用的入口 Action。桌面启动器会寻找带 `MAIN` 的 Activity。
- **第 19 行** `<category android:name="android.intent.category.LAUNCHER" />`：表示这个入口应出现在桌面启动器中。`MAIN` + `LAUNCHER` 是最常见的启动组合。
- **第 20 行** `</intent-filter>`：Intent Filter 结束。
- **第 21 行** `</activity>`：Activity 声明结束。

> [!note] 没有 `DEFAULT` category
> 这里只有 `LAUNCHER`，没有 `android.intent.category.DEFAULT`。桌面启动是系统按 `MAIN`/`LAUNCHER` 查找，不要求 `DEFAULT`；如果以后要支持 `startActivity(new Intent(ACTION_VIEW))` 这类隐式调用，通常需要补 `DEFAULT` 和对应的 `data`。

### 第 22-29 行：FileProvider 文件共享
{{source}}
- **第 22 行**：空行，分隔 Activity 和 Provider。
- **第 23 行** `<provider`：声明一个 ContentProvider。
- **第 24 行** `android:name="androidx.core.content.FileProvider"`：使用 AndroidX 提供的 `FileProvider` 实现，它负责把 `file://` 路径安全地映射成 `content://` URI。
- **第 25 行** `android:authorities="${applicationId}.fileprovider"`：授权机构名。`${applicationId}` 是 Manifest 占位符，构建时替换成 `com.starmi.milearn`，最终为 `com.starmi.milearn.fileprovider`。每个应用必须唯一，否则安装冲突。
- **第 26 行** `android:exported="false"`：Provider 不对外公开，其他应用不能随意查询；只有拿到你主动授予的 URI 权限才能读。
- **第 27 行** `android:grantUriPermissions="true">`：允许通过 `Intent.FLAG_GRANT_READ_URI_PERMISSION` 等方式，把某个 URI 的临时访问权授予接收方。分享文件给微信、邮件等应用时靠它。
- **第 28 行** `<meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/file_paths" />`：告诉 FileProvider 哪些目录可以对外映射，配置在 `res/xml/file_paths.xml`。没有这行，FileProvider 不知道允许分享哪些路径。
- **第 29 行** `</provider>`：Provider 声明结束。

> [!warning] `exported="false"` 与 `grantUriPermissions`
> 两者不矛盾：Provider 本身不公开，但应用可以针对某一个 `content://` URI 临时授予读取权限。接收方拿到 URI 后只能在授权范围内访问，不能遍历整个 Provider。

### 第 30-35 行：结束应用声明与联网权限
{{source}}
- **第 30 行** `</application>`：应用级配置结束。
- **第 31 行**：空行。
- **第 32 行** `<!-- Permissions -->`：注释，提示下面是权限声明。
- **第 33 行**：空行。
- **第 34 行** `<uses-permission android:name="android.permission.INTERNET" />`：申请联网权限。它是“普通权限”，安装时自动授予，不需要运行时弹窗。没有它，WebView 无法加载 `https://milearn.starmi.cc.cd`，所有云同步、登录、AI 请求都会失败。
- **第 35 行** `</manifest>`：Manifest 根元素结束。

> [!tip] 还需要别的权限吗
> 当前应用通过 HTTPS 访问网络，只需要 `INTERNET`。如果以后要判断网络状态，可能加 `ACCESS_NETWORK_STATE`；要读写公共存储，则涉及 `READ_MEDIA_*` 等运行时权限。不要因为“可能用到”就提前申请，权限越少越容易通过审核，也更安全。

## 易错点与修改建议

- **改包名要同步三处**：`applicationId`、`namespace`、`MainActivity` 的 `package`/目录。只改 Manifest 的 `.MainActivity` 会导致找不到类。
- **`exported` 不能随便改 false**：启动 Activity 必须可被桌面启动器拉起；改成 `false` 后桌面图标可能消失或启动失败。FileProvider 则应保持 `false`。
- **`configChanges` 列表不是越长越好**：它让 Activity 自己处理配置变化；如果前端没有相应适配，旋转后布局可能不更新。当前列表是 Capacitor 模板的常用组合。
- **FileProvider 的 authorities 必须唯一**：如果与其他应用/旧版本冲突，安装会失败。改 `applicationId` 后占位符会自动更新，不要手写死。
- **`allowBackup="true"` 有隐私含义**：成绩、登录态可能进入系统备份。若产品有合规要求，改成 `false` 或用备份规则排除敏感目录。

## 自测

> [!question]- 点击查看答案
> 1. `android:name=".MainActivity"` 前面的点是什么意思？
>    答：表示相对于应用的包名/命名空间。最终类名是 `com.starmi.milearn.MainActivity`，与 Java 文件里的 `package com.starmi.milearn;` 对应。
> 2. 为什么启动 Activity 要写 `android:exported="true"`？
>    答：桌面启动器是另一个应用，需要通过隐式 Intent 启动它。Android 12+ 要求带 `intent-filter` 的组件显式声明是否导出；启动入口必须为 `true`，否则系统无法从桌面拉起。
> 3. FileProvider 的 `${applicationId}.fileprovider` 最终是什么？
>    答：构建时占位符替换为 `com.starmi.milearn`，最终 authority 是 `com.starmi.milearn.fileprovider`。它必须全局唯一。
> 4. 为什么旋转屏幕时 WebView 页面不会重新加载？
>    答：Activity 的 `configChanges` 包含 `orientation`、`screenSize` 等，系统不会重建 Activity，而是回调配置变化；WebView 实例得以保留。但进程被回收等场景仍会重建，前端状态要持久化。
