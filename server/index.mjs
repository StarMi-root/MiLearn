#!/usr/bin/env node
/**
 * MiLearn backend
 *
 * Zero-dependency Node.js server:
 * - email/password registration & login (scrypt password hashing)
 * - HttpOnly cookie sessions stored on the server
 * - per-user JSON snapshot persistence + material binary files
 *   (not encrypted at rest; protect the data directory and back it up)
 * - authenticated AI proxy: the browser never receives the upstream key
 * - serves the built Vite app from dist/
 *
 * Requires Node.js 20+ (global fetch).
 */
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const scrypt = promisify(scryptCallback);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

loadEnvFile(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'milearn.json');
const FILES_DIR = path.join(DATA_DIR, 'files');
const DIST_DIR = path.resolve(process.env.DIST_DIR || path.join(ROOT_DIR, 'dist'));
const SESSION_DAYS = clampNumber(Number(process.env.SESSION_DAYS || 30), 1, 365);
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const MAX_JSON_BYTES = 32 * 1024 * 1024;
const MAX_AI_BYTES = 24 * 1024 * 1024;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_SMALL_BYTES = 64 * 1024;
const ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION !== '0';
const COOKIE_NAME = 'milearn_session';
const COOKIE_SECURE_MODE = (process.env.COOKIE_SECURE || 'auto').toLowerCase();
const COOKIE_SAMESITE = normalizeSameSite(process.env.COOKIE_SAMESITE || 'lax');
const CORS_ORIGINS = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

const AI_UPSTREAM_URL = process.env.AI_UPSTREAM_URL || 'https://project-ai.cc.cd';
const AI_MODEL = process.env.AI_MODEL || 'agnes-3.0-flash';
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_SECRET_HEADER = process.env.AI_SECRET_HEADER || 'X-MiLearn-Secret';
const AI_SECRET_VALUE = process.env.AI_SECRET_VALUE ?? 'milearn-secret-2024';
const AI_TIMEOUT_MS = clampNumber(Number(process.env.AI_TIMEOUT_MS || 120000), 5000, 300000);

const MIME_TYPES = new Map(
  Object.entries({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.txt': 'text/plain; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
  }),
);

let db = {
  version: 1,
  users: [],
  sessions: [],
  data: {},
};

let writeQueue = Promise.resolve();
let cleanupTimer = null;

class HttpError extends Error {
  constructor(status, message, code = 'request_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function loadEnvFile(file) {
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizeSameSite(value) {
  const normalized = String(value).toLowerCase();
  return normalized === 'strict' || normalized === 'none' ? normalized : 'lax';
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    createdAt: user.createdAt,
  };
}

async function loadDb() {
  await mkdir(DATA_DIR, { recursive: true });
  await mkdir(FILES_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await readFile(DB_FILE, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      db = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        data: parsed.data && typeof parsed.data === 'object' ? parsed.data : {},
      };
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      console.error('无法读取数据库文件，将使用空数据库：', error);
    }
  }
  cleanupExpiredSessions(false);
}

function persistDb() {
  const serialized = JSON.stringify(db);
  const run = async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const temp = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temp, serialized, { encoding: 'utf8', mode: 0o600 });
    await rename(temp, DB_FILE);
  };
  writeQueue = writeQueue.then(run, run);
  return writeQueue;
}

function cleanupExpiredSessions(shouldPersist = true) {
  const before = db.sessions.length;
  const now = Date.now();
  db.sessions = db.sessions.filter((session) => Number(session.expiresAt) > now);
  if (before !== db.sessions.length && shouldPersist) void persistDb();
}

function requestIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

const rateBuckets = new Map();

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (rateBuckets.size > 5000) {
    for (const [bucketKey, value] of rateBuckets) {
      if (value.resetAt <= now) rateBuckets.delete(bucketKey);
    }
  }
  return bucket.count <= limit;
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) cookies[key] = value;
  }
  return cookies;
}

function wantsSecureCookie(req) {
  if (COOKIE_SECURE_MODE === '1' || COOKIE_SECURE_MODE === 'true') return true;
  if (COOKIE_SECURE_MODE === '0' || COOKIE_SECURE_MODE === 'false') return false;
  return (
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' ||
    Boolean(req.socket.encrypted)
  );
}

