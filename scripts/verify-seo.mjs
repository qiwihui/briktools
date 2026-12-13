import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://briktools.com').replace(/\/+$/, '');

const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'hi', 'ar', 'he', 'tr', 'pt', 'ko'];
const CATEGORIES = [
  'images', 'pdf', 'data', 'developer', 'text', 'design',
  'files', 'utilities', 'business', 'social', 'security', 'media',
];
const STATIC_PAGES = ['pipelines', 'mcp', 'privacy', 'terms', 'contact', 'settings', 'recent', 'favorites'];
const NOINDEX_SLUGS = new Set(['recent', 'favorites', 'settings']);
const OG_IMAGE_NAMES = ['default', 'mcp', ...CATEGORIES];
const PWA_ICON_NAMES = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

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

const MCP_TOOL_NAMES = [
  'json_transform',
  'csv_transform',
  'text_clean_extract',
  'case_convert',
  'encoding_convert',
  'regex_test',
  'hash_compute',
  'crypto_aes_gcm',
  'password_generate',
  'jwt_inspect_sign',
  'totp_generate',
  'uuid_nanoid_generate',
  'unit_convert',
  'finance_calculate',
  'subnet_calculate',
  'chmod_calculate',
  'cron_explain',
  'semver_compare',
  'color_convert_contrast',
  'qr_generate',
  'markdown_convert',
  'text_diff',
  'sql_format',
  'catalog_search',
];

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

