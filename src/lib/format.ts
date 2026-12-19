export function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function todayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

import { getLanguage } from './i18n';

export function localeTag(): string {
  return getLanguage() === 'en' ? 'en-US' : 'zh-CN';
}

export function formatDate(value: string | Date, withYear = true): string {
  const date = typeof value === 'string' ? new Date(`${value.slice(0, 10)}T00:00:00`) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  const options: Intl.DateTimeFormatOptions = withYear
    ? { year: 'numeric', month: 'long', day: 'numeric' }
    : { month: 'long', day: 'numeric' };
  return new Intl.DateTimeFormat(localeTag(), options).format(date);
}

export function formatShortDate(value: string): string {
  if (!value) return '';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(localeTag(), {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function daysAgo(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((start.getTime() - date.getTime()) / 86_400_000);
  const en = getLanguage() === 'en';
  if (diff === 0) return en ? 'Today' : '今天';
  if (diff === 1) return en ? 'Yesterday' : '昨天';
  if (diff > 1 && diff < 30) return en ? `${diff} days ago` : `${diff} 天前`;
  if (diff < 0) return formatDate(value, false);
  return formatDate(value, false);
}

export function greetingForNow(lang?: 'zh' | 'en'): string {
  const en = (lang ?? getLanguage()) === 'en';
  const hour = new Date().getHours();
  if (hour < 5) return en ? 'Still up late' : '夜深了';
  if (hour < 11) return en ? 'Good morning' : '早上好';
  if (hour < 13) return en ? 'Good noon' : '中午好';
  if (hour < 18) return en ? 'Good afternoon' : '下午好';
  return en ? 'Good evening' : '晚上好';
}

export function todayLabel(): string {
  return new Intl.DateTimeFormat(localeTag(), {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date());
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function num(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

export function signed(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

export function percent(rate: number | null | undefined, digits = 0): string {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return '—';
  return `${(rate * 100).toFixed(digits)}%`;
}

export function ratio(score: number, full: number): number {
  if (!full || full <= 0) return 0;
  return score / full;
}

export function parseHash(hash: string): { route: string; id?: string } {
  const clean = hash.replace(/^#\/?/, '');
  const [name, id] = clean.split('/');
  return { route: name || 'home', id };
}

export function initials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'M';
  if (/^[\u4e00-\u9fa5]/.test(trimmed)) return trimmed.slice(-2);
  return trimmed
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
