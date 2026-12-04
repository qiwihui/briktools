import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Search, Star } from 'lucide-react';
import { BRAND } from '../config/brand';
import { localePath, t } from '../i18n/translations';
import { CATEGORY_MAP, getToolsForCategory } from '../registry';
import { useApp } from '../store/AppContext';
import type { CategoryId, InputKind } from '../types/tool';
import { CategoryIcon } from './CategoryIcon';
import { useDocumentMeta } from './useDocumentMeta';

type SortMode = 'recommended' | 'popular' | 'recent' | 'az';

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

  useDocumentMeta({
    title: `${cat.name} Tools (${allTools.length}) — ${BRAND.name}`,
    description: `${cat.description} ${allTools.length} free browser-based tools with zero file uploads.`,
    pathWithoutLocale: `/${cat.id}/`,
    locale,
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
    const q = filterText.trim().toLowerCase();
    const list = allTools.filter((tool) => {
      if (inputFilter !== 'all' && !tool.inputTypes.includes(inputFilter as InputKind)) return false;
      if (!q) return true;
      return (
        tool.title.toLowerCase().includes(q) ||
        tool.slug.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'popular') {
      return [...list].sort((a, b) => a.popularRank - b.popularRank);
    }
    if (sortBy === 'az') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortBy === 'recent') {
      return [...list].sort((a, b) => {
        const ra = recentOrderMap.get(a.slug) ?? 9999;
        const rb = recentOrderMap.get(b.slug) ?? 9999;
        return ra - rb || a.recommendedRank - b.recommendedRank;
      });
    }
    return list;
  }, [allTools, filterText, inputFilter, sortBy, recentOrderMap]);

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
                {cat.index}/12 · {allTools.length} TOOLS
              </div>
              <h1 className="display-heading text-2xl sm:text-3xl">{cat.name}</h1>
              <p className="mt-1 text-sm text-[var(--ink-2)]">{cat.description}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter, Sort & Input Type Pills */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-3)]" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${allTools.length} tools…`}
              className="brutal-input w-full pl-9"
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
              All
            </button>
            {availableInputs.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setInputFilter(kind)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                  inputFilter === kind
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-sm)]'
                    : 'border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--accent)]'
                }`}
              >
                Works with {kind.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tool Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredTools.map((tool) => (
          <div
            key={tool.slug}
            data-cat={tool.primaryCategory}
            className="brutal-card brutal-card-interactive relative flex flex-col justify-between p-4 hover:bg-[var(--cat-tint)]"
          >
            <Link to={localePath(locale, `/tools/${tool.slug}/`)} className="block pr-6">
              <div className="text-sm font-bold text-[var(--ink)]">{tool.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{tool.description}</p>
            </Link>
            <button
              type="button"
              aria-label={`Star ${tool.title}`}
              onClick={() => void toggleFavorite(tool.slug)}
              className="absolute right-3 top-3.5 cursor-pointer text-[var(--ink-4)] hover:text-amber-500"
            >
              <Star className={`h-4 w-4 ${isFavorite(tool.slug) ? 'fill-amber-400 text-amber-500' : ''}`} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
