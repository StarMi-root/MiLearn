#!/usr/bin/env bash
# MiLearn 一键启动脚本（Termux / Linux）
#
# 用法：
#   ./run.sh              启动服务（后台运行，自动安装缺失依赖、构建前端、获取 Termux wake-lock）
#   ./run.sh --build      强制重新构建前端后启动
#   ./run.sh start        启动服务
#   ./run.sh stop         停止服务（以及由本脚本启动的 Cloudflare Tunnel）
#   ./run.sh restart      重启服务
#   ./run.sh status       查看运行状态
#   ./run.sh logs         实时查看日志
#   ./run.sh foreground   在前台运行（Ctrl+C 停止）
#   ./run.sh build        只构建前端
#
# 可选环境变量：
#   PORT / HOST / ...     读取 server/.env；环境变量优先
#   MILEARN_LOG           后端日志路径，默认 ~/milearn.log
#   MILEARN_TUNNEL        设为 0 关闭自动启动 Cloudflare Tunnel，设为 1 强制启动
#   MILEARN_TUNNEL_CONFIG 指定 cloudflared 配置文件路径
#   CLOUDFLARED_BIN       指定 cloudflared 可执行文件路径

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

PID_FILE="${MILEARN_PID_FILE:-${TMPDIR:-/tmp}/milearn.pid}"
LOG_FILE="${MILEARN_LOG:-$HOME/milearn.log}"
TUNNEL_PID_FILE="${MILEARN_TUNNEL_PID_FILE:-${TMPDIR:-/tmp}/milearn-tunnel.pid}"
TUNNEL_LOG="${MILEARN_TUNNEL_LOG:-$HOME/milearn-tunnel.log}"

log() { printf '[MiLearn] %s\n' "$*"; }
warn() { printf '[MiLearn] 警告：%s\n' "$*" >&2; }
die() { printf '[MiLearn] 错误：%s\n' "$*" >&2; exit 1; }

is_termux() {
  [ -n "${TERMUX_VERSION:-}" ] || [ -d /data/data/com.termux/files/usr ]
}

pkg_install() {
  if ! is_termux || ! command -v pkg >/dev/null 2>&1; then
    return 1
  fi
  log "正在通过 pkg 安装依赖：$*"
  pkg install -y "$@"
}

