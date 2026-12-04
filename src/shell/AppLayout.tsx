import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Grid,
  Home,
  Languages,
  Moon,
  PanelLeft,
  Search,
  Settings,
  Shield,
  Star,
  Sun,
  Terminal,
} from 'lucide-react';
import { BRAND } from '../config/brand';
import { LOCALES, localePath, t } from '../i18n/translations';
import { CATEGORIES, CATEGORY_LISTINGS, TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import { detectFileKind } from '../store/fileDetector';
import type { CategoryId, LocaleCode } from '../types/tool';
import { BrandLogo } from './CategoryIcon';
import { CommandPalette } from './CommandPalette';
import { ShortcutsModal } from './ShortcutsModal';
import { useDocumentMeta } from './useDocumentMeta';

const XMarkIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const GitHubMarkIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
  </svg>
);

const STATIC_ROUTE_META: Record<string, { title: string; description: string }> = {
  '/recent/': {
    title: `Recent — ${BRAND.name}`,
    description: `Recently opened files and tools stored locally in your browser on ${BRAND.name}.`,
  },
  '/favorites/': {
    title: `Favorites — ${BRAND.name}`,
    description: `Starred ${BRAND.name} tools saved locally in your browser IndexedDB.`,
  },
  '/settings/': {
    title: `Settings — ${BRAND.name}`,
    description: `Appearance, language, and local browser storage controls for ${BRAND.name}.`,
  },
  '/privacy/': {
    title: `Privacy Center — ${BRAND.name}`,
    description: `Zero-upload browser architecture: every ${BRAND.name} tool processes data locally on your device.`,
  },
  '/contact/': {
    title: `Contact & Support — ${BRAND.name}`,
    description: `Connect with ${BRAND.authorName} (${BRAND.authorHandle}), report edge cases, or suggest new zero-upload browser tools.`,
  },
};

