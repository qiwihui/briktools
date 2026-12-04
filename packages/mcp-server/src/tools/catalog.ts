import fs from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { SITE_URL, BRAND_NAME, getToolAnnotations, ok } from '../config.js';

export interface CatalogEntry {
  slug: string;
  title: string;
  description: string;
  primaryCategory: string;
  categories: string[];
  inputTypes: string[];
}

export const SLUG_TO_MCP_TOOL: Record<string, string> = {
  // Data
  'json-formatter': 'json_transform',
  'json-studio': 'json_transform',
  'json-validator': 'json_transform',
  'json-viewer': 'json_transform',
  'json-minifier': 'json_transform',
  'json-flatten': 'json_transform',
  'json-unflatten': 'json_transform',
  'json-to-typescript': 'json_transform',
  'json-to-yaml': 'json_transform',
  'yaml-to-json': 'json_transform',
  'json-path': 'json_transform',
  'csv-studio': 'csv_transform',
  'csv-to-json': 'csv_transform',
  'json-to-csv': 'csv_transform',
  'csv-to-tsv': 'csv_transform',
  'tsv-to-csv': 'csv_transform',
  'csv-duplicates': 'csv_transform',
  'csv-analyzer': 'csv_transform',
  'csv-to-sql': 'csv_transform',

  // Text
  'text-cleaner': 'text_clean_extract',
  'remove-duplicate-lines': 'text_clean_extract',
  'sort-lines': 'text_clean_extract',
  'reverse-lines': 'text_clean_extract',
  'remove-empty-lines': 'text_clean_extract',
  'strip-html': 'text_clean_extract',
  'extract-urls': 'text_clean_extract',
  'extract-emails': 'text_clean_extract',
  'extract-hashtags': 'text_clean_extract',
  'extract-numbers': 'text_clean_extract',
  'word-counter': 'text_clean_extract',
  'case-converter': 'case_convert',
  'camel-case': 'case_convert',
  'pascal-case': 'case_convert',
  'snake-case': 'case_convert',
  'kebab-case': 'case_convert',
  'constant-case': 'case_convert',
  'title-case': 'case_convert',
  'sentence-case': 'case_convert',
  'slug-generator': 'case_convert',
  'dot-case': 'case_convert',
  'markdown-to-html': 'markdown_convert',
  'markdown-toc': 'markdown_convert',
  'markdown-link-extractor': 'markdown_convert',
  'text-diff': 'text_diff',
  'diff-checker': 'text_diff',

  // Developer
  'base64': 'encoding_convert',
  'base64-decode': 'encoding_convert',
  'url-encode': 'encoding_convert',
  'url-decode': 'encoding_convert',
  'html-encode': 'encoding_convert',
  'html-decode': 'encoding_convert',
  'hex-encode': 'encoding_convert',
  'binary-converter': 'encoding_convert',
  'base32': 'encoding_convert',
  'rot13': 'encoding_convert',
  'morse-code': 'encoding_convert',
  'regex-tester': 'regex_test',
  'regex-match-extractor': 'regex_test',
  'subnet-calculator': 'subnet_calculate',
  'chmod-calculator': 'chmod_calculate',
  'cron-helper': 'cron_explain',
  'semver-calculator': 'semver_compare',
  'semver-parser': 'semver_compare',
  'sql-formatter': 'sql_format',
  'sql-minifier': 'sql_format',

  // Security
  'hash-generator': 'hash_compute',
  'hmac-generator': 'hash_compute',
  'encrypt-text': 'crypto_aes_gcm',
  'decrypt-text': 'crypto_aes_gcm',
  'password-generator': 'password_generate',
  'passphrase-generator': 'password_generate',
  'pin-generator': 'password_generate',
  'random-hex': 'password_generate',
  'random-base64': 'password_generate',
  'jwt-decoder': 'jwt_inspect_sign',
  'jwt-generator': 'jwt_inspect_sign',
  'jwt-inspect': 'jwt_inspect_sign',
  'totp-generator': 'totp_generate',
  'uuid-generator': 'uuid_nanoid_generate',
  'nanoid-generator': 'uuid_nanoid_generate',

  // Utilities & Design
  'unit-converter': 'unit_convert',
  'compound-interest': 'finance_calculate',
  'loan-calculator': 'finance_calculate',
  'roi-calculator': 'finance_calculate',
  'profit-margin-calculator': 'finance_calculate',
  'cagr-calculator': 'finance_calculate',
  'percentage-change': 'finance_calculate',
  'freelance-rate-calculator': 'finance_calculate',
  'color-tools': 'color_convert_contrast',
  'color-converter': 'color_convert_contrast',
  'contrast-checker': 'color_convert_contrast',
  'qr-generator': 'qr_generate',
  'wifi-qr': 'qr_generate',
  'vcard-qr': 'qr_generate',
};

