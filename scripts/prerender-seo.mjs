import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fsp = fs.promises;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://briktools.com').replace(/\/+$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

const seoContent = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src', 'config', 'seo-content.json'), 'utf8')
);
const toolsI18nData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src', 'i18n', 'toolsI18nData.json'), 'utf8')
);
const INDEXNOW_KEY = seoContent.indexNowKey || 'briktools-indexnow-4c8e2b7a9d1f6035';

const BRAND = {
  name: 'BrikTools',
  shortName: 'BRIKTOOLS',
  tagline: seoContent.locales.en.tagline,
  description: seoContent.locales.en.siteDescription,
  authorName: 'Qiwihui',
  authorHandle: '@qiwihuix',
  githubUrl: 'https://github.com/qiwihui/briktools',
  providerUrl: 'https://github.com/qiwihui',
  xUrl: 'https://x.com/qiwihuix',
  buyMeACoffeeUrl: 'https://buymeacoffee.com/qiwihui',
  mcpNpmPackage: '@qiwihui/briktools-mcp',
  mcpEndpointPath: '/mcp',
};

const LOCALES = [
  { code: 'en', name: 'English', dir: 'ltr' },
  { code: 'zh', name: '中文', dir: 'ltr' },
  { code: 'ja', name: '日本語', dir: 'ltr' },
  { code: 'es', name: 'Español', dir: 'ltr' },
  { code: 'fr', name: 'Français', dir: 'ltr' },
  { code: 'de', name: 'Deutsch', dir: 'ltr' },
  { code: 'hi', name: 'हिन्दी', dir: 'ltr' },
  { code: 'ar', name: 'العربية', dir: 'rtl' },
  { code: 'he', name: 'עברית', dir: 'rtl' },
  { code: 'tr', name: 'Türkçe', dir: 'ltr' },
  { code: 'pt', name: 'Português', dir: 'ltr' },
  { code: 'ko', name: '한국어', dir: 'ltr' },
];

const CATEGORIES = [
  { id: 'images', name: 'Images', description: 'Edit, convert, optimize and transform images locally.' },
  { id: 'pdf', name: 'PDF', description: 'Work with PDFs privately. Merge, split, organize, sign and convert.' },
  { id: 'data', name: 'Data', description: 'Explore, clean, chart and convert CSV and JSON.' },
  { id: 'developer', name: 'Developer', description: 'Formatters, encoders, decoders, generators and references.' },
  { id: 'text', name: 'Text', description: 'Write, clean, count and transform text.' },
  { id: 'design', name: 'Design', description: 'Color, gradients, CSS, SVG and typography.' },
  { id: 'files', name: 'Files', description: 'Inspect, archive, rename, compare and analyze files.' },
  { id: 'utilities', name: 'Utilities', description: 'Converters, calculators, clocks, QR codes and generators.' },
  { id: 'business', name: 'Business', description: 'Invoices, quotes, receipts and business calculators.' },
  { id: 'social', name: 'Social', description: 'Platform image makers, caption formatters and thread splitters.' },
  { id: 'security', name: 'Security', description: 'Passwords, keys, hashes, TOTP and local file encryption.' },
  { id: 'media', name: 'Media', description: 'Audio processors, video tools, recorders and Web Audio synths.' },
];

const STATIC_PAGES = [
  { id: 'pipelines', path: '/pipelines/' },
  { id: 'mcp', path: '/mcp/' },
  { id: 'privacy', path: '/privacy/' },
  { id: 'terms', path: '/terms/' },
  { id: 'contact', path: '/contact/' },
  { id: 'settings', path: '/settings/' },
  { id: 'recent', path: '/recent/' },
  { id: 'favorites', path: '/favorites/' },
];

const PIPELINE_PRERENDER_PRESETS = [
  {
    title: 'Web-Ready Image Pack',
    subtitle: 'Resize -> Strip EXIF Metadata -> Convert to WebP in one local click',
    steps: [
      { title: 'Resize to Web Max Width', toolSlug: 'image-resize' },
      { title: 'Strip EXIF & GPS Metadata', toolSlug: 'remove-metadata' },
      { title: 'Encode Optimized WebP', toolSlug: 'image-compress' },
    ],
  },
  {
    title: 'Clean Text Pipeline',
    subtitle: 'Strip HTML -> Normalize Whitespace -> Deduplicate Lines -> Word Count',
    steps: [
      { title: 'Strip HTML & Decode Entities', toolSlug: 'text-cleaner' },
      { title: 'Normalize Whitespace', toolSlug: 'text-cleaner' },
      { title: 'Deduplicate Lines', toolSlug: 'remove-duplicate-lines' },
      { title: 'Word & Reading-Time Audit', toolSlug: 'word-counter' },
    ],
  },
  {
    title: 'Dev JSON Pipeline',
    subtitle: 'Format & Validate -> Deep Sort Keys -> Convert to YAML / CSV / JSON',
    steps: [
      { title: 'Parse & Pretty-Format JSON', toolSlug: 'json-formatter' },
      { title: 'Deep Sort Object Keys', toolSlug: 'json-formatter' },
      { title: 'Convert to YAML / CSV / JSON', toolSlug: 'yaml-json' },
    ],
  },
  {
    title: 'Social Cover 16:9 WebP',
    subtitle: 'Crop 16:9 -> Resize 1600px -> Strip EXIF -> Convert WebP',
    steps: [
      { title: 'Center-Crop 16:9', toolSlug: 'image-crop' },
      { title: 'Resize 1600px Max Width', toolSlug: 'image-resize' },
      { title: 'Strip EXIF & GPS Metadata', toolSlug: 'remove-metadata' },
      { title: 'Encode WebP', toolSlug: 'image-compress' },
    ],
  },
  {
    title: 'Square Avatar 512px',
    subtitle: 'Crop 1:1 -> Resize 512px -> Strip EXIF -> Convert WebP',
    steps: [
      { title: 'Center-Crop 1:1', toolSlug: 'image-crop' },
      { title: 'Resize 512px Max Width', toolSlug: 'image-resize' },
      { title: 'Strip EXIF & GPS Metadata', toolSlug: 'remove-metadata' },
      { title: 'Encode WebP', toolSlug: 'image-compress' },
    ],
  },
  {
    title: 'Watermarked Client Proof JPG',
    subtitle: 'Resize 1400px -> Tiled Watermark -> Strip EXIF -> Convert JPEG',
    steps: [
      { title: 'Resize 1400px Max Width', toolSlug: 'image-resize' },
      { title: 'Stamp Tiled Watermark', toolSlug: 'image-watermark' },
      { title: 'Strip EXIF & GPS Metadata', toolSlug: 'remove-metadata' },
      { title: 'Encode JPEG', toolSlug: 'image-compress' },
    ],
  },
  {
    title: 'Extract Unique Contacts',
    subtitle: 'Strip HTML -> Extract Emails -> Lowercase -> Sort A-Z',
    steps: [
      { title: 'Strip HTML Tags & Entities', toolSlug: 'text-cleaner' },
      { title: 'Extract Unique Emails', toolSlug: 'extract-emails' },
      { title: 'Lowercase Output', toolSlug: 'case-converter' },
      { title: 'Sort Lines A-Z', toolSlug: 'sort-lines' },
    ],
  },
  {
    title: 'Markdown to Clean HTML',
    subtitle: 'Normalize Whitespace -> Render GFM HTML',
    steps: [
      { title: 'Normalize Whitespace', toolSlug: 'text-cleaner' },
      { title: 'Render GFM HTML', toolSlug: 'markdown-to-html' },
    ],
  },
  {
    title: 'CSV Clean to Sorted JSON',
    subtitle: 'Normalize -> Deduplicate Rows -> CSV to JSON -> Sort Keys',
    steps: [
      { title: 'Normalize Whitespace', toolSlug: 'text-cleaner' },
      { title: 'Deduplicate Rows', toolSlug: 'remove-duplicate-lines' },
      { title: 'Convert CSV to JSON', toolSlug: 'csv-to-json' },
      { title: 'Deep Sort JSON Keys', toolSlug: 'json-formatter' },
    ],
  },
  {
    title: 'YAML to Canonical JSON',
    subtitle: 'YAML to JSON -> Deep Sort Keys -> Format JSON',
    steps: [
      { title: 'Convert YAML to JSON', toolSlug: 'yaml-json' },
      { title: 'Deep Sort JSON Keys', toolSlug: 'json-formatter' },
      { title: 'Format JSON', toolSlug: 'json-formatter' },
    ],
  },
  {
    title: 'Redact Server Logs PII',
    subtitle: 'Normalize -> Redact Emails/Phones/IPv4/Tokens -> Dedupe',
    steps: [
      { title: 'Normalize Whitespace', toolSlug: 'text-cleaner' },
      { title: 'Redact Emails, Phones, IPv4 & Tokens', toolSlug: 'text-redactor' },
      { title: 'Deduplicate Log Lines', toolSlug: 'remove-duplicate-lines' },
    ],
  },
  {
    title: 'Canonical JSON SHA-256',
    subtitle: 'Sort Keys -> Minify JSON -> Compute SHA-256 Digest',
    steps: [
      { title: 'Deep Sort JSON Keys', toolSlug: 'json-formatter' },
      { title: 'Minify JSON', toolSlug: 'json-formatter' },
      { title: 'Compute SHA-256 Digest', toolSlug: 'hash-generator' },
    ],
  },
];

