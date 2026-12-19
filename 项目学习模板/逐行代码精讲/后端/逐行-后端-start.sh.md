---
title: "逐行精讲：`server/start.sh`"
tags:
  - MiLearn
  - 逐行代码精讲
source_file: server/start.sh
line_range: "1-110"
aliases:
  - start.sh逐行精讲
---

# 逐行精讲：`server/start.sh`

> [!abstract] 本篇讲什么
> 这是 MiLearn 后端的一键启动脚本：它先检查 Python 与 PHP，再读取 `server/.env` 里的端口等配置，启动只监听回环地址的 Python 辅助服务，确认端口可用后才启动对外的 PHP 公共后端，并在任意一个进程退出时把另一个也清理掉。读完你会明白 `npm start` 背后到底发生了什么，以及端口、环境变量和进程信号是如何配合的。

关联教程：[[后端-PHP公共接口]]、[[后端-Python辅助服务]]、[[后端-安全与配置]]、[[构建部署与Android]]

## 文件职责与整体流程

- **输入**：环境变量（优先级最高）、`server/.env`（可选）、`dist/` 前端构建产物、`server/router.php` 与 `server/service.py`。
- **输出**：两个常驻进程——Python 辅助服务监听 `127.0.0.1:3101`，PHP 公共后端监听 `0.0.0.0:3000`；PHP 负责静态文件与 `/api`，需要密码哈希、邮件验证码、AI 代理时再通过 HTTP 调用 Python。
- **被谁调用**：`package.json` 的 `npm start` / `npm run dev:server`，以及部署文档里的 systemd 服务。
- **本段范围**：原文件第 1-110 行，即整个 `start.sh`。

```mermaid
flowchart LR
  A[读取环境变量 / server/.env] --> B[启动 Python 辅助服务<br/>127.0.0.1:3101]
  B --> C{端口探测成功?}
  C -- 是 --> D[启动 PHP 公共后端<br/>0.0.0.0:3000]
  C -- 否 --> E[报错并清理退出]
  D --> F[PHP 提供 dist 静态文件与 /api]
  F --> G[PHP 用 HTTP 调 Python]
  D --> H{任一进程退出?}
  H -- 是 --> I[cleanup 杀掉另一个进程]
```

## 逐行讲解

### 第 1-3 行：脚本声明与严格模式
{{source}}
- **第 1 行** `#!/usr/bin/env bash`：shebang，告诉系统用环境里的 `bash` 执行本文件，而不是 `sh`。脚本用到了 `BASH_SOURCE`、`${!key}` 等 Bash 特性，所以不能换成 `sh`。
- **第 2 行**：英文注释，说明脚本职责是启动“PHP 公共后端 + 只监听回环地址的 Python 辅助服务”。注释不影响运行。
- **第 3 行** `set -euo pipefail`：三个开关合写。`-e` 表示命令失败（非 0 退出码）就立即退出；`-u` 表示使用未定义变量会报错；`-o pipefail` 表示管道中任意一段失败，整个管道就算失败。它们让脚本“出错就停”，避免明明启动失败却继续往下跑。注意：写在 `if`、`while` 条件里，或后面跟了 `|| true` 的命令，不会触发 `-e` 退出。

### 第 4-6 行：定位项目根目录
{{source}}
- **第 4 行**：空行，仅用于分段。
- **第 5 行**：`ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"`。`BASH_SOURCE[0]` 是当前脚本路径（即 `server/start.sh`）；`dirname` 取出 `server`；拼上 `/..` 得到项目根目录；`cd` 进去后用 `pwd` 打印绝对路径。这样无论你从哪个目录执行 `bash server/start.sh`，后面的路径都不会错。用 `BASH_SOURCE` 而不是 `$0`，是因为前者在被 `source` 时仍然指向脚本本身。
- **第 6 行** `cd "$ROOT"`：把工作目录切到项目根目录。后面虽然大多用绝对路径，但 PHP 子进程会继承这个工作目录，`server/.env` 里写的相对路径（如 `DATA_DIR=./server/data`）也会以项目根为基准解析。

