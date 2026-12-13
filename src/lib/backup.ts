import {
  DEFAULT_SETTINGS,
  normalizeLearningMode,
  normalizeVisualTheme,
} from '../constants';
import type {
  ChatMessage,
  Exam,
  KnowledgePoint,
  Material,
  MaterialCategory,
  Settings,
  StudyMistake,
} from '../types';
import { todayISO } from './format';
import { uid } from './format';

export type CloudMaterial = Omit<Material, 'blob'>;

export interface CloudSnapshot {
  app: 'MiLearn';
  version: number;
  settings: Settings;
  exams: Exam[];
  materials: CloudMaterial[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
}

export interface ParsedBackup {
  settings: Settings;
  exams: Exam[];
  materials: CloudMaterial[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
}

interface SnapshotSource {
  settings: Settings;
  exams: Exam[];
  materials: Material[];
  messages: ChatMessage[];
  knowledge: KnowledgePoint[];
  mistakes: StudyMistake[];
}

const MATERIAL_CATEGORY_IDS: MaterialCategory[] = ['paper', 'standard', 'grading', 'study'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object');
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function isoValue(value: unknown, fallback = new Date().toISOString()): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function normalizeExamArray(value: unknown): Exam[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(isRecord(entry) && typeof entry.id === 'string' && typeof entry.name === 'string');
    })
    .map((exam) => ({
      ...(exam as unknown as Exam),
      id: String(exam.id),
      name: String(exam.name),
      date: stringValue(exam.date, todayISO()),
      subjects: isRecord(exam.subjects) ? exam.subjects : {},
      createdAt: isoValue(exam.createdAt),
      updatedAt: isoValue(exam.updatedAt, isoValue(exam.createdAt)),
    }));
}

function normalizeKnowledgeArray(value: unknown): KnowledgePoint[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.title === 'string' &&
          typeof entry.content === 'string' &&
          typeof entry.subjectId === 'string',
      );
    })
    .map((point) => {
      const source =
        point.source === 'photo' || point.source === 'import' || point.source === 'library'
          ? point.source
          : 'manual';
      return {
        ...(point as unknown as KnowledgePoint),
        id: String(point.id),
        title: String(point.title || '未命名知识点'),
        content: String(point.content || ''),
        source,
        createdAt: isoValue(point.createdAt),
        updatedAt: isoValue(point.updatedAt, isoValue(point.createdAt)),
        shared: point.shared === true || undefined,
        sharedAt: typeof point.sharedAt === 'string' ? point.sharedAt : undefined,
        authorName:
          typeof point.authorName === 'string'
            ? point.authorName.trim().slice(0, 120) || undefined
            : undefined,
      };
    });
}

function normalizeMistakeArray(value: unknown): StudyMistake[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) &&
          typeof entry.id === 'string' &&
          typeof entry.question === 'string' &&
          typeof entry.answer === 'string' &&
          typeof entry.subjectId === 'string',
      );
    })
    .map((mistake) => ({
      ...(mistake as unknown as StudyMistake),
      id: String(mistake.id),
      question: String(mistake.question || ''),
      answer: String(mistake.answer || ''),
      source: mistake.source === 'photo' ? 'photo' : 'quiz',
      resolved: Boolean(mistake.resolved),
      createdAt: isoValue(mistake.createdAt),
      updatedAt: isoValue(mistake.updatedAt, isoValue(mistake.createdAt)),
    }));
}

function normalizeMessages(value: unknown): ChatMessage[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) &&
          (entry.role === 'user' || entry.role === 'assistant') &&
          typeof entry.content === 'string',
      );
    })
    .map((message) => ({
      ...(message as unknown as ChatMessage),
      id: typeof message.id === 'string' && message.id ? message.id : uid('msg'),
      role: message.role as 'user' | 'assistant',
      content: String(message.content || ''),
      createdAt: isoValue(message.createdAt),
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function normalizeMaterialMetadata(value: unknown): CloudMaterial[] {
  return asArray(value)
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(
        isRecord(entry) && typeof entry.id === 'string' && typeof entry.name === 'string',
      );
    })
    .map((material) => {
      const category = MATERIAL_CATEGORY_IDS.includes(material.category as MaterialCategory)
        ? (material.category as MaterialCategory)
        : 'study';
      const extractionStatus =
        material.extractionStatus === 'ok' || material.extractionStatus === 'failed'
          ? material.extractionStatus
          : 'none';
      return {
        id: String(material.id),
        name: String(material.name || '未命名资料'),
        mimeType: stringValue(material.mimeType, 'application/octet-stream'),
        size: Number(material.size || 0),
        category,
        examId: typeof material.examId === 'string' ? material.examId : null,
        notes: typeof material.notes === 'string' ? material.notes : undefined,
        createdAt: isoValue(material.createdAt),
        favorite: Boolean(material.favorite),
        text: typeof material.text === 'string' ? material.text : undefined,
        extractionStatus,
      };
    });
}

function normalizeSettings(value: unknown, currentSettings: Settings, exams: Exam[]): Settings {
  const source = isRecord(value) ? value : {};
  const merged = {
    ...DEFAULT_SETTINGS,
    ...source,
    key: 'app' as const,
    // Secrets are intentionally never restored from a backup or cloud snapshot.
    aiApiKey: currentSettings.aiApiKey,
    visualTheme: normalizeVisualTheme(source.visualTheme),
    learningMode: normalizeLearningMode(source.learningMode),
    themeMode: ['system', 'light', 'dark'].includes(String(source.themeMode))
      ? (source.themeMode as Settings['themeMode'])
      : 'system',
  } as Settings;
  if (!exams.some((exam) => exam.id === merged.selectedExamId)) {
    merged.selectedExamId = exams[0]?.id ?? null;
  }
  return merged;
}

/**
 * Validate and normalise the JSON format used by both local export/import and
 * the cloud snapshot. API keys are deliberately excluded from the payload.
 */
export function parseBackupPayload(raw: unknown, currentSettings: Settings): ParsedBackup {
  if (!isRecord(raw) || raw.app !== 'MiLearn') {
    throw new Error('这不是有效的 MiLearn 数据文件');
  }
  const exams = normalizeExamArray(raw.exams);
  const knowledge = normalizeKnowledgeArray(raw.knowledge);
  const mistakes = normalizeMistakeArray(raw.mistakes);
  const messages = normalizeMessages(raw.messages);
  const materials = normalizeMaterialMetadata(raw.materials);
  const settings = normalizeSettings(raw.settings, currentSettings, exams);
  return { settings, exams, materials, messages, knowledge, mistakes };
}

export function buildCloudSnapshot(source: SnapshotSource): CloudSnapshot {
  return {
    app: 'MiLearn',
    version: 3,
    settings: { ...source.settings, aiApiKey: '' },
    exams: source.exams,
    materials: source.materials.map(({ blob: _blob, ...metadata }) => metadata),
    messages: source.messages,
    knowledge: source.knowledge,
    mistakes: source.mistakes,
  };
}

function sortForComparison(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortForComparison);
  if (isRecord(value)) {
    return Object.keys(value)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = sortForComparison(value[key]);
        return result;
      }, {});
  }
  return value;
}

/** Stable JSON key so object property order never causes a false sync conflict. */
export function snapshotKey(value: unknown): string {
  return JSON.stringify(sortForComparison(value));
}

export function hasLocalData(source: Omit<SnapshotSource, 'settings'>): boolean {
  return Boolean(
    source.exams.length ||
      source.materials.length ||
      source.messages.length ||
      source.knowledge.length ||
      source.mistakes.length,
  );
}
