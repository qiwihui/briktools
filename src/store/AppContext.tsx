import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isRtlLocale, LOCALES, t } from '../i18n/translations';
import type { LocaleCode } from '../types/tool';
import {
  clearRecentFiles as dbClearRecentFiles,
  clearRecentTools as dbClearRecentTools,
  eraseAllLocalData as dbEraseAll,
  getFavorites,
  getRecentFiles,
  getRecentTools,
  loadSettings,
  recordRecentFile as dbRecordRecentFile,
  recordRecentTool as dbRecordRecentTool,
  saveSettings,
  setFavorite,
  type AppSettings,
  type RecentFileEntry,
  type RecentToolEntry,
} from './db';
import { detectFileKind } from './fileDetector';

interface ToastItem {
  id: string;
  message: string;
}

interface AppContextValue {
  settings: AppSettings;
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: AppSettings['theme']) => void;
  toggleTheme: () => void;
  setLocale: (locale: LocaleCode) => void;
  toggleSidebar: () => void;
  setTrackRecentFiles: (v: boolean) => void;
  setKeepFileCopies: (v: boolean) => void;

  favorites: string[];
  isFavorite: (slug: string) => boolean;
  toggleFavorite: (slug: string) => Promise<void>;

  recentTools: RecentToolEntry[];
  markToolUsed: (slug: string) => Promise<void>;
  clearRecentTools: () => Promise<void>;

  recentFiles: RecentFileEntry[];
  registerFile: (file: File) => Promise<void>;
  clearRecentFiles: () => Promise<void>;
  eraseAllData: () => Promise<void>;

  pendingFile: File | null;
  setPendingFile: (file: File | null) => void;
  consumePendingFile: () => File | null;
  pendingText: string | null;
  setPendingText: (text: string | null) => void;
  consumePendingText: () => string | null;

  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (v: boolean) => void;

  showToast: (message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const base = loadSettings();
    if (typeof window !== 'undefined') {
      const seg = window.location.pathname.split('/').filter(Boolean)[0];
      if (seg && LOCALES.some((l) => l.code === seg && l.code !== 'en')) {
        return { ...base, locale: seg as LocaleCode };
      }
    }
    return base;
  });
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentTools, setRecentTools] = useState<RecentToolEntry[]>([]);
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>([]);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    document.documentElement.lang = settings.locale;
    document.documentElement.dir = isRtlLocale(settings.locale) ? 'rtl' : 'ltr';
  }, [settings.locale]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const refreshDB = useCallback(async () => {
    const [favs, rTools, rFiles] = await Promise.all([
      getFavorites(),
      getRecentTools(),
      getRecentFiles(),
    ]);
    setFavorites(favs.map((f) => f.slug));
    setRecentTools(rTools);
    setRecentFiles(rFiles);
  }, []);

  useEffect(() => {
    void refreshDB();
  }, [refreshDB]);

  const showToast = useCallback((message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2400);
  }, []);

  const setTheme = useCallback((theme: AppSettings['theme']) => {
    setSettings((s) => ({ ...s, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((s) => ({
      ...s,
      theme: (s.theme === 'system' ? (systemDark ? 'light' : 'dark') : s.theme === 'dark' ? 'light' : 'dark'),
    }));
  }, [systemDark]);

  const setLocale = useCallback((locale: LocaleCode) => {
    setSettings((s) => (s.locale === locale ? s : { ...s, locale }));
  }, []);

  const toggleSidebar = useCallback(() => {
    setSettings((s) => ({ ...s, sidebarCollapsed: !s.sidebarCollapsed }));
  }, []);

  const setTrackRecentFiles = useCallback((trackRecentFiles: boolean) => {
    setSettings((s) => ({ ...s, trackRecentFiles }));
  }, []);

  const setKeepFileCopies = useCallback((keepFileCopies: boolean) => {
    setSettings((s) => ({ ...s, keepFileCopies }));
  }, []);

  const isFavorite = useCallback((slug: string) => favorites.includes(slug), [favorites]);

  const toggleFavorite = useCallback(
    async (slug: string) => {
      const next = !favorites.includes(slug);
      setFavorites((prev) => (next ? [slug, ...prev] : prev.filter((x) => x !== slug)));
      await setFavorite(slug, next);
      showToast(t(settings.locale, next ? 'toastFavAdded' : 'toastFavRemoved'));
    },
    [favorites, settings.locale, showToast]
  );

  const markToolUsed = useCallback(async (slug: string) => {
    await dbRecordRecentTool(slug);
    const list = await getRecentTools();
    setRecentTools(list);
  }, []);

  const clearRecentTools = useCallback(async () => {
    await dbClearRecentTools();
    setRecentTools([]);
    showToast(t(settings.locale, 'toastHistoryCleared'));
  }, [settings.locale, showToast]);

  const registerFile = useCallback(
    async (file: File) => {
      if (!settings.trackRecentFiles) return;
      const { kind } = detectFileKind(file);
      await dbRecordRecentFile(file, kind, settings.keepFileCopies);
      const list = await getRecentFiles();
      setRecentFiles(list);
    },
    [settings.trackRecentFiles, settings.keepFileCopies]
  );

  const clearRecentFiles = useCallback(async () => {
    await dbClearRecentFiles();
    setRecentFiles([]);
    showToast(t(settings.locale, 'toastFilesCleared'));
  }, [settings.locale, showToast]);

  const eraseAllData = useCallback(async () => {
    await dbEraseAll();
    setFavorites([]);
    setRecentTools([]);
    setRecentFiles([]);
    setSettings({ ...settings, sidebarCollapsed: false });
    showToast(t(settings.locale, 'toastDataErased'));
  }, [settings, showToast]);

  const consumePendingFile = useCallback(() => {
    const f = pendingFile;
    if (f) setPendingFile(null);
    return f;
  }, [pendingFile]);

  const consumePendingText = useCallback(() => {
    const t = pendingText;
    if (t !== null) setPendingText(null);
    return t;
  }, [pendingText]);

  return (
    <AppContext.Provider
      value={{
        settings,
        resolvedTheme,
        setTheme,
        toggleTheme,
        setLocale,
        toggleSidebar,
        setTrackRecentFiles,
        setKeepFileCopies,
        favorites,
        isFavorite,
        toggleFavorite,
        recentTools,
        markToolUsed,
        clearRecentTools,
        recentFiles,
        registerFile,
        clearRecentFiles,
        eraseAllData,
        pendingFile,
        setPendingFile,
        consumePendingFile,
        pendingText,
        setPendingText,
        consumePendingText,
        searchOpen,
        setSearchOpen,
        shortcutsOpen,
        setShortcutsOpen,
        showToast,
      }}
    >
      {children}
      {/* Toast stack */}
      <div
        aria-live="polite"
        className="no-print fixed bottom-16 left-4 z-[90] flex flex-col gap-2 md:bottom-4"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="animate-pop-in brutal-border rounded-[var(--r)] bg-[var(--ink)] px-3.5 py-2 text-xs font-bold text-[var(--surface)] shadow-[var(--sh)]"
          >
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
