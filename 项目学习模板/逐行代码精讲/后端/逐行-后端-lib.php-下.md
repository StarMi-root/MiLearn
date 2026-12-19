---
title: "逐行精讲：`server/lib.php`（下）"
tags:
  - MiLearn
  - 逐行代码精讲
source_file: server/lib.php
line_range: "721-1434"
aliases:
  - lib.php逐行精讲-下
---

# 逐行精讲：`server/lib.php`（下）

> [!abstract] 本篇讲什么
> 本篇接续上篇，讲解 `server/lib.php` 第 721-1434 行：JSON 数据库的文件锁与原子写入、PHP 调用本机 Python 辅助服务的 HTTP 客户端、跨用户“精选知识库”的清洗与合并算法、云端资料文件的清理，以及用户查找和快照对象形态修复。读完后你能理解每个函数为什么存在、在什么锁和保护下运行，以及它和 `server/router.php`、`server/service.py` 如何配合。

本段接续 [[逐行-后端-lib.php-上]]。

关联教程：[[后端-数据结构与持久化]]、[[后端-Python辅助服务]]、[[后端-安全与配置]]、[[核心-精选知识库共享与合并]]、[[核心-学习资料与文件处理]]、[[核心-云同步与冲突处理]]

## 文件职责与整体流程

- `server/lib.php` 是 PHP 后端的公共函数库，由 `server/router.php` 通过 `require __DIR__ . '/lib.php'` 加载；上篇（1-720 行）已经定义了常量、配置读取、HTTP/Cookie/会话工具、`ApiException`、`default_db()` 和 `open_db_lock()` 的前半段。
- 本段（721-1434 行）可以分成五块：
  1. **数据库层**（721-830）：把整个 JSON 文件当作数据库，用 `.milearn.lock` 文件锁协调并发，用“临时文件 + `rename`”保证写入原子性，并统一通过 `db_read()` / `db_mutate()` 访问。
  2. **Python 内部服务代理**（831-1015）：通过本机 HTTP 调用 `service.py`，把限流、密码 scrypt、邮箱验证码和健康检查集中到 Python 进程，PHP 只负责鉴权后的编排。
  3. **共享精选知识库**（1016-1351）：从用户上传的云端快照里提取 `shared === true` 的知识点，归一化标题、按“学科 + 归一化标题”合并多名用户的贡献，择优展示并支持列表筛选搜索。
  4. **资料文件管理**（1352-1394）：校验资料 ID 的安全性，按快照中仍然存在的资料 ID 清理磁盘上不再使用的文件。
  5. **通用查找与快照形态修复**（1395-1434）：按邮箱查用户；把 PHP 数组中的空 `settings` / `subjects` 转成对象，避免 JSON 编码成 `[]`。
- 调用关系可以简化为：

```mermaid
flowchart LR
  Router[server/router.php] --> DB[db_read / db_mutate]
  DB --> Lock[flock 文件锁]
  DB --> JSON[(data/milearn.json)]
  Router --> Internal[internal_request / internal_json]
  Internal --> Py[server/service.py]
  Router --> Library[sync_library_from_snapshot / list_library]
  Library --> JSON
  Router --> Files[prune_user_files]
  Files --> Disk[(data/files/userId/)]
```

- **本段范围**：原文件第 721-1434 行（全文件共 1434 行），是上篇的延续；本段从 `open_db_lock()` 函数体内部开始，到文件末尾的 `snapshot_for_output()` 结束。

## 逐行讲解

### 第 721-728 行：锁文件打开失败的分支与返回句柄
{{source}}
- **第 721-722 行**：当 `fopen` 打开锁文件失败（例如目录权限不足）时，抛出 `RuntimeException('无法打开数据库锁文件')`。`RuntimeException` 会在 `router.php` 最外层被 `catch (Throwable)` 捕获，变成 500 响应，而不会继续在无锁状态下读写数据库。锁文件默认是 `data/.milearn.lock`。
- **第 723 行**：`flock($handle, $operation)` 尝试获取文件锁。`$operation` 是调用方传入的 `LOCK_SH`（共享锁，允许多个读）或 `LOCK_EX`（独占锁，只允许一个写）。默认行为是阻塞等待，直到拿到锁；`@` 抑制底层警告，由下一行自行处理失败。
- **第 724 行**：加锁失败时先 `fclose` 关闭文件句柄，避免文件描述符泄漏。
- **第 725 行**：抛出 `RuntimeException('无法锁定数据库')`，同样向上交给统一错误处理。
- **第 726 行**：`if (!@flock(...))` 块结束。
- **第 727 行**：返回打开并已加锁的文件句柄，供调用方在 `finally` 中 `flock($lock, LOCK_UN)` 解锁并 `fclose($lock)`。
- **第 728 行**：`open_db_lock()` 函数结束。

> [!tip] `flock` 是“建议性锁”
> 它只约束同样使用 `flock` 的进程。本项目所有数据库读写都经过 `db_read()` / `db_mutate()`，所以 PHP 内置服务器或多个 PHP 工作进程之间能靠它排队；但如果有人手工编辑 `milearn.json`，锁是拦不住的。

### 第 729-742 行：`normalize_db` 把任意 JSON 修补成固定结构
{{source}}
- **第 729 行**：空行，分隔上一个函数。
- **第 730-731 行**：函数接收 `mixed $parsed`（刚 `json_decode` 出来的任意值），返回统一结构的数组。
- **第 732-734 行**：如果解码结果根本不是数组（比如文件内容只有 `"hello"` 或 `123`），直接返回 `default_db()`（含 `version`、`users`、`sessions`、`data`、`library` 的空库）。
- **第 735 行**：开始构造固定结构的返回数组。
- **第 736 行**：`version` 强制写成 `1`。这里没有迁移分支，无论旧文件写的是几，读出来都视为版本 1；它是给未来升级留下的标记位。
- **第 737 行**：`users` 必须是数组，否则给 `[]`；`array_values` 重新按 0、1、2… 编号。这样即使 JSON 被写成对象形式，后续下标访问和“按下标更新用户”也保持列表语义。注意它只检查顶层，不检查每个元素是不是数组。
- **第 738 行**：`sessions` 同理，非数组重置为 `[]`，数组则 `array_values` 重建数字下标。
- **第 739 行**：`data` 是“用户 ID → 云快照记录”的映射，所以**不能** `array_values`，否则会丢掉用户 ID 键；只要它是数组就原样保留，否则给 `[]`。
- **第 740 行**：`library` 是共享知识库条目列表，非数组给 `[]`，数组则重建数字下标。
- **第 741-742 行**：数组字面量结束并返回；函数结束。

> [!warning] 只修“外壳”
> `normalize_db()` 只保证五个顶层键存在且类型大致正确，不保证 `users` 里每个元素都有 `id`、也不保证 `library` 里每条贡献合法。后续代码大量使用 `is_array(...) && ... ??` 做逐层防御，原因就在这里。

### 第 743-760 行：`read_db_unlocked` 无锁读取与坏文件兜底
{{source}}
- **第 743 行**：空行。
- **第 744-745 行**：定义 `read_db_unlocked(array $config): array`。名字里的 `unlocked` 表示它假定调用方已经持有锁，函数自己不再加锁，避免重复加锁。
- **第 746-748 行**：如果数据库文件还不存在（第一次启动），直接返回 `default_db()`。
- **第 749 行**：`@file_get_contents` 把整个 JSON 文件读进内存。数据库很小，整文件读写是可接受的；`@` 屏蔽读失败警告。
- **第 750-752 行**：读取为 `false`，或内容去掉空白后为空字符串，都按空库处理。
- **第 753-758 行**：用 `try / catch` 解码：`json_decode($text, true, 512, JSON_THROW_ON_ERROR)` 表示转成关联数组、最大嵌套深度 512、遇到非法 JSON 抛异常。`catch (Throwable $error)` 记录一条 `error_log`（只包含错误信息，不打印数据库内容），然后返回空库。
- **第 759 行**：解码成功后交给 `normalize_db()` 修补结构再返回。
- **第 760 行**：函数结束。

> [!warning] 损坏文件的静默风险
> 如果 `milearn.json` 因磁盘故障被写坏，这里不会抛错，而是返回空库。紧接着如果某个请求进入 `db_mutate()`，它读到的也是空库，回写时就会用空库覆盖原文件，造成数据丢失。因此这个“兜底”适合保证服务可用，但重要部署应定期备份 `data/` 目录，或把损坏状态显式传给写路径阻止覆盖。

### 第 761-787 行：`db_encode` 编码前的对象形态修补
{{source}}
- **第 761 行**：空行。
- **第 762-763 行**：定义 `db_encode(array $db): string`，把内存数组转成要写盘的 JSON 文本；第 763 行是函数体的左花括号。
- **第 764 行**：复制一份 `$payload = $db`。PHP 数组是写时复制，修改 `$payload` 不会影响调用方的 `$db`。
- **第 765-767 行**：如果 `data` 为空（`empty` 对缺失、`null`、`[]` 都为真），把它替换成 `new stdClass()`。原因是 PHP 的 `json_encode([])` 输出 `[]`，而前端 TypeScript 希望在云端快照里把 `data` 当成“用户 ID → 记录”的对象；`stdClass` 会被编码成 `{}`。
- **第 768-778 行**：遍历每个用户的云端记录，逐个修复快照里的“空对象”字段：
  - **第 769 行**：`$userId => $record`，由于 `data` 是非空关联数组，JSON 编码后自然成为对象。
  - **第 770-772 行**：记录不是数组就跳过，防御脏数据。
  - **第 773-776 行**：取出 `snapshot`；如果它是数组，调用后面第 1413 行定义的 `normalize_snapshot_objects()`，把 `settings` 和每个考试的 `subjects` 强制转为对象，再写回副本。这样空设置/空科目表会以 `{}` 落盘，而不是 `[]`。