find_python() {
  local candidate
  for candidate in python3 python; do
    if command -v "$candidate" >/dev/null 2>&1 &&
      "$candidate" -c 'import sys; raise SystemExit(0 if sys.version_info[0] >= 3 else 1)' >/dev/null 2>&1; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

ensure_runtime() {
  if ! command -v php >/dev/null 2>&1; then
    if is_termux; then
      pkg_install php || die "无法安装 PHP，请手动执行：pkg install php"
    else
      die "缺少 PHP 8.1+，请先安装 php-cli"
    fi
  fi

  if ! find_python >/dev/null 2>&1; then
    if is_termux; then
      pkg_install python || die "无法安装 Python，请手动执行：pkg install python"
    else
      die "缺少 Python 3.9+，请先安装 python3"
    fi
  fi

  PYTHON_BIN="$(find_python)" || die "未找到可用的 Python 3"
  export PYTHON_BIN
  command -v php >/dev/null 2>&1 || die "未找到 PHP"
}

ensure_node() {
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    if is_termux; then
      pkg_install nodejs-lts || pkg_install nodejs || die "无法安装 Node.js，请手动执行：pkg install nodejs-lts"
    else
      die "缺少 Node.js/npm，无法构建前端；请安装 Node.js 20+"
    fi
  fi
}

resolve_config() {
  local key="$1"
  local fallback="$2"
  local current="${!key-}"
  local value=""
  if [ -n "$current" ]; then
    printf '%s' "$current"
    return 0
  fi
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

HEALTH_URL="http://127.0.0.1:$(resolve_config PORT 3000)/api/health"

ensure_env() {
  if [ ! -f "$ROOT/server/.env" ]; then
    [ -f "$ROOT/server/.env.example" ] || die "缺少 server/.env.example，无法创建配置文件"
    cp "$ROOT/server/.env.example" "$ROOT/server/.env"
    chmod 600 "$ROOT/server/.env"
    "$PYTHON_BIN" - "$ROOT/server/.env" <<'PY'
import secrets
import sys
from pathlib import Path

path = Path(sys.argv[1])
text = path.read_text(encoding="utf-8")
text = text.replace(
    "EMAIL_CODE_SECRET=replace-with-a-long-random-value",
    "EMAIL_CODE_SECRET=" + secrets.token_urlsafe(32),
)
path.write_text(text, encoding="utf-8")
PY
    log "已创建 server/.env（已生成随机 EMAIL_CODE_SECRET）"
    warn "请编辑 server/.env 配置 SMTP 和 AI 上游；修改后执行：./run.sh restart"
  else
    chmod 600 "$ROOT/server/.env" 2>/dev/null || true
  fi
}

build_frontend() {
  ensure_node
  if [ ! -d "$ROOT/node_modules" ]; then
    if [ -f "$ROOT/package-lock.json" ]; then
      log "安装前端依赖（npm ci）..."
      npm ci
    else
      log "安装前端依赖（npm install）..."
      npm install
    fi
  fi
  log "构建前端..."
  npm run build
}

ensure_dist() {
  if [ "${FORCE_BUILD:-0}" -eq 1 ] || [ ! -f "$ROOT/dist/index.html" ]; then
    build_frontend
  fi
}

health_ok() {
  "$PYTHON_BIN" - "$HEALTH_URL" <<'PY' >/dev/null 2>&1
import json
import sys
import urllib.request

try:
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(sys.argv[1], timeout=2) as response:
        data = json.load(response)
    raise SystemExit(0 if data.get("ok") is True and data.get("service") == "milearn" else 1)
except SystemExit:
    raise
except Exception:
    raise SystemExit(1)
PY
}

read_pid() {
  local file="$1"
  local pid
  [ -f "$file" ] || return 1
  pid="$(tr -d '[:space:]' <"$file" 2>/dev/null || true)"
  case "$pid" in
    ''|*[!0-9]*) return 1 ;;
  esac
  printf '%s\n' "$pid"
}

pid_alive() {
  local pid="${1:-}"
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

find_service_pids() {
  ps -eo pid=,args= 2>/dev/null | awk -v root="$ROOT" '
    index($0, root "/server/start.sh") ||
    index($0, root "/server/service.py") ||
    index($0, root "/server/router.php") { print $1 }
  ' || true
}

print_urls() {
  local port host lan_ip=""
  port="$(resolve_config PORT 3000)"
  host="$(resolve_config HOST 0.0.0.0)"
  log "本机访问：http://127.0.0.1:${port}"
  if [ "$host" = "0.0.0.0" ] && command -v ip >/dev/null 2>&1; then
    lan_ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }}' || true)"
    if [ -n "$lan_ip" ]; then
      log "局域网访问：http://${lan_ip}:${port}"
    fi
  fi
  log "日志：$LOG_FILE"
}

stop_tunnel() {
  local pid
  if pid="$(read_pid "$TUNNEL_PID_FILE")" && pid_alive "$pid"; then
    log "停止 Cloudflare Tunnel（PID $pid）..."
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 20); do
      pid_alive "$pid" || break
      sleep 0.2
    done
    if pid_alive "$pid"; then
      kill -KILL "$pid" 2>/dev/null || true
    fi
  fi
  rm -f "$TUNNEL_PID_FILE"
}