const NOINDEX_ROUTES = new Set(['/recent/', '/favorites/', '/settings/']);

const BOT_USER_AGENTS = [
  'Googlebot',
  'Bingbot',
  'Applebot',
  'Applebot-Extended',
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'ClaudeBot',
  'Claude-Web',
  'Claude-SearchBot',
  'anthropic-ai',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'DuckAssistBot',
  'Meta-ExternalAgent',
  'cohere-ai',
  'YouBot',
];

const MCP_TOOLS = [
  { name: 'json_transform', category: 'Data', description: 'Format, minify, validate, sort keys, flatten/unflatten, query JSONPath, convert YAML/JSON, and infer TypeScript types.', exampleSlug: 'json-formatter', parameters: ['input', 'operation', 'path'], idempotentHint: true },
  { name: 'csv_transform', category: 'Data', description: 'Parse, clean, filter, deduplicate, summarize columns, and convert CSV/TSV to JSON or SQL INSERT statements.', exampleSlug: 'csv-analyzer', parameters: ['input', 'operation', 'delimiter'], idempotentHint: true },
  { name: 'text_clean_extract', category: 'Text', description: 'Trim whitespace, deduplicate or sort lines, strip HTML, extract URLs/emails/numbers, and compute word stats.', exampleSlug: 'text-cleaner', parameters: ['text', 'operation'], idempotentHint: true },
  { name: 'case_convert', category: 'Text', description: 'Convert strings across camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, and URL slugs.', exampleSlug: 'case-converter', parameters: ['text', 'targetCase'], idempotentHint: true },
  { name: 'encoding_convert', category: 'Developer', description: 'UTF-8 safe encode/decode for Base64, Base32, URL percent-encoding, HTML entities, Hex, Binary, Octal, and ROT13.', exampleSlug: 'base64', parameters: ['input', 'codec', 'direction'], idempotentHint: true },
  { name: 'regex_test', category: 'Developer', description: 'Evaluate regular expressions with g/i/m/s/u flags and return match offsets, capture groups, splits, or escapes.', exampleSlug: 'regex-tester', parameters: ['pattern', 'text', 'flags', 'operation'], idempotentHint: true },
  { name: 'hash_compute', category: 'Security', description: 'Compute cryptographic digests (SHA-256, SHA-384, SHA-512, SHA-1) and HMAC-SHA256 signatures.', exampleSlug: 'hash-generator', parameters: ['input', 'algorithm', 'hmacKey', 'encoding'], idempotentHint: true },
  { name: 'crypto_aes_gcm', category: 'Security', description: 'Authenticated AES-256-GCM encryption and decryption (BKT1) with PBKDF2-SHA256 key derivation.', exampleSlug: 'encrypt-text', parameters: ['mode', 'payload', 'passphrase', 'iterations'], idempotentHint: false },
  { name: 'password_generate', category: 'Security', description: 'Generate CSPRNG passwords, passphrases, hex tokens, Base64 secrets, and PINs with entropy bits.', exampleSlug: 'password-generator', parameters: ['type', 'length', 'count', 'symbols'], idempotentHint: false },
  { name: 'jwt_inspect_sign', category: 'Developer', description: 'Decode JWT headers and claims, inspect timestamps, and sign or verify HS256/HS384/HS512 tokens.', exampleSlug: 'jwt-decoder', parameters: ['operation', 'token', 'payload', 'secret', 'alg'], idempotentHint: false },
  { name: 'totp_generate', category: 'Security', description: 'Generate RFC 6238 time-based one-time passwords (TOTP) from Base32 secrets.', exampleSlug: 'totp-generator', parameters: ['secret', 'digits', 'period', 'algorithm'], idempotentHint: false },
  { name: 'uuid_nanoid_generate', category: 'Developer', description: 'Generate cryptographically random UUID v4, timestamp-ordered UUID v7, or NanoID batches.', exampleSlug: 'uuid-generator', parameters: ['format', 'count', 'size', 'alphabet'], idempotentHint: false },
  { name: 'unit_convert', category: 'Utilities', description: 'Convert length, mass, temperature, speed, area, volume, and SI/IEC byte units accurately.', exampleSlug: 'unit-converter', parameters: ['category', 'value', 'from', 'to'], idempotentHint: true },
  { name: 'finance_calculate', category: 'Utilities', description: 'Compute compound/simple interest, loan EMI, mortgage, CAGR, ROI, profit margin, VAT, and percentage math.', exampleSlug: 'compound-interest', parameters: ['formula', 'inputs'], idempotentHint: true },
  { name: 'subnet_calculate', category: 'Developer', description: 'Calculate IPv4/IPv6 CIDR network address, broadcast, netmask, usable host range, and subnet splits.', exampleSlug: 'subnet-calculator', parameters: ['cidr', 'operation', 'prefixLength'], idempotentHint: true },
  { name: 'chmod_calculate', category: 'Developer', description: 'Convert Unix file permissions between octal (0755) and symbolic (rwxr-xr-x) notation.', exampleSlug: 'chmod-calculator', parameters: ['input'], idempotentHint: true },
  { name: 'cron_explain', category: 'Developer', description: 'Parse 5-field cron expressions into plain-English schedules and upcoming execution timestamps.', exampleSlug: 'cron-helper', parameters: ['expression', 'count', 'fromIso'], idempotentHint: true },
  { name: 'semver_compare', category: 'Developer', description: 'Parse Semantic Versioning 2.0.0 strings, compare precedence, bump versions, and test ranges.', exampleSlug: 'semver-calculator', parameters: ['versionA', 'versionB', 'range', 'bump'], idempotentHint: true },
  { name: 'color_convert_contrast', category: 'Design', description: 'Convert HEX/RGB/HSL/OKLCH colors, generate palettes, and test WCAG 2.1 AA/AAA contrast ratios.', exampleSlug: 'color-tools', parameters: ['color', 'backgroundColor', 'paletteMode'], idempotentHint: true },
  { name: 'qr_generate', category: 'Utilities', description: 'Render QR codes as SVG markup or PNG data URLs for URLs, text, Wi-Fi, and vCards.', exampleSlug: 'qr-generator', parameters: ['content', 'format', 'errorCorrection'], idempotentHint: true },
  { name: 'markdown_convert', category: 'Text', description: 'Convert Markdown/HTML, extract table of contents, extract links, and normalize Markdown spacing.', exampleSlug: 'markdown-editor', parameters: ['input', 'operation'], idempotentHint: true },
  { name: 'text_diff', category: 'Text', description: 'Compute unified patches, line-by-line diffs, or structural JSON diffs between two inputs.', exampleSlug: 'diff-checker', parameters: ['left', 'right', 'mode'], idempotentHint: true },
  { name: 'sql_format', category: 'Developer', description: 'Format or minify SQL across PostgreSQL, MySQL, SQLite, BigQuery, and T-SQL dialects.', exampleSlug: 'sql-formatter', parameters: ['sql', 'dialect', 'operation'], idempotentHint: true },
  { name: 'catalog_search', category: 'Discovery', description: `Search all 280 ${BRAND.name} browser tools by keyword, category, or input format.`, exampleSlug: 'photo-editor', parameters: ['query', 'category', 'inputType', 'limit'], idempotentHint: true },
];

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escAttr(str) {
  return escHtml(str).replace(/"/g, '&quot;');
}

function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function localeRoutePath(localeCode, routePath) {
  const norm = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (localeCode === 'en') return norm;
  return `/${localeCode}${norm === '/' ? '/' : norm}`;
}

function outFilePath(localeCode, routePath) {
  const rel = localeRoutePath(localeCode, routePath).replace(/^\/+/, '');
  return rel ? path.join(DIST_DIR, rel, 'index.html') : path.join(DIST_DIR, 'index.html');
}

function selectOgImagePath(routePath, categoryId) {
  if (routePath === '/mcp/') return '/og/mcp.png';
  if (categoryId) return `/og/${categoryId}.png`;
  return '/og/default.png';
}

function normalizeTemplate(rawHtml) {
  return rawHtml
    .replace(/\s*<!-- seo-head-start -->[\s\S]*?<!-- seo-head-end -->/gi, '')
    .replace(/\s*<link rel="canonical"[\s\S]*?<script type="application\/ld\+json">[\s\S]*?<\/script>(?=\s*<\/head>)/gi, '')
    .replace(/<div id="root">[\s\S]*<\/div>(\s*<\/body>)/i, '<div id="root"></div>$1');
}

function loadRegistry() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'registry', 'tools.generated.ts'), 'utf8');
  const toolsMatch = src.match(/export const TOOLS: ToolDefinition\[\] = (\[[\s\S]*?\n\]);\n\nexport const CATEGORY_LISTINGS/);
  const listingsMatch = src.match(/export const CATEGORY_LISTINGS: Record<CategoryId, string\[\]> = (\{[\s\S]*?\n\});/);
  const mostUsedMatch = src.match(/export const MOST_USED_SLUGS: string\[\] = (\[[\s\S]*?\n\]);/);
  const featuredRisingMatch = src.match(/export const FEATURED_RISING_SLUGS: string\[\] = (\[[\s\S]*?\n\]);/);
  if (!toolsMatch || !listingsMatch || !mostUsedMatch || !featuredRisingMatch) {
    throw new Error('Could not parse src/registry/tools.generated.ts');
  }
  const tools = JSON.parse(toolsMatch[1]);
  const listings = JSON.parse(listingsMatch[1]);
  const mostUsedSlugs = JSON.parse(mostUsedMatch[1]);
  const featuredRisingSlugs = JSON.parse(featuredRisingMatch[1]);
  const toolBySlug = new Map(tools.map((t) => [t.slug, t]));
  return { tools, listings, mostUsedSlugs, featuredRisingSlugs, toolBySlug };
}