- **第 779-782 行**：调用 `json_encode`，三个标志分别是：
  - `JSON_UNESCAPED_UNICODE`：中文直接输出为 UTF-8 字符，不转成 `\uXXXX`，文件可读且体积更小；
  - `JSON_UNESCAPED_SLASHES`：`/` 不转义成 `\/`；
  - `JSON_INVALID_UTF8_SUBSTITUTE`：遇到非法 UTF-8 字节用替换字符 `U+FFFD` 代替，而不是整个编码失败。代价是脏字节会被静默改写。
- **第 783-785 行**：编码失败（如递归引用等）时 `$json === false`，抛出 `RuntimeException('无法编码数据库')`。
- **第 786 行**：返回 JSON 字符串。
- **第 787 行**：函数结束。

### 第 788-802 行：`write_db_unlocked` 临时文件加原子替换
{{source}}
- **第 788 行**：空行。
- **第 789-790 行**：定义 `write_db_unlocked(array $config, array $db): void`，同样假定调用方已经持有独占锁；第 790 行是函数体的左花括号。
- **第 791 行**：`ensure_data_dirs($config)` 确保 `data_dir` 和 `files_dir` 存在（0700 权限），防止首次写入目录不存在。
- **第 792 行**：先把整个数据库编码成 JSON 字符串。如果编码失败，会在写任何临时文件之前抛错，旧数据库不受影响。
- **第 793 行**：生成临时文件路径：`milearn.json.<进程号>.<毫秒时间戳>.tmp`。它和正式文件在**同一个目录**，因此后续 `rename` 不会跨文件系统，才能保证原子替换；进程号加毫秒降低并发或同一秒内重名概率。
- **第 794-796 行**：`file_put_contents($temp, $json, LOCK_EX)` 把 JSON 写入临时文件；`LOCK_EX` 只是对临时文件本身加排他锁，真正的并发控制仍是外层 `.milearn.lock`。失败（返回值 `false`）就抛 `RuntimeException('无法写入数据库')`。
- **第 797 行**：`chmod($temp, 0600)`，只允许所有者读写；有 `@`，权限设置失败不会中断流程（例如某些文件系统不支持）。
- **第 798-801 行**：`rename($temp, $config['db_file'])` 把临时文件原子地替换为正式文件。在 POSIX 文件系统上，正在读旧文件的请求要么看到完整旧版本，要么看到完整新版本，不会读到半截 JSON。如果 `rename` 失败，尝试 `unlink($temp)` 清理残留并抛 `RuntimeException('无法替换数据库文件')`，旧数据库仍保持完整。
- **第 802 行**：函数结束。

> [!tip] 为什么不用直接 `file_put_contents` 覆盖原文件？
> 直接覆盖时若进程中途崩溃或磁盘写满，`milearn.json` 会变成截断的半截 JSON，下次读取就失败。先写临时文件再 `rename`，相当于“先在草稿纸上写完，再一次性换上新卷子”。

### 第 803-814 行：`db_read` 共享锁读取
{{source}}
- **第 803 行**：空行。
- **第 804-805 行**：定义对外读取入口 `db_read(): array`；第 805 行是函数体左花括号。
- **第 806 行**：`app_config()` 读取配置；该函数内部用 `static $config` 缓存，同一请求内多次调用不会反复解析 `.env`。
- **第 807 行**：以 `LOCK_SH`（共享锁）打开锁文件。多个读请求可以同时持有共享锁，但会与写请求的独占锁互斥。
- **第 808-810 行**：`try` 块中调用无锁的 `read_db_unlocked()` 并直接返回；无论成功还是抛异常，都进入 `finally`。
- **第 811-812 行**：`flock($lock, LOCK_UN)` 释放锁，`fclose($lock)` 关闭句柄。释放锁后其他等待的写者才能继续。
- **第 813-814 行**：`finally` 块与函数结束。

### 第 815-830 行：`db_mutate` 独占锁下的读—改—写
{{source}}
- **第 815 行**：空行。
- **第 816-817 行**：定义 `db_mutate(callable $fn): mixed`。`$fn` 是一个回调，约定签名为 `function (array &$db) { ... }`，通过引用直接修改数据库数组；第 817 行是函数体左花括号。
- **第 818 行**：取配置。
- **第 819 行**：以 `LOCK_EX`（独占锁）打开锁文件。写操作彼此串行，也与所有 `db_read` 互斥，避免“读旧值—覆盖别人写入”的丢失更新。
- **第 820-821 行**：`try` 块中先在锁内重新读取数据库，保证后续回调看到的是最新状态。
- **第 822 行**：调用 `cleanup_expired_sessions($db)`，每次写操作顺手清理所有已过期的登录会话。这是“搭便车”式垃圾回收，不需要单独的定时任务；它意味着即使请求只是上传文件，也会顺带剔除过期会话。
- **第 823 行**：执行 `$result = $fn($db)`。由于回调参数声明为 `&$db`，回调内部的增删改会直接作用于当前 `$db`；`$result` 可以是任意类型，例如新会话 token、新记录数组。
- **第 824 行**：不管回调有没有实际改动，都调用 `write_db_unlocked()` 整体写回。回调若抛异常，这一行不会执行，磁盘保持原样，因此回调里的修改具有“要么全写、要么全不写”的事务效果。
- **第 825 行**：把回调返回值交给调用方。
- **第 826-829 行**：`finally` 保证任何情况下都解锁并关闭文件句柄。
- **第 830 行**：函数结束。

> [!warning] 回调里的两个禁忌
> 1. 不要在 `$fn` 里再调用 `db_read()` 或 `db_mutate()`：当前进程已经持有独占锁，再去开新句柄申请锁可能自我阻塞，也拿不到最新外部状态。
> 2. 不要在锁内做网络请求、发送邮件或大文件读写。`flock` 是阻塞的，独占锁持有越久，其他所有 API 请求排队越久。`router.php` 里精讲验证码、密码哈希都是先在锁外完成，再进 `db_mutate` 写入，就是这个原因。

### 第 831-835 行：Python 辅助服务的分节注释
{{source}}
- **第 831 行**：空行。
- **第 832-834 行**：三行 `/* ... */` 注释，只是给源码做视觉分节，标题是 `Internal Python service`，不参与执行。下面紧接着实现本机 Python 辅助服务的 HTTP 调用封装。
- **第 835 行**：空行，隔开注释与第一个函数。

### 第 836-852 行：`internal_request` 的签名与请求头准备
{{source}}
- **第 836-844 行**：定义 `internal_request()`，返回数组。参数依次是：
  - `string $method`：HTTP 方法（`GET`、`POST` 等）；
  - `string $path`：Python 服务的内部路径，如 `/internal/password/hash`；
  - `mixed $payload = null`：会被 JSON 编码的请求数据；
  - `array $extraHeaders = []`：额外请求头，调用方按 `'Name: value'` 字符串列表传入；
  - `?string $rawBody = null`：原样发送的请求体，优先级高于 `$payload`；
  - `string $contentType = 'application/json'`：使用 `$rawBody` 时的 `Content-Type`；
  - `?float $timeout = null`：超时秒数，默认 25 秒。
- **第 845 行**：读取应用配置，其中包含 `python_service_url`（默认 `http://127.0.0.1:3101`，配置时已去掉尾部斜杠）和 `internal_token`。
- **第 846 行**：拼接完整 URL。`$path` 都以 `/` 开头。
- **第 847-851 行**：构造默认请求头并用 `array_merge` 追加 `$extraHeaders`：
  - `X-MiLearn-Internal: <token>`：调用 Python 服务的共享密钥，`service.py` 的 `_authorized()` 会校验；token 来自 `INTERNAL_API_TOKEN`，未配置时回退到 `EMAIL_CODE_SECRET` 或开发默认值；
  - `Accept: application/json`：期望 JSON 响应；
  - `Connection: close`：每次请求结束即关闭连接，避免 keep-alive 状态在 PHP 请求间残留。
  - 注意 `array_merge` 对数字下标是追加，所以 `$extraHeaders` 应传字符串列表；`router.php` 的 AI 代理就是这样传 `['X-MiLearn-User: ' . $user['id']]` 的。
- **第 852 行**：空行。

