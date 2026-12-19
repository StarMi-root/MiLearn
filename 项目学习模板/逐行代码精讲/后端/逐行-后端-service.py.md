---
title: "逐行精讲：`server/service.py`"
tags:
  - MiLearn
  - 逐行代码精讲
source_file: server/service.py
line_range: "1-674"
aliases:
  - service.py逐行精讲
---

# 逐行精讲：`server/service.py`

> [!abstract] 本篇讲什么
> `server/service.py` 是 MiLearn 后端背后的 Python 辅助服务，只监听本机回环地址，由 PHP 后端通过 `X-MiLearn-Internal` 内部令牌调用。它负责与旧 Node 兼容的 scrypt 密码哈希/校验、邮箱验证码的生成/冷却/校验与 SMTP 发信、供多个 PHP worker 共享的内存限流，以及带用户限流的 AI 上游代理。读完后你会理解每个配置项的来源与边界、所有内部 HTTP 接口的请求/响应流程，以及错误处理和线程安全细节。

关联教程：[[后端-Python辅助服务]]、[[后端-安全与配置]]、[[核心-账户与登录流程]]、[[核心-Zomi助手与AI调用]]、[[从访问到登录-全栈链路]]

## 文件职责与整体流程

- **输入**：来自 PHP（`server/lib.php` 的 `internal_request` / `internal_json` / `internal_expect_ok` 等）发往 `127.0.0.1:3101` 的 HTTP 请求；POST 请求必须带正确的 `X-MiLearn-Internal` 头，JSON 请求体由各业务函数解析。
- **输出**：统一格式的 JSON（成功结果或 `{"error":{"message","code"}}`），AI 接口则把上游状态码、响应体和 `Content-Type` 原样透传；发信时会连接外部 SMTP 服务器，AI 代理会连接外部上游地址。
- **共享状态**：`rate_buckets`（限流桶）和 `email_codes`（验证码摘要）都只存在进程内存中，由 `threading.Lock` 保护；进程重启即清空，用户数据仍由 PHP 写入 `server/data/milearn.json`。
- **配置**：启动时先从 `server/.env` 读取变量（不覆盖已有环境变量），再计算端口、SMTP、验证码和 AI 相关常量；笔记中只讲变量名和默认行为，不记录任何真实密钥。

```mermaid
flowchart LR
    PHP[PHP router.php / lib.php] -- "X-MiLearn-Internal + JSON" --> H[Handler<br/>GET/POST 路由]
    H --> P[密码 scrypt]
    H --> E[验证码 / SMTP]
    H --> R[共享限流]
    H --> A[AI 代理]
    R --> M[(内存 rate_buckets)]
    E --> C[(内存 email_codes)]
    E --> S[SMTP 服务器]
    A --> U[AI 上游]
```

- **本段范围**：原文件第 1-674 行（全文件）。

> [!tip] 先记住三条主线
> 1. **边界**：只绑定 `127.0.0.1`，所有接口都要内部令牌，AI 接口还额外要求 `X-MiLearn-User`。
> 2. **状态只在内存**：限流和验证码不落盘，重启后归零/失效是设计取舍。
> 3. **所有对外错误都转成 `ApiError`**：由 `Handler` 统一序列化为 `{"error":{"message","code"}}`，不把异常堆栈和密钥泄露给调用方。

## 逐行讲解

### 第 1-10 行：文件说明与模块定位
{{source}}
- **第 1 行**：`#!/usr/bin/env python3` 是 shebang。给脚本加上可执行权限后可以直接 `./server/service.py` 启动，系统会通过环境中的 `python3` 来解释它；用 `python3 server/service.py` 启动时这一行只是注释。
- **第 2 行**：`"""` 开启模块级三引号字符串（docstring），解释这个文件是什么；它不会产生运行时代码逻辑。
- **第 3 行**：说明这是 “MiLearn Python helper service”，即辅助服务而不是对外公开的后端。
- **第 4 行**：空行，仅用于分段排版 docstring。
- **第 5 行**：说明进程**只监听回环地址**，并由 PHP 后端调用；这决定了它不能从外网直接访问，安全边界依赖本机网络隔离与内部令牌。
- **第 6 行**：列出第一项职责——与 Node.js 兼容的 scrypt 密码哈希/校验，保证历史用户密码格式仍可验证。
- **第 7 行**：第二项职责——邮箱验证码生成、冷却、校验和 SMTP 投递。
- **第 8 行**：第三项职责——供多个 PHP worker 共享的内存限流状态（PHP 内置服务器多进程时，单进程 PHP 内存无法共享）。
- **第 9 行**：第四项职责——需要身份验证的 AI 上游代理，把真正的上游密钥留在服务端。
- **第 10 行**：`"""` 结束模块 docstring。

### 第 11-33 行：延迟注解与标准库导入
{{source}}
- **第 11 行**：空行，把模块说明与导入区分开。
- **第 12 行**：`from __future__ import annotations` 让所有类型注解在运行时以字符串形式保存、延迟求值。这样代码可以使用 `dict[str, Any]`、`str | None` 等较新的写法，同时兼容 Python 3.9 等较老解释器（项目要求 Python 3.9+）。
- **第 13 行**：空行。
- **第 14 行**：导入 `hashlib`，用于 `hashlib.scrypt` 和 `hashlib.sha256`（HMAC 摘要算法）。
- **第 15 行**：导入 `hmac`，用于 HMAC 验证码摘要以及恒定时间比较 `hmac.compare_digest`（内部令牌、密码摘要、验证码都用它）。
- **第 16 行**：导入 `json`，用于 HTTP JSON 解析/序列化和 AI 请求体构造。
- **第 17 行**：导入 `os`，用于读取和写入 `os.environ` 环境变量。
- **第 18 行**：导入 `re`，用于 `.env` 行解析、邮箱地址提取和域名清洗。
- **第 19 行**：导入 `secrets`，用于生成密码学安全随机数：密码盐、验证码、默认 `EMAIL_CODE_SECRET`。
- **第 20 行**：导入 `smtplib`，Python 标准库的 SMTP 客户端，提供 `SMTP` 与 `SMTP_SSL`。
- **第 21 行**：导入 `socket`，用于识别 `socket.timeout` 超时异常。
- **第 22 行**：导入 `ssl`，用于创建带证书校验的默认 TLS 上下文，供 SMTP SSL/STARTTLS 使用。
- **第 23 行**：导入 `sys`，把日志写到 `sys.stderr`。
- **第 24 行**：导入 `threading`，用 `threading.Lock` 保护多线程共享的内存状态。
- **第 25 行**：导入 `time`，获取当前时间戳、计算毫秒级冷却与过期时间。
- **第 26 行**：导入 `urllib.error`，捕获 `HTTPError` 和 `URLError` 两类 AI 上游网络异常。
- **第 27 行**：导入 `urllib.request`，构造并发送 AI 上游 POST 请求。
- **第 28 行**：从 `datetime` 导入 `datetime` 和 `timezone`，用于生成 UTC ISO 时间字符串。
- **第 29 行**：导入 `EmailMessage`，以结构化方式构造邮件头与正文，避免手工拼接头部带来的换行注入问题。
- **第 30 行**：导入 `formatdate`（生成 `Date` 头）、`make_msgid`（生成 `Message-ID`）和 `parseaddr`。注意 `parseaddr` 在本文件中实际未被使用，真正解析邮箱的是下面的 `extract_email_address`。
- **第 31 行**：导入 `BaseHTTPRequestHandler`（每个请求的处理器基类）和 `ThreadingHTTPServer`（每个请求一个线程的 HTTP 服务器）。
- **第 32 行**：导入 `Path`，用于定位当前脚本目录和 `.env` 路径。
- **第 33 行**：导入 `Any`，用于标注灵活类型（如 JSON payload 值、日志参数等）。

### 第 34-38 行：定位脚本目录与 .env 文件
{{source}}
- **第 34 行**：空行。
- **第 35 行**：`ROOT = Path(__file__).resolve().parent`。`__file__` 是当前脚本路径；`.resolve()` 转成绝对路径并解析符号链接；`.parent` 得到 `server/` 目录。之后找 `.env` 不依赖启动时的工作目录。
- **第 36 行**：`ENV_FILE = ROOT / ".env"`，拼出 `server/.env` 的 `Path` 对象（部署时通常从 `.env.example` 复制而来，不应提交到版本库）。
- **第 37 行**：空行。
- **第 38 行**：空行，分隔路径常量与下面的函数。

### 第 39-54 行：`load_env_file` 极简 .env 读取器
{{source}}
- **第 39 行**：定义 `load_env_file(file: Path) -> None`，输入一个文件路径，副作用是往 `os.environ` 写入变量。
- **第 40 行**：`try:` 开始捕获读取文件可能出现的错误。
- **第 41 行**：按 UTF-8 读取整个文件文本；`.env` 中通常只有 ASCII 变量名和配置值。
- **第 42 行**：`except OSError:` 捕获文件不存在或无权读取等系统错误。
- **第 43 行**：`return` 静默返回。`.env` 是可选的，没有它时程序继续用环境变量、默认值或随机值运行，不因缺文件崩溃。
- **第 44 行**：`for line in text.splitlines():` 逐行遍历，`splitlines()` 会去掉换行符。
- **第 45 行**：用正则 `^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$` 匹配 `NAME=value`：变量名以字母或下划线开头，只含字母数字下划线；等号两边允许空白；值部分非贪婪地捕获到行尾并去掉末尾空白。
- **第 46 行**：`if not match: continue`。空行、注释行（以 `#` 开头）和格式不正确的行都会被跳过。这个简易解析器不支持 `export NAME=value`，也不处理行内注释或 `\n` 转义。
- **第 47 行**：空行，读起来更清楚。
- **第 48 行**：`name, value = match.group(1), match.group(2)` 取正则捕获组 1 和 2，即变量名和原始值字符串。
- **第 49 行**：判断值是否同时以双引号开头和结尾；注意这要求长度至少为 2（单独一个 `"` 不会同时满足首尾都是 `"`？实际上 `'"'.endswith('"')` 为真，会被切成空串，这是这种朴素写法的边界行为）。
- **第 50 行**：第二个条件判断是否同时以单引号开头和结尾，两个条件用 `or` 连接。
- **第 51 行**：满足任一引号包裹条件时进入下一行。
- **第 52 行**：`value = value[1:-1]` 去掉最外层的一对引号；内部不做反转义处理。
- **第 53 行**：`if name not in os.environ:`。只有进程环境里还没有这个变量时才写入，保证**真实环境变量优先于 `.env` 文件**，方便部署平台或测试时覆盖配置。
- **第 54 行**：`os.environ[name] = value` 写入环境变量，后续 `os.environ.get(...)` 就能读到。

### 第 55-64 行：数值归一化工具 `clamp_number`
{{source}}
- **第 55 行**：空行。
- **第 56 行**：空行。
- **第 57 行**：定义 `clamp_number(value: Any, minimum: float, maximum: float) -> float`，把任意输入转换成浮点数并限制在 `[minimum, maximum]` 内；配置读取和 AI 参数校验都靠它兜底。
- **第 58 行**：`try:` 开始尝试转换。
- **第 59 行**：`float(value)` 把字符串、整数等转成浮点数；例如环境变量里的 `"3101"` 会变成 `3101.0`。
- **第 60 行**：`except (TypeError, ValueError):` 捕获无法转换的类型（如 `None`、列表）或非法字符串（如 `"abc"`）。
- **第 61 行**：失败时返回 `minimum`。这意味配置写错不会崩溃，而是悄悄退到下限（例如非法 `PYTHON_SERVICE_PORT` 会变成端口 1）。
- **第 62 行**：`if number != number or number in (float("inf"), float("-inf")):`。`NaN` 不等于自身，因此 `number != number` 可识别 `NaN`；再用元组判断正负无穷。`NaN` 会让 `min/max` 结果不可靠，所以单独拦下。
- **第 63 行**：出现 `NaN` 或无穷时同样返回 `minimum`。注意正无穷 `inf` 也返回下限而不是上限，这是该工具的统一兜底约定。
- **第 64 行**：`return min(maximum, max(minimum, number))`。内层 `max(minimum, number)` 先把过小的值抬到下限，外层 `min(maximum, ...)` 再把过大的值压到上限；假设 `minimum <= maximum`。

