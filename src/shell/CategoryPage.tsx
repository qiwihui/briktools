import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Search, Star, Terminal } from 'lucide-react';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { getCategoryMeta, localePath, t } from '../i18n/translations';
import {
  getCategoryGeoLocalized,
  getToolDescription,
  getToolTitle,
  matchesToolQuery,
} from '../i18n/toolsI18n';
import { CATEGORY_MAP, getToolsForCategory, TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import type { CategoryId, InputKind } from '../types/tool';
import { CategoryIcon } from './CategoryIcon';
import { ToolIcon, ToolIconBadge } from './ToolIcon';
import { useDocumentMeta } from './useDocumentMeta';

type SortMode = 'recommended' | 'popular' | 'recent' | 'az';

interface CategoryGeoRow {
  task: string;
  toolSlug: string;
  toolTitle: string;
  formats: string;
  mcpTool?: string;
}

interface CategoryGeoEntry {
  summary: string;
  runtimeStack: string;
  comparisonRows: CategoryGeoRow[];
  faqs: { q: string; a: string }[];
}

export const CategoryPage: React.FC<{ forcedCategory?: CategoryId }> = ({ forcedCategory }) => {
  const params = useParams<{ category?: string }>();
  const categoryId = (forcedCategory ?? params.category ?? 'images') as CategoryId;
  const cat = CATEGORY_MAP[categoryId] ?? CATEGORY_MAP.images;

  const { settings, isFavorite, toggleFavorite, recentTools } = useApp();
  const locale = settings.locale;

  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('recommended');
  const [inputFilter, setInputFilter] = useState<string>('all');

  const allTools = useMemo(() => getToolsForCategory(cat.id), [cat.id]);
  const localeSeo = seoContent.locales[locale] ?? seoContent.locales.en;
  const catMeta = getCategoryMeta(locale, cat.id);
  const categoryGeo = useMemo(
    () => getCategoryGeoLocalized(cat.id, locale, TOOL_BY_SLUG) as CategoryGeoEntry | undefined,
    [cat.id, locale]
  );

  useDocumentMeta({
    title: `${catMeta.name} (${allTools.length} ${localeSeo.categoryToolsLabel}) — ${BRAND.name}`,
    description: `${catMeta.description} ${localeSeo.zeroUploadNote}`,
    pathWithoutLocale: `/${cat.id}/`,
    locale,
    ogImage: `/og/${cat.id}.png`,
  });

  const availableInputs = useMemo(() => {
    const set = new Set<InputKind>();
    allTools.forEach((tool) => tool.inputTypes.forEach((k) => set.add(k)));
    return Array.from(set);
  }, [allTools]);

  const recentOrderMap = useMemo(() => {
    const m = new Map<string, number>();
    recentTools.forEach((r, idx) => m.set(r.slug, idx));
    return m;
  }, [recentTools]);

  const filteredTools = useMemo(() => {
    const list = allTools.filter((tool) => {
      if (inputFilter !== 'all' && !tool.inputTypes.includes(inputFilter as InputKind)) return false;
      return matchesToolQuery(tool, filterText, locale);
    });

    if (sortBy === 'popular') {
      return [...list].sort((a, b) => a.popularRank - b.popularRank);
    }
    if (sortBy === 'az') {
      return [...list].sort((a, b) =>
        getToolTitle(a, locale).localeCompare(getToolTitle(b, locale), locale)
      );
    }
    if (sortBy === 'recent') {
      return [...list].sort((a, b) => {
        const ra = recentOrderMap.get(a.slug) ?? 9999;
        const rb = recentOrderMap.get(b.slug) ?? 9999;
        return ra - rb || a.recommendedRank - b.recommendedRank;
      });
    }
    return list;
  }, [allTools, filterText, inputFilter, sortBy, recentOrderMap, locale]);

  return (
    <div data-cat={cat.id} className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Category Header */}
      <div className="brutal-card bg-[var(--cat-tint)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-[color-mix(in_srgb,var(--cat)_30%,var(--line-mid))] bg-[var(--surface)] text-[var(--cat)] shadow-[var(--sh-sm)]">
              <CategoryIcon category={cat.id} className="h-6 w-6" />
            </span>
            <div>
              <div className="mono-label text-[var(--ink-3)]">
                {cat.index}/12 · {allTools.length} {t(locale, 'toolsCountLabel')}
              </div>
              <h1 className="display-heading text-2xl sm:text-3xl">{catMeta.name}</h1>
              <p className="mt-1 text-sm text-[var(--ink-2)]">{catMeta.description}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter, Sort & Input Type Pills */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={t(locale, 'filterToolsPlaceholder', { count: allTools.length })}
              className="brutal-input w-full ps-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['recommended', t(locale, 'recommended')],
                ['popular', t(locale, 'popular')],
                ['recent', t(locale, 'recentlyUsed')],
                ['az', t(locale, 'az')],
              ] as [SortMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSortBy(mode)}
                className={`cursor-pointer rounded-[10px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  sortBy === mode
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-sm)]'
                    : 'border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Input Type Filter Pills */}
        {availableInputs.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setInputFilter('all')}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                inputFilter === 'all'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-sm)]'
                  : 'border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--accent)]'
              }`}
            >
              {t(locale, 'filterAll')}
            </button>
            {availableInputs.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setInputFilter(kind)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  inputFilter === kind
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-sm)]'
                    : 'border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--accent)]'
                }`}
              >
                {t(locale, 'worksWithPrefix')} {kind.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tool Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredTools.map((tool) => {
          const toolTitle = getToolTitle(tool, locale);
          const toolDesc = getToolDescription(tool, locale);
          return (
            <div
              key={tool.slug}
              data-cat={tool.primaryCategory}
              className="brutal-card brutal-card-interactive relative flex flex-col justify-between p-4 hover:bg-[var(--cat-tint)]"
            >
              <Link to={localePath(locale, `/tools/${tool.slug}/`)} className="flex items-start gap-3 pe-6">
                <ToolIconBadge tool={tool} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[var(--ink)]">{toolTitle}</div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{toolDesc}</p>
                </div>
              </Link>
              <button
                type="button"
                aria-label={`Star ${toolTitle}`}
                onClick={() => void toggleFavorite(tool.slug)}
                className="absolute end-3 top-3.5 cursor-pointer text-[var(--ink-4)] hover:text-amber-500"
              >
                <Star className={`h-4 w-4 ${isFavorite(tool.slug) ? 'fill-amber-400 text-amber-500' : ''}`} />
              </button>
            </div>
          );
        })}
      </div>

      {/* GEO Comparison & FAQ Hub */}
      {categoryGeo && (
        <section className="space-y-5 pt-2">
          <div className="brutal-card space-y-4 p-5 sm:p-6">
            <div className="space-y-1.5">
              <div className="mono-label text-[var(--ink-3)]">
                {catMeta.name} · {localeSeo.zeroUploadNote}
              </div>
              <h2 className="display-heading text-xl text-[var(--ink)] sm:text-2xl">
                {localeSeo.comparisonHeading ?? 'Popular tools & format comparison'}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--ink-2)]">{categoryGeo.summary}</p>
              <p className="font-mono text-xs text-[var(--ink-3)]">
                {t(locale, 'geoRuntimeLabel')}: {categoryGeo.runtimeStack}
              </p>
            </div>

            <div className="overflow-x-auto rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)]">
              <table className="w-full min-w-[600px] border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-[var(--line-mid)] bg-[var(--surface-2)] font-mono text-[11px] uppercase text-[var(--ink-2)]">
                    <th className="px-3.5 py-2.5">{t(locale, 'geoTaskCol')}</th>
                    <th className="px-3.5 py-2.5">{t(locale, 'geoToolCol')}</th>
                    <th className="px-3.5 py-2.5">{t(locale, 'geoFormatsCol')}</th>
                    <th className="px-3.5 py-2.5">{t(locale, 'geoMcpCol')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {categoryGeo.comparisonRows.map((row) => {
                    const rowTool = TOOL_BY_SLUG[row.toolSlug];
                    const formats = row.formats
                      .split(',')
                      .map((f) => f.trim())
                      .filter(Boolean);
                    return (
                      <tr key={row.toolSlug} className="align-middle hover:bg-[var(--surface)]">
                        <td className="px-3.5 py-3 text-[var(--ink)]">{row.task}</td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          <Link
                            to={localePath(locale, `/tools/${row.toolSlug}/`)}
                            className="inline-flex items-center gap-1.5 font-bold text-[var(--accent)] hover:underline"
                          >
                            {rowTool && <ToolIcon tool={rowTool} className="h-3.5 w-3.5 shrink-0 text-[var(--cat)]" />}
                            <span>{row.toolTitle}</span>
                          </Link>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="flex flex-wrap gap-1">
                            {formats.map((fmt) => (
                              <span
                                key={fmt}
                                className="rounded-full border border-[var(--line-mid)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-2)]"
                              >
                                {fmt}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 whitespace-nowrap">
                          {row.mcpTool ? (
                            <Link
                              to={localePath(locale, '/mcp/')}
                              className="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent)] hover:underline [[data-theme=dark]_&]:text-[var(--accent)]"
                            >
                              <Terminal className="h-3 w-3" />
                              <span>{row.mcpTool}</span>
                            </Link>
                          ) : (
                            <span className="font-mono text-[10px] text-[var(--ink-3)]">
                              {t(locale, 'geoBrowserUi')}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-lg font-bold tracking-tight text-[var(--ink)]">
              {localeSeo.faqHeading ?? t(locale, 'faqTitle')}
            </h3>
            <div className="grid gap-3 md:grid-cols-3">
              {categoryGeo.faqs.map((faq, idx) => (
                <div
                  key={idx}
                  className="brutal-card flex flex-col justify-between space-y-2 bg-[var(--field)] p-4"
                >
                  <div className="text-sm font-bold leading-snug text-[var(--ink)]">{faq.q}</div>
                  <p className="text-xs leading-relaxed text-[var(--ink-2)]">{faq.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
