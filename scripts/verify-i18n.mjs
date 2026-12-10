import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'hi', 'ar', 'he', 'tr', 'pt', 'ko'];
const CATEGORIES = [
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
];
const CORE_KEYS = [
  'heroTitle1',
  'heroHighlight',
  'home',
  'pipelinesNav',
  'recent',
  'favorites',
  'settings',
  'privacy',
  'mostUsed',
  'browseAll',
  'mcpTitle',
  'qaEditPhoto',
];
// Branded proper-noun title (`BrikTools MCP Server`) stays identical across locales;
// verify `mcpSubtitle` as well so MCP copy localization is still guarded.
const PROPER_NOUN_KEYS = new Set(['mcpTitle']);
const EXTRA_LOCALIZED_KEYS = ['mcpSubtitle'];

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

function readRel(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing required file: ${relPath}`);
  }
  return fs.readFileSync(full, 'utf8');
}

function parseLocaleBlock(src, constName) {
  const blockMatch = src.match(
    new RegExp(`const\\s+${constName}:\\s*TranslationDict\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`)
  );
  if (!blockMatch) {
    fail(`src/i18n/translations.ts: missing typed \`const ${constName}: TranslationDict = { ... }\``);
  }
  const body = blockMatch[1];
  const entries = {};
  const keysToCheck = [...CORE_KEYS, ...EXTRA_LOCALIZED_KEYS];
  for (const key of keysToCheck) {
    const m = body.match(
      new RegExp(`\\b${key}:\\s*(?:\\n\\s*)?(['"])((?:\\\\.|(?!\\1).)*)\\1`)
    );
    if (!m) {
      fail(`src/i18n/translations.ts: ${constName} is missing key "${key}"`);
    }
    entries[key] = m[2].trim();
  }
  return entries;
}

// 1. Check translations.ts typing and DICT completeness
const translationsSrc = readRel('src/i18n/translations.ts');
if (/Partial<\s*TranslationDict\s*>/.test(translationsSrc)) {
  fail('src/i18n/translations.ts must not use Partial<TranslationDict>');
}
if (!/const\s+DICT:\s*Record<\s*LocaleCode\s*,\s*TranslationDict\s*>/.test(translationsSrc)) {
  fail('src/i18n/translations.ts must declare DICT: Record<LocaleCode, TranslationDict>');
}
const dictMatch = translationsSrc.match(
  /const\s+DICT:\s*Record<\s*LocaleCode\s*,\s*TranslationDict\s*>\s*=\s*\{([\s\S]*?)\n\};/
);
if (!dictMatch) {
  fail('src/i18n/translations.ts: could not parse DICT object');
}
for (const locale of LOCALES) {
  const re = new RegExp(`\\b${locale}\\s*:\\s*${locale.toUpperCase()}\\b`);
  if (!re.test(dictMatch[1])) {
    fail(`src/i18n/translations.ts: DICT is missing locale "${locale}: ${locale.toUpperCase()}"`);
  }
}

// 2. Check all non-EN locales define non-empty, non-English strings for core UI keys
const enDict = parseLocaleBlock(translationsSrc, 'EN');
for (const key of [...CORE_KEYS, ...EXTRA_LOCALIZED_KEYS]) {
  if (!enDict[key]) {
    fail(`src/i18n/translations.ts: EN.${key} must be non-empty`);
  }
}
for (const locale of LOCALES) {
  if (locale === 'en') continue;
  const locDict = parseLocaleBlock(translationsSrc, locale.toUpperCase());
  for (const key of CORE_KEYS) {
    if (!locDict[key]) {
      fail(`src/i18n/translations.ts: ${locale.toUpperCase()}.${key} is empty`);
    }
    if (!PROPER_NOUN_KEYS.has(key) && locDict[key] === enDict[key]) {
      fail(
        `src/i18n/translations.ts: ${locale.toUpperCase()}.${key} equals EN ("${enDict[key]}")`
      );
    }
  }
  for (const key of EXTRA_LOCALIZED_KEYS) {
    if (!locDict[key] || locDict[key] === enDict[key]) {
      fail(`src/i18n/translations.ts: ${locale.toUpperCase()}.${key} must be localized`);
    }
  }
}