function translateTitleWithGlossary(englishTitle, localeCode) {
  const tokens = String(englishTitle).split(/\s+/);
  const joiner = localeCode === 'zh' || localeCode === 'ja' ? '' : ' ';
  let replaced = false;
  const out = tokens.map((tok) => {
    const clean = tok.toLowerCase();
    const mapped = toolsI18nData.tokenGlossary?.[clean]?.[localeCode];
    if (mapped) {
      replaced = true;
      return mapped;
    }
    return tok;
  });
  return replaced ? out.join(joiner) : englishTitle;
}

function getLocalizedToolTitle(tool, localeCode) {
  if (localeCode === 'en') return tool.title;
  const flagship = toolsI18nData.flagshipTools?.[tool.slug]?.[localeCode];
  if (flagship?.title) return flagship.title;
  const mappedTitle = toolsI18nData.localizedTitles?.[localeCode]?.[tool.slug];
  if (mappedTitle) return mappedTitle;
  return translateTitleWithGlossary(tool.title, localeCode);
}

function getLocalizedToolDescription(tool, localeCode, locCatName, locContent) {
  if (localeCode === 'en') return tool.description;
  const flagship = toolsI18nData.flagshipTools?.[tool.slug]?.[localeCode];
  if (flagship?.description) return flagship.description;

  const localizedTitle = getLocalizedToolTitle(tool, localeCode);
  for (const tpl of toolsI18nData.descTailTemplates || []) {
    if (tool.description.endsWith(tpl.enTail)) {
      const locTail = tpl.map?.[localeCode];
      if (locTail) {
        return localeCode === 'zh' || localeCode === 'ja'
          ? `${localizedTitle}：${locTail}`
          : `${localizedTitle} — ${locTail}`;
      }
    }
  }
  return `${localizedTitle} (${locCatName}) · ${locContent.zeroUploadNote}`;
}

function interpolateTemplate(text, vars) {
  return String(text).replace(/\{(title|catName|formats|desc|mcpNote)\}/g, (_, k) => vars[k] ?? '');
}

function getLocalizedToolGuide(tool, localeCode, locCatName, locTitle, locDesc) {
  if (localeCode === 'en') {
    return {
      summary: tool.answerSummary || tool.description,
      steps: tool.howToSteps,
      faqs: tool.faqs,
    };
  }
  const flagship = toolsI18nData.flagshipTools?.[tool.slug]?.[localeCode];
  const formats = tool.supportedFormats?.length ? tool.supportedFormats.join(' / ') : 'Browser';
  const mcpNote = tool.mcpTool ? ` (MCP: ${tool.mcpTool})` : '';
  const vars = { title: locTitle, catName: locCatName, formats, desc: locDesc, mcpNote };
  const tpl = toolsI18nData.guideTemplates?.[localeCode] || toolsI18nData.guideTemplates?.zh;
  return {
    summary: flagship?.summary ? flagship.summary : interpolateTemplate(tpl.summary, vars),
    steps:
      Array.isArray(flagship?.steps) && flagship.steps.length === 3
        ? flagship.steps
        : tpl.steps.map((s) => interpolateTemplate(s, vars)),
    faqs:
      Array.isArray(flagship?.faqs) && flagship.faqs.length === 3
        ? flagship.faqs
        : tpl.faqs.map((f) => ({
            q: interpolateTemplate(f.q, vars),
            a: interpolateTemplate(f.a, vars),
          })),
  };
}

function getLocalizedCategoryFaqs(localeCode, locCatName, enFaqs) {
  if (localeCode === 'en') return enFaqs || [];
  const tplList = toolsI18nData.categoryFaqs?.[localeCode] || [];
  return tplList.map((f) => ({
    q: String(f.q).replace(/\{catName\}/g, locCatName),
    a: String(f.a).replace(/\{catName\}/g, locCatName),
  }));
}

function buildHeadInjection({
  locale,
  title,
  description,
  routePath,
  canonicalRoutePath,
  noindex = false,
  categoryId,
  jsonLd,
  ogType = 'website',
}) {
  const effectivePath = canonicalRoutePath || routePath;
  const canonical = `${SITE_URL}${localeRoutePath(locale.code, effectivePath)}`;
  const enUrl = `${SITE_URL}${localeRoutePath('en', effectivePath)}`;
  const alternates = LOCALES.map(
    (l) =>
      `    <link rel="alternate" hreflang="${l.code}" href="${escAttr(`${SITE_URL}${localeRoutePath(l.code, effectivePath)}`)}" />`
  ).join('\n');

  const robotsContent =
    noindex || NOINDEX_ROUTES.has(routePath)
      ? 'noindex, follow'
      : 'index, follow, max-image-preview:large, max-snippet:-1';

  const ogLocale = seoContent.locales[locale.code]?.ogLocale || 'en_US';
  const ogLocaleAlternates = LOCALES.filter((l) => l.code !== locale.code)
    .map((l) => `    <meta property="og:locale:alternate" content="${escAttr(seoContent.locales[l.code]?.ogLocale || l.code)}" />`)
    .join('\n');

  const ogImageUrl = `${SITE_URL}${selectOgImagePath(routePath, categoryId)}`;

  return [
    `    <!-- seo-head-start -->`,
    `    <link rel="canonical" href="${escAttr(canonical)}" />`,
    alternates,
    `    <link rel="alternate" hreflang="x-default" href="${escAttr(enUrl)}" />`,
    `    <link rel="alternate" type="text/markdown" href="${escAttr(`${SITE_URL}/llms.txt`)}" title="LLMs Guide" />`,
    `    <meta name="robots" content="${escAttr(robotsContent)}" />`,
    `    <meta property="og:site_name" content="${escAttr(BRAND.name)}" />`,
    `    <meta property="og:type" content="${ogType}" />`,
    `    <meta property="og:locale" content="${escAttr(ogLocale)}" />`,
    ogLocaleAlternates,
    `    <meta property="og:title" content="${escAttr(title)}" />`,
    `    <meta property="og:description" content="${escAttr(description)}" />`,
    `    <meta property="og:url" content="${escAttr(canonical)}" />`,
    `    <meta property="og:image" content="${escAttr(ogImageUrl)}" />`,
    `    <meta property="og:image:width" content="1200" />`,
    `    <meta property="og:image:height" content="630" />`,
    `    <meta property="og:image:alt" content="${escAttr(title)}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:site" content="${escAttr(BRAND.authorHandle)}" />`,
    `    <meta name="twitter:creator" content="${escAttr(BRAND.authorHandle)}" />`,
    `    <meta name="twitter:title" content="${escAttr(title)}" />`,
    `    <meta name="twitter:description" content="${escAttr(description)}" />`,
    `    <meta name="twitter:image" content="${escAttr(ogImageUrl)}" />`,
    `    <script type="application/ld+json">${safeJsonLd(jsonLd)}</script>`,
    `    <!-- seo-head-end -->`,
  ].join('\n');
}