### 第 65-75 行：加载配置、端口、验证码密钥与内部令牌
{{source}}
- **第 65 行**：空行。
- **第 66 行**：空行。
- **第 67 行**：`load_env_file(ENV_FILE)` 在模块导入时立即执行一次，把 `server/.env` 加载进环境变量；之后所有常量都能读到。
- **第 68 行**：空行。
- **第 69 行**：`SERVICE_PORT` 读取 `PYTHON_SERVICE_PORT`，为空或未设置时用 `"3101"`；经 `clamp_number(..., 1, 65535)` 限制到合法端口范围后再 `int` 截断为整数。非法字符串会落到下限 `1`（实际部署应配置为 1024 以上并由 PHP 使用同一端口）。
- **第 70 行**：`EMAIL_CODE_SECRET` 取环境变量；若未设置或为空，则用 `secrets.token_hex(32)` 现场生成 32 字节（64 个十六进制字符）随机密钥。随机密钥只用于本次进程内的验证码 HMAC；进程重启后内存验证码本来就清空，所以换密钥不会造成额外问题。代码层面它不会把生成值写回 `os.environ`。
- **第 71 行**：开始计算 `INTERNAL_TOKEN`（跨行括号表达式）。
- **第 72 行**：优先读取 `INTERNAL_API_TOKEN`。注意这里直接读环境变量而不是用 `EMAIL_CODE_SECRET` 变量，因为后者可能是随机生成的。
- **第 73 行**：若没有 `INTERNAL_API_TOKEN` 或为空，则回退读取环境变量 `EMAIL_CODE_SECRET`。PHP 的 `server/lib.php` 使用完全相同的优先级，因此双方默认能算出同一个令牌。
- **第 74 行**：两者都为空时回退到源码内置的本地默认令牌字符串（仅适用于本地开发，不能当作生产密钥；笔记不抄录该字面值）。生产环境应在 `.env` 里显式设置随机长令牌。
- **第 75 行**：右括号结束多行表达式。之后 `Handler._authorized` 会用这个值与请求头做恒定时间比较。

> [!warning] 默认令牌与随机密钥的差别
> 如果 `.env` 里既没写 `INTERNAL_API_TOKEN` 也没写 `EMAIL_CODE_SECRET`，`INTERNAL_TOKEN` 会落到公开源码里的固定默认值；而验证码签名密钥 `EMAIL_CODE_SECRET` 变量是每次启动随机的。本地开发两者仍能工作，但生产环境必须显式设置 `INTERNAL_API_TOKEN`（或至少设置 `EMAIL_CODE_SECRET`）为不可猜测的长随机字符串。

### 第 76-81 行：`env_or` 空值判断辅助函数
{{source}}
- **第 76 行**：空行。
- **第 77 行**：定义 `env_or(name: str, default: str) -> str`，按环境变量名取字符串配置。
- **第 78 行**：`value = os.environ.get(name)`，变量不存在时得到 `None`。
- **第 79 行**：`return default if value is None or value == "" else value`。与 `os.environ.get(name, default)` 不同，它把“显式设为空字符串”也当作未配置而使用默认值；但不会自动 `strip()`，调用方需要自己去空格。注意如果环境变量是 `"   "`（纯空白），这里不算空，后续 `.strip()` 可能得到空串。
- **第 80 行**：空行。
- **第 81 行**：空行。

### 第 82-100 行：SMTP 与邮箱验证码配置
{{source}}
- **第 82 行**：`SMTP_HOST` 取 `SMTP_HOST` 环境变量，默认 `"smtp.163.com"`，并用 `.strip()` 去首尾空白。注意默认值只代表未配置时的占位主机，真正是否启用还看 `EMAIL_CONFIGURED`。
- **第 83 行**：`SMTP_PORT` 默认 `"465"`（SMTPS 常用端口），经 `clamp_number(..., 1, 65535)` 转成合法端口整数。
- **第 84 行**：开始读取 `SMTP_SECURE_RAW`。
- **第 85 行**：`os.environ.get("SMTP_SECURE", "1" if SMTP_PORT == 465 else "0")`。环境变量未设置时，根据端口自动推断：465 默认启用 SSL，其他端口默认不启用。如果显式设成空字符串，得到的是 `""` 而不是默认值。
- **第 86 行**：闭合括号；因为跨两行书写，表达式更易读。
- **第 87 行**：`SMTP_SECURE` 把原始值转字符串、去空白、转小写，只要不是 `"0"`、`"false"`、`"no"` 就视为 `True`。因此 `"1"`、`"true"`、`"yes"` 以及空字符串都得到 `True`；想关闭 SSL 必须显式写 `0`/`false`/`no`。
- **第 88 行**：`SMTP_USER` 读取发信账号，默认空字符串，去首尾空白。
- **第 89 行**：`SMTP_PASS` 读取 SMTP 密码/授权码，默认空字符串，去首尾空白。注释和文档里强调这里应填邮箱服务商的 SMTP 授权码；源码本身不含真实值。
- **第 90 行**：`MAIL_FROM` 取 `MAIL_FROM`，未配置时默认等于 `SMTP_USER`（常见要求是发件人与登录账号一致），然后去空白。
- **第 91 行**：`EMAIL_CONFIGURED` 只有当主机、账号、授权码、发件人四项**全部非空**时才为 `True`。发验证码接口和 SMTP 发信函数都会先检查它。
- **第 92 行**：开始计算 `EMAIL_CODE_TTL_SECONDS`（验证码有效期，秒）。
- **第 93 行**：默认 `"600"` 秒（10 分钟），经 `clamp_number` 限制在 60 到 3600 秒（1 分钟到 1 小时）再转整数；防止配置过长或过短。
- **第 94 行**：右括号结束多行表达式。
- **第 95 行**：开始计算 `EMAIL_CODE_COOLDOWN_SECONDS`（同一邮箱再次获取验证码的最短间隔）。
- **第 96 行**：默认 `"60"` 秒，限制在 10 到 600 秒再取整。
- **第 97 行**：右括号结束表达式。
- **第 98 行**：开始计算 `EMAIL_CODE_MAX_ATTEMPTS`（验证码最多允许的错误尝试次数）。
- **第 99 行**：默认 `"5"`，限制在 1 到 20 再取整。
- **第 100 行**：右括号结束表达式；这些常量之后会被验证码接口读取，并通过响应返回给前端展示。

### 第 101-109 行：AI 上游代理配置
{{source}}
- **第 101 行**：空行。
- **第 102 行**：`AI_UPSTREAM_URL` 取上游地址，默认 `"https://project-ai.cc.cd"`，去首尾空白。为空字符串时表示未配置，`/internal/ai/chat` 会返回 503。
- **第 103 行**：`AI_MODEL` 默认 `"agnes-3.0-flash"`，去空白；在 `handle_ai_chat` 中它会覆盖请求体里的 `model`，由服务端统一决定模型。
- **第 104 行**：`AI_API_KEY` 读取可选的 API Key（没设置或空就是 `""`），去空白；非空时会作为 `Authorization: Bearer ...` 发给上游。笔记不记录任何真实值。
- **第 105 行**：`AI_SECRET_HEADER` 默认 `"X-MiLearn-Secret"`，是某些网关要求的自定义鉴权头名称，去空白。
- **第 106 行**：开始读取 `AI_SECRET_VALUE`（自定义头对应的值）。
- **第 107 行**：环境变量 `AI_SECRET_VALUE` 缺失时的回退值是源码内置的本地默认字符串（不是真实生产凭据，也不在此抄录）；脚本本身不含真实密钥，部署时应按网关要求配置并通过 `.env` 管理。
- **第 108 行**：闭合 `str(...)` 并在 `os.environ.get` 中取默认值。注意这里没有 `.strip()`，保留了环境变量原样（包括可能的首尾空格）。
- **第 109 行**：`AI_TIMEOUT_MS` 默认 `"120000"` 毫秒（120 秒），经 `clamp_number` 限制在 5000 到 300000 毫秒（5 秒到 5 分钟）后转整数；在请求上游时再除以 1000 转成秒。

### 第 110-124 行：统一业务异常 `ApiError`
{{source}}
- **第 110 行**：空行。
- **第 111 行**：空行。
- **第 112 行**：`class ApiError(Exception):` 定义本服务自己的业务异常基类；所有可预期错误（401/400/429/503/502/413 等）都抛它，`Handler` 捕获后转成统一 JSON 错误响应。
- **第 113 行**：`def __init__(` 开始构造函数。
- **第 114 行**：`status: int`，对应 HTTP 状态码。
- **第 115 行**：`message: str`，给用户看的中文错误信息，会放进 `error.message`。
- **第 116 行**：`code: str = "request_error"`，机器可读的错误码，默认 `request_error`；PHP 或前端可根据它做分支处理。
- **第 117 行**：`extra: dict[str, Any] | None = None`，可选的附加字段，例如验证码冷却时的 `retryAfter`。
- **第 118 行**：`-> None` 表示构造函数无返回值。
- **第 119 行**：`super().__init__(message)` 调用父类 `Exception` 的构造函数，把消息保存为异常的标准参数（方便打印或调试）。
- **第 120 行**：`self.status = status` 保存 HTTP 状态码。
- **第 121 行**：`self.message = message` 保存错误信息。
- **第 122 行**：`self.code = code` 保存错误码。
- **第 123 行**：`self.extra = extra or {}`。如果传了非空字典就使用它，否则统一成空字典，后面 `if error.extra:` 和 `.update()` 可以直接用；如果传入空字典会得到一个新的 `{}`，通常没有副作用。
- **第 124 行**：`ApiError` 类体结束。

### 第 125-140 行：时间、邮箱与四舍五入辅助函数
{{source}}
- **第 125 行**：空行。
- **第 126 行**：空行。
- **第 127 行**：定义 `iso_now() -> str`，返回当前 UTC 时间的 ISO 8601 字符串。
- **第 128 行**：`return (` 开始多行返回表达式。
- **第 129 行**：`datetime.now(timezone.utc)` 获取带 UTC 时区信息的当前时间，避免依赖服务器本地时区。
- **第 130 行**：`.isoformat(timespec="milliseconds")` 产出带毫秒精度的时间文本，例如 `2026-01-01T00:00:00.000+00:00`。
- **第 131 行**：`.replace("+00:00", "Z")` 把 UTC 偏移后缀替换成 `Z`，与前端/JS 常见的 ISO 格式一致。
- **第 132 行**：闭合括号，返回结果；健康检查接口的 `time` 字段就来自这里。
- **第 133 行**：空行。
- **第 134 行**：空行。
- **第 135 行**：定义 `normalize_email(value: Any) -> str`，统一邮箱格式。
- **第 136 行**：`str(value or "").strip().lower()`。`value or ""` 把 `None` 和空串变成 `""`；再转字符串、去掉首尾空白、转小写。这样 `" Foo@Example.COM "` 与 `"foo@example.com"` 在限流键、验证码键和 JSON 中保持一致。这里不校验邮箱语法，完整格式检查在 PHP 侧完成。
- **第 137 行**：空行。
- **第 138 行**：空行。
- **第 139 行**：定义 `clamp_round(value: Any, minimum: float, maximum: float) -> int`，先夹紧再四舍五入成整数。
- **第 140 行**：`int(round(clamp_number(value, minimum, maximum)))`。`clamp_number` 保证范围并拦住 `NaN`/无穷，Python 的 `round` 采用“四舍六入五成双”（银行家舍入），最后转 `int`。AI 的 `max_tokens` 用它取整。

### 第 141-150 行：注释横幅与共享内存状态
{{source}}
- **第 141 行**：空行。
- **第 142 行**：`# ---...` 分隔注释开始，标明下一节是“共享内存状态”；这是给维护者看的组织结构。
- **第 143 行**：注释文字 `# In-memory shared state`。
- **第 144 行**：分隔注释结束。
- **第 145 行**：空行。
- **第 146 行**：空行。
- **第 147 行**：`state_lock = threading.Lock()` 创建一把全局互斥锁。因为 `ThreadingHTTPServer` 每个请求一个线程，读写 `rate_buckets` 和 `email_codes` 时必须先取得这把锁，避免竞态条件。
- **第 148 行**：`rate_buckets: dict[str, dict[str, float]] = {}`。外层键是限流键（如 `ai:<userId>`、`email-code:<ip>`），内层保存 `count`（计数）和 `resetAt`（窗口重置时间的时间戳毫秒）。类型标注写成 `float`，因为时间是浮点数、计数也以浮点形式累加。
- **第 149 行**：`email_codes: dict[str, dict[str, Any]] = {}`。键是 `purpose:email`，值是包含 `hash`、`expiresAt`、`sentAt`、`attempts` 的字典；只存 HMAC 摘要，不存明文验证码。
- **第 150 行**：空行。两个字典都没有持久化，进程退出即丢失。