### 第 853-863 行：选择原始请求体或 JSON 编码 `$payload`
{{source}}
- **第 853 行**：初始化 `$body = ''`。
- **第 854-856 行**：如果传了 `$rawBody`（非 `null`），直接使用它，并加上 `Content-Type: <$contentType>`。AI 聊天接口用它把用户发来的 JSON 原封不动转发给 Python，减少一次“解码再编码”的损耗和字段变化。
- **第 857-863 行**：否则如果 `$payload !== null`：
  - **第 858 行**：用 `JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES` 编码。这里**没有** `JSON_INVALID_UTF8_SUBSTITUTE`，所以遇到非法 UTF-8 时 `json_encode` 会返回 `false`。
  - **第 859-861 行**：编码失败时退化为字符串 `'{}'`。这保证不会发出空请求体，但会把编码错误悄悄变成空对象，属于比较隐蔽的兜底；内部调用传入的多为受控字符串，风险较小。
  - **第 862 行**：加上 `Content-Type: application/json`。
- **第 863 行**：`elseif` 结束。两个参数都没传时（例如 GET 健康检查），`$body` 保持空字符串且不加 `Content-Type`。

### 第 864-881 行：stream context、超时设置与真正发起请求
{{source}}
- **第 864 行**：空行。
- **第 865-872 行**：构造 PHP HTTP stream context 的 `http` 选项：
  - **第 866 行**：方法统一转大写；
  - **第 867 行**：把请求头数组用 `\r\n` 拼成 HTTP 头文本；
  - **第 868 行**：`ignore_errors => true`，这样即使 Python 返回 4xx/5xx，`file_get_contents` 仍会返回响应体而不是 `false`，随后才能解析错误里的 `message` 和 `code`；
  - **第 869-870 行**：禁用重定向（`follow_location => 0`、`max_redirects => 0`）。内部服务不需要重定向，禁止后也不会被意外引到别的地址；
  - **第 871 行**：超时取 `$timeout`，未指定时 25.0 秒。
- **第 873-875 行**：当请求体非空，或方法本身是 `POST`/`PUT`/`PATCH` 时，把 `content` 放入选项。后半个条件保证即使 POST 的 body 为空也会发送空请求体，满足 HTTP 语义。
- **第 876 行**：用 `stream_context_create(['http' => $http])` 创建上下文。
- **第 877 行**：临时把 PHP 全局 `default_socket_timeout` 改为 `max(5, ceil($timeout ?? 25))`。`ini_set` 返回旧值，保存到 `$previousTimeout`（可能是字符串或 `false`）。这里给全局 socket 超时设了至少 5 秒的下限；具体请求的 2 秒健康检查由 context 里的 `timeout` 选项控制，而全局值用于兼容某些依赖 `default_socket_timeout` 的连接阶段。
- **第 878 行**：`@file_get_contents($url, false, $context)` 真正发出请求。失败（连接拒绝、DNS 错误、超时）时返回 `false` 并抑制警告。
- **第 879-881 行**：如果拿到了旧的 `default_socket_timeout`，立即恢复，避免污染同一请求中后续的其他网络调用。
- **第 882 行**：见下一节。

> [!tip] 为什么成功响应也带 `@`？
> 这里用返回值判断成败，不依赖 PHP 警告；`@` 可以避免警告文本混进响应或日志。但注意从第 877 行到第 881 行没有 `try/finally`，如果 `file_get_contents` 抛出异常，全局超时设置可能不会恢复。

### 第 882-906 行：解析 `$http_response_header` 得到状态与响应头
{{source}}
- **第 882 行**：`$http_response_header` 是 PHP HTTP stream wrapper 在调用 `file_get_contents` 后自动填充的**局部变量**，元素是原始响应头行（包含状态行）。用 `?? []` 处理请求根本失败时变量未定义的情况。
- **第 883-885 行**：请求体为 `false`，或响应头不是非空数组，说明没有拿到有效 HTTP 响应，返回合成的 `status => 0`（表示传输层失败），其余字段为空。注意响应体可以是合法的空字符串（例如 204），只要有响应头就不算失败。
- **第 886 行**：初始化 `$status = 0`。
- **第 887 行**：初始化解析后的响应头数组。
- **第 888-893 行**：逐行扫描响应头：
  - **第 889 行**：正则 `/^HTTP\/\S+\s+(\d{3})/` 匹配状态行如 `HTTP/1.1 200 OK`，捕获三位状态码；
  - **第 890 行**：转成整数保存；
  - **第 891 行**：遇到新的状态行就清空已解析的头。这样若出现 `100 Continue` 后接 `200 OK` 之类的多段响应，最终只保留最后一段；
  - **第 892 行**：状态行不是普通头，`continue` 跳过。
- **第 894-898 行**：普通响应头行按第一个 `:` 切分：
  - **第 894 行**：找冒号位置，没有冒号就忽略；
  - **第 896 行**：冒号前半部分去空白并转小写作为键；
  - **第 897 行**：冒号后去空白作为值，写入 `$parsedHeaders`。同名头（例如多个 `Set-Cookie`）后者覆盖前者，不过内部服务用不到多值头。
- **第 899 行**：循环结束。
- **第 900-905 行**：返回统一结构：
  - `status`：状态码，解析不到状态行时仍为 0；
  - `body`：强制转字符串的响应体；
  - `content_type`：优先取响应头 `content-type`，缺失时默认 `application/json; charset=utf-8`；
  - `headers`：全部小写键的响应头映射。
- **第 906 行**：函数结束。

### 第 907-921 行：`internal_json` 统一解析 JSON 响应
{{source}}
- **第 907 行**：空行。
- **第 908-909 行**：定义 `internal_json(string $method, string $path, mixed $payload = null, ?float $timeout = null): array`，比 `internal_request` 简单：只发 JSON 载荷，返回解析后的结果；第 909 行是函数体左花括号。
- **第 910 行**：按位置参数调用：额外头 `[]`、`rawBody` 为 `null`、`contentType` 为 `'application/json'`、超时原样传递。
- **第 911-913 行**：如果返回 `status === 0`（连接失败/超时/无响应头），抛 `InternalServiceException`，消息是“后端辅助服务暂时不可用，请稍后再试”。这是库内定义的轻量异常类型，最终会在 `internal_expect_ok()` 或 `router.php` 顶层转成 502。
- **第 914 行**：`json_decode($response['body'], true)` 解析响应体，不抛异常；非法 JSON 返回 `null`。
- **第 915-920 行**：返回数组：保留 HTTP `status`、解析后的 `json`（只有数组才保留，否则 `null`，标量 JSON 也变 `null`）、原始 `body`、`content_type`。它**不**因 4xx/5xx 抛错，由调用方决定如何处理；例如发送验证码的处理器会自行读取错误码和 `Retry-After`。
- **第 921 行**：函数结束。

### 第 922-948 行：`internal_expect_ok` 把非 2xx 转成 `ApiException`
{{source}}
- **第 922 行**：空行。
- **第 923-928 行**：定义 `internal_expect_ok(string $method, string $path, mixed $payload = null, ?float $timeout = null): array`，语义是“调用内部服务并要求成功，返回解码后的 JSON 数组”。
- **第 929-933 行**：`try` 调用 `internal_json`；任何 `Throwable`（包括连接失败的 `InternalServiceException`）都被统一转成 `ApiException(502, '后端辅助服务暂时不可用，请稍后再试', 'internal_service_unavailable')`。
- **第 934 行**：条件 `status >= 400 || status < 200 || status >= 300` 写得很长，逻辑上等价于“状态码不在 200-299 之间”：前面的 `>= 400` 已被 `>= 300` 覆盖，是冗余写法。任何 4xx、5xx、3xx、1xx 都进入错误分支。
- **第 935 行**：读取 Python 错误体中的 `json.error`，不存在时为 `null`。
- **第 936-938 行**：只有 `error` 是数组且 `message` 是字符串时才透传它的消息，否则使用通用提示“后端辅助服务暂时不可用，请稍后再试”。
- **第 939-941 行**：同理提取 `code`，非字符串时回退为 `internal_service_unavailable`。
- **第 942 行**：抛 `ApiException`：如果上游状态码 `>= 400`，保留原状态码（例如验证码错误 `400`、尝试过多 `429`、未配置发信 `503`）；否则（1xx/3xx）统一改成 `502`。这样前端能拿到业务错误码。
- **第 943 行**：错误分支的 `if` 块结束。
- **第 944-946 行**：如果状态是 2xx，但响应体不是 JSON 对象/数组（`json` 为 `null`），说明格式异常，抛 `ApiException(502, '后端辅助服务返回格式不正确', 'internal_service_unavailable')`。
- **第 947 行**：返回 `$response['json']`，即解码后的关联数组。
- **第 948 行**：函数结束。

### 第 949-966 行：`rate_limit` 委托 Python 共享限流桶
{{source}}
- **第 949 行**：空行。
- **第 950-951 行**：定义 `rate_limit(string $key, int $limit, int $windowMs): bool`，返回“本次请求是否仍允许”；第 951 行是函数体左花括号。
- **第 952 行**：读取 `$config = app_config();`，但函数后面完全没用到 `$config`，是一行无害的遗留代码（只顺带初始化了配置缓存）。
- **第 953-958 行**：调用 `internal_json` 向 `/internal/rate-limit` 发 POST，JSON 载荷包含桶键 `key`、窗口内上限 `limit`、窗口毫秒数 `window_ms`，超时 5 秒。
- **第 959-961 行**：任何异常（包括 Python 不可用或超时）都转成 `ApiException 502`。这里没有像 `internal_expect_ok` 那样兜底所有错误体，而是自己做统一映射。
- **第 962-964 行**：要求状态码严格等于 `200` 且 `json` 是数组，否则同样按 502 处理。即限流依赖不可用时请求会失败关闭，而不是偷偷放行。
- **第 965 行**：读取 `allowed` 字段并转布尔；字段缺失时默认为 `false`，调用方会返回 429。
- **第 966 行**：函数结束。

