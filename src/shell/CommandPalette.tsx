import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, Folder, Search, Star } from 'lucide-react';
import { localePath, t } from '../i18n/translations';
import { CATEGORIES, CATEGORY_MAP, searchTools, TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import { CategoryIcon } from './CategoryIcon';

interface PaletteOption {
  id: string;
  label: string;
  subtitle: string;
  path: string;
  kind: 'tool' | 'category' | 'page';
  catId?: keyof typeof CATEGORY_MAP;
}

export const CommandPalette: React.FC = () => {
  const navigate = useNavigate();
  const { searchOpen, setSearchOpen, settings, recentTools, favorites } = useApp();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [searchOpen]);

  const options: PaletteOption[] = useMemo(() => {
    const q = query.trim();
    const list: PaletteOption[] = [];

    if (!q) {
      for (const r of recentTools.slice(0, 4)) {
        const tool = TOOL_BY_SLUG[r.slug];
        if (tool) {
          list.push({
            id: `recent-${tool.slug}`,
            label: tool.title,
            subtitle: `${CATEGORY_MAP[tool.primaryCategory].name} · Recently used`,
            path: `/tools/${tool.slug}/`,
            kind: 'tool',
            catId: tool.primaryCategory,
          });
        }
      }
      for (const slug of favorites.slice(0, 4)) {
        if (list.some((x) => x.path === `/tools/${slug}/`)) continue;
        const tool = TOOL_BY_SLUG[slug];
        if (tool) {
          list.push({
            id: `fav-${tool.slug}`,
            label: tool.title,
            subtitle: `${CATEGORY_MAP[tool.primaryCategory].name} · Favorite`,
            path: `/tools/${tool.slug}/`,
            kind: 'tool',
            catId: tool.primaryCategory,
          });
        }
      }
    }

    const matchedTools = searchTools(q, q ? 28 : 16);
    for (const tool of matchedTools) {
      if (list.some((x) => x.path === `/tools/${tool.slug}/`)) continue;
      list.push({
        id: `tool-${tool.slug}`,
        label: tool.title,
        subtitle: tool.description,
        path: `/tools/${tool.slug}/`,
        kind: 'tool',
        catId: tool.primaryCategory,
      });
    }

    const ql = q.toLowerCase();
    for (const cat of CATEGORIES) {
      if (!ql || cat.name.toLowerCase().includes(ql) || cat.description.toLowerCase().includes(ql)) {
        list.push({
          id: `cat-${cat.id}`,
          label: `${cat.name} tools`,
          subtitle: cat.description,
          path: `/${cat.id}/`,
          kind: 'category',
          catId: cat.id,
        });
      }
    }

    if (!ql || 'settings privacy recent favorites contact'.includes(ql)) {
      list.push(
        { id: 'pg-home', label: 'Dashboard', subtitle: 'Home & Universal Drop', path: '/', kind: 'page' },
        { id: 'pg-recent', label: 'Recent', subtitle: 'Recent files and tools', path: '/recent/', kind: 'page' },
        { id: 'pg-fav', label: 'Favorites', subtitle: 'Your starred tools', path: '/favorites/', kind: 'page' },
        { id: 'pg-settings', label: 'Settings', subtitle: 'Theme, storage & local data', path: '/settings/', kind: 'page' },
        { id: 'pg-privacy', label: 'Privacy Center', subtitle: 'How local browser processing works', path: '/privacy/', kind: 'page' }
      );
    }

    return list;
  }, [query, recentTools, favorites]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!searchOpen) return null;

  const selectOption = (opt: PaletteOption) => {
    setSearchOpen(false);
    navigate(localePath(settings.locale, opt.path));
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
        aria-label="Search everything"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--line-mid)] bg-[var(--field)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--ink-3)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(settings.locale, 'searchPlaceholder')}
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
              No tools found for “{query}”.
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
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-[var(--r)] px-3 py-2 text-left transition-colors ${
                    isActive ? 'bg-[var(--cat-soft,var(--surface-2))]' : 'hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[color-mix(in_srgb,var(--cat,var(--accent))_28%,var(--line-mid))] bg-[var(--cat-tint,var(--surface-2))] text-[var(--cat,var(--accent))]">
                    {opt.catId ? (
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
          <span>↑ ↓ navigate · ↵ open</span>
          <span>546 TOOLS · RUNS LOCALLY</span>
        </div>
      </div>
    </div>
  );
};
