import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const expectedCounts = {
  images: 99, pdf: 61, data: 38, developer: 134, text: 68, design: 45,
  files: 17, utilities: 90, business: 32, social: 33, security: 36, media: 41,
};

const generatedTs = fs.readFileSync(path.join(ROOT, 'src', 'registry', 'tools.generated.ts'), 'utf8');
const toolsMatch = generatedTs.match(/export const TOOLS: ToolDefinition\[\] = (\[[\s\S]*?\n\]);\n\nexport const CATEGORY_LISTINGS/);
const listingsMatch = generatedTs.match(/export const CATEGORY_LISTINGS: Record<CategoryId, string\[\]> = (\{[\s\S]*?\n\});/);
if (!toolsMatch || !listingsMatch) {
  console.error('Failed to parse src/registry/tools.generated.ts');
  process.exit(1);
}

const tools = JSON.parse(toolsMatch[1]);
const listings = JSON.parse(listingsMatch[1]);

if (tools.length !== 546) {
  console.error(`FAIL: Expected 546 unique tools, got ${tools.length}`);
  process.exit(1);
}

let totalListings = 0;
for (const [cat, expected] of Object.entries(expectedCounts)) {
  const actual = (listings[cat] || []).length;
  totalListings += actual;
  if (actual !== expected) {
    console.error(`FAIL: Category ${cat} expected ${expected} listings, got ${actual}`);
    process.exit(1);
  }
}

if (totalListings !== 694) {
  console.error(`FAIL: Expected 694 total listings, got ${totalListings}`);
  process.exit(1);
}

const slugSet = new Set(tools.map((t) => t.slug));
for (const [cat, arr] of Object.entries(listings)) {
  for (const s of arr) {
    if (!slugSet.has(s)) {
      console.error(`FAIL: Listing slug ${s} in ${cat} missing from TOOLS`);
      process.exit(1);
    }
  }
}

// Verify all 39 engineIds are exported from their domain index files and wired in src/engines/index.ts
const domainIndexFiles = [
  'images', 'social', 'pdf', 'business', 'data', 'developer',
  'text', 'design', 'files', 'utilities', 'security', 'media',
];
const registeredEngineKeys = new Set();
for (const domain of domainIndexFiles) {
  const p = path.join(ROOT, 'src', 'engines', domain, 'index.ts');
  const content = fs.readFileSync(p, 'utf8');
  const keys = [...content.matchAll(/['"]([a-z0-9-]+)['"]\s*:/g)].map((m) => m[1]);
  keys.forEach((k) => registeredEngineKeys.add(k));
}

const neededEngineIds = new Set(tools.map((t) => t.engineId));
for (const eid of neededEngineIds) {
  if (!registeredEngineKeys.has(eid)) {
    console.error(`FAIL: Engine "${eid}" missing from domain index exports`);
    process.exit(1);
  }
}

const rootEnginesSrc = fs.readFileSync(path.join(ROOT, 'src', 'engines', 'index.ts'), 'utf8');
for (const domain of domainIndexFiles) {
  if (!rootEnginesSrc.includes(`${domain}Engines`)) {
    console.error(`FAIL: ${domain}Engines not spread into src/engines/index.ts`);
    process.exit(1);
  }
}

// Verify all 56 formula-calculator slugs exist in calculatorDefinitions.ts
const calcDefsSrc = fs.readFileSync(path.join(ROOT, 'src', 'engines', 'utilities', 'calculatorDefinitions.ts'), 'utf8');
const calcTools = tools.filter((t) => t.engineId === 'formula-calculator');
for (const t of calcTools) {
  const calcId = t.preset.calcId || t.slug;
  if (!calcDefsSrc.includes(`'${calcId}'`) && !calcDefsSrc.includes(`"${calcId}"`)) {
    console.error(`FAIL: formula-calculator slug "${calcId}" missing from calculatorDefinitions.ts`);
    process.exit(1);
  }
}

// Brand hygiene check across index.html, src/, scripts/*.mjs, and packages/mcp-server/src/
const IGNORED_DIRS = new Set(['data', 'node_modules', 'dist']);
const FORBIDDEN_BRAND_RE = new RegExp(
  [
    'jelly' + 'kit',
    'jelly' + 'tools',
    'jelly' + ' tools',
    '\\bjtl' + 't?1\\b',
    '\\bcla' + 've\\b',
    'abhi' + 'nav',
    'jlkt' + '1',
    'jlk' + '1',
    'qiwihui' + ' tools',
    '(?<![a-z0-9-])tools\\.qiwihui' + '\\.com',
    'qwh' + '1',
    'qwht' + '1',
  ].join('|'),
  'i'
);

function collectBrandScanTargets() {
  const files = [path.join(ROOT, 'index.html')];

  const scriptsDir = path.join(ROOT, 'scripts');
  for (const entry of fs.readdirSync(scriptsDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.mjs')) {
      files.push(path.join(scriptsDir, entry.name));
    }
  }

  function walkDir(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkDir(full);
      } else if (entry.isFile()) {
        files.push(full);
      }
    }
  }

  walkDir(path.join(ROOT, 'src'));
  walkDir(path.join(ROOT, 'packages', 'mcp-server', 'src'));
  return files;
}

for (const filePath of collectBrandScanTargets()) {
  if (!fs.existsSync(filePath)) continue;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(FORBIDDEN_BRAND_RE);
    if (match) {
      const rel = path.relative(ROOT, filePath);
      console.error(`FAIL: Brand hygiene violation in ${rel}:${i + 1} (matched "${match[0]}")`);
      process.exit(1);
    }
  }
}

