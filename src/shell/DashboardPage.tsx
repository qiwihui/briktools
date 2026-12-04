import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Coffee, Star } from 'lucide-react';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { localePath, t } from '../i18n/translations';
import {
  CATEGORIES,
  CATEGORY_LISTINGS,
  getMostUsedTools,
  getToolsForCategory,
  TOOL_BY_SLUG,
} from '../registry';
import { useApp } from '../store/AppContext';
import { formatBytes } from '../store/fileDetector';
import { CategoryIcon } from './CategoryIcon';
import { UniversalDrop } from './UniversalDrop';
import { useDocumentMeta } from './useDocumentMeta';

const QUICK_ACTIONS = [
  { slug: 'photo-editor', label: 'Edit photo' },
  { slug: 'screenshot-studio', label: 'Frame screenshot' },
  { slug: 'image-compress', label: 'Compress image' },
  { slug: 'pdf-studio', label: 'Edit PDF' },
  { slug: 'pdf-merge', label: 'Merge PDFs' },
  { slug: 'json-studio', label: 'JSON Studio' },
  { slug: 'csv-studio', label: 'CSV Studio' },
  { slug: 'color-tools', label: 'Pick colors' },
  { slug: 'gradient-generator', label: 'Gradient CSS' },
  { slug: 'qr-generator', label: 'QR Code' },
  { slug: 'invoice-generator', label: 'Invoice PDF' },
  { slug: 'password-generator', label: 'Password' },
];