function sessionCookie(req, token, clear = false) {
  const secure = wantsSecureCookie(req) || COOKIE_SAMESITE === 'none';
  const pieces = [
    `${COOKIE_NAME}=${clear ? '' : token}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${COOKIE_SAMESITE === 'lax' ? 'Lax' : COOKIE_SAMESITE === 'strict' ? 'Strict' : 'None'}`,
    clear ? 'Max-Age=0' : `Max-Age=${Math.floor(SESSION_MS / 1000)}`,
  ];
  if (clear) pieces.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  if (secure) pieces.push('Secure');
  return pieces.join('; ');
}

function allowedCorsOrigin(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return null;
  if (CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin)) return origin;
  return null;
}

function applyCors(req, res) {
  const origin = allowedCorsOrigin(req);
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  return origin;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendError(res, status, message, code = 'request_error') {
  sendJson(res, status, { error: { message, code } });
}

async function readRequestBody(req, limit, raw = false) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > limit) throw new HttpError(413, '请求内容过大', 'payload_too_large');
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw new HttpError(413, '请求内容过大', 'payload_too_large');
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  if (raw) return buffer;
  if (!buffer.length) return {};
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new HttpError(400, '请求 JSON 格式不正确', 'invalid_json');
  }
}

async function readJson(req, limit = MAX_JSON_BYTES) {
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    throw new HttpError(415, '请使用 JSON 提交请求', 'unsupported_media_type');
  }
  return readRequestBody(req, limit, false);
}

function getSessionUser(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const session = db.sessions.find((entry) => entry.tokenHash === tokenHash);
  if (!session) return null;
  if (Number(session.expiresAt) <= Date.now()) {
    db.sessions = db.sessions.filter((entry) => entry !== session);
    void persistDb();
    return null;
  }
  const user = db.users.find((entry) => entry.id === session.userId);
  if (!user) return null;
  return { user, session, tokenHash };
}

function requireUser(req, res) {
  const auth = getSessionUser(req);
  if (!auth) {
    sendError(res, 401, '请先登录后再继续', 'unauthorized');
    return null;
  }
  return auth.user;
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

async function verifyPassword(password, stored) {
  const [algorithm, salt, hash] = String(stored || '').split('$');
  if (algorithm !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const derived = Buffer.from(await scrypt(password, salt, expected.length));
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

function createSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const now = Date.now();
  db.sessions = db.sessions.filter((session) => Number(session.expiresAt) > now);
  db.sessions.push({
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_MS,
  });
  return token;
}

function validateRegistration(body) {
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const displayName = String(body.displayName || '').trim() || email.split('@')[0] || '同学';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, '请输入有效的邮箱地址', 'invalid_email');
  }
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, '密码长度需要为 8–128 位', 'invalid_password');
  }
  if (displayName.length < 1 || displayName.length > 60) {
    throw new HttpError(400, '昵称长度需要为 1–60 个字符', 'invalid_display_name');
  }
  return { email, password, displayName };
}

async function handleRegister(req, res) {
  if (!ALLOW_REGISTRATION) {
    sendError(res, 403, '当前服务器未开放注册', 'registration_disabled');
    return;
  }
  if (!rateLimit(`register:${requestIp(req)}`, 8, 15 * 60 * 1000)) {
    sendError(res, 429, '注册尝试过于频繁，请稍后再试', 'rate_limited');
    return;
  }
  const { email, password, displayName } = validateRegistration(await readJson(req, MAX_SMALL_BYTES));
  if (db.users.some((user) => user.email === email)) {
    sendError(res, 409, '这个邮箱已经注册过了', 'email_exists');
    return;
  }
  const passwordHash = await hashPassword(password);
  if (db.users.some((user) => user.email === email)) {
    sendError(res, 409, '这个邮箱已经注册过了', 'email_exists');
    return;
  }
  const user = {
    id: randomUUID(),
    email,
    displayName,
    passwordHash,
    createdAt: nowIso(),
  };
  db.users.push(user);
  const token = createSession(user.id);
  await persistDb();
  res.setHeader('Set-Cookie', sessionCookie(req, token));
  sendJson(res, 201, { user: publicUser(user) });
}

