import { BRAND } from '../config/brand';
import type { LocaleCode } from '../types/tool';

export interface FavoriteEntry {
  slug: string;
  addedAt: number;
}

export interface RecentToolEntry {
  slug: string;
  usedAt: number;
}

export interface RecentFileEntry {
  id: string;
  name: string;
  size: number;
  type: string;
  kind: string;
  usedAt: number;
  blob?: Blob;
}

export interface SavedProjectEntry {
  key: string;
  toolSlug: string;
  name: string;
  updatedAt: number;
  data: unknown;
}

const DB_NAME = BRAND.dbName;
const DB_VERSION = 1;
const SETTINGS_KEY = `${BRAND.storagePrefix}.settings.v1`;

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  locale: LocaleCode;
  sidebarCollapsed: boolean;
  trackRecentFiles: boolean;
  keepFileCopies: boolean; // up to 25 MB
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  locale: 'en',
  sidebarCollapsed: false,
  trackRecentFiles: true,
  keepFileCopies: false,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(next: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('favorites')) {
        db.createObjectStore('favorites', { keyPath: 'slug' });
      }
      if (!db.objectStoreNames.contains('recentTools')) {
        db.createObjectStore('recentTools', { keyPath: 'slug' });
      }
      if (!db.objectStoreNames.contains('recentFiles')) {
        db.createObjectStore('recentFiles', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('savedProjects')) {
        db.createObjectStore('savedProjects', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function putInStore<T>(storeName: string, value: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

async function deleteFromStore(storeName: string, key: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

async function clearStore(storeName: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getFavorites(): Promise<FavoriteEntry[]> {
  const list = await getAllFromStore<FavoriteEntry>('favorites');
  return list.sort((a, b) => b.addedAt - a.addedAt);
}

export async function setFavorite(slug: string, starred: boolean): Promise<void> {
  if (starred) {
    await putInStore<FavoriteEntry>('favorites', { slug, addedAt: Date.now() });
  } else {
    await deleteFromStore('favorites', slug);
  }
}

export async function getRecentTools(): Promise<RecentToolEntry[]> {
  const list = await getAllFromStore<RecentToolEntry>('recentTools');
  return list.sort((a, b) => b.usedAt - a.usedAt).slice(0, 30);
}

export async function recordRecentTool(slug: string): Promise<void> {
  await putInStore<RecentToolEntry>('recentTools', { slug, usedAt: Date.now() });
}

export async function clearRecentTools(): Promise<void> {
  await clearStore('recentTools');
}

export async function getRecentFiles(): Promise<RecentFileEntry[]> {
  const list = await getAllFromStore<RecentFileEntry>('recentFiles');
  return list.sort((a, b) => b.usedAt - a.usedAt).slice(0, 20);
}

const MAX_KEEP_FILE_BYTES = 25 * 1024 * 1024;

export async function recordRecentFile(
  file: File,
  kind: string,
  keepCopy: boolean
): Promise<RecentFileEntry> {
  const id = `${file.name}-${file.size}-${file.lastModified}`;
  const entry: RecentFileEntry = {
    id,
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    kind,
    usedAt: Date.now(),
    blob: keepCopy && file.size <= MAX_KEEP_FILE_BYTES ? file : undefined,
  };
  await putInStore('recentFiles', entry);
  return entry;
}

export async function clearRecentFiles(): Promise<void> {
  await clearStore('recentFiles');
}

export async function saveProject(key: string, toolSlug: string, name: string, data: unknown): Promise<void> {
  await putInStore<SavedProjectEntry>('savedProjects', {
    key,
    toolSlug,
    name,
    updatedAt: Date.now(),
    data,
  });
}

export async function loadProject<T = unknown>(key: string): Promise<SavedProjectEntry & { data: T } | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('savedProjects', 'readonly');
      const req = tx.objectStore('savedProjects').get(key);
      req.onsuccess = () => resolve((req.result as (SavedProjectEntry & { data: T })) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function listProjects(): Promise<SavedProjectEntry[]> {
  const list = await getAllFromStore<SavedProjectEntry>('savedProjects');
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function eraseAllLocalData(): Promise<void> {
  await Promise.all([
    clearStore('favorites'),
    clearStore('recentTools'),
    clearStore('recentFiles'),
    clearStore('savedProjects'),
  ]);
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${BRAND.storagePrefix}.`)) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export async function estimateLocalStorageUsage(): Promise<{
  totalBytes: number;
  favoritesCount: number;
  recentToolsCount: number;
  recentFilesCount: number;
  savedProjectsCount: number;
  quotaBytes: number | null;
}> {
  const [favorites, recentTools, recentFiles, savedProjects] = await Promise.all([
    getFavorites(),
    getRecentTools(),
    getRecentFiles(),
    listProjects(),
  ]);

  let blobBytes = 0;
  for (const f of recentFiles) {
    if (f.blob) blobBytes += f.blob.size;
  }

  let localStorageBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) {
        const v = localStorage.getItem(k) ?? '';
        localStorageBytes += (k.length + v.length) * 2;
      }
    }
  } catch {
    // ignore
  }

  const metadataBytes =
    JSON.stringify({ favorites, recentTools, recentFiles: recentFiles.map((f) => ({ ...f, blob: undefined })), savedProjects }).length * 2;

  let quotaBytes: number | null = null;
  let browserUsage: number | null = null;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? null;
      browserUsage = est.usage ?? null;
    } catch {
      // ignore
    }
  }

  return {
    totalBytes: Math.max(blobBytes + metadataBytes + localStorageBytes, browserUsage ?? 0),
    favoritesCount: favorites.length,
    recentToolsCount: recentTools.length,
    recentFilesCount: recentFiles.length,
    savedProjectsCount: savedProjects.length,
    quotaBytes,
  };
}