export const DashboardPage: React.FC = () => {
  const { settings, favorites, isFavorite, toggleFavorite, recentTools, recentFiles, setPendingFile } = useApp();
  const locale = settings.locale;
  const mostUsed = getMostUsedTools();
  const localeSeo = seoContent.locales[locale] ?? seoContent.locales.en;

  useDocumentMeta({
    title: `${BRAND.name} — ${localeSeo.tagline}`,
    description: localeSeo.siteDescription,
    pathWithoutLocale: '/',
    locale,
    ogImage: '/og/default.png',
  });

  return (
    <div className="mx-auto max-w-6xl space-y-9 px-4 py-6 sm:px-6 sm:py-8">
      {/* B1 2-Column Bento Hero */}
      <section className="grid gap-5 lg:grid-cols-12">
        {/* Left: Frosted Bento Intro + Metrics + Actions */}
        <div className="brutal-card flex flex-col justify-between gap-6 p-6 sm:p-7 lg:col-span-7">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-[var(--ink-2)]">
                <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
                {t(locale, 'heroEyebrow')}
              </span>
              <span className="inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent)]">
                546 LOCAL UTILITIES
              </span>
            </div>

            <h1 className="display-heading text-3xl sm:text-5xl text-[var(--ink)]">
              <span className="block">EVERYTHING YOU NEED.</span>
              <span className="mt-1 block text-[var(--accent)]">ZERO UPLOADS.</span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px]">
              {t(locale, 'heroSubtitle')}
            </p>
          </div>

          <div className="space-y-4">
            {/* Embedded 3-cell Bento Metric Strip */}
            <div className="grid grid-cols-3 divide-x divide-[var(--line-mid)] overflow-hidden rounded-[14px] border border-[var(--line-mid)] bg-[var(--surface-2)]">
              <div className="px-4 py-3">
                <div className="font-mono text-xl font-bold tabular-nums text-[var(--ink)] sm:text-2xl">546</div>
                <div className="mono-label mt-0.5 text-[var(--ink-3)]">{t(locale, 'toolsCountLabel')}</div>
              </div>
              <div className="px-4 py-3">
                <div className="font-mono text-xl font-bold tabular-nums text-[var(--ink)] sm:text-2xl">12</div>
                <div className="mono-label mt-0.5 text-[var(--ink-3)]">{t(locale, 'categoriesCountLabel')}</div>
              </div>
              <div className="px-4 py-3">
                <div className="font-mono text-xl font-bold tabular-nums text-[var(--success)] sm:text-2xl">0</div>
                <div className="mono-label mt-0.5 text-[var(--ink-3)]">{t(locale, 'uploadsCountLabel')}</div>
              </div>
            </div>

            {/* Creator & Support Links */}
            <div className="flex flex-wrap gap-2.5">
              {BRAND.showSupportButton && (
                <a
                  href={BRAND.buyMeACoffeeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="brutal-btn border-amber-500/35 bg-amber-500/12 text-xs text-amber-800 hover:bg-amber-500/20 [[data-theme=dark]_&]:text-amber-300"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  <span>{t(locale, 'buyCoffee')}</span>
                </a>
              )}
              <a
                href={BRAND.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="brutal-btn text-xs"
              >
                <span>GitHub</span>
              </a>
              <a
                href={BRAND.xUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="brutal-btn text-xs"
              >
                <span>X {BRAND.authorHandle}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Right: B1 Frosted Glass Universal Dropzone */}
        <div className="lg:col-span-5">
          <UniversalDrop />
        </div>
      </section>

      {/* Quick Actions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="mono-label text-[var(--ink-3)]">{t(locale, 'quickActions')}</span>
          <span className="font-mono text-[11px] text-[var(--ink-3)]">Instant launch</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_ACTIONS.map((qa) => {
            const tool = TOOL_BY_SLUG[qa.slug];
            if (!tool) return null;
            return (
              <Link
                key={qa.slug}
                to={localePath(locale, `/tools/${qa.slug}/`)}
                data-cat={tool.primaryCategory}
                className="inline-flex items-center gap-2 rounded-full border border-[var(--line-mid)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] shadow-[var(--sh-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-[var(--sh)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--cat)]" />
                <span>{qa.label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Your Workspace (Recent files, Recently used tools, Favorites) */}
      {(recentFiles.length > 0 || recentTools.length > 0 || favorites.length > 0) && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{t(locale, 'yourWorkspace')}</h2>
            <Link to={localePath(locale, '/recent/')} className="text-xs font-semibold text-[var(--accent)] hover:underline">
              View all →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {favorites.length > 0 && (
              <div className="brutal-card p-4">
                <div className="mb-2.5 flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[var(--ink-2)]">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  <span>Favorites ({favorites.length})</span>
                </div>
                <div className="space-y-1">
                  {favorites.slice(0, 4).map((slug) => {
                    const tool = TOOL_BY_SLUG[slug];
                    if (!tool) return null;
                    return (
                      <Link
                        key={slug}
                        to={localePath(locale, `/tools/${slug}/`)}
                        className="block truncate rounded-[8px] px-2 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-2)]"
                      >
                        {tool.title}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
            {recentTools.length > 0 && (
              <div className="brutal-card p-4">
                <div className="mb-2.5 flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[var(--ink-2)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Recently used</span>
                </div>
                <div className="space-y-1">
                  {recentTools.slice(0, 4).map((r) => {
                    const tool = TOOL_BY_SLUG[r.slug];
                    if (!tool) return null;
                    return (
                      <Link
                        key={r.slug}
                        to={localePath(locale, `/tools/${r.slug}/`)}
                        className="block truncate rounded-[8px] px-2 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-2)]"
                      >
                        {tool.title}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
            {recentFiles.length > 0 && (
              <div className="brutal-card p-4">
                <div className="mb-2.5 font-mono text-xs font-bold uppercase text-[var(--ink-2)]">Recent files</div>
                <div className="space-y-1">
                  {recentFiles.slice(0, 4).map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded-[8px] px-2 py-1 text-xs"
                    >
                      <span className="truncate font-medium text-[var(--ink)]">{f.name}</span>
                      {f.blob ? (
                        <Link
                          to={localePath(locale, '/tools/photo-editor/')}
                          onClick={() => {
                            if (f.blob instanceof File) setPendingFile(f.blob);
                            else if (f.blob) setPendingFile(new File([f.blob], f.name, { type: f.type }));
                          }}
                          className="shrink-0 font-mono text-[10px] font-bold text-[var(--accent)] hover:underline"
                        >
                          Open
                        </Link>
                      ) : (
                        <span className="shrink-0 font-mono text-[10px] text-[var(--ink-3)]">
                          {formatBytes(f.size)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Most Used (01-16) */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{t(locale, 'mostUsed')}</h2>
          <span className="font-mono text-[11px] text-[var(--ink-3)]">01–{String(mostUsed.length).padStart(2, '0')} OF 546</span>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {mostUsed.map((tool, idx) => (
            <div
              key={tool.slug}
              data-cat={tool.primaryCategory}
              className="brutal-card brutal-card-interactive relative flex flex-col justify-between p-4"
            >
              <Link to={localePath(locale, `/tools/${tool.slug}/`)} className="block space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[color-mix(in_srgb,var(--cat)_28%,var(--line-mid))] bg-[var(--cat-tint)] text-[var(--cat)]">
                    <CategoryIcon category={tool.primaryCategory} className="h-4 w-4" />
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--ink-3)]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                </div>
                <div>
                  <div className="text-sm font-bold text-[var(--ink)]">{tool.title}</div>
                  <div className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ink-2)]">
                    {tool.description}
                  </div>
                </div>
              </Link>
              <button
                type="button"
                aria-label={`Favorite ${tool.title}`}
                onClick={() => void toggleFavorite(tool.slug)}
                className="absolute right-10 top-4 cursor-pointer text-[var(--ink-4)] hover:text-amber-500"
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    isFavorite(tool.slug) ? 'fill-amber-400 text-amber-500' : ''
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Browse 546 Tools Category Grid */}
      <section className="space-y-3.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{t(locale, 'browseAll')}</h2>
          <span className="font-mono text-[11px] text-[var(--ink-3)]">12 categories</span>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((cat) => {
            const count = CATEGORY_LISTINGS[cat.id]?.length ?? 0;
            return (
              <Link
                key={cat.id}
                to={localePath(locale, `/${cat.id}/`)}
                data-cat={cat.id}
                className="brutal-card brutal-card-interactive flex items-start gap-3.5 p-4"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[color-mix(in_srgb,var(--cat)_28%,var(--line-mid))] bg-[var(--cat-tint)] text-[var(--cat)]">
                  <CategoryIcon category={cat.id} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-bold text-[var(--ink)]">{cat.name}</span>
                    <span className="rounded-full border border-[var(--line-mid)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-2)]">
                      {cat.index} · {count}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{cat.description}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Per-Category Featured Strips (01 Images .. 12 Media) */}
      <section className="space-y-6">
        {CATEGORIES.map((cat) => {
          const tools = getToolsForCategory(cat.id).slice(0, 4);
          const total = CATEGORY_LISTINGS[cat.id]?.length ?? 0;
          return (
            <div key={cat.id} data-cat={cat.id} className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--line-mid)] pb-2">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--cat)]" />
                  <span className="font-mono text-xs font-semibold text-[var(--ink-3)]">{cat.index}</span>
                  <h3 className="text-base font-bold text-[var(--ink)]">{cat.name}</h3>
                </div>
                <Link
                  to={localePath(locale, `/${cat.id}/`)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  <span>All {total}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                {tools.map((tool) => (
                  <Link
                    key={tool.slug}
                    to={localePath(locale, `/tools/${tool.slug}/`)}
                    className="brutal-card brutal-card-interactive block p-3.5"
                  >
                    <div className="text-sm font-bold text-[var(--ink)]">{tool.title}</div>
                    <div className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ink-2)]">
                      {tool.description}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