### 第 7-16 行：检查 Python 与 PHP 是否存在
{{source}}
- **第 7 行**：空行。
- **第 8 行**：`PYTHON_BIN="${PYTHON_BIN:-$(command -v python3 || command -v python || true)}"`。如果外部已经设置了 `PYTHON_BIN`（例如虚拟环境里的解释器），就用它；否则依次找 `python3`、`python`。`command -v` 只查命令位置，不执行命令。末尾 `|| true` 是为了在两者都找不到时不让 `set -e` 直接终止，而是得到一个空字符串，交给下一行给出友好提示。
- **第 9-12 行**：如果 `PYTHON_BIN` 为空，向标准错误输出中文提示，告诉 Debian/Ubuntu 用 `apt install python3`、Termux 用 `pkg install python`，然后 `exit 1`。注意脚本只检查“有没有 Python”，并没有真正校验版本；如果系统里的 `python` 其实是 Python 2，要到运行 `service.py` 时才会因语法不兼容而失败。
- **第 13-16 行**：`command -v php >/dev/null 2>&1` 检查 PHP 是否存在，输出被丢弃；不存在就提示安装 `php-cli` 并退出。这里同样只检查存在性，没有验证是否真的是 8.1+。README 和部署文档要求 PHP 8.1+，因为 `lib.php` 用了 `str_starts_with`、`readonly` 等较新的语法/类型特性。

### 第 17-34 行：`read_dotenv`——从 `.env` 读取单个键
{{source}}
- **第 17 行**：空行。
- **第 18 行**：定义函数 `read_dotenv`，参数是“键名”和“找不到时的默认值”。它**不 source** `.env`，而是自己解析，所以 `.env` 里的内容不会被当成 shell 命令执行，避免配置文件中混入命令带来的风险。
- **第 19-21 行**：`local key="$1"`、`local fallback="$2"`、`local value=""`。`local` 让变量只在函数内有效；先把 `value` 置空，方便后面判断。
- **第 22 行**：只有 `$ROOT/server/.env` 是普通文件时才读取；没有 `.env` 就直接用默认值。
- **第 23 行**：核心解析。`grep -E "^[[:space:]]*${key}[[:space:]]*="` 只匹配“行首（允许空白）+ 键名 + 可选空白 + 等号”的行，因此查 `PORT` 不会误匹配 `PYTHON_SERVICE_PORT`。`tail -n 1` 在重复定义时取最后一条（后写覆盖先写）。`sed -E` 做两件事：`s/^[^=]*=[[:space:]]*//` 删掉第一个等号及其前面的键名和等号后的空白；`s/[[:space:]]*$//` 去掉行尾空白。`|| true` 是因为 `pipefail` 下 `grep` 没匹配到会让整条管道失败，而“没配置”是正常情况。
- **第 24-27 行**：去掉值两端成对的引号。`${value#\"}` 删除开头一个双引号，`${value%\"}` 删除结尾一个双引号；单引号同理。这样 `.env` 里写 `PORT="3000"` 或 `PORT='3000'` 都能得到 `3000`。如果引号只写了一边，就只会删掉存在的那一边。
- **第 28 行**：结束 `if`。
- **第 29-33 行**：如果解析出的值非空就 `printf '%s' "$value"`，否则输出 `fallback`。用 `printf` 而不是 `echo`，可以避免值里以 `-` 开头时被当成选项。命令替换会去掉末尾换行，所以函数输出正好是一个干净的值。
- **第 34 行**：结束函数。

> [!warning] 这个简易解析器的边界
> 它不会去掉行内注释：`PORT=3000 # 本地端口` 会把 `3000 # 本地端口` 整段当成值；也不支持 `export PORT=3000` 这种写法。`.env` 请保持“一行一个 `KEY=值`”，注释单独成行。密码里如果包含 `#`、空格等字符，建议用引号包起来，并确认 PHP/Python 的解析结果一致。

