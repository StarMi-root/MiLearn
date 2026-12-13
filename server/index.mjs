#!/usr/bin/env node
/**
 * MiLearn backend
 *
 * Zero-dependency Node.js server:
 * - email/password registration & login (scrypt password hashing)
 * - NetEase SMTP email codes for registration and password reset
 * - globally unique display names (case-insensitive)
 * - HttpOnly cookie sessions stored on the server
 * - per-user JSON snapshot persistence + material binary files
 *   (not encrypted at rest; protect the data directory and back it up)
 * - authenticated AI proxy: the browser never receives the upstream key
 * - serves the built Vite app from dist/
 *
 * Requires Node.js 20+ (global fetch).
 */
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect as netConnect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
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
const LIBRARY_MAX_CONTENT_CHARS = 50_000;
const LIBRARY_MAX_TITLE_CHARS = 200;
const LIBRARY_MIN_CONTENT_CHARS = 40;
const LIBRARY_MAX_ITEMS = 600;
const LIBRARY_SUBJECTS = new Set([
  'chinese',
  'math',
  'english',
  'physics',
  'chemistry',
  'biology',
  'history',
  'geography',
  'politics',
]);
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

const SMTP_HOST = String(process.env.SMTP_HOST || 'smtp.163.com').trim();
const SMTP_PORT = clampNumber(Number(process.env.SMTP_PORT || 465), 1, 65535);
const SMTP_SECURE = !['0', 'false', 'no'].includes(
  String(process.env.SMTP_SECURE ?? (SMTP_PORT === 465 ? '1' : '0')).toLowerCase(),
);
const SMTP_USER = String(process.env.SMTP_USER || '').trim();
const SMTP_PASS = String(process.env.SMTP_PASS || '').trim();
const MAIL_FROM = String(process.env.MAIL_FROM || SMTP_USER).trim();
const EMAIL_CODE_SECRET = process.env.EMAIL_CODE_SECRET || randomBytes(32).toString('hex');
const EMAIL_CODE_TTL_SECONDS = clampNumber(
  Number(process.env.EMAIL_CODE_TTL_SECONDS || 600),
  60,
  3600,
);
const EMAIL_CODE_COOLDOWN_SECONDS = clampNumber(
  Number(process.env.EMAIL_CODE_COOLDOWN_SECONDS || 60),
  10,
  600,
);
const EMAIL_CODE_MAX_ATTEMPTS = clampNumber(
  Number(process.env.EMAIL_CODE_MAX_ATTEMPTS || 5),
  1,
  20,
);
const EMAIL_CONFIGURED = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS && MAIL_FROM);
const emailCodes = new Map();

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
  library: [],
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
        library: Array.isArray(parsed.library) ? parsed.library : [],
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

function normalizeDisplayName(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function displayNameExists(displayName, exceptUserId = null) {
  const normalized = normalizeDisplayName(displayName).toLowerCase();
  if (!normalized) return false;
  return db.users.some(
    (user) =>
      user.id !== exceptUserId &&
      normalizeDisplayName(user.displayName).toLowerCase() === normalized,
  );
}

function validateEmailAddress(value) {
  const email = normalizeEmail(value);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new HttpError(400, '请输入有效的邮箱地址', 'invalid_email');
  }
  return email;
}

function validatePasswordValue(value) {
  const password = String(value || '');
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, '密码长度需要为 8–128 位', 'invalid_password');
  }
  return password;
}

function extractEmailAddress(value) {
  const text = String(value || '').trim();
  const match = /<([^>]+)>/.exec(text);
  // Keep the local-part case for SMTP authentication/envelope compatibility.
  return (match ? match[1] : text).trim();
}

