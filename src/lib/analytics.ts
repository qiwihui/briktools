import { extractLocaleFromPathname, stripLocalePrefix } from '../i18n/translations';
import { CATEGORY_MAP, TOOL_BY_SLUG } from '../registry';
import type { CategoryId, LocaleCode } from '../types/tool';

declare global {
  interface Window {
    dataLayer?: Array<Record<string, unknown>>;
  }
}

export type PageType = 'home' | 'category' | 'tool' | 'static';

export interface RouteContext {
  locale: LocaleCode;
  pageType: PageType;
  toolSlug?: string;
  category?: string;
}

export type ToolAnalyticsAction = 'tool_open' | 'tool_export' | 'tool_copy' | 'tool_favorite';

let lastTrackedPath: string | null = null;

function pushDataLayer(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
}

/**
 * Resolve locale, page type, category, and tool slug from a route pathname.
 */
export function inferRouteContext(pathname: string): RouteContext {
  const locale = extractLocaleFromPathname(pathname);
  const inner = stripLocalePrefix(pathname);

  if (inner === '/') {
    return { locale, pageType: 'home' };
  }

  const toolMatch = inner.match(/^\/tools\/([^/]+)\/?$/);
  if (toolMatch) {
    const toolSlug = toolMatch[1];
    const tool = TOOL_BY_SLUG[toolSlug];
    return {
      locale,
      pageType: 'tool',
      toolSlug,
      ...(tool ? { category: tool.primaryCategory } : {}),
    };
  }

  const catMatch = inner.match(/^\/([^/]+)\/?$/);
  if (catMatch) {
    const candidate = catMatch[1] as CategoryId;
    if (CATEGORY_MAP[candidate]) {
      return { locale, pageType: 'category', category: candidate };
    }
  }

  return { locale, pageType: 'static' };
}

/**
 * Extract only the safe lowercase file extension for telemetry, never raw filenames.
 */
export function extractSafeFormat(filename: string): string | undefined {
  const idx = filename.lastIndexOf('.');
  if (idx < 0 || idx === filename.length - 1) return undefined;
  const ext = filename.slice(idx + 1).trim().toLowerCase();
  return /^[a-z0-9]{1,12}$/.test(ext) ? ext : undefined;
}

/**
 * Emit a virtual_page_view event on client-side SPA navigations.
 */
export function trackVirtualPageView(pathname: string, title: string): void {
  if (typeof window === 'undefined') return;
  if (lastTrackedPath === pathname) return;
  lastTrackedPath = pathname;

  const ctx = inferRouteContext(pathname);
  pushDataLayer({
    event: 'virtual_page_view',
    page_path: pathname,
    page_location: window.location.href,
    page_title: title,
    site_locale: ctx.locale,
    page_type: ctx.pageType,
    tool_slug: ctx.toolSlug,
    tool_category: ctx.category,
    output_format: undefined,
  });
}

/**
 * Emit a privacy-safe tool interaction event with no user payload or raw filenames.
 */
export function trackToolEvent(
  action: ToolAnalyticsAction,
  overrides?: { slug?: string; category?: string; locale?: string; format?: string }
): void {
  if (typeof window === 'undefined') return;
  const ctx = inferRouteContext(window.location.pathname);
  const locale = overrides?.locale ?? ctx.locale;
  const slug = overrides?.slug ?? ctx.toolSlug;
  const category = overrides?.category ?? ctx.category;
  const format = overrides?.format;

  pushDataLayer({
    event: action,
    site_locale: locale,
    tool_slug: slug,
    tool_category: category,
    output_format: format,
    page_path: undefined,
    page_location: undefined,
    page_title: undefined,
    page_type: undefined,
  });
}