### 第 151-164 行：固定窗口限流 `rate_limit`
{{source}}
- **第 151 行**：空行。
- **第 152 行**：定义 `rate_limit(key: str, limit: int, window_ms: int) -> bool`。返回 `True` 表示本次请求在配额内允许通过，`False` 表示超出限制。
- **第 153 行**：`now = time.time() * 1000` 取当前 Unix 时间并换算成毫秒（浮点数），与 `window_ms`、`resetAt` 单位一致。
- **第 154 行**：`with state_lock:` 获取锁，离开代码块时自动释放；下面所有对该键桶的读写都是原子的。
- **第 155 行**：`bucket = rate_buckets.get(key)` 查找这个键已有的限流桶，没有则得到 `None`。
- **第 156 行**：`if bucket is None or bucket["resetAt"] <= now:`。桶不存在，或者当前时间已经到达/超过重置时间（固定窗口结束）时，启动一个新窗口。使用 `<=` 意味着恰好到期的那一刻就允许重置。
- **第 157 行**：`bucket = {"count": 0.0, "resetAt": now + window_ms}`。计数从 0 开始，新窗口的重置时间是“现在 + 窗口长度”。
- **第 158 行**：`rate_buckets[key] = bucket` 把新桶写回字典（旧桶被覆盖）。
- **第 159 行**：`bucket["count"] += 1` 本次请求先计数 1。注意即使最终被拒绝，计数也会增加，所以超出后继续请求不会让计数清零，只会等窗口重置。
- **第 160 行**：`if len(rate_buckets) > 5000:`。每个不同键都会占一个内存条目；为了防内存无限增长，当总条目超过 5000 时尝试清理。
- **第 161 行**：`stale = [name for name, value in rate_buckets.items() if value["resetAt"] <= now]`，列表推导收集所有已过期（窗口已结束）的键。先存成列表再删除，避免遍历字典时修改字典触发 `RuntimeError`。
- **第 162 行**：`for name in stale:` 遍历待清理的键名。
- **第 163 行**：`rate_buckets.pop(name, None)` 删除过期桶；第二个参数 `None` 允许键不存在时不报错（这里主要是防御性写法）。
- **第 164 行**：`return bucket["count"] <= limit`。前 `limit` 次计数为 1..limit，返回 `True`；第 `limit + 1` 次起返回 `False`。这是固定窗口计数，不是滑动窗口，也不是令牌桶；清理发生在超限检查时，只有在条目超过 5000 且存在过期桶时才真正缩小规模。

### 第 165-176 行：验证码键与 HMAC 摘要
{{source}}
- **第 165 行**：空行。
- **第 166 行**：空行。
- **第 167 行**：定义 `email_code_key(email: str, purpose: str) -> str`，把邮箱和用途组合成内存字典的键。
- **第 168 行**：`return f"{purpose}:{email}"`，例如 `register:user@example.com` 与 `reset:user@example.com` 是两个独立的槽位，注册码不能拿去重置密码。
- **第 169 行**：空行。
- **第 170 行**：空行。
- **第 171 行**：定义 `hash_email_code(email: str, purpose: str, code: str) -> str`，计算验证码摘要，避免在内存中、日志中保存明文验证码。
- **第 172 行**：`return hmac.new(` 开始构造 HMAC 对象。
- **第 173 行**：第一个参数是密钥 `EMAIL_CODE_SECRET.encode("utf-8")`，把字符串密钥转成字节。
- **第 174 行**：第二个参数是待认证消息 `f"{purpose}:{email}:{code}".encode("utf-8")`，把用途、邮箱和验证码用冒号拼起来再转字节。把邮箱和用途纳入消息，意味着同一个 6 位数字在不同邮箱/用途下摘要不同，摘要不能被跨账号复用。
- **第 175 行**：第三个参数 `hashlib.sha256` 指定 HMAC 使用 SHA-256 算法。
- **第 176 行**：`.hexdigest()` 返回 64 个十六进制字符的摘要字符串；因为密钥是服务端秘密，拿到摘要也无法离线枚举出 6 位验证码（除非知道密钥）。

### 第 177-187 行：清理验证码内存表 `prune_email_codes`
{{source}}
- **第 177 行**：空行。
- **第 178 行**：空行。
- **第 179 行**：定义 `prune_email_codes(now_ms: float) -> None`，清理过期验证码并限制总条目数。调用时外部已经持有 `state_lock`（在 `handle_send_email_code` 的锁内调用），所以函数内部不再加锁，避免重复加锁死锁。
- **第 180 行**：`for key in [name for name, entry in email_codes.items() if entry["expiresAt"] <= now_ms]:`。列表推导先找出所有 `expiresAt <= now_ms` 的过期键；`<=` 表示到达过期时刻即视为过期。先建列表再遍历删除，避免字典大小变化异常。
- **第 181 行**：`email_codes.pop(key, None)` 逐个删除过期条目。
- **第 182 行**：`if len(email_codes) > 1000:`。即使没有过期条目，也限制最多 1000 条，防止内存被大量不同邮箱撑大。
- **第 183 行**：`oldest = sorted(email_codes.items(), key=lambda item: item[1]["sentAt"])[` 开始按 `sentAt`（发送时间）升序排序所有条目，最早发送的排前面。
- **第 184 行**：`[: len(email_codes) - 1000]` 切片取需要删除的数量（例如 1003 条时取前 3 条），保持清理后正好不超过 1000 条。
- **第 185 行**：闭合 `sorted(...)` 调用并结束多行赋值。
- **第 186 行**：`for key, _entry in oldest:` 遍历最旧的若干条目；`_entry` 是未使用的值占位符。
- **第 187 行**：`email_codes.pop(key, None)` 从字典删除，保证容量有界。注意该清理只在“发送验证码”时执行，校验接口不会主动做全表清理。

### 第 188-195 行：从邮件地址字符串中提取纯邮箱
{{source}}
- **第 188 行**：空行。
- **第 189 行**：空行。
- **第 190 行**：定义 `extract_email_address(value: Any) -> str`，从 `"MiLearn <user@example.com>"` 或 `"user@example.com"` 中取出地址部分。
- **第 191 行**：`text = str(value or "").strip()`，`None`/空值变空串，转字符串并去掉首尾空白。
- **第 192 行**：`match = re.search(r"<([^>]+)>", text)`，查找尖括号中至少一个非 `>` 字符；捕获组 1 就是括号内的地址。
- **第 193 行**：`return (match.group(1) if match else text).strip()`。如果匹配到 `<...>` 就取括号内内容，否则把整个字符串当作地址；最后再去一次空白。它比标准 `email.utils.parseaddr` 简单，足以应付本服务内部 `MAIL_FROM = "Name <addr>"` 的配置格式；导入的 `parseaddr` 实际没有使用。

### 第 196-213 行：SMTP 发信（一）前置检查与邮件封装
{{source}}
- **第 196 行**：定义 `send_smtp_mail(to: str, subject: str, text: str) -> None`，负责把纯文本邮件真正发出去；失败统一抛 `ApiError`。
- **第 197 行**：`if not EMAIL_CONFIGURED:` 检查前面计算的全局配置标志。
- **第 198 行**：未配置时抛 `ApiError(503, "服务器尚未配置发信邮箱，请联系管理员", "email_not_configured")`。503 表示服务暂时不可用，错误码让 PHP/前端知道是发信未配置。
- **第 199 行**：`from_address = extract_email_address(MAIL_FROM)`，从可能带显示名的发件人配置里取出纯邮箱。
- **第 200 行**：`to_address = extract_email_address(to)`，收件人同样规范化。
- **第 201 行**：`if not from_address or not to_address:` 任一地址为空就不继续。
- **第 202 行**：抛 `ApiError(500, "发信邮箱配置不正确", "email_config_invalid")`，这通常是服务端配置问题，并非用户输入错误。
- **第 203 行**：空行。
- **第 204 行**：`msg = EmailMessage()` 创建标准库邮件对象，后面逐个设置头字段。
- **第 205 行**：`msg["From"] = f"MiLearn <{from_address}>"`，显示名固定为 MiLearn，尖括号里是提取后的发件地址。
- **第 206 行**：`msg["To"] = f"<{to_address}>"`，收件地址只放尖括号形式。
- **第 207 行**：`msg["Subject"] = subject`，主题由调用方传入（注册或重置密码验证码）。
- **第 208 行**：`msg["Date"] = formatdate(localtime=False)`，生成 RFC 2822 日期头；`localtime=False` 使用 `-0000`（表示 UTC 但未标明本地时区），符合邮件规范。
- **第 209 行**：`domain = from_address.split("@", 1)[1] if "@" in from_address else "milearn.local"`。取发件地址 `@` 后的域名，最多切分一次；若地址不含 `@` 则用 `milearn.local` 作为 `Message-ID` 的域名回退。
- **第 210 行**：`domain = re.sub(r"[^A-Za-z0-9.-]", "", domain) or "milearn.local"`。只保留 ASCII 字母数字、点和连字符，去掉不合法字符；清洗后为空则回到 `milearn.local`。
- **第 211 行**：`msg["Message-ID"] = make_msgid(domain=domain)`，生成全局唯一的消息 ID，带上面清洗后的域名，便于邮件服务器追踪和去重。
- **第 212 行**：`msg.set_content(text, subtype="plain", charset="utf-8")`，把正文设为 UTF-8 纯文本；中文验证码说明不会乱码，且不声明 HTML，避免不必要的渲染风险。
- **第 213 行**：空行。

### 第 214-246 行：SMTP 发信（二）连接、TLS、登录与清理
{{source}}
- **第 214 行**：`context = ssl.create_default_context()` 创建默认 TLS 上下文，启用系统 CA 证书校验与主机名校验，防止连到伪造的 SMTP 服务器。
- **第 215 行**：`server: smtplib.SMTP | smtplib.SMTP_SSL | None = None`，声明可能保存两种 SMTP 客户端对象或 `None`，供 `try` 和 `finally` 使用。
- **第 216 行**：`try:` 开始可能失败的连接与发送流程。
- **第 217 行**：`if SMTP_SECURE:` 根据配置选择加密方式。
- **第 218 行**：`server = smtplib.SMTP_SSL(` 创建“一连接就 SSL/TLS”的客户端（典型端口 465）。
- **第 219 行**：传入 `SMTP_HOST` 服务器地址。
- **第 220 行**：传入 `SMTP_PORT` 端口。
- **第 221 行**：`timeout=25`，连接和读写最多等 25 秒，避免网络卡住时线程永久阻塞。
- **第 222 行**：`context=context`，复用上面带证书校验的 TLS 上下文。
- **第 223 行**：右括号结束 `SMTP_SSL(...)` 调用。
- **第 224 行**：`else:` 非 SSL 模式，通常是 587 端口使用 STARTTLS。
- **第 225 行**：`server = smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=25)` 先建立明文 SMTP 连接。
- **第 226 行**：`server.ehlo()` 发送 EHLO 问候，协商服务器支持的能力（包括 STARTTLS）。
- **第 227 行**：`server.starttls(context=context)` 在当前连接上发起 STARTTLS 升级为加密连接，并用同一 TLS 上下文校验证书。
- **第 228 行**：再次 `server.ehlo()`，因为升级 TLS 后按规范需要重新发送 EHLO 确认能力和身份。
- **第 229 行**：`server.login(SMTP_USER, SMTP_PASS)` 使用账号和 SMTP 授权码登录；凭据只放进 SMTP 库调用，不打印。
- **第 230 行**：`server.send_message(msg)` 发送已经封装好的 `EmailMessage`，库会自动处理收件人列表和内容编码。
- **第 231 行**：`try:` 开始包裹退出登录。
- **第 232 行**：`server.quit()` 正常发送 QUIT 通知服务器结束会话。
- **第 233 行**：`except Exception:` 有些服务器在邮件接收后直接断开，QUIT 失败不应当作整次发送失败。
- **第 234 行**：`pass` 忽略退出阶段异常，因为邮件已经在第 230 行发送成功。
- **第 235 行**：`except ApiError:` 捕获内部主动抛出的 `ApiError`（目前 try 块里主要是 SMTP 库异常，这里是为未来扩展或保持异常类型不被改写）。
- **第 236 行**：`raise` 原样继续抛出，不转换成 502。
- **第 237 行**：`except Exception as error:` 捕获 SMTP、TLS、认证、超时等所有其他异常。
- **第 238 行**：注释强调绝不记录 SMTP 密码或邮件内容；错误日志只能写异常类型。
- **第 239 行**：`print(f"SMTP send failed: {type(error).__name__}", file=sys.stderr, flush=True)`，只把异常类名（如 `SMTPAuthenticationError`）立即刷新写到标准错误，避免敏感信息经日志泄露。
- **第 240 行**：`raise ApiError(502, "验证码邮件发送失败，请稍后再试", "email_send_failed")`，对调用方返回 502 和通用中文提示，不透露底层 SMTP 细节。
- **第 241 行**：`finally:` 无论成功失败都要释放连接资源。
- **第 242 行**：`if server is not None:` 只有在连接对象已创建时才清理；如果 DNS 解析或连接阶段就失败，`server` 仍为 `None`。
- **第 243 行**：`try:` 包裹关闭调用。
- **第 244 行**：`server.close()` 关闭底层套接字；与 `quit()` 不同，它不等待服务器响应，适合清理阶段。
- **第 245 行**：`except Exception:` 忽略关闭阶段的异常，避免覆盖主要错误。
- **第 246 行**：`pass` 结束 `finally` 的清理逻辑。