async function handleLogin(req, res) {
  if (!rateLimit(`login:${requestIp(req)}`, 15, 15 * 60 * 1000)) {
    sendError(res, 429, '登录尝试过于频繁，请稍后再试', 'rate_limited');
    return;
  }
  const body = await readJson(req, MAX_SMALL_BYTES);
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  const user = db.users.find((entry) => entry.email === email);
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) {
    sendError(res, 401, '邮箱或密码不正确', 'invalid_credentials');
    return;
  }
  const token = createSession(user.id);
  await persistDb();
  res.setHeader('Set-Cookie', sessionCookie(req, token));
  sendJson(res, 200, { user: publicUser(user) });
}

async function handleLogout(req, res) {
  const token = parseCookies(req)[COOKIE_NAME];
  if (token) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    db.sessions = db.sessions.filter((session) => session.tokenHash !== tokenHash);
    await persistDb();
  }
  res.setHeader('Set-Cookie', sessionCookie(req, '', true));
  sendJson(res, 200, { ok: true });
}

function getUserData(userId) {
  return db.data[userId] || null;
}

function dataIds(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.materials)) return new Set();
  return new Set(
    snapshot.materials
      .map((material) => (material && typeof material.id === 'string' ? material.id : ''))
      .filter((id) => /^[A-Za-z0-9_-]{1,120}$/.test(id)),
  );
}

async function pruneUserFiles(userId, keepIds) {
  const directory = path.join(FILES_DIR, userId);
  let entries = [];
  try {
    entries = await readdir(directory);
  } catch {
    return;
  }
  for (const file of entries) {
    if (!keepIds.has(file)) {
      try {
        await unlink(path.join(directory, file));
      } catch (error) {
        console.error('删除云端资料文件失败：', file, error);
      }
    }
  }
}

async function handleGetData(req, res, user) {
  const record = getUserData(user.id);
  sendJson(res, 200, {
    snapshot: record?.snapshot ?? null,
    revision: record?.revision ?? 0,
    updatedAt: record?.updatedAt ?? null,
  });
}

async function handlePutData(req, res, user) {
  const body = await readJson(req, MAX_JSON_BYTES);
  const snapshot = body?.snapshot;
  if (!snapshot || typeof snapshot !== 'object' || snapshot.app !== 'MiLearn') {
    sendError(res, 400, '云端数据格式不正确', 'invalid_snapshot');
    return;
  }
  if (snapshot.materials != null && !Array.isArray(snapshot.materials)) {
    sendError(res, 400, '资料列表格式不正确', 'invalid_snapshot');
    return;
  }
  const previous = getUserData(user.id);
  const record = {
    snapshot,
    revision: (previous?.revision || 0) + 1,
    updatedAt: nowIso(),
  };
  db.data[user.id] = record;
  await persistDb();
  await pruneUserFiles(user.id, dataIds(snapshot)).catch((error) =>
    console.error('清理云端资料文件失败：', error),
  );
  sendJson(res, 200, { revision: record.revision, updatedAt: record.updatedAt });
}

function safeMaterialId(value) {
  return /^[A-Za-z0-9_-]{1,120}$/.test(String(value || ''));
}

async function handleListFiles(req, res, user) {
  const directory = path.join(FILES_DIR, user.id);
  let entries = [];
  try {
    entries = await readdir(directory);
  } catch {
    entries = [];
  }
  const files = [];
  for (const file of entries) {
    if (!safeMaterialId(file)) continue;
    try {
      const info = await stat(path.join(directory, file));
      files.push({ id: file, size: info.size, updatedAt: info.mtime.toISOString() });
    } catch {
      // Ignore files that disappear during the listing.
    }
  }
  sendJson(res, 200, { files });
}

async function handlePutFile(req, res, user, materialId) {
  if (!safeMaterialId(materialId)) {
    sendError(res, 400, '资料 ID 不正确', 'invalid_file_id');
    return;
  }
  const buffer = await readRequestBody(req, MAX_FILE_BYTES + 1, true);
  if (buffer.length > MAX_FILE_BYTES) {
    sendError(res, 413, '单个资料文件不能超过 30 MB', 'file_too_large');
    return;
  }
  const directory = path.join(FILES_DIR, user.id);
  await mkdir(directory, { recursive: true });
  const target = path.join(directory, materialId);
  const temp = `${target}.upload-${process.pid}-${Date.now()}`;
  await writeFile(temp, buffer, { mode: 0o600 });
  await rename(temp, target);
  sendJson(res, 200, { id: materialId, size: buffer.length, updatedAt: nowIso() });
}