> [!tip] 为什么限流放在 Python 进程？
> PHP 内置服务器可能重启，也可能在未来跑多个 worker；把计数器放在单线程加锁的 Python 进程里（`service.py` 的 `rate_buckets` 和 `state_lock`），多个 PHP 请求就能共享同一个时间窗口。`router.php` 用这个函数实现了很多桶：按 IP 的验证码（12 次/15 分钟）、按用途+邮箱（5 次/15 分钟）、注册（8 次/15 分钟）、登录（15 次/15 分钟）、重置密码（10 次/15 分钟）。它是内存状态，服务重启后计数会清零。

### 第 967-975 行：`python_hash_password` 让 Python 做 scrypt 哈希
{{source}}
- **第 967 行**：空行。
- **第 968-969 行**：定义 `python_hash_password(string $password): string`。
- **第 970 行**：通过 `internal_expect_ok` 调用 `POST /internal/password/hash`，载荷 `['password' => $password]`，超时 15 秒。密码只在本机回环 HTTP 中传输，PHP 不自己实现哈希算法，而是交给 Python，保证与 `service.py` 的 `scrypt$salt$hash` 格式一致。
- **第 971-973 行**：校验返回的 `hash` 必须是非空字符串，否则抛 `ApiException(502, '密码服务返回异常', 'internal_service_unavailable')`。
- **第 974 行**：返回哈希字符串。
- **第 975 行**：函数结束。

### 第 976-984 行：`python_verify_password` 校验密码
{{source}}
- **第 976 行**：空行。
- **第 977-978 行**：定义 `python_verify_password(string $password, string $hash): bool`。
- **第 979-982 行**：调用 `POST /internal/password/verify`，同时发送明文密码和数据库中保存的 `scrypt$...` 哈希，超时 15 秒。Python 会解析盐值、用相同参数重新派生并用恒定时间比较。
- **第 983 行**：返回 `valid` 字段的布尔值，缺失按 `false`。
- **第 984 行**：函数结束。若 Python 服务故障，`internal_expect_ok` 会抛 502 而不是返回 `false`，所以登录接口不会把“服务故障”误报为“密码错误”。

### 第 985-993 行：`python_verify_email_code` 校验并消费邮箱验证码
{{source}}
- **第 985 行**：空行。
- **第 986-987 行**：定义 `python_verify_email_code(string $email, string $purpose, string $code): void`，无返回值，成功即代表验证通过；第 987 行是函数体左花括号。
- **第 988-992 行**：调用 `POST /internal/email-code/verify`，载荷包含邮箱、用途（`register` 或 `reset`）和 6 位验证码，超时 10 秒。通过 `internal_expect_ok` 调用意味着：验证码错误会以 Python 返回的 400 `invalid_code` 抛出；错误次数过多会抛 429 `too_many_attempts`；成功后 Python 会立即删除该验证码（一次性使用）。
- **第 993 行**：函数结束。

### 第 994-1015 行：`python_health` 永不抛错的探活
{{source}}
- **第 994 行**：空行。
- **第 995-996 行**：定义 `python_health(): array`；第 996 行是函数体左花括号。
- **第 997 行**：`try` 包裹整个探活过程，保证不向外抛异常。
- **第 998-1006 行**：直接调用 `internal_request('GET', '/internal/health', null, [], null, 'application/json', 2.0)`：GET、不带载荷、不带额外头、无原始请求体、超时仅 2 秒，避免健康检查被慢服务拖住。
- **第 1007-1009 行**：状态码不是 200（包括传输失败合成的 0）就返回 `['ok' => false]`。
- **第 1010 行**：解码响应体。
- **第 1011 行**：如果解码结果是数组，就原样返回（Python 会返回 `ok`、`service`、`emailConfigured`、`aiConfigured`、`time` 等字段）；否则返回 `['ok' => false]`。
- **第 1012-1014 行**：捕获任何 `Throwable` 并返回 `['ok' => false]`，永远不让探活拖垮主接口。
- **第 1015 行**：函数结束。

> [!tip] 调用位置
> `router.php` 的 `handle_health()` 同时调用 `db_read()` 和 `python_health()`，把结果里的 `ok` 转成布尔值放在 `pythonService` 字段。这样即使 Python 辅助服务没启动，`/api/health` 仍能返回 200 并在字段里说明辅助服务不可用。注意 `python_health()` 返回的数组本身不做 `ok === true` 的强校验，调用方使用 `(bool)($python['ok'] ?? false)` 判断。

### 第 1016-1020 行：共享知识库分节注释
{{source}}
- **第 1016 行**：空行。
- **第 1017-1019 行**：`/* ... */` 分节注释，标题为 `Shared knowledge library`。下面进入“精选知识库”相关函数：用户本地知识库中标记为共享的知识点会随云同步快照上传，服务端清洗后合并成一个跨用户的公共知识库。
- **第 1020 行**：空行。

### 第 1021-1039 行：`fullwidth_ascii_fallback` 全角 ASCII 转半角
{{source}}
- **第 1021-1022 行**：定义 `fullwidth_ascii_fallback(string $text): string`。
- **第 1023 行**：把全角空格 U+3000 的 UTF-8 字节序列 `\xE3\x80\x80` 替换成普通 ASCII 空格。直接写字节可以避免依赖 `mbstring` 扩展。
- **第 1024-1037 行**：`preg_replace_callback` 配合正则 `/[\x{FF01}-\x{FF5E}]/u` 逐个匹配全角 ASCII 字符（U+FF01 的 `！` 到 U+FF5E 的 `～`），`/u` 表示按 UTF-8 处理：
  - **第 1026 行**：`static function (array $match): string` 匿名回调，`static` 表示不绑定外部 `$this`、也不捕获外部变量，适合纯函数；
  - **第 1027 行**：`$ch = $match[0]` 是匹配到的单个全角字符；
  - **第 1028-1030 行**：防御性检查 UTF-8 长度必须是 3 字节，否则原样返回（该范围字符都占 3 字节）；
  - **第 1031-1033 行**：按 UTF-8 位布局手工解码出 Unicode 码点：首字节取低 4 位左移 12 位，后两个字节各取低 6 位分别左移 6 位和 0 位，然后按位或起来；
  - **第 1034 行**：全角形式 U+FF01..U+FF5E 与 ASCII U+0021..U+007E 相差固定值 `0xFEE0`，减去后得到 ASCII 码，用 `chr()` 返回单字节字符串；
  - **第 1035-1037 行**：回调结束，传入 `$text` 作为替换主题。
- **第 1038 行**：如果 `preg_replace_callback` 成功（返回字符串）就返回转换结果；若文本含非法 UTF-8 导致 `preg_replace_callback` 返回 `null`，则原样返回 `$text`。
- **第 1039 行**：函数结束。

> [!tip] 这是没有 `intl` 扩展时的降级方案
> 下一节的 `normalize_library_title()` 优先用 `Normalizer::normalize(..., FORM_KC)` 做 Unicode NFKC 兼容归一化，它能处理全角字母、上标、带圈数字等更广泛的兼容字符；只有 PHP 没装 `intl` 扩展时才退回到这个只处理全角 ASCII 范围与全角空格的函数。两种环境下极少数标题的归一化结果可能略有不同。

### 第 1040-1058 行：`normalize_library_title` 归一化标题
{{source}}
- **第 1040 行**：空行。
- **第 1041-1042 行**：定义 `normalize_library_title(mixed $value): string`，用于判断“两个标题是不是同一个知识点”，不用于最终展示。
- **第 1043 行**：把输入强制转成字符串；`null` 变成空字符串。注意如果传入数组，PHP 会触发数组转字符串警告并变成 `"Array"`，但调用方传入的都是标题字符串。
- **第 1044 行**：`class_exists('Normalizer')` 检查是否启用了 `intl` 扩展提供的 Unicode 归一化类。
- **第 1045-1048 行**：有 `Normalizer` 时执行 NFKC 归一化（兼容分解 + 规范组合），把全角/兼容字符尽量折成标准形式；只有返回字符串才采用，失败则保留原文。
- **第 1049-1051 行**：没有 `Normalizer` 时调用上一节的 `fullwidth_ascii_fallback()` 做有限的全角转半角。
- **第 1052 行**：用正则 `/[\s\p{P}\p{S}]+/u` 一次性删除所有 Unicode 空白（`\s`）、标点（`\p{P}`）和符号（`\p{S}`）。这意味着空格、顿号、括号、感叹号、`+`、`=` 等都不会参与比较。
- **第 1053-1055 行**：如果上一步因非法 UTF-8 返回 `null`，降级为不带 `/u` 的 `/\\s+/` 只去 ASCII 空白；若仍失败就保留 `$text`。
- **第 1056 行**：用 `strtolower_unicode()` 转小写；有 `mbstring` 时用 `mb_strtolower(..., 'UTF-8')`，否则退回只影响 ASCII 的 `strtolower`。中文本身不区分大小写。
- **第 1057 行**：用 `utf8_substr` 截断到最多 `LIBRARY_MAX_TITLE_CHARS`（200）个字符并返回。
- **第 1058 行**：函数结束。

