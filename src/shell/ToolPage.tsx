import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Check, Copy, GitFork, Loader2, Star, Terminal } from 'lucide-react';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { getCategoryMeta, localePath, t } from '../i18n/translations';
import { getToolDescription, getToolGuide, getToolTitle } from '../i18n/toolsI18n';
import { trackToolEvent } from '../lib/analytics';
import { CATEGORY_MAP, getRelatedTools, TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import { loadToolEngine } from '../engines';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ToolIcon, ToolIconBadge } from './ToolIcon';
import { useDocumentMeta } from './useDocumentMeta';

class EngineErrorBoundary extends Component<
  { children: React.ReactNode; resetKey: string },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode; resetKey: string }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="brutal-card border-[var(--danger)] p-6">
          <div className="text-sm font-black text-[var(--danger)]">Tool failed to render</div>
          <p className="mt-1 font-mono text-xs text-[var(--ink-2)]">{this.state.error.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export const ToolPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const tool = slug ? TOOL_BY_SLUG[slug] : undefined;
  const {
    settings,
    isFavorite,
    toggleFavorite,
    markToolUsed,
    consumePendingFile,
    consumePendingText,
  } = useApp();

  const locale = settings.locale;
  const [statusText, setStatusText] = useState(() => t(locale, 'readyStatus'));
  const [headerActions, setHeaderActions] = useState<React.ReactNode>(null);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [localOpen, setLocalOpen] = useState(false);
  const lastOpenedSlugRef = useRef<string | null>(null);

  // Capture initial file/text once per tool slug entry
  const [handoff] = useState<{ file: File | null; text: string | null }>(() => ({
    file: consumePendingFile(),
    text: consumePendingText(),
  }));

  // Reset per-slug state when navigating directly between tool pages
  const [slugHandoff, setSlugHandoff] = useState<{
    slug: string;
    file: File | null;
    text: string | null;
  }>({ slug: slug ?? '', file: handoff.file, text: handoff.text });

  const localeSeo = seoContent.locales[locale] ?? seoContent.locales.en;
  const toolTitle = tool ? getToolTitle(tool, locale) : '';
  const toolDesc = tool ? getToolDescription(tool, locale) : '';
  const [copiedRefKey, setCopiedRefKey] = useState<string | null>(null);

  const metaTitle = tool
    ? locale === 'en' && tool.seoTitle
      ? tool.seoTitle
      : `${toolTitle} — ${localeSeo.toolTitleSuffix} | ${BRAND.name}`
    : `${t(locale, 'toolNotFound')} — ${BRAND.name}`;
  const metaDescription = tool
    ? locale === 'en' && tool.seoDescription
      ? tool.seoDescription
      : `${toolDesc} ${localeSeo.toolDescSuffix}`
    : localeSeo.siteDescription;

  useDocumentMeta({
    title: metaTitle,
    description: metaDescription,
    pathWithoutLocale: tool ? `/tools/${tool.slug}/` : '/',
    canonicalPathWithoutLocale: tool?.canonicalSlug ? `/tools/${tool.canonicalSlug}/` : undefined,
    robots: tool?.canonicalSlug ? 'noindex, follow' : undefined,
    locale,
    ogImage: tool ? `/og/${tool.primaryCategory}.png` : BRAND.ogImageDefault,
  });

  useEffect(() => {
    setStatusText(t(locale, 'readyStatus'));
  }, [slug, locale]);

  useEffect(() => {
    if (!slug) return;
    if (slug !== slugHandoff.slug) {
      setSlugHandoff({
        slug,
        file: consumePendingFile(),
        text: consumePendingText(),
      });
    }
    setHeaderActions(null);
    setRelatedOpen(false);
    setLocalOpen(false);
    if (tool && !tool.canonicalSlug) {
      void markToolUsed(tool.slug);
      if (lastOpenedSlugRef.current !== tool.slug) {
        lastOpenedSlugRef.current = tool.slug;
        trackToolEvent('tool_open', {
          slug: tool.slug,
          category: tool.primaryCategory,
          locale,
        });
      }
    }
  }, [slug, tool, locale, markToolUsed, consumePendingFile, consumePendingText, slugHandoff.slug]);

  useEffect(() => {
    const close = () => {
      setRelatedOpen(false);
      setLocalOpen(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const LazyEngine = useMemo(() => {
    if (!tool) return null;
    return React.lazy(() => loadToolEngine(tool.engineId));
  }, [tool?.engineId]);

  if (tool?.canonicalSlug) {
    return <Navigate to={localePath(locale, `/tools/${tool.canonicalSlug}/`)} replace />;
  }

  if (!tool || !LazyEngine) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <div className="brutal-card p-6">
          <h1 className="display-heading text-2xl">{t(locale, 'toolNotFound')}</h1>
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            {t(locale, 'toolNotFoundDesc')} <code className="font-mono">{slug}</code>.
          </p>
          <Link to={localePath(locale, '/')} className="brutal-btn brutal-btn-primary mt-4 inline-flex">
            {t(locale, 'backToDashboard')}
          </Link>
        </div>
      </div>
    );
  }

  const cat = CATEGORY_MAP[tool.primaryCategory];
  const catMeta = getCategoryMeta(locale, cat.id);
  const guide = getToolGuide(tool, locale);
  const related = getRelatedTools(tool);
  const starred = isFavorite(tool.slug);

  return (
    <div data-cat={tool.primaryCategory} className="flex min-h-[calc(100vh-3.5rem)] flex-col md:min-h-screen">
      {/* Standardized Tool Top Bar */}
      <header className="no-print sticky top-0 z-30 flex min-h-[58px] flex-wrap items-center justify-between gap-2 border-b border-[var(--line-mid)] bg-[var(--paper-2)] px-4 py-1.5 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to={localePath(locale, `/${cat.id}/`)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[color-mix(in_srgb,var(--cat)_30%,var(--line-mid))] bg-[var(--cat-tint)] text-[var(--cat)] shadow-[var(--sh-sm)]"
            title={catMeta.name}
          >
            <ToolIcon tool={tool} className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <Link
              to={localePath(locale, `/${cat.id}/`)}
              className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)] hover:text-[var(--accent)] hover:underline"
            >
              {catMeta.name}
            </Link>
            <h1 className="truncate text-sm font-bold tracking-tight sm:text-base">
              {toolTitle}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!starred) {
                trackToolEvent('tool_favorite', {
                  slug: tool.slug,
                  category: tool.primaryCategory,
                  locale,
                });
              }
              void toggleFavorite(tool.slug);
            }}
            aria-label={starred ? t(locale, 'toastFavRemoved') : t(locale, 'toastFavAdded')}
            className="ms-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] hover:bg-[var(--surface-2)]"
          >
            <Star className={`h-4 w-4 ${starred ? 'fill-amber-400 text-amber-500' : 'text-[var(--ink-3)]'}`} />
          </button>

          {/* Related Popover */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setRelatedOpen((v) => !v);
                setLocalOpen(false);
              }}
              className="brutal-btn px-2 py-1 text-xs"
            >
              <GitFork className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t(locale, 'related')}</span>
            </button>
            {relatedOpen && (
              <div className="brutal-card animate-pop-in absolute start-0 top-full mt-2 w-64 p-2 z-50">
                <div className="mono-label px-2 py-1 text-[var(--ink-3)]">{t(locale, 'youMayAlsoNeed')}</div>
                <div className="mt-1 space-y-0.5">
                  {related.map((r) => (
                    <Link
                      key={r.slug}
                      to={localePath(locale, `/tools/${r.slug}/`)}
                      onClick={() => setRelatedOpen(false)}
                      data-cat={r.primaryCategory}
                      className="flex items-center gap-2 rounded px-2 py-1.5 text-xs font-bold hover:bg-[var(--cat-soft)]"
                    >
                      <ToolIcon tool={r} className="h-3.5 w-3.5 shrink-0 text-[var(--cat)]" />
                      <span className="truncate">{getToolTitle(r, locale)}</span>
                    </Link>
                  ))}
                  <Link
                    to={localePath(locale, `/${cat.id}/`)}
                    onClick={() => setRelatedOpen(false)}
                    className="mt-1 block border-t border-[var(--line-soft)] px-2 pt-2 pb-1 text-xs font-black underline"
                  >
                    {t(locale, 'allCategoryTools', { cat: catMeta.name })}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Actions + Language Switcher + Local Pill */}
        <div className="flex items-center gap-2">
          {headerActions}
          {tool.mcpTool && (
            <Link
              to={localePath(locale, '/mcp/')}
              className="hidden items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--accent)] transition-colors hover:opacity-90 sm:inline-flex"
              title={`MCP: ${tool.mcpTool}`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>MCP: {tool.mcpTool} →</span>
            </Link>
          )}
          <LanguageSwitcher
            onOpen={() => {
              setRelatedOpen(false);
              setLocalOpen(false);
            }}
          />
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setLocalOpen((v) => !v);
                setRelatedOpen(false);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300 [[data-theme=dark]_&]:text-emerald-300"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>{t(locale, 'localBadge')}</span>
            </button>
            {localOpen && (
              <div className="brutal-card animate-pop-in absolute end-0 top-full z-50 mt-2 w-72 p-4">
                <div className="text-sm font-bold text-[var(--ink)]">{t(locale, 'localTitle')}</div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'localDesc')}</p>
                <Link
                  to={localePath(locale, '/privacy/')}
                  className="mt-2 inline-block text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  {t(locale, 'howItWorks')}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Tool Workspace */}
      <div className="flex-1 p-3 sm:p-5">
        <div className="mx-auto max-w-6xl">
          <EngineErrorBoundary resetKey={tool.slug}>
            <Suspense
              fallback={
                <div className="brutal-card flex min-h-[260px] items-center justify-center gap-2.5 text-sm font-bold text-[var(--ink-2)]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{t(locale, 'loadingTool')}</span>
                </div>
              }
            >
              <LazyEngine
                key={tool.slug}
                tool={tool}
                initialFile={slugHandoff.slug === tool.slug ? slugHandoff.file : null}
                initialText={slugHandoff.slug === tool.slug ? slugHandoff.text : null}
                onStatusChange={setStatusText}
                onRegisterActions={setHeaderActions}
              />
            </Suspense>
          </EngineErrorBoundary>
        </div>
      </div>

      {/* Live Telemetry Status Footer */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line-mid)] bg-[var(--paper-2)] px-4 py-2 font-mono text-[11px] text-[var(--ink-2)] backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
          <span>{statusText}</span>
        </div>
        <span>{t(locale, 'runsInBrowser')}</span>
      </div>

      {/* Below-the-fold Guide, FAQ & Related Grid */}
      <section className="no-print border-t border-[var(--line-mid)] bg-[var(--surface)] px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-8">
          {/* Answer-First Overview + Supported Formats + MCP Pill */}
          <div className="brutal-card bg-[var(--cat-tint)] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[color-mix(in_srgb,var(--cat)_30%,var(--line-mid))] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--cat)]">
                  {t(locale, 'overviewBadge')}
                </span>
                <span className="font-mono text-xs font-semibold text-[var(--ink-2)]">
                  {catMeta.name} · {t(locale, 'clientSideBadge')}
                </span>
              </div>
              {tool.mcpTool && (
                <Link
                  to={localePath(locale, '/mcp/')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] px-3 py-1 font-mono text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span>
                    {t(locale, 'availableInMcp')}: {tool.mcpTool} →
                  </span>
                </Link>
              )}
            </div>
            <p className="text-sm leading-relaxed text-[var(--ink)]">{guide.summary}</p>
            {tool.supportedFormats && tool.supportedFormats.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="font-mono text-[11px] font-bold uppercase text-[var(--ink-3)]">
                  {t(locale, 'formatsLabel')}:
                </span>
                {tool.supportedFormats.map((fmt) => (
                  <span
                    key={fmt}
                    className="rounded-full border border-[var(--line-mid)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-2)]"
                  >
                    {fmt}
                  </span>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
              <div className="rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-3 py-2">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  {t(locale, 'specExecution')}
                </div>
                <div className="mt-0.5 text-xs font-bold text-[var(--ink)]">{t(locale, 'specExecutionVal')}</div>
              </div>
              <div className="rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-3 py-2">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  {t(locale, 'specPrivacy')}
                </div>
                <div className="mt-0.5 text-xs font-bold text-emerald-700 [[data-theme=dark]_&]:text-emerald-300">
                  {t(locale, 'specPrivacyVal')}
                </div>
              </div>
              <div className="rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-3 py-2">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  {t(locale, 'specAccess')}
                </div>
                <div className="mt-0.5 text-xs font-bold text-[var(--ink)]">{t(locale, 'specAccessVal')}</div>
              </div>
              <div className="rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-3 py-2">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
                  {t(locale, 'specMcpTool')}
                </div>
                <Link
                  to={localePath(locale, '/mcp/')}
                  className="mt-0.5 block truncate font-mono text-xs font-bold text-[var(--accent)] hover:underline"
                >
                  {tool.mcpTool ?? 'catalog_search'}
                </Link>
              </div>
            </div>
          </div>

          {locale === 'en' && tool.referenceSections && tool.referenceSections.length > 0 && (
            <div className="space-y-6">
              {tool.referenceSections.map((sec, sIdx) => (
                <div key={sIdx} className="brutal-card p-5 space-y-3">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{sec.heading}</h2>
                    {sec.intro && (
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{sec.intro}</p>
                    )}
                  </div>
                  <div className="overflow-x-auto rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-[var(--line-mid)] bg-[var(--surface-2)] font-mono text-[11px] uppercase text-[var(--ink-2)]">
                        <tr>
                          {sec.columns.map((col, cIdx) => (
                            <th key={cIdx} className="px-3 py-2 font-semibold">
                              {col}
                            </th>
                          ))}
                          {sec.rows.some((r) => r.copyValue) && (
                            <th className="w-20 px-3 py-2 text-right font-semibold">Action</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {sec.rows.map((row, rIdx) => {
                          const rowKey = `${sIdx}-${rIdx}`;
                          const isCopied = copiedRefKey === rowKey;
                          const hasCopyCol = sec.rows.some((r) => r.copyValue);
                          return (
                            <tr
                              key={rIdx}
                              className="border-b border-[var(--line-soft)] last:border-b-0 hover:bg-[var(--cat-tint)]"
                            >
                              {row.cells.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`px-3 py-2 align-top text-[var(--ink)] ${
                                    cIdx === 0 ? 'font-mono font-semibold' : 'text-[var(--ink-2)]'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                              {hasCopyCol && (
                                <td className="px-3 py-2 text-right align-top">
                                  {row.copyValue && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard.writeText(row.copyValue!);
                                        setCopiedRefKey(rowKey);
                                        setTimeout(() => {
                                          setCopiedRefKey((cur) => (cur === rowKey ? null : cur));
                                        }, 1500);
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[var(--line-mid)] bg-[var(--surface)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                    >
                                      {isCopied ? (
                                        <>
                                          <Check className="h-3 w-3 text-[var(--success)]" />
                                          <span>Copied</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          <span>Copy</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">
                {t(locale, 'howToUse')} {toolTitle}
              </h2>
              <ol className="space-y-2">
                {guide.steps.map((step, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3 text-sm"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-mono text-[11px] font-bold text-[var(--accent-fg)]">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{t(locale, 'faqTitle')}</h2>
              <div className="space-y-2">
                {guide.faqs.map((f, i) => (
                  <div
                    key={i}
                    className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3"
                  >
                    <div className="text-sm font-bold text-[var(--ink)]">{f.q}</div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{f.a}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{t(locale, 'relatedTools')}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((r) => (
                <Link
                  key={r.slug}
                  to={localePath(locale, `/tools/${r.slug}/`)}
                  data-cat={r.primaryCategory}
                  className="brutal-card brutal-card-interactive flex items-start gap-3 p-3.5"
                >
                  <ToolIconBadge tool={r} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-[var(--ink)]">{getToolTitle(r, locale)}</div>
                    <div className="mt-1 line-clamp-2 text-xs text-[var(--ink-2)]">
                      {getToolDescription(r, locale)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