function createSmtpReader(socket) {
  let buffer = '';
  let pending = null;

  const failPending = (error) => {
    if (!pending) return;
    const current = pending;
    pending = null;
    current.reject(error);
  };

  const flush = () => {
    while (pending) {
      const lineEnd = buffer.indexOf('\r\n');
      if (lineEnd < 0) return;
      const line = buffer.slice(0, lineEnd);
      buffer = buffer.slice(lineEnd + 2);
      const match = /^(\d{3})([ -])(.*)$/.exec(line);
      if (!match) {
        failPending(new Error('SMTP 响应格式不正确'));
        return;
      }
      pending.lines.push(line);
      if (match[2] === ' ') {
        const current = pending;
        pending = null;
        current.resolve({ code: Number(match[1]), lines: current.lines });
        return;
      }
    }
  };

  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    flush();
  };
  const onClose = () => failPending(new Error('SMTP 连接已关闭'));
  socket.on('data', onData);
  socket.on('close', onClose);
  socket.on('error', onClose);

  return {
    read() {
      if (pending) return Promise.reject(new Error('SMTP 读取操作重叠'));
      return new Promise((resolve, reject) => {
        pending = { lines: [], resolve, reject };
        flush();
      });
    },
    detach() {
      socket.off('data', onData);
      socket.off('close', onClose);
      socket.off('error', onClose);
    },
  };
}

function openSmtpSocket(host, port, secure) {
  return new Promise((resolve, reject) => {
    const socket = secure
      ? tlsConnect({ host, port, servername: host })
      : netConnect({ host, port });
    const reader = createSmtpReader(socket);
    let settled = false;

    const onTimeout = () => {
      socket.destroy(new Error('SMTP 操作超时'));
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(error);
    };

    socket.setTimeout(20000, onTimeout);
    socket.once('error', fail);
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      if (settled) return;
      settled = true;
      socket.setTimeout(30000, onTimeout);
      socket.removeListener('error', fail);
      resolve({ socket, reader });
    });
  });
}

function upgradeSmtpTls(connection, host) {
  connection.reader.detach();
  const socket = tlsConnect({ socket: connection.socket, servername: host });
  const reader = createSmtpReader(socket);
  socket.setTimeout(30000, () => socket.destroy(new Error('SMTP TLS 握手超时')));
  return new Promise((resolve, reject) => {
    socket.once('secureConnect', () => resolve({ socket, reader }));
    socket.once('error', reject);
  });
}

async function smtpCommand(connection, command, expectedCodes) {
  connection.socket.write(`${command}\r\n`);
  const response = await connection.reader.read();
  if (!expectedCodes.includes(response.code)) {
    throw new Error(`SMTP 命令失败（${response.code}）`);
  }
  return response;
}

function encodeMailHeader(value) {
  return `=?UTF-8?B?${Buffer.from(String(value), 'utf8').toString('base64')}?=`;
}