### 第 35-45 行：`resolve_config`——环境变量优先于 `.env`
{{source}}
- **第 35 行**：空行。
- **第 36 行**：定义 `resolve_config`，同样接收键名和默认值。
- **第 37-39 行**：`local current="${!key-}"` 是 Bash 的间接展开：如果 `key` 的值是 `PORT`，`${!key}` 就取变量 `PORT` 的值。末尾的 `-` 表示变量未定义时给空字符串，配合 `set -u` 不会报错。
- **第 40-42 行**：如果当前环境变量非空，直接输出它。也就是说 `PORT=8080 bash server/start.sh` 会覆盖 `.env` 里的 `PORT`。空字符串被视为“没设置”，会继续走 `.env`。
- **第 43 行**：否则调用 `read_dotenv "$key" "$fallback"`，按 `.env` → 默认值的顺序取。
- **第 44-45 行**：结束 `if` 和函数。

> [!tip] 为什么 PHP 也认同这个优先级
> `lib.php` 的 `load_env_file()` 会先取 `getenv()`，遇到已存在的同名变量就跳过 `.env` 里的值。脚本把 `PYTHON_SERVICE_PORT` 和 `PHP_CLI_SERVER_WORKERS` `export` 出去，PHP 子进程继承后，两边看到的是同一个值。`HOST`/`PORT` 没有 export，但它们只用于 `php -S` 的监听参数，不影响 PHP 内部读取配置。

### 第 46-54 行：解析监听地址、端口与 worker 数，准备数据目录
{{source}}
- **第 46 行**：空行。
- **第 47 行**：`HOST` 默认 `0.0.0.0`，表示监听所有网卡，局域网/公网才能访问。如果前面有 Nginx/Cloudflare Tunnel，建议改成 `127.0.0.1`，只让反向代理访问。
- **第 48 行**：`PORT` 默认 `3000`，是 PHP 公共后端的端口，也是前端 `/api` 的同源入口。
- **第 49 行**：`PYTHON_SERVICE_PORT` 默认 `3101`。Python 只绑定 `127.0.0.1`，所以这个端口不需要在防火墙开放。
- **第 50 行**：`export PYTHON_SERVICE_PORT` 把变量放进环境，Python 的 `service.py` 用 `os.environ.get("PYTHON_SERVICE_PORT")` 读取；PHP 也会继承它。
- **第 51 行**：`PHP_CLI_SERVER_WORKERS` 默认 `4`，直接 export。它是 PHP 内置服务器认识的环境变量，用来开多个 worker 进程，避免一个较慢的 AI 请求把其他请求全堵住。每个 worker 都是独立进程，内存占用会成倍增加。
- **第 52 行**：空行。
- **第 53 行**：`mkdir -p` 创建 `server/data` 和 `server/data/files`，`-p` 表示已存在也不报错、父目录一起建。前者放 `milearn.json` 数据库和锁文件，后者放用户上传的资料文件。
- **第 54 行**：`chmod 700` 把两个目录设为“只有属主可读写执行”。这能防止同机器上的其他用户偷看成绩和资料。`2>/dev/null || true` 是因为某些文件系统（例如部分 Android 共享存储）不支持修改权限，不能因此让启动失败。

> [!warning] 用哪个用户启动很重要
> `chmod 700` 只对“当前属主”生效。如果你先用 root 运行过一次，再用 `www-data` 运行，`server/data` 仍属于 root，PHP 会写不进去。部署时应始终用同一个服务用户启动，必要时先 `chown -R www-data:www-data server/data`。

