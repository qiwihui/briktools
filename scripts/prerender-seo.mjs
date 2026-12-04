import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fsp = fs.promises;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://jellytools.qiwihui.com').replace(/\/+$/, '');
const TODAY = new Date().toISOString().slice(0, 10);

const BRAND = {
  name: 'Jelly Tools',
  shortName: 'JELLY TOOLS',
  tagline: '546 Free Online Tools, No Upload',
  description:
    'Everything you need, right in your browser. 546 free client-side tools across 12 categories. Your files never leave this device.',
  authorName: 'Qiwihui',
  authorHandle: '@qiwihuix',
  githubUrl: 'https://github.com/qiwihui/jellytools',
  xUrl: 'https://x.com/qiwihuix',
  buyMeACoffeeUrl: 'https://buymeacoffee.com/qiwihui',
  mcpNpmPackage: '@qiwihui/jellytools-mcp',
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
  {
    path: '/mcp/',
    title: `MCP Server & AI Agent Integration — ${BRAND.name}`,
    h1: `${BRAND.name} MCP Server`,
    description: `Connect Claude Desktop, Cursor, ChatGPT, and Manus to ${BRAND.name}'s 24 zero-upload MCP tools via local stdio (${BRAND.mcpNpmPackage}) or remote HTTP ${BRAND.mcpEndpointPath}.`,
  },
  {
    path: '/privacy/',
    title: `Privacy Center — ${BRAND.name}`,
    h1: 'Privacy Center',
    description: `Zero-upload browser architecture: every one of the 546 ${BRAND.name} tools runs strictly inside your browser tab.`,
  },
  {
    path: '/contact/',
    title: `Contact & Support — ${BRAND.name}`,
    h1: 'Contact & Support',
    description: `Contact ${BRAND.name}, report edge cases, or request new zero-upload client-side browser tools.`,
  },
  {
    path: '/settings/',
    title: `Settings — ${BRAND.name}`,
    h1: 'Settings',
    description: `Preferences, theme, language, and local IndexedDB storage controls for ${BRAND.name}.`,
  },
  {
    path: '/recent/',
    title: `Recent — ${BRAND.name}`,
    h1: 'Recent Files & Tools',
    description: `Files and tools you used recently in your browser on ${BRAND.name}.`,
  },
  {
    path: '/favorites/',
    title: `Favorites — ${BRAND.name}`,
    h1: 'Favorites',
    description: `Starred ${BRAND.name} tools saved locally in your browser IndexedDB.`,
  },
];