// Verify tool icon mappings cover all 39 engines, use zero dead slugs, and stay synced with ToolIcon.tsx
const resolverSrc = fs.readFileSync(path.join(ROOT, 'src', 'shell', 'toolIconResolver.ts'), 'utf8');
const toolIconSrc = fs.readFileSync(path.join(ROOT, 'src', 'shell', 'ToolIcon.tsx'), 'utf8');
const iconNamesMatch = resolverSrc.match(/export const TOOL_ICON_NAMES = \[([\s\S]*?)\] as const;/);
const slugIconMapMatch = resolverSrc.match(/export const SLUG_ICON_MAP:[^=]*= \{([\s\S]*?)\n\};/);
const engineIconMapMatch = resolverSrc.match(/export const ENGINE_ICON_MAP:[^=]*= \{([\s\S]*?)\n\};/);
const iconComponentsMatch = toolIconSrc.match(/export const ICON_COMPONENTS:[^=]*= \{([\s\S]*?)\n\};/);
if (!iconNamesMatch || !slugIconMapMatch || !engineIconMapMatch || !iconComponentsMatch) {
  console.error('FAIL: Missing expected icon tables in toolIconResolver.ts or ToolIcon.tsx');
  process.exit(1);
}
const declaredIcons = [...iconNamesMatch[1].matchAll(/'([A-Za-z0-9]+)'/g)].map((m) => m[1]);
const registeredIcons = new Set([...iconComponentsMatch[1].matchAll(/\b([A-Za-z0-9]+)\b/g)].map((m) => m[1]));
for (const iconName of declaredIcons) {
  if (!registeredIcons.has(iconName)) {
    console.error(`FAIL: Icon "${iconName}" in TOOL_ICON_NAMES missing from ICON_COMPONENTS`);
    process.exit(1);
  }
}
const slugIconKeys = [...slugIconMapMatch[1].matchAll(/'([a-z0-9-]+)'\s*:/g)].map((m) => m[1]);
for (const slugKey of slugIconKeys) {
  if (!slugSet.has(slugKey)) {
    console.error(`FAIL: SLUG_ICON_MAP contains unknown slug "${slugKey}"`);
    process.exit(1);
  }
}
const engineIconKeys = new Set([...engineIconMapMatch[1].matchAll(/'([a-z0-9-]+)'\s*:/g)].map((m) => m[1]));
for (const eid of neededEngineIds) {
  if (!engineIconKeys.has(eid)) {
    console.error(`FAIL: ENGINE_ICON_MAP missing engineId "${eid}"`);
    process.exit(1);
  }
}

console.log(`PASS: 546 unique tools, 694 category listings, ${neededEngineIds.size} engines, ${calcTools.length} formula calculators, ${declaredIcons.length} tool icons (${slugIconKeys.length} exact overrides), and brand hygiene verified.`);
