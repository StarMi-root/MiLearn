---
title: 逐行代码精讲 - server/start.sh
tags:
  - MiLearn
  - 后端
  - 逐行代码精讲
aliases:
  - start.sh 逐行
---

# 逐行代码精讲 - server/start.sh

> [!abstract] 本篇目标
> 把 `server/start.sh` 的每一行都讲清楚：这是 MiLearn 的**前后端一体启动脚本**（110 行），负责：
> 1. 检查 Python 和 PHP 运行环境；
> 2. 读取 `server/.env` 配置并导出环境变量；
> 3. 创建数据目录并设置权限；
> 4. 先启动 Python 辅助服务，等待就绪后再启动 PHP 公共后端；
> 5. 监听两个进程，任一退出则一起清理；
> 6. 接收退出信号时优雅停止子进程。

## 1. 文件定位

路径：`server/start.sh`

被 `npm start` / `npm run dev:server` 调用。无需 Node.js 即可运行（只要已有 `dist/` 构建产物）。

---

## 2. 完整源码与逐行讲解

### 第 1～6 行：Shebang 与工作目录

```bash
#!/usr/bin/env bash
# Start MiLearn's PHP public backend + loopback Python helper service.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
```

- **第 1 行**：`#!/usr/bin/env bash` 使用 bash 解释器。
- **第 4 行**：`set -euo pipefail` 严格模式：
  - `-e`：任何命令返回非零立即退出；
  - `-u`：引用未定义变量时报错；
  - `-o pipefail`：管道中任何命令失败则整个管道失败。
- **第 6～7 行**：根据脚本自身位置推导项目根目录，并 `cd` 到根目录，确保后续相对路径正确。

---

### 第 8～16 行：检查 Python 和 PHP

```bash
PYTHON_BIN="${PYTHON_BIN:-$(command -v python3 || command -v python || true)}"
if [ -z "$PYTHON_BIN" ]; then
  echo "MiLearn 后端需要 Python 3。Debian/Ubuntu: apt install python3；Termux: pkg install python" >&2
  exit 1
fi
if ! command -v php >/dev/null 2>&1; then
  echo "MiLearn 后端需要 PHP 8.1+。Debian/Ubuntu: apt install php-cli；Termux: pkg install php" >&2
  exit 1
fi
```

- 优先使用环境变量 `PYTHON_BIN`，否则查找 `python3` 或 `python`。
- 如果都找不到 Python，打印错误到 stderr 并退出码 1。
- 检查 `php` 命令是否存在，否则退出。

---

### 第 18～34 行：读取 .env 配置

```bash
read_dotenv() {
  local key="$1"
  local fallback="$2"
  local value=""
  if [ -f "$ROOT/server/.env" ]; then
    value="$(grep -E "^[[:space:]]*${key}[[:space:]]*=" "$ROOT/server/.env" 2>/dev/null | tail -n 1 | sed -E "s/^[^=]*=[[:space:]]*//; s/[[:space:]]*$//")" || true
    value="${value#\"}"
    value="${value%\"}"
    value="${value#\'}"
    value="${value%\'}"
  fi
  if [ -n "$value" ]; then
    printf '%s' "$value"
  else
    printf '%s' "$fallback"
  fi
}
```

- `read_dotenv` 函数：从 `server/.env` 读取指定 key 的值（支持前后空格、引号包裹），找不到则返回 fallback 值。不导出到环境，只用于本脚本内部读取。

```bash
resolve_config() {
  local key="$1"
  local fallback="$2"
  local current="${!key-}"
  if [ -n "$current" ]; then
    printf '%s' "$current"
  else
    read_dotenv "$key" "$fallback"
  fi
}
```

- `resolve_config`：优先使用已经导出的环境变量（`${!key-}` 间接引用），否则从 `.env` 读取。支持在启动前通过 `export KEY=value` 覆盖 `.env` 配置。

---

### 第 36～54 行：解析配置并创建目录