const MCP_TOOLS = [
  { name: 'json_transform', category: 'Data', description: 'Format, minify, validate, sort keys, flatten/unflatten, query JSONPath, convert YAML/JSON, and infer TypeScript types.', exampleSlug: 'json-studio', parameters: ['input', 'operation', 'path'] },
  { name: 'csv_transform', category: 'Data', description: 'Parse, clean, filter, deduplicate, summarize columns, and convert CSV/TSV to JSON or SQL INSERT statements.', exampleSlug: 'csv-studio', parameters: ['input', 'operation', 'delimiter'] },
  { name: 'text_clean_extract', category: 'Text', description: 'Trim whitespace, deduplicate or sort lines, strip HTML, extract URLs/emails/numbers, and compute word stats.', exampleSlug: 'text-cleaner', parameters: ['text', 'operation'] },
  { name: 'case_convert', category: 'Text', description: 'Convert strings across camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, and URL slugs.', exampleSlug: 'case-converter', parameters: ['text', 'targetCase'] },
  { name: 'encoding_convert', category: 'Developer', description: 'UTF-8 safe encode/decode for Base64, Base32, URL percent-encoding, HTML entities, Hex, Binary, Octal, and ROT13.', exampleSlug: 'base64', parameters: ['input', 'codec', 'direction'] },
  { name: 'regex_test', category: 'Developer', description: 'Evaluate regular expressions with g/i/m/s/u flags and return match offsets, capture groups, splits, or escapes.', exampleSlug: 'regex-tester', parameters: ['pattern', 'text', 'flags', 'operation'] },
  { name: 'hash_compute', category: 'Security', description: 'Compute cryptographic digests (SHA-256, SHA-384, SHA-512, SHA-1) and HMAC-SHA256 signatures.', exampleSlug: 'hash-generator', parameters: ['input', 'algorithm', 'hmacKey', 'encoding'] },
  { name: 'crypto_aes_gcm', category: 'Security', description: 'Authenticated AES-256-GCM encryption and decryption with PBKDF2-SHA256 key derivation.', exampleSlug: 'encrypt-text', parameters: ['mode', 'payload', 'passphrase', 'iterations'] },
  { name: 'password_generate', category: 'Security', description: 'Generate CSPRNG passwords, passphrases, hex tokens, Base64 secrets, and PINs with entropy bits.', exampleSlug: 'password-generator', parameters: ['type', 'length', 'count', 'symbols'] },
  { name: 'jwt_inspect_sign', category: 'Developer', description: 'Decode JWT headers and claims, inspect timestamps, and sign or verify HS256/HS384/HS512 tokens.', exampleSlug: 'jwt-decoder', parameters: ['operation', 'token', 'payload', 'secret', 'alg'] },
  { name: 'totp_generate', category: 'Security', description: 'Generate RFC 6238 time-based one-time passwords (TOTP) from Base32 secrets.', exampleSlug: 'totp-generator', parameters: ['secret', 'digits', 'period', 'algorithm'] },
  { name: 'uuid_nanoid_generate', category: 'Developer', description: 'Generate cryptographically random UUID v4, timestamp-ordered UUID v7, or NanoID batches.', exampleSlug: 'uuid-generator', parameters: ['format', 'count', 'size', 'alphabet'] },
  { name: 'unit_convert', category: 'Utilities', description: 'Convert length, mass, temperature, speed, area, volume, and SI/IEC byte units accurately.', exampleSlug: 'unit-converter', parameters: ['category', 'value', 'from', 'to'] },
  { name: 'finance_calculate', category: 'Utilities', description: 'Compute compound/simple interest, loan EMI, mortgage, CAGR, ROI, profit margin, VAT, and percentage math.', exampleSlug: 'compound-interest', parameters: ['formula', 'inputs'] },
  { name: 'subnet_calculate', category: 'Developer', description: 'Calculate IPv4/IPv6 CIDR network address, broadcast, netmask, usable host range, and subnet splits.', exampleSlug: 'subnet-calculator', parameters: ['cidr', 'operation', 'prefixLength'] },
  { name: 'chmod_calculate', category: 'Developer', description: 'Convert Unix file permissions between octal (0755) and symbolic (rwxr-xr-x) notation.', exampleSlug: 'chmod-calculator', parameters: ['input'] },
  { name: 'cron_explain', category: 'Developer', description: 'Parse 5-field cron expressions into plain-English schedules and upcoming execution timestamps.', exampleSlug: 'cron-helper', parameters: ['expression', 'count', 'fromIso'] },
  { name: 'semver_compare', category: 'Developer', description: 'Parse Semantic Versioning 2.0.0 strings, compare precedence, bump versions, and test ranges.', exampleSlug: 'semver-calculator', parameters: ['versionA', 'versionB', 'range', 'bump'] },
  { name: 'color_convert_contrast', category: 'Design', description: 'Convert HEX/RGB/HSL/OKLCH colors, generate palettes, and test WCAG 2.1 AA/AAA contrast ratios.', exampleSlug: 'color-tools', parameters: ['color', 'backgroundColor', 'paletteMode'] },
  { name: 'qr_generate', category: 'Utilities', description: 'Render QR codes as SVG markup or PNG data URLs for URLs, text, Wi-Fi, and vCards.', exampleSlug: 'qr-generator', parameters: ['content', 'format', 'errorCorrection'] },
  { name: 'markdown_convert', category: 'Text', description: 'Convert Markdown/HTML, extract table of contents, extract links, and normalize Markdown spacing.', exampleSlug: 'markdown-editor', parameters: ['input', 'operation'] },
  { name: 'text_diff', category: 'Text', description: 'Compute unified patches, line-by-line diffs, or structural JSON diffs between two inputs.', exampleSlug: 'text-diff', parameters: ['left', 'right', 'mode'] },
  { name: 'sql_format', category: 'Developer', description: 'Format or minify SQL across PostgreSQL, MySQL, SQLite, BigQuery, and T-SQL dialects.', exampleSlug: 'sql-formatter', parameters: ['sql', 'dialect', 'operation'] },
  { name: 'catalog_search', category: 'Discovery', description: `Search all 546 ${BRAND.name} browser tools by keyword, category, or input format.`, exampleSlug: 'photo-editor', parameters: ['query', 'category', 'inputType', 'limit'] },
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

function loadRegistry() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'registry', 'tools.generated.ts'), 'utf8');
  const toolsMatch = src.match(/export const TOOLS: ToolDefinition\[\] = (\[[\s\S]*?\n\]);\n\nexport const CATEGORY_LISTINGS/);
  const listingsMatch = src.match(/export const CATEGORY_LISTINGS: Record<CategoryId, string\[\]> = (\{[\s\S]*?\n\});/);
  const mostUsedMatch = src.match(/export const MOST_USED_SLUGS: string\[\] = (\[[\s\S]*?\n\]);/);
  if (!toolsMatch || !listingsMatch || !mostUsedMatch) {
    throw new Error('Could not parse src/registry/tools.generated.ts');
  }
  const tools = JSON.parse(toolsMatch[1]);
  const listings = JSON.parse(listingsMatch[1]);
  const mostUsedSlugs = JSON.parse(mostUsedMatch[1]);
  const toolBySlug = new Map(tools.map((t) => [t.slug, t]));
  return { tools, listings, mostUsedSlugs, toolBySlug };
}