function assertExists(relPath) {
  const full = path.join(DIST, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing expected output file: dist/${relPath}`);
  }
  return full;
}

function loadRegistryTools() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'registry', 'tools.generated.ts'), 'utf8');
  const match = src.match(/export const TOOLS: ToolDefinition\[\] = (\[[\s\S]*?\n\]);\n\nexport const CATEGORY_LISTINGS/);
  if (!match) fail('Could not parse src/registry/tools.generated.ts');
  return JSON.parse(match[1]);
}

function verifyPng(relPath) {
  const full = assertExists(relPath);
  const stat = fs.statSync(full);
  if (stat.size <= 0) {
    fail(`dist/${relPath} is empty (0 bytes)`);
  }
  const fd = fs.openSync(full, 'r');
  const buf = Buffer.alloc(4);
  fs.readSync(fd, buf, 0, 4, 0);
  fs.closeSync(fd);
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    fail(`dist/${relPath} does not start with PNG signature 89 50 4E 47`);
  }
}

function verifyHtmlSample(
  relPath,
  {
    expectedLang,
    expectedDir,
    expectedCanonical,
    expectedRobots = 'index, follow, max-image-preview:large, max-snippet:-1',
    expectedOgImage,
    requiredHref,
    requiredTitleIncludes,
    forbiddenTitleIncludes,
    requiredBodyIncludes = [],
    requireToolSchema = false,
    requireCategorySchema = false,
  }
) {
  const full = assertExists(relPath);
  const html = fs.readFileSync(full, 'utf8');

  if (!new RegExp(`<html\\s+lang="${expectedLang}"\\s+dir="${expectedDir}"`, 'i').test(html)) {
    fail(`${relPath}: missing <html lang="${expectedLang}" dir="${expectedDir}">`);
  }
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  if (!titleMatch || !titleMatch[1].trim()) {
    fail(`${relPath}: missing non-empty <title>`);
  }
  const decodedTitle = titleMatch[1]
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"');
  if (requiredTitleIncludes && !decodedTitle.includes(requiredTitleIncludes)) {
    fail(`${relPath}: expected <title> to include "${requiredTitleIncludes}", got "${decodedTitle}"`);
  }
  if (forbiddenTitleIncludes && decodedTitle.includes(forbiddenTitleIncludes)) {
    fail(`${relPath}: unexpected generic <title> fragment "${forbiddenTitleIncludes}" in "${decodedTitle}"`);
  }
  for (const needle of requiredBodyIncludes) {
    if (!html.includes(needle)) {
      fail(`${relPath}: expected HTML body to include "${needle}"`);
    }
  }
  if (!/<meta\s+name="description"\s+content="[^"]+"/i.test(html)) {
    fail(`${relPath}: missing <meta name="description">`);
  }
  if (!html.includes(`<link rel="canonical" href="${expectedCanonical}" />`)) {
    fail(`${relPath}: missing canonical link ${expectedCanonical}`);
  }
  if (!html.includes(`<meta name="robots" content="${expectedRobots}" />`)) {
    fail(`${relPath}: missing <meta name="robots" content="${expectedRobots}" />`);
  }
  for (const code of [...LOCALES, 'x-default']) {
    if (!new RegExp(`<link\\s+rel="alternate"\\s+hreflang="${code}"\\s+href="${SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(html)) {
      fail(`${relPath}: missing hreflang="${code}"`);
    }
  }
  if (!html.includes('type="text/markdown"') || !html.includes('/llms.txt')) {
    fail(`${relPath}: missing type="text/markdown" llms.txt alternate link`);
  }
  if (!/<meta\s+property="og:locale"\s+content="[^"]+"/i.test(html)) {
    fail(`${relPath}: missing og:locale`);
  }
  if (!/<meta\s+property="og:image"\s+content="[^"]+"/i.test(html)) {
    fail(`${relPath}: missing og:image`);
  }
  if (expectedOgImage && !html.includes(`<meta property="og:image" content="${SITE_URL}${expectedOgImage}" />`)) {
    fail(`${relPath}: expected og:image ${SITE_URL}${expectedOgImage}`);
  }
  if (!html.includes('<meta name="twitter:card" content="summary_large_image" />')) {
    fail(`${relPath}: missing twitter:card="summary_large_image"`);
  }
  if (!html.includes("event: 'gtm.js'") || !html.includes('gtm.start')) {
    fail(`${relPath}: missing GTM gtm.start / gtm.js bootstrap`);
  }
  if (!html.includes('https://www.googletagmanager.com/gtm.js?id=GTM-KBDXRHR6')) {
    fail(`${relPath}: missing Google tag GTM-KBDXRHR6`);
  }
  if (!html.includes('https://www.googletagmanager.com/ns.html?id=GTM-KBDXRHR6')) {
    fail(`${relPath}: missing GTM noscript iframe GTM-KBDXRHR6`);
  }
  const manifestLinks = html.match(/<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"\s*\/?>/gi) || [];
  if (manifestLinks.length !== 1) {
    fail(`${relPath}: expected exactly 1 manifest link, found ${manifestLinks.length}`);
  }
  if (!html.includes('<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />')) {
    fail(`${relPath}: missing apple-touch-icon link`);
  }
  if (!html.includes('<meta name="twitter:site" content="@qiwihuix" />')) {
    fail(`${relPath}: missing twitter:site="@qiwihuix"`);
  }
  if (requiredHref && !html.includes(`href="${requiredHref}"`)) {
    fail(`${relPath}: missing expected localized href="${requiredHref}"`);
  }
  if (!/<script\s+type="module"[^>]+src="\/assets\/[^"]+\.js"/.test(html)) {
    fail(`${relPath}: missing Vite module script /assets/*.js`);
  }
  if (!/<link\s+rel="stylesheet"[^>]+href="\/assets\/[^"]+\.css"/.test(html)) {
    fail(`${relPath}: missing Vite stylesheet /assets/*.css`);
  }
  if (!/<div id="root"><main[\s\S]*<h1>/.test(html)) {
    fail(`${relPath}: missing semantic fallback <main><h1> inside #root`);
  }

  const ldMatches = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
  if (ldMatches.length === 0) {
    fail(`${relPath}: missing application/ld+json script`);
  }
  const parsedSchemas = ldMatches.map((m) => {
    try {
      return JSON.parse(m[1]);
    } catch (err) {
      fail(`${relPath}: invalid JSON-LD (${err.message})`);
    }
  });
  const graphNodes = parsedSchemas.flatMap((s) => (Array.isArray(s['@graph']) ? s['@graph'] : [s]));
  const graphTypes = new Set(graphNodes.map((n) => n['@type']));

  if (requireCategorySchema) {
    for (const needed of ['CollectionPage', 'ItemList', 'FAQPage', 'BreadcrumbList']) {
      if (!graphTypes.has(needed)) {
        fail(`${relPath}: missing category JSON-LD @type ${needed}`);
      }
    }
    if (!html.includes('<table>') || !html.includes('<dl>')) {
      fail(`${relPath}: category fallback HTML missing comparison <table> or <dl> FAQ`);
    }
  }

  if (requireToolSchema) {
    for (const needed of ['SoftwareApplication', 'HowTo', 'FAQPage', 'BreadcrumbList']) {
      if (!graphTypes.has(needed)) {
        fail(`${relPath}: missing tool JSON-LD @type ${needed}`);
      }
    }
    const appNode = graphNodes.find((n) => n['@type'] === 'SoftwareApplication');
    if (!appNode || appNode.isAccessibleForFree !== true) {
      fail(`${relPath}: SoftwareApplication JSON-LD missing isAccessibleForFree: true`);
    }
    if (!html.includes('<dl>')) {
      fail(`${relPath}: tool fallback HTML missing <dl> specs/FAQ`);
    }
  }

  return titleMatch[1].trim();
}

