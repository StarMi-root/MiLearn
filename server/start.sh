#!/usr/bin/env bash
# Start MiLearn's PHP public backend + loopback Python helper service.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PYTHON_BIN="${PYTHON_BIN:-$(command -v python3 || command -v python || true)}"
if [ -z "$PYTHON_BIN" ]; then
  echo "MiLearn 后端需要 Python 3。Debian/Ubuntu: apt install python3；Termux: pkg install python" >&2
  exit 1
fi
if ! command -v php >/dev/null 2>&1; then
  echo "MiLearn 后端需要 PHP 8.1+。Debian/Ubuntu: apt install php-cli；Termux: pkg install php" >&2
  exit 1
fi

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

HOST="$(resolve_config HOST "0.0.0.0")"
PORT="$(resolve_config PORT "3000")"
PYTHON_SERVICE_PORT="$(resolve_config PYTHON_SERVICE_PORT "3101")"
export PYTHON_SERVICE_PORT
export PHP_CLI_SERVER_WORKERS="$(resolve_config PHP_CLI_SERVER_WORKERS "4")"

mkdir -p "$ROOT/server/data" "$ROOT/server/data/files"
chmod 700 "$ROOT/server/data" "$ROOT/server/data/files" 2>/dev/null || true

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

# Keep both services supervised: if either exits, stop the other cleanly.
while kill -0 "$PHP_PID" 2>/dev/null && kill -0 "$PY_PID" 2>/dev/null; do
  sleep 1
done