start_tunnel() {
  local mode="${MILEARN_TUNNEL:-auto}"
  local force_tunnel=0
  case "$mode" in
    0|false|no|off) return 0 ;;
    1|true|yes|on) force_tunnel=1 ;;
  esac

  local bin="${CLOUDFLARED_BIN:-}"
  if [ -z "$bin" ]; then
    bin="$(command -v cloudflared 2>/dev/null || true)"
  fi
  if [ -z "$bin" ]; then
    local candidate_bin
    for candidate_bin in "$HOME/cloudflared/cloudflared" "$ROOT/cloudflared/cloudflared"; do
      if [ -f "$candidate_bin" ] && [ -x "$candidate_bin" ]; then
        bin="$candidate_bin"
        break
      fi
    done
  fi
  if [ -z "$bin" ] || [ ! -f "$bin" ] || [ ! -x "$bin" ]; then
    if [ "$force_tunnel" -eq 1 ]; then
      warn "未找到 cloudflared，跳过 Cloudflare Tunnel"
    fi
    return 0
  fi

  local cfg="${MILEARN_TUNNEL_CONFIG:-}"
  if [ -z "$cfg" ]; then
    local candidate
    for candidate in \
      "$HOME/.cloudflared/config.yml" \
      "$HOME/.cloudflared/config.yaml" \
      "$HOME/cloudflared/config.yml" \
      "$HOME/cloudflared/config.yaml" \
      "$HOME/milearn-deploy/cloudflared/config.yml" \
      "$HOME/milearn-deploy/cloudflared/config.yaml" \
      "$ROOT/cloudflared/config.yml" \
      "$ROOT/cloudflared/config.yaml"; do
      if [ -f "$candidate" ]; then
        cfg="$candidate"
        break
      fi
    done
  fi
  if [ -z "$cfg" ] || [ ! -f "$cfg" ]; then
    if [ "$force_tunnel" -eq 1 ]; then
      warn "未找到 cloudflared 配置文件，跳过 Cloudflare Tunnel"
    fi
    return 0
  fi

  # 默认 auto 只在 Termux 上自动拉起 Tunnel，避免影响普通 Linux 开发环境。
  if [ "$force_tunnel" -eq 0 ] && ! is_termux; then
    return 0
  fi

  local pid
  if pid="$(read_pid "$TUNNEL_PID_FILE")" && pid_alive "$pid"; then
    log "Cloudflare Tunnel 已在运行（PID $pid）"
    return 0
  fi
  rm -f "$TUNNEL_PID_FILE"

  log "启动 Cloudflare Tunnel..."
  nohup "$bin" tunnel --config "$cfg" run >>"$TUNNEL_LOG" 2>&1 </dev/null &
  pid=$!
  printf '%s\n' "$pid" >"$TUNNEL_PID_FILE"
  sleep 1
  if pid_alive "$pid"; then
    log "Cloudflare Tunnel 已启动（PID $pid，日志：$TUNNEL_LOG）"
  else
    rm -f "$TUNNEL_PID_FILE"
    warn "Cloudflare Tunnel 启动失败，请查看日志：$TUNNEL_LOG"
  fi
}

stop_service() {
  local stopped=0 pid pids
  if pid="$(read_pid "$PID_FILE")" && pid_alive "$pid"; then
    log "停止 MiLearn 服务（PID $pid）..."
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 30); do
      pid_alive "$pid" || break
      sleep 0.2
    done
    if pid_alive "$pid"; then
      kill -KILL "$pid" 2>/dev/null || true
    fi
    stopped=1
  fi
  rm -f "$PID_FILE"

  pids="$(find_service_pids)"
  if [ -n "$pids" ]; then
    log "清理残留的 MiLearn 后端进程..."
    # shellcheck disable=SC2086
    kill -TERM $pids 2>/dev/null || true
    sleep 0.5
    pids="$(find_service_pids)"
    if [ -n "$pids" ]; then
      # shellcheck disable=SC2086
      kill -KILL $pids 2>/dev/null || true
    fi
    stopped=1
  fi

  stop_tunnel
  if [ "$stopped" -eq 1 ]; then
    log "已停止"
  else
    log "服务未在运行"
  fi
}

start_background() {
  local pid
  if pid="$(read_pid "$PID_FILE")" && pid_alive "$pid"; then
    if health_ok; then
      log "MiLearn 已在运行（PID $pid）"
      print_urls
      start_tunnel
      return 0
    fi
    warn "已有 MiLearn 进程（PID $pid），但健康检查未通过；请执行：./run.sh restart"
    return 1
  fi
  rm -f "$PID_FILE"

  if health_ok; then
    log "检测到 MiLearn 已在运行（非本脚本启动）"
    print_urls
    start_tunnel
    return 0
  fi

  if is_termux && command -v termux-wake-lock >/dev/null 2>&1; then
    termux-wake-lock >/dev/null 2>&1 || true
  fi
  mkdir -p "$(dirname "$LOG_FILE")" 2>/dev/null || true
  touch "$LOG_FILE" 2>/dev/null || true

  log "启动 MiLearn 服务..."
  nohup bash "$ROOT/server/start.sh" >>"$LOG_FILE" 2>&1 </dev/null &
  pid=$!
  printf '%s\n' "$pid" >"$PID_FILE"

  for _ in $(seq 1 40); do
    if health_ok; then
      log "服务已启动（PID $pid）"
      print_urls
      start_tunnel
      return 0
    fi
    if ! pid_alive "$pid"; then
      rm -f "$PID_FILE"
      warn "服务启动失败，最近日志："
      tail -n 30 "$LOG_FILE" >&2 || true
      return 1
    fi
    sleep 0.5
  done

  warn "服务启动超时，最近日志："
  tail -n 30 "$LOG_FILE" >&2 || true
  return 1
}

