import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ChatMessage, Exam, Material, Settings } from '../types';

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
  settings: {
    key: string;
    value: Settings;
  };
}

let dbPromise: Promise<IDBPDatabase<MiLearnDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MiLearnDB>('mileen-db', 1, {
      upgrade(db) {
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
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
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

export async function loadSettings(): Promise<Settings | null> {
  const db = await getDb();
  const settings = await db.get('settings', 'app');
  return settings ?? null;
}

export async function saveSettings(settings: Settings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings);
}

export async function clearAllData(): Promise<void> {
  const db = await getDb();
  await Promise.all([db.clear('exams'), db.clear('materials'), db.clear('messages'), db.clear('settings')]);
}

export async function replaceBackup(
  exams: Exam[],
  messages: ChatMessage[],
  settings: Settings,
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['exams', 'messages', 'settings'], 'readwrite');
  const examStore = tx.objectStore('exams');
  const messageStore = tx.objectStore('messages');
  const settingsStore = tx.objectStore('settings');
  await examStore.clear();
  await messageStore.clear();
  await settingsStore.clear();
  for (const exam of exams) await examStore.put(exam);
  for (const message of messages) await messageStore.put(message);
  await settingsStore.put(settings);
  await tx.done;
}

export async function estimateStorage(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false };
  const estimate = await navigator.storage.estimate();
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted };
}
