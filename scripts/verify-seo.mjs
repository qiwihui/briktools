import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || process.env.VITE_SITE_URL || 'https://jellytools.qiwihui.com').replace(/\/+$/, '');

const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'hi', 'ar'];
const CATEGORIES = [
  'images', 'pdf', 'data', 'developer', 'text', 'design',
  'files', 'utilities', 'business', 'social', 'security', 'media',
];
const STATIC_PAGES = ['mcp', 'privacy', 'contact', 'settings', 'recent', 'favorites'];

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

function verifyHtmlSample(relPath, { expectedLang, expectedDir, expectedCanonical, requireToolSchema = false }) {
  const full = assertExists(relPath);
  const html = fs.readFileSync(full, 'utf8');

  if (!new RegExp(`<html\\s+lang="${expectedLang}"\\s+dir="${expectedDir}"`, 'i').test(html)) {
    fail(`${relPath}: missing <html lang="${expectedLang}" dir="${expectedDir}">`);
  }
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  if (!titleMatch || !titleMatch[1].trim()) {
    fail(`${relPath}: missing non-empty <title>`);
  }
  if (!/<meta\s+name="description"\s+content="[^"]+"/i.test(html)) {
    fail(`${relPath}: missing <meta name="description">`);
  }
  if (!html.includes(`<link rel="canonical" href="${expectedCanonical}" />`)) {
    fail(`${relPath}: missing canonical link ${expectedCanonical}`);
  }
  for (const code of [...LOCALES, 'x-default']) {
    if (!new RegExp(`<link\\s+rel="alternate"\\s+hreflang="${code}"\\s+href="${SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(html)) {
      fail(`${relPath}: missing hreflang="${code}"`);
    }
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

  if (requireToolSchema) {
    const graphTypes = new Set(
      parsedSchemas.flatMap((s) => (Array.isArray(s['@graph']) ? s['@graph'].map((n) => n['@type']) : [s['@type']]))
    );
    for (const needed of ['SoftwareApplication', 'HowTo', 'FAQPage', 'BreadcrumbList']) {
      if (!graphTypes.has(needed)) {
        fail(`${relPath}: missing JSON-LD @type ${needed}`);
      }
    }
  }

  return titleMatch[1].trim();
}

const tools = loadRegistryTools();
if (tools.length !== 546) fail(`Expected 546 tools, found ${tools.length}`);

// 1. Top-level manifests & bot files
const robots = fs.readFileSync(assertExists('robots.txt'), 'utf8');
for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', `Sitemap: ${SITE_URL}/sitemap-index.xml`]) {
  if (!robots.includes(bot)) fail(`robots.txt missing ${bot}`);
}

assertExists('sitemap-index.xml');
assertExists('llms.txt');
const llmsFull = fs.readFileSync(assertExists('llms-full.txt'), 'utf8');
const mcpJson = JSON.parse(fs.readFileSync(assertExists('.well-known/mcp.json'), 'utf8'));
if (!Array.isArray(mcpJson.tools) || mcpJson.tools.length !== 24) {
  fail(`.well-known/mcp.json expected 24 tools, got ${mcpJson.tools?.length}`);
}
JSON.parse(fs.readFileSync(assertExists('manifest.webmanifest'), 'utf8'));
assertExists('.nojekyll');
assertExists('404.html');
const cname = fs.readFileSync(assertExists('CNAME'), 'utf8').trim();
const expectedHost = new URL(SITE_URL).hostname;
if (cname !== expectedHost) {
  fail(`CNAME expected "${expectedHost}", got "${cname}"`);
}

// 2. Verify all expected HTML files exist (8 locales × (home + 12 cats + 6 static + 546 tools) = 4,520)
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
if (checkedHtmlCount !== 4520) {
  fail(`Expected 4520 prerendered HTML files, got ${checkedHtmlCount}`);
}

// 3. Verify sitemaps point to actual generated files and sitemap-en.xml + llms-full.txt contain all 546 slugs
for (const loc of LOCALES) {
  const smXml = fs.readFileSync(assertExists(`sitemap-${loc}.xml`), 'utf8');
  const locs = [...smXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  if (locs.length !== 565) {
    fail(`sitemap-${loc}.xml expected 565 URLs, got ${locs.length}`);
  }
  for (const url of locs) {
    if (!url.startsWith(SITE_URL)) fail(`sitemap-${loc}.xml URL ${url} does not start with ${SITE_URL}`);
    const rel = url.slice(SITE_URL.length).replace(/^\/+/, '');
    assertExists(rel ? `${rel}index.html` : 'index.html');
  }
}

const sitemapEn = fs.readFileSync(path.join(DIST, 'sitemap-en.xml'), 'utf8');
for (const tool of tools) {
  if (!sitemapEn.includes(`/tools/${tool.slug}/`)) {
    fail(`sitemap-en.xml missing slug ${tool.slug}`);
  }
  if (!llmsFull.includes(`/tools/${tool.slug}/`)) {
    fail(`llms-full.txt missing slug ${tool.slug}`);
  }
}

// 4. Deep HTML, meta, canonical, hreflang, RTL, and JSON-LD validation across sampled pages
const sampledTitles = new Set();
const samples = [
  ['index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/` }],
  ['zh/index.html', { expectedLang: 'zh', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/zh/` }],
  ['ar/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/` }],
  ['mcp/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/mcp/` }],
  ['ar/mcp/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/mcp/` }],
  ['images/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/images/` }],
  ['developer/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/developer/` }],
  ['tools/photo-editor/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/photo-editor/`, requireToolSchema: true }],
  ['tools/json-studio/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/json-studio/`, requireToolSchema: true }],
  ['tools/pdf-merge/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/pdf-merge/`, requireToolSchema: true }],
  ['tools/password-generator/index.html', { expectedLang: 'en', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/tools/password-generator/`, requireToolSchema: true }],
  ['ar/tools/json-studio/index.html', { expectedLang: 'ar', expectedDir: 'rtl', expectedCanonical: `${SITE_URL}/ar/tools/json-studio/`, requireToolSchema: true }],
  ['ja/tools/qr-generator/index.html', { expectedLang: 'ja', expectedDir: 'ltr', expectedCanonical: `${SITE_URL}/ja/tools/qr-generator/`, requireToolSchema: true }],
];

for (const [relPath, opts] of samples) {
  const title = verifyHtmlSample(relPath, opts);
  if (sampledTitles.has(title)) {
    fail(`Duplicate title "${title}" across sampled pages (seen on ${relPath})`);
  }
  sampledTitles.add(title);
}

console.log(
  `PASS: Verified ${checkedHtmlCount} prerendered HTML files, 8 locale sitemaps (565 URLs each), robots.txt, llms.txt, llms-full.txt (546 slugs), .well-known/mcp.json (24 tools), manifest.webmanifest, RTL ar pages, and JSON-LD schemas.`
);