let cachedCatalog: CatalogEntry[] | null = null;

export function loadCatalog(): CatalogEntry[] {
  if (cachedCatalog) return cachedCatalog;
  const candidateUrls = [
    new URL('../data/catalog.json', import.meta.url),
    new URL('../../src/data/catalog.json', import.meta.url),
  ];
  for (const url of candidateUrls) {
    if (fs.existsSync(url)) {
      cachedCatalog = JSON.parse(fs.readFileSync(url, 'utf8')) as CatalogEntry[];
      return cachedCatalog;
    }
  }
  throw new Error('Catalog snapshot src/data/catalog.json not found. Run npm run build:catalog.');
}

function scoreTool(tool: CatalogEntry, tokens: string[]): number {
  if (tokens.length === 0) return 1;
  const slugLower = tool.slug.toLowerCase();
  const titleLower = tool.title.toLowerCase();
  const descLower = tool.description.toLowerCase();
  const catLower = tool.categories.join(' ').toLowerCase();

  let score = 0;
  for (const token of tokens) {
    let tokenScore = 0;
    if (slugLower === token) tokenScore += 100;
    else if (slugLower.includes(token)) tokenScore += 45;
    if (titleLower === token) tokenScore += 90;
    else if (titleLower.includes(token)) tokenScore += 40;
    if (descLower.includes(token)) tokenScore += 20;
    if (catLower.includes(token)) tokenScore += 10;
    if (tokenScore === 0) return 0; // require all tokens to match
    score += tokenScore;
  }
  if (SLUG_TO_MCP_TOOL[tool.slug]) score += 15;
  return score;
}

export function registerCatalogTools(server: McpServer): void {
  server.registerTool(
    'catalog_search',
    {
      title: 'Search Tool Catalog',
      description: `Search all 546 ${BRAND_NAME} utilities by keyword and/or category. Returns tool title, description, web URL (${SITE_URL}/tools/<slug>/), and matching local MCP tool name when available.`,
      inputSchema: {
        query: z.string().optional().describe('Search keywords (e.g. "json", "qr code", "pdf merge", "subnet"). Omit to browse by category.'),
        category: z
          .enum([
            'images',
            'pdf',
            'data',
            'developer',
            'text',
            'design',
            'files',
            'utilities',
            'business',
            'social',
            'security',
            'media',
          ])
          .optional()
          .describe('Optional category filter.'),
        limit: z.number().int().min(1).max(100).default(15).describe('Maximum results to return (1-100, default 15).'),
      },
      annotations: getToolAnnotations('catalog_search'),
    },
    async ({ query, category, limit }) => {
      const catalog = loadCatalog();
      const tokens = (query ?? '')
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);

      const filtered = category
        ? catalog.filter((t) => t.primaryCategory === category || t.categories.includes(category))
        : catalog;

      const ranked = filtered
        .map((tool) => ({ tool, score: scoreTool(tool, tokens) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score || a.tool.title.localeCompare(b.tool.title));

      const results = ranked.slice(0, limit).map(({ tool }) => {
        const mcpTool = SLUG_TO_MCP_TOOL[tool.slug];
        return {
          slug: tool.slug,
          title: tool.title,
          description: tool.description,
          primaryCategory: tool.primaryCategory,
          categories: tool.categories,
          inputTypes: tool.inputTypes,
          url: `${SITE_URL}/tools/${tool.slug}/`,
          ...(mcpTool ? { mcpTool } : {}),
        };
      });

      return ok({
        brand: BRAND_NAME,
        totalCatalogTools: catalog.length,
        totalMatches: ranked.length,
        returned: results.length,
        results,
      });
    }
  );
}