> [!warning] 归一化会把一些不同标题合并
> 因为标点和符号被全部删掉，`A+B` 与 `AB`、`数学（一）` 与 `数学一`、`你好！` 与 `你好` 都会得到同一个归一化标题，从而在知识库中视为同一知识点并合并贡献。这通常是为了容忍用户输入差异，但需要知道它既忽略大小写也忽略符号；如果标题只剩标点/空格，归一化结果会是空字符串。

### 第 1059-1067 行：`library_key` 生成库内去重键
{{source}}
- **第 1059 行**：空行。
- **第 1060-1061 行**：定义 `library_key(string $subjectId, string $title): string`。
- **第 1062 行**：调用 `normalize_library_title()` 归一化标题。
- **第 1063-1065 行**：归一化后为空（标题只有标点、符号或空白）就返回空字符串，调用方据此跳过该条目。
- **第 1066 行**：返回 `学科ID:归一化标题`。同一学科下归一化标题相同算同一知识点；不同学科互不合并。该字符串会保存在库条目的 `key` 字段，用来匹配合并贡献。
- **第 1067 行**：函数结束。

### 第 1068-1073 行：`library_item_id` 生成稳定条目 ID
{{source}}
- **第 1068 行**：空行。
- **第 1069-1070 行**：定义 `library_item_id(string $subjectId, string $title): string`。
- **第 1071 行**：对 `学科ID + 换行符 + 归一化标题` 计算 SHA-256 十六进制摘要。用换行分隔避免学科与标题拼接产生歧义。
- **第 1072 行**：返回 `lib_` 加摘要前 18 个十六进制字符，共 22 字符、72 位随机度，碰撞概率极低。ID 只由学科和归一化标题决定，与正文内容无关：同一知识点的贡献更新时 ID 保持稳定，方便前端引用。
- **第 1073 行**：函数结束。注意这个 ID 与贡献里的 `knowledgeId` 不同：前者标识共享库里的合并条目，后者标识某个用户贡献的原始知识点。

### 第 1074-1098 行：`knowledge_quality_score` 六分制质量分
{{source}}
- **第 1074 行**：空行。
- **第 1075-1076 行**：定义 `knowledge_quality_score(string $content): int`，给知识点正文打 0-6 分，用于“多份贡献里选最佳”和列表排序。
- **第 1077 行**：初始化分数为 0。
- **第 1078 行**：用 `utf8_length()` 计算正文字符数（不是字节数）。
- **第 1079-1087 行**：按篇幅给分，三个阈值各自独立累加：达到 80 字 +1，达到 200 字 +1，达到 400 字 +1。所以 400 字以上仅篇幅就得 3 分，篇幅分最高 3 分。
- **第 1088-1090 行**：正则 `/^#{1,4}\s+\S/mu`：`m` 让 `^` 匹配每一行开头，要求存在 1-4 个 `#` 的 Markdown 标题且后面有空白和非空白内容；满足 +1。`#######` 这种 7 级写法不会匹配。
- **第 1091-1093 行**：正则 `/^\s*(?:[-*]|\d+[.、])\s+\S/mu`：匹配行首可选空白后接 `-`、`*`、`数字.` 或 `数字、`，再接空白和内容，即 Markdown 无序/有序列表；至少有一个列表项就 +1（不按条数累加）。注意 `+` 开头的列表不在此规则内。
- **第 1094-1096 行**：正文中只要出现“易错、公式、定义、条件、自测、例题”任一关键词就 +1，鼓励有结构、有要点的内容。
- **第 1097 行**：返回总分。
- **第 1098 行**：函数结束。

> [!tip] 质量分是启发式，不是“正确性评分”
> 它只看长度、Markdown 结构和关键词，内容可能很长但完全错误也能拿高分。它真正的作用是提供一个确定、可解释的优先级，供多份贡献自动择优；质量分相同时再用正文长度和更新时间决胜。

### 第 1099-1135 行：`sanitize_shared_knowledge` 清洗单条共享知识点
{{source}}
- **第 1099 行**：空行。
- **第 1100-1101 行**：定义 `sanitize_shared_knowledge(mixed $value): ?array`，返回规范化数组；返回 `null` 表示这条不进入共享库。
- **第 1102-1104 行**：输入必须是数组，且 `shared` 字段必须严格等于布尔值 `true`（`!== true` 会拒绝字符串 `"true"` 或数字 `1`）。用户快照里所有知识点都会上传，但只有显式共享的才被选中；未共享或非数组直接返回 `null`。
- **第 1105-1108 行**：取 `subjectId` 转字符串，严格检查是否属于常量 `LIBRARY_SUBJECTS` 中的九门学科（chinese、math、english、physics、chemistry、biology、history、geography、politics）；否则拒绝。
- **第 1109 行**：取标题转字符串并 `trim`。
- **第 1110 行**：把标题中连续的 Unicode 空白折叠成一个普通空格；正则失败时保留原字符串。
- **第 1111 行**：按字符截断到 200 个字符。
- **第 1112 行**：取正文转字符串，把 Windows 换行 `\r\n` 统一为 `\n`（单独 `\r` 不处理）。
- **第 1113 行**：`trim` 去掉首尾空白。
- **第 1114 行**：按字符截断到 `LIBRARY_MAX_CONTENT_CHARS`（50000）个字符，防止超大内容撑爆响应和数据库。
- **第 1115-1117 行**：标题为空，或正文少于 `LIBRARY_MIN_CONTENT_CHARS`（40）个字符时返回 `null`。即太短的知识点即使勾选共享也不会公开。注意标题只有标点的情况会通过这一步，但在 `library_key()` 归一化后为空，仍会在同步时被跳过。
- **第 1118-1121 行**：`source` 默认 `manual`，只允许 `manual`、`photo`、`import`、`library` 四种，否则改回 `manual`，防止任意字符串进入公共数据。
- **第 1122-1125 行**：取客户端提供的 `id`：
  - 若匹配 `/^[A-Za-z0-9_-]{1,120}$/` 就保留为 `knowledgeId`；
  - 否则用 `shared_` 加 `sha256(学科 + "\n" + 标题 + "\n" + 正文)` 前 18 位十六进制生成确定性的替代 ID。
  - 这个 ID 只保存在贡献记录里，不决定共享库条目的去重（去重靠 `library_key`），也不直接暴露给公共列表。
- **第 1126-1134 行**：返回白名单字段的规范数组：
  - `knowledgeId`、`subjectId`、`title`、`content`、`source`；
  - `updatedAt` 用 `safe_library_iso($value['updatedAt'] ?? $value['createdAt'] ?? null)`：该函数会 trim、用 `strtotime` 解析，空值或非法时间回退到 `now_iso()`，最后输出固定 UTC 格式 `YYYY-MM-DDTHH:MM:SS.000Z`（秒精度、毫秒补零），便于字符串比较新旧；
  - `qualityScore` 用清洗后的正文实时计算。
  - 输入里的 `shared`、`sharedAt`、`authorName` 等其他字段全部丢弃；作者身份由服务端在同步时按当前登录用户填写。
- **第 1135 行**：函数结束。

### 第 1136-1153 行：`is_better_contribution` 贡献择优比较器
{{source}}
- **第 1136 行**：空行。
- **第 1137-1138 行**：定义 `is_better_contribution(array $candidate, ?array $current): bool`，判断候选贡献是否应该替换当前最佳贡献。
- **第 1139-1141 行**：`$current === null` 说明还没有最佳贡献，候选直接胜出。
- **第 1142-1143 行**：两个贡献的 `qualityScore` 转整数，缺失按 0。
- **第 1144-1146 行**：质量分不同时，分高者胜。
- **第 1147-1148 行**：质量分相同时比较正文的 Unicode 字符长度（每次现算，不依赖额外字段）。
- **第 1149-1151 行**：长度不同时，更长者胜。
- **第 1152 行**：最后比较 `updatedAt` 字符串，字典序更大（即时间更晚）者胜。ISO 8601 固定格式可按字符串比较。严格使用 `>`，所以完全相等时返回 `false`，保留先遇到的那一份。
- **第 1153 行**：函数结束。整个优先级是：质量分 > 正文长度 > 更新时间 > 先出现者。

### 第 1154-1186 行：`refresh_library_item` 用最佳贡献刷新展示字段
{{source}}
- **第 1154 行**：空行。
- **第 1155-1156 行**：定义 `refresh_library_item(array &$item): void`，参数按引用传递，直接修改库条目。
- **第 1157 行**：取出 `contributions`，不是数组就视为空数组。
- **第 1158-1160 行**：若一条贡献都没有，直接返回，不改动 `$item` 现有字段（调用方会另行过滤空条目）。
- **第 1161-1162 行**：`$best = null` 记录最佳贡献；`$updatedAt = ''` 记录所有合法贡献中最新的更新时间。
- **第 1163-1174 行**：遍历贡献：
  - **第 1164-1166 行**：跳过非数组的脏元素；
  - **第 1167-1169 行**：若当前贡献优于 `$best`，更新 `$best`；
  - **第 1170 行**：取贡献的 `updatedAt` 转字符串；
  - **第 1171-1173 行**：按字典序记录最大时间戳，即最近一次被贡献/更新的时间。