### 第 247-263 行：拼接验证码邮件主题与正文
{{source}}
- **第 247 行**：空行。
- **第 248 行**：空行。
- **第 249 行**：定义 `send_verification_email(email: str, purpose: str, code: str) -> None`，把业务语义的验证码邮件内容准备好后交给 `send_smtp_mail`。
- **第 250 行**：`is_reset = purpose == "reset"`，用布尔变量区分重置密码与注册两种场景，后面主题和正文共用。
- **第 251 行**：主题三目表达式：重置时 `"MiLearn 密码重置验证码"`，否则 `"MiLearn 注册验证码"`。即使 `purpose` 异常值在这里也会落到注册文案，但发送入口已校验只允许两种值。
- **第 252 行**：`action = "重置密码" if is_reset else "完成注册"`，用于正文句式“……使用它完成注册/重置密码”。
- **第 253 行**：`text = "\n".join(` 用换行符把下面若干行文本拼成一封纯文本邮件。
- **第 254 行**：`[` 开始字符串列表。
- **第 255 行**：`f"你的 MiLearn 验证码是：{code}"`，第一行放 6 位验证码，方便用户直接看到。
- **第 256 行**：`""` 空字符串，产生段落之间的空行。
- **第 257 行**：`f"请在 {EMAIL_CODE_TTL_SECONDS // 60} 分钟内使用它{action}。"`。用整除 `// 60` 把秒换算成整分钟展示（默认 600 秒就是 10 分钟）；配置下限 60 秒保证至少显示 1 分钟。
- **第 258 行**：提醒“如果不是你本人操作，请忽略这封邮件”，降低误操作或账号枚举带来的困扰。
- **第 259 行**：`""` 再插入一个空行。
- **第 260 行**：`"MiLearn · 云端学习空间"` 作为落款。
- **第 261 行**：`]` 结束字符串列表。
- **第 262 行**：`)` 结束 `join` 调用并赋值给 `text`。
- **第 263 行**：`send_smtp_mail(email, subject, text)` 调用底层发信函数；这里不捕获异常，`ApiError` 会向上冒泡到 HTTP 层。注意正文只包含验证码和用途，不含密码、令牌或服务器信息。

### 第 264-290 行：发送验证码接口（一）校验邮箱、用途与冷却
{{source}}
- **第 264 行**：空行。
- **第 265 行**：空行。
- **第 266 行**：定义 `handle_send_email_code(payload: dict[str, Any]) -> dict[str, Any]`。对应 `POST /internal/email-code/send`，输入是 PHP 传过来的 JSON 字典，输出 JSON 结果字典或抛 `ApiError`。
- **第 267 行**：`if not EMAIL_CONFIGURED:` 先确认四项 SMTP 配置齐全。
- **第 268 行**：若未配置，抛 503 `email_not_configured`；虽然底层 `send_smtp_mail` 也会检查，这里提前拦截能避免生成验证码和占用内存。
- **第 269 行**：`email = normalize_email(payload.get("email"))`，读取并规范化邮箱；缺失或 `None` 得到空串。
- **第 270 行**：`purpose = str(payload.get("purpose") or "")`，读取用途并转字符串，缺失得到空串；若传入非字符串会被强制转成字符串再做白名单判断。
- **第 271 行**：`if purpose not in ("register", "reset"):` 只接受注册和重置两种用途。
- **第 272 行**：不在白名单时抛 `ApiError(400, "验证码用途不正确", "invalid_email_code_purpose")`。
- **第 273 行**：`if not email:` 检查规范化后邮箱是否为空。
- **第 274 行**：为空时抛 `ApiError(400, "请输入有效的邮箱地址", "invalid_email")`。这里只检查非空，邮箱格式由 PHP 的 `validate_email_address` 负责。
- **第 275 行**：空行。
- **第 276 行**：`now_ms = time.time() * 1000`，记录本次请求时间（毫秒），用于清理过期条目和计算冷却。
- **第 277 行**：`key = email_code_key(email, purpose)`，得到 `purpose:email` 作为内存键。
- **第 278 行**：`with state_lock:` 获取全局锁，保证清理、冷却检查和写入验证码条目是原子的；注意后面的网络发信在锁外进行。
- **第 279 行**：`prune_email_codes(now_ms)` 在锁内先清理过期与超量条目。
- **第 280 行**：`previous = email_codes.get(key)` 查看同一邮箱同一用途是否已有未过期的记录（刚刚清理后剩下的记录都在有效期内）。
- **第 281 行**：`if previous is not None:` 有待用验证码时检查冷却时间。
- **第 282 行**：`retry_after_ms = previous["sentAt"] + EMAIL_CODE_COOLDOWN_SECONDS * 1000 - now_ms`，算出还要等多少毫秒：上次发送时间加上冷却毫秒数再减去现在。
- **第 283 行**：`if retry_after_ms > 0:` 还在冷却期内就拒绝本次请求。
- **第 284 行**：`retry_after = int((retry_after_ms + 999) // 1000)`，用 `(ms + 999) // 1000` 做向上取整到整秒，避免显示“请 0 秒后再试”这种尴尬提示。
- **第 285 行**：`raise ApiError(` 开始构造 429 异常。
- **第 286 行**：`429,` HTTP 状态码表示请求过多。
- **第 287 行**：`f"请 {retry_after} 秒后再获取验证码",` 提示用户还需等待的秒数。
- **第 288 行**：`"code_cooldown",` 错误码，方便 PHP 识别并处理。
- **第 289 行**：`{"retryAfter": retry_after},` 附加字段，`Handler._send_error` 会把它合并到响应 JSON 顶层，前端可直接读取。
- **第 290 行**：`)` 结束抛异常调用；由于在 `with state_lock` 内抛出，Python 会自动释放锁。

### 第 291-312 行：发送验证码接口（二）生成、发信失败回滚与返回
{{source}}
- **第 291 行**：`code = f"{secrets.randbelow(1000000):06d}"`。用密码学安全随机数生成 0 到 999999 的整数，并用 `:06d` 补零成 6 位数字字符串（如 `000042`）。相比 `random` 模块，`secrets` 不可预测。
- **第 292 行**：`entry = {` 开始构造要放入 `email_codes` 的条目。
- **第 293 行**：`"hash": hash_email_code(email, purpose, code),` 只保存 HMAC 摘要而不是明文验证码。
- **第 294 行**：`"expiresAt": now_ms + EMAIL_CODE_TTL_SECONDS * 1000,` 过期时间戳（毫秒）。
- **第 295 行**：`"sentAt": now_ms,` 本次发送时间，用于冷却判断和超量时按最旧淘汰。
- **第 296 行**：`"attempts": 0,` 错误尝试计数清零。
- **第 297 行**：`}` 结束条目字典。
- **第 298 行**：`email_codes[key] = entry` 先把新条目写入内存，然后释放锁。先写入再发信是为了让并发请求立即看到冷却状态，防止同一个邮箱被并发触发多封邮件；代价是发信失败时必须回滚（下面处理）。
- **第 299 行**：空行，退出 `with state_lock` 作用域后锁已释放，后面的 SMTP 网络操作不会阻塞其他线程。
- **第 300 行**：`try:` 开始发信并捕获失败。
- **第 301 行**：`send_verification_email(email, purpose, code)` 真正连接 SMTP 发送邮件；这是可能耗时且失败的阻塞操作。
- **第 302 行**：`except Exception:` 捕获发信过程中的任何异常（包括 `ApiError`，例如 SMTP 未配置或发送失败）。
- **第 303 行**：`with state_lock:` 回滚内存条目时重新获得锁。
- **第 304 行**：`if email_codes.get(key) is entry:` 用 `is` 做对象身份比较，确认当前字典里的条目仍然是我们刚放进去的同一个对象。这防止在极端耗时情况下（例如 SMTP 卡住超过冷却时间、另一请求已替换成新条目）误删别人的新验证码。
- **第 305 行**：`email_codes.pop(key, None)` 删除本次失败的条目，让用户可以立刻重试而不用等冷却。
- **第 306 行**：`raise` 把原异常继续向上抛，HTTP 层会把它转成 `email_send_failed` 或原来的 `ApiError`。
- **第 307 行**：空行，分隔失败分支与成功返回。
- **第 308 行**：`return {` 发送成功，返回给 PHP 的 JSON 字典。
- **第 309 行**：`"ok": True,` 表示发送成功。
- **第 310 行**：`"expiresIn": EMAIL_CODE_TTL_SECONDS,` 验证码有效秒数。
- **第 311 行**：`"cooldown": EMAIL_CODE_COOLDOWN_SECONDS,` 再次获取前需等待的秒数。
- **第 312 行**：`}` 结束返回字典；PHP 会把这两个字段转给前端做倒计时提示。

> [!note] 为什么先写状态再发信
> 如果先发信成功再写状态，两个并发请求可能同时通过冷却检查、发出两封邮件。当前实现先在锁内占位，发信失败再按“对象身份”精准删除，既挡住了并发，又不会让用户因发信失败被冷却。`entry` 变量在 `with` 块外仍可访问，因为 Python 的 `with` 不创建新作用域。

### 第 313-338 行：校验验证码接口
{{source}}
- **第 313 行**：空行。
- **第 314 行**：空行。
- **第 315 行**：定义 `handle_verify_email_code(payload: dict[str, Any]) -> dict[str, Any]`，对应 `POST /internal/email-code/verify`。PHP 在注册和重置密码前调用它。
- **第 316 行**：`email = normalize_email(payload.get("email"))`，规范化邮箱。
- **第 317 行**：`purpose = str(payload.get("purpose") or "")`，读取用途字符串。
- **第 318 行**：`code = str(payload.get("code") or "").strip()`，把验证码转成字符串并去首尾空白；保留了前导零（因为 JSON 里若传字符串 `"000123"` 不会被当成数字）。
- **第 319 行**：`if not email or purpose not in ("register", "reset"):` 邮箱为空或用途不是白名单值时直接失败。
- **第 320 行**：抛 `ApiError(400, "验证码不正确或已过期", "invalid_code")`。这里故意和后续失败共用同一条模糊提示，不告诉攻击者到底是参数错了、没发过码还是码错了。
- **第 321 行**：空行。
- **第 322 行**：`key = email_code_key(email, purpose)`，拼出内存键。
- **第 323 行**：`now_ms = time.time() * 1000`，取当前毫秒时间用于过期判断。
- **第 324 行**：`with state_lock:` 在锁内完成查找、计数、比较、删除，避免并发校验同一验证码时多次通过。
- **第 325 行**：`entry = email_codes.get(key)` 读取该邮箱该用途的验证码条目。
- **第 326 行**：`if entry is None or entry["expiresAt"] <= now_ms:` 条目不存在，或已到达/超过过期时间。
- **第 327 行**：`email_codes.pop(key, None)` 顺手清掉可能存在的过期条目（如果 `entry is None`，`pop` 不报错）。
- **第 328 行**：抛 400 `invalid_code`，与不存在的情况保持同样的响应。
- **第 329 行**：`entry["attempts"] = int(entry["attempts"]) + 1`，先增加尝试次数。注意成功的那一次也会先被计数，但随后条目会被删除，所以无影响。
- **第 330 行**：`if entry["attempts"] > EMAIL_CODE_MAX_ATTEMPTS:` 当累计次数超过上限时拒绝。默认上限 5 时，前 5 次会真正比对验证码；第 6 次一进来就先因 `6 > 5` 被拦截并删除条目，不再做摘要比较。
- **第 331 行**：`email_codes.pop(key, None)` 删除条目，强制用户重新获取验证码，防止继续暴力尝试。
- **第 332 行**：抛 `ApiError(429, "验证码错误次数过多，请重新获取", "too_many_attempts")`，用 429 表示需要等待/重新获取。
- **第 333 行**：`expected = entry["hash"]`，取出保存的 HMAC 摘要。
- **第 334 行**：`actual = hash_email_code(email, purpose, code)`，用同样的邮箱、用途和用户提交的验证码重新计算摘要。
- **第 335 行**：`if not hmac.compare_digest(expected, actual):` 用恒定时间比较两个摘要，降低通过响应时间猜测摘要的侧信道风险；两者都是普通 ASCII 十六进制字符串，类型一致。
- **第 336 行**：摘要不一致则抛 400 `invalid_code`。此时 `attempts` 已增加并保留在内存中，用户还有剩余尝试次数；过期时间不会因错误尝试而延长。
- **第 337 行**：验证通过后 `email_codes.pop(key, None)` 删除条目，保证验证码一次性使用，不能重复提交。
- **第 338 行**：离开 `with` 自动释放锁，返回 `{"ok": True}`。由于整个成功判断和删除都在同一临界区，两个并发请求不可能同时验证通过同一个验证码。