const tools = loadRegistryTools();
if (tools.length !== 546) fail(`Expected 546 tools, found ${tools.length}`);

// 1. Verify all 14 OG PNG images and 4 PWA PNG icons
for (const name of OG_IMAGE_NAMES) {
  verifyPng(`og/${name}.png`);
}
for (const iconFile of PWA_ICON_NAMES) {
  verifyPng(`icons/${iconFile}`);
}

// 2. Top-level manifests, IndexNow key, robots, llms, MCP, A2A, OpenAPI
const robots = fs.readFileSync(assertExists('robots.txt'), 'utf8');
for (const bot of BOT_USER_AGENTS) {
  if (!robots.includes(`User-agent: ${bot}`)) {
    fail(`robots.txt missing User-agent: ${bot}`);
  }
}
for (const smLine of [`Sitemap: ${SITE_URL}/sitemap-index.xml`, `Sitemap: ${SITE_URL}/sitemap.xml`]) {
  if (!robots.includes(smLine)) {
    fail(`robots.txt missing ${smLine}`);
  }
}

const sitemapIndexXml = fs.readFileSync(assertExists('sitemap-index.xml'), 'utf8');
const sitemapXml = fs.readFileSync(assertExists('sitemap.xml'), 'utf8');
if (sitemapIndexXml !== sitemapXml) {
  fail('sitemap.xml and sitemap-index.xml contents differ');
}

const indexNowKeyFile = fs.readFileSync(assertExists('briktools-indexnow-4c8e2b7a9d1f6035.txt'), 'utf8').trim();
if (indexNowKeyFile !== 'briktools-indexnow-4c8e2b7a9d1f6035') {
  fail(`IndexNow key file content mismatch: "${indexNowKeyFile}"`);
}

const llmsTxt = fs.readFileSync(assertExists('llms.txt'), 'utf8');
for (const toolName of MCP_TOOL_NAMES) {
  if (!llmsTxt.includes(toolName)) {
    fail(`llms.txt missing MCP tool "${toolName}"`);
  }
}

const llmsFull = fs.readFileSync(assertExists('llms-full.txt'), 'utf8');

const mcpJson = JSON.parse(fs.readFileSync(assertExists('.well-known/mcp.json'), 'utf8'));
if (!Array.isArray(mcpJson.tools) || mcpJson.tools.length !== 24) {
  fail(`.well-known/mcp.json expected 24 tools, got ${mcpJson.tools?.length}`);
}
if (!mcpJson.capabilities?.tools || !mcpJson.capabilities?.resources || !mcpJson.capabilities?.prompts) {
  fail('.well-known/mcp.json missing full capabilities (tools, resources, prompts)');
}

const agentCard = JSON.parse(fs.readFileSync(assertExists('.well-known/agent-card.json'), 'utf8'));
if (!agentCard.name || !Array.isArray(agentCard.skills) || agentCard.skills.length < 36) {
  fail('.well-known/agent-card.json missing expected skills (12 categories + 24 MCP tools)');
}

const openApi = JSON.parse(fs.readFileSync(assertExists('openapi.json'), 'utf8'));
if (openApi.openapi !== '3.1.0' || !openApi.paths?.['/mcp'] || !openApi.paths?.['/health']) {
  fail('openapi.json missing OpenAPI 3.1.0 version or required paths (/mcp, /health)');
}