- **第 1175-1177 行**：如果遍历完依然没有合法贡献，返回。
- **第 1178-1181 行**：把条目的展示字段改成最佳贡献的 `title`、`content`、`source`（缺失回退 `manual`）、`qualityScore`（强制整数）。
- **第 1182 行**：`updatedAt` 取所有贡献中最新时间；若为空则退回最佳贡献时间，再不行用当前时间。这样条目排序既能反映“内容被刷新”，也反映“有人最近更新过贡献”，即使最佳内容来自较早的贡献。
- **第 1183-1185 行**：如果 `createdAt` 为空，用最佳贡献的 `updatedAt`（没有则 `now_iso()`）补齐；正常新建条目时第 1287 行已经写入 `createdAt`，这里属于防御性补全。
- **第 1186 行**：函数结束。条目的 `id`、`key`、`subjectId` 与 `contributions` 数组本身保持不变。

### 第 1187-1215 行：`library_author_names` 计算贡献者昵称列表
{{source}}
- **第 1187 行**：空行。
- **第 1188-1189 行**：定义 `library_author_names(array $db, array $item): array`，返回去重后的作者昵称数组。
- **第 1190-1191 行**：`$names` 保存结果列表，`$seen` 是“昵称 => true”的集合，用来 O(1) 去重并保留出现顺序。
- **第 1192 行**：遍历条目的 `contributions`；缺失时用空数组。注意若该字段被脏数据写成字符串/null 以外的值，`foreach` 可能警告，但正常同步路径保证它是数组。
- **第 1193-1195 行**：跳过非数组贡献。
- **第 1196 行**：取贡献者 `userId` 转字符串。
- **第 1197-1203 行**：在 `$db['users']` 中线性查找该用户：找到数组且 `id` 严格等于 `$userId` 就把整条用户记录存入 `$currentUser` 并 `break`。这意味着每次展示条目都会做“贡献者数 × 用户数”的查找，但通常数据规模小。
- **第 1204 行**：昵称优先取**当前用户记录**的 `displayName`（用户可以后来改昵称，展示也会跟着变）；找不到当前用户（例如用户已被删除）时退回贡献里保存的 `displayName`，再没有则为空字符串。注意 `??` 只在键不存在或值为 `null` 时回退，如果当前用户 `displayName` 是空字符串 `''`，不会使用贡献里的旧昵称，而是后面显示“匿名同学”。
- **第 1205 行**：调用 `normalize_display_name()` 去除首尾空白并把连续空白折叠成一个空格。
- **第 1206-1208 行**：结果为空就使用 `'匿名同学'`。
- **第 1209-1212 行**：若该昵称尚未出现在 `$seen`，标记并追加到 `$names`。去重区分大小写，`Alice` 和 `alice` 会算两个名字；两个用户同名则只显示一次。
- **第 1213 行**：外层 `foreach` 循环结束。
- **第 1214 行**：返回昵称数组。
- **第 1215 行**：函数结束。

### 第 1216-1230 行：`public_library_item` 输出白名单
{{source}}
- **第 1216 行**：空行。
- **第 1217-1218 行**：定义 `public_library_item(array $db, array $item): array`，把内部库条目转换为可返回给登录用户的公开结构。
- **第 1219-1229 行**：返回固定字段：
  - `id`、`subjectId`、`title`、`content`、`source`（默认 `manual`）、`qualityScore`（整数）；
  - `authors`：调用 `library_author_names()` 返回昵称列表；
  - `createdAt`、`updatedAt`：字符串。
  - 每个字段都用强制类型转换和默认值，防止脏数据破坏前端类型预期。
- **第 1230 行**：函数结束。内部的 `key`、`contributions`、每个贡献的 `userId`、`knowledgeId`、`displayName` 等字段都不会暴露。注意 `content` 是完整正文（最多 5 万字），在列表中也会整段返回，这简化了前端但会让最大响应体积较大。

### 第 1231-1253 行：`sync_library_from_snapshot` 收集并清洗本次共享
{{source}}
- **第 1231 行**：空行。
- **第 1232-1233 行**：定义 `sync_library_from_snapshot(array &$db, array $user, array $snapshot): void`。它由 `router.php` 的 `handle_put_data()` 在 `db_mutate()` 回调里、保存完云端快照之后调用，并用 `try/catch` 记录异常，避免知识库同步故障影响云快照保存。
- **第 1234-1236 行**：如果快照没有 `knowledge` 键，或它的值不是数组，直接返回，保留该用户此前的共享贡献（例如旧客户端快照没带知识库字段）。但如果 `knowledge` 是空数组 `[]`，它是数组，会继续往下走，代表用户取消了所有共享，随后会移除其全部旧贡献。
- **第 1237 行**：初始化 `$incoming = []`，以 `library_key` 为键收集本次有效共享。
- **第 1238-1253 行**：遍历快照中的每个知识点：
  - **第 1239-1242 行**：调用 `sanitize_shared_knowledge()`；未共享、学科非法、太短等原因返回 `null` 就被跳过。
  - **第 1243-1246 行**：计算 `library_key()`；若归一化标题为空（例如标题只有标点）导致键为空则跳过。
  - **第 1247-1249 行**：复制清洗结果作为 `$contribution`，并写入服务端权威的 `userId` 和 `displayName`（来自当前已登录用户 `$user`，不是快照中可能被伪造的字段）。
  - **第 1250-1252 行**：若该键还没有候选，或新候选通过 `is_better_contribution()` 胜出，则覆盖。于是同一用户在同一快照中出现多个归一化后同名的知识点时，只保留最优的一份贡献。

### 第 1254-1267 行：先移除该用户在库中的旧贡献
{{source}}
- **第 1254 行**：空行。
- **第 1255 行**：取出当前用户 ID。
- **第 1256 行**：用引用 `foreach ($db['library'] as &$item)` 直接修改每个库条目。
- **第 1257-1259 行**：如果条目不是数组（脏数据），重置为 `[]`，保证后面可以当数组访问，之后会在过滤阶段丢弃。
- **第 1260 行**：取原有 `contributions`，非数组当成 `[]`。
- **第 1261-1265 行**：`array_filter` 保留“是数组且 `userId` 不等于当前用户”的贡献，也就是删掉该用户旧的全部贡献（包括本次仍然共享的键，后面会重新加入最新版本），同时顺手丢弃非数组垃圾；外层 `array_values` 重建连续数字下标。
- **第 1266 行**：引用遍历结束。
- **第 1267 行**：`unset($item)` 解除引用。这一行非常关键：PHP 中 `foreach ($arr as &$item)` 结束后 `$item` 仍然指向数组最后一个元素，如果不 `unset`，后面第 1271 行再次用 `$item` 做普通 `foreach` 时会把最后一个条目覆盖掉。

> [!warning] 撤销共享时可能留下旧展示内容
> 这里只删贡献，没有立即调用 `refresh_library_item()`。接下来只有收到新贡献的键才会刷新。如果用户撤销的恰好是某条目里质量最高的贡献，而条目还有别人的贡献，那么条目的 `title/content/qualityScore` 会继续停留在已撤销用户的内容上，直到该键再次有同步触发刷新。更稳妥的做法是记录被移除贡献的键，随后统一刷新这些条目（贡献为空的还会被第 1296 行过滤掉）。

### 第 1268-1294 行：按 key 查找或新建条目并追加贡献
{{source}}
- **第 1268 行**：空行。
- **第 1269 行**：遍历本次收集的有效贡献 `$incoming`，`$key` 是 `学科:归一化标题`。
- **第 1270 行**：`$foundIndex = null` 用来记录匹配到的条目下标。
- **第 1271-1276 行**：线性扫描 `$db['library']`：遇到数组且其 `key` 严格等于当前键的条目就记下下标并 `break`。最多 600 条，线性扫描足够简单。
- **第 1277-1291 行**：如果没找到同键条目，就新建一条：
  - **第 1279 行**：`id` 用确定性的 `library_item_id()` 生成；
  - **第 1280-1285 行**：保存 `key`、`subjectId` 以及先用当前贡献填写的展示字段（稍后会被 `refresh` 覆盖为所有贡献中的最佳）；
  - **第 1286 行**：`contributions` 先初始化为空数组；
  - **第 1287 行**：`createdAt` 记录服务端首次见到该知识点的时间；
  - **第 1288 行**：`updatedAt` 先用当前贡献时间；
  - **第 1290 行**：追加后新条目位于数组末尾，所以下标是 `count($db['library']) - 1`。
- **第 1292 行**：把当前用户的这份贡献追加到条目的 `contributions` 数组。
- **第 1293 行**：调用 `refresh_library_item($db['library'][$foundIndex])`，按全部贡献重新选出最佳展示内容、计算最新更新时间和作者所需数据。
- **第 1294 行**：循环结束。这样多名用户只要学科与归一化标题相同，就合并到同一个条目中，同时各自贡献仍然分开保存以便列出作者和择优。