### 第 339-359 行：密码哈希（Node.js 兼容 scrypt 格式）
{{source}}
- **第 339 行**：空行。
- **第 340 行**：空行。
- **第 341 行**：分隔注释开始，标明下一节是 “Password hashing (Node.js-compatible scrypt format)”。
- **第 342 行**：注释说明这是与 Node.js 兼容的 scrypt 密码哈希，目的是让从旧 Node 后端迁移过来的用户密码哈希可以继续验证。
- **第 343 行**：分隔注释结束。
- **第 344 行**：空行。
- **第 345 行**：定义 `handle_password_hash(payload: dict[str, Any]) -> dict[str, Any]`，对应 `POST /internal/password/hash`；PHP 在注册和重置密码时调用，把结果存进用户记录的 `passwordHash`。
- **第 346 行**：`password = payload.get("password")`，取出原始密码，可能不是字符串。
- **第 347 行**：`if not isinstance(password, str):` 检查是否为字符串。
- **第 348 行**：`password = "" if password is None else str(password)`。缺失或 `None` 转为空串，其他类型（理论上 PHP 会先校验密码长度）强制转字符串，避免 `.encode` 抛 `AttributeError`。
- **第 349 行**：`salt = secrets.token_hex(16)`，生成 16 字节密码学随机盐并转成 32 个十六进制字符。每个密码独立加盐，即使两个人密码相同，哈希也不同。
- **第 350 行**：`derived = hashlib.scrypt(` 调用标准库 scrypt 密钥派生函数。
- **第 351 行**：`password.encode("utf-8"),` 把密码明文按 UTF-8 转成字节作为输入；不直接拼进哈希字符串。
- **第 352 行**：`salt=salt.encode("utf-8"),` 盐取十六进制字符串的 UTF-8 字节。这与旧 Node 实现保持一致：Node 侧把十六进制盐字符串作为盐字节传入。这样生成的哈希才能与历史数据互通。
- **第 353 行**：`n=16384,` CPU/内存成本参数 N=2^14，是 scrypt 的核心强度参数，与旧后端兼容。
- **第 354 行**：`r=8,` 块大小参数 r=8。
- **第 355 行**：`p=1,` 并行化参数 p=1。
- **第 356 行**：`dklen=64,` 派生密钥长度 64 字节（512 位）。
- **第 357 行**：`maxmem=64 * 1024 * 1024,` 允许 scrypt 使用最多 64 MiB 内存（scrypt 需要约 128·N·r 字节，N=16384、r=8 时约 16 MiB，64 MiB 留足余量，避免默认内存限制报错）。
- **第 358 行**：`)` 结束 `hashlib.scrypt(...)` 调用。
- **第 359 行**：返回 `{"hash": f"scrypt${salt}${derived.hex()}"}`。格式固定为 `scrypt$<盐十六进制>$<派生密钥十六进制>` 三段，用 `$` 分隔，与旧 Node 存储格式一致，PHP 只需把整个字符串存起来。

> [!tip] 参数兼容性从哪来
> 这里没有自定义编码格式，而是完全复刻旧 Node `crypto.scrypt` 的常见组合：盐先转十六进制字符串再作为 UTF-8 字节参与派生，`N=16384, r=8, p=1, dklen=64`。如果改动其中任意一项，老用户的 `passwordHash` 将无法通过校验，因此这些数字不能随意调整。

### 第 360-387 行：密码校验（解析三段格式、恒时比较）
{{source}}
- **第 360 行**：空行。
- **第 361 行**：空行。
- **第 362 行**：定义 `handle_password_verify(payload: dict[str, Any]) -> dict[str, Any]`，对应 `POST /internal/password/verify`；返回 `{"valid": True/False}`，不抛业务异常表示密码错误。
- **第 363 行**：`password = payload.get("password")` 取待验证的明文密码。
- **第 364 行**：`if not isinstance(password, str):` 同哈希接口，处理非字符串输入。
- **第 365 行**：`password = "" if password is None else str(password)`，`None` 变空串，其余强制转字符串，保证后续可以 `.encode`。
- **第 366 行**：`stored = payload.get("hash")` 取出数据库里保存的哈希字符串，可能缺失或类型错误。
- **第 367 行**：`if not isinstance(stored, str):` 不是字符串就无法解析。
- **第 368 行**：`return {"valid": False}`，直接判定无效，不抛异常；这样 PHP 只需把布尔值转成登录失败。
- **第 369 行**：`parts = stored.split("$")` 用 `$` 拆成段，预期恰好三段 `scrypt`、盐、派生密钥。
- **第 370 行**：`if len(parts) != 3 or parts[0] != "scrypt" or not parts[1] or not parts[2]:` 检查段数正确、算法标记是 `scrypt`、盐和派生密钥都非空。格式不合法（如旧版明文、损坏数据）一律视为无效。
- **第 371 行**：`return {"valid": False}` 格式检查失败时返回。
- **第 372 行**：`try:` 开始解析十六进制并执行 scrypt，捕获非法数据引起的异常。
- **第 373 行**：`expected = bytes.fromhex(parts[2])`，把存储的派生密钥十六进制转回原始字节；如果包含非十六进制字符或奇数长度会抛 `ValueError`。
- **第 374 行**：`if not expected:` 空字节串也视为无效格式（例如第三段为空虽然上面已拦，但这里防止解析出零长度）。
- **第 375 行**：`return {"valid": False}` 派生密钥为空时返回无效。
- **第 376 行**：`derived = hashlib.scrypt(` 用存储的盐和相同参数重新计算候选密钥。
- **第 377 行**：`password.encode("utf-8"),` 待验证密码转 UTF-8 字节。
- **第 378 行**：`salt=parts[1].encode("utf-8"),` 使用存储的盐字符串的 UTF-8 字节，和生成时完全一致。
- **第 379 行**：`n=16384,` 与哈希时相同的 N。
- **第 380 行**：`r=8,` 与哈希时相同的 r。
- **第 381 行**：`p=1,` 与哈希时相同的 p。
- **第 382 行**：`dklen=len(expected),` 按存储密钥的字节长度派生，兼容长度不完全为 64 的历史哈希或损坏数据（若 `len(expected)` 过大则由 scrypt 抛错或消耗资源，内部接口才可调用）。
- **第 383 行**：`maxmem=64 * 1024 * 1024,` 与生成时一致的内存上限。
- **第 384 行**：`)` 结束 scrypt 调用。
- **第 385 行**：`except (ValueError, TypeError):` 捕获非法十六进制、非法 scrypt 参数或类型问题。
- **第 385 行补充**：这里的异常不会暴露给调用方，只变成 `valid: false`。
- **第 386 行**：`return {"valid": False}`，解析/计算出错时返回无效。
- **第 387 行**：`return {"valid": hmac.compare_digest(expected, derived)}`。用恒定时间比较存储的期望字节和重新计算的字节；匹配返回 `True`，否则 `False`。输出字典而不是抛 400，让“密码错误”和“哈希损坏”在接口层都是 `valid: false`。

### 第 388-405 行：AI 代理分隔注释与上游错误提取
{{source}}
- **第 388 行**：空行。
- **第 389 行**：空行。
- **第 390 行**：分隔注释开始，标明下一节是 “AI upstream proxy”。
- **第 391 行**：注释文字，说明下面是 AI 上游代理相关代码。
- **第 392 行**：分隔注释结束。
- **第 393 行**：空行。
- **第 394 行**：定义 `extract_upstream_error(text: str) -> str`，从上游返回的响应体文本中提取可读的错误信息，尽量把上游的 JSON 错误翻译给前端。
- **第 395 行**：`try:` 开始尝试按 JSON 解析。
- **第 396 行**：`parsed = json.loads(text)`，解析响应文本；非 JSON 或空串会抛异常。
- **第 397 行**：`if isinstance(parsed, dict):` 只有顶层是对象才按约定字段查找。
- **第 398 行**：`error = parsed.get("error")`，取 OpenAI 风格的 `error` 字段。
- **第 399 行**：`if isinstance(error, dict) and isinstance(error.get("message"), str):` 如果 `error` 是字典且其中的 `message` 是字符串。
- **第 400 行**：`return str(error["message"])`，返回该 `message`（`str` 再包装一次确保类型为字符串，虽然上面已检查）。
- **第 401 行**：`if isinstance(parsed.get("message"), str):` 否则兼容另一种上游格式：顶层直接有字符串 `message`。
- **第 402 行**：`return str(parsed["message"])`，返回顶层消息。
- **第 403 行**：`except Exception:` 捕获 JSON 解析失败（`JSONDecodeError`）及其他任何异常。
- **第 404 行**：`pass` 忽略异常，走兜底逻辑。
- **第 405 行**：`return str(text or "")[:500]`。无法提取结构化消息时返回原始文本（`None` 当空串）截断到最多 500 个字符，控制错误响应体积，避免把巨大的 HTML 错误页透传出去。

### 第 406-427 行：AI 代理入口、用户限流与消息格式校验
{{source}}
- **第 406 行**：空行。
- **第 407 行**：空行。
- **第 408 行**：定义 `handle_ai_chat(payload: dict[str, Any], user_id: str) -> tuple[int, bytes, str]`。它返回三元组 `(HTTP状态码, 响应体字节, Content-Type)`，因为要透传上游响应而不是固定返回 JSON 字典。
- **第 409 行**：`if not user_id:` 检查 PHP 传来的已登录用户 ID（最终来自请求头 `X-MiLearn-User`）。
- **第 410 行**：用户 ID 为空时抛 401 `unauthorized`，防止未登录者借用内部接口消耗 AI 配额。
- **第 411 行**：`if not rate_limit(f"ai:{user_id}", 40, 60 * 1000):` 按用户做限流：键为 `ai:<userId>`，每 60 秒窗口最多 40 次。这层限流在 Python 内存中共享，比 PHP 层更贴近上游调用。
- **第 412 行**：超限时抛 429 `rate_limited`，提示稍后再试。注意每次请求（包括参数校验失败）都会消耗一次限流计数，因为它们发生在调用上游之前。
- **第 413 行**：`if not AI_UPSTREAM_URL:` 检查上游地址是否配置。
- **第 414 行**：未配置时抛 503 `ai_not_configured`。
- **第 415 行**：空行。
- **第 416 行**：`messages = payload.get("messages")` 取出聊天消息数组。
- **第 417 行**：`if not isinstance(messages, list) or len(messages) == 0 or len(messages) > 100:` 要求必须是 `list`，至少 1 条、最多 100 条。限制条数既防滥用也避免构造超大上游请求。
- **第 418 行**：不满足时抛 400 `invalid_messages`。
- **第 419 行**：`for message in messages:` 逐条校验消息结构。
- **第 420 行**：`if not isinstance(message, dict):` 每条消息必须是 JSON 对象。
- **第 421 行**：不是对象时抛 400 `invalid_messages`。
- **第 422 行**：`if message.get("role") not in ("system", "user", "assistant"):` 只允许三种标准角色，不允许客户端伪造 `tool` 等角色或缺失角色。
- **第 423 行**：角色非法时抛 400 `invalid_messages`。
- **第 424 行**：`content = message.get("content")` 取出消息内容。
- **第 425 行**：`if not isinstance(content, (str, list)):` 允许纯文本字符串，也允许内容块数组（用于多模态/分段内容）；数组内部元素不再逐项深校验，交给上游判断。
- **第 426 行**：内容类型不对时抛 400 `invalid_messages`。
- **第 427 行**：循环结束（缩进回到函数体层级）；上面的检查共同保证只有合法结构的消息才会被转发到上游。

### 第 428-440 行：AI 参数归一化与上游请求体
{{source}}
- **第 428 行**：`temperature_value = payload.get("temperature")` 读取可选的采样温度。
- **第 429 行**：`if temperature_value is None:` 未提供或显式 `null` 时。
- **第 430 行**：`temperature_value = 0.6`，使用默认温度 0.6，`0` 是合法值不会被替换。
- **第 431 行**：`max_tokens_value = payload.get("max_tokens")` 读取可选的最大生成 token 数。
- **第 432 行**：`if max_tokens_value is None:` 未提供或为 `null` 时。
- **第 433 行**：`max_tokens_value = 1400`，默认上限 1400。
- **第 434 行**：`upstream_body = {` 开始构造发给上游的请求体，后面用 JSON 序列化。
- **第 435 行**：`"model": AI_MODEL or str(payload.get("model") or "agnes-3.0-flash"),`。正常情况下使用服务端配置的 `AI_MODEL` 覆盖客户端请求里的 `model`，防止客户端随意切模型；只有 `AI_MODEL` 为空时才退而使用客户端传的 `model`，再为空用 `"agnes-3.0-flash"`。这里 `payload.get("model")` 若是非字符串会被 `str()` 强制转换。
- **第 436 行**：`"messages": messages,` 转发已经校验过的消息数组。
- **第 437 行**：`"temperature": min(2.0, max(0.0, clamp_number(temperature_value, 0.0, 2.0))),`。`clamp_number` 失败时返回下限 `0.0`；外面再套一层 `max/min` 是多余的防御，但也确保结果一定在 0 到 2 之间。即使传入非法字符串也不会报错，而是得到 0.0。
- **第 438 行**：`"max_tokens": clamp_round(max_tokens_value, 1, 4096),`。归一化到 1 到 4096 之间并取整；非数字变成下限 1，浮点数按银行家舍入。
- **第 439 行**：`"stream": False,` 强制非流式，因为本服务用 `upstream.read()` 一次性读完整个响应再转给 PHP，不处理 SSE 流。
- **第 440 行**：`}` 结束请求体字典；通过丢弃其他字段（如客户端可能传的 `tools`、`stream_options`）实现白名单转发。

