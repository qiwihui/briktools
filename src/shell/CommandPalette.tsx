import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Folder, Search, Star } from 'lucide-react';
import { getToolDescription, getToolTitle, matchesToolQuery } from '../i18n/toolsI18n';
import { getCategoryMeta, localePath, t } from '../i18n/translations';
import { CATEGORIES, getMostUsedTools, TOOL_BY_SLUG, TOOLS } from '../registry';
import { useApp } from '../store/AppContext';
import type { CategoryId, ToolDefinition } from '../types/tool';
import { CategoryIcon } from './CategoryIcon';
import { ToolIcon } from './ToolIcon';

interface PaletteOption {
  id: string;
  label: string;
  subtitle: string;
  path: string;
  kind: 'tool' | 'category' | 'page';
  catId?: CategoryId;
  tool?: ToolDefinition;
}

export const CommandPalette: React.FC = () => {
  const navigate = useNavigate();
  const { searchOpen, setSearchOpen, settings, recentTools, favorites } = useApp();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const locale = settings.locale;

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [searchOpen]);

  const options: PaletteOption[] = useMemo(() => {
    const q = query.trim();
    const ql = q.toLowerCase();
    const list: PaletteOption[] = [];

    const resolveCanonicalTool = (tool: ToolDefinition): ToolDefinition =>
      tool.canonicalSlug ? TOOL_BY_SLUG[tool.canonicalSlug] ?? tool : tool;

    if (!q) {
      for (const r of recentTools.slice(0, 4)) {
        const rawTool = TOOL_BY_SLUG[r.slug];
        const tool = rawTool ? resolveCanonicalTool(rawTool) : undefined;
        if (tool && !list.some((x) => x.path === `/tools/${tool.slug}/`)) {
          list.push({
            id: `recent-${tool.slug}`,
            label: getToolTitle(tool, locale),
            subtitle: `${getCategoryMeta(locale, tool.primaryCategory).name} · ${t(locale, 'recentlyUsedHeading')}`,
            path: `/tools/${tool.slug}/`,
            kind: 'tool',
            catId: tool.primaryCategory,
            tool,
          });
        }
      }
      for (const slug of favorites.slice(0, 4)) {
        const rawTool = TOOL_BY_SLUG[slug];
        const tool = rawTool ? resolveCanonicalTool(rawTool) : undefined;
        if (!tool || list.some((x) => x.path === `/tools/${tool.slug}/`)) continue;
        list.push({
          id: `fav-${tool.slug}`,
          label: getToolTitle(tool, locale),
          subtitle: `${getCategoryMeta(locale, tool.primaryCategory).name} · ${t(locale, 'favoritesHeading')}`,
          path: `/tools/${tool.slug}/`,
          kind: 'tool',
          catId: tool.primaryCategory,
          tool,
        });
      }
    }

    const matchedTools = q
      ? TOOLS.filter((tool) => matchesToolQuery(tool, q, locale))
          .map((tool) => {
            const locTitle = getToolTitle(tool, locale).toLowerCase();
            const enTitle = tool.title.toLowerCase();
            const slug = tool.slug.toLowerCase();
            let score = 0;
            if (slug === ql || locTitle === ql || enTitle === ql) score = 100;
            else if (locTitle.startsWith(ql) || enTitle.startsWith(ql) || slug.startsWith(ql)) score = 60;
            else if (locTitle.includes(ql) || enTitle.includes(ql) || slug.includes(ql)) score = 35;
            else score = 15;
            return { tool, score };
          })
          .sort(
            (a, b) =>
              b.score - a.score ||
              (a.tool.canonicalSlug ? 1 : 0) - (b.tool.canonicalSlug ? 1 : 0) ||
              a.tool.popularRank - b.tool.popularRank
          )
          .slice(0, 28)
          .map((x) => resolveCanonicalTool(x.tool))
      : getMostUsedTools().slice(0, 16);

    for (const tool of matchedTools) {
      if (list.some((x) => x.path === `/tools/${tool.slug}/`)) continue;
      list.push({
        id: `tool-${tool.slug}`,
        label: getToolTitle(tool, locale),
        subtitle: getToolDescription(tool, locale),
        path: `/tools/${tool.slug}/`,
        kind: 'tool',
        catId: tool.primaryCategory,
        tool,
      });
    }

    for (const cat of CATEGORIES) {
      const catMeta = getCategoryMeta(locale, cat.id);
      if (
        !ql ||
        catMeta.name.toLowerCase().includes(ql) ||
        catMeta.description.toLowerCase().includes(ql) ||
        cat.name.toLowerCase().includes(ql) ||
        cat.description.toLowerCase().includes(ql)
      ) {
        list.push({
          id: `cat-${cat.id}`,
          label: t(locale, 'allCategoryTools', { cat: catMeta.name }).replace(/\s*[→←]\s*$/, ''),
          subtitle: catMeta.description,
          path: `/${cat.id}/`,
          kind: 'category',
          catId: cat.id,
        });
      }
    }

    const staticPages: { id: string; label: string; subtitle: string; path: string; keywords: string }[] = [
      {
        id: 'pg-home',
        label: t(locale, 'dashboard'),
        subtitle: `${t(locale, 'home')} · ${t(locale, 'dropTitle')}`,
        path: '/',
        keywords: 'dashboard home drop',
      },
      {
        id: 'pg-pipelines',
        label: t(locale, 'pipelinesNav'),
        subtitle: t(locale, 'pipelinesSubtitle'),
        path: '/pipelines/',
        keywords: 'pipelines workflow chain batch image webp exif text cleaner json yaml csv',
      },
      {
        id: 'pg-recent',
        label: t(locale, 'recent'),
        subtitle: t(locale, 'recentSubtitle'),
        path: '/recent/',
        keywords: 'recent history files',
      },
      {
        id: 'pg-fav',
        label: t(locale, 'favorites'),
        subtitle: t(locale, 'favoritesSubtitle'),
        path: '/favorites/',
        keywords: 'favorites starred',
      },
      {
        id: 'pg-settings',
        label: t(locale, 'settings'),
        subtitle: t(locale, 'settingsSubtitle'),
        path: '/settings/',
        keywords: 'settings theme storage language',
      },
      {
        id: 'pg-privacy',
        label: t(locale, 'privacy'),
        subtitle: t(locale, 'localDesc'),
        path: '/privacy/',
        keywords: 'privacy local zero upload',
      },
      {
        id: 'pg-terms',
        label: t(locale, 'terms'),
        subtitle: 'BrikTools & MCP usage terms',
        path: '/terms/',
        keywords: 'terms of service legal license',
      },
    ];

    for (const pg of staticPages) {
      if (
        !ql ||
        pg.label.toLowerCase().includes(ql) ||
        pg.subtitle.toLowerCase().includes(ql) ||
        pg.keywords.includes(ql)
      ) {
        list.push({ id: pg.id, label: pg.label, subtitle: pg.subtitle, path: pg.path, kind: 'page' });
      }
    }

    return list;
  }, [query, recentTools, favorites, locale]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!searchOpen) return null;

  const selectOption = (opt: PaletteOption) => {
    setSearchOpen(false);
    navigate(localePath(locale, opt.path));
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-start justify-center bg-slate-950/45 p-4 pt-16 backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setSearchOpen(false);
      }}
    >
      <div
        className="brutal-card animate-pop-in w-full max-w-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={t(locale, 'searchPlaceholder')}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--line-mid)] bg-[var(--field)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--ink-3)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(locale, 'searchPlaceholder')}
            className="w-full bg-transparent text-sm font-medium text-[var(--ink)] outline-none placeholder:text-[var(--ink-4)]"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(i + 1, options.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && options[activeIndex]) {
                e.preventDefault();
                selectOption(options[activeIndex]);
              }
            }}
          />
          <span className="brutal-kbd">ESC</span>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2" role="listbox">
          {options.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--ink-3)]">
              {t(locale, 'noToolsFound', { query })}
            </div>
          ) : (
            options.map((opt, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectOption(opt)}
                  data-cat={opt.catId}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-[var(--r)] px-3 py-2 text-start transition-colors ${
                    isActive ? 'bg-[var(--cat-soft,var(--surface-2))]' : 'hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[color-mix(in_srgb,var(--cat,var(--accent))_28%,var(--line-mid))] bg-[var(--cat-tint,var(--surface-2))] text-[var(--cat,var(--accent))]">
                    {opt.tool ? (
                      <ToolIcon tool={opt.tool} className="h-4 w-4" />
                    ) : opt.catId ? (
                      <CategoryIcon category={opt.catId} className="h-4 w-4" />
                    ) : opt.id.includes('recent') ? (
                      <Clock className="h-4 w-4" />
                    ) : opt.id.includes('fav') ? (
                      <Star className="h-4 w-4" />
                    ) : (
                      <Folder className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-[var(--ink)]">{opt.label}</div>
                    <div className="truncate text-xs text-[var(--ink-3)]">{opt.subtitle}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--line-mid)] bg-[var(--surface-2)] px-4 py-2 font-mono text-[11px] text-[var(--ink-3)]">
          <span>{t(locale, 'paletteNavHint')}</span>
          <span>{t(locale, 'paletteFooterRight')}</span>
        </div>
      </div>
    </div>
  );
};