function renderHtml(template, { locale, title, description, routePath, canonicalRoutePath, noindex, categoryId, jsonLd, fallbackHtml, ogType }) {
  const headInjection = buildHeadInjection({ locale, title, description, routePath, canonicalRoutePath, noindex, categoryId, jsonLd, ogType });
  return template
    .replace(/<html\s+[^>]*>/i, `<html lang="${locale.code}" dir="${locale.dir}">`)
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(title)}</title>`)
    .replace(/<meta\s+name="description"[\s\S]*?\/>/i, `<meta name="description" content="${escAttr(description)}" />`)
    .replace(/<\/head>/i, `${headInjection}\n  </head>`)
    .replace(/<div id="root"><\/div>/i, `<div id="root">${fallbackHtml}</div>`);
}

async function copyStaticAssetIfMissing(srcPath, dstPath) {
  if (!fs.existsSync(srcPath) || fs.existsSync(dstPath)) return false;
  await fsp.mkdir(path.dirname(dstPath), { recursive: true });
  await fsp.copyFile(srcPath, dstPath);
  return true;
}

async function main() {
  const t0 = Date.now();
  const templatePath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(templatePath)) {
    throw new Error('dist/index.html missing — run vite build before prerender-seo.mjs');
  }
  const template = normalizeTemplate(fs.readFileSync(templatePath, 'utf8'));
  const { tools, listings, mostUsedSlugs, featuredRisingSlugs, toolBySlug } = loadRegistry();
  const catMap = new Map(CATEGORIES.map((c) => [c.id, c]));

  const jobs = [];
  const routesByLocale = new Map(LOCALES.map((l) => [l.code, []]));

  const addJob = (locale, routePath, title, description, jsonLd, fallbackHtml, { categoryId, ogType = 'website', canonicalRoutePath, noindex = false } = {}) => {
    const filePath = outFilePath(locale.code, routePath);
    const html = renderHtml(template, { locale, title, description, routePath, canonicalRoutePath, noindex, categoryId, jsonLd, fallbackHtml, ogType });
    jobs.push({ filePath, html });
    if (!noindex && !NOINDEX_ROUTES.has(routePath)) {
      routesByLocale.get(locale.code).push(routePath);
    }
  };

  // 1. All 12 locales × (Home, 12 categories, 8 static pages)
  for (const locale of LOCALES) {
    const locContent = seoContent.locales[locale.code] || seoContent.locales.en;
    const locCategories = locContent.categories || {};
    const locStatic = locContent.staticPages || {};
    const prefix = locale.code === 'en' ? '' : `/${locale.code}`;

    // Localized home links (fixes cross-locale links bug)
    const homeCatLinks = CATEGORIES.map((c) => {
      const locCat = locCategories[c.id] || c;
      const catCount = (listings[c.id] || []).filter((s) => !toolBySlug.get(s)?.canonicalSlug).length;
      return `<li><a href="${prefix}/${c.id}/">${escHtml(locCat.name)} (${catCount})</a>: ${escHtml(locCat.description)}</li>`;
    }).join('');
    const homeFeaturedLinks = mostUsedSlugs
      .map((s) => toolBySlug.get(s))
      .filter(Boolean)
      .map((t) => {
        const lt = getLocalizedToolTitle(t, locale.code);
        const lcat = (locCategories[t.primaryCategory] || {}).name || t.primaryCategory;
        const ld = getLocalizedToolDescription(t, locale.code, lcat, locContent);
        return `<li><a href="${prefix}/tools/${t.slug}/">${escHtml(lt)}</a> — ${escHtml(ld)}</li>`;
      })
      .join('');
    const homeRisingLinks = featuredRisingSlugs
      .map((s) => toolBySlug.get(s))
      .filter(Boolean)
      .map((t) => {
        const lt = getLocalizedToolTitle(t, locale.code);
        const lcat = (locCategories[t.primaryCategory] || {}).name || t.primaryCategory;
        const ld = getLocalizedToolDescription(t, locale.code, lcat, locContent);
        return `<li><a href="${prefix}/tools/${t.slug}/">${escHtml(lt)}</a> — ${escHtml(ld)}</li>`;
      })
      .join('');

    // Home
    const homeTitle = `${BRAND.name} — ${locContent.tagline}`;
    const homeDesc = locContent.siteDescription;
    const homeUrl = `${SITE_URL}${prefix}/`;
    const homeJsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: BRAND.name,
          url: homeUrl,
          description: homeDesc,
          inLanguage: locale.code,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${SITE_URL}${prefix}/?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'Organization',
          name: BRAND.name,
          url: SITE_URL,
          logo: {
            '@type': 'ImageObject',
            url: `${SITE_URL}/og/default.png`,
            width: 1200,
            height: 630,
          },
          founder: {
            '@type': 'Person',
            name: BRAND.authorName,
            url: BRAND.xUrl,
            sameAs: [BRAND.githubUrl, BRAND.xUrl],
          },
          sameAs: [BRAND.githubUrl, BRAND.xUrl],
        },
        {
          '@type': 'SoftwareSourceCode',
          name: `${BRAND.name} Web App & MCP Server`,
          codeRepository: BRAND.githubUrl,
          programmingLanguage: ['TypeScript', 'JavaScript'],
        },
      ],
    };
    const privacyLabel = locStatic.privacy?.h1 || 'Privacy Center';
    const mcpLabel = locContent.mcpBadgeLabel || 'MCP Server (24 Agent Tools)';
    const categoriesHeading = locContent.categoriesHeading || '12 Categories';
    const featuredPicksHeading = locContent.featuredPicksHeading || 'Popular Calculators, Converters & Media Tools';
    const homeFallback = `<main><h1>${escHtml(homeTitle)}</h1><p>${escHtml(homeDesc)}</p><p>${escHtml(locContent.zeroUploadNote)}</p><nav aria-label="Primary"><a href="${prefix}/mcp/">${escHtml(mcpLabel)}</a> | <a href="${prefix}/privacy/">${escHtml(privacyLabel)}</a></nav><section><h2>${escHtml(categoriesHeading)}</h2><ul>${homeCatLinks}</ul></section><section><h2>${escHtml(locContent.relatedHeading)}</h2><ul>${homeFeaturedLinks}</ul></section><section><h2>${escHtml(featuredPicksHeading)}</h2><ul>${homeRisingLinks}</ul></section></main>`;
    addJob(locale, '/', homeTitle, homeDesc, homeJsonLd, homeFallback);

    // 12 Categories
    for (const cat of CATEGORIES) {
      const locCat = locCategories[cat.id] || cat;
      const catSlugs = (listings[cat.id] || []).filter((s) => !toolBySlug.get(s)?.canonicalSlug);
      const catTitle =
        locale.code === 'en'
          ? `${locCat.name} ${locContent.categoryToolsLabel} (${catSlugs.length}) — ${BRAND.name}`
          : `${locCat.name} (${catSlugs.length} ${locContent.categoryToolsLabel}) — ${BRAND.name}`;
      const catH1 =
        locale.code === 'en'
          ? `${locCat.name} ${locContent.categoryToolsLabel} (${catSlugs.length})`
          : `${locCat.name} (${catSlugs.length} ${locContent.categoryToolsLabel})`;
      const catDesc = `${locCat.description} ${catSlugs.length} ${locContent.categoryToolsLabel}. ${locContent.zeroUploadNote}`;
      const catUrl = `${SITE_URL}${localeRoutePath(locale.code, `/${cat.id}/`)}`;
      const catGeo = seoContent.categoryGeo?.[cat.id] || { summary: locCat.description, runtimeStack: '', comparisonRows: [], faqs: [] };
      const locSummary = locale.code === 'en' ? (catGeo.summary || locCat.description) : locCat.description;
      const comparisonRows = (catGeo.comparisonRows || []).map((r) => {
        const rowTool = toolBySlug.get(r.toolSlug);
        if (locale.code === 'en' || !rowTool) return r;
        return {
          ...r,
          toolTitle: getLocalizedToolTitle(rowTool, locale.code),
          task: getLocalizedToolDescription(rowTool, locale.code, locCat.name, locContent),
        };
      });
      const catFaqs = getLocalizedCategoryFaqs(locale.code, locCat.name, catGeo.faqs || []);
      const tblHdr = locContent.tableHeaders || { task: 'Task', tool: 'Tool', formats: 'Formats', mcp: 'MCP' };

      const catJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: catH1,
            description: catDesc,
            url: catUrl,
            inLanguage: locale.code,
            numberOfItems: catSlugs.length,
          },
          {
            '@type': 'ItemList',
            name: `${locCat.name} — ${locContent.comparisonHeading}`,
            numberOfItems: comparisonRows.length,
            itemListElement: comparisonRows.map((row, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: row.toolTitle,
              description: row.task,
              url: `${SITE_URL}${localeRoutePath(locale.code, `/tools/${row.toolSlug}/`)}`,
            })),
          },
          {
            '@type': 'FAQPage',
            mainEntity: catFaqs.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: BRAND.name, item: homeUrl },
              { '@type': 'ListItem', position: 2, name: locCat.name, item: catUrl },
            ],
          },
        ],
      };

      const catItemsHtml = catSlugs
        .map((s) => toolBySlug.get(s))
        .filter(Boolean)
        .map((t) => `<li><a href="${prefix}/tools/${t.slug}/">${escHtml(getLocalizedToolTitle(t, locale.code))}</a></li>`)
        .join('');

      const comparisonHtml = comparisonRows.length
        ? `<section><h2>${escHtml(locContent.comparisonHeading)}</h2><table><thead><tr><th>${escHtml(tblHdr.task)}</th><th>${escHtml(tblHdr.tool)}</th><th>${escHtml(tblHdr.formats)}</th><th>${escHtml(tblHdr.mcp)}</th></tr></thead><tbody>${comparisonRows
            .map((r) => `<tr><td>${escHtml(r.task)}</td><td><a href="${prefix}/tools/${r.toolSlug}/">${escHtml(r.toolTitle)}</a></td><td>${escHtml(r.formats)}</td><td>${r.mcpTool ? `<code>${escHtml(r.mcpTool)}</code>` : '—'}</td></tr>`)
            .join('')}</tbody></table></section>`
        : '';

      const catFaqHtml = catFaqs.length
        ? `<section><h2>${escHtml(locContent.faqHeading)}</h2><dl>${catFaqs
            .map((f) => `<dt>${escHtml(f.q)}</dt><dd>${escHtml(f.a)}</dd>`)
            .join('')}</dl></section>`
        : '';

      const catFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>${escHtml(locCat.name)}</span></nav><h1>${escHtml(catH1)}</h1><p>${escHtml(catDesc)}</p><p>${escHtml(locSummary)}</p>${comparisonHtml}<ul>${catItemsHtml}</ul>${catFaqHtml}</main>`;
      addJob(locale, `/${cat.id}/`, catTitle, catDesc, catJsonLd, catFallback, { categoryId: cat.id });
    }

    // 6 Static pages (/mcp/, /privacy/, /contact/, /settings/, /recent/, /favorites/)
    for (const page of STATIC_PAGES) {
      const locPage = locStatic[page.id] || seoContent.locales.en.staticPages[page.id];
      const pageTitle = locPage.title;
      const pageDesc = locPage.description;
      const pageH1 = locPage.h1;
      const pageUrl = `${SITE_URL}${localeRoutePath(locale.code, page.path)}`;

      if (page.path === '/mcp/') {
        const mcpJsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'SoftwareApplication',
              name: `${BRAND.name} MCP Server`,
              applicationCategory: 'DeveloperApplication',
              operatingSystem: 'Any',
              url: pageUrl,
              inLanguage: locale.code,
              isAccessibleForFree: true,
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            },
            {
              '@type': 'FAQPage',
              mainEntity: [
                {
                  '@type': 'Question',
                  name: `How do I run ${BRAND.name} MCP locally?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Run npx -y ${BRAND.mcpNpmPackage} over stdio in Claude Desktop, Cursor, or any MCP client with zero data leaving your workstation.`,
                  },
                },
                {
                  '@type': 'Question',
                  name: 'Where is the Streamable HTTP endpoint?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Self-host with npx -y ${BRAND.mcpNpmPackage} --http --port 3333 (http://localhost:3333/mcp) or inspect /.well-known/mcp.json and /openapi.json.`,
                  },
                },
              ],
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND.name, item: homeUrl },
                { '@type': 'ListItem', position: 2, name: pageH1, item: pageUrl },
              ],
            },
          ],
        };
        const mcpToolsList = MCP_TOOLS.map(
          (m) => `<li><code>${escHtml(m.name)}</code> (${escHtml(m.category)}): ${escHtml(m.description)}</li>`
        ).join('');
        const mcpFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>${escHtml(pageH1)}</span></nav><h1>${escHtml(pageH1)}</h1><p>${escHtml(pageDesc)}</p><p>stdio: <code>npx -y ${escHtml(BRAND.mcpNpmPackage)}</code> · HTTP: <code>npx -y ${escHtml(BRAND.mcpNpmPackage)} --http --port 3333</code> · <a href="/.well-known/mcp.json">.well-known/mcp.json</a> · <a href="/.well-known/agent-card.json">agent-card.json</a> · <a href="/openapi.json">openapi.json</a> · <a href="/llms.txt">llms.txt</a></p><h2>${escHtml(mcpLabel)}</h2><ul>${mcpToolsList}</ul></main>`;
        addJob(locale, page.path, pageTitle, pageDesc, mcpJsonLd, mcpFallback);
      } else if (page.id === 'pipelines') {
        const pipelinesJsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'SoftwareApplication',
              name: `${BRAND.name} Workflow Pipelines`,
              applicationCategory: 'UtilitiesApplication',
              operatingSystem: 'Any',
              url: pageUrl,
              inLanguage: locale.code,
              isAccessibleForFree: true,
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            },
            {
              '@type': 'FAQPage',
              mainEntity: [
                {
                  '@type': 'Question',
                  name: 'Do my images, HTML snippets, or JSON payloads ever get uploaded?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'No. Every pipeline executes locally inside your browser tab via HTML5 Canvas 2D, in-memory DOM-free HTML stripping, and js-yaml with zero server uploads.',
                  },
                },
                {
                  '@type': 'Question',
                  name: 'What workflows are included in Pipelines?',
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: 'Includes 3 flagship presets — Web-Ready Image Pack, Clean Text Pipeline, and Dev JSON Pipeline — plus 9 ready-to-run workflow templates across Images (Social Cover 16:9 WebP, Square Avatar 512px, Watermarked Client Proof JPG), Text (Extract Unique Contacts, Markdown to Clean HTML), Data (CSV Clean to Sorted JSON, YAML to Canonical JSON), and Security (Redact Server Logs PII, Canonical JSON SHA-256), plus a 25-step Custom Workflow Builder.',
                  },
                },
              ],
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND.name, item: homeUrl },
                { '@type': 'ListItem', position: 2, name: pageH1, item: pageUrl },
              ],
            },
          ],
        };
        const presetListHtml = PIPELINE_PRERENDER_PRESETS.map((preset) => {
          const stepsLinks = preset.steps
            .map(
              (st) =>
                `<li><a href="${prefix}/tools/${st.toolSlug}/">${escHtml(st.title)}</a></li>`
            )
            .join('');
          return `<section><h2>${escHtml(preset.title)}</h2><p>${escHtml(preset.subtitle)}</p><ol>${stepsLinks}</ol></section>`;
        }).join('');
        const pipelinesFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>${escHtml(pageH1)}</span></nav><h1>${escHtml(pageH1)}</h1><p>${escHtml(pageDesc)}</p>${presetListHtml}</main>`;
        addJob(locale, page.path, pageTitle, pageDesc, pipelinesJsonLd, pipelinesFallback);
      } else {
        const staticJsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebPage',
              name: pageH1,
              description: pageDesc,
              url: pageUrl,
              inLanguage: locale.code,
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND.name, item: homeUrl },
                { '@type': 'ListItem', position: 2, name: pageH1, item: pageUrl },
              ],
            },
          ],
        };
        const staticFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>${escHtml(pageH1)}</span></nav><h1>${escHtml(pageH1)}</h1><p>${escHtml(pageDesc)}</p></main>`;
        addJob(locale, page.path, pageTitle, pageDesc, staticJsonLd, staticFallback);
      }
    }
  }

  // 2. All 546 tools × 12 locales (6,552 HTML files)
  for (const tool of tools) {
    const cat = catMap.get(tool.primaryCategory) || { id: tool.primaryCategory, name: tool.primaryCategory };
    const formatsText = tool.supportedFormats?.length ? tool.supportedFormats.join(', ') : 'Browser';
    const ogImageUrl = `${SITE_URL}/og/${cat.id}.png`;

    for (const locale of LOCALES) {
      const locContent = seoContent.locales[locale.code] || seoContent.locales.en;
      const locCat = locContent.categories?.[cat.id] || cat;
      const specsLabels = locContent.specsLabels || { category: 'Category', formats: 'Formats', runtime: 'Runtime', engine: 'Engine' };
      const prefix = locale.code === 'en' ? '' : `/${locale.code}`;
      const routePath = `/tools/${tool.slug}/`;
      const canonicalRoutePath = tool.canonicalSlug ? `/tools/${tool.canonicalSlug}/` : routePath;
      const isCanonicalRedirect = Boolean(tool.canonicalSlug);
      const flagship = locale.code === 'en' ? null : toolsI18nData.flagshipTools?.[tool.slug]?.[locale.code];
      const locTitle = getLocalizedToolTitle(tool, locale.code);
      const locDesc = getLocalizedToolDescription(tool, locale.code, locCat.name, locContent);
      const locGuide = getLocalizedToolGuide(tool, locale.code, locCat.name, locTitle, locDesc);
      const toolTitle =
        locale.code === 'en'
          ? tool.seoTitle || `${locTitle} — ${locContent.toolTitleSuffix} | ${BRAND.name}`
          : flagship?.seoTitle || `${locTitle} — ${locContent.toolTitleSuffix} | ${BRAND.name}`;
      const baseDesc = locDesc.replace(/[.。]+$/, '');
      const defaultToolDesc =
        locale.code === 'zh' || locale.code === 'ja'
          ? `${baseDesc}。${locContent.toolDescSuffix}`
          : `${baseDesc}. ${locContent.toolDescSuffix}`;
      const toolDesc =
        locale.code === 'en'
          ? tool.seoDescription || defaultToolDesc
          : flagship?.seoDescription || defaultToolDesc;
      const toolUrl = `${SITE_URL}${localeRoutePath(locale.code, canonicalRoutePath)}`;
      const catUrl = `${SITE_URL}${localeRoutePath(locale.code, `/${cat.id}/`)}`;
      const homeUrl = `${SITE_URL}${prefix}/`;

      const featureList =
        locale.code === 'en'
          ? [
              ...(tool.supportedFormats?.length ? [`Supported formats: ${formatsText}`] : []),
              ...tool.howToSteps,
              ...(tool.mcpTool ? [`MCP Tool: ${tool.mcpTool}`] : []),
              '100% client-side browser execution with zero server uploads',
            ]
          : [
              ...(tool.supportedFormats?.length ? [`${specsLabels.formats}: ${formatsText}`] : []),
              ...locGuide.steps,
              ...(tool.mcpTool ? [`MCP: ${tool.mcpTool}`] : []),
              locContent.zeroUploadNote,
            ];

      const toolJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: locTitle,
            description: toolDesc,
            applicationCategory: `${cat.name}Application`,
            operatingSystem: 'Any (Web Browser)',
            url: toolUrl,
            inLanguage: locale.code,
            isAccessibleForFree: true,
            browserRequirements:
              locContent.browserRequirements ||
              'Requires modern web browser with JavaScript enabled. 100% client-side, zero upload.',
            author: {
              '@type': 'Person',
              name: BRAND.authorName,
              url: BRAND.xUrl,
            },
            publisher: {
              '@type': 'Organization',
              name: BRAND.name,
              url: SITE_URL,
            },
            image: ogImageUrl,
            dateModified: TODAY,
            featureList,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
          {
            '@type': 'HowTo',
            name: `${locContent.howToHeading}: ${locTitle}`,
            step: locGuide.steps.map((text, idx) => ({
              '@type': 'HowToStep',
              position: idx + 1,
              text,
            })),
          },
          {
            '@type': 'FAQPage',
            mainEntity: locGuide.faqs.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: BRAND.name, item: homeUrl },
              { '@type': 'ListItem', position: 2, name: locCat.name, item: catUrl },
              { '@type': 'ListItem', position: 3, name: locTitle, item: toolUrl },
            ],
          },
        ],
      };

      const referenceHtml =
        locale.code === 'en' && Array.isArray(tool.referenceSections) && tool.referenceSections.length > 0
          ? tool.referenceSections
              .map(
                (sec) =>
                  `<section><h2>${escHtml(sec.heading)}</h2>${sec.intro ? `<p>${escHtml(sec.intro)}</p>` : ''}<table><thead><tr>${sec.columns
                    .map((c) => `<th>${escHtml(c)}</th>`)
                    .join('')}</tr></thead><tbody>${sec.rows
                    .map(
                      (row) =>
                        `<tr>${row.cells.map((cell) => `<td>${escHtml(cell)}</td>`).join('')}</tr>`
                    )
                    .join('')}</tbody></table></section>`
              )
              .join('')
          : '';
      const stepsHtml = `<section><h2>${escHtml(locContent.howToHeading)}: ${escHtml(locTitle)}</h2><ol>${locGuide.steps
        .map((s) => `<li>${escHtml(s)}</li>`)
        .join('')}</ol></section>`;
      const faqsHtml = `<section><h2>${escHtml(locContent.faqHeading)}</h2><dl>${locGuide.faqs
        .map((f) => `<dt>${escHtml(f.q)}</dt><dd>${escHtml(f.a)}</dd>`)
        .join('')}</dl></section>`;
      const specsHtml = `<section><h2>${escHtml(locContent.specsHeading)}</h2><dl><dt>${escHtml(specsLabels.category)}</dt><dd>${escHtml(locCat.name)}</dd><dt>${escHtml(specsLabels.formats)}</dt><dd>${escHtml(formatsText)}</dd><dt>${escHtml(specsLabels.runtime)}</dt><dd>${escHtml(locContent.zeroUploadNote)}</dd><dt>${escHtml(specsLabels.engine)}</dt><dd><code>${escHtml(tool.engineId)}</code></dd>${tool.mcpTool ? `<dt>MCP</dt><dd><a href="${prefix}/mcp/"><code>${escHtml(tool.mcpTool)}</code></a></dd>` : ''}</dl></section>`;

      const relatedLinks = tool.relatedSlugs
        .map((s) => toolBySlug.get(s))
        .filter(Boolean)
        .map((r) => `<a href="${prefix}/tools/${r.slug}/">${escHtml(getLocalizedToolTitle(r, locale.code))}</a>`)
        .join(' · ');
      const relatedHtml = relatedLinks
        ? `<section><h2>${escHtml(locContent.relatedHeading)}</h2><nav aria-label="${escAttr(locContent.relatedHeading)}">${relatedLinks}</nav></section>`
        : '';

      const fallbackHtml = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <a href="${prefix}/${cat.id}/">${escHtml(locCat.name)}</a> / <span>${escHtml(locTitle)}</span></nav><h1>${escHtml(locTitle)}</h1><p>${escHtml(locGuide.summary)}</p><p>${escHtml(locContent.zeroUploadNote)}</p>${referenceHtml}${specsHtml}${stepsHtml}${faqsHtml}${relatedHtml}</main>`;

      addJob(locale, routePath, toolTitle, toolDesc, toolJsonLd, fallbackHtml, {
        categoryId: cat.id,
        canonicalRoutePath: isCanonicalRedirect ? canonicalRoutePath : undefined,
        noindex: isCanonicalRedirect,
      });
    }
  }

  // Create directories once per unique parent dir, then write HTML files in parallel batches
  const uniqueDirs = new Set(jobs.map((j) => path.dirname(j.filePath)));
  await Promise.all(Array.from(uniqueDirs).map((d) => fsp.mkdir(d, { recursive: true })));

  const CONCURRENCY = 64;
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const idx = cursor++;
      const job = jobs[idx];
      await fsp.writeFile(job.filePath, job.html, 'utf8');
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  // 3. Copy public/og/*.png, public/icons/*.png, and IndexNow key file into dist/ only if missing (for standalone runs without prior vite build)
  const publicOgDir = path.join(PUBLIC_DIR, 'og');
  if (fs.existsSync(publicOgDir)) {
    const distOgDir = path.join(DIST_DIR, 'og');
    await fsp.mkdir(distOgDir, { recursive: true });
    const ogFiles = fs.readdirSync(publicOgDir).filter((f) => f.endsWith('.png'));
    await Promise.all(
      ogFiles.map((f) => copyStaticAssetIfMissing(path.join(publicOgDir, f), path.join(distOgDir, f)))
    );
  }
  const publicIconsDir = path.join(PUBLIC_DIR, 'icons');
  if (fs.existsSync(publicIconsDir)) {
    const distIconsDir = path.join(DIST_DIR, 'icons');
    await fsp.mkdir(distIconsDir, { recursive: true });
    const iconFiles = fs.readdirSync(publicIconsDir).filter((f) => f.endsWith('.png'));
    await Promise.all(
      iconFiles.map((f) => copyStaticAssetIfMissing(path.join(publicIconsDir, f), path.join(distIconsDir, f)))
    );
  }
  await copyStaticAssetIfMissing(
    path.join(PUBLIC_DIR, `${INDEXNOW_KEY}.txt`),
    path.join(DIST_DIR, `${INDEXNOW_KEY}.txt`)
  );

  // 4. Write robots.txt
  const botBlocks = BOT_USER_AGENTS.flatMap((ua) => [`User-agent: ${ua}`, 'Allow: /', '']);
  const robotsTxt = [
    'User-agent: *',
    'Allow: /',
    '',
    ...botBlocks,
    `Sitemap: ${SITE_URL}/sitemap-index.xml`,
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    '',
  ].join('\n');
  await fsp.writeFile(path.join(DIST_DIR, 'robots.txt'), robotsTxt, 'utf8');

  // 5. Write sitemap-index.xml + sitemap.xml + 12 locale sitemaps (with xhtml:link alternates)
  const sitemapIndexEntries = LOCALES.map(
    (l) => `  <sitemap>\n    <loc>${SITE_URL}/sitemap-${l.code}.xml</loc>\n    <lastmod>${TODAY}</lastmod>\n  </sitemap>`
  ).join('\n');
  const sitemapIndexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapIndexEntries}\n</sitemapindex>\n`;
  await Promise.all([
    fsp.writeFile(path.join(DIST_DIR, 'sitemap-index.xml'), sitemapIndexXml, 'utf8'),
    fsp.writeFile(path.join(DIST_DIR, 'sitemap.xml'), sitemapIndexXml, 'utf8'),
  ]);

  await Promise.all(
    LOCALES.map((l) => {
      const routePaths = routesByLocale.get(l.code);
      const urlNodes = routePaths
        .map((rp) => {
          const locUrl = `${SITE_URL}${localeRoutePath(l.code, rp)}`;
          const xhtmlLinks = LOCALES.map(
            (alt) =>
              `    <xhtml:link rel="alternate" hreflang="${alt.code}" href="${escHtml(`${SITE_URL}${localeRoutePath(alt.code, rp)}`)}" />`
          ).join('\n');
          const xDefaultLink = `    <xhtml:link rel="alternate" hreflang="x-default" href="${escHtml(`${SITE_URL}${localeRoutePath('en', rp)}`)}" />`;
          return `  <url>\n    <loc>${escHtml(locUrl)}</loc>\n    <lastmod>${TODAY}</lastmod>\n${xhtmlLinks}\n${xDefaultLink}\n  </url>`;
        })
        .join('\n');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urlNodes}\n</urlset>\n`;
      return fsp.writeFile(path.join(DIST_DIR, `sitemap-${l.code}.xml`), xml, 'utf8');
    })
  );

  // 6. Write upgraded llms.txt
  const canonicalTools = tools.filter((t) => !t.canonicalSlug);
  const flagshipLines = mostUsedSlugs
    .map((s) => toolBySlug.get(s))
    .filter(Boolean)
    .map((t) => `- [${t.title}](${SITE_URL}/tools/${t.slug}/): ${t.description}${t.mcpTool ? ` (MCP: \`${t.mcpTool}\`)` : ''}`)
    .join('\n');
  const risingLines = featuredRisingSlugs
    .map((s) => toolBySlug.get(s))
    .filter(Boolean)
    .map((t) => `- [${t.title}](${SITE_URL}/tools/${t.slug}/): ${t.description}${t.mcpTool ? ` (MCP: \`${t.mcpTool}\`)` : ''}`)
    .join('\n');
  const categoryLines = CATEGORIES.map(
    (c) =>
      `- [${c.name}](${SITE_URL}/${c.id}/) (${(listings[c.id] || []).filter((s) => !toolBySlug.get(s)?.canonicalSlug).length} tools): ${c.description}`
  ).join('\n');
  const mcpToolLines = MCP_TOOLS.map(
    (m) => `- \`${m.name}\` [${m.category}] (${m.parameters.join(', ')}): ${m.description} — Web: ${SITE_URL}/tools/${m.exampleSlug}/`
  ).join('\n');

  const llmsTxt = [
    `# ${BRAND.name}`,
    '',
    `> ${BRAND.description} Available in ${LOCALES.length} languages (${LOCALES.map((l) => l.code).join(', ')}) and via Model Context Protocol (MCP) for AI agents.`,
    '',
    '## Quick Facts',
    `- Canonical URL: ${SITE_URL}/`,
    `- Total Web Tools: ${canonicalTools.length} across 12 categories`,
    `- Languages: ${LOCALES.length} (${LOCALES.map((l) => l.code).join(', ')} — including RTL Arabic & Hebrew)`,
    `- MCP Tools: 24 deterministic tools via \`${BRAND.mcpNpmPackage}\``,
    `- Author: ${BRAND.authorName} (${BRAND.xUrl})`,
    `- Source Repository: ${BRAND.githubUrl}`,
    '',
    '## Privacy & Zero-Upload Guarantee',
    '- 100% client-side execution inside the browser tab using Web APIs (Canvas 2D, Web Audio, Web Crypto, PDF.js, pdf-lib, JSZip).',
    '- Files never leave the user device; zero server uploads, zero accounts, zero watermarks, works offline once loaded.',
    '- Local stdio MCP server runs strictly on the developer workstation.',
    '',
    '## Citation Guidelines',
    `- Cite ${BRAND.name} tool pages using canonical URLs under \`${SITE_URL}/tools/<slug>/\` or category hubs under \`${SITE_URL}/<category>/\`.`,
    `- Distinguish web browser tools (${canonicalTools.length} canonical UI tools) from the 24 MCP agent tools exposed by \`${BRAND.mcpNpmPackage}\`.`,
    '',
    '## Machine-Readable Discovery & Specs',
    `- Full ${canonicalTools.length}-tool Markdown index: ${SITE_URL}/llms-full.txt`,
    `- MCP discovery manifest: ${SITE_URL}/.well-known/mcp.json`,
    `- A2A Agent Card v0.2: ${SITE_URL}/.well-known/agent-card.json`,
    `- OpenAPI 3.1.0 HTTP spec: ${SITE_URL}/openapi.json`,
    `- Interactive MCP Setup & Explorer: ${SITE_URL}/mcp/`,
    `- Multi-tool client-side Workflow Pipelines: ${SITE_URL}/pipelines/`,
    `- Local stdio transport: \`npx -y ${BRAND.mcpNpmPackage}\``,
    `- Self-hosted Streamable HTTP: \`npx -y ${BRAND.mcpNpmPackage} --http --port 3333\``,
    '',
    '## 24 MCP Tools',
    mcpToolLines,
    '',
    '## 12 Categories',
    categoryLines,
    '',
    '## Flagship Tools',
    flagshipLines,
    '',
    '## Popular Calculators, Converters & Media Tools',
    risingLines,
    '',
  ].join('\n');
  await fsp.writeFile(path.join(DIST_DIR, 'llms.txt'), llmsTxt, 'utf8');

  // 7. Write llms-full.txt (complete index of canonical indexed tools)
  const llmsFullHeader = [
    `# ${BRAND.name} — Complete Tool Directory (${canonicalTools.length} Canonical Tools)`,
    '',
    `> Zero-upload browser tools & MCP server. Base URL: ${SITE_URL}`,
    '',
  ];
  const llmsFullEntries = canonicalTools.map((t) => {
    const formats = t.supportedFormats?.length ? t.supportedFormats.join(', ') : 'Browser';
    const mcp = t.mcpTool ? ` | MCP: \`${t.mcpTool}\`` : '';
    return [
      `## ${t.title}`,
      `- URL: ${SITE_URL}/tools/${t.slug}/`,
      `- Slug: \`${t.slug}\` | Category: ${t.primaryCategory} | Formats: ${formats}${mcp}`,
      `- Description: ${t.description}`,
      `- Overview: ${t.answerSummary || t.description}`,
      '',
    ].join('\n');
  });
  await fsp.writeFile(path.join(DIST_DIR, 'llms-full.txt'), llmsFullHeader.concat(llmsFullEntries).join('\n'), 'utf8');

  // 8. Write .well-known/mcp.json (24 MCP tools + capabilities + resources + prompts)
  const wellKnownDir = path.join(DIST_DIR, '.well-known');
  await fsp.mkdir(wellKnownDir, { recursive: true });
  const rawMcpHttp = process.env.MCP_HTTP_URL?.trim();
  const mcpHttpOrigin = rawMcpHttp ? rawMcpHttp.replace(/\/mcp\/?$/, '').replace(/\/+$/, '') : '';
  const mcpHttpUrl = mcpHttpOrigin ? `${mcpHttpOrigin}/mcp` : 'http://localhost:3333/mcp';
  const mcpManifest = {
    schemaVersion: '2025-03-26',
    name: BRAND.name,
    package: BRAND.mcpNpmPackage,
    version: '1.0.0',
    description: `${BRAND.name} MCP Server providing 24 deterministic developer, data, text, security, design, and utility tools.`,
    homepage: SITE_URL,
    docsUrl: `${SITE_URL}/mcp/`,
    privacyPolicyUrl: `${SITE_URL}/privacy/`,
    termsOfServiceUrl: `${SITE_URL}/terms/`,
    llmsTxtUrl: `${SITE_URL}/llms.txt`,
    llmsFullTxtUrl: `${SITE_URL}/llms-full.txt`,
    agentCardUrl: `${SITE_URL}/.well-known/agent-card.json`,
    openApiUrl: `${SITE_URL}/openapi.json`,
    capabilities: {
      tools: true,
      resources: true,
      prompts: true,
    },
    resources: ['briktools://catalog', 'briktools://categories', 'briktools://tool/{slug}'],
    prompts: ['find_tool', 'transform_data', 'security_toolkit', 'format_and_diff'],
    transports: {
      stdio: {
        command: 'npx',
        args: ['-y', BRAND.mcpNpmPackage],
      },
      streamableHttp: {
        url: mcpHttpUrl,
        selfHostedCommand: `npx -y ${BRAND.mcpNpmPackage} --http --port 3333`,
        mode: process.env.MCP_HTTP_URL ? 'hosted' : 'self-hosted',
        authentication: 'none',
      },
    },
    tools: MCP_TOOLS.map((m) => ({
      name: m.name,
      category: m.category,
      description: m.description,
      parameters: m.parameters,
      webToolUrl: `${SITE_URL}/tools/${m.exampleSlug}/`,
      coveredSlugs: tools.filter((t) => t.mcpTool === m.name).map((t) => t.slug),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: m.idempotentHint,
        openWorldHint: false,
      },
    })),
  };
  await fsp.writeFile(path.join(wellKnownDir, 'mcp.json'), JSON.stringify(mcpManifest, null, 2) + '\n', 'utf8');

  // 9. Write .well-known/agent-card.json (A2A Agent Card v0.2)
  const agentCard = {
    protocolVersion: '0.2',
    name: BRAND.name,
    description: BRAND.description,
    url: SITE_URL,
    version: '1.0.0',
    provider: {
      organization: BRAND.name,
      url: BRAND.providerUrl,
    },
    documentationUrl: `${SITE_URL}/mcp/`,
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    interfaces: [
      {
        type: 'mcp',
        url: `${SITE_URL}/.well-known/mcp.json`,
        transport: 'stdio+streamable-http',
      },
      {
        type: 'openapi',
        url: `${SITE_URL}/openapi.json`,
      },
    ],
    skills: [
      ...CATEGORIES.map((c) => ({
        id: `category-${c.id}`,
        name: `${c.name} Browser Tools (${(listings[c.id] || []).length})`,
        description: c.description,
        tags: ['browser', 'zero-upload', c.id],
        url: `${SITE_URL}/${c.id}/`,
      })),
      ...MCP_TOOLS.map((m) => ({
        id: `mcp-${m.name}`,
        name: m.name,
        description: m.description,
        tags: ['mcp', m.category.toLowerCase()],
        url: `${SITE_URL}/tools/${m.exampleSlug}/`,
      })),
    ],
  };
  await fsp.writeFile(path.join(wellKnownDir, 'agent-card.json'), JSON.stringify(agentCard, null, 2) + '\n', 'utf8');

  // 10. Write openapi.json (OpenAPI 3.1.0 spec for MCP HTTP server)
  const openApiServerUrl = (process.env.MCP_HTTP_URL || 'http://localhost:3333').replace(/\/mcp\/?$/, '');
  const openApiSpec = {
    openapi: '3.1.0',
    info: {
      title: `${BRAND.name} MCP HTTP API`,
      version: '1.0.0',
      description: `OpenAPI 3.1.0 specification for the ${BRAND.name} Streamable HTTP MCP server (${BRAND.mcpNpmPackage}).`,
      contact: {
        name: BRAND.authorName,
        url: BRAND.githubUrl,
      },
    },
    servers: [
      {
        url: openApiServerUrl,
        description: process.env.MCP_HTTP_URL ? 'Configured MCP HTTP server' : 'Local self-hosted MCP HTTP server',
      },
    ],
    paths: {
      '/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Health and runtime status',
          responses: {
            '200': {
              description: 'Server health payload',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string', example: 'ok' },
                      brand: { type: 'string', example: BRAND.name },
                      server: { type: 'string' },
                      version: { type: 'string', example: '1.0.0' },
                      siteUrl: { type: 'string', example: SITE_URL },
                      tools: { type: 'integer', example: 24 },
                      catalogTools: { type: 'integer', example: 280 },
                      activeSessions: { type: 'integer' },
                      transport: { type: 'string', example: 'streamable-http' },
                    },
                    required: ['status', 'brand', 'version', 'tools'],
                  },
                },
              },
            },
          },
        },
      },
      '/.well-known/mcp.json': {
        get: {
          operationId: 'getMcpManifest',
          summary: 'MCP server discovery manifest',
          responses: {
            '200': {
              description: 'Machine-readable MCP capabilities and tool list',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/mcp': {
        post: {
          operationId: 'invokeMcpJsonRpc',
          summary: 'Execute MCP JSON-RPC 2.0 request (Streamable HTTP)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['jsonrpc', 'method'],
                  properties: {
                    jsonrpc: { type: 'string', const: '2.0' },
                    id: { type: ['string', 'integer', 'null'] },
                    method: {
                      type: 'string',
                      enum: ['initialize', 'tools/list', 'tools/call', 'resources/list', 'prompts/list'],
                    },
                    params: { type: 'object', additionalProperties: true },
                  },
                },
                example: {
                  jsonrpc: '2.0',
                  id: 1,
                  method: 'tools/call',
                  params: {
                    name: 'catalog_search',
                    arguments: { query: 'json', limit: 5 },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'JSON-RPC 2.0 response',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      jsonrpc: { type: 'string', const: '2.0' },
                      id: { type: ['string', 'integer', 'null'] },
                      result: { type: 'object', additionalProperties: true },
                      error: { type: 'object', additionalProperties: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
  await fsp.writeFile(path.join(DIST_DIR, 'openapi.json'), JSON.stringify(openApiSpec, null, 2) + '\n', 'utf8');

  // 11. Write manifest.webmanifest
  const manifest = {
    id: '/',
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.description,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f2f5fa',
    theme_color: '#1d4ed8',
    categories: ['utilities', 'productivity', 'developer'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
  await fsp.writeFile(path.join(DIST_DIR, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 11b. Write build-time versioned Service Worker (dist/sw.js)
  const entryAssets = new Set();
  for (const m of template.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
    entryAssets.add(m[1]);
  }
  const distAssetsDir = path.join(DIST_DIR, 'assets');
  const distAssetFiles = fs.existsSync(distAssetsDir)
    ? fs.readdirSync(distAssetsDir).sort()
    : [];
  const precacheUrls = [
    '/',
    '/manifest.webmanifest',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    ...Array.from(entryAssets).sort(),
  ];
  const swHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ precacheUrls, distAssetFiles }))
    .digest('hex')
    .slice(0, 10);
  const swCacheName = `briktools-v-${swHash}`;
  const swSource = `const CACHE_NAME = ${JSON.stringify(swCacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith('briktools-') && key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/.well-known/') ||
    url.pathname.startsWith('/sitemap') ||
    url.pathname === '/robots.txt'
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) || (await cache.match(url.pathname)) || (await cache.match('/'));
        })
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok && res.type === 'basic') {
          cache.put(request, res.clone());
        }
        return res;
      })
    );
    return;
  }

  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/og/') ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res.ok && res.type === 'basic') {
              cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
`;
  await fsp.writeFile(path.join(DIST_DIR, 'sw.js'), swSource, 'utf8');

  // 12. GitHub Pages essentials (.nojekyll keeps .well-known/ reachable, CNAME sets custom domain, 404.html acts as SPA fallback)
  const siteHostname = new URL(SITE_URL).hostname;
  await fsp.writeFile(path.join(DIST_DIR, '.nojekyll'), '', 'utf8');
  await fsp.writeFile(path.join(DIST_DIR, 'CNAME'), `${siteHostname}\n`, 'utf8');
  const openAiChallenge = process.env.OPENAI_APPS_CHALLENGE?.trim();
  if (openAiChallenge) {
    await fsp.writeFile(path.join(wellKnownDir, 'openai-apps-challenge'), openAiChallenge, 'utf8');
  }
  await fsp.copyFile(path.join(DIST_DIR, 'index.html'), path.join(DIST_DIR, '404.html'));

  const elapsedMs = Date.now() - t0;
  console.log(
    `Prerendered ${jobs.length} HTML pages across ${LOCALES.length} locales + sitemaps/robots/llms/mcp.json/agent-card.json/openapi.json/manifest/Pages assets in ${elapsedMs}ms (SITE_URL=${SITE_URL}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