### 第 441-462 行：构造上游请求头并发送读取响应
{{source}}
- **第 441 行**：`headers = {` 开始构造请求头。
- **第 442 行**：`"Content-Type": "application/json",` 告诉上游请求体是 JSON。
- **第 443 行**：`"Accept": "application/json",` 期望上游返回 JSON。
- **第 444 行**：`"User-Agent": "MiLearn/1.0 backend",` 标识调用方，便于上游排查来源。
- **第 445 行**：`}` 结束初始请求头字典。
- **第 446 行**：`if AI_API_KEY:` 配置了 API Key 时。
- **第 447 行**：`headers["Authorization"] = f"Bearer {AI_API_KEY}"`，按标准 Bearer 方式添加鉴权头。该值只存在于服务端内存，不会出现在响应或日志中。
- **第 448 行**：`if AI_SECRET_HEADER and AI_SECRET_VALUE:` 如果自定义网关鉴权头名和值都非空。
- **第 449 行**：`headers[AI_SECRET_HEADER] = AI_SECRET_VALUE`，添加自定义头（默认头名 `X-MiLearn-Secret`），用于上游网关校验。两者任意为空就跳过，避免发送空鉴权头。
- **第 450 行**：空行。
- **第 451 行**：`request = urllib.request.Request(` 构造 `urllib` 请求对象。
- **第 452 行**：`AI_UPSTREAM_URL,` 请求目标 URL（全局配置）。
- **第 453 行**：`data=json.dumps(upstream_body, ensure_ascii=False).encode("utf-8"),` 把请求体序列化为 JSON 并编码成 UTF-8 字节；`ensure_ascii=False` 保留中文原字符而非 `\uXXXX` 转义，节省体积并保持可读性。
- **第 454 行**：`headers=headers,` 传入上面组装的头。
- **第 455 行**：`method="POST",` 使用 POST 方法。
- **第 456 行**：`)` 结束 `Request` 构造。
- **第 457 行**：`timeout_seconds = AI_TIMEOUT_MS / 1000.0`，把毫秒配置转成秒（浮点数），供 `urlopen` 使用。
- **第 458 行**：`try:` 开始执行网络请求与异常映射。
- **第 459 行**：`with urllib.request.urlopen(request, timeout=timeout_seconds) as upstream:` 发起请求并进入上下文管理器，退出时自动关闭响应流。`urlopen` 对 4xx/5xx 会抛 `HTTPError`，对连接/超时问题抛 `URLError`/超时异常。
- **第 460 行**：`body = upstream.read()` 一次性读取完整响应体。因为强制 `stream: False`，上游返回的是完整 JSON；这也意味着响应会全部驻留内存，需要 PHP 侧和超时配置配合限制。
- **第 461 行**：`content_type = upstream.headers.get("Content-Type", "application/json; charset=utf-8")` 读取上游的响应类型，缺失时用 JSON UTF-8 作为默认值，随后透传给 PHP。
- **第 462 行**：`return 200, body, content_type`，返回三元组：状态码 200、原始响应字节、内容类型。这里直接返回 `urlopen` 成功的结果，即使上游在 200 里放了业务错误也原样透传。

### 第 463-491 行：上游错误、超时与网络异常映射
{{source}}
- **第 463 行**：`except urllib.error.HTTPError as error:` 捕获上游返回的非 2xx HTTP 状态（`HTTPError` 也是文件式响应对象，可读取错误体）。
- **第 464 行**：`try:` 开始读取上游错误响应体。
- **第 465 行**：`text = error.read().decode("utf-8", errors="replace")`，按 UTF-8 解码错误体；遇到非法字节用替换字符而不是抛异常，保证一定能得到字符串。
- **第 466 行**：`except Exception:` 读取或解码错误体本身也可能失败（如连接已断开）。
- **第 467 行**：`text = ""` 失败时把错误文本设为空串。
- **第 468 行**：`message = extract_upstream_error(text)`，从错误体中尽量提取结构化 `error.message` 或顶层 `message`，否则取截断原文。
- **第 469 行**：`print(f"AI upstream returned {error.code}", file=sys.stderr, flush=True)`，只把状态码写到标准错误，不打印请求头、密钥或完整响应体。
- **第 470 行**：`status = error.code if error.code >= 400 else 502`，正常情况下上游错误码 >=400 就原样透传（如 401/429/500），否则统一兜底为 502。
- **第 471 行**：`error_payload = {` 开始构造统一错误 JSON。
- **第 472 行**：`"error": {` 与前端/PHP 约定一致的外层 `error` 对象。
- **第 473 行**：`"message": message or "AI 上游请求失败",` 上游消息为空时用中文默认提示。
- **第 474 行**：`"code": "ai_upstream_error",` 固定错误码，前端可根据它提示。
- **第 475 行**：`}` 结束内层错误对象。
- **第 476 行**：`}` 结束外层字典。
- **第 477 行**：`return (` 开始返回三元组。
- **第 478 行**：`status,` 透传或 502 兜底后的状态码。
- **第 479 行**：`json.dumps(error_payload, ensure_ascii=False).encode("utf-8"),` 序列化错误 JSON 为 UTF-8 字节。
- **第 480 行**：`"application/json; charset=utf-8",` 内容类型。
- **第 481 行**：`)` 结束返回元组；这个错误由 `Handler` 直接 `_send` 给 PHP，PHP 再原样转发状态码和正文给浏览器。
- **第 482 行**：`except (TimeoutError, socket.timeout):` 捕获直接抛出的超时异常（不同 Python 版本/场景可能用其中一种）。
- **第 483 行**：`raise ApiError(504, "AI 请求超时，请稍后再试", "ai_timeout")`，用 504 Gateway Timeout 表示上游响应超时。
- **第 484 行**：`except urllib.error.URLError as error:` 捕获 URL 错误，常见于 DNS 失败、连接被拒绝、上游证书问题等。
- **第 485 行**：`if isinstance(error.reason, (TimeoutError, socket.timeout)):` 有时 `urlopen` 把超时包装在 `URLError.reason` 里而不是直接抛超时。
- **第 486 行**：是超时原因则同样转成 504 `ai_timeout`。
- **第 487 行**：`print(f"AI proxy failed: {type(error).__name__}", file=sys.stderr, flush=True)`，非超时网络错误只记录异常类型名，不记录 URL、头或密钥。
- **第 488 行**：`raise ApiError(502, "无法连接 AI 服务，请检查后端网络", "ai_network_error")`，给调用方 502 和通用提示。
- **第 489 行**：`except Exception as error:` 捕获其余所有异常作为最后一道防线。
- **第 490 行**：同样只把异常类型名立即写入标准错误，避免泄露敏感信息或堆栈细节。
- **第 491 行**：同样抛 502 `ai_network_error`。注意 `HTTPError` 是 `URLError` 的子类，但 Python 按 `except` 顺序匹配，第 463 行已经先接住了 HTTP 错误，所以不会被这里的通用网络错误吞掉。

> [!warning] 超时配置要两端匹配
> Python 侧的 `AI_TIMEOUT_MS` 默认 120 秒、范围 5 到 300 秒；PHP 的 `handle_ai` 在调用 `internal_request` 时使用 `ai_timeout_ms / 1000 + 5` 秒，比上游超时多留 5 秒缓冲，确保 Python 有机会先返回结构化的 504 错误，而不是 PHP 先断连报“辅助服务不可用”。如果只改一边，可能出现前端看到错误码不一致的情况。

### 第 492-500 行：HTTP 服务分隔注释与 `Handler` 类声明
{{source}}
- **第 492 行**：空行。
- **第 493 行**：空行。
- **第 494 行**：分隔注释开始，标明下一节是 “HTTP server”。
- **第 495 行**：注释文字，说明下面是 HTTP 请求处理器。
- **第 496 行**：分隔注释结束。
- **第 497 行**：空行。
- **第 498 行**：`class Handler(BaseHTTPRequestHandler):` 继承标准库的请求处理器。`ThreadingHTTPServer` 会为每个连接创建该类的实例并调用 `do_GET` 或 `do_POST`。
- **第 499 行**：`protocol_version = "HTTP/1.1"` 声明使用 HTTP/1.1 协议。HTTP/1.1 下响应必须带 `Content-Length` 或分块编码，后面 `_send` 显式发送 `Content-Length`；同时也需正确处理 `Host` 头（由基类解析）。
- **第 500 行**：`server_version = "MiLearnPython/1.0"` 设置 `Server` 响应头中的名称/版本，便于识别服务；基类的 `sys_version` 仍可能被拼接，除非另行覆盖，这里没有暴露敏感信息。

### 第 501-506 行：精简请求日志 `log_message`
{{source}}
- **第 501 行**：空行。
- **第 502 行**：`def log_message(self, format: str, *args: Any) -> None:  # noqa: A002` 重写基类的日志方法。参数名 `format` 遮蔽了内置函数 `format`，所以加 `# noqa: A002` 告诉代码检查工具这是有意兼容父类签名。
- **第 503 行**：注释说明保持请求日志简洁，绝不记录密钥或请求体；默认实现会把请求行等写到 stderr，这里保留该行为但明确不记录 headers/body。
- **第 504 行**：`sys.stderr.write(` 向标准错误写入一行日志。
- **第 505 行**：`"%s - %s\n" % (self.address_string(), format % args)`。`self.address_string()` 返回客户端地址（现代 Python 默认返回 IP 字符串而不做反向 DNS 查询），`format % args` 格式化请求行与状态（如 `"POST /internal/ai/chat HTTP/1.1" 200 -`）。不包含内部令牌、SMTP 密码或 AI 密钥。
- **第 506 行**：`)` 结束 `write` 调用；注意没有显式 `flush`，stderr 通常行缓冲/无缓冲，但关键错误日志处都用了 `flush=True`。

### 第 507-510 行：内部令牌校验 `_authorized`
{{source}}
- **第 507 行**：空行。
- **第 508 行**：`def _authorized(self) -> bool:` 判断当前请求是否携带合法内部令牌。
- **第 509 行**：`token = self.headers.get("X-MiLearn-Internal", "")`，从 HTTP 头读取 PHP 发来的令牌；头名大小写不敏感由 `email.message.Message` 实现保证；缺失时得到空串。
- **第 510 行**：`return bool(token) and hmac.compare_digest(token, INTERNAL_TOKEN)`。先用 `bool(token)` 拒绝空令牌；再调用 `hmac.compare_digest` 做恒定时间比较，降低通过响应耗时逐字符猜测令牌的风险。`compare_digest` 要求两个参数都是字符串（或都是字节串），这里 `token` 来自 HTTP 头是 `str`，`INTERNAL_TOKEN` 也是 `str`，类型一致。所有 GET/POST 路由都会调用它。

### 第 511-527 行：底层响应发送 `_send`
{{source}}
- **第 511 行**：空行。
- **第 512 行**：`def _send(self, status: int, body: bytes, content_type: str, extra_headers: dict[str, str] | None = None) -> None:` 统一的原始响应发送函数，支持附加响应头（虽然目前路由层大多不传 `extra_headers`，保留给扩展使用）。
- **第 513 行**：`self.send_response(status)` 发送 HTTP 状态行以及基类自动添加的 `Server`、`Date` 头。
- **第 514 行**：`self.send_header("Content-Type", content_type)` 发送内容类型，例如 `application/json; charset=utf-8` 或上游透传的类型。
- **第 515 行**：`self.send_header("Content-Length", str(len(body)))` 发送字节长度。HTTP/1.1 必须明确长度或使用分块编码，这里按 `bytes` 长度计算，中文 UTF-8 按字节数正确计算。
- **第 516 行**：`self.send_header("Cache-Control", "no-store")` 禁止浏览器/代理缓存响应，验证码、令牌状态、AI 结果都不应被缓存。
- **第 517 行**：`self.send_header("X-Content-Type-Options", "nosniff")` 阻止浏览器猜测 MIME 类型，降低内容嗅探风险。
- **第 518 行**：`if extra_headers:` 如果传入非空附加头字典。
- **第 519 行**：`for name, value in extra_headers.items():` 遍历键值对。
- **第 520 行**：`self.send_header(name, value)` 逐个追加到响应头；调用方需保证头名/值合法，避免响应拆分。
- **第 521 行**：`self.send_header("Connection", "close")` 声明本次响应后关闭连接。`BaseHTTPRequestHandler.send_header` 在识别到 `Connection: close` 时会把 `self.close_connection` 置为 `True`，所以即使协议是 HTTP/1.1，每个请求结束后连接也会关闭，不会复用。这与 PHP 侧的 `Connection: close` 一致，简单且避免半开连接占用线程。
- **第 522 行**：`self.end_headers()` 写出空行，结束响应头部分，之后就是响应体。
- **第 523 行**：`if body:` 只有响应体非空才写入。
- **第 524 行**：`try:` 开始写响应体。
- **第 525 行**：`self.wfile.write(body)` 把字节写到套接字输出流。
- **第 526 行**：`except BrokenPipeError:` 客户端在响应前断开连接时会抛出管道破裂错误，这属于正常网络情况。
- **第 527 行**：`pass` 静默忽略，避免在日志里刷异常堆栈；注意其他 `OSError` 仍会向上抛出，由调用方的兜底捕获。