### 第 55-73 行：记录子进程 PID、定义清理函数并注册信号
{{source}}
- **第 55 行**：空行。
- **第 56-57 行**：`PY_PID=""`、`PHP_PID=""`。先初始化为空，既方便后面判断“有没有启动过”，也避免 `set -u` 在变量还没赋值时被读取。
- **第 58 行**：定义 `cleanup` 函数，负责把两个子进程都收掉。
- **第 59 行**：`trap - EXIT INT TERM` 先移除本脚本上的三个陷阱。这样 cleanup 内部即使因为 `kill`/`wait` 返回非 0 触发退出，也不会再次进入 cleanup 造成递归；手动调用 cleanup 后再 `exit` 也不会重复执行。
- **第 60-62 行**：如果 `PHP_PID` 非空且 `kill -0 "$PHP_PID"` 成功（进程还存在），就发送默认的 `SIGTERM`。`2>/dev/null || true` 忽略“进程刚好已经退出”的竞争错误。先停 PHP 再停 Python，可以避免 PHP 在最后时刻又去请求一个已经关闭的 Python 服务。
- **第 63-65 行**：对 `PY_PID` 做同样的事。
- **第 66-68 行**：如果启动过 PHP，就 `wait "$PHP_PID"` 回收子进程，避免留下僵尸进程。被信号杀掉的进程退出码非 0，所以用 `|| true` 让 `set -e` 不介入。
- **第 69-71 行**：对 Python 子进程同样 `wait`。
- **第 72 行**：结束函数。
- **第 73 行**：`trap cleanup EXIT INT TERM`。`EXIT` 覆盖正常结束和 `exit 1`；`INT` 对应终端 Ctrl-C；`TERM` 对应 `kill` 或 systemd 停止服务。这样无论怎么退出，都会尝试清理两个子进程。

> [!tip] `kill -0` 在做什么
> `kill -0 PID` 并不真的发信号，只做“这个 PID 是否存在、我有没有权限”的检查。它成功返回 0 就代表进程还活着（僵尸进程在未被 `wait` 回收前也可能仍然“存在”）。所以清理函数先 `kill` 再 `wait`，既发终止信号又回收进程表项。

### 第 74-88 行：启动 Python 辅助服务并等待端口就绪
{{source}}
- **第 74 行**：空行。
- **第 75 行**：`"$PYTHON_BIN" "$ROOT/server/service.py" &` 在后台启动 Python 服务。`&` 让脚本不等它结束，继续往下执行。
- **第 76 行**：`PY_PID=$!` 保存刚启动的后台进程 PID，供清理和存活检查使用。
- **第 77 行**：空行。
- **第 78 行**：`READY=0`，标记“Python 端口还没探测成功”。
- **第 79 行**：`for _ in $(seq 1 50)` 循环 50 次。`seq 1 50` 生成 1 到 50；变量名 `_` 表示不关心具体值。
- **第 80 行**：用 PHP 做端口探测：`php -r 'exit(@fsockopen("127.0.0.1", (int)$argv[1], $errno, $errstr, 0.2) ? 0 : 1);' "$PYTHON_SERVICE_PORT"`。`fsockopen` 尝试建立 TCP 连接，超时 0.2 秒；`@` 抑制连接失败的警告；成功返回资源，三元表达式让 PHP 以 0 退出，失败以 1 退出。外层 `if` 只看退出码。这里用 PHP 而不是 Bash 的 `/dev/tcp`，是因为脚本已经保证 PHP 存在，而且 `/dev/tcp` 在部分 shell/平台上不可用。
- **第 81-83 行**：探测成功就把 `READY=1` 并 `break` 跳出循环。
- **第 84-86 行**：如果 Python 进程已经不存在（`kill -0` 失败），就没必要再等满 5 秒，直接 `break`。这样端口被占用、Python 启动即崩溃时能更快报错。
- **第 87 行**：`sleep 0.1`，每轮间隔 0.1 秒。50 轮大约 5 秒，再加上每次 PHP 进程启动的开销，实际等待会略长。非常慢的设备（例如旧手机 Termux）可能不够，可以适当调大次数。
- **第 88 行**：`done` 结束循环。