### 第 1295-1314 行：清理空条目并按质量上限截断
{{source}}
- **第 1295 行**：空行。
- **第 1296-1301 行**：过滤并重建 `$db['library']`：只保留“是数组、`contributions` 是数组且数量大于 0”的条目，`array_values` 重排下标。这样当某用户撤销最后一个贡献后，该条目会自然消失；前面被重置的非法条目也被清掉。
- **第 1302 行**：空行。
- **第 1303 行**：如果条目总数超过 `LIBRARY_MAX_ITEMS`（600）。
- **第 1304-1311 行**：`usort` 排序，比较函数：
  - **第 1305-1306 行**：取双方 `qualityScore` 转整数；
  - **第 1307-1309 行**：质量分不同时降序（`$qb <=> $qa`，高的在前）；
  - **第 1310 行**：质量分相同时按 `updatedAt` 降序，用 `strcmp` 比较 ISO 时间字符串，新更新的在前。
- **第 1312 行**：`array_slice(..., 0, LIBRARY_MAX_ITEMS)` 只保留前 600 条，丢弃质量低且较旧的条目。
- **第 1313-1314 行**：`if` 与函数结束。

> [!tip] 被截断的条目不是永久删除
> 服务端丢掉的是这一份共享副本；用户本地知识库和云端快照仍然保留该知识点。该用户下次再同步快照时，它又会被重新提交并按同样规则竞争名额。这也说明服务端知识库可以被视为“由所有用户快照重建的派生索引”。

### 第 1315-1351 行：`list_library` 筛选、搜索、排序与截断
{{source}}
- **第 1315 行**：空行。
- **第 1316-1317 行**：定义 `list_library(array $db, array $query, array $config): array`；`$query` 来自 URL 查询参数，`$config` 在本函数中没有被使用，是为接口统一或未来扩展保留的参数；第 1317 行是函数体左花括号。
- **第 1318 行**：取查询参数 `subject`，转字符串并 `trim`，默认空字符串表示不限学科。
- **第 1319-1321 行**：非空学科必须严格在 `LIBRARY_SUBJECTS` 白名单中，否则抛 `ApiException(400, '学科筛选不正确', 'invalid_subject')`。
- **第 1322 行**：取查询参数 `q`，trim 后用 `strtolower_unicode()` 转小写，得到搜索关键词 `$needle`；空字符串表示不按关键字过滤。
- **第 1323 行**：`limit` 通过 `clamp_number($query['limit'] ?? 500, 1, LIBRARY_MAX_ITEMS)` 限制在 1..600 后转整数。`clamp_number()` 对 `null`、空字符串、非数字返回最小值 1（所以 `?limit=abc` 会变成 1 而不是默认 500）；超出范围取边界；小数在转整数时截断。
- **第 1324 行**：`$items = []` 收集过滤后的公开条目。
- **第 1325-1342 行**：遍历数据库中的每个库条目：
  - **第 1326-1328 行**：跳过非数组脏条目；
  - **第 1329 行**：先转换为公开结构（顺便解析作者昵称），即使随后可能被筛掉。简单直接，但搜索或学科不匹配时会做无用功；
  - **第 1330-1332 行**：如果指定了学科且 `subjectId` 不等于它，跳过；
  - **第 1333-1339 行**：如果有关键词，先把 `title + 换行 + content + 换行 + implode("\n", authors)` 拼接并转小写得到 `$haystack`，再用 `str_contains()` 判断是否包含关键词，不包含就跳过。搜索范围是标题、正文和作者昵称，不包括学科 ID、条目 ID 或来源；使用 `str_contains` 而非正则，因此用户输入中的特殊字符不会被当作元字符；
  - **第 1341 行**：通过筛选的加入 `$items`。
- **第 1343-1348 行**：`usort` 排序，规则与入库截断一致：`qualityScore` 降序；相同时比较 `updatedAt` 字符串降序（更新的在前）；完全相等时 PHP 8 的稳定排序保持原顺序。
- **第 1349 行**：`$total = count($items)`，记录筛选后的总数（在应用 `limit` 之前），前端可显示“共多少条匹配”。
- **第 1350 行**：返回 `['items' => array_slice($items, 0, $limit), 'total' => $total]`。只有前 `$limit` 条会真正返回；没有分页偏移参数，最多返回 600 条。
- **第 1351 行**：函数结束。

> [!warning] 搜索性能与大小写
> 每次请求都要对所有条目重新拼正文并整段转小写，600 条、每条最多 5 万字时开销不小；这是为了不引入额外搜索引擎而做的简单实现。另外 `strtolower_unicode` 依赖 `mbstring` 才能正确折叠非 ASCII 大小写字母，缺少扩展时只折叠 ASCII。

### 第 1352-1356 行：资料文件分节注释
{{source}}
- **第 1352 行**：空行。
- **第 1353-1355 行**：`/* ... */` 分节注释 `Material files`。下面处理用户上传到云端的学习资料二进制文件（存放于 `data/files/<userId>/`）的安全校验与清理。
- **第 1356 行**：空行。

