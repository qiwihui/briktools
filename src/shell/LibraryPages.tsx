import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Coffee, ExternalLink, HardDrive, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { BrutalButton, BrutalToggle } from '../components/ui';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { localePath, t } from '../i18n/translations';
import { getToolDescription, getToolTitle } from '../i18n/toolsI18n';
import { TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import { estimateLocalStorageUsage } from '../store/db';
import { formatBytes } from '../store/fileDetector';
import { useDocumentMeta } from './useDocumentMeta';

export const RecentPage: React.FC = () => {
  const { settings, recentTools, recentFiles, clearRecentTools, clearRecentFiles, setPendingFile } = useApp();
  const locale = settings.locale;
  const pageMeta = seoContent.locales[locale]?.staticPages?.recent ?? seoContent.locales.en.staticPages.recent;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/recent/',
    locale,
    robots: 'noindex, follow',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="display-heading text-3xl">{t(locale, 'recent')}</h1>
          <p className="mt-1 text-sm text-[var(--ink-2)]">{t(locale, 'recentSubtitle')}</p>
        </div>
        <div className="flex gap-2">
          <BrutalButton size="sm" onClick={() => void clearRecentFiles()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t(locale, 'clearFiles')}</span>
          </BrutalButton>
          <BrutalButton size="sm" onClick={() => void clearRecentTools()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t(locale, 'clearHistory')}</span>
          </BrutalButton>
        </div>
      </div>

      <section className="space-y-2.5">
        <h2 className="mono-label text-[var(--ink-3)]">
          {t(locale, 'recentFilesHeading')} ({recentFiles.length})
        </h2>
        {recentFiles.length === 0 ? (
          <div className="brutal-card p-5 text-sm text-[var(--ink-3)]">{t(locale, 'noRecentFiles')}</div>
        ) : (
          <div className="space-y-2">
            {recentFiles.map((f) => (
              <div key={f.id} className="brutal-card flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{f.name}</div>
                  <div className="font-mono text-xs text-[var(--ink-3)]">
                    {f.kind.toUpperCase()} · {formatBytes(f.size)} · {new Date(f.usedAt).toLocaleString(locale)}
                  </div>
                </div>
                {f.blob ? (
                  <Link
                    to={localePath(locale, f.kind === 'pdf' ? '/tools/pdf-studio/' : '/tools/photo-editor/')}
                    onClick={() => {
                      if (f.blob instanceof File) setPendingFile(f.blob);
                      else if (f.blob) setPendingFile(new File([f.blob], f.name, { type: f.type }));
                    }}
                    className="brutal-btn px-3 py-1 text-xs"
                  >
                    {t(locale, 'reopen')}
                  </Link>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--ink-3)]">{t(locale, 'metadataOnly')}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="mono-label text-[var(--ink-3)]">
          {t(locale, 'recentlyUsedHeading')} ({recentTools.length})
        </h2>
        {recentTools.length === 0 ? (
          <div className="brutal-card p-5 text-sm text-[var(--ink-3)]">{t(locale, 'noRecentTools')}</div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recentTools.map((r) => {
              const tool = TOOL_BY_SLUG[r.slug];
              if (!tool) return null;
              return (
                <Link
                  key={r.slug}
                  to={localePath(locale, `/tools/${tool.slug}/`)}
                  data-cat={tool.primaryCategory}
                  className="brutal-card brutal-card-interactive flex items-center justify-between p-3.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[var(--ink)]">
                      {getToolTitle(tool, locale)}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-3)]">
                      <Clock className="h-3 w-3" />
                      <span>{new Date(r.usedAt).toLocaleTimeString(locale)}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export const FavoritesPage: React.FC = () => {
  const { settings, favorites, toggleFavorite } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.favorites ?? seoContent.locales.en.staticPages.favorites;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/favorites/',
    locale,
    robots: 'noindex, follow',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="display-heading text-3xl">{t(locale, 'favorites')}</h1>
        <p className="mt-1 text-sm text-[var(--ink-2)]">{t(locale, 'favoritesSubtitle')}</p>
      </div>

      {favorites.length === 0 ? (
        <div className="brutal-card p-6 text-sm text-[var(--ink-2)]">{t(locale, 'noFavorites')}</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {favorites.map((slug) => {
            const tool = TOOL_BY_SLUG[slug];
            if (!tool) return null;
            return (
              <div
                key={slug}
                data-cat={tool.primaryCategory}
                className="brutal-card brutal-card-interactive relative flex items-center justify-between p-4"
              >
                <Link to={localePath(locale, `/tools/${slug}/`)} className="block pe-8">
                  <div className="text-sm font-bold text-[var(--ink)]">{getToolTitle(tool, locale)}</div>
                  <div className="mt-1 text-xs text-[var(--ink-2)]">{getToolDescription(tool, locale)}</div>
                </Link>
                <button
                  type="button"
                  onClick={() => void toggleFavorite(slug)}
                  aria-label={t(locale, 'unstar')}
                  className="cursor-pointer p-1"
                >
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    settings,
    setTheme,
    setTrackRecentFiles,
    setKeepFileCopies,
    toggleSidebar,
    clearRecentFiles,
    clearRecentTools,
    eraseAllData,
  } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.settings ?? seoContent.locales.en.staticPages.settings;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/settings/',
    locale,
    robots: 'noindex, follow',
  });
  const [usage, setUsage] = useState<{
    totalBytes: number;
    favoritesCount: number;
    recentToolsCount: number;
    recentFilesCount: number;
    savedProjectsCount: number;
  } | null>(null);

  const refreshUsage = () => {
    void estimateLocalStorageUsage().then(setUsage);
  };

  useEffect(() => {
    refreshUsage();
  }, [settings]);

  const themeLabels: Record<'light' | 'dark' | 'system', string> = {
    light: t(locale, 'themeLight'),
    dark: t(locale, 'themeDark'),
    system: t(locale, 'themeSystem'),
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="display-heading text-3xl">{t(locale, 'settings')}</h1>
        <p className="mt-1 text-sm text-[var(--ink-2)]">{t(locale, 'settingsSubtitle')}</p>
      </div>

      {/* Appearance */}
      <div className="brutal-card space-y-4 p-5">
        <div className="text-sm font-bold tracking-tight text-[var(--ink)]">{t(locale, 'appearance')}</div>
        <div className="flex flex-wrap gap-2">
          {(['light', 'dark', 'system'] as const).map((th) => (
            <button
              key={th}
              type="button"
              onClick={() => setTheme(th)}
              className={`brutal-btn capitalize ${
                settings.theme === th ? 'brutal-btn-primary' : ''
              }`}
            >
              {themeLabels[th]}
            </button>
          ))}
        </div>
        <BrutalToggle
          label={t(locale, 'sidebarExpanded')}
          description={t(locale, 'sidebarExpandedDesc')}
          checked={!settings.sidebarCollapsed}
          onChange={() => toggleSidebar()}
        />
      </div>

      {/* History & Copies */}
      <div className="brutal-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold tracking-tight text-[var(--ink)]">
            {t(locale, 'recentFilesHistory')}
          </div>
          <div className="flex gap-2">
            <BrutalButton size="sm" onClick={() => void clearRecentFiles().then(refreshUsage)}>
              {t(locale, 'clearFiles')}
            </BrutalButton>
            <BrutalButton size="sm" onClick={() => void clearRecentTools().then(refreshUsage)}>
              {t(locale, 'clearHistory')}
            </BrutalButton>
          </div>
        </div>
        <BrutalToggle
          label={t(locale, 'recentFilesHeading')}
          description={t(locale, 'recentFilesToggleDesc')}
          checked={settings.trackRecentFiles}
          onChange={setTrackRecentFiles}
        />
        <BrutalToggle
          label={t(locale, 'keepCopies')}
          description={t(locale, 'keepCopiesDesc')}
          checked={settings.keepFileCopies}
          onChange={setKeepFileCopies}
        />
      </div>

      {/* Storage Meter */}
      <div className="brutal-card space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold tracking-tight text-[var(--ink)]">
            <HardDrive className="h-4 w-4 text-[var(--accent)]" />
            <span>{t(locale, 'localDataStorage')}</span>
          </div>
          <span className="font-mono text-xs font-semibold text-[var(--ink-2)]">
            {usage ? `${formatBytes(usage.totalBytes)} ${t(locale, 'usedSuffix')}` : t(locale, 'calculating')}
          </span>
        </div>
        {usage && (
          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statFavorites')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.favoritesCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statRecentTools')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.recentToolsCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statRecentFiles')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.recentFilesCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statProjects')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.savedProjectsCount}</div>
            </div>
          </div>
        )}
        <BrutalButton
          variant="danger"
          onClick={() => void eraseAllData().then(refreshUsage)}
        >
          <Trash2 className="h-4 w-4" />
          <span>{t(locale, 'eraseAllData')}</span>
        </BrutalButton>
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC = () => {
  const { settings, eraseAllData } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.privacy ?? seoContent.locales.en.staticPages.privacy;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/privacy/',
    locale,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  const [usage, setUsage] = useState<{ totalBytes: number; quotaBytes?: number | null } | null>(null);

  useEffect(() => {
    void estimateLocalStorageUsage().then((u) => {
      setUsage({ totalBytes: u.totalBytes, quotaBytes: u.quotaBytes });
    });
  }, []);

  const usageText = usage
    ? `${formatBytes(usage.totalBytes)} ${t(locale, 'usedSuffix')}${usage.quotaBytes ? ` / ${formatBytes(usage.quotaBytes)}` : ''}`
    : t(locale, 'checking');

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="brutal-card border-emerald-500/30 bg-emerald-500/10 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold uppercase text-emerald-700 [[data-theme=dark]_&]:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t(locale, 'zeroUploadArch')}</span>
        </div>
        <h1 className="display-heading mt-3 text-3xl text-[var(--ink)]">{t(locale, 'privacy')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">{t(locale, 'privacyHeroDesc')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="brutal-card p-5">
          <h2 className="text-sm font-bold text-[var(--ink)]">{t(locale, 'inBrowserProcessing')}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
            {t(locale, 'inBrowserProcessingDesc')}
          </p>
        </div>
        <div className="brutal-card p-5">
          <h2 className="text-sm font-bold text-[var(--ink)]">{t(locale, 'sanitizedRendering')}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
            {t(locale, 'sanitizedRenderingDesc')}
          </p>
        </div>
      </div>

      <div className="brutal-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="mono-label text-[var(--ink-3)]">{t(locale, 'eeatBadge')}</div>
            <h2 className="mt-1 text-base font-bold text-[var(--ink)]">{t(locale, 'eeatTitle')}</h2>
          </div>
          <a
            href={BRAND.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="brutal-btn px-3 py-1.5 text-xs"
          >
            <span>{t(locale, 'openGithub')}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'eeatDesc')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3.5">
            <div className="font-mono text-[11px] font-bold text-[var(--accent)]">01</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'eeatStep1')}</p>
          </div>
          <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3.5">
            <div className="font-mono text-[11px] font-bold text-[var(--accent)]">02</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'eeatStep2')}</p>
          </div>
        </div>
      </div>

      <div className="brutal-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="text-sm font-bold text-[var(--ink)]">{t(locale, 'browserStorageInventory')}</div>
          <div className="mt-1 font-mono text-xs text-[var(--ink-2)]">{usageText}</div>
        </div>
        <BrutalButton
          variant="danger"
          onClick={() => void eraseAllData().then(() => setUsage({ totalBytes: 0 }))}
        >
          {t(locale, 'eraseLocalData')}
        </BrutalButton>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { settings } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.contact ?? seoContent.locales.en.staticPages.contact;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/contact/',
    locale,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <div className="mono-label text-[var(--ink-3)]">{BRAND.shortName}</div>
        <h1 className="display-heading mt-1 text-3xl">{t(locale, 'contactTitle')}</h1>
        <p className="mt-1.5 text-sm text-[var(--ink-2)]">{t(locale, 'contactSubtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <a
          href={BRAND.xUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-card brutal-card-interactive flex flex-col justify-between p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[var(--accent)]">X / TWITTER</span>
              <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <div className="mt-2.5 text-base font-bold text-[var(--ink)]">{BRAND.authorHandle}</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'xCardDesc')}</p>
          </div>
          <span className="mt-4 font-mono text-xs font-semibold text-[var(--accent)]">{t(locale, 'openX')}</span>
        </a>

        <a
          href={BRAND.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-card brutal-card-interactive flex flex-col justify-between p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[var(--accent)]">GITHUB</span>
              <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <div className="mt-2.5 text-base font-bold text-[var(--ink)]">{BRAND.authorName}</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'githubCardDesc')}</p>
          </div>
          <span className="mt-4 font-mono text-xs font-semibold text-[var(--accent)]">
            {t(locale, 'openGithub')}
          </span>
        </a>

        <a
          href={BRAND.buyMeACoffeeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-card brutal-card-interactive flex flex-col justify-between border-amber-500/35 bg-amber-500/8 p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-amber-700 [[data-theme=dark]_&]:text-amber-300">
                <Coffee className="h-3.5 w-3.5" />
                <span>{t(locale, 'supportBadge')}</span>
              </span>
              <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <div className="mt-2.5 text-base font-bold text-[var(--ink)]">{t(locale, 'buyCoffee')}</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'supportCardDesc')}</p>
          </div>
          <span className="mt-4 font-mono text-xs font-semibold text-amber-700 [[data-theme=dark]_&]:text-amber-300">
            {t(locale, 'supportAuthor')}
          </span>
        </a>
      </div>
    </div>
  );
};