function buildMimeMessage({ fromAddress, toAddress, subject, text }) {
  const domain = (fromAddress.split('@')[1] || 'milearn.local').replace(/[^A-Za-z0-9.-]/g, '');
  const encodedBody = Buffer.from(String(text), 'utf8').toString('base64');
  const body = encodedBody.match(/.{1,76}/g)?.join('\r\n') || '';
  const headers = [
    `From: ${encodeMailHeader('MiLearn')} <${fromAddress}>`,
    `To: <${toAddress}>`,
    `Subject: ${encodeMailHeader(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@${domain || 'milearn.local'}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

async function sendSmtpMail({ to, subject, text }) {
  if (!EMAIL_CONFIGURED) {
    throw new HttpError(503, '服务器尚未配置发信邮箱', 'email_not_configured');
  }

  const fromAddress = extractEmailAddress(MAIL_FROM);
  const toAddress = extractEmailAddress(to);
  if (!fromAddress || !toAddress) {
    throw new HttpError(500, '发信邮箱配置不正确', 'email_config_invalid');
  }

  let connection = await openSmtpSocket(SMTP_HOST, SMTP_PORT, SMTP_SECURE);
  try {
    const greeting = await connection.reader.read();
    if (greeting.code !== 220) {
      throw new Error(`SMTP 握手失败（${greeting.code}）`);
    }

    await smtpCommand(connection, 'EHLO milearn.local', [250]);

    if (!SMTP_SECURE) {
      await smtpCommand(connection, 'STARTTLS', [220]);
      connection = await upgradeSmtpTls(connection, SMTP_HOST);
      await smtpCommand(connection, 'EHLO milearn.local', [250]);
    }

    await smtpCommand(connection, 'AUTH LOGIN', [334]);
    await smtpCommand(connection, Buffer.from(SMTP_USER, 'utf8').toString('base64'), [334]);
    await smtpCommand(connection, Buffer.from(SMTP_PASS, 'utf8').toString('base64'), [235]);

    await smtpCommand(connection, `MAIL FROM:<${fromAddress}>`, [250]);
    await smtpCommand(connection, `RCPT TO:<${toAddress}>`, [250, 251]);
    await smtpCommand(connection, 'DATA', [354]);

    const message = buildMimeMessage({ fromAddress, toAddress, subject, text });
    connection.socket.write(`${message}\r\n.\r\n`);
    const result = await connection.reader.read();
    if (result.code !== 250) {
      throw new Error(`SMTP 发送失败（${result.code}）`);
    }

    try {
      await smtpCommand(connection, 'QUIT', [221]);
    } catch {
      // The message has already been accepted; QUIT failure is harmless.
    }
  } finally {
    connection.socket.destroy();
  }
}

function emailCodeKey(email, purpose) {
  return `${purpose}:${email}`;
}

function hashEmailCode(email, purpose, code) {
  return createHmac('sha256', EMAIL_CODE_SECRET)
    .update(`${purpose}:${email}:${code}`)
    .digest('hex');
}

function pruneEmailCodes() {
  const now = Date.now();
  for (const [key, entry] of emailCodes) {
    if (!entry || entry.expiresAt <= now) emailCodes.delete(key);
  }
  if (emailCodes.size > 1000) {
    const oldest = [...emailCodes.entries()]
      .sort((a, b) => a[1].sentAt - b[1].sentAt)
      .slice(0, emailCodes.size - 1000);
    for (const [key] of oldest) emailCodes.delete(key);
  }
}

function verifyEmailCode(email, purpose, code) {
  const key = emailCodeKey(email, purpose);
  const entry = emailCodes.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    emailCodes.delete(key);
    throw new HttpError(400, '验证码不正确或已过期', 'invalid_code');
  }
  entry.attempts += 1;
  if (entry.attempts > EMAIL_CODE_MAX_ATTEMPTS) {
    emailCodes.delete(key);
    throw new HttpError(429, '验证码错误次数过多，请重新获取', 'too_many_attempts');
  }
  const expected = Buffer.from(entry.hash, 'hex');
  const actual = Buffer.from(hashEmailCode(email, purpose, code), 'hex');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new HttpError(400, '验证码不正确或已过期', 'invalid_code');
  }
  emailCodes.delete(key);
}

async function sendVerificationEmail(email, purpose, code) {
  const isReset = purpose === 'reset';
  const subject = isReset ? 'MiLearn 密码重置验证码' : 'MiLearn 注册验证码';
  const action = isReset ? '重置密码' : '完成注册';
  const text = [
    `你的 MiLearn 验证码是：${code}`,
    '',
    `请在 ${Math.floor(EMAIL_CODE_TTL_SECONDS / 60)} 分钟内使用它${action}。`,
    '如果不是你本人操作，请忽略这封邮件。',
    '',
    'MiLearn · 云端学习空间',
  ].join('\n');
  await sendSmtpMail({ to: email, subject, text });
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
  const email = validateEmailAddress(body.email);
  const password = validatePasswordValue(body.password);
  const displayName = normalizeDisplayName(body.displayName) || normalizeDisplayName(email.split('@')[0]) || '同学';
  if (displayName.length < 1 || displayName.length > 60) {
    throw new HttpError(400, '昵称长度需要为 1–60 个字符', 'invalid_display_name');
  }
  return { email, password, displayName };
}

async function handleSendEmailCode(req, res) {
  if (!EMAIL_CONFIGURED) {
    sendError(res, 503, '服务器尚未配置发信邮箱，请联系管理员', 'email_not_configured');
    return;
  }
  if (!rateLimit(`email-code:${requestIp(req)}`, 12, 15 * 60 * 1000)) {
    sendError(res, 429, '获取验证码过于频繁，请稍后再试', 'rate_limited');
    return;
  }

  const body = await readJson(req, MAX_SMALL_BYTES);
  const email = validateEmailAddress(body.email);
  const purpose = body.purpose === 'reset' ? 'reset' : body.purpose === 'register' ? 'register' : '';
  if (!purpose) {
    throw new HttpError(400, '验证码用途不正确', 'invalid_email_code_purpose');
  }
  if (purpose === 'register' && !ALLOW_REGISTRATION) {
    sendError(res, 403, '当前服务器未开放注册', 'registration_disabled');
    return;
  }
  if (purpose === 'register' && db.users.some((user) => user.email === email)) {
    sendError(res, 409, '这个邮箱已经注册过了，请直接登录或找回密码', 'email_exists');
    return;
  }
  if (!rateLimit(`email-code-address:${purpose}:${email}`, 5, 15 * 60 * 1000)) {
    sendError(res, 429, '这个邮箱获取验证码过于频繁，请稍后再试', 'rate_limited');
    return;
  }

  pruneEmailCodes();
  const key = emailCodeKey(email, purpose);
  const previous = emailCodes.get(key);
  const cooldownMs = EMAIL_CODE_COOLDOWN_SECONDS * 1000;
  const retryAfterMs = previous ? previous.sentAt + cooldownMs - Date.now() : 0;
  if (retryAfterMs > 0) {
    res.setHeader('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
    sendError(
      res,
      429,
      `请 ${Math.ceil(retryAfterMs / 1000)} 秒后再获取验证码`,
      'code_cooldown',
    );
    return;
  }

  const user = purpose === 'reset' ? db.users.find((entry) => entry.email === email) : null;
  // Do not reveal whether a password-reset address exists. The endpoint still
  // returns the same response, but only sends mail to a real account.
  if (purpose === 'reset' && !user) {
    sendJson(res, 200, {
      ok: true,
      expiresIn: EMAIL_CODE_TTL_SECONDS,
      cooldown: EMAIL_CODE_COOLDOWN_SECONDS,
    });
    return;
  }

  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  emailCodes.set(key, {
    hash: hashEmailCode(email, purpose, code),
    expiresAt: Date.now() + EMAIL_CODE_TTL_SECONDS * 1000,
    sentAt: Date.now(),
    attempts: 0,
  });

  try {
    await sendVerificationEmail(email, purpose, code);
  } catch (error) {
    emailCodes.delete(key);
    if (error instanceof HttpError) {
      sendError(res, error.status, error.message, error.code);
    } else {
      console.error('发送验证码邮件失败：', error instanceof Error ? error.message : error);
      sendError(res, 502, '验证码邮件发送失败，请稍后再试', 'email_send_failed');
    }
    return;
  }

  sendJson(res, 200, {
    ok: true,
    expiresIn: EMAIL_CODE_TTL_SECONDS,
    cooldown: EMAIL_CODE_COOLDOWN_SECONDS,
  });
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
  const body = await readJson(req, MAX_SMALL_BYTES);
  const { email, password, displayName } = validateRegistration(body);
  const code = String(body.code || '').trim();
  if (!/^\d{6}$/.test(code)) {
    sendError(res, 400, '请输入 6 位邮箱验证码', 'invalid_code');
    return;
  }
  if (db.users.some((user) => user.email === email)) {
    sendError(res, 409, '这个邮箱已经注册过了', 'email_exists');
    return;
  }
  if (displayNameExists(displayName)) {
    sendError(res, 409, '这个昵称已经被使用了，请换一个', 'display_name_exists');
    return;
  }
  verifyEmailCode(email, 'register', code);
  const passwordHash = await hashPassword(password);
  if (db.users.some((user) => user.email === email)) {
    sendError(res, 409, '这个邮箱已经注册过了', 'email_exists');
    return;
  }
  if (displayNameExists(displayName)) {
    sendError(res, 409, '这个昵称已经被使用了，请换一个', 'display_name_exists');
    return;
  }
  const user = {
    id: randomUUID(),
    email,
    displayName,
    passwordHash,
    emailVerified: true,
    createdAt: nowIso(),
  };
  db.users.push(user);
  const token = createSession(user.id);
  await persistDb();
  res.setHeader('Set-Cookie', sessionCookie(req, token));
  sendJson(res, 201, { user: publicUser(user) });
}

async function handlePasswordReset(req, res) {
  if (!rateLimit(`password-reset:${requestIp(req)}`, 10, 15 * 60 * 1000)) {
    sendError(res, 429, '重置密码尝试过于频繁，请稍后再试', 'rate_limited');
    return;
  }
  const body = await readJson(req, MAX_SMALL_BYTES);
  const email = validateEmailAddress(body.email);
  const password = validatePasswordValue(body.password);
  const code = String(body.code || '').trim();
  if (!/^\d{6}$/.test(code)) {
    sendError(res, 400, '请输入 6 位邮箱验证码', 'invalid_code');
    return;
  }

  const user = db.users.find((entry) => entry.email === email);
  if (!user) {
    sendError(res, 400, '验证码不正确或已过期', 'invalid_code');
    return;
  }
  verifyEmailCode(email, 'reset', code);

  user.passwordHash = await hashPassword(password);
  user.emailVerified = true;
  // Invalidate every existing session for this account, then sign in the
  // device that completed the reset.
  db.sessions = db.sessions.filter((session) => session.userId !== user.id);
  const token = createSession(user.id);
  await persistDb();
  res.setHeader('Set-Cookie', sessionCookie(req, token));
  sendJson(res, 200, { user: publicUser(user) });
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

function safeLibraryIso(value) {
  const text = String(value || '').trim();
  return text && !Number.isNaN(Date.parse(text)) ? new Date(text).toISOString() : nowIso();
}

function normalizeLibraryTitle(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .toLowerCase()
    .slice(0, LIBRARY_MAX_TITLE_CHARS);
}

function libraryKey(subjectId, title) {
  const normalized = normalizeLibraryTitle(title);
  return normalized ? `${subjectId}:${normalized}` : '';
}

function libraryItemId(subjectId, title) {
  return `lib_${createHash('sha256')
    .update(`${subjectId}\n${normalizeLibraryTitle(title)}`)
    .digest('hex')
    .slice(0, 18)}`;
}

function knowledgeQualityScore(content) {
  let score = 0;
  const length = content.length;
  if (length >= 80) score += 1;
  if (length >= 200) score += 1;
  if (length >= 400) score += 1;
  if (/^#{1,4}\s+\S/m.test(content)) score += 1;
  if (/^\s*(?:[-*]|\d+[.、])\s+\S/m.test(content)) score += 1;
  if (/(易错|公式|定义|条件|自测|例题)/.test(content)) score += 1;
  return score;
}

function sanitizeSharedKnowledge(value) {
  if (!value || typeof value !== 'object' || value.shared !== true) return null;
  const subjectId = String(value.subjectId || '');
  if (!LIBRARY_SUBJECTS.has(subjectId)) return null;
  const title = String(value.title || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIBRARY_MAX_TITLE_CHARS);
  const content = String(value.content || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, LIBRARY_MAX_CONTENT_CHARS);
  if (!title || content.length < LIBRARY_MIN_CONTENT_CHARS) return null;
  const source = ['manual', 'photo', 'import', 'library'].includes(value.source)
    ? value.source
    : 'manual';
  const knowledgeId = /^[A-Za-z0-9_-]{1,120}$/.test(String(value.id || ''))
    ? String(value.id)
    : `shared_${createHash('sha256').update(`${subjectId}\n${title}\n${content}`).digest('hex').slice(0, 18)}`;
  return {
    knowledgeId,
    subjectId,
    title,
    content,
    source,
    updatedAt: safeLibraryIso(value.updatedAt || value.createdAt),
    qualityScore: knowledgeQualityScore(content),
  };
}

function isBetterContribution(candidate, current) {
  if (!current) return true;
  if (candidate.qualityScore !== current.qualityScore) {
    return candidate.qualityScore > current.qualityScore;
  }
  if (candidate.content.length !== current.content.length) {
    return candidate.content.length > current.content.length;
  }
  return candidate.updatedAt > current.updatedAt;
}

function refreshLibraryItem(item) {
  if (!Array.isArray(item.contributions) || !item.contributions.length) return;
  let best = item.contributions[0];
  let updatedAt = best.updatedAt;
  for (const contribution of item.contributions) {
    if (isBetterContribution(contribution, best)) best = contribution;
    if (contribution.updatedAt > updatedAt) updatedAt = contribution.updatedAt;
  }
  item.title = best.title;
  item.content = best.content;
  item.source = best.source;
  item.qualityScore = best.qualityScore;
  item.updatedAt = updatedAt;
  item.createdAt = item.createdAt || best.updatedAt;
}

function libraryAuthorNames(item) {
  const names = [];
  const seen = new Set();
  for (const contribution of item.contributions || []) {
    const user = db.users.find((entry) => entry.id === contribution.userId);
    const name = normalizeDisplayName(user?.displayName || contribution.displayName) || '匿名同学';
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

function publicLibraryItem(item) {
  return {
    id: item.id,
    subjectId: item.subjectId,
    title: item.title,
    content: item.content,
    source: item.source,
    qualityScore: Number(item.qualityScore || 0),
    authors: libraryAuthorNames(item),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function syncLibraryFromSnapshot(user, snapshot) {
  if (!Array.isArray(snapshot.knowledge)) return;
  const incoming = new Map();
  for (const raw of snapshot.knowledge) {
    const point = sanitizeSharedKnowledge(raw);
    if (!point) continue;
    const key = libraryKey(point.subjectId, point.title);
    if (!key) continue;
    const contribution = {
      ...point,
      userId: user.id,
      displayName: user.displayName,
    };
    if (isBetterContribution(contribution, incoming.get(key))) incoming.set(key, contribution);
  }

  for (const item of db.library) {
    if (!Array.isArray(item.contributions)) item.contributions = [];
    item.contributions = item.contributions.filter(
      (contribution) => contribution.userId !== user.id,
    );
  }

  for (const [key, contribution] of incoming) {
    let item = db.library.find((entry) => entry.key === key);
    if (!item) {
      item = {
        id: libraryItemId(contribution.subjectId, contribution.title),
        key,
        subjectId: contribution.subjectId,
        title: contribution.title,
        content: contribution.content,
        source: contribution.source,
        qualityScore: contribution.qualityScore,
        contributions: [],
        createdAt: nowIso(),
        updatedAt: contribution.updatedAt,
      };
      db.library.push(item);
    }
    item.contributions.push(contribution);
    refreshLibraryItem(item);
  }

  db.library = db.library.filter(
    (item) => Array.isArray(item.contributions) && item.contributions.length > 0,
  );
  if (db.library.length > LIBRARY_MAX_ITEMS) {
    db.library.sort((a, b) => {
      if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
    db.library = db.library.slice(0, LIBRARY_MAX_ITEMS);
  }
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

async function handleListLibrary(req, res, url) {
  const subject = String(url.searchParams.get('subject') || '').trim();
  if (subject && !LIBRARY_SUBJECTS.has(subject)) {
    sendError(res, 400, '学科筛选不正确', 'invalid_subject');
    return;
  }
  const query = String(url.searchParams.get('q') || '').trim().toLowerCase();
  const limit = clampNumber(Number(url.searchParams.get('limit') || 500), 1, LIBRARY_MAX_ITEMS);
  let items = db.library
    .map(publicLibraryItem)
    .filter((item) => {
      if (subject && item.subjectId !== subject) return false;
      if (!query) return true;
      return `${item.title}\n${item.content}\n${item.authors.join('\n')}`
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) => {
      if (b.qualityScore !== a.qualityScore) return b.qualityScore - a.qualityScore;
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
  const total = items.length;
  items = items.slice(0, limit);
  sendJson(res, 200, { items, total });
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
  try {
    syncLibraryFromSnapshot(user, snapshot);
  } catch (error) {
    console.error('同步精选知识库失败：', error);
  }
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

async function routeApi(req, res, pathname, url) {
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
      emailConfigured: EMAIL_CONFIGURED,
      aiConfigured: Boolean(AI_UPSTREAM_URL),
      libraryCount: db.library.length,
      time: nowIso(),
    });
    return;
  }

  if (pathname === '/api/auth/email-code' && req.method === 'POST') {
    await handleSendEmailCode(req, res);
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
  if (pathname === '/api/auth/password-reset' && req.method === 'POST') {
    await handlePasswordReset(req, res);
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

  if (pathname === '/api/library' && req.method === 'GET') {
    await handleListLibrary(req, res, url);
    return;
  }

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
      await routeApi(req, res, pathname, url);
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
    console.log(`Email codes: ${EMAIL_CONFIGURED ? `configured (${SMTP_HOST}:${SMTP_PORT})` : 'not configured'}`);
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