function buildHeadInjection({ locale, title, description, routePath, jsonLd, ogType = 'website' }) {
  const canonical = `${SITE_URL}${localeRoutePath(locale.code, routePath)}`;
  const enUrl = `${SITE_URL}${localeRoutePath('en', routePath)}`;
  const alternates = LOCALES.map(
    (l) => `    <link rel="alternate" hreflang="${l.code}" href="${escAttr(`${SITE_URL}${localeRoutePath(l.code, routePath)}`)}" />`
  ).join('\n');

  return [
    `    <link rel="canonical" href="${escAttr(canonical)}" />`,
    alternates,
    `    <link rel="alternate" hreflang="x-default" href="${escAttr(enUrl)}" />`,
    `    <link rel="manifest" href="/manifest.webmanifest" />`,
    `    <meta property="og:site_name" content="${escAttr(BRAND.name)}" />`,
    `    <meta property="og:type" content="${ogType}" />`,
    `    <meta property="og:title" content="${escAttr(title)}" />`,
    `    <meta property="og:description" content="${escAttr(description)}" />`,
    `    <meta property="og:url" content="${escAttr(canonical)}" />`,
    `    <meta name="twitter:card" content="summary" />`,
    `    <meta name="twitter:title" content="${escAttr(title)}" />`,
    `    <meta name="twitter:description" content="${escAttr(description)}" />`,
    `    <script type="application/ld+json">${safeJsonLd(jsonLd)}</script>`,
  ].join('\n');
}