show_status() {
  local pid tunnel_pid
  if pid="$(read_pid "$PID_FILE")" && pid_alive "$pid"; then
    log "后端进程：运行中（PID $pid）"
  else
    log "后端进程：未由本脚本记录"
  fi
  if health_ok; then
    log "健康检查：正常（$HEALTH_URL）"
  else
    log "健康检查：失败（$HEALTH_URL）"
  fi
  if tunnel_pid="$(read_pid "$TUNNEL_PID_FILE")" && pid_alive "$tunnel_pid"; then
    log "Cloudflare Tunnel：运行中（PID $tunnel_pid）"
  else
    log "Cloudflare Tunnel：未运行"
  fi
  if health_ok; then
    print_urls
    return 0
  fi
  return 1
}

usage() {
  cat <<'EOF'
MiLearn 一键启动脚本

用法：
  ./run.sh [start|stop|restart|status|logs|foreground|build] [--build]

命令：
  start        启动后端服务（默认命令，后台运行）
  stop         停止后端服务及由本脚本启动的 Cloudflare Tunnel
  restart      重启服务
  status       查看服务健康状态
  logs         实时查看后端日志
  foreground   在前台运行服务（Ctrl+C 停止）
  build        只重新构建前端

选项：
  --build      启动前强制重新构建前端

说明：
  - 在 Termux 上会自动获取 termux-wake-lock，并在缺少 PHP/Python/Node.js 时尝试通过 pkg 安装。
  - 首次运行会自动创建 server/.env；如存在 cloudflared 配置文件，会自动启动 Cloudflare Tunnel。
  - 设置 MILEARN_TUNNEL=0 可关闭 Tunnel 自动启动。
EOF
}

COMMAND="start"
COMMAND_SET=0
FORCE_BUILD=0

for arg in "$@"; do
  case "$arg" in
    start|stop|restart|status|logs|foreground|build)
      if [ "$COMMAND_SET" -eq 1 ] && [ "$COMMAND" != "$arg" ]; then
        die "一次只能指定一个命令：$arg"
      fi
      COMMAND="$arg"
      COMMAND_SET=1
      ;;
    --build)
      FORCE_BUILD=1
      ;;
    -h|--help|help)
      COMMAND="help"
      ;;
    *)
      die "未知参数：$arg（使用 ./run.sh --help 查看用法）"
      ;;
  esac
done

case "$COMMAND" in
  help)
    usage
    exit 0
    ;;
  build)
    build_frontend
    exit 0
    ;;
  stop)
    stop_service
    exit 0
    ;;
  logs)
    if [ ! -f "$LOG_FILE" ]; then
      die "日志文件不存在：$LOG_FILE"
    fi
    exec tail -n 100 -f "$LOG_FILE"
    ;;
esac

ensure_runtime

case "$COMMAND" in
  start)
    ensure_env
    ensure_dist
    start_background
    ;;
  restart)
    ensure_env
    ensure_dist
    stop_service
    start_background
    ;;
  foreground)
    ensure_env
    ensure_dist
    stop_service
    if is_termux && command -v termux-wake-lock >/dev/null 2>&1; then
      termux-wake-lock >/dev/null 2>&1 || true
    fi
    log "前台启动 MiLearn（按 Ctrl+C 停止）..."
    exec bash "$ROOT/server/start.sh"
    ;;
  status)
    show_status
    ;;
esac