### 第 528-535 行：JSON 响应包装 `_send_json`
{{source}}
- **第 528 行**：空行。
- **第 529 行**：`def _send_json(self, status: int, payload: dict[str, Any], extra_headers: dict[str, str] | None = None) -> None:` 把 Python 字典序列化成 JSON 并调用 `_send`。
- **第 530 行**：`body = json.dumps(` 开始序列化 `payload`。
- **第 531 行**：`payload,` 要序列化的字典，可能包含中文错误信息和布尔字段。
- **第 532 行**：`ensure_ascii=False,` 保留中文等非 ASCII 字符原样输出，响应更小且便于调试；HTTP 头已经声明 UTF-8。
- **第 533 行**：`separators=(",", ":"),` 去掉分隔符后的空格，得到紧凑 JSON，例如 `{"ok":true}`。
- **第 534 行**：`)` 结束 `json.dumps`，`.encode("utf-8")` 把 JSON 文本编码为 UTF-8 字节，交给 `_send` 计算 `Content-Length`。
- **第 535 行**：`self._send(status, body, "application/json; charset=utf-8", extra_headers)`，统一设置 JSON 内容类型并透传附加头；所有普通成功响应和 `ApiError` 最终都走这里。

### 第 536-543 行：统一错误响应 `_send_error`
{{source}}
- **第 536 行**：空行。
- **第 537 行**：`def _send_error(self, error: ApiError) -> None:` 把 `ApiError` 转成 HTTP 错误响应。
- **第 538 行**：`payload: dict[str, Any] = {` 构造基础响应字典，类型标注便于阅读。
- **第 539 行**：`"error": {"message": error.message, "code": error.code}`，内层固定包含 `message`（给用户看）和 `code`（给程序判断）。
- **第 540 行**：`}` 结束基础字典（注意这一行没有尾随逗号，是字典闭合）。
- **第 541 行**：`if error.extra:` 如果异常带有附加字段（例如 `{"retryAfter": 42}`）。
- **第 542 行**：`payload.update(error.extra)`，把附加字段合并到**顶层**而不是 `error` 内层；例如验证码冷却响应会变成 `{"error":{...},"retryAfter":42}`。这也意味着如果 `extra` 里有 `error` 键会覆盖原错误对象，调用方需注意不要传冲突键。
- **第 543 行**：`self._send_json(error.status, payload)`，用异常携带的状态码发送 JSON。

### 第 544-547 行：强制内部认证 `_require_auth`
{{source}}
- **第 544 行**：空行。
- **第 545 行**：`def _require_auth(self) -> None:` 封装“认证失败就抛异常”的检查，路由入口直接调用。
- **第 546 行**：`if not self._authorized():` 调用前面的恒定时间校验。
- **第 547 行**：`raise ApiError(401, "内部服务认证失败", "unauthorized")`。令牌缺失或不匹配都返回相同的 401 和错误码，不泄露“令牌格式对不对”等细节。

### 第 548-563 行：受限读取请求体 `_read_body`
{{source}}
- **第 548 行**：空行。
- **第 549 行**：`def _read_body(self, max_bytes: int) -> bytes:` 读取请求体原始字节，并强制最大长度，防止超大请求耗尽内存。
- **第 550 行**：`length_header = self.headers.get("Content-Length")` 取 `Content-Length` 头；本实现只支持带长度头的请求，不处理 `Transfer-Encoding: chunked`。
- **第 551 行**：`try:` 开始把头部字符串转成整数。
- **第 552 行**：`length = int(length_header) if length_header is not None else 0`，缺失长度按 0 处理（视为空请求体）；存在则转整数。
- **第 553 行**：`except ValueError:` 非数字长度（如 `abc`）无法解析。
- **第 554 行**：`length = 0`，容错按空体处理，而不是崩溃。
- **第 555 行**：`if length < 0:` 负数长度不合法。
- **第 556 行**：`length = 0`，同样当空体。
- **第 557 行**：`if length > max_bytes:` 在真正读取前先检查声明长度，避免为超大请求分配/读取内存。
- **第 558 行**：`self.close_connection = True`，标记本次响应后关闭连接，避免未读的请求体残留在连接里造成协议错位。
- **第 559 行**：`raise ApiError(413, "请求内容过大", "payload_too_large")`，返回 413 Payload Too Large。
- **第 560 行**：`data = self.rfile.read(length) if length else b""`。长度为 0 时不读，直接空字节串；否则精确读取 `length` 个字节。`rfile.read(n)` 可能因网络原因返回少于 `n` 字节，这里没有再循环读满，但在本机回环且 PHP 一次性写出的场景下通常一次读满。
- **第 561 行**：`if len(data) > max_bytes:` 对实际读到的数据再做一次长度检查（声明已检查过，属于防御性校验，例如底层流行为异常或未来改动）。
- **第 562 行**：`raise ApiError(413, "请求内容过大", "payload_too_large")`，若实际超限同样返回 413。
- **第 563 行**：`return data`，返回原始请求体字节，交给 `_read_json` 或 AI 路由解析。

### 第 564-575 行：JSON 请求体解析 `_read_json`
{{source}}
- **第 564 行**：空行。
- **第 565 行**：`def _read_json(self, max_bytes: int = 1024 * 1024) -> dict[str, Any]:` 默认限制 1 MiB 以内，读取并解析 JSON 对象。除 AI 接口外，其余内部 JSON 接口都用默认上限。
- **第 566 行**：`raw = self._read_body(max_bytes)`，先受限读取字节；若超限，`_read_body` 已抛 413 `payload_too_large`。
- **第 567 行**：`if not raw.strip():` 请求体为空或只有空白字符（空格、换行等）。
- **第 568 行**：`return {}`，返回空字典，由下游业务函数给出具体参数错误（如验证码接口会报用途不正确/邮箱为空）。
- **第 569 行**：`try:` 开始 UTF-8 解码和 JSON 解析。
- **第 570 行**：`decoded = json.loads(raw.decode("utf-8"))`。先按 UTF-8 解码字节，再解析 JSON；非法 UTF-8 或非法 JSON 都会抛异常。
- **第 571 行**：`except Exception:` 捕获解码错误（`UnicodeDecodeError`）、JSON 语法错误（`JSONDecodeError`）等。
- **第 572 行**：`raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")`，统一返回 400。
- **第 573 行**：`if not isinstance(decoded, dict):` 顶层必须是 JSON 对象。数组、字符串、数字、`null` 都会被拒绝，因为业务处理函数都按字典调用 `.get()`。
- **第 574 行**：`raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")`，同样 400。
- **第 575 行**：`return decoded`，返回解析后的字典给具体接口。

### 第 576-598 行：GET 路由与健康检查
{{source}}
- **第 576 行**：空行。
- **第 577 行**：`def do_GET(self) -> None:  # noqa: N802` 实现 GET 方法。方法名必须遵循 `BaseHTTPRequestHandler` 约定的 `do_GET` 大小写，所以加 `# noqa: N802` 关闭命名风格检查。
- **第 578 行**：`try:` 开始统一异常捕获。
- **第 579 行**：`path = self.path.split("?", 1)[0]`，去掉查询字符串部分（? 后内容）只保留路径；避免 `/internal/health?x=1` 之类被误判，也明确查询参数不参与路由。
- **第 580 行**：`if path == "/internal/health":` 唯一支持的 GET 路由。
- **第 581 行**：`self._require_auth()` 健康检查也要求内部令牌；PHP 的 `python_health()` 通过 `internal_request` 自动带上 `X-MiLearn-Internal` 头并设置 2 秒超时。
- **第 582 行**：`self._send_json(` 发送 200 JSON 响应。
- **第 583 行**：`200,` 状态码。
- **第 584 行**：`{` 开始健康信息字典。
- **第 585 行**：`"ok": True,` 表示服务存活。
- **第 586 行**：`"service": "milearn-python",` 服务标识，PHP 的健康接口会把 `ok` 合并成 `pythonService` 字段展示。
- **第 587 行**：`"emailConfigured": EMAIL_CONFIGURED,` 只返回是否配置了 SMTP 的布尔值，不返回任何账号或密码。
- **第 588 行**：`"aiConfigured": bool(AI_UPSTREAM_URL),` 只返回是否配置了 AI 上游地址的布尔值，不暴露地址和密钥。
- **第 589 行**：`"time": iso_now(),` 当前 UTC 毫秒精度 ISO 时间字符串。
- **第 590 行**：`}` 结束健康信息字典。
- **第 591 行**：`)` 结束 `_send_json` 调用。
- **第 592 行**：`return` 结束处理，避免继续往下执行到 404 分支。
- **第 593 行**：`raise ApiError(404, "接口不存在", "not_found")`，其他 GET 路径统一 404，不区分“路径存在但方法不对”等细节。
- **第 594 行**：`except ApiError as error:` 捕获业务异常。
- **第 595 行**：`self._send_error(error)` 发送统一错误 JSON。
- **第 596 行**：`except Exception as error:` 捕获未预期异常作为最后防线。
- **第 597 行**：`print(f"Python service GET error: {type(error).__name__}", file=sys.stderr, flush=True)`，只记录异常类名，避免日志泄露路径、配置或堆栈细节。
- **第 598 行**：`self._send_error(ApiError(500, "服务器内部错误", "internal_error"))`，返回通用 500，不把内部错误信息暴露给调用方。

### 第 599-615 行：POST 入口认证与共享限流路由
{{source}}
- **第 599 行**：空行。
- **第 600 行**：`def do_POST(self) -> None:  # noqa: N802` 实现 POST 方法，命名遵循基类约定。
- **第 601 行**：`try:` 开始统一异常处理，包住整个路由分发。
- **第 602 行**：`self._require_auth()` 在检查路由之前先验证内部令牌；这样未授权的调用者连有哪些接口都无法探测。
- **第 603 行**：`path = self.path.split("?", 1)[0]`，与 GET 相同，只拿 `?` 前的路径。
- **第 604 行**：`if path == "/internal/rate-limit":` 共享限流接口，对应 PHP `lib.php` 的 `rate_limit()`。
- **第 605 行**：`payload = self._read_json()` 读取并解析 JSON，默认上限 1 MiB。
- **第 606 行**：`key = str(payload.get("key") or "")`，读取限流键并转成字符串；空值变空串。
- **第 607 行**：`limit = int(clamp_number(payload.get("limit", 0), 0, 1_000_000))`，读取上限次数，默认 0，夹紧到 0 到 1,000,000 后转整数。非法或缺失都会变成 0，随后被下面的参数校验拒绝。
- **第 608 行**：`window_ms = int(clamp_number(payload.get("window_ms", 0), 1, 86_400_000))`，读取窗口毫秒数，默认 0，夹紧到 1 毫秒到 24 小时（86,400,000 毫秒）再取整。传入 0 会落到下限 1 而不是报错，这是夹紧策略的一个边界行为。
- **第 609 行**：`if key == "" or limit <= 0:` 限流键不能为空，上限必须大于 0。
- **第 610 行**：`raise ApiError(400, "限流参数不正确", "invalid_rate_limit")`，参数不合法返回 400。
- **第 611 行**：`self._send_json(` 发送 200 JSON 响应。
- **第 612 行**：`200,` 状态码。
- **第 613 行**：`{"allowed": rate_limit(key, limit, window_ms)},` 调用内存限流函数，把布尔结果放进 `allowed` 字段；PHP 侧读取 `$response['json']['allowed']` 并转成布尔值。
- **第 614 行**：`)` 结束 `_send_json`。
- **第 615 行**：`return` 路由处理完毕，结束本次 POST。

### 第 616-631 行：密码与邮箱验证码内部路由
{{source}}
- **第 616 行**：`if path == "/internal/password/hash":` 匹配密码哈希接口。
- **第 617 行**：`payload = self._read_json()` 解析 JSON 请求体（含 `password`）。
- **第 618 行**：`self._send_json(200, handle_password_hash(payload))`，直接调用业务函数，把返回的 `{"hash": "..."}` 以 200 发给 PHP。
- **第 619 行**：`return` 结束该分支。
- **第 620 行**：`if path == "/internal/password/verify":` 匹配密码校验接口。
- **第 621 行**：`payload = self._read_json()` 解析包含 `password` 和 `hash` 的 JSON。
- **第 622 行**：`self._send_json(200, handle_password_verify(payload))`，返回 `{"valid": true/false}`，无论密码对不对 HTTP 状态都是 200。
- **第 623 行**：`return`。
- **第 624 行**：`if path == "/internal/email-code/send":` 匹配发送邮箱验证码接口。
- **第 625 行**：`payload = self._read_json()` 解析包含 `email` 和 `purpose` 的 JSON。
- **第 626 行**：`self._send_json(200, handle_send_email_code(payload))`，成功返回 `{ok, expiresIn, cooldown}`；如果抛 `ApiError`（如 429 冷却、503 未配置、502 发信失败），会跳出到下面的 `except ApiError` 统一处理。
- **第 627 行**：`return`。
- **第 628 行**：`if path == "/internal/email-code/verify":` 匹配校验验证码接口。
- **第 629 行**：`payload = self._read_json()` 解析包含 `email`、`purpose`、`code` 的 JSON。
- **第 630 行**：`self._send_json(200, handle_verify_email_code(payload))`，成功返回 `{"ok": true}`，失败由抛出的 `ApiError` 统一转成 400/429。
- **第 631 行**：`return`。