const manifest = JSON.parse(fs.readFileSync(assertExists('manifest.webmanifest'), 'utf8'));
if (manifest.id !== '/' || manifest.start_url !== '/' || manifest.display !== 'standalone') {
  fail('manifest.webmanifest missing id="/", start_url="/", or display="standalone"');
}
const iconSizes = new Set((manifest.icons || []).map((i) => `${i.sizes}:${i.purpose}:${i.type}`));
for (const req of ['192x192:any:image/png', '512x512:any:image/png', '512x512:maskable:image/png']) {
  if (!iconSizes.has(req)) {
    fail(`manifest.webmanifest missing required PNG icon spec ${req}`);
  }
}
if (JSON.stringify(manifest.icons).includes('data:image/svg+xml')) {
  fail('manifest.webmanifest still contains legacy data:image/svg+xml icon');
}

const swText = fs.readFileSync(assertExists('sw.js'), 'utf8');
if (!swText.includes('briktools-v-') || !swText.includes('/manifest.webmanifest') || !/\/assets\/[^"]+\.js/.test(swText) || !/\/assets\/[^"]+\.css/.test(swText)) {
  fail('sw.js missing versioned cache key, manifest precache, or /assets/ JS/CSS entries');
}

assertExists('.nojekyll');
assertExists('404.html');
const cname = fs.readFileSync(assertExists('CNAME'), 'utf8').trim();
const expectedHost = new URL(SITE_URL).hostname;
if (cname !== expectedHost) {
  fail(`CNAME expected "${expectedHost}", got "${cname}"`);
}

// 3. Verify all expected HTML files exist (12 locales × (home + 12 cats + 8 static + 546 tools) = 6,804)
let checkedHtmlCount = 0;
for (const loc of LOCALES) {
  const prefix = loc === 'en' ? '' : `${loc}/`;
  assertExists(`${prefix}index.html`);
  checkedHtmlCount++;
  for (const cat of CATEGORIES) {
    assertExists(`${prefix}${cat}/index.html`);
    checkedHtmlCount++;
  }
  for (const page of STATIC_PAGES) {
    assertExists(`${prefix}${page}/index.html`);
    checkedHtmlCount++;
  }
  for (const tool of tools) {
    assertExists(`${prefix}tools/${tool.slug}/index.html`);
    checkedHtmlCount++;
  }
}
const expectedHtmlCount = LOCALES.length * (1 + CATEGORIES.length + STATIC_PAGES.length + tools.length);
if (checkedHtmlCount !== expectedHtmlCount) {
  fail(`Expected ${expectedHtmlCount} prerendered HTML files, got ${checkedHtmlCount}`);
}