> [!warning] 端口探测成功不等于服务真的是 MiLearn
> 如果 `3101` 已被别的程序占用，探测也会成功，脚本会误以为 Python 就绪并继续启动 PHP。真正的 `service.py` 随后会因“地址已占用”退出，守护循环发现 Python 死了，再把 PHP 一起停掉。遇到“Python 辅助服务未能启动”或启动后立刻退出，先用 `ss -ltnp | grep 3101` 检查端口占用。

### 第 89-94 行：Python 未就绪时的失败处理
{{source}}
- **第 89 行**：`if [ "$READY" -ne 1 ]`，只要循环结束仍没探测成功就进入失败分支。
- **第 90 行**：向标准错误打印中文提示，带上实际使用的端口，并提醒检查端口占用和 `server/.env` 配置。输出到 `>&2` 而不是 stdout，方便日志系统区分正常输出和错误。
- **第 91 行**：手动调用 `cleanup`。虽然第 73 行的 `EXIT` 陷阱在 `exit 1` 时也会执行，但这里显式调用能立刻停掉可能还在运行的 Python，并移除陷阱，避免后续重复清理。
- **第 92 行**：`exit 1` 以失败状态结束，让 `npm start`、systemd 等上层知道启动失败。
- **第 93 行**：结束 `if`。
- **第 94 行**：空行。

### 第 95-106 行：启动 PHP 公共后端
{{source}}
- **第 95 行**：`php \` 开始一条跨行命令，反斜杠表示“下一行还是同一条命令”。
- **第 96 行**：`-d "memory_limit=96M"` 把单次 PHP 请求的内存上限设为 96MB。处理较大的 JSON 快照或上传时需要余量，但也不宜无限放大。
- **第 97 行**：`-d "post_max_size=40M"` 限制 POST 请求体最大 40MB，和前端资料上传的大小限制配合。
- **第 98 行**：`-d "upload_max_filesize=40M"` 限制单个上传文件 40MB。它和 `post_max_size` 要一起看：表单里还有别的字段时，POST 总体上限应略大于文件上限。
- **第 99 行**：`-d "max_execution_time=180"` 单个请求最多执行 180 秒。默认 AI 超时是 120 秒（`AI_TIMEOUT_MS`），留出 PHP 转发和序列化的时间。
- **第 100 行**：`-d "allow_url_fopen=1"` 允许 PHP 用 `file_get_contents()` 访问 HTTP URL。`lib.php` 的 `internal_request()` 正是用它调用 `http://127.0.0.1:<port>` 的 Python 服务；关掉它，登录、邮件和 AI 都会报“辅助服务不可用”。
- **第 101 行**：`-d "display_errors=0"` 不把 PHP 错误直接输出给浏览器，避免泄露文件路径、SQL/JSON 细节。`router.php` 里也再次设置了 `ini_set('display_errors','0')`，属于双重保险。
- **第 102 行**：`-S "${HOST}:${PORT}"` 启动 PHP 内置 Web 服务器并指定监听地址。`-S` 只适合开发/小规模部署，生产环境通常在前面加 Nginx 或 Cloudflare Tunnel。
- **第 103 行**：`-t "$ROOT/dist"` 指定文档根目录为前端构建产物 `dist/`。如果还没运行 `npm run build`，`router.php` 会返回 503 并提示“前端尚未构建”。
- **第 104 行**：`"$ROOT/server/router.php" &` 指定路由脚本并在后台运行。所有请求先进入 `router.php`，由它决定返回静态文件还是处理 `/api`。
- **第 105 行**：`PHP_PID=$!` 保存 PHP 进程 PID。
- **第 106 行**：空行。

> [!tip] `PHP_CLI_SERVER_WORKERS` 的意义
> PHP 内置服务器默认单进程。一个请求在等 AI 上游 120 秒时，其他用户连登录页都打不开。第 51 行导出的 `PHP_CLI_SERVER_WORKERS=4` 让内置服务器 fork 出多个 worker，明显改善并发体验；代价是内存占用约为单进程的数倍。修改后必须重启后端才生效。