### 第 632-643 行：AI 代理路由与大请求体解析
{{source}}
- **第 632 行**：`if path == "/internal/ai/chat":` 匹配 AI 聊天代理接口。
- **第 633 行**：`raw = self._read_body(24 * 1024 * 1024)`，AI 请求可能包含较长上下文或图片内容块，所以单独把上限提高到 24 MiB（PHP 侧用 `MAX_AI_BYTES` 同样限制原始请求体），而没有使用 `_read_json` 默认的 1 MiB。
- **第 634 行**：`try:` 开始解析 JSON。
- **第 635 行**：`payload = json.loads(raw.decode("utf-8")) if raw.strip() else {}`，非空请求体按 UTF-8 解码并解析 JSON；空体或纯空白直接给空字典，后续消息校验会返回 400 `invalid_messages`。
- **第 636 行**：`except Exception:` 捕获 UTF-8 解码或 JSON 语法错误。
- **第 637 行**：`raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")`，与 `_read_json` 保持一致的错误格式。
- **第 638 行**：`if not isinstance(payload, dict):` 同样要求顶层是对象。
- **第 639 行**：`raise ApiError(400, "请求 JSON 格式不正确", "invalid_json")`，否则 400。
- **第 640 行**：`user_id = self.headers.get("X-MiLearn-User", "").strip()`，从专门的头读取已登录用户 ID（由 PHP `handle_ai` 在验证会话后注入，不能由浏览器直接伪造到 Python，因为 PHP 会覆盖该头）。这里去掉首尾空白，缺失为空串，交给 `handle_ai_chat` 判 401。
- **第 641 行**：`status, body, content_type = handle_ai_chat(payload, user_id)`，执行 AI 校验、限流和上游请求，得到上游状态码、原始响应体和内容类型；若发生 `ApiError` 会跳到统一异常处理。
- **第 642 行**：`self._send(status, body, content_type)`，按上游状态码与内容类型原样发送响应，不重新序列化，也不额外包一层 JSON；这样前端看到的响应结构与上游一致。
- **第 643 行**：`return`。

### 第 644-649 行：POST 404 与统一异常兜底
{{source}}
- **第 644 行**：`raise ApiError(404, "接口不存在", "not_found")`，所有未匹配的 POST 路径统一返回 404。
- **第 645 行**：`except ApiError as error:` 捕获路由和各业务函数抛出的所有业务异常。
- **第 646 行**：`self._send_error(error)`，用 `_send_error` 序列化成 `{"error":{"message","code"}}` 并附带 `extra` 顶层字段，发送对应状态码。
- **第 647 行**：`except Exception as error:` 捕获未预期异常（编程错误、磁盘/网络意外等）。
- **第 648 行**：`print(f"Python service POST error: {type(error).__name__}", file=sys.stderr, flush=True)`，只把异常类名写到标准错误，保留排错线索但不泄露请求体、令牌、SMTP 密码或 AI 密钥。
- **第 649 行**：`self._send_error(ApiError(500, "服务器内部错误", "internal_error"))`，返回通用 500 JSON，不暴露内部异常文本和堆栈。

### 第 650-656 行：空行与多线程服务器类 `ServiceServer`
{{source}}
- **第 650 行**：空行，分隔 `Handler` 类与下面的服务器类。
- **第 651 行**：空行。
- **第 652 行**：`class ServiceServer(ThreadingHTTPServer):` 继承标准库的多线程 HTTP 服务器。`ThreadingHTTPServer` 在 `TCPServer` 基础上为每个请求在新线程中运行 `Handler`，所以慢 SQL 以外的慢操作（如 SMTP 发信或 AI 上游请求）不会阻塞其他请求。
- **第 653 行**：`daemon_threads = True`。工作线程设为守护线程：主线程退出时不必等待这些线程结束，避免某个卡住的 SMTP/AI 请求导致进程无法退出。服务关闭时未完成的请求可能被直接中断，但这比挂死更好。
- **第 654 行**：`allow_reuse_address = True`。允许服务器套接字绑定处于 `TIME_WAIT` 状态的本地地址，重启服务（例如修改 `.env` 后重启 `start.sh`）时能立刻重新占用同一个端口，不会因 `Address already in use` 失败。
- **第 655 行**：空行，类体结束（只有两个类属性覆盖）。
- **第 656 行**：空行。

### 第 657-674 行：`main` 启动流程与脚本入口
{{source}}
- **第 657 行**：`def main() -> None:` 定义程序入口函数，把创建服务器和运行循环集中在一起，便于阅读也便于被测试导入时不自动启动。
- **第 658 行**：`server = ServiceServer(("127.0.0.1", SERVICE_PORT), Handler)`，在回环地址 `127.0.0.1` 的 `SERVICE_PORT` 端口上创建服务器，使用上面定义的 `Handler` 处理请求。固定绑定回环地址意味着只有本机进程（PHP 后端）能连接，外网无法直接访问。
- **第 659 行**：`print(` 开始打印启动日志。
- **第 660 行**：`f"MiLearn Python helper listening on http://127.0.0.1:{SERVICE_PORT} "`，第一段显示监听地址和端口，方便运维确认服务已启动。
- **第 661 行**：`f"(email={'configured' if EMAIL_CONFIGURED else 'off'}, "`，只显示邮箱是否已配置的布尔状态，不打印发信账号、授权码等敏感值。
- **第 662 行**：`f"ai={'configured' if AI_UPSTREAM_URL else 'off'})",`，只显示 AI 上游是否配置，不打印 URL、API Key 或自定义密钥。
- **第 663 行**：`flush=True,` 立即刷新标准输出，避免输出被缓冲时进程管理脚本看不到启动完成提示。
- **第 664 行**：`)` 结束 `print` 调用。
- **第 665 行**：`try:` 开始运行服务并处理退出。
- **第 666 行**：`server.serve_forever()` 阻塞运行 HTTP 服务循环，持续接受连接并为每个请求派发线程，直到收到中断或调用 `shutdown()`。
- **第 667 行**：`except KeyboardInterrupt:` 捕获 Ctrl+C 发出的中断信号。
- **第 668 行**：`pass` 正常退出，不打印异常堆栈；因此本地运行按 Ctrl+C 停止服务是干净退出。
- **第 669 行**：`finally:` 无论正常中断还是其他异常导致 `serve_forever` 退出，都执行清理。
- **第 670 行**：`server.server_close()` 关闭监听套接字，释放端口；配合 `ServiceServer` 的 `allow_reuse_address`，再次启动不会因端口残留状态失败。
- **第 671 行**：空行。
- **第 672 行**：空行。
- **第 673 行**：`if __name__ == "__main__":` 只有直接执行本文件（`python3 server/service.py`）时才满足；如果被其他模块 `import`，不会自动启动服务器，方便测试或复用工具函数。
- **第 674 行**：`main()` 调用入口函数，正式启动服务。

## 易错点与修改建议

- **`INTERNAL_TOKEN` 的优先级与随机密钥去耦**：第 70 行生成的随机 `EMAIL_CODE_SECRET` 只保存在变量里，没有写回环境变量；第 71-75 行读取的是 `os.environ.get("EMAIL_CODE_SECRET")`。因此如果两者都没配置，内部令牌会回退到源码固定默认串，而不是每启动随机变化。生产环境应显式配置 `INTERNAL_API_TOKEN` 为足够长的随机值，并同时配置 `EMAIL_CODE_SECRET`，PHP 与 Python 两侧都读取同一份 `.env`。
- **验证码状态“先占位、失败回滚”与并发**：`handle_send_email_code` 在锁内先写入 `email_codes[key]` 再在锁外发 SMTP，失败时用 `is` 身份比较回滚。不要误以为只有发信成功才写状态；也不要把它改成“发信成功后再写”，否则并发请求会绕过冷却发出多封邮件。若要扩展用途（如绑定新邮箱），记得同步更新 `purpose` 白名单、`email_code_key` 和邮件文案。
- **验证码错误次数边界**：`attempts` 在比较摘要之前就自增，检查条件是 `> EMAIL_CODE_MAX_ATTEMPTS`。默认上限 5 时是“前 5 次真正比对，第 6 次请求直接 429 并删除验证码”，而成功也会先自增一次再删除条目。若调整上限或改成“先比较再自增”，需要同步考虑这一点。
- **SMTP 配置与错误日志**：`EMAIL_CONFIGURED` 要求 `SMTP_HOST`、`SMTP_USER`、`SMTP_PASS`、`MAIL_FROM` 四项全部非空；`MAIL_FROM` 未设时默认等于 `SMTP_USER`。`SMTP_SECURE` 的值为空字符串时也会被当成 `True`，关闭 SSL 需显式写 `0/false/no`。发信失败日志只写异常类名，排查时请本地复现或查看 SMTP 服务商后台，不要把授权码打进日志或贴到聊天中。
- **AI 代理只做白名单转发且非流式**：`upstream_body` 只包含 `model`、`messages`、`temperature`、`max_tokens` 和 `stream: False`，客户端传的其他字段会被丢弃；`AI_MODEL` 非空时总是覆盖客户端模型。请求体上限在 AI 路由单独提高到 24 MiB，其他 JSON 接口是 1 MiB；若未来需要流式输出，要同时修改 Python 读取方式、PHP 转发方式与超时设置，不能只把 `stream` 改成 `True`。
- **内部接口只支持本机直连模型**：`_read_body` 依赖 `Content-Length` 且单次 `rfile.read(length)`，不支持分块传输；`_send` 强制 `Connection: close`。PHP 侧用 `file_get_contents` 发送带长度的请求正好匹配。不要让外部反向代理直接暴露 3101 端口，也不要移除所有接口的 `_require_auth()` 检查。

## 自测

> [!question]- 点击查看答案
> 1. 为什么 `handle_send_email_code` 先把验证码条目写进 `email_codes` 再调用 SMTP 发信？如果 SMTP 抛异常会发生什么？
>    答：先写入是为了在锁内占住冷却槽位，防止两个并发请求同时通过冷却检查发出两封邮件。发信在锁外进行以免阻塞其他线程；如果发信失败，`except` 中重新加锁，用 `is` 确认当前条目仍是本次的 `entry` 后删除，再原样抛出异常，用户不会因为发信失败而被冷却。
> 2. `hash_email_code` 为什么用 HMAC 而不是直接 SHA-256？消息里为什么包含 `purpose` 和 `email`？
>    答：验证码只有 6 位数字，直接哈希很容易被离线穷举；HMAC 使用服务端密钥 `EMAIL_CODE_SECRET`，不知道密钥就无法从摘要反推验证码。把 `purpose` 和 `email` 拼进待签名消息，使同一验证码在不同用途或不同邮箱下产生不同摘要，注册码不能拿去用于重置密码或跨账号使用。
> 3. 密码哈希字符串的三段格式是什么？验证时为什么用 `hmac.compare_digest`，并且 `dklen=len(expected)`？
>    答：格式是 `scrypt$<盐十六进制>$<派生密钥十六进制>`。`compare_digest` 做恒定时间比较，减少通过响应时间逐字节猜测摘要的计时侧信道；`dklen=len(expected)` 按照存储的派生密钥字节长度重新计算，兼容不同长度的历史/异常哈希数据，再用恒时比较判断是否一致。
> 4. `/internal/ai/chat` 在什么情况下返回 401、429、503、504、502？401 里的 `user_id` 来自哪里？
>    答：缺少 `X-MiLearn-User` 头导致 `user_id` 为空时 `handle_ai_chat` 抛 401 `unauthorized`（内部令牌不对则是更早的 `_require_auth` 401）；同一用户每分钟超过 40 次请求返回 429 `rate_limited`；`AI_UPSTREAM_URL` 为空返回 503 `ai_not_configured`；上游超时或 `URLError.reason` 是超时返回 504 `ai_timeout`；其他连接失败或未预期异常返回 502 `ai_network_error`。`user_id` 由 PHP 在验证登录会话后写入 `X-MiLearn-User` 请求头，浏览器不能直接访问 Python 服务，因此不能伪造该头绕过。
> 5. 为什么两个内存字典都受 `state_lock` 保护？为什么 `rate_limit` 的清理逻辑不会在遍历时抛“字典大小变化”错误？服务重启后限流和验证码会怎样？
>    答：`ThreadingHTTPServer` 为每个请求开线程，多个线程可能同时读写 `rate_buckets` 和 `email_codes`，加锁让“检查 + 修改”成为原子操作。清理时先用列表推导把所有过期键收集到列表，再遍历列表调用 `pop`，没有在遍历字典本身时修改字典。限流桶和验证码都只在进程内存中，Python 重启后 `rate_buckets` 清零、`email_codes` 清空（未使用验证码失效），用户重新获取验证码即可；PHP 持久化的用户数据不受影响。