// 3. Check seo-content.json categories across all 12 locales
const seoContent = JSON.parse(readRel('src/config/seo-content.json'));
const enCategories = seoContent.locales?.en?.categories;
if (!enCategories) {
  fail('src/config/seo-content.json: missing locales.en.categories');
}
for (const locale of LOCALES) {
  const locCats = seoContent.locales?.[locale]?.categories;
  if (!locCats) {
    fail(`src/config/seo-content.json: missing locales.${locale}.categories`);
  }
  for (const catId of CATEGORIES) {
    const entry = locCats[catId];
    if (!entry || typeof entry.name !== 'string' || !entry.name.trim()) {
      fail(`src/config/seo-content.json: missing name for ${locale}.categories.${catId}`);
    }
    if (!entry || typeof entry.description !== 'string' || !entry.description.trim()) {
      fail(`src/config/seo-content.json: missing description for ${locale}.categories.${catId}`);
    }
    if (locale !== 'en' && entry.description === enCategories[catId]?.description) {
      fail(`src/config/seo-content.json: ${locale}.categories.${catId}.description is not localized`);
    }
  }
}

// 4. Check AppLayout.tsx & ToolPage.tsx wiring
const appLayoutSrc = readRel('src/shell/AppLayout.tsx');
if (appLayoutSrc.includes('STATIC_ROUTE_META')) {
  fail('src/shell/AppLayout.tsx must not contain STATIC_ROUTE_META');
}
const toolPageSrc = readRel('src/shell/ToolPage.tsx');
if (!/import\s*\{[^}]*\bLanguageSwitcher\b[^}]*\}\s*from\s*['"]\.\/LanguageSwitcher['"]/.test(toolPageSrc)) {
  fail('src/shell/ToolPage.tsx must import LanguageSwitcher from ./LanguageSwitcher');
}

// 5. Zero legacy forbidden brand strings in src/i18n/
const forbiddenPatterns = [
  new RegExp('jelly' + 'kit', 'i'),
  new RegExp('jelly' + 'tools', 'i'),
  new RegExp('jelly' + ' tools', 'i'),
  new RegExp('\\bjtl' + 't?1\\b', 'i'),
  new RegExp('\\bcla' + 've\\b', 'i'),
  new RegExp('abhi' + 'nav', 'i'),
  new RegExp('qiwihui' + ' tools', 'i'),
  new RegExp('(?<![a-z0-9-])tools\\.qiwihui\\.com', 'i'),
  new RegExp('jlkt' + '1', 'i'),
  new RegExp('jlk' + '1', 'i'),
  new RegExp('qwh' + '1', 'i'),
  new RegExp('qwht' + '1', 'i'),
];

const i18nDir = path.join(ROOT, 'src', 'i18n');
for (const file of fs.readdirSync(i18nDir)) {
  const full = path.join(i18nDir, file);
  if (!fs.statSync(full).isFile()) continue;
  const content = fs.readFileSync(full, 'utf8');
  for (const re of forbiddenPatterns) {
    const match = content.match(re);
    if (match) {
      fail(`Legacy forbidden brand string found in src/i18n/${file}: "${match[0]}"`);
    }
  }
}