// 4. Verify sitemaps (562 URLs per locale, xhtml:link alternates, no noindex/canonical-redirect routes)
const canonicalRedirectSlugs = new Set(tools.filter((t) => Boolean(t.canonicalSlug)).map((t) => t.slug));
const expectedSitemapCount = 564 - canonicalRedirectSlugs.size;
for (const loc of LOCALES) {
  const smXml = fs.readFileSync(assertExists(`sitemap-${loc}.xml`), 'utf8');
  if (!smXml.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"') || !smXml.includes('<xhtml:link ')) {
    fail(`sitemap-${loc}.xml missing xhtml:link alternate annotations`);
  }
  const locs = [...smXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (locs.length !== expectedSitemapCount) {
    fail(`sitemap-${loc}.xml expected ${expectedSitemapCount} URLs, got ${locs.length}`);
  }
  for (const url of locs) {
    if (!url.startsWith(SITE_URL)) fail(`sitemap-${loc}.xml URL ${url} does not start with ${SITE_URL}`);
    for (const noindexSlug of NOINDEX_SLUGS) {
      if (url.endsWith(`/${noindexSlug}/`)) {
        fail(`sitemap-${loc}.xml must exclude noindex route ${url}`);
      }
    }
    for (const redirSlug of canonicalRedirectSlugs) {
      if (url.endsWith(`/tools/${redirSlug}/`)) {
        fail(`sitemap-${loc}.xml must exclude canonicalized route ${url}`);
      }
    }
    const rel = url.slice(SITE_URL.length).replace(/^\/+/, '');
    assertExists(rel ? `${rel}index.html` : 'index.html');
  }
}

const sitemapEn = fs.readFileSync(path.join(DIST, 'sitemap-en.xml'), 'utf8');
const canonicalTools = tools.filter((t) => !t.canonicalSlug);
for (const tool of tools) {
  const hasSlug = sitemapEn.includes(`/tools/${tool.slug}/`);
  const inLlmsFull = llmsFull.includes(`/tools/${tool.slug}/`);
  if (tool.canonicalSlug) {
    if (hasSlug) fail(`sitemap-en.xml must exclude canonicalized slug ${tool.slug}`);
    if (inLlmsFull) fail(`llms-full.txt must exclude canonicalized slug ${tool.slug}`);
  } else {
    if (!hasSlug) fail(`sitemap-en.xml missing slug ${tool.slug}`);
    if (!inLlmsFull) fail(`llms-full.txt missing slug ${tool.slug}`);
  }
}

// 5. Deep HTML, meta, canonical, hreflang, OG/Twitter, robots, RTL, and JSON-LD validation across sampled pages
const sampledTitles = new Set();
const samples = [
  ['index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/`, expectedOgImage: '/og/default.png', requiredHref: '/images/' }],
  ['zh/index.html', { expectedLang: 'zh', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/zh/`, expectedOgImage: '/og/default.png', requiredHref: '/zh/images/' }],
  ['ar/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/`, expectedOgImage: '/og/default.png', requiredHref: '/ar/images/' }],
  ['he/index.html', { expectedLang: 'he', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/he/`, expectedOgImage: '/og/default.png', requiredHref: '/he/images/' }],
  ['tr/index.html', { expectedLang: 'tr', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tr/`, expectedOgImage: '/og/default.png', requiredHref: '/tr/images/' }],
  ['pt/index.html', { expectedLang: 'pt', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/pt/`, expectedOgImage: '/og/default.png', requiredHref: '/pt/images/' }],
  ['ko/index.html', { expectedLang: 'ko', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ko/`, expectedOgImage: '/og/default.png', requiredHref: '/ko/images/' }],
  ['mcp/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/mcp/`, expectedOgImage: '/og/mcp.png' }],
  ['ar/mcp/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/mcp/`, expectedOgImage: '/og/mcp.png' }],
  ['pipelines/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/pipelines/`, expectedOgImage: '/og/default.png', requiredHref: '/tools/image-resize/' }],
  ['zh/pipelines/index.html', { expectedLang: 'zh', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/zh/pipelines/`, expectedOgImage: '/og/default.png', requiredHref: '/zh/tools/image-resize/' }],
  ['ar/pipelines/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/pipelines/`, expectedOgImage: '/og/default.png', requiredHref: '/ar/tools/image-resize/' }],
  ['pt/pipelines/index.html', { expectedLang: 'pt', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/pt/pipelines/`, expectedOgImage: '/og/default.png', requiredHref: '/pt/tools/image-resize/' }],
  ['ko/pipelines/index.html', { expectedLang: 'ko', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ko/pipelines/`, expectedOgImage: '/og/default.png', requiredHref: '/ko/tools/image-resize/' }],
  ['terms/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/terms/`, expectedOgImage: '/og/default.png' }],
  ['zh/terms/index.html', { expectedLang: 'zh', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/zh/terms/`, expectedOgImage: '/og/default.png' }],
  ['recent/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/recent/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/default.png' }],
  ['favorites/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/favorites/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/default.png' }],
  ['settings/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/settings/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/default.png' }],
  ['images/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/images/`, expectedOgImage: '/og/images.png', requireCategorySchema: true }],
  ['pdf/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/pdf/`, expectedOgImage: '/og/pdf.png', requireCategorySchema: true }],
  ['de/pdf/index.html', { expectedLang: 'de', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/de/pdf/`, expectedOgImage: '/og/pdf.png', requireCategorySchema: true }],
  ['developer/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/developer/`, expectedOgImage: '/og/developer.png', requireCategorySchema: true }],
  ['tools/photo-editor/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/photo-editor/`, expectedOgImage: '/og/images.png', requireToolSchema: true }],
  ['tools/json-formatter/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/json-formatter/`, expectedOgImage: '/og/data.png', requireToolSchema: true, requiredTitleIncludes: 'JSON Formatter — Format, Sort Keys & Flatten JSON', forbiddenTitleIncludes: 'Free Online Tool, No Upload' }],
  ['tools/csv-analyzer/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/csv-analyzer/`, expectedOgImage: '/og/data.png', requireToolSchema: true, requiredTitleIncludes: 'CSV Analyzer & Cleaner — Clean, Dedupe & Chart CSV', forbiddenTitleIncludes: 'Free Online Tool, No Upload' }],
  ['tools/json-studio/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/json-formatter/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/json-sort-keys/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/json-formatter/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/csv-studio/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/csv-analyzer/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/csv-cleaner/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/csv-analyzer/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/csv-chart/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/csv-analyzer/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/csv-to-tsv/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/tsv-to-csv/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/json-to-sql/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/csv-to-sql/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['tools/pdf-editor/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/pdf-editor/`, expectedOgImage: '/og/pdf.png', requireToolSchema: true }],
  ['tools/pdf-studio/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/pdf-editor/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/pdf.png', requireToolSchema: true }],
  ['tools/jwt-inspect/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/jwt-decoder/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/security.png', requireToolSchema: true }],
  ['tools/exif-remover/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/remove-metadata/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/security.png', requireToolSchema: true }],
  ['tools/gif-maker-media/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/gif-maker/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/media.png', requireToolSchema: true }],
  ['tools/batch-compress/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/image-compress/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/images.png', requireToolSchema: true }],
  ['tools/bold-text-generator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/fancy-text-generator/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/text.png', requireToolSchema: true }],
  ['tools/pdf-merge/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/pdf-merge/`, expectedOgImage: '/og/pdf.png', requireToolSchema: true, requiredTitleIncludes: 'Online Tool | BrikTools', forbiddenTitleIncludes: 'Free Online Tool, No Upload' }],
  ['tools/password-generator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/password-generator/`, expectedOgImage: '/og/security.png', requireToolSchema: true }],
  ['tools/cron-helper/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/cron-helper/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Cron Expression Generator — Build & Explain Cron Schedules', forbiddenTitleIncludes: 'Free Online Tool, No Upload', requiredBodyIncludes: ['<h1>Cron Expression Generator</h1>', '<table>'] }],
  ['tools/css-shadow/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/css-shadow/`, expectedOgImage: '/og/design.png', requireToolSchema: true, requiredTitleIncludes: 'Box Shadow Generator — Layered CSS Shadow Builder', forbiddenTitleIncludes: 'Free Online Tool, No Upload', requiredBodyIncludes: ['<h1>Box Shadow Generator</h1>', '<table>'] }],
  ['tools/base64-decode/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/base64-decode/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Base64 Image Decoder — Preview & Download Base64 Images or Text', forbiddenTitleIncludes: 'Free Online Tool, No Upload', requiredBodyIncludes: ['<h1>Base64 Image Decoder</h1>', '<table>'] }],
  ['tools/jwt-decoder/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/jwt-decoder/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'JWT Decoder Online — Inspect Header, Payload & Verify HS256', forbiddenTitleIncludes: 'Free Online Tool, No Upload', requiredBodyIncludes: ['<h1>JWT Decoder Online</h1>', '<table>'] }],
  ['tools/webp-to-png/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/webp-to-png/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: 'WebP to PNG Converter — Batch Convert Transparent WebP Locally', forbiddenTitleIncludes: 'Free Online Tool, No Upload', requiredBodyIncludes: ['<h1>WebP to PNG Converter</h1>', '<table>'] }],
  ['tools/chmod-calculator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/chmod-calculator/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Chmod Calculator — Unix Octal, Symbolic & Umask Permissions', forbiddenTitleIncludes: 'Free Online Tool, No Upload', requiredBodyIncludes: ['<h1>Chmod Calculator</h1>', '<table>'] }],
  ['ar/tools/json-studio/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/tools/json-formatter/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['he/tools/json-studio/index.html', { expectedLang: 'he', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/he/tools/json-formatter/`, expectedRobots: 'noindex, follow', expectedOgImage: '/og/data.png', requireToolSchema: true }],
  ['ja/tools/image-compress/index.html', { expectedLang: 'ja', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ja/tools/image-compress/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: '画像圧縮', requiredBodyIncludes: ['<h1>画像圧縮</h1>'] }],
  ['zh/tools/image-compress/index.html', { expectedLang: 'zh', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/zh/tools/image-compress/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: '图片压缩', requiredBodyIncludes: ['<h1>图片压缩</h1>'] }],
  ['ar/tools/pdf-merge/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/tools/pdf-merge/`, expectedOgImage: '/og/pdf.png', requireToolSchema: true, requiredTitleIncludes: 'دمج PDF', requiredBodyIncludes: ['<h1>دمج PDF</h1>'] }],
  ['tr/tools/pdf-merge/index.html', { expectedLang: 'tr', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tr/tools/pdf-merge/`, expectedOgImage: '/og/pdf.png', requireToolSchema: true, requiredTitleIncludes: 'PDF Birleştirme', requiredBodyIncludes: ['<h1>PDF Birleştirme</h1>'] }],
  ['pt/tools/pdf-merge/index.html', { expectedLang: 'pt', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/pt/tools/pdf-merge/`, expectedOgImage: '/og/pdf.png', requireToolSchema: true, requiredTitleIncludes: 'Juntar PDF', requiredBodyIncludes: ['<h1>Juntar PDF</h1>'] }],
  ['ko/tools/image-compress/index.html', { expectedLang: 'ko', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ko/tools/image-compress/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: '이미지 압축', requiredBodyIncludes: ['<h1>이미지 압축</h1>'] }],
  ['ja/tools/qr-generator/index.html', { expectedLang: 'ja', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ja/tools/qr-generator/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'QR コード生成', requiredBodyIncludes: ['<h1>QR コード生成</h1>'] }],
  ['tools/prime-checker/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/prime-checker/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'Prime Number Checker Online', requiredBodyIncludes: ['<h1>Prime Number Checker</h1>'] }],
  ['ja/tools/prime-checker/index.html', { expectedLang: 'ja', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ja/tools/prime-checker/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: '素数判定', forbiddenTitleIncludes: 'Prime Checker', requiredBodyIncludes: ['<h1>素数判定・素因数分解ツール</h1>'] }],
  ['ja/tools/tip-calculator/index.html', { expectedLang: 'ja', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ja/tools/tip-calculator/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'チップ', forbiddenTitleIncludes: 'Tip計算ツール', requiredBodyIncludes: ['<h1>チップ・割り勘計算ツール</h1>'] }],
  ['tools/normalize-audio/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/normalize-audio/`, expectedOgImage: '/og/media.png', requireToolSchema: true, requiredTitleIncludes: 'Normalize Audio Online Free' }],
  ['tools/xml-validator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/xml-validator/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Free XML Validator Online' }],
  ['tools/curl-generator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/curl-generator/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Free cURL Generator Online' }],
  ['tools/fetch-generator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/fetch-generator/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Free Fetch Generator Online' }],
  ['tools/threshold-image/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/threshold-image/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: 'Free Image Threshold Tool Online' }],
  ['tools/edge-detection/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/edge-detection/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: 'Free Edge Detection Online' }],
  ['tools/hue-shift/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/hue-shift/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: 'Free Hue Shift Online' }],
  ['tools/secret-generator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/secret-generator/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Generate Secret & API Key Online' }],
  ['tools/hex-viewer/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/hex-viewer/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Hex Viewer Online Free' }],
  ['tools/fraction-calculator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/fraction-calculator/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'Free Fraction Calculator Online' }],
  ['tools/spacing-calculator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/spacing-calculator/`, expectedOgImage: '/og/design.png', requireToolSchema: true, requiredTitleIncludes: 'Free UI Spacing Calculator' }],
  ['tools/ratio-calculator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/ratio-calculator/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'Free Ratio Calculator Online' }],
  ['tools/length-converter/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/length-converter/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'Free Length Converter Online' }],
  ['tools/sip-calculator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/sip-calculator/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'Free SIP Calculator Online' }],
  ['es/tools/fetch-generator/index.html', { expectedLang: 'es', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/es/tools/fetch-generator/`, expectedOgImage: '/og/developer.png', requireToolSchema: true, requiredTitleIncludes: 'Generador de Código Fetch' }],
  ['es/tools/sip-calculator/index.html', { expectedLang: 'es', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/es/tools/sip-calculator/`, expectedOgImage: '/og/utilities.png', requireToolSchema: true, requiredTitleIncludes: 'Calculadora SIP' }],
  ['ar/tools/photo-editor/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/tools/photo-editor/`, expectedOgImage: '/og/images.png', requireToolSchema: true, requiredTitleIncludes: 'محرر الصور' }],
  ['pt/tools/pdf-editor/index.html', { expectedLang: 'pt', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/pt/tools/pdf-editor/`, expectedOgImage: '/og/pdf.png', requireToolSchema: true, requiredTitleIncludes: 'Editor de PDF' }],
];

for (const [relPath, opts] of samples) {
  const title = verifyHtmlSample(relPath, opts);
  if (sampledTitles.has(title)) {
    fail(`Duplicate title "${title}" across sampled pages (seen on ${relPath})`);
  }
  sampledTitles.add(title);
}

for (const cat of CATEGORIES) {
  const catHtml = fs.readFileSync(assertExists(`${cat}/index.html`), 'utf8');
  for (const redirSlug of canonicalRedirectSlugs) {
    if (catHtml.includes(`/tools/${redirSlug}/`)) {
      fail(`${cat}/index.html must not contain link to canonicalized slug /tools/${redirSlug}/`);
    }
  }
}

// 6. Full-catalog non-EN bleed audit across ja, ar, es, pt + homepage rising links + category JSON-LD FAQ check
const BLEED_LOCALES = ['ja', 'ar', 'es', 'pt'];
for (const loc of BLEED_LOCALES) {
  const prefix = `${loc}/`;
  for (const tool of canonicalTools) {
    const rel = `${prefix}tools/${tool.slug}/index.html`;
    const html = fs.readFileSync(assertExists(rel), 'utf8');
    const h1Match = html.match(/<h1>([^<]+)<\/h1>/i);
    if (!h1Match || h1Match[1].trim() === tool.title) {
      fail(`${rel}: <h1> still equals English title "${tool.title}"`);
    }
    if (html.includes('。. ')) {
      fail(`${rel}: found double-period punctuation leak "。. "`);
    }
    if (/<dt>(Category|Formats|Runtime|Engine)<\/dt>/i.test(html)) {
      fail(`${rel}: found unlocalized English specs <dt> label`);
    }
    const ldMatch = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    if (ldMatch) {
      const ld = JSON.parse(ldMatch[1]);
      const app = (ld['@graph'] || []).find((n) => n['@type'] === 'SoftwareApplication');
      const fl = JSON.stringify(app?.featureList || []);
      if (
        fl.includes('Supported formats:') ||
        fl.includes('100% client-side browser execution') ||
        fl.includes('Enter your input values')
      ) {
        fail(`${rel}: SoftwareApplication.featureList contains English leak`);
      }
    }
  }
}

const RISING_SLUGS = [
  'prime-checker', 'tip-calculator', 'normalize-audio', 'length-converter',
  'xml-validator', 'spacing-calculator', 'ratio-calculator', 'curl-generator',
  'fetch-generator', 'threshold-image', 'edge-detection', 'hue-shift',
  'sip-calculator', 'hex-viewer', 'secret-generator', 'fraction-calculator',
];
for (const loc of ['en', 'ja', 'es', 'ar', 'pt']) {
  const rel = loc === 'en' ? 'index.html' : `${loc}/index.html`;
  const homeHtml = fs.readFileSync(assertExists(rel), 'utf8');
  const urlPrefix = loc === 'en' ? '' : `/${loc}`;
  for (const slug of RISING_SLUGS) {
    if (!homeHtml.includes(`href="${urlPrefix}/tools/${slug}/"`)) {
      fail(`${rel}: missing homepage link to featured rising tool ${urlPrefix}/tools/${slug}/`);
    }
  }
}

const jaUtilHtml = fs.readFileSync(assertExists('ja/utilities/index.html'), 'utf8');
if (jaUtilHtml.includes('Are Wi-Fi and vCard QR codes')) {
  fail('ja/utilities/index.html: contains unlocalized English FAQ leak');
}

console.log(
  `PASS: Verified ${checkedHtmlCount} prerendered HTML files, 14 OG images, ${LOCALES.length} locale sitemaps (${expectedSitemapCount} URLs each + xhtml:link), robots.txt (18 bots), llms.txt (24 MCP tools), llms-full.txt (${canonicalTools.length} canonical slugs), .well-known/mcp.json, .well-known/agent-card.json, openapi.json, IndexNow key, noindex pages, RTL ar/he pages, localized tool titles, and JSON-LD schemas.`
);
