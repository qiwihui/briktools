import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createTwoFilesPatch, diffChars, diffLines, diffWords, diffWordsWithSpace } from 'diff';
import { marked, type Token, type Tokens } from 'marked';
import { z } from 'zod';
import { ok } from '../config.js';

function tokenizeCaseWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\-./\\]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

const SMALL_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'per', 'the', 'to', 'via',
]);

function convertCase(input: string, target: string): Record<string, string> | string {
  const words = tokenizeCaseWords(input);
  const lowerWords = words.map((w) => w.toLowerCase());

  const converters: Record<string, () => string> = {
    camel: () =>
      lowerWords
        .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
        .join(''),
    pascal: () => lowerWords.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(''),
    snake: () => lowerWords.join('_'),
    kebab: () => lowerWords.join('-'),
    constant: () => lowerWords.map((w) => w.toUpperCase()).join('_'),
    title: () =>
      lowerWords
        .map((w, i) =>
          i === 0 || i === lowerWords.length - 1 || !SMALL_TITLE_WORDS.has(w)
            ? w.charAt(0).toUpperCase() + w.slice(1)
            : w
        )
        .join(' '),
    sentence: () => {
      if (lowerWords.length === 0) return '';
      const joined = lowerWords.join(' ');
      return joined.charAt(0).toUpperCase() + joined.slice(1);
    },
    slug: () =>
      input
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    dot: () => lowerWords.join('.'),
    path: () => lowerWords.join('/'),
    upper: () => input.toUpperCase(),
    lower: () => input.toLowerCase(),
  };

  if (target === 'all') {
    const out: Record<string, string> = {};
    for (const [k, fn] of Object.entries(converters)) {
      out[k] = fn();
    }
    return out;
  }

  return converters[target]();
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');
}

function walkTokens(tokens: Token[], visitor: (token: Token) => void): void {
  for (const token of tokens) {
    visitor(token);
    if ('tokens' in token && Array.isArray(token.tokens)) {
      walkTokens(token.tokens, visitor);
    }
    if (token.type === 'list') {
      for (const item of (token as Tokens.List).items) {
        if (item.tokens) walkTokens(item.tokens, visitor);
      }
    }
    if (token.type === 'table') {
      const tbl = token as Tokens.Table;
      for (const cell of tbl.header) {
        walkTokens(cell.tokens, visitor);
      }
      for (const row of tbl.rows) {
        for (const cell of row) {
          walkTokens(cell.tokens, visitor);
        }
      }
    }
  }
}

