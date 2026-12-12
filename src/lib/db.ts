import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ChatMessage,
  Exam,
  KnowledgePoint,
  Material,
  Settings,
  StudyMistake,
} from '../types';

interface MiLearnDB extends DBSchema {
  exams: {
    key: string;
    value: Exam;
    indexes: { 'by-date': string };
  };
  materials: {
    key: string;
    value: Material;
    indexes: { 'by-date': string; 'by-category': string };
  };
  messages: {
    key: string;
    value: ChatMessage;
    indexes: { 'by-created': string };
  };
  knowledge: {
    key: string;
    value: KnowledgePoint;
    indexes: { 'by-subject': string; 'by-updated': string };
  };
  mistakes: {
    key: string;
    value: StudyMistake;
    indexes: { 'by-created': string; 'by-subject': string };
  };
  settings: {
    key: string;
    value: Settings;
  };
  meta: {
    key: string;
    value: { key: string; userId?: string };
  };
}

let dbPromise: Promise<IDBPDatabase<MiLearnDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MiLearnDB>('mileen-db', 3, {
      upgrade(db, oldVersion) {
        if (!db.objectStoreNames.contains('exams')) {
          const store = db.createObjectStore('exams', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('materials')) {
          const store = db.createObjectStore('materials', { keyPath: 'id' });
          store.createIndex('by-date', 'createdAt');
          store.createIndex('by-category', 'category');
        }
        if (!db.objectStoreNames.contains('messages')) {
          const store = db.createObjectStore('messages', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
        }
        if (oldVersion < 2) {
          if (!db.objectStoreNames.contains('knowledge')) {
            const store = db.createObjectStore('knowledge', { keyPath: 'id' });
            store.createIndex('by-subject', 'subjectId');
            store.createIndex('by-updated', 'updatedAt');
          }
          if (!db.objectStoreNames.contains('mistakes')) {
            const store = db.createObjectStore('mistakes', { keyPath: 'id' });
            store.createIndex('by-created', 'createdAt');
            store.createIndex('by-subject', 'subjectId');
          }
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function loadExams(): Promise<Exam[]> {
  const db = await getDb();
  const exams = await db.getAll('exams');
  return exams.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

export async function saveExam(exam: Exam): Promise<void> {
  const db = await getDb();
  await db.put('exams', exam);
}

export async function removeExam(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('exams', id);
  const materials = await db.getAll('materials');
  for (const material of materials) {
    if (material.examId === id) {
      await db.put('materials', { ...material, examId: null });
    }
  }
}

export async function loadMaterials(): Promise<Material[]> {
  const db = await getDb();
  const materials = await db.getAll('materials');
  return materials.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveMaterial(material: Material): Promise<void> {
  const db = await getDb();
  await db.put('materials', material);
}

export async function removeMaterial(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('materials', id);
}

export async function loadMessages(): Promise<ChatMessage[]> {
  const db = await getDb();
  const messages = await db.getAll('messages');
  return messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveMessage(message: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.put('messages', message);
}

export async function removeMessage(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('messages', id);
}

export async function clearMessages(): Promise<void> {
  const db = await getDb();
  await db.clear('messages');
}

export async function loadKnowledge(): Promise<KnowledgePoint[]> {
  const db = await getDb();
  const points = await db.getAll('knowledge');
  return points.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveKnowledgePoint(point: KnowledgePoint): Promise<void> {
  const db = await getDb();
  await db.put('knowledge', point);
}

export async function removeKnowledgePoint(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('knowledge', id);
}

export async function loadMistakes(): Promise<StudyMistake[]> {
  const db = await getDb();
  const mistakes = await db.getAll('mistakes');
  return mistakes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveMistake(mistake: StudyMistake): Promise<void> {
  const db = await getDb();
  await db.put('mistakes', mistake);
}

export async function removeMistake(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('mistakes', id);
}

export async function clearResolvedMistakes(): Promise<void> {
  const db = await getDb();
  const mistakes = await db.getAll('mistakes');
  const tx = db.transaction('mistakes', 'readwrite');
  for (const mistake of mistakes) {
    if (mistake.resolved) await tx.store.delete(mistake.id);
  }
  await tx.done;
}

export async function loadSettings(): Promise<Settings | null> {
  const db = await getDb();
  const settings = await db.get('settings', 'app');
  return settings ?? null;
}

export async function saveSettings(settings: Settings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings);
}

/** Remember which account owns the local cache so another account can't inherit it. */
export async function loadLocalOwner(): Promise<string | null> {
  const db = await getDb();
  const record = await db.get('meta', 'local-owner');
  return typeof record?.userId === 'string' ? record.userId : null;
}

export async function saveLocalOwner(userId: string): Promise<void> {
  const db = await getDb();
  await db.put('meta', { key: 'local-owner', userId });
}

export async function clearAllData(): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('exams'),
    db.clear('materials'),
    db.clear('messages'),
    db.clear('knowledge'),
    db.clear('mistakes'),
    db.clear('settings'),
  ]);
}

export async function replaceBackup(
  exams: Exam[],
  messages: ChatMessage[],
  settings: Settings,
  knowledge: KnowledgePoint[],
  mistakes: StudyMistake[],
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    ['exams', 'messages', 'knowledge', 'mistakes', 'settings'],
    'readwrite',
  );
  const examStore = tx.objectStore('exams');
  const messageStore = tx.objectStore('messages');
  const knowledgeStore = tx.objectStore('knowledge');
  const mistakeStore = tx.objectStore('mistakes');
  const settingsStore = tx.objectStore('settings');
  await examStore.clear();
  await messageStore.clear();
  await knowledgeStore.clear();
  await mistakeStore.clear();
  await settingsStore.clear();
  for (const exam of exams) await examStore.put(exam);
  for (const message of messages) await messageStore.put(message);
  for (const point of knowledge) await knowledgeStore.put(point);
  for (const mistake of mistakes) await mistakeStore.put(mistake);
  await settingsStore.put(settings);
  await tx.done;
}

/** Replace every local store with an authoritative cloud snapshot. */
export async function replaceCloudData(
  exams: Exam[],
  materials: Material[],
  messages: ChatMessage[],
  settings: Settings,
  knowledge: KnowledgePoint[],
  mistakes: StudyMistake[],
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    ['exams', 'materials', 'messages', 'knowledge', 'mistakes', 'settings'],
    'readwrite',
  );
  const examStore = tx.objectStore('exams');
  const materialStore = tx.objectStore('materials');
  const messageStore = tx.objectStore('messages');
  const knowledgeStore = tx.objectStore('knowledge');
  const mistakeStore = tx.objectStore('mistakes');
  const settingsStore = tx.objectStore('settings');
  await examStore.clear();
  await materialStore.clear();
  await messageStore.clear();
  await knowledgeStore.clear();
  await mistakeStore.clear();
  await settingsStore.clear();
  for (const exam of exams) await examStore.put(exam);
  for (const material of materials) await materialStore.put(material);
  for (const message of messages) await messageStore.put(message);
  for (const point of knowledge) await knowledgeStore.put(point);
  for (const mistake of mistakes) await mistakeStore.put(mistake);
  await settingsStore.put(settings);
  await tx.done;
}

export async function estimateStorage(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false };
  const estimate = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
}
