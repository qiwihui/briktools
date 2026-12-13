import seoContent from '../config/seo-content.json';
import type { CategoryId, LocaleCode, ToolDefinition } from '../types/tool';
import toolsI18nData from './toolsI18nData.json';
import { getCategoryMeta, t } from './translations';

type NonEnLocale = Exclude<LocaleCode, 'en'>;
type LocalizedEntry = {
  title: string;
  description: string;
  seoTitle?: string;
  seoDescription?: string;
  summary?: string;
  steps?: string[];
  faqs?: { q: string; a: string }[];
};
type FlagshipTable = Record<string, Partial<Record<NonEnLocale, LocalizedEntry>>>;
type GuideTemplate = {
  summary: string;
  steps: [string, string, string];
  faqs: { q: string; a: string }[];
};

const FLAGSHIP_TOOLS = toolsI18nData.flagshipTools as FlagshipTable;
const LOCALIZED_TITLES = (toolsI18nData.localizedTitles ?? {}) as Partial<
  Record<NonEnLocale, Record<string, string>>
>;
const DESC_TAIL_TEMPLATES = toolsI18nData.descTailTemplates as {
  enTail: string;
  map: Record<NonEnLocale, string>;
}[];
const TOKEN_GLOSSARY = toolsI18nData.tokenGlossary as Record<string, Record<NonEnLocale, string>>;
const GUIDE_TEMPLATES = toolsI18nData.guideTemplates as Record<NonEnLocale, GuideTemplate>;
const CATEGORY_FAQS = (toolsI18nData.categoryFaqs ?? {}) as Record<
  NonEnLocale,
  { q: string; a: string }[]
>;

function translateTitleWithGlossary(englishTitle: string, locale: NonEnLocale): string {
  const tokens = englishTitle.split(/\s+/);
  const joiner = locale === 'zh' || locale === 'ja' ? '' : ' ';
  let replaced = false;
  const out = tokens.map((tok) => {
    const clean = tok.toLowerCase();
    const mapped = TOKEN_GLOSSARY[clean]?.[locale];
    if (mapped) {
      replaced = true;
      return mapped;
    }
    return tok;
  });
  return replaced ? out.join(joiner) : englishTitle;
}

export function getToolTitle(tool: ToolDefinition, locale: LocaleCode): string {
  if (locale === 'en') return tool.title;
  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  if (flagship?.title) return flagship.title;
  const mappedTitle = LOCALIZED_TITLES[locale]?.[tool.slug];
  if (mappedTitle) return mappedTitle;
  return translateTitleWithGlossary(tool.title, locale);
}

export function getToolDescription(tool: ToolDefinition, locale: LocaleCode): string {
  if (locale === 'en') return tool.description;
  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  if (flagship?.description) return flagship.description;

  const localizedTitle = getToolTitle(tool, locale);
  for (const tpl of DESC_TAIL_TEMPLATES) {
    if (tool.description.endsWith(tpl.enTail)) {
      const locTail = tpl.map[locale];
      return locale === 'zh' || locale === 'ja'
        ? `${localizedTitle}：${locTail}`
        : `${localizedTitle} — ${locTail}`;
    }
  }

  const catMeta = getCategoryMeta(locale, tool.primaryCategory);
  return `${localizedTitle} (${catMeta.name}) · ${t(locale, 'runsInBrowser')}`;
}

export function getToolSeoTitle(
  tool: ToolDefinition,
  locale: LocaleCode,
  toolTitleSuffix: string,
  brandName: string
): string {
  if (locale === 'en') {
    if (tool.seoTitle) return tool.seoTitle;
    return `${tool.title} — ${toolTitleSuffix} | ${brandName}`;
  }
  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  if (flagship?.seoTitle) return flagship.seoTitle;
  return `${getToolTitle(tool, locale)} — ${toolTitleSuffix} | ${brandName}`;
}