const StaticRouteMetaSync: React.FC<{ path: string; locale: LocaleCode }> = ({ path, locale }) => {
  const meta = STATIC_ROUTE_META[path];
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    pathWithoutLocale: path,
    locale,
  });
  return null;
};

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    settings,
    resolvedTheme,
    toggleTheme,
    setLocale,
    toggleSidebar,
    setSearchOpen,
    setShortcutsOpen,
    setPendingFile,
    setPendingText,
    registerFile,
    showToast,
  } = useApp();

  const [expandedCat, setExpandedCat] = useState<CategoryId | null>(null);
  const [localPopoverOpen, setLocalPopoverOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const openFileRef = useRef<HTMLInputElement>(null);

  const locale = settings.locale;
  const collapsed = settings.sidebarCollapsed;

  const stripLocale = (pathname: string) => {
    const parts = pathname.split('/').filter(Boolean);
    if (parts[0] && LOCALES.some((l) => l.code === parts[0] && l.code !== 'en')) {
      return '/' + parts.slice(1).join('/') + (pathname.endsWith('/') && parts.length > 1 ? '/' : '');
    }
    return pathname;
  };

  const routePath = stripLocale(location.pathname);

  const handleLocaleChange = (nextLocale: LocaleCode) => {
    setLocale(nextLocale);
    setLangMenuOpen(false);
    navigate(localePath(nextLocale, routePath));
  };

  const handleGlobalFile = (file: File) => {
    void registerFile(file);
    const info = detectFileKind(file);
    setPendingFile(file);
    const targetSlug = info.suggestedSlugs[0] || 'file-inspector';
    navigate(localePath(locale, `/tools/${targetSlug}/`));
  };

  // Global keyboard shortcuts (⌘K, ⌘O, Shift+?) and global paste (⌘V)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      } else if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openFileRef.current?.click();
      } else if (e.shiftKey && e.key === '?') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !(e.target as HTMLElement)?.isContentEditable) {
          e.preventDefault();
          setShortcutsOpen(true);
        }
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        e.preventDefault();
        handleGlobalFile(files[0]);
        return;
      }
      const text = e.clipboardData?.getData('text');
      if (text && text.trim()) {
        if (routePath === '/' || routePath === '') {
          e.preventDefault();
          setPendingText(text);
          const trimmed = text.trim();
          if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            navigate(localePath(locale, '/tools/json-studio/'));
          } else if (trimmed.includes(',') && trimmed.includes('\n')) {
            navigate(localePath(locale, '/tools/csv-studio/'));
          } else {
            navigate(localePath(locale, '/tools/word-counter/'));
          }
          showToast('Pasted content opened locally');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  });

  // Close popovers on outside click
  useEffect(() => {
    const close = () => {
      setLocalPopoverOpen(false);
      setLangMenuOpen(false);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const isToolRoute = routePath.startsWith('/tools/');

  return (
    <div className="min-h-screen text-[var(--ink)] md:flex">
      {STATIC_ROUTE_META[routePath] ? (
        <StaticRouteMetaSync path={routePath} locale={locale} />
      ) : null}
      <input
        ref={openFileRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleGlobalFile(f);
          e.target.value = '';
        }}
      />

      {/* Desktop Sticky Left Frosted Sidebar */}
      <aside
        className={`no-print hidden flex-col border-e border-[var(--line-mid)] bg-[var(--paper-2)] backdrop-blur-md transition-[width] duration-150 md:sticky md:top-0 md:flex md:h-screen md:shrink-0 ${
          collapsed ? 'w-[64px]' : 'w-[256px]'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-[58px] items-center justify-between border-b border-[var(--line-soft)] px-3.5">
          <Link
            to={localePath(locale, '/')}
            className="flex items-center gap-2.5 overflow-hidden"
            title={`${BRAND.name} Home`}
          >
            <BrandLogo size={26} />
            {!collapsed && (
              <span className="truncate text-[15px] font-bold tracking-tight text-[var(--ink)]">
                {BRAND.name}
              </span>
            )}
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Collapse sidebar"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[8px] border border-transparent text-[var(--ink-3)] hover:border-[var(--line-mid)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Sidebar Scroll Content */}
        <div className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
          {collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Expand sidebar"
              className="mb-1 flex w-full cursor-pointer items-center justify-center rounded-[12px] py-2 text-[var(--ink-2)] hover:bg-[var(--surface)]"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}

          {/* Quick Search Trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Search everything (⌘K)"
            className={`mb-2.5 flex w-full cursor-pointer items-center rounded-[12px] border border-[var(--line-mid)] bg-[var(--surface)] px-2.5 py-2 text-xs font-medium shadow-[var(--sh-sm)] transition-colors hover:border-[var(--accent)] ${
              collapsed ? 'justify-center px-0' : 'justify-between'
            }`}
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 text-[var(--ink-3)]" />
              {!collapsed && <span className="text-[var(--ink-3)]">Search 546 tools…</span>}
            </span>
            {!collapsed && <span className="brutal-kbd">⌘K</span>}
          </button>

          {/* Primary Nav */}
          {[
            { path: '/', label: t(locale, 'home'), icon: <Home className="h-4 w-4" /> },
            { path: '/recent/', label: t(locale, 'recent'), icon: <Clock className="h-4 w-4" /> },
            { path: '/favorites/', label: t(locale, 'favorites'), icon: <Star className="h-4 w-4" /> },
            { path: '/mcp/', label: 'MCP / AI', icon: <Terminal className="h-4 w-4" /> },
          ].map((item) => {
            const active = routePath === item.path || (item.path === '/mcp/' && routePath === '/mcp');
            return (
              <Link
                key={item.path}
                to={localePath(locale, item.path)}
                title={item.label}
                className={`flex items-center gap-2.5 rounded-[12px] border px-2.5 py-1.5 text-[13px] transition-colors ${
                  collapsed ? 'justify-center px-0' : ''
                } ${
                  active
                    ? 'border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                    : 'border-transparent font-medium text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]'
                }`}
              >
                {item.icon}
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}

          <div className="my-2.5 border-t border-[var(--line-soft)]" />

          {!collapsed && (
            <div className="flex items-center justify-between px-2.5 pb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-3)]">
              <span>Categories</span>
              <span>{CATEGORIES.length}</span>
            </div>
          )}

          {/* 12 Categories with Colored Dot Indicators */}
          {CATEGORIES.map((cat) => {
            const catActive = routePath === `/${cat.id}/`;
            const isExpanded = expandedCat === cat.id && !collapsed;
            const totalInCat = CATEGORY_LISTINGS[cat.id]?.length ?? 0;

            return (
              <div key={cat.id} data-cat={cat.id}>
                <div className="flex items-center">
                  <Link
                    to={localePath(locale, `/${cat.id}/`)}
                    title={cat.name}
                    className={`flex flex-1 items-center gap-2.5 rounded-[12px] border px-2.5 py-1.5 text-[13px] transition-colors ${
                      collapsed ? 'justify-center px-0 py-2' : ''
                    } ${
                      catActive
                        ? 'border-[color-mix(in_srgb,var(--cat)_35%,var(--line-mid))] bg-[var(--cat-tint)] font-semibold text-[var(--ink)] shadow-[var(--sh-sm)]'
                        : 'border-transparent font-medium text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--cat)] ${
                        catActive ? 'ring-2 ring-[var(--cat-soft)]' : ''
                      }`}
                    />
                    {!collapsed && (
                      <>
                        <span className="flex-1 truncate">{cat.name}</span>
                        <span className="font-mono text-[11px] text-[var(--ink-3)] tabular-nums">
                          {totalInCat}
                        </span>
                      </>
                    )}
                  </Link>
                  {!collapsed && (
                    <button
                      type="button"
                      aria-label={`Toggle ${cat.name} featured tools`}
                      onClick={() => setExpandedCat(isExpanded ? null : cat.id)}
                      className="ml-0.5 flex h-7 w-6 cursor-pointer items-center justify-center rounded-[8px] text-[var(--ink-3)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
                    >
                      <ChevronRight
                        className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                      />
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="ml-4 mt-1 space-y-0.5 border-l border-[var(--line-mid)] pl-2.5 pb-1">
                    {cat.featuredSlugs.map((slug) => {
                      const tool = TOOL_BY_SLUG[slug];
                      if (!tool) return null;
                      return (
                        <Link
                          key={slug}
                          to={localePath(locale, `/tools/${slug}/`)}
                          className="block truncate rounded-[8px] px-2 py-1 text-xs font-medium text-[var(--ink-2)] hover:bg-[var(--cat-soft)] hover:text-[var(--ink)]"
                        >
                          {tool.title}
                        </Link>
                      );
                    })}
                    <Link
                      to={localePath(locale, `/${cat.id}/`)}
                      className="block rounded-[8px] px-2 py-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      All {totalInCat} →
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Sidebar Footer */}
        <div className="space-y-2 border-t border-[var(--line-soft)] p-2.5">
          {BRAND.showSupportButton && (
            <a
              href={BRAND.buyMeACoffeeUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t(locale, 'buyCoffee')}
              className={`flex items-center gap-2 rounded-[12px] border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-semibold text-amber-800 shadow-[var(--sh-sm)] transition-colors hover:bg-amber-500/20 [[data-theme=dark]_&]:text-amber-300 ${
                collapsed ? 'justify-center px-0' : ''
              }`}
            >
              <Coffee className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{t(locale, 'buyCoffee')}</span>}
            </a>
          )}
          <div className={`flex ${collapsed ? 'flex-col gap-1' : 'items-center justify-between pt-0.5'}`}>
            <a
              href={BRAND.xUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`X (${BRAND.authorHandle})`}
              aria-label={`X (${BRAND.authorHandle})`}
              className="flex items-center justify-center rounded-[8px] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <XMarkIcon className="h-3.5 w-3.5" />
            </a>
            <a
              href={BRAND.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`GitHub (${BRAND.authorName})`}
              aria-label={`GitHub (${BRAND.authorName})`}
              className="flex items-center justify-center rounded-[8px] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <GitHubMarkIcon className="h-4 w-4" />
            </a>
            <Link
              to={localePath(locale, '/mcp/')}
              title="MCP / AI"
              aria-label="MCP / AI"
              className="flex items-center justify-center rounded-[8px] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <Terminal className="h-4 w-4" />
            </Link>
            <Link
              to={localePath(locale, '/privacy/')}
              title={t(locale, 'privacy')}
              aria-label={t(locale, 'privacy')}
              className="flex items-center justify-center rounded-[8px] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <Shield className="h-4 w-4" />
            </Link>
            <Link
              to={localePath(locale, '/settings/')}
              title={t(locale, 'settings')}
              aria-label={t(locale, 'settings')}
              className="flex items-center justify-center rounded-[8px] p-1.5 text-[var(--ink-2)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* Top Sticky Frosted Bar */}
        {!isToolRoute && (
          <header className="no-print sticky top-0 z-30 flex h-[58px] items-center justify-between border-b border-[var(--line-mid)] bg-[var(--paper-2)] px-4 backdrop-blur-md">
            {/* Mobile Left Logo */}
            <div className="flex items-center gap-2 md:hidden">
              <Link to={localePath(locale, '/')} className="flex items-center gap-2">
                <BrandLogo size={24} />
                <span className="whitespace-nowrap text-sm font-bold tracking-tight">{BRAND.name}</span>
              </Link>
            </div>

            {/* Desktop Shortcut Pills */}
            <div className="hidden items-center gap-2 md:flex">
              <span className="mono-label mr-1 text-[var(--ink-3)]">{t(locale, 'dashboard')}</span>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-2)] shadow-[var(--sh-sm)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
              >
                <span>search</span>
                <span className="brutal-kbd">⌘K</span>
              </button>
              <button
                type="button"
                onClick={() => openFileRef.current?.click()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-2)] shadow-[var(--sh-sm)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
              >
                <span>open</span>
                <span className="brutal-kbd">⌘O</span>
              </button>
              <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--line-mid)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-2)]">
                <span>paste</span>
                <span className="brutal-kbd">⌘V</span>
              </span>
            </div>

            {/* Right Controls */}
            <div className="relative flex items-center gap-2">
              {/* Language Switcher */}
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setLangMenuOpen((v) => !v);
                    setLocalPopoverOpen(false);
                  }}
                  aria-label="Language"
                  className="brutal-btn px-2.5 py-1.5 text-xs"
                >
                  <Languages className="h-3.5 w-3.5" />
                  <span>{locale.toUpperCase()}</span>
                  <ChevronDown className="h-3 w-3" />
                </button>
                {langMenuOpen && (
                  <div className="brutal-card animate-pop-in absolute right-0 top-full z-50 mt-2 w-44 overflow-hidden p-1.5">
                    {LOCALES.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => handleLocaleChange(l.code)}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                          locale === l.code
                            ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                            : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <span>{l.native}</span>
                        <span className="font-mono text-[10px] opacity-75">{l.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Soft Emerald LOCAL Pill */}
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setLocalPopoverOpen((v) => !v);
                    setLangMenuOpen(false);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300 [[data-theme=dark]_&]:text-emerald-300"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>{t(locale, 'localBadge')}</span>
                </button>
                {localPopoverOpen && (
                  <div className="brutal-card animate-pop-in absolute right-0 top-full z-50 mt-2 w-72 p-4">
                    <div className="text-sm font-bold text-[var(--ink)]">{t(locale, 'localTitle')}</div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
                      {t(locale, 'localDesc')}
                    </p>
                    <Link
                      to={localePath(locale, '/privacy/')}
                      onClick={() => setLocalPopoverOpen(false)}
                      className="mt-2.5 inline-block text-xs font-semibold text-[var(--accent)] hover:underline"
                    >
                      {t(locale, 'howItWorks')}
                    </Link>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="brutal-btn hidden p-1.5 md:inline-flex"
              >
                {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <Link
                to={localePath(locale, '/settings/')}
                aria-label="Settings"
                className="brutal-btn hidden p-1.5 md:inline-flex"
              >
                <Settings className="h-4 w-4" />
              </Link>
              <a
                href={BRAND.buyMeACoffeeUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Buy me a coffee"
                className="inline-flex items-center justify-center rounded-[10px] border border-amber-500/35 bg-amber-500/15 p-1.5 text-amber-800 [[data-theme=dark]_&]:text-amber-300 md:hidden"
              >
                <Coffee className="h-4 w-4" />
              </a>
            </div>
          </header>
        )}

        <main className="flex-1 pb-20 md:pb-8">{children}</main>
      </div>

      {/* Mobile 5-slot Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed inset-x-0 bottom-0 z-40 grid h-14 grid-cols-5 items-center border-t border-[var(--line-mid)] bg-[var(--paper-2)] backdrop-blur-md md:hidden"
      >
        <Link
          to={localePath(locale, '/')}
          className={`flex flex-col items-center justify-center text-[10px] font-semibold ${
            routePath === '/' ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'
          }`}
        >
          <Home className="h-4 w-4" />
          <span>{t(locale, 'home')}</span>
        </Link>
        <Link
          to={localePath(locale, '/images/')}
          className="flex flex-col items-center justify-center text-[10px] font-semibold text-[var(--ink-3)]"
        >
          <Grid className="h-4 w-4" />
          <span>{t(locale, 'browse')}</span>
        </Link>
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search tools"
            className="-mt-4 flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-lg)]"
          >
            <Search className="h-5 w-5" />
          </button>
        </div>
        <Link
          to={localePath(locale, '/recent/')}
          className={`flex flex-col items-center justify-center text-[10px] font-semibold ${
            routePath === '/recent/' ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'
          }`}
        >
          <Clock className="h-4 w-4" />
          <span>{t(locale, 'recent')}</span>
        </Link>
        <Link
          to={localePath(locale, '/settings/')}
          className={`flex flex-col items-center justify-center text-[10px] font-semibold ${
            routePath === '/settings/' ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'
          }`}
        >
          <Settings className="h-4 w-4" />
          <span>{t(locale, 'settings')}</span>
        </Link>
      </nav>

      <CommandPalette />
      <ShortcutsModal />
    </div>
  );
};