```bash
HOST="$(resolve_config HOST "0.0.0.0")"
PORT="$(resolve_config PORT "3000")"
PYTHON_SERVICE_PORT="$(resolve_config PYTHON_SERVICE_PORT "3101")"
export PYTHON_SERVICE_PORT
export PHP_CLI_SERVER_WORKERS="$(resolve_config PHP_CLI_SERVER_WORKERS "4")"

mkdir -p "$ROOT/server/data" "$ROOT/server/data/files"
chmod 700 "$ROOT/server/data" "$ROOT/server/data/files" 2>/dev/null || true
```

- 解析 `HOST`（默认 0.0.0.0）、`PORT`（默认 3000）、`PYTHON_SERVICE_PORT`（默认 3101，导出供 Python 读取）、`PHP_CLI_SERVER_WORKERS`（默认 4，导出供 PHP 读取）。
- 创建 `server/data` 和 `server/data/files` 目录，权限设为 700（仅属主可读写执行），保护用户数据和密码哈希。

---

### 第 56～73 行：进程管理与清理

```bash
PY_PID=""
PHP_PID=""
cleanup() {
  trap - EXIT INT TERM
  if [ -n "$PHP_PID" ] && kill -0 "$PHP_PID" 2>/dev/null; then
    kill "$PHP_PID" 2>/dev/null || true
  fi
  if [ -n "$PY_PID" ] && kill -0 "$PY_PID" 2>/dev/null; then
    kill "$PY_PID" 2>/dev/null || true
  fi
  if [ -n "$PHP_PID" ]; then
    wait "$PHP_PID" 2>/dev/null || true
  fi
  if [ -n "$PY_PID" ]; then
    wait "$PY_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM
```

- `PY_PID`、`PHP_PID`：记录两个子进程的 PID。
- `cleanup()`：清理函数，在脚本退出（无论正常、错误、Ctrl+C）时调用：
  - `trap - EXIT INT TERM`：先移除陷阱，避免清理过程中再次触发；
  - `kill -0` 检查进程是否还在运行，如果在则 `kill` 终止；
  - `wait` 等待进程结束，避免僵尸进程。
- `trap cleanup EXIT INT TERM`：注册退出、中断、终止信号的处理函数。

> [!tip] 为什么要 `wait`？如果不等待子进程，父脚本退出后子进程可能成为孤儿或僵尸进程，占用端口无法释放。

---

### 第 75～93 行：启动 Python 并等待就绪

```bash
"$PYTHON_BIN" "$ROOT/server/service.py" &
PY_PID=$!

READY=0
for _ in $(seq 1 50); do
  if php -r 'exit(@fsockopen("127.0.0.1", (int)$argv[1], $errno, $errstr, 0.2) ? 0 : 1);' "$PYTHON_SERVICE_PORT" >/dev/null 2>&1; then
    READY=1
    break
  fi
  if ! kill -0 "$PY_PID" 2>/dev/null; then
    break
  fi
  sleep 0.1
done
if [ "$READY" -ne 1 ]; then
  echo "Python 辅助服务未能启动（端口 ${PYTHON_SERVICE_PORT}），请检查端口占用和 server/.env 配置。" >&2
  cleanup
  exit 1
fi
```

- 后台启动 Python 服务（`&`），记录 `PY_PID`。
- 最多循环 50 次（每次 0.1 秒，共 5 秒），用 PHP 的 `fsockopen` 检查 127.0.0.1:3101 是否可连接。
- 可连接则设 `READY=1` 并跳出；如果 Python 进程已退出（`kill -0` 失败），也跳出。
- 如果 5 秒内仍未就绪，打印错误，调用 `cleanup` 杀掉已启动的进程，退出码 1。

---

### 第 95～105 行：启动 PHP 公共后端

```bash
php \
  -d "memory_limit=96M" \
  -d "post_max_size=40M" \
  -d "upload_max_filesize=40M" \
  -d "max_execution_time=180" \
  -d "allow_url_fopen=1" \
  -d "display_errors=0" \
  -S "${HOST}:${PORT}" \
  -t "$ROOT/dist" \
  "$ROOT/server/router.php" &
PHP_PID=$!
```