export function registerTextTools(server: McpServer): void {
  server.registerTool(
    'text_clean_extract',
    {
      title: 'Text Clean & Extract',
      description:
        'Clean lines (deduplicate, sort, reverse, remove empty, trim, strip HTML), extract URLs/emails/hashtags/numbers, or compute word & reading stats.',
      inputSchema: {
        text: z.string().describe('Input text to clean or extract from.'),
        operation: z
          .enum([
            'deduplicate_lines',
            'sort_lines',
            'reverse_lines',
            'remove_empty',
            'trim',
            'strip_html',
            'extract_urls',
            'extract_emails',
            'extract_hashtags',
            'extract_numbers',
            'word_stats',
          ])
          .describe('Cleaning, extraction, or statistics operation.'),
        caseSensitive: z.boolean().default(true).describe('Whether deduplicate/sort respects case (default true).'),
        descending: z.boolean().default(false).describe('Sort descending for sort_lines (default false).'),
        unique: z.boolean().default(true).describe('Deduplicate extracted matches (default true).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ text, operation, caseSensitive, descending, unique }) => {
      const lines = text.split(/\r?\n/);

      switch (operation) {
        case 'deduplicate_lines': {
          const seen = new Set<string>();
          const kept: string[] = [];
          for (const line of lines) {
            const key = caseSensitive ? line : line.toLowerCase();
            if (!seen.has(key)) {
              seen.add(key);
              kept.push(line);
            }
          }
          return ok({
            originalLines: lines.length,
            uniqueLines: kept.length,
            removedLines: lines.length - kept.length,
            result: kept.join('\n'),
          });
        }
        case 'sort_lines': {
          const sorted = [...lines].sort((a, b) => {
            const left = caseSensitive ? a : a.toLowerCase();
            const right = caseSensitive ? b : b.toLowerCase();
            return descending ? right.localeCompare(left) : left.localeCompare(right);
          });
          return ok({ lineCount: sorted.length, result: sorted.join('\n') });
        }
        case 'reverse_lines': {
          const reversed = [...lines].reverse();
          return ok({ lineCount: reversed.length, result: reversed.join('\n') });
        }
        case 'remove_empty': {
          const kept = lines.filter((l) => l.trim().length > 0);
          return ok({
            originalLines: lines.length,
            keptLines: kept.length,
            removedLines: lines.length - kept.length,
            result: kept.join('\n'),
          });
        }
        case 'trim': {
          const trimmed = lines.map((l) => l.trim()).join('\n').trim();
          return ok({ result: trimmed });
        }
        case 'strip_html': {
          const stripped = text
            .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'")
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          return ok({ result: stripped });
        }
        case 'extract_urls': {
          const matches = text.match(/https?:\/\/[^\s<>"')\]}`]+/gi) ?? [];
          const items = unique ? Array.from(new Set(matches)) : matches;
          return ok({ count: items.length, matches: items });
        }
        case 'extract_emails': {
          const matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
          const items = unique ? Array.from(new Set(matches)) : matches;
          return ok({ count: items.length, matches: items });
        }
        case 'extract_hashtags': {
          const matches = text.match(/(?:^|\s)(#[a-zA-Z0-9_\u00C0-\u024F]+)/g)?.map((m) => m.trim()) ?? [];
          const items = unique ? Array.from(new Set(matches)) : matches;
          return ok({ count: items.length, matches: items });
        }
        case 'extract_numbers': {
          const raw = text.match(/-?\d+(?:\.\d+)?/g) ?? [];
          const items = unique ? Array.from(new Set(raw)) : raw;
          return ok({ count: items.length, matches: items, numericValues: items.map(Number) });
        }
        case 'word_stats': {
          const words = text.trim() ? text.trim().split(/\s+/) : [];
          const characters = text.length;
          const charactersNoSpaces = text.replace(/\s/g, '').length;
          const sentences = text.trim()
            ? text.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 0).length
            : 0;
          const paragraphs = text.trim()
            ? text.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0).length
            : 0;
          const uniqueWords = new Set(
            words.map((w) => w.toLowerCase().replace(/^[^\w]+|[^\w]+$/g, '')).filter(Boolean)
          ).size;
          return ok({
            words: words.length,
            uniqueWords,
            characters,
            charactersNoSpaces,
            lines: text === '' ? 0 : lines.length,
            sentences,
            paragraphs,
            readingTimeMinutes: Number((words.length / 200).toFixed(2)),
            speakingTimeMinutes: Number((words.length / 130).toFixed(2)),
          });
        }
      }
    }
  );

  server.registerTool(
    'case_convert',
    {
      title: 'Case Converter',
      description:
        'Convert strings between camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, Sentence case, URL slug, dot.case, path/case, UPPER, lower, or all at once.',
      inputSchema: {
        text: z.string().describe('Input string to convert.'),
        target: z
          .enum([
            'camel',
            'pascal',
            'snake',
            'kebab',
            'constant',
            'title',
            'sentence',
            'slug',
            'dot',
            'path',
            'upper',
            'lower',
            'all',
          ])
          .default('all')
          .describe('Target case format (default "all").'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ text, target }) => {
      const converted = convertCase(text, target);
      if (target === 'all') {
        return ok({ input: text, conversions: converted });
      }
      return ok({ input: text, target, result: converted });
    }
  );

  server.registerTool(
    'markdown_convert',
    {
      title: 'Markdown Converter',
      description: 'Convert Markdown to HTML, generate a Table of Contents, or extract all links and images.',
      inputSchema: {
        markdown: z.string().describe('Markdown source text.'),
        operation: z
          .enum(['to_html', 'toc', 'extract_links'])
          .default('to_html')
          .describe('Operation to run on the Markdown input.'),
        gfm: z.boolean().default(true).describe('Enable GitHub Flavored Markdown (default true).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ markdown, operation, gfm }) => {
      if (operation === 'to_html') {
        const html = await marked.parse(markdown, { gfm, breaks: false });
        return ok({ html });
      }

      const tokens = marked.lexer(markdown, { gfm });
      if (operation === 'toc') {
        const slugCounts = new Map<string, number>();
        const headings: Array<{ depth: number; text: string; slug: string }> = [];
        for (const token of tokens) {
          if (token.type === 'heading') {
            const h = token as Tokens.Heading;
            const base = slugifyHeading(h.text) || 'section';
            const count = slugCounts.get(base) ?? 0;
            slugCounts.set(base, count + 1);
            const slug = count === 0 ? base : `${base}-${count}`;
            headings.push({ depth: h.depth, text: h.text, slug });
          }
        }
        const markdownToc = headings
          .map((h) => `${'  '.repeat(Math.max(0, h.depth - 1))}- [${h.text}](#${h.slug})`)
          .join('\n');
        return ok({ headingCount: headings.length, headings, markdownToc });
      }

      const links: Array<{ type: 'link' | 'image'; text: string; href: string; title?: string | null }> = [];
      walkTokens(tokens, (token) => {
        if (token.type === 'link') {
          const t = token as Tokens.Link;
          links.push({ type: 'link', text: t.text, href: t.href, ...(t.title ? { title: t.title } : {}) });
        } else if (token.type === 'image') {
          const t = token as Tokens.Image;
          links.push({ type: 'image', text: t.text, href: t.href, ...(t.title ? { title: t.title } : {}) });
        }
      });
      return ok({ count: links.length, links });
    }
  );

  server.registerTool(
    'text_diff',
    {
      title: 'Text Diff',
      description: 'Compare two text strings and produce a unified patch or line/word/character diff summary.',
      inputSchema: {
        original: z.string().describe('Original text.'),
        modified: z.string().describe('Modified text.'),
        mode: z.enum(['unified', 'lines', 'words', 'chars']).default('unified').describe('Diff granularity/format (default "unified").'),
        context: z.number().int().min(0).max(50).default(3).describe('Context lines for unified diff (default 3).'),
        ignoreWhitespace: z.boolean().default(false).describe('Ignore whitespace differences when comparing lines/words.'),
        originalLabel: z.string().default('original').describe('Header label for original text in unified patch.'),
        modifiedLabel: z.string().default('modified').describe('Header label for modified text in unified patch.'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ original, modified, mode, context, ignoreWhitespace, originalLabel, modifiedLabel }) => {
      if (mode === 'unified') {
        const patch = createTwoFilesPatch(originalLabel, modifiedLabel, original, modified, '', '', {
          context,
        });
        const lineChanges = diffLines(original, modified, { ignoreWhitespace });
        let additions = 0;
        let deletions = 0;
        for (const part of lineChanges) {
          if (part.added) additions += part.count ?? 0;
          else if (part.removed) deletions += part.count ?? 0;
        }
        return ok({
          identical: additions === 0 && deletions === 0,
          additions,
          deletions,
          patch,
        });
      }

      const changes =
        mode === 'lines'
          ? diffLines(original, modified, { ignoreWhitespace })
          : mode === 'words'
          ? ignoreWhitespace
            ? diffWords(original, modified)
            : diffWordsWithSpace(original, modified)
          : diffChars(original, modified);

      let additions = 0;
      let deletions = 0;
      const hunks = changes.map((c) => {
        if (c.added) additions += c.count ?? 1;
        else if (c.removed) deletions += c.count ?? 1;
        return {
          type: c.added ? 'added' : c.removed ? 'removed' : 'unchanged',
          value: c.value,
          count: c.count,
        };
      });

      return ok({
        mode,
        identical: additions === 0 && deletions === 0,
        additions,
        deletions,
        hunks,
      });
    }
  );
}