### 第 1357-1360 行：`safe_material_id` 校验资料 ID
{{source}}
- **第 1357-1358 行**：定义 `safe_material_id(mixed $value): bool`。
- **第 1359 行**：把输入转成字符串（`null` 变空串），用正则 `/^[A-Za-z0-9_-]{1,120}$/` 做整串匹配：只允许 1 到 120 个 ASCII 字母、数字、下划线或连字符，返回布尔值。
- **第 1360 行**：函数结束。资料 ID 会直接拼成磁盘文件名，因此必须排除 `/`、`\`、`.`、`..`、`%`、控制字符等；这个白名单让路径穿越（如 `../../server/.env`）不可能发生。它也用于遍历文件列表时过滤奇怪文件名。

### 第 1361-1380 行：`prune_user_files` 删除不再被引用的资料文件
{{source}}
- **第 1361 行**：空行。
- **第 1362-1363 行**：定义 `prune_user_files(array $config, string $userId, array $keepIds): void`。`$keepIds` 期望是“资料 ID => true”的集合（由 `snapshot_material_ids()` 生成）。
- **第 1364 行**：用户文件目录为 `files_dir . '/' . $userId`。`$userId` 来自登录用户记录里的 UUID，不是用户任意输入。
- **第 1365-1367 行**：目录不存在就直接返回，无需清理。
- **第 1368 行**：`@scandir($directory)` 列出目录直接子项（包含 `.`、`..`）；失败返回 `false`。
- **第 1369-1371 行**：结果不是数组（例如无权限）就静默返回。
- **第 1372-1379 行**：遍历目录项：
  - **第 1373-1375 行**：跳过 `.` 和 `..`；
  - **第 1376 行**：如果文件名不在 `$keepIds` 键集合中，说明快照里的资料元数据已删除它；
  - **第 1377 行**：`@unlink($directory . '/' . $file)` 尝试删除，失败也不报错（例如同名子目录无法 unlink）。调用方 `handle_put_data()` 在外层用 `try/catch` 记录日志，不影响主请求响应。
- **第 1380 行**：函数结束。

> [!warning] 快照缺少 `materials` 会清空用户文件
> `prune_user_files()` 的语义是“保留集合之外的全删”。如果收到的云端快照没有 `materials` 字段，或该字段为 `null`，`snapshot_material_ids()` 会返回空集合，这个函数就会把该用户目录下的所有文件删掉。目前前端 `buildCloudSnapshot()` 总会带上 `materials` 数组，所以正常路径安全；但服务端若想更稳健，可以对缺少/非法的 `materials` 跳过清理，并考虑清理与“上传文件”请求之间的并发竞态。

### 第 1381-1394 行：`snapshot_material_ids` 从快照提取保留 ID 集合
{{source}}
- **第 1381 行**：空行。
- **第 1382-1383 行**：定义 `snapshot_material_ids(mixed $snapshot): array`。
- **第 1384 行**：初始化 `$ids = []`。
- **第 1385-1387 行**：快照不是数组，或 `materials` 缺失/为 `null`/不是数组时，直接返回空数组。这也是上一节提醒的“缺字段会删除全部文件”的源头。
- **第 1388-1392 行**：遍历资料数组：
  - **第 1389 行**：只有元素是数组、`id` 是字符串且通过 `safe_material_id()` 校验时才处理。非字符串、数字 ID、含路径字符的 ID 都被忽略；
  - **第 1390 行**：以 ID 为键写入 `true`，形成集合，后续 `isset($keepIds[$file])` 是 O(1) 查询；重复 ID 自动合并。
- **第 1393-1394 行**：返回集合，函数结束。这里的 `safe_material_id` 双重保险：既保证后续按文件名比较安全，也避免恶意快照通过奇怪 ID 产生意外匹配。

### 第 1395-1405 行：`find_user_index_by_email` 按邮箱查找用户下标
{{source}}
- **第 1395 行**：空行。
- **第 1396-1397 行**：定义 `find_user_index_by_email(array $db, string $email): ?int`，找到返回整数下标，找不到返回 `null`。
- **第 1398 行**：用 `normalize_email()` 把目标邮箱转小写并 trim，做到大小写不敏感匹配。
- **第 1399 行**：遍历 `$db['users']`，下标 `$index` 是数组键。
- **第 1400-1402 行**：元素是数组，且其中 `email` 经同样归一化后与目标相等，就返回 `(int) $index`；第 1402 行是这个 `if` 块的右花括号。因为 `normalize_db()` 对 `users` 做了 `array_values`，下标是连续整数。`?? ''` 让缺邮箱字段的用户以空串参与比较；正常调用传入的是已校验邮箱，不会误匹配。
- **第 1403-1404 行**：第 1403 行是 `foreach` 结束，循环未命中时在第 1404 行返回 `null`。
- **第 1405 行**：函数结束。需要下标而不仅是用户数据，是因为密码重置要在 `db_mutate()` 回调里通过 `$db['users'][$index] = $user` 原地更新对应记录。

### 第 1406-1411 行：`find_user_by_email` 按邮箱取用户数组
{{source}}
- **第 1406 行**：空行。
- **第 1407-1408 行**：定义 `find_user_by_email(array $db, string $email): ?array`。
- **第 1409 行**：复用 `find_user_index_by_email()` 得到下标。
- **第 1410 行**：没有找到返回 `null`，否则返回 `$db['users'][$index]` 这条用户数组。
- **第 1411 行**：函数结束。`router.php` 在注册查重、发送验证码查重、登录查找（连同行登录校验）和重置密码前检查都会调用它；邮箱在前后都做了小写化，所以大小写不同的同一邮箱会被视为同一账号。

### 第 1412-1429 行：`normalize_snapshot_objects` 修复空对象形态
{{source}}
- **第 1412 行**：空行。
- **第 1413-1414 行**：定义 `normalize_snapshot_objects(mixed $snapshot): mixed`，把快照数组中按 JS 对象设计的字段转成 PHP 对象，使 `json_encode` 输出 `{}` 而非 `[]`。
- **第 1415-1417 行**：输入不是数组（例如 `null` 或标量）就原样返回。
- **第 1418-1420 行**：若快照存在 `settings` 键且其值是数组（包括空数组 `[]`），用 `(object)` 转成 `stdClass`。用 `array_key_exists` 是因为即使 `settings` 是空数组也必须转成对象；若 `settings` 为 `null`，`is_array` 为假不会动它。
- **第 1421-1427 行**：若存在 `exams` 且是数组，遍历每个考试：
  - **第 1423 行**：考试元素是数组、存在 `subjects` 键且值是数组时，把 `subjects` 转成对象（`subjects` 在数据结构里是“科目 ID → 内容”的映射，空映射也必须编码成 `{}`）；
  - **第 1424 行**：写回 `$snapshot['exams'][$index]['subjects']`，其他字段保持不变；用 `array_key_exists` 同样是为了覆盖空数组的情况。
- **第 1428 行**：返回处理后的快照。
- **第 1429 行**：函数结束。

> [!tip] 为什么 PHP 总是弄丢 `{}` 和 `[]` 的区别？
> 用 `json_decode($text, true)` 解码时，JSON 的 `{}` 和 `[]` 都会变成 PHP 的数组 `[]`，区别丢失。等再次 `json_encode` 时，空数组默认又变回 `[]`，前端拿到的 `settings` 或 `subjects` 就类型不对了。所以写盘前的 `db_encode()`（第 775 行）和读取输出前的 `snapshot_for_output()` 都要重新把这两个字段强制转为对象。

### 第 1430-1434 行：`snapshot_for_output` 输出包装
{{source}}
- **第 1430 行**：空行。
- **第 1431-1432 行**：定义 `snapshot_for_output(mixed $snapshot): mixed`。
- **第 1433 行**：直接返回 `normalize_snapshot_objects($snapshot)`。
- **第 1434 行**：函数结束，也是整个 `server/lib.php` 文件最后一行（文件末尾没有额外 `?>` 结束标签，避免输出多余空白）。

> [!tip] 为什么多包一层同名函数？
> 目前它和 `normalize_snapshot_objects()` 行为完全一样，但语义不同：`normalize_snapshot_objects()` 既在写入前调用（`handle_put_data()`、`db_encode()`），也在读取前调用；`snapshot_for_output()` 专门标记“准备返回给前端的快照”，`handle_get_data()` 使用它。保留这层包装，将来若要在输出前隐藏字段或做版本转换，有明确的修改入口。存储的 JSON 中 `{}` 被解码成 `[]` 后，正是因为这一步才在 `/api/data` 响应里恢复为 JSON 对象形态。

## 易错点与修改建议

- **数据库锁内的操作边界**：`db_mutate()` 持有 `LOCK_EX`，回调里绝不能再调 `db_read()`/`db_mutate()`，也不要发 HTTP 请求或处理大文件。`db_mutate()` 每次都会整库写回，回调应只做内存修改；像 `sync_library_from_snapshot()` 这种纯数组计算放在回调里没问题，但对外部服务的调用应像 `router.php` 那样放在锁外。
- **坏数据库会被静默当作空库**：`read_db_unlocked()` 遇到非法 JSON 只记日志并返回默认空库；随后的写操作（`db_mutate()`）会把空库写回，覆盖原文件。建议对 `data/` 做定期备份，或者让读取函数在解析失败时抛出可识别异常、阻止自动覆盖，并保留损坏文件副本。
- **撤销共享后的陈旧条目**：`sync_library_from_snapshot()` 第 1256-1266 行删除某用户旧贡献后，只对本次 `$incoming` 中再次出现的键调用 `refresh_library_item()`。如果被删贡献原本是条目最佳内容，而其他用户仍有贡献，条目的展示字段会暂时保留旧内容。建议收集所有被移除贡献的 `key`，在合并后统一刷新这些条目。
- **缺少 `materials` 时清空用户文件**：`snapshot_material_ids()` 对缺失或 `null` 的 `materials` 返回空集合，`prune_user_files()` 会据此删除该用户目录下全部文件。当前前端总会带 `materials` 数组，但服务端最好区分“明确为空数组”和“字段缺失/非法”，后者应跳过清理；同时注意“上传文件”和“提交快照清理”之间可能存在竞态。
- **标题归一化会合并符号差异，以及小细节**：`normalize_library_title()` 删除所有标点和符号，`A+B` 与 `AB` 会被合并；有无 `intl` 扩展时 NFKC 降级处理也不同。另有几处小瑕疵：`rate_limit()` 的 `$config` 未使用；`internal_request()` 在 `$payload` 的 `json_encode` 失败时会静默发送 `{}`；`list_library()` 的 `$config` 参数也未使用。它们不影响当前功能，但清理或在失败时抛错会更清晰。

## 自测

> [!question]- 点击查看答案
> 1. 为什么 `db_read()` 使用 `LOCK_SH`，而 `db_mutate()` 使用 `LOCK_EX`？为什么写文件要先写到临时文件再 `rename`？
>    答：`LOCK_SH` 允许读请求彼此并发，但会阻塞写请求；`LOCK_EX` 让写请求互相串行，并阻塞所有读请求，避免读到写入一半的状态和丢失更新。先写同目录临时文件再 `rename`，可以让 `milearn.json` 的替换在 POSIX 上保持原子性：读者要么看到完整旧文件，要么看到完整新文件，不会读到截断的 JSON。
> 2. `internal_expect_ok()` 遇到 Python 返回 HTTP 400 和遇到 Python 服务连不上时，分别抛出什么异常？前端最终看到什么状态？
>    答：连不上时 `internal_json()` 抛 `InternalServiceException`，被 `internal_expect_ok()` 捕获后转成 `ApiException(502, ..., 'internal_service_unavailable')`。若上游返回 400 且响应体带 `{"error":{"message":...,"code":...}}`，则保留 400 状态码和上游的 message/code 抛出 `ApiException`；3xx 等非 4xx 的非 2xx 会变成 502。最外层统一由 `router.php` 转成对应状态的 JSON 错误。
> 3. 两位用户分别共享标题为“数学（一）”和“数学一！”的数学知识点，服务端会怎样处理？最终条目的内容由谁决定？
>    答：`normalize_library_title()` 会去掉空白、标点和符号，并把全角字符折成半角、转小写，因此两个标题得到相同归一化结果，`library_key()` 都是 `math:数学一`，会合并到同一个库条目。两名用户的贡献都保存在 `contributions` 中；`refresh_library_item()` 按 `knowledge_quality_score()` 质量分降序选择，若相同再比较正文字符数，再比较 `updatedAt` 谁更新，最后才保留先出现者，用胜出贡献填充条目展示字段。
> 4. `prune_user_files()` 在什么情况下可能误删用户所有云端资料文件？为什么会这样设计？
>    答：当上传的云端快照中没有 `materials` 字段，或该字段为 `null`/非数组时，`snapshot_material_ids()` 返回空集合 `[]`，`prune_user_files()` 会把不在集合里的所有文件都 `unlink`，即清空该用户目录。它被设计成“快照是权威元数据，服务端文件只是缓存”的垃圾回收机制；当前前端快照总会带 `materials` 数组，因此正常路径不会触发。
> 5. 为什么 `db_encode()` 要把空的 `data` 转成 `stdClass`，`normalize_snapshot_objects()` 要把 `settings` 和 `exams[*].subjects` 转成对象？
>    答：因为 PHP 关联数组在 JSON 编码时，空数组会变成 `[]`，而前端期望这些字段是 JSON 对象（例如 `data` 按用户 ID 映射、`settings` 是设置对象、`subjects` 是科目映射）。转成 `stdClass`/`(object)` 后 `json_encode` 才会输出 `{}`；读取时 `json_decode(..., true)` 会把 `{}` 和 `[]` 都变成 PHP 数组，所以写盘和输出前都要重新修复，避免类型漂移。