- 启动 PHP 内置服务器：
  - `memory_limit=96M`：内存限制 96MB；
  - `post_max_size=40M` / `upload_max_filesize=40M`：POST 和上传最大 40MB（略大于前端 30MB 文件限制，给 HTTP 头留余量）；
  - `max_execution_time=180`：单请求最长 180秒；
  - `allow_url_fopen=1`：允许 `file_get_contents` 访问 URL（用于 PHP 调用 Python 服务的 HTTP 请求）；
  - `display_errors=0`：不向浏览器显示错误；
  - `-S "${HOST}:${PORT}"`：监听地址和端口；
  - `-t "$ROOT/dist"`：文档根目录为 `dist/`（前端静态文件）；
  - `"$ROOT/server/router.php"`：路由脚本，所有请求都路由到这里。
- 后台启动，记录 `PHP_PID`。

---

### 第 107～110 行：进程监督循环

```bash
while kill -0 "$PHP_PID" 2>/dev/null && kill -0 "$PY_PID" 2>/dev/null; do
  sleep 1
done
```

- 循环检查 PHP 和 Python 两个进程是否都在运行。
- 任一进程退出，循环结束，脚本继续执行到末尾，触发 `trap cleanup` 清理另一个进程。
- 这实现了“两个服务绑定生死，任一挂掉都一起停止”的监督机制。

---

## 3. 启动顺序与依赖

```text
1. 检查 Python 可用
2. 检查 PHP 可用
3. 读取 server/.env 配置
4. 创建 server/data 目录（700 权限）
5. 启动 Python service.py（后台）
6. 轮询等待 127.0.0.1:3101 就绪（最多 5 秒）
7. 启动 PHP router.php（后台，-t dist）
8. 监督循环：两个进程都在则等待，任一退出则清理另一个
9. 脚本退出时 trap 清理所有子进程
```

**为什么先启 Python 后启 PHP？** PHP 的 `internal_request()` 需要调用 Python 服务，如果 Python 未就绪，PHP 处理涉及密码/验证码/AI 的请求时会失败。先确保 Python 就绪，PHP 才能正常工作。

---

## 4. 动手练习

> [!example] 练习 1：手动启动后端
> ```bash
> cd /path/to/MiLearn
> cp server/.env.example server/.env
> # 编辑 server/.env，确认 PORT 和 AI 上游配置
> bash server/start.sh
> # 另一终端测试
> curl http://127.0.0.1:3000/api/health
> ```
>
> [!success]- 预期结果
> 看到 Python 和 PHP 启动日志，`curl /api/health` 返回 `{"ok":true,"pythonService":true,...}`。按 Ctrl+C 停止，两个进程都会被清理。

> [!example] 练习 2：通过环境变量覆盖端口
> ```bash
> PORT=3001 PYTHON_SERVICE_PORT=3102 bash server/start.sh
> ```
> 后端将监听 3001 端口，Python 监听 3102 端口。

> [!question]- 如果只运行 `bash server/start.sh` 而没有 `dist/` 目录会怎样？
> PHP 启动时 `-t "$ROOT/dist"`，如果 `dist/` 不存在，PHP 内置服务器仍会启动，但访问静态文件时 router.php 会返回 503 `"frontend_not_built"`。所以必须先 `npm run build` 生成 `dist/`。

---

## 5. 相关笔记

- [[逐行-后端-router.php]]：PHP 路由脚本，由 start.sh 启动。
- [[逐行-后端-service.py]]：Python 辅助服务，由 start.sh 先启动。
- [[开发环境与运行]]：如何构建前端并启动后端。
- [[构建部署与Android]]：VPS/Termux 部署时如何使用 systemd 或 nohup 运行 start.sh。

返回 [[总览与文件清单]]。

#MiLearn #后端 #逐行代码精讲 #start.sh #Shell