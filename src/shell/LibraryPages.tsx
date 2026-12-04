import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Coffee, ExternalLink, HardDrive, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { BrutalButton, BrutalToggle } from '../components/ui';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { localePath } from '../i18n/translations';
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
          <h1 className="display-heading text-3xl">Recent</h1>
          <p className="mt-1 text-sm text-[var(--ink-2)]">
            Files and tools you used recently in this browser.
          </p>
        </div>
        <div className="flex gap-2">
          <BrutalButton size="sm" onClick={() => void clearRecentFiles()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear files</span>
          </BrutalButton>
          <BrutalButton size="sm" onClick={() => void clearRecentTools()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear history</span>
          </BrutalButton>
        </div>
      </div>

      <section className="space-y-2.5">
        <h2 className="mono-label text-[var(--ink-3)]">Recent files ({recentFiles.length})</h2>
        {recentFiles.length === 0 ? (
          <div className="brutal-card p-5 text-sm text-[var(--ink-3)]">
            No recent files recorded yet. Drop a file on the Dashboard or inside any tool.
          </div>
        ) : (
          <div className="space-y-2">
            {recentFiles.map((f) => (
              <div key={f.id} className="brutal-card flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{f.name}</div>
                  <div className="font-mono text-xs text-[var(--ink-3)]">
                    {f.kind.toUpperCase()} · {formatBytes(f.size)} · {new Date(f.usedAt).toLocaleString()}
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
                    Reopen
                  </Link>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--ink-3)]">Metadata only</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="mono-label text-[var(--ink-3)]">Recently used tools ({recentTools.length})</h2>
        {recentTools.length === 0 ? (
          <div className="brutal-card p-5 text-sm text-[var(--ink-3)]">
            No tools opened yet.
          </div>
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
                    <div className="truncate text-sm font-bold text-[var(--ink)]">{tool.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-3)]">
                      <Clock className="h-3 w-3" />
                      <span>{new Date(r.usedAt).toLocaleTimeString()}</span>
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
        <h1 className="display-heading text-3xl">Favorites</h1>
        <p className="mt-1 text-sm text-[var(--ink-2)]">
          Starred tools saved locally in your browser’s IndexedDB.
        </p>
      </div>

      {favorites.length === 0 ? (
        <div className="brutal-card p-6 text-sm text-[var(--ink-2)]">
          You haven’t starred any tools yet. Click the ★ icon on any tool card or header to save it here.
        </div>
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
                <Link to={localePath(locale, `/tools/${slug}/`)} className="block pr-8">
                  <div className="text-sm font-bold text-[var(--ink)]">{tool.title}</div>
                  <div className="mt-1 text-xs text-[var(--ink-2)]">{tool.description}</div>
                </Link>
                <button
                  type="button"
                  onClick={() => void toggleFavorite(slug)}
                  aria-label="Unstar"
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

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="display-heading text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-[var(--ink-2)]">
          Preferences and local browser storage controls.
        </p>
      </div>

      {/* Appearance */}
      <div className="brutal-card space-y-4 p-5">
        <div className="text-sm font-bold tracking-tight text-[var(--ink)]">Appearance</div>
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
              {th}
            </button>
          ))}
        </div>
        <BrutalToggle
          label="Sidebar expanded"
          description="Keep the left category rail expanded on desktop."
          checked={!settings.sidebarCollapsed}
          onChange={() => toggleSidebar()}
        />
      </div>

      {/* History & Copies */}
      <div className="brutal-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold tracking-tight text-[var(--ink)]">Recent files & history</div>
          <div className="flex gap-2">
            <BrutalButton size="sm" onClick={() => void clearRecentFiles().then(refreshUsage)}>
              Clear files
            </BrutalButton>
            <BrutalButton size="sm" onClick={() => void clearRecentTools().then(refreshUsage)}>
              Clear tool history
            </BrutalButton>
          </div>
        </div>
        <BrutalToggle
          label="Recent files"
          description="Remember names and metadata of files you open locally."
          checked={settings.trackRecentFiles}
          onChange={setTrackRecentFiles}
        />
        <BrutalToggle
          label="Keep copies up to 25 MB"
          description="Optionally store file Blobs in IndexedDB so you can reopen them after reload."
          checked={settings.keepFileCopies}
          onChange={setKeepFileCopies}
        />
      </div>

      {/* Storage Meter */}
      <div className="brutal-card space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold tracking-tight text-[var(--ink)]">
            <HardDrive className="h-4 w-4 text-[var(--accent)]" />
            <span>Local data storage</span>
          </div>
          <span className="font-mono text-xs font-semibold text-[var(--ink-2)]">
            {usage ? `${formatBytes(usage.totalBytes)} used` : 'Calculating…'}
          </span>
        </div>
        {usage && (
          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">FAVORITES</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.favoritesCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">RECENT TOOLS</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.recentToolsCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">RECENT FILES</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.recentFilesCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">PROJECTS</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.savedProjectsCount}</div>
            </div>
          </div>
        )}
        <BrutalButton
          variant="danger"
          onClick={() => void eraseAllData().then(refreshUsage)}
        >
          <Trash2 className="h-4 w-4" />
          <span>Erase all local data</span>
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

  const [usageText, setUsageText] = useState('Checking…');

  useEffect(() => {
    void estimateLocalStorageUsage().then((u) => {
      const q = u.quotaBytes ? ` / ${formatBytes(u.quotaBytes)} quota` : '';
      setUsageText(`${formatBytes(u.totalBytes)} used${q}`);
    });
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="brutal-card border-emerald-500/30 bg-emerald-500/10 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold uppercase text-emerald-700 [[data-theme=dark]_&]:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>ZERO-UPLOAD ARCHITECTURE</span>
        </div>
        <h1 className="display-heading mt-3 text-3xl text-[var(--ink)]">Privacy Center</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
          Every one of the 546 tools in {BRAND.name} runs strictly inside your browser tab via JavaScript, Canvas 2D, Web Audio, Web Crypto, and local IndexedDB storage. Your files never touch any backend server.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="brutal-card p-5">
          <h2 className="text-sm font-bold text-[var(--ink)]">In-Browser Processing</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
            Files are read via <code className="font-mono">File.arrayBuffer()</code> and <code className="font-mono">Blob</code> URLs directly in memory and revoked when finished.
          </p>
        </div>
        <div className="brutal-card p-5">
          <h2 className="text-sm font-bold text-[var(--ink)]">Sanitized Rendering</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
            HTML, Markdown, and SVG previews are sanitized with DOMPurify, and JavaScript Playground runs inside a sandboxed iframe.
          </p>
        </div>
      </div>

      <div className="brutal-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="mono-label text-[var(--ink-3)]">OPEN-SOURCE E-E-A-T & VERIFICATION</div>
            <h2 className="mt-1 text-base font-bold text-[var(--ink)]">
              Independently Verifiable Architecture
            </h2>
          </div>
          <a
            href={BRAND.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="brutal-btn px-3 py-1.5 text-xs"
          >
            <span>Inspect Source on GitHub</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-2)]">
          Maintained in the open by <strong className="text-[var(--ink)]">{BRAND.authorName}</strong>{' '}
          (<span className="font-mono">{BRAND.authorHandle}</span>). Every tool engine runs strictly in static client-side code with no file upload endpoints.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3.5">
            <div className="font-mono text-[11px] font-bold text-[var(--accent)]">
              STEP 1 · OPEN DEVTOOLS NETWORK
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
              Open browser DevTools (<code className="font-mono">F12</code> → Network tab) and filter by{' '}
              <code className="font-mono">Fetch/XHR</code> with Preserve log enabled.
            </p>
          </div>
          <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3.5">
            <div className="font-mono text-[11px] font-bold text-[var(--accent)]">
              STEP 2 · PROCESS ANY FILE
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
              Drop a PDF, image, or secret into any tool. You will observe{' '}
              <strong className="text-[var(--ink)]">0 outbound file uploads</strong>—only local Blob, Canvas, and Web Crypto execution.
            </p>
          </div>
        </div>
      </div>

      <div className="brutal-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="text-sm font-bold text-[var(--ink)]">Browser storage inventory</div>
          <div className="mt-1 font-mono text-xs text-[var(--ink-2)]">{usageText}</div>
        </div>
        <BrutalButton
          variant="danger"
          onClick={() => void eraseAllData().then(() => setUsageText('0 B used'))}
        >
          Erase local data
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
      <h1 className="display-heading mt-1 text-3xl">Contact & Support</h1>
      <p className="mt-1.5 text-sm text-[var(--ink-2)]">
        Built by {BRAND.authorName} ({BRAND.authorHandle}) · 546 offline-capable client-side utilities with zero server uploads.
      </p>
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
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
            Follow updates, share feedback, or request new local-first browser utilities.
          </p>
        </div>
        <span className="mt-4 font-mono text-xs font-semibold text-[var(--accent)]">Open X →</span>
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
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
            Report edge cases, inspect open-source work, or follow {BRAND.authorName} on GitHub.
          </p>
        </div>
        <span className="mt-4 font-mono text-xs font-semibold text-[var(--accent)]">Open GitHub →</span>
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
              <span>SUPPORT</span>
            </span>
            <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
          </div>
          <div className="mt-2.5 text-base font-bold text-[var(--ink)]">Buy me a coffee</div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
            Help keep all 546 tools free, fast, and ad-free with zero tracking or uploads.
          </p>
        </div>
        <span className="mt-4 font-mono text-xs font-semibold text-amber-700 [[data-theme=dark]_&]:text-amber-300">
          Support {BRAND.authorName} →
        </span>
      </a>
    </div>
  </div>
  );
};