async function handleGetFile(req, res, user, materialId) {
  if (!safeMaterialId(materialId)) {
    sendError(res, 400, '资料 ID 不正确', 'invalid_file_id');
    return;
  }
  const target = path.join(FILES_DIR, user.id, materialId);
  let info;
  try {
    info = await stat(target);
  } catch {
    sendError(res, 404, '云端资料文件不存在', 'file_not_found');
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(target).pipe(res);
}

async function handleDeleteFile(req, res, user, materialId) {
  if (!safeMaterialId(materialId)) {
    sendError(res, 400, '资料 ID 不正确', 'invalid_file_id');
    return;
  }
  await rm(path.join(FILES_DIR, user.id, materialId), { force: true });
  sendJson(res, 200, { ok: true });
}

function extractUpstreamError(text) {
  try {
    const parsed = JSON.parse(text);
    if (parsed?.error?.message) return String(parsed.error.message);
    if (typeof parsed?.message === 'string') return parsed.message;
  } catch {
    // Not JSON.
  }
  return String(text || '').slice(0, 500);
}

async function handleAi(req, res, user) {
  if (!rateLimit(`ai:${user.id}`, 40, 60 * 1000)) {
    sendError(res, 429, 'AI 请求过于频繁，请稍后再试', 'rate_limited');
    return;
  }
  if (!AI_UPSTREAM_URL) {
    sendError(res, 503, '服务器尚未配置 AI 上游地址', 'ai_not_configured');
    return;
  }
  const body = await readJson(req, MAX_AI_BYTES);
  if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 100) {
    sendError(res, 400, 'AI 消息格式不正确', 'invalid_messages');
    return;
  }
  for (const message of body.messages) {
    if (
      !message ||
      typeof message !== 'object' ||
      !['system', 'user', 'assistant'].includes(message.role) ||
      (typeof message.content !== 'string' && !Array.isArray(message.content))
    ) {
      sendError(res, 400, 'AI 消息格式不正确', 'invalid_messages');
      return;
    }
  }

  const upstreamBody = {
    model: AI_MODEL || body.model || 'agnes-3.0-flash',
    messages: body.messages,
    temperature: clampNumber(Number(body.temperature ?? 0.6), 0, 2),
    max_tokens: Math.round(clampNumber(Number(body.max_tokens ?? 1400), 1, 4096)),
    stream: false,
  };
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'MiLearn/1.0 backend',
  };
  if (AI_API_KEY) headers.Authorization = `Bearer ${AI_API_KEY}`;
  if (AI_SECRET_HEADER && AI_SECRET_VALUE) headers[AI_SECRET_HEADER] = AI_SECRET_VALUE;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const upstream = await fetch(AI_UPSTREAM_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(upstreamBody),
      signal: controller.signal,
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      const message = extractUpstreamError(text);
      console.error(`AI 上游返回 ${upstream.status}:`, message);
      sendJson(res, upstream.status >= 400 ? upstream.status : 502, {
        error: {
          message: message || 'AI 上游请求失败',
          code: 'ai_upstream_error',
        },
      });
      return;
    }
    res.writeHead(200, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(text);
  } catch (error) {
    if (error?.name === 'AbortError') {
      sendError(res, 504, 'AI 请求超时，请稍后再试', 'ai_timeout');
      return;
    }
    console.error('AI 代理请求失败：', error);
    sendError(res, 502, '无法连接 AI 服务，请检查后端网络', 'ai_network_error');
  } finally {
    clearTimeout(timeout);
  }
}

function resolveStaticPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, '');
  const target = path.resolve(DIST_DIR, relative || 'index.html');
  if (target !== DIST_DIR && !target.startsWith(`${DIST_DIR}${path.sep}`)) return null;
  return target;
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, '请求方法不支持', 'method_not_allowed');
    return;
  }
  let target = resolveStaticPath(pathname);
  if (!target) {
    sendError(res, 400, '路径不正确', 'invalid_path');
    return;
  }
  let info = null;
  try {
    info = await stat(target);
  } catch {
    info = null;
  }
  if (!info?.isFile()) {
    const looksLikeAsset = path.extname(pathname) !== '';
    if (looksLikeAsset) {
      sendError(res, 404, '文件不存在', 'not_found');
      return;
    }
    target = path.join(DIST_DIR, 'index.html');
    try {
      info = await stat(target);
    } catch {
      sendJson(res, 503, {
        error: {
          message: '前端尚未构建，请先在项目根目录运行 npm run build',
          code: 'frontend_not_built',
        },
      });
      return;
    }
  }
  const extension = path.extname(target).toLowerCase();
  const isHashedAsset = pathname.startsWith('/assets/');
  res.writeHead(200, {
    'Content-Type': MIME_TYPES.get(extension) || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(target).pipe(res);
}

async function routeApi(req, res, pathname) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '600',
    });
    res.end();
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      service: 'milearn',
      version: 1,
      registration: ALLOW_REGISTRATION,
      aiConfigured: Boolean(AI_UPSTREAM_URL),
      time: nowIso(),
    });
    return;
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    await handleRegister(req, res);
    return;
  }
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    await handleLogin(req, res);
    return;
  }
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    await handleLogout(req, res);
    return;
  }
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const auth = getSessionUser(req);
    sendJson(res, 200, { user: auth ? publicUser(auth.user) : null });
    return;
  }

  const user = requireUser(req, res);
  if (!user) return;

  if (pathname === '/api/data') {
    if (req.method === 'GET') {
      await handleGetData(req, res, user);
      return;
    }
    if (req.method === 'PUT') {
      await handlePutData(req, res, user);
      return;
    }
    sendError(res, 405, '请求方法不支持', 'method_not_allowed');
    return;
  }

  if (pathname === '/api/files') {
    if (req.method === 'GET') {
      await handleListFiles(req, res, user);
      return;
    }
    sendError(res, 405, '请求方法不支持', 'method_not_allowed');
    return;
  }

  const fileMatch = /^\/api\/files\/([^/]+)$/.exec(pathname);
  if (fileMatch) {
    const materialId = decodeURIComponent(fileMatch[1]);
    if (req.method === 'GET') {
      await handleGetFile(req, res, user, materialId);
      return;
    }
    if (req.method === 'PUT') {
      await handlePutFile(req, res, user, materialId);
      return;
    }
    if (req.method === 'DELETE') {
      await handleDeleteFile(req, res, user, materialId);
      return;
    }
    sendError(res, 405, '请求方法不支持', 'method_not_allowed');
    return;
  }

  if (
    (pathname === '/api/ai/chat' || pathname === '/api/ai/chat/completions') &&
    req.method === 'POST'
  ) {
    await handleAi(req, res, user);
    return;
  }

  sendError(res, 404, '接口不存在', 'not_found');
}

const server = createServer(async (req, res) => {
  applyCors(req, res);
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;
  try {
    if (pathname.startsWith('/api/')) {
      await routeApi(req, res, pathname);
      return;
    }
    await serveStatic(req, res, pathname);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (error instanceof HttpError) {
      sendError(res, error.status, error.message, error.code);
      return;
    }
    console.error('请求处理失败：', error);
    sendError(res, 500, '服务器内部错误', 'internal_error');
  }
});

async function start() {
  await loadDb();
  cleanupTimer = setInterval(() => cleanupExpiredSessions(true), 60 * 60 * 1000);
  cleanupTimer.unref?.();
  server.listen(PORT, HOST, () => {
    console.log(`MiLearn backend listening on http://${HOST}:${PORT}`);
    console.log(`Data: ${DB_FILE}`);
    console.log(`Serving frontend: ${DIST_DIR}`);
    console.log(`Registration: ${ALLOW_REGISTRATION ? 'enabled' : 'disabled'}`);
    if (CORS_ORIGINS.length) console.log(`CORS origins: ${CORS_ORIGINS.join(', ')}`);
  });
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n收到 ${signal}，正在关闭 MiLearn backend…`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

start().catch((error) => {
  console.error('MiLearn backend 启动失败：', error);
  process.exit(1);
});