export function getToolSeoDescription(
  tool: ToolDefinition,
  locale: LocaleCode,
  toolDescSuffix: string
): string {
  if (locale === 'en') {
    if (tool.seoDescription) return tool.seoDescription;
    const base = tool.description.replace(/[.。]+$/, '');
    return `${base}. ${toolDescSuffix}`;
  }
  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  if (flagship?.seoDescription) return flagship.seoDescription;
  const base = getToolDescription(tool, locale).replace(/[.。]+$/, '');
  return locale === 'zh' || locale === 'ja'
    ? `${base}。${toolDescSuffix}`
    : `${base}. ${toolDescSuffix}`;
}

function interpolateTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(title|catName|formats|desc|mcpNote)\}/g, (_, k) => vars[k] ?? '');
}

export function getToolGuide(
  tool: ToolDefinition,
  locale: LocaleCode
): {
  summary: string;
  steps: [string, string, string];
  faqs: { q: string; a: string }[];
} {
  if (locale === 'en') {
    return {
      summary: tool.answerSummary || tool.description,
      steps: tool.howToSteps,
      faqs: tool.faqs,
    };
  }

  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  const title = getToolTitle(tool, locale);
  const desc = getToolDescription(tool, locale);
  const catName = getCategoryMeta(locale, tool.primaryCategory).name;
  const formats = tool.supportedFormats?.length ? tool.supportedFormats.join(' / ') : 'Browser';
  const mcpNote = tool.mcpTool ? ` (MCP: ${tool.mcpTool})` : '';
  const vars = { title, catName, formats, desc, mcpNote };
  const tpl = GUIDE_TEMPLATES[locale];

  return {
    summary: flagship?.summary ? flagship.summary : interpolateTemplate(tpl.summary, vars),
    steps:
      flagship?.steps && flagship.steps.length === 3
        ? (flagship.steps as [string, string, string])
        : [
            interpolateTemplate(tpl.steps[0], vars),
            interpolateTemplate(tpl.steps[1], vars),
            interpolateTemplate(tpl.steps[2], vars),
          ],
    faqs:
      flagship?.faqs && flagship.faqs.length === 3
        ? flagship.faqs
        : tpl.faqs.map((f) => ({
            q: interpolateTemplate(f.q, vars),
            a: interpolateTemplate(f.a, vars),
          })),
  };
}

export function getCategoryGeoLocalized(
  catId: CategoryId,
  locale: LocaleCode,
  toolBySlug: Record<string, ToolDefinition>
) {
  const geo = seoContent.categoryGeo[catId];
  if (!geo) return undefined;
  if (locale === 'en') return geo;

  const catMeta = getCategoryMeta(locale, catId);
  const localizedRows = geo.comparisonRows.map((row) => {
    const tool = toolBySlug[row.toolSlug];
    return {
      ...row,
      toolTitle: tool ? getToolTitle(tool, locale) : row.toolTitle,
      task: tool ? getToolDescription(tool, locale) : row.task,
    };
  });

  const faqs = (CATEGORY_FAQS[locale] ?? []).map((f) => ({
    q: f.q.replace(/\{catName\}/g, catMeta.name),
    a: f.a.replace(/\{catName\}/g, catMeta.name),
  }));

  return {
    ...geo,
    summary: catMeta.description,
    comparisonRows: localizedRows,
    faqs,
  };
}

export function matchesToolQuery(tool: ToolDefinition, rawQuery: string, locale: LocaleCode): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (
    tool.title.toLowerCase().includes(q) ||
    tool.slug.toLowerCase().includes(q) ||
    tool.description.toLowerCase().includes(q)
  ) {
    return true;
  }
  if (locale !== 'en') {
    const locTitle = getToolTitle(tool, locale).toLowerCase();
    const locDesc = getToolDescription(tool, locale).toLowerCase();
    const catName = getCategoryMeta(locale, tool.primaryCategory).name.toLowerCase();
    if (locTitle.includes(q) || locDesc.includes(q) || catName.includes(q)) {
      return true;
    }
  }
  return false;
}
