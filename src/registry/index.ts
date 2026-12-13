import type { CategoryId, CategoryMeta, ToolDefinition } from '../types/tool';
import { CATEGORY_LISTINGS, FEATURED_RISING_SLUGS, MOST_USED_SLUGS, TOOLS } from './tools.generated';

export { CATEGORY_LISTINGS, FEATURED_RISING_SLUGS, MOST_USED_SLUGS, TOOLS };

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'images',
    index: '01',
    name: 'Images',
    description: 'Edit, convert, optimize and transform images locally.',
    colorVar: '--blue',
    featuredSlugs: ['photo-editor', 'screenshot-studio', 'image-compress'],
  },
  {
    id: 'pdf',
    index: '02',
    name: 'PDF',
    description: 'Work with PDFs privately. Merge, split, organize, sign and convert.',
    colorVar: '--coral',
    featuredSlugs: ['pdf-editor', 'pdf-compress', 'pdf-merge'],
  },
  {
    id: 'data',
    index: '03',
    name: 'Data',
    description: 'Explore, clean, chart and convert CSV and JSON.',
    colorVar: '--acid',
    featuredSlugs: ['json-formatter', 'csv-analyzer', 'json-to-csv'],
  },
  {
    id: 'developer',
    index: '04',
    name: 'Developer',
    description: 'Formatters, encoders, decoders, generators and references.',
    colorVar: '--lavender',
    featuredSlugs: ['regex-tester', 'jwt-decoder', 'uuid-generator'],
  },
  {
    id: 'text',
    index: '05',
    name: 'Text',
    description: 'Write, clean, count and transform text.',
    colorVar: '--yellow',
    featuredSlugs: ['markdown-editor', 'word-counter', 'text-cleaner'],
  },
  {
    id: 'design',
    index: '06',
    name: 'Design',
    description: 'Color, gradients, CSS, SVG and typography.',
    colorVar: '--pink',
    featuredSlugs: ['color-tools', 'gradient-generator', 'css-shadow'],
  },
  {
    id: 'files',
    index: '07',
    name: 'Files',
    description: 'Inspect, archive, rename, compare and analyze files.',
    colorVar: '--mint',
    featuredSlugs: ['zip-create', 'file-inspector', 'hex-viewer'],
  },
  {
    id: 'utilities',
    index: '08',
    name: 'Utilities',
    description: 'Converters, calculators, clocks, QR codes and generators.',
    colorVar: '--orange',
    featuredSlugs: ['unit-converter', 'qr-generator', 'compound-interest'],
  },
  {
    id: 'business',
    index: '09',
    name: 'Business',
    description: 'Invoices, quotes, receipts and business calculators.',
    colorVar: '--tan',
    featuredSlugs: ['invoice-generator', 'profit-margin', 'quote-generator'],
  },
  {
    id: 'social',
    index: '10',
    name: 'Social',
    description: 'Platform image makers, caption formatters and thread splitters.',
    colorVar: '--rose',
    featuredSlugs: ['social-image-maker', 'thread-splitter', 'social-character-counter'],
  },
  {
    id: 'security',
    index: '11',
    name: 'Security',
    description: 'Passwords, keys, hashes, TOTP and local file encryption.',
    colorVar: '--cyan',
    featuredSlugs: ['password-generator', 'hash-generator', 'encrypt-text'],
  },
  {
    id: 'media',
    index: '12',
    name: 'Media',
    description: 'Audio processors, video tools, recorders and Web Audio synths.',
    colorVar: '--magenta',
    featuredSlugs: ['tone-generator', 'audio-waveform', 'video-trim'],
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c])
) as Record<CategoryId, CategoryMeta>;

export const TOOL_BY_SLUG: Record<string, ToolDefinition> = Object.fromEntries(
  TOOLS.map((t) => [t.slug, t])
);

export function getToolsForCategory(catId: CategoryId): ToolDefinition[] {
  const slugs = CATEGORY_LISTINGS[catId] ?? [];
  return slugs
    .map((s) => TOOL_BY_SLUG[s])
    .filter((t): t is ToolDefinition => Boolean(t && !t.canonicalSlug));
}

export function getMostUsedTools(): ToolDefinition[] {
  return MOST_USED_SLUGS.map((s) => TOOL_BY_SLUG[s]).filter(
    (t): t is ToolDefinition => Boolean(t && !t.canonicalSlug)
  );
}

export function getFeaturedRisingTools(): ToolDefinition[] {
  return FEATURED_RISING_SLUGS.map((s) => TOOL_BY_SLUG[s]).filter(
    (t): t is ToolDefinition => Boolean(t && !t.canonicalSlug)
  );
}

export function getRelatedTools(tool: ToolDefinition): ToolDefinition[] {
  return tool.relatedSlugs.map((s) => TOOL_BY_SLUG[s]).filter(Boolean);
}

export function searchTools(query: string, limit = 40): ToolDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return getMostUsedTools();
  const scored: { tool: ToolDefinition; score: number }[] = [];
  for (const tool of TOOLS) {
    const title = tool.title.toLowerCase();
    const slug = tool.slug.toLowerCase();
    const desc = tool.description.toLowerCase();
    let score = 0;
    if (slug === q || title === q) score += 100;
    else if (title.startsWith(q) || slug.startsWith(q)) score += 60;
    else if (title.includes(q) || slug.includes(q)) score += 35;
    else if (desc.includes(q)) score += 15;
    else if (tool.categories.some((c) => c.includes(q))) score += 10;
    if (score > 0) scored.push({ tool, score });
  }
  scored.sort((a, b) => b.score - a.score || a.tool.popularRank - b.tool.popularRank);
  return scored.slice(0, limit).map((x) => x.tool);
}
