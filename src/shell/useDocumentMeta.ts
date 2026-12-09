import { useEffect } from 'react';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { isRtlLocale, LOCALES } from '../i18n/translations';
import type { LocaleCode } from '../types/tool';

export interface DocumentMetaOptions {
  title: string;
  description: string;
  pathWithoutLocale: string;
  canonicalPathWithoutLocale?: string;
  locale: LocaleCode;
  ogType?: 'website' | 'article';
  ogImage?: string;
  robots?: string;
}

const DEFAULT_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1';

export function normalizeRoutePath(pathWithoutLocale: string): string {
  const withSlash = pathWithoutLocale.startsWith('/') ? pathWithoutLocale : `/${pathWithoutLocale}`;
  if (withSlash === '/') return '/';
  return withSlash.endsWith('/') ? withSlash : `${withSlash}/`;
}

export function buildCanonicalUrl(pathWithoutLocale: string, locale: LocaleCode): string {
  const norm = normalizeRoutePath(pathWithoutLocale);
  if (locale === 'en') return `${BRAND.siteUrl}${norm}`;
  return `${BRAND.siteUrl}/${locale}${norm}`;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) el.setAttribute('hreflang', hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function useDocumentMeta({
  title,
  description,
  pathWithoutLocale,
  canonicalPathWithoutLocale,
  locale,
  ogType = 'website',
  ogImage = BRAND.ogImageDefault,
  robots = DEFAULT_ROBOTS,
}: DocumentMetaOptions): void {
  useEffect(() => {
    const canonicalPath = canonicalPathWithoutLocale ?? pathWithoutLocale;
    const canonical = buildCanonicalUrl(canonicalPath, locale);
    const enUrl = buildCanonicalUrl(canonicalPath, 'en');
    const ogLocale = seoContent.locales[locale]?.ogLocale ?? 'en_US';
    const resolvedOgImage =
      ogImage.startsWith('http://') || ogImage.startsWith('https://')
        ? ogImage
        : `${BRAND.siteUrl}${ogImage.startsWith('/') ? ogImage : `/${ogImage}`}`;

    document.documentElement.lang = locale;
    document.documentElement.dir = isRtlLocale(locale) ? 'rtl' : 'ltr';
    document.title = title;

    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robots);
    upsertLink('canonical', canonical);

    for (const l of LOCALES) {
      upsertLink('alternate', buildCanonicalUrl(canonicalPath, l.code), l.code);
    }
    upsertLink('alternate', enUrl, 'x-default');

    upsertMeta('property', 'og:site_name', BRAND.name);
    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:locale', ogLocale);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('property', 'og:image', resolvedOgImage);
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');

    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:site', BRAND.authorHandle);
    upsertMeta('name', 'twitter:creator', BRAND.authorHandle);
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', resolvedOgImage);
  }, [title, description, pathWithoutLocale, canonicalPathWithoutLocale, locale, ogType, ogImage, robots]);
}