// 6. Check src/i18n/engineUi.ts completeness & non-EN localization
const engineUiSrc = readRel('src/i18n/engineUi.ts');
if (/Partial<\s*EngineUiDict\s*>/.test(engineUiSrc)) {
  fail('src/i18n/engineUi.ts must not use Partial<EngineUiDict>');
}
if (!/export\s+const\s+ENGINE_UI_DICT:\s*Record<\s*LocaleCode\s*,\s*EngineUiDict\s*>/.test(engineUiSrc)) {
  fail('src/i18n/engineUi.ts must declare export const ENGINE_UI_DICT: Record<LocaleCode, EngineUiDict>');
}
if (!/export\s+function\s+useEngineUi\s*\(/.test(engineUiSrc)) {
  fail('src/i18n/engineUi.ts must export useEngineUi()');
}
const engineDictMatch = engineUiSrc.match(
  /export\s+const\s+ENGINE_UI_DICT:\s*Record<\s*LocaleCode\s*,\s*EngineUiDict\s*>\s*=\s*\{([\s\S]*?)\n\};/
);
if (!engineDictMatch) {
  fail('src/i18n/engineUi.ts: could not parse ENGINE_UI_DICT object');
}
for (const locale of LOCALES) {
  const re = new RegExp(`\\b${locale}\\s*:\\s*${locale.toUpperCase()}\\b`);
  if (!re.test(engineDictMatch[1])) {
    fail(`src/i18n/engineUi.ts: ENGINE_UI_DICT is missing locale "${locale}: ${locale.toUpperCase()}"`);
  }
}

const ENGINE_CORE_KEYS = [
  'dropFilesTitle',
  'dropFilesSubtitle',
  'chooseFile',
  'chooseFiles',
  'copy',
  'copied',
  'download',
  'clear',
  'reset',
  'apply',
  'process',
  'exportResult',
  'inputLabel',
  'outputLabel',
  'previewLabel',
  'originalLabel',
  'resultLabel',
  'errorLabel',
  'processingLabel',
  'imgOutputFormat',
  'pdfAddPdfs',
  'cryptoPassphrase',
  'pwLength',
  'jsonBeautify',
  'csvCleanFormat',
  'qrDownloadPng',
  'txtTrimLines',
];

function parseEngineUiBlock(src, constName) {
  const blockMatch = src.match(
    new RegExp(`const\\s+${constName}:\\s*EngineUiDict\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`)
  );
  if (!blockMatch) {
    fail(`src/i18n/engineUi.ts: missing typed \`const ${constName}: EngineUiDict = { ... }\``);
  }
  const body = blockMatch[1];
  const entries = {};
  for (const key of ENGINE_CORE_KEYS) {
    const m = body.match(
      new RegExp(`\\b${key}:\\s*(?:\\n\\s*)?(['"])((?:\\\\.|(?!\\1).)*)\\1`)
    );
    if (!m) {
      fail(`src/i18n/engineUi.ts: ${constName} is missing key "${key}"`);
    }
    entries[key] = m[2].trim();
  }
  return entries;
}

const enEngineUi = parseEngineUiBlock(engineUiSrc, 'EN');
for (const key of ENGINE_CORE_KEYS) {
  if (!enEngineUi[key]) {
    fail(`src/i18n/engineUi.ts: EN.${key} must be non-empty`);
  }
}
const ENGINE_LOCALE_COGNATES = {
  es: new Set(['errorLabel']),
};
for (const locale of LOCALES) {
  if (locale === 'en') continue;
  const locEngineUi = parseEngineUiBlock(engineUiSrc, locale.toUpperCase());
  const allowedCognates = ENGINE_LOCALE_COGNATES[locale];
  for (const key of ENGINE_CORE_KEYS) {
    if (!locEngineUi[key]) {
      fail(`src/i18n/engineUi.ts: ${locale.toUpperCase()}.${key} is empty`);
    }
    if (!allowedCognates?.has(key) && locEngineUi[key] === enEngineUi[key]) {
      fail(
        `src/i18n/engineUi.ts: ${locale.toUpperCase()}.${key} equals EN ("${enEngineUi[key]}")`
      );
    }
  }
}

const dropzoneSrc = readRel('src/components/ui/FileDropzone.tsx');
if (!dropzoneSrc.includes('useEngineUi')) {
  fail('src/components/ui/FileDropzone.tsx must wire useEngineUi()');
}

const LOCALIZED_ENGINES = [
  'src/engines/images/ImageConvertCompressEngine.tsx',
  'src/engines/pdf/PdfAssemblyEngine.tsx',
  'src/engines/security/CryptoHashAuthEngine.tsx',
  'src/engines/security/PasswordSecretEngine.tsx',
  'src/engines/data/JsonStudioEngine.tsx',
  'src/engines/data/CsvStudioEngine.tsx',
  'src/engines/utilities/QrBarcodeRandomEngine.tsx',
  'src/engines/text/TextCleanerExtractorEngine.tsx',
];
for (const engPath of LOCALIZED_ENGINES) {
  const engSrc = readRel(engPath);
  if (!engSrc.includes('useEngineUi')) {
    fail(`${engPath} must wire useEngineUi()`);
  }
}

console.log(
  `PASS: i18n verified (${LOCALES.length} locales, ${CATEGORIES.length} categories, ${CORE_KEYS.length} shell keys, ${ENGINE_CORE_KEYS.length} engine UI keys, ToolPage/AppLayout/FileDropzone + ${LOCALIZED_ENGINES.length} engines wired, brand hygiene).`
);
