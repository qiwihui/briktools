import { useEffect } from 'react';
import { BRAND } from '../config/brand';
import { LOCALES } from '../i18n/translations';
import type { LocaleCode } from '../types/tool';

export interface DocumentMetaOptions {
  title: string;
  description: string;
  pathWithoutLocale: string;
  locale: LocaleCode;
  ogType?: 'website' | 'article';
}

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
  locale,
  ogType = 'website',
}: DocumentMetaOptions): void {
  useEffect(() => {
    const canonical = buildCanonicalUrl(pathWithoutLocale, locale);
    const enUrl = buildCanonicalUrl(pathWithoutLocale, 'en');

    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.title = title;

    upsertMeta('name', 'description', description);
    upsertLink('canonical', canonical);

    for (const l of LOCALES) {
      upsertLink('alternate', buildCanonicalUrl(pathWithoutLocale, l.code), l.code);
    }
    upsertLink('alternate', enUrl, 'x-default');

    upsertMeta('property', 'og:site_name', BRAND.name);
    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonical);

    upsertMeta('name', 'twitter:card', 'summary');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
  }, [title, description, pathWithoutLocale, locale, ogType]);
}