### 第 107-110 行：双进程守护循环
{{source}}
- **第 107 行**：注释说明这段循环的目的：同时监督两个服务，任意一个退出就干净地停掉另一个。
- **第 108 行**：`while kill -0 "$PHP_PID" 2>/dev/null && kill -0 "$PY_PID" 2>/dev/null; do`。只要 PHP 和 Python 都还活着就继续循环；任意一个消失，条件为假，循环结束。
- **第 109 行**：`sleep 1` 每秒检查一次。轮询有最多约 1 秒的延迟，但实现简单、跨平台。
- **第 110 行**：`done` 结束循环。循环结束后脚本自然走到文件末尾，触发第 73 行注册的 `EXIT` 陷阱，`cleanup` 会杀掉还活着的另一个进程并 `wait` 回收。

> [!warning] 子进程崩溃时脚本的退出码
> 这个 `while` 循环是正常结束的，所以脚本最终会以 0 退出，即使 PHP 或 Python 是异常崩溃的。也就是说，单靠退出码无法区分“正常停止”和“子进程挂了”。部署文档里的 systemd 配置使用 `Restart=always`，正是为了在这种情况下也能自动拉起；如果你自己写 supervisor，别只写 `Restart=on-failure`。

## 易错点与修改建议

- **改了 `.env` 没重启**：`HOST`、`PORT`、`PYTHON_SERVICE_PORT` 和 SMTP/AI 配置都是启动时读取的，改完必须重新执行 `bash server/start.sh`。只刷新浏览器不会生效。
- **只改了一边的端口**：`PYTHON_SERVICE_PORT` 必须让 Python 和 PHP 看到同一个值。脚本会 export 它；如果你还设置了 `PYTHON_SERVICE_URL`（`.env.example` 没列出，但 `lib.php` 支持），要保证它指向同一个 Python 端口。
- **用 root 启动后换用户**：`server/data` 和 `server/data/files` 的所有者会变成 root，`chmod 700` 后其他用户完全进不去。切换服务用户时记得 `chown -R`。
- **`.env` 写法太“花”**：不要写行内注释、`export` 前缀或复杂的 shell 语法。`start.sh` 的解析器和 PHP/Python 的解析器并不完全等价，保持最简单的 `KEY=value` 最稳。
- **想改等待时间**：旧设备上 Python 启动可能超过 5 秒，可以把第 79 行的 `50` 调大（例如 `100`），或把 `sleep 0.1` 改成 `0.2`；同时注意不要无限等待，否则端口冲突时启动会卡住。

## 自测

> [!question]- 点击查看答案
> 1. 为什么脚本要用 `BASH_SOURCE[0]` 而不是 `$0` 来定位根目录？
>    答：`$0` 在脚本被 `source` 时可能是调用者的名字，而 `BASH_SOURCE[0]` 始终指向当前脚本文件，能稳定找到 `server/start.sh` 所在的目录。
> 2. `set -e` 已经会让脚本出错即停，为什么第 23 行还要加 `|| true`？
>    答：`grep` 没匹配到键时返回 1，在 `pipefail` 下整条管道失败；但“`.env` 里没这个键”是正常情况，不能让脚本直接退出，所以用 `|| true` 把它转成成功。
> 3. 如果 Python 服务在运行中崩溃，PHP 会怎样？脚本的退出码是什么？
>    答：第 108 行的 `while` 条件发现 Python 不在了就结束循环，脚本走到末尾触发 `EXIT` 陷阱，`cleanup` 杀掉 PHP 并回收。由于循环是正常结束，脚本退出码是 0，需要靠 systemd 的 `Restart=always` 之类策略重新拉起。
> 4. 为什么 Python 服务只绑定 `127.0.0.1`，而 PHP 可以绑定 `0.0.0.0`？
>    答：Python 只提供内部辅助能力（密码哈希、邮件、AI 代理），不应该直接暴露给公网；PHP 才是对外的公共入口，需要接受浏览器请求。两者通过回环地址通信，外部无法直接访问 Python 端口。