function renderHtml(template, { locale, title, description, routePath, jsonLd, fallbackHtml, ogType }) {
  const headInjection = buildHeadInjection({ locale, title, description, routePath, jsonLd, ogType });
  return template
    .replace(/<html\s+[^>]*>/i, `<html lang="${locale.code}" dir="${locale.dir}">`)
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(title)}</title>`)
    .replace(/<meta\s+name="description"[\s\S]*?\/>/i, `<meta name="description" content="${escAttr(description)}" />`)
    .replace(/<\/head>/i, `${headInjection}\n  </head>`)
    .replace(/<div id="root"><\/div>/i, `<div id="root">${fallbackHtml}</div>`);
}

function localizedTitleSuffix(locale) {
  return locale.code === 'en' ? '' : ` (${locale.name})`;
}

async function main() {
  const t0 = Date.now();
  const templatePath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(templatePath)) {
    throw new Error('dist/index.html missing — run vite build before prerender-seo.mjs');
  }
  const template = fs.readFileSync(templatePath, 'utf8');
  const { tools, listings, mostUsedSlugs, toolBySlug } = loadRegistry();
  const catMap = new Map(CATEGORIES.map((c) => [c.id, c]));

  const jobs = [];
  const urlsByLocale = new Map(LOCALES.map((l) => [l.code, []]));

  const addJob = (locale, routePath, title, description, jsonLd, fallbackHtml, ogType = 'website') => {
    const filePath = outFilePath(locale.code, routePath);
    const html = renderHtml(template, { locale, title, description, routePath, jsonLd, fallbackHtml, ogType });
    jobs.push({ filePath, html });
    urlsByLocale.get(locale.code).push(`${SITE_URL}${localeRoutePath(locale.code, routePath)}`);
  };

  // Precompute fallback snippets that don't depend heavily on locale
  const homeCatLinks = CATEGORIES.map(
    (c) => `<li><a href="/${c.id}/">${escHtml(c.name)} (${(listings[c.id] || []).length})</a>: ${escHtml(c.description)}</li>`
  ).join('');
  const homeFeaturedLinks = mostUsedSlugs
    .map((s) => toolBySlug.get(s))
    .filter(Boolean)
    .map((t) => `<li><a href="/tools/${t.slug}/">${escHtml(t.title)}</a> — ${escHtml(t.description)}</li>`)
    .join('');

  // 1. All 8 locales × (Home, 12 categories, 6 static pages)
  for (const locale of LOCALES) {
    const suffix = localizedTitleSuffix(locale);
    const prefix = locale.code === 'en' ? '' : `/${locale.code}`;

    // Home
    const homeTitle = `${BRAND.name} — ${BRAND.tagline}${suffix}`;
    const homeJsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: BRAND.name,
          url: `${SITE_URL}${prefix}/`,
          description: BRAND.description,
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
          sameAs: [BRAND.githubUrl, BRAND.xUrl],
        },
      ],
    };
    const homeFallback = `<main><h1>${escHtml(BRAND.name)} — ${escHtml(BRAND.tagline)}</h1><p>${escHtml(BRAND.description)}</p><nav aria-label="Primary"><a href="${prefix}/mcp/">MCP Server (24 Agent Tools)</a> | <a href="${prefix}/privacy/">Privacy Center</a></nav><section><h2>12 Categories</h2><ul>${homeCatLinks}</ul></section><section><h2>Most Used Tools</h2><ul>${homeFeaturedLinks}</ul></section></main>`;
    addJob(locale, '/', homeTitle, BRAND.description, homeJsonLd, homeFallback);

    // 12 Categories
    for (const cat of CATEGORIES) {
      const catSlugs = listings[cat.id] || [];
      const catTitle = `${cat.name} Tools (${catSlugs.length}) — ${BRAND.name}${suffix}`;
      const catDesc = `${cat.description} ${catSlugs.length} free browser-based tools with zero file uploads.`;
      const catUrl = `${SITE_URL}${localeRoutePath(locale.code, `/${cat.id}/`)}`;
      const catJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: `${cat.name} Tools`,
            description: catDesc,
            url: catUrl,
            inLanguage: locale.code,
            numberOfItems: catSlugs.length,
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: BRAND.name, item: `${SITE_URL}${prefix}/` },
              { '@type': 'ListItem', position: 2, name: cat.name, item: catUrl },
            ],
          },
        ],
      };
      const catItemsHtml = catSlugs
        .map((s) => toolBySlug.get(s))
        .filter(Boolean)
        .map((t) => `<li><a href="${prefix}/tools/${t.slug}/">${escHtml(t.title)}</a></li>`)
        .join('');
      const catFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>${escHtml(cat.name)}</span></nav><h1>${escHtml(cat.name)} Tools (${catSlugs.length})</h1><p>${escHtml(catDesc)}</p><ul>${catItemsHtml}</ul></main>`;
      addJob(locale, `/${cat.id}/`, catTitle, catDesc, catJsonLd, catFallback);
    }

    // 6 Static pages (/mcp/, /privacy/, /contact/, /settings/, /recent/, /favorites/)
    for (const page of STATIC_PAGES) {
      const pageTitle = `${page.title}${suffix}`;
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
                  name: `Where is the remote Streamable HTTP endpoint?`,
                  acceptedAnswer: {
                    '@type': 'Answer',
                    text: `Connect remote agents like ChatGPT Connectors or Manus to ${SITE_URL}${BRAND.mcpEndpointPath} or inspect /.well-known/mcp.json.`,
                  },
                },
              ],
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND.name, item: `${SITE_URL}${prefix}/` },
                { '@type': 'ListItem', position: 2, name: 'MCP Server', item: pageUrl },
              ],
            },
          ],
        };
        const mcpToolsList = MCP_TOOLS.map(
          (m) => `<li><code>${escHtml(m.name)}</code> (${escHtml(m.category)}): ${escHtml(m.description)}</li>`
        ).join('');
        const mcpFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>MCP</span></nav><h1>${escHtml(page.h1)}</h1><p>${escHtml(page.description)}</p><p>stdio: <code>npx -y ${escHtml(BRAND.mcpNpmPackage)}</code> · HTTP: <code>${escHtml(`${SITE_URL}${BRAND.mcpEndpointPath}`)}</code> · <a href="/.well-known/mcp.json">.well-known/mcp.json</a> · <a href="/llms.txt">llms.txt</a></p><h2>24 MCP Tools</h2><ul>${mcpToolsList}</ul></main>`;
        addJob(locale, page.path, pageTitle, page.description, mcpJsonLd, mcpFallback);
      } else {
        const staticJsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebPage',
              name: page.h1,
              description: page.description,
              url: pageUrl,
              inLanguage: locale.code,
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: BRAND.name, item: `${SITE_URL}${prefix}/` },
                { '@type': 'ListItem', position: 2, name: page.h1, item: pageUrl },
              ],
            },
          ],
        };
        const staticFallback = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <span>${escHtml(page.h1)}</span></nav><h1>${escHtml(page.h1)}</h1><p>${escHtml(page.description)}</p></main>`;
        addJob(locale, page.path, pageTitle, page.description, staticJsonLd, staticFallback);
      }
    }
  }

  // 2. All 546 tools × 8 locales (4,368 HTML files)
  for (const tool of tools) {
    const cat = catMap.get(tool.primaryCategory) || { id: tool.primaryCategory, name: tool.primaryCategory };
    const summaryText = tool.answerSummary || tool.description;
    const formatsHtml = tool.supportedFormats?.length
      ? `<p>Formats: ${tool.supportedFormats.map((f) => `<span>${escHtml(f)}</span>`).join(', ')}</p>`
      : '';
    const stepsHtml = `<section><h2>How to use ${escHtml(tool.title)}</h2><ol>${tool.howToSteps
      .map((s) => `<li>${escHtml(s)}</li>`)
      .join('')}</ol></section>`;
    const faqsHtml = `<section><h2>FAQ</h2><dl>${tool.faqs
      .map((f) => `<dt>${escHtml(f.q)}</dt><dd>${escHtml(f.a)}</dd>`)
      .join('')}</dl></section>`;

    for (const locale of LOCALES) {
      const suffix = localizedTitleSuffix(locale);
      const prefix = locale.code === 'en' ? '' : `/${locale.code}`;
      const routePath = `/tools/${tool.slug}/`;
      const toolTitle = `${tool.title} — ${BRAND.name}${suffix}`;
      const toolUrl = `${SITE_URL}${localeRoutePath(locale.code, routePath)}`;
      const catUrl = `${SITE_URL}${localeRoutePath(locale.code, `/${cat.id}/`)}`;
      const homeUrl = `${SITE_URL}${prefix}/`;

      const toolJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            name: tool.title,
            description: tool.description,
            applicationCategory: `${cat.name}Application`,
            operatingSystem: 'Any (Web Browser)',
            url: toolUrl,
            inLanguage: locale.code,
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
          {
            '@type': 'HowTo',
            name: `How to use ${tool.title}`,
            step: tool.howToSteps.map((text, idx) => ({
              '@type': 'HowToStep',
              position: idx + 1,
              text,
            })),
          },
          {
            '@type': 'FAQPage',
            mainEntity: tool.faqs.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: BRAND.name, item: homeUrl },
              { '@type': 'ListItem', position: 2, name: cat.name, item: catUrl },
              { '@type': 'ListItem', position: 3, name: tool.title, item: toolUrl },
            ],
          },
        ],
      };

      const mcpLine = tool.mcpTool
        ? `<p><a href="${prefix}/mcp/">Available in MCP: ${escHtml(tool.mcpTool)}</a></p>`
        : '';
      const relatedLinks = tool.relatedSlugs
        .map((s) => toolBySlug.get(s))
        .filter(Boolean)
        .map((r) => `<a href="${prefix}/tools/${r.slug}/">${escHtml(r.title)}</a>`)
        .join(' · ');

      const fallbackHtml = `<main><nav aria-label="Breadcrumb"><a href="${prefix}/">${escHtml(BRAND.name)}</a> / <a href="${prefix}/${cat.id}/">${escHtml(cat.name)}</a> / <span>${escHtml(tool.title)}</span></nav><h1>${escHtml(tool.title)}</h1><p>${escHtml(summaryText)}</p>${formatsHtml}${mcpLine}${stepsHtml}${faqsHtml}<nav aria-label="Related tools">${relatedLinks}</nav></main>`;

      addJob(locale, routePath, toolTitle, tool.description, toolJsonLd, fallbackHtml);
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

  // 3. Write robots.txt
  const robotsTxt = [
    'User-agent: *',
    'Allow: /',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    '',
    'User-agent: GPTBot',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: Google-Extended',
    'Allow: /',
    '',
    `Sitemap: ${SITE_URL}/sitemap-index.xml`,
    '',
  ].join('\n');
  await fsp.writeFile(path.join(DIST_DIR, 'robots.txt'), robotsTxt, 'utf8');

  // 4. Write sitemap-index.xml + 8 locale sitemaps
  const sitemapIndexEntries = LOCALES.map(
    (l) => `  <sitemap>\n    <loc>${SITE_URL}/sitemap-${l.code}.xml</loc>\n    <lastmod>${TODAY}</lastmod>\n  </sitemap>`
  ).join('\n');
  const sitemapIndexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapIndexEntries}\n</sitemapindex>\n`;
  await fsp.writeFile(path.join(DIST_DIR, 'sitemap-index.xml'), sitemapIndexXml, 'utf8');

  await Promise.all(
    LOCALES.map((l) => {
      const urls = urlsByLocale.get(l.code);
      const urlNodes = urls
        .map((u) => `  <url>\n    <loc>${escHtml(u)}</loc>\n    <lastmod>${TODAY}</lastmod>\n  </url>`)
        .join('\n');
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
      return fsp.writeFile(path.join(DIST_DIR, `sitemap-${l.code}.xml`), xml, 'utf8');
    })
  );

  // 5. Write llms.txt
  const flagshipLines = mostUsedSlugs
    .map((s) => toolBySlug.get(s))
    .filter(Boolean)
    .map((t) => `- [${t.title}](${SITE_URL}/tools/${t.slug}/): ${t.description}${t.mcpTool ? ` (MCP: \`${t.mcpTool}\`)` : ''}`)
    .join('\n');
  const categoryLines = CATEGORIES.map(
    (c) => `- [${c.name}](${SITE_URL}/${c.id}/) (${(listings[c.id] || []).length} tools): ${c.description}`
  ).join('\n');

  const llmsTxt = [
    `# ${BRAND.name}`,
    '',
    `> ${BRAND.description} Available in 8 languages (en, zh, ja, es, fr, de, hi, ar) and via Model Context Protocol (MCP) for AI agents.`,
    '',
    '## MCP & Agent Integration',
    `- Interactive MCP Setup & Tool Explorer: ${SITE_URL}/mcp/`,
    `- Local stdio transport: \`npx -y ${BRAND.mcpNpmPackage}\``,
    `- Remote Streamable HTTP endpoint: ${SITE_URL}${BRAND.mcpEndpointPath}`,
    `- Machine-readable MCP discovery manifest: ${SITE_URL}/.well-known/mcp.json`,
    `- Full 546-tool Markdown index: ${SITE_URL}/llms-full.txt`,
    '',
    '## Categories (12)',
    categoryLines,
    '',
    '## Flagship Tools',
    flagshipLines,
    '',
  ].join('\n');
  await fsp.writeFile(path.join(DIST_DIR, 'llms.txt'), llmsTxt, 'utf8');

  // 6. Write llms-full.txt (complete index of all 546 tools)
  const llmsFullHeader = [
    `# ${BRAND.name} — Complete Tool Directory (546 Tools)`,
    '',
    `> Zero-upload browser tools & MCP server. Base URL: ${SITE_URL}`,
    '',
  ];
  const llmsFullEntries = tools.map((t) => {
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

  // 7. Write .well-known/mcp.json (24 MCP tools)
  const wellKnownDir = path.join(DIST_DIR, '.well-known');
  await fsp.mkdir(wellKnownDir, { recursive: true });
  const mcpManifest = {
    schemaVersion: '2025-03-26',
    name: BRAND.name,
    package: BRAND.mcpNpmPackage,
    version: '1.0.0',
    description: `${BRAND.name} MCP Server providing 24 deterministic developer, data, text, security, design, and utility tools.`,
    homepage: SITE_URL,
    docsUrl: `${SITE_URL}/mcp/`,
    llmsTxtUrl: `${SITE_URL}/llms.txt`,
    llmsFullTxtUrl: `${SITE_URL}/llms-full.txt`,
    transports: {
      stdio: {
        command: 'npx',
        args: ['-y', BRAND.mcpNpmPackage],
      },
      streamableHttp: {
        url: `${SITE_URL}${BRAND.mcpEndpointPath}`,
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
    })),
  };
  await fsp.writeFile(path.join(wellKnownDir, 'mcp.json'), JSON.stringify(mcpManifest, null, 2) + '\n', 'utf8');

  // 8. Write manifest.webmanifest
  const manifest = {
    name: BRAND.name,
    short_name: BRAND.name,
    description: BRAND.description,
    start_url: '/',
    display: 'standalone',
    background_color: '#f2f5fa',
    theme_color: '#2563eb',
    icons: [
      {
        src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%232563eb'/%3E%3Crect x='7' y='7' width='8' height='8' rx='2' fill='%23ffffff'/%3E%3Crect x='17' y='7' width='8' height='8' rx='2' fill='%23ffffff' fill-opacity='0.75'/%3E%3Crect x='7' y='17' width='8' height='8' rx='2' fill='%23ffffff' fill-opacity='0.75'/%3E%3Crect x='17' y='17' width='8' height='8' rx='2' fill='%23ffffff' fill-opacity='0.45'/%3E%3C/svg%3E",
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
  await fsp.writeFile(path.join(DIST_DIR, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 9. GitHub Pages essentials (.nojekyll keeps .well-known/ reachable, CNAME sets custom domain, 404.html acts as SPA fallback)
  const siteHostname = new URL(SITE_URL).hostname;
  await fsp.writeFile(path.join(DIST_DIR, '.nojekyll'), '', 'utf8');
  await fsp.writeFile(path.join(DIST_DIR, 'CNAME'), `${siteHostname}\n`, 'utf8');
  await fsp.copyFile(path.join(DIST_DIR, 'index.html'), path.join(DIST_DIR, '404.html'));

  const elapsedMs = Date.now() - t0;
  console.log(
    `Prerendered ${jobs.length} HTML pages across ${LOCALES.length} locales + sitemaps/robots/llms/mcp.json/manifest/Pages assets in ${elapsedMs}ms (SITE_URL=${SITE_URL}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
