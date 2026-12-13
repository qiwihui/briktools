import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const OVERRIDES_FILE = path.join(__dirname, 'tool-seo-overrides.json');
const REDIRECTS_FILE = path.join(__dirname, 'canonical-redirects.json');
const OUT_FILE = path.join(__dirname, '..', 'src', 'registry', 'tools.generated.ts');

const CANONICAL_SLUG_MAP = JSON.parse(fs.readFileSync(REDIRECTS_FILE, 'utf8'));

const ENGLISH_OVERRIDES = fs.existsSync(OVERRIDES_FILE)
  ? JSON.parse(fs.readFileSync(OVERRIDES_FILE, 'utf8'))
  : {};

// Load captured category lists (694 listings = 546 unique slugs)
const categoryFiles = ['step_87.json', 'step_91.json', 'step_96.json', 'step_98.json'];
const CATEGORY_SLUGS = {};
for (const file of categoryFiles) {
  const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')).value;
  const src = raw.out || raw;
  for (const [cat, list] of Object.entries(src)) {
    if (cat === 'counts') continue;
    CATEGORY_SLUGS[cat] = list;
  }
}

// Load captured search index strings ("TitleDescription")
const searchStrings = [];
for (const file of ['step_162.json', 'step_165.json', 'step_168.json']) {
  const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')).value;
  searchStrings.push(...raw.slice);
}

// Acronym casing helper for fallback title generation
const ACRONYMS = new Map([
  ['pdf', 'PDF'], ['png', 'PNG'], ['jpg', 'JPG'], ['jpeg', 'JPEG'], ['webp', 'WebP'],
  ['avif', 'AVIF'], ['bmp', 'BMP'], ['gif', 'GIF'], ['svg', 'SVG'], ['ico', 'ICO'],
  ['csv', 'CSV'], ['tsv', 'TSV'], ['json', 'JSON'], ['yaml', 'YAML'], ['xml', 'XML'],
  ['sql', 'SQL'], ['html', 'HTML'], ['css', 'CSS'], ['js', 'JavaScript'], ['ts', 'TypeScript'],
  ['jwt', 'JWT'], ['uuid', 'UUID'], ['nanoid', 'NanoID'], ['url', 'URL'], ['utm', 'UTM'],
  ['http', 'HTTP'], ['curl', 'cURL'], ['ip', 'IP'], ['ipv6', 'IPv6'], ['cidr', 'CIDR'],
  ['ssh', 'SSH'], ['rsa', 'RSA'], ['totp', 'TOTP'], ['qr', 'QR'], ['ean', 'EAN'],
  ['upc', 'UPC'], ['bmi', 'BMI'], ['roi', 'ROI'], ['roas', 'ROAS'], ['ctr', 'CTR'],
  ['cpm', 'CPM'], ['cpc', 'CPC'], ['cagr', 'CAGR'], ['emi', 'EMI'], ['sip', 'SIP'],
  ['vat', 'VAT'], ['dpi', 'DPI'], ['px', 'px'], ['rem', 'rem'], ['exif', 'EXIF'],
  ['ascii', 'ASCII'], ['hex', 'Hex'], ['rot13', 'ROT13'], ['base32', 'Base32'], ['base64', 'Base64'],
  ['dtmf', 'DTMF'], ['og', 'OG'], ['macos', 'macOS'], ['git', 'Git'], ['github', 'GitHub'],
  ['toc', 'TOC'], ['docx', 'DOCX'], ['pptx', 'PPTX'], ['zip', 'ZIP'], ['iso', 'ISO'],
  ['gcd', 'GCD'], ['lcm', 'LCM'], ['x', 'X'], ['ai', 'AI'], ['ui', 'UI'],
]);

const SPECIAL_TITLES = {
  'color-tools': 'Color Picker',
  'css-shadow': 'Shadow Generator',
  'border-radius': 'Border Radius',
  'base64': 'Base64 Encoder',
  'base64-decode': 'Base64 Decoder',
  'url-encoder': 'URL Encoder',
  'url-decoder': 'URL Decoder',
  'html-entities': 'HTML Entities Encoder',
  'html-decode': 'HTML Entities Decoder',
  'yaml-json': 'YAML ⇄ JSON Converter',
  'git-commands': 'Git Command Reference',
  'http-status': 'HTTP Status Codes',
  'http-headers-reference': 'HTTP Headers Reference',
  'ascii-table': 'ASCII Table',
  'user-agent': 'User-Agent Parser',
  'browser-info': 'Browser Inspector',
  'svg-tools': 'SVG Studio',
  'zip-tool': 'ZIP Archive Tool',
  'zip-create': 'Create ZIP Archive',
  'zip-browser': 'ZIP Browser',
  'x-post-image': 'X / Twitter Post Image',
  'x-header-image': 'X / Twitter Header',
  'og-image-maker': 'Open Graph Image',
  'macos-window-frame': 'macOS Window Frame',
  'windows-window-frame': 'Windows Window Frame',
  'n-up': 'PDF N-Up',
  'pdf-n-up': 'PDF N-Up Layout',
  'iso-8601-formatter': 'ISO 8601 Formatter',
  'rule-of-72': 'Rule of 72 Calculator',
  'csv-to-sql': 'CSV to SQL',
  'json-to-sql': 'JSON to SQL',
  'gif-maker-media': 'GIF Maker (Media)',
  'javascript-playground': 'JavaScript Playground',
};

function slugToTitle(slug) {
  if (SPECIAL_TITLES[slug]) return SPECIAL_TITLES[slug];
  return slug
    .split('-')
    .map((part, idx) => {
      const lower = part.toLowerCase();
      if (ACRONYMS.has(lower)) return ACRONYMS.get(lower);
      if (idx > 0 && ['to', 'in', 'of', 'and', 'or'].includes(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

// Parse captured Title+Description strings from search modal
const parsedSearchMap = new Map();
const nonToolPrefixes = [
  'Go to Home', 'RecentFiles', 'FavoritesYour', 'SettingsTheme', 'Privacy Center',
  'Keyboard shortcuts', 'Image tools', 'PDF tools', 'Data tools', 'Developer tools',
  'Text tools', 'Design tools', 'File tools', 'Utility tools', 'Business tools',
  'Social tools', 'Security tools', 'Media tools',
];
const toolEntries = [];
for (const raw of searchStrings) {
  if (nonToolPrefixes.some((p) => raw.startsWith(p))) continue;
  if (/\d+\s*(B|KB|MB)\s*·/.test(raw)) continue;
  // Split at boundary where lowercase/digit/paren is immediately followed by an Uppercase letter starting a sentence
  const match = raw.match(/^(.+?[a-z0-9)\]])([A-Z][a-z].*)$/) || raw.match(/^(.+?[A-Z]{2,})([A-Z][a-z].*)$/);
  if (match) {
    toolEntries.push({ title: match[1].trim(), desc: match[2].trim(), raw });
  }
}

function normalizeWords(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findCapturedMeta(slug) {
  const targetTitle = SPECIAL_TITLES[slug] || slugToTitle(slug);
  const normTarget = normalizeWords(targetTitle);
  const normSlug = normalizeWords(slug.replace(/-/g, ' '));
  // 1. exact normalized match
  for (const e of toolEntries) {
    const nt = normalizeWords(e.title);
    if (nt === normTarget || nt === normSlug) {
      return { title: e.title, description: e.desc };
    }
  }
  // 2. prefix / containment match without parenthetical dimensions
  for (const e of toolEntries) {
    const nt = normalizeWords(e.title.replace(/\([^)]*\)/g, ''));
    if (nt === normTarget || nt === normSlug) {
      return { title: e.title, description: e.desc };
    }
  }
  return null;
}

// Exhaustive slug -> { engineId, preset } assignment for all 546 tools
const ASSIGNMENTS = {};
function assign(slugs, engineId, presetFactory = (s) => ({ mode: s })) {
  for (const s of slugs) {
    ASSIGNMENTS[s] = {
      engineId,
      preset: typeof presetFactory === 'function' ? presetFactory(s) : { ...presetFactory, mode: s },
    };
  }
}

// 1. IMAGES (7 engines)
assign(['photo-editor'], 'photo-editor', { mode: 'editor' });
assign(
  ['screenshot-studio', 'browser-mockup', 'macos-window-frame', 'windows-window-frame', 'phone-mockup', 'laptop-mockup'],
  'screenshot-studio',
  (s) => ({
    frame:
      s === 'browser-mockup' ? 'browser' :
      s === 'macos-window-frame' ? 'macos' :
      s === 'windows-window-frame' ? 'windows' :
      s === 'phone-mockup' ? 'phone' :
      s === 'laptop-mockup' ? 'laptop' : 'macos',
  })
);
assign(
  [
    'image-filters', 'image-effects', 'grayscale-image', 'sepia-filter', 'invert-image',
    'duotone-generator', 'posterize-image', 'threshold-image', 'emboss-image', 'edge-detection',
    'photo-to-sketch', 'halftone-generator', 'pixel-art-maker', 'colorize-image', 'vignette-effect',
    'film-grain', 'blur-image', 'sharpen-image', 'gamma-correction', 'hue-shift', 'solarize-image',
    'image-color-blindness', 'color-blindness-simulator',
  ],
  'image-effects',
  (s) => ({ effect: s })
);
assign(
  [
    'image-compress', 'image-optimizer', 'batch-compress', 'image-convert', 'batch-convert',
    'jpg-to-png', 'png-to-jpg', 'jpg-to-webp', 'png-to-webp', 'webp-to-jpg', 'webp-to-png',
    'avif-to-jpg', 'avif-to-png', 'bmp-to-png', 'gif-to-png', 'image-resize', 'batch-resize', 'batch-images',
  ],
  'image-convert-compress',
  (s) => ({ mode: s })
);
assign(
  [
    'image-crop', 'image-rotate', 'image-transform', 'image-flip', 'batch-rotate', 'batch-crop',
    'image-border', 'rounded-corners', 'circle-crop', 'image-split', 'image-combine',
    'screenshot-stitch-vertical', 'screenshot-stitch-horizontal', 'contact-sheet',
  ],
  'image-geometry',
  (s) => ({ mode: s })
);
assign(
  [
    'image-redact', 'image-pixelate', 'image-watermark', 'meme-generator', 'add-caption',
    'add-text-to-image', 'remove-background', 'remove-white-background', 'signature-extractor', 'green-screen-remover',
  ],
  'image-annotate-bg',
  (s) => ({ mode: s })
);
assign(
  [
    'image-metadata', 'remove-metadata', 'exif-viewer', 'exif-remover', 'image-dimensions',
    'image-compare', 'image-viewer', 'color-extractor', 'image-palette', 'favicon-generator',
    'text-favicon', 'image-to-ico', 'app-icon-generator', 'image-to-ascii', 'sprite-sheet-generator',
    'placeholder-image', 'image-to-base64', 'gif-maker', 'gif-frames', 'gif-maker-media',
  ],
  'image-inspect-assets',
  (s) => ({ mode: s })
);

// 2. SOCIAL (2 engines)
assign(
  [
    'social-image-maker', 'social-image-resizer', 'instagram-post-image', 'instagram-story-image',
    'x-post-image', 'x-header-image', 'linkedin-post-image', 'linkedin-banner-image',
    'youtube-thumbnail-image', 'youtube-banner-image', 'og-image-maker', 'profile-picture-maker',
  ],
  'social-image-maker',
  (s) => ({ presetSlug: s })
);
assign(
  ['social-character-counter', 'caption-formatter', 'line-break-formatter', 'hashtag-formatter', 'thread-splitter'],
  'social-text-tools',
  (s) => ({ mode: s })
);

// 3. PDF (3 engines)
assign(
  [
    'pdf-studio', 'pdf-editor', 'pdf-viewer', 'pdf-extract', 'pdf-delete-pages', 'pdf-reorder',
    'pdf-rotate', 'pdf-duplicate', 'pdf-reverse', 'pdf-organizer', 'pdf-annotate', 'pdf-sign',
    'pdf-screenshot', 'pdf-delete-blank', 'pdf-extract-odd-even', 'pdf-presentation',
  ],
  'pdf-studio',
  (s) => ({ mode: s })
);
assign(
  [
    'pdf-merge', 'pdf-split', 'pdf-compress', 'pdf-redact', 'pdf-watermark', 'pdf-page-numbers',
    'pdf-header-footer', 'pdf-add-date', 'pdf-bates', 'pdf-flatten', 'pdf-n-up', 'pdf-booklet',
    'pdf-crop', 'pdf-resize', 'pdf-margins', 'pdf-interleave', 'pdf-protect', 'pdf-unlock',
    'pdf-change-password', 'pdf-restrict',
  ],
  'pdf-assembly',
  (s) => ({ mode: s })
);
assign(
  [
    'pdf-to-images', 'pdf-to-jpg', 'pdf-to-png', 'pdf-to-webp', 'images-to-pdf', 'pdf-to-text',
    'pdf-word-counter', 'pdf-to-html', 'pdf-images', 'pdf-compare', 'pdf-inspector',
    'pdf-remove-metadata', 'pdf-size-analyzer', 'pdf-structure', 'pdf-page-counter',
    'pdf-page-dimensions', 'pdf-version', 'pdf-fonts', 'pdf-attachments', 'pdf-color-space',
    'text-to-pdf', 'markdown-to-pdf', 'docx-to-pdf', 'pptx-to-pdf', 'html-to-pdf',
  ],
  'pdf-convert-inspect',
  (s) => ({ mode: s })
);

// 4. BUSINESS (1 engine for documents; business calculators go to formula-calculator)
assign(
  [
    'invoice-generator', 'receipt-generator', 'quote-generator', 'bill-generator', 'expense-report',
    'packing-slip', 'purchase-order', 'proforma-invoice', 'credit-note', 'invoice-hours',
  ],
  'invoice-document',
  (s) => ({ docType: s })
);

// 5. DATA (3 engines)
assign(
  [
    'json-studio', 'json-formatter', 'json-validator', 'json-viewer', 'json-schema', 'json-diff',
    'json-minifier', 'json-sort-keys', 'json-flatten', 'json-unflatten', 'json-escape',
    'json-unescape', 'json-path', 'json-to-typescript', 'yaml-json',
  ],
  'json-studio',
  (s) => ({ mode: s })
);
assign(
  [
    'csv-studio', 'csv-analyzer', 'csv-cleaner', 'csv-chart', 'csv-duplicates', 'csv-missing',
    'csv-split-column', 'csv-merge-columns', 'csv-sort-filter', 'csv-validator', 'csv-formatter',
    'csv-to-json', 'json-to-csv', 'tsv-to-csv', 'csv-to-tsv', 'csv-delimiter-converter',
    'csv-to-sql', 'json-to-sql',
  ],
  'csv-studio',
  (s) => ({ mode: s })
);
assign(
  ['statistics-calculator', 'standard-deviation', 'percentile-calculator', 'mock-data-generator', 'mock-json', 'mock-csv'],
  'stats-mock-data',
  (s) => ({ mode: s })
);

// 6. DEVELOPER (5 engines)
assign(
  [
    'base64', 'base64-decode', 'url-encoder', 'url-decoder', 'html-entities', 'html-decode',
    'hex-encoder', 'hex-decoder', 'binary-converter', 'ascii-converter', 'octal-converter',
    'unicode-converter', 'code-point-converter', 'base32-encoder', 'rot13', 'morse-code', 'unicode-inspector',
  ],
  'encoding-bytes',
  (s) => ({ mode: s })
);
assign(
  ['regex-tester', 'regex-library', 'regex-escape', 'regex-splitter', 'regex-match-extractor'],
  'regex-suite',
  (s) => ({ mode: s })
);
assign(
  [
    'http-client', 'curl-converter', 'curl-generator', 'fetch-generator', 'axios-generator',
    'httpie-generator', 'http-headers-reference', 'http-status', 'mime-lookup', 'url-parser',
    'url-cleaner', 'utm-cleaner', 'query-string-builder', 'query-string-parser', 'utm-builder',
    'subnet-calculator', 'cidr-splitter', 'ip-range-to-cidr', 'ipv6-calculator', 'ip-converter', 'chmod-calculator',
  ],
  'http-url-network',
  (s) => ({ mode: s })
);
assign(
  [
    'html-formatter', 'html-minifier', 'css-formatter', 'css-minifier', 'sql-formatter',
    'sql-minifier', 'sql-insert-generator', 'sql-in-clause', 'yaml-formatter', 'xml-formatter',
    'xml-validator', 'html-playground', 'css-playground', 'javascript-playground', 'diff-checker', 'code-to-image',
  ],
  'code-format-playground',
  (s) => ({ mode: s })
);
assign(
  [
    'uuid-generator', 'nanoid-generator', 'jwt-decoder', 'jwt-inspect', 'jwt-generator',
    'timestamp-converter', 'unix-timestamp', 'cron-helper', 'user-agent', 'browser-info',
    'keyboard-tester', 'git-commands', 'ascii-table', 'gitignore-generator', 'conventional-commit',
    'git-branch-name', 'semver-calculator', 'semver-parser', 'github-url-parser',
  ],
  'dev-ref-generators',
  (s) => ({ mode: s })
);

// 7. TEXT (3 engines)
assign(
  [
    'text-cleaner', 'remove-duplicate-lines', 'sort-lines', 'reverse-lines', 'remove-empty-lines',
    'shuffle-lines', 'trim-whitespace', 'remove-extra-spaces', 'strip-html-tags', 'smart-quotes',
    'extract-urls', 'extract-emails', 'extract-hashtags', 'extract-mentions', 'extract-numbers',
    'extract-phone-numbers', 'duplicate-word-finder', 'repeated-phrase-finder', 'line-numbers',
    'find-replace', 'whitespace-visualizer',
  ],
  'text-cleaner-extractor',
  (s) => ({ mode: s })
);
assign(
  [
    'case-converter', 'camel-case', 'pascal-case', 'snake-case', 'kebab-case', 'slug-generator',
    'constant-case', 'dot-case', 'path-case', 'lowercase', 'uppercase', 'title-case', 'sentence-case',
    'fancy-text-generator', 'bold-text-generator', 'italic-text-generator', 'cursive-text-generator',
    'strikethrough-text', 'upside-down-text', 'small-caps-text', 'bubble-text', 'fancy-to-plain-text',
  ],
  'case-unicode-text',
  (s) => ({ mode: s })
);
assign(
  [
    'word-counter', 'character-counter', 'text-analyzer', 'reading-time', 'sentence-counter',
    'paragraph-counter', 'line-counter', 'markdown-editor', 'markdown-preview', 'markdown-to-html',
    'html-to-markdown', 'markdown-toc', 'markdown-link-extractor', 'markdown-formatter', 'markdown-diff',
    'text-diff', 'lorem-ipsum', 'text-redactor',
  ],
  'word-markdown-suite',
  (s) => ({ mode: s })
);

// 8. DESIGN (4 engines)
assign(['color-tools', 'palette-generator', 'contrast-checker'], 'color-suite', (s) => ({ mode: s }));
assign(
  ['gradient-generator', 'background-generator', 'mesh-gradient-generator', 'pattern-generator', 'noise-texture-generator', 'css-pattern-generator'],
  'gradient-background',
  (s) => ({ mode: s })
);
assign(
  [
    'css-shadow', 'text-shadow-generator', 'border-radius', 'glassmorphism-generator',
    'neumorphism-generator', 'neo-brutalism-generator', 'css-button-generator', 'css-blob-generator', 'css-noise-generator',
  ],
  'css-effects',
  (s) => ({ mode: s })
);
assign(
  [
    'svg-tools', 'svg-optimizer', 'svg-to-png', 'svg-inspector', 'type-scale', 'font-pairing',
    'font-inspector', 'spacing-calculator', 'clamp-generator', 'responsive-font-calculator',
    'px-to-rem', 'viewport-calculator', 'grid-calculator', 'golden-ratio',
  ],
  'typography-svg-layout',
  (s) => ({ mode: s })
);

// 9. FILES (1 engine)
assign(
  [
    'zip-tool', 'zip-create', 'zip-browser', 'file-inspector', 'file-type-detector',
    'file-size-analyzer', 'batch-rename', 'duplicate-files', 'file-compare', 'folder-inspector', 'hex-viewer',
  ],
  'zip-file-tools',
  (s) => ({ mode: s })
);

// 10. UTILITIES (4 engines)
assign(
  ['unit-converter', 'length-converter', 'weight-converter', 'temperature-converter', 'speed-converter', 'area-converter', 'volume-converter', 'bytes-converter'],
  'unit-converter',
  (s) => ({
    category:
      s === 'length-converter' ? 'Length' :
      s === 'weight-converter' ? 'Mass' :
      s === 'temperature-converter' ? 'Temperature' :
      s === 'speed-converter' ? 'Speed' :
      s === 'area-converter' ? 'Area' :
      s === 'volume-converter' ? 'Volume' :
      s === 'bytes-converter' ? 'Data' : 'Length',
  })
);
assign(
  [
    'percentage-calculator', 'percentage-change', 'ratio-calculator', 'proportion-calculator',
    'compound-interest', 'simple-interest', 'cagr-calculator', 'loan-calculator', 'emi-calculator',
    'mortgage-calculator', 'sip-calculator', 'inflation-calculator', 'savings-goal', 'rule-of-72',
    'discount-calculator', 'tip-calculator', 'split-bill', 'unit-price', 'vat-calculator',
    'fuel-cost-calculator', 'electricity-cost-calculator', 'profit-margin', 'markup-calculator',
    'break-even-calculator', 'revenue-calculator', 'commission-calculator', 'salary-calculator',
    'roi-calculator', 'roas-calculator', 'conversion-rate', 'ctr-calculator', 'cpm-calculator',
    'cpc-calculator', 'freelance-rate-calculator', 'bmi-calculator', 'calorie-calculator',
    'age-calculator', 'pace-calculator', 'average-calculator', 'weighted-average', 'prime-checker',
    'gcd-lcm', 'factorial-calculator', 'exponent-calculator', 'logarithm-calculator',
    'modulo-calculator', 'quadratic-solver', 'fraction-calculator', 'aspect-ratio', 'dpi-calculator',
    'resolution-calculator', 'roman-numerals', 'number-base-converter', 'number-to-words',
    'amount-in-words', 'scientific-calculator',
  ],
  'formula-calculator',
  (s) => ({ calcId: s })
);
assign(
  [
    'time-calculator', 'date-difference', 'timezone-converter', 'world-clock', 'week-number',
    'iso-8601-formatter', 'relative-time', 'countdown-timer', 'duration-calculator', 'working-days',
    'add-days', 'stopwatch', 'timer', 'pomodoro-timer',
  ],
  'datetime-clock',
  (s) => ({ mode: s })
);
assign(
  [
    'qr-generator', 'wifi-qr', 'vcard-qr', 'qr-scanner', 'barcode-generator', 'ean-barcode',
    'upc-barcode', 'random-number', 'random-color', 'random-name', 'random-picker', 'dice-roller',
  ],
  'qr-barcode-random',
  (s) => ({ mode: s })
);

// 11. SECURITY (2 engines)
assign(
  ['password-generator', 'passphrase-generator', 'random-string', 'secret-generator', 'random-hex', 'random-base64', 'pin-generator'],
  'password-secret',
  (s) => ({ mode: s })
);
assign(
  [
    'hash-generator', 'file-hash', 'encrypt-text', 'decrypt-text', 'encrypt-file', 'decrypt-file',
    'totp-generator', 'key-pair-generator', 'ssh-key-generator', 'rsa-key-generator',
  ],
  'crypto-hash-auth',
  (s) => ({ mode: s })
);

// 12. MEDIA (4 engines)
assign(['tone-generator', 'noise-generator', 'frequency-sweep', 'binaural-beats', 'dtmf-generator', 'metronome'], 'webaudio-synth', (s) => ({ mode: s }));
assign(
  [
    'audio-inspector', 'audio-waveform', 'audio-spectrogram', 'audio-trimmer', 'audio-volume',
    'audio-fade', 'extract-audio', 'audio-speed', 'audio-tempo', 'audio-pitch', 'reverse-audio',
    'normalize-audio', 'remove-silence', 'stereo-to-mono', 'audio-converter', 'audio-joiner',
  ],
  'audio-processor',
  (s) => ({ mode: s })
);
assign(
  [
    'video-inspector', 'video-frames', 'video-thumbnails', 'video-to-gif', 'video-trim', 'video-crop',
    'video-compress', 'video-resize', 'mute-video', 'video-rotate', 'video-speed', 'video-converter',
  ],
  'video-suite',
  (s) => ({ mode: s })
);
assign(['screen-recorder', 'webcam-recorder', 'voice-recorder', 'webcam-photo'], 'media-recorder', (s) => ({ mode: s }));

// Build unique slug records preserving category ordering
const slugMap = new Map();
const categoryOrder = ['images', 'pdf', 'data', 'developer', 'text', 'design', 'files', 'utilities', 'business', 'social', 'security', 'media'];

let rank = 1;
for (const cat of categoryOrder) {
  const list = CATEGORY_SLUGS[cat] || [];
  for (const slug of list) {
    if (!slugMap.has(slug)) {
      slugMap.set(slug, {
        slug,
        primaryCategory: cat,
        categories: [cat],
        recommendedRank: rank++,
      });
    } else {
      const rec = slugMap.get(slug);
      if (!rec.categories.includes(cat)) rec.categories.push(cat);
    }
  }
}

// Verify 100% coverage!
const missing = [];
for (const slug of slugMap.keys()) {
  if (!ASSIGNMENTS[slug]) missing.push(slug);
}
if (missing.length > 0) {
  console.error('UNMAPPED SLUGS:', missing);
  process.exit(1);
}
if (slugMap.size !== 546) {
  console.error(`Expected 546 unique tools, got ${slugMap.size}`);
  process.exit(1);
}

for (const [fromSlug, toSlug] of Object.entries(CANONICAL_SLUG_MAP)) {
  if (!slugMap.has(fromSlug)) {
    console.error(`canonical-redirects.json unknown source slug: ${fromSlug}`);
    process.exit(1);
  }
  if (!slugMap.has(toSlug)) {
    console.error(`canonical-redirects.json unknown target slug: ${toSlug}`);
    process.exit(1);
  }
  if (fromSlug === toSlug) {
    console.error(`canonical-redirects.json self-redirect: ${fromSlug}`);
    process.exit(1);
  }
  if (CANONICAL_SLUG_MAP[toSlug]) {
    console.error(`canonical-redirects.json chained redirect: ${fromSlug} -> ${toSlug} -> ${CANONICAL_SLUG_MAP[toSlug]}`);
    process.exit(1);
  }
}

const MOST_USED_SLUGS = [
  'photo-editor', 'screenshot-studio', 'pdf-editor', 'image-compress',
  'json-formatter', 'csv-analyzer', 'color-tools', 'gradient-generator',
  'qr-generator', 'invoice-generator', 'password-generator', 'markdown-editor',
  'regex-tester', 'unit-converter', 'social-image-maker', 'tone-generator',
];

const FEATURED_RISING_SLUGS = [
  'prime-checker', 'tip-calculator', 'normalize-audio', 'length-converter',
  'xml-validator', 'spacing-calculator', 'ratio-calculator', 'curl-generator',
  'fetch-generator', 'threshold-image', 'edge-detection', 'hue-shift',
  'sip-calculator', 'hex-viewer', 'secret-generator', 'fraction-calculator',
];

function inferInputTypes(slug, primaryCategory, engineId) {
  if (engineId === 'pdf-studio' || engineId === 'pdf-assembly' || (primaryCategory === 'pdf' && !slug.startsWith('images-to') && !slug.includes('text-to') && !slug.includes('markdown-to') && !slug.includes('docx-to') && !slug.includes('pptx-to') && !slug.includes('html-to'))) {
    return ['pdf'];
  }
  if (slug.startsWith('images-to') || engineId === 'photo-editor' || engineId === 'screenshot-studio' || engineId === 'image-effects' || engineId === 'image-convert-compress' || engineId === 'image-geometry' || engineId === 'image-annotate-bg' || engineId === 'social-image-maker' || slug === 'qr-scanner' || slug === 'color-extractor' || slug === 'image-palette' || slug.includes('image') || slug.includes('exif')) {
    return ['image'];
  }
  if (slug.startsWith('svg-') || slug === 'svg-tools') return ['svg', 'image'];
  if (slug === 'font-inspector') return ['font'];
  if (engineId === 'csv-studio' || slug.includes('csv') || slug.includes('tsv')) return ['csv', 'text'];
  if (engineId === 'json-studio' || slug.includes('json')) return ['json', 'text'];
  if (slug.startsWith('zip-')) return ['zip', 'file'];
  if (engineId === 'zip-file-tools' || slug === 'file-hash' || slug === 'encrypt-file' || slug === 'decrypt-file') return ['file'];
  if (engineId === 'audio-processor' || slug.includes('audio')) return ['audio'];
  if (engineId === 'video-suite' || slug.includes('video')) return ['video'];
  if (primaryCategory === 'text' || primaryCategory === 'developer' || primaryCategory === 'security') return ['text'];
  return ['text', 'file'];
}

// Exhaustive MCP tool slug mapping covering the 23 CLI/HTTP transform tools
const MCP_TOOL_BY_SLUG = {};
function mapMcp(mcpTool, slugs) {
  for (const s of slugs) {
    MCP_TOOL_BY_SLUG[s] = mcpTool;
  }
}

mapMcp('json_transform', [
  'json-studio', 'json-formatter', 'json-validator', 'json-viewer', 'json-schema',
  'json-minifier', 'json-sort-keys', 'json-flatten', 'json-unflatten', 'json-escape',
  'json-unescape', 'json-path', 'json-to-typescript', 'yaml-json', 'yaml-formatter', 'json-to-sql',
]);
mapMcp('csv_transform', [
  'csv-studio', 'csv-analyzer', 'csv-cleaner', 'csv-duplicates', 'csv-missing',
  'csv-split-column', 'csv-merge-columns', 'csv-sort-filter', 'csv-validator', 'csv-formatter',
  'csv-to-json', 'json-to-csv', 'tsv-to-csv', 'csv-to-tsv', 'csv-delimiter-converter', 'csv-to-sql',
]);
mapMcp('text_clean_extract', [
  'text-cleaner', 'remove-duplicate-lines', 'sort-lines', 'reverse-lines', 'remove-empty-lines',
  'shuffle-lines', 'trim-whitespace', 'remove-extra-spaces', 'strip-html-tags', 'smart-quotes',
  'extract-urls', 'extract-emails', 'extract-hashtags', 'extract-mentions', 'extract-numbers',
  'extract-phone-numbers', 'duplicate-word-finder', 'repeated-phrase-finder', 'line-numbers',
  'find-replace', 'whitespace-visualizer', 'word-counter', 'character-counter', 'text-analyzer',
  'reading-time', 'sentence-counter', 'paragraph-counter', 'line-counter',
]);
mapMcp('case_convert', [
  'case-converter', 'camel-case', 'pascal-case', 'snake-case', 'kebab-case', 'slug-generator',
  'constant-case', 'dot-case', 'path-case', 'lowercase', 'uppercase', 'title-case', 'sentence-case',
]);
mapMcp('encoding_convert', [
  'base64', 'base64-decode', 'url-encoder', 'url-decoder', 'html-entities', 'html-decode',
  'hex-encoder', 'hex-decoder', 'binary-converter', 'ascii-converter', 'octal-converter',
  'unicode-converter', 'code-point-converter', 'base32-encoder', 'rot13', 'morse-code',
  'unicode-inspector', 'number-base-converter',
]);
mapMcp('regex_test', [
  'regex-tester', 'regex-library', 'regex-escape', 'regex-splitter', 'regex-match-extractor',
]);
mapMcp('hash_compute', ['hash-generator', 'file-hash']);
mapMcp('crypto_aes_gcm', ['encrypt-text', 'decrypt-text', 'encrypt-file', 'decrypt-file']);
mapMcp('password_generate', [
  'password-generator', 'passphrase-generator', 'random-string', 'secret-generator',
  'random-hex', 'random-base64', 'pin-generator',
]);
mapMcp('jwt_inspect_sign', ['jwt-decoder', 'jwt-inspect', 'jwt-generator']);
mapMcp('totp_generate', ['totp-generator']);
mapMcp('uuid_nanoid_generate', ['uuid-generator', 'nanoid-generator']);
mapMcp('unit_convert', [
  'unit-converter', 'length-converter', 'weight-converter', 'temperature-converter',
  'speed-converter', 'area-converter', 'volume-converter', 'bytes-converter',
]);
mapMcp('finance_calculate', [
  'percentage-calculator', 'percentage-change', 'compound-interest', 'simple-interest',
  'cagr-calculator', 'loan-calculator', 'emi-calculator', 'mortgage-calculator', 'sip-calculator',
  'inflation-calculator', 'savings-goal', 'rule-of-72', 'discount-calculator', 'tip-calculator',
  'split-bill', 'unit-price', 'vat-calculator', 'profit-margin', 'markup-calculator',
  'break-even-calculator', 'revenue-calculator', 'commission-calculator', 'salary-calculator',
  'roi-calculator', 'roas-calculator', 'conversion-rate', 'ctr-calculator', 'cpm-calculator',
  'cpc-calculator', 'freelance-rate-calculator',
]);
mapMcp('subnet_calculate', [
  'subnet-calculator', 'cidr-splitter', 'ip-range-to-cidr', 'ipv6-calculator', 'ip-converter',
]);
mapMcp('chmod_calculate', ['chmod-calculator']);
mapMcp('cron_explain', ['cron-helper']);
mapMcp('semver_compare', ['semver-calculator', 'semver-parser']);
mapMcp('color_convert_contrast', ['color-tools', 'palette-generator', 'contrast-checker']);
mapMcp('qr_generate', ['qr-generator', 'wifi-qr', 'vcard-qr']);
mapMcp('markdown_convert', [
  'markdown-editor', 'markdown-preview', 'markdown-to-html', 'html-to-markdown',
  'markdown-toc', 'markdown-link-extractor', 'markdown-formatter',
]);
mapMcp('text_diff', ['text-diff', 'diff-checker', 'markdown-diff', 'json-diff']);
mapMcp('sql_format', ['sql-formatter', 'sql-minifier', 'sql-insert-generator', 'sql-in-clause']);

const ENGINE_SEO = {
  'photo-editor': {
    formats: () => ['PNG', 'JPG', 'WebP', 'AVIF', 'BMP'],
    runtime: 'HTML5 Canvas 2D and GPU-composited filters',
    action: (t) => `lets you retouch, adjust exposure, crop, draw, and export raster photos with ${t.toLowerCase()} controls`,
    steps: (t) => [
      `Drop a PNG, JPG, or WebP photo into ${t} or paste directly from your clipboard.`,
      `Fine-tune brightness, contrast, saturation, crop bounds, or annotation layers in the live canvas.`,
      `Export the edited photo in PNG, JPG, or WebP at your chosen quality without uploading.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} preserve image resolution during editing?`, a: `Yes. Editing operates on the full-resolution offscreen canvas and only downscales if you change output dimensions.` },
      { q: `Which image formats can ${t} open and export?`, a: `It opens PNG, JPEG, WebP, GIF, AVIF, and BMP images and exports clean PNG, JPG, or WebP files.` },
      { q: `Are photos uploaded to any server for processing?`, a: `No. Pixel adjustments and exports execute inside your browser tab via Canvas 2D and Blob URLs.` },
    ],
  },
  'screenshot-studio': {
    formats: () => ['PNG', 'JPG', 'WebP'],
    runtime: 'Canvas 2D window chrome rendering',
    action: () => `wraps product screenshots inside crisp macOS, Windows, browser, phone, or laptop frames with custom backgrounds`,
    steps: (t) => [
      `Drop or paste a screenshot into ${t} to auto-fit it inside the device or window frame.`,
      `Pick padding, corner radius, shadow depth, and gradient or solid backdrop styling.`,
      `Download a retina-sharp PNG or WebP presentation asset ready for docs or social posts.`,
    ],
    faqs: (t) => [
      { q: `Can I switch between macOS, Windows, and mobile frames in ${t}?`, a: `Yes. You can switch frame presets, adjust padding and shadows, and keep your current screenshot loaded.` },
      { q: `Does ${t} add any watermark to exported mockups?`, a: `No. All exported PNG and WebP mockups are completely clean and watermark-free.` },
      { q: `Can I paste a screenshot directly from my clipboard?`, a: `Yes. Press Cmd+V or Ctrl+V on the page to load a clipboard image immediately.` },
    ],
  },
  'image-effects': {
    formats: () => ['PNG', 'JPG', 'WebP'],
    runtime: 'Canvas 2D per-pixel ImageData buffers',
    action: (t) => `applies real-time ${t.toLowerCase()} color matrices and pixel kernels directly in your browser`,
    steps: (t) => [
      `Load any PNG, JPG, or WebP image into ${t} by dragging or choosing a local file.`,
      `Adjust intensity, threshold, or color balance sliders while comparing the live preview.`,
      `Save the processed image locally as a lossless PNG or compressed WebP/JPG.`,
    ],
    faqs: (t) => [
      { q: `How does ${t} process pixels without a backend?`, a: `It reads RGBA pixel arrays via Canvas getImageData(), applies deterministic math transforms in memory, and renders the result live.` },
      { q: `Can I preview before-and-after results?`, a: `Yes. Adjusting any effect parameter updates the canvas immediately so you can dial in the exact look.` },
      { q: `Does applying effects strip hidden EXIF camera metadata?`, a: `Yes. Exporting through Canvas 2D writes fresh pixel data without carrying over GPS or device EXIF tags.` },
    ],
  },
  'image-convert-compress': {
    formats: (s) => {
      if (s.includes('avif')) return ['AVIF', 'JPG', 'PNG', 'WebP'];
      if (s.includes('bmp')) return ['BMP', 'PNG', 'JPG', 'WebP'];
      if (s.includes('gif')) return ['GIF', 'PNG', 'WebP'];
      return ['PNG', 'JPG', 'WebP', 'ZIP'];
    },
    runtime: 'Canvas encoding and client-side ZIP bundling',
    action: (t) => `performs fast ${t.toLowerCase()} conversions, quality compression, and batch resizing across single files or folders`,
    steps: (t) => [
      `Add one or multiple images into ${t} to inspect original dimensions and byte sizes.`,
      `Choose the target format, compression quality, or pixel dimensions with instant size estimates.`,
      `Download converted files individually or bundle batch results into a single ZIP archive.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} support batch processing multiple images at once?`, a: `Yes. You can drop multiple images, inspect savings per file, and download all outputs in a ZIP file.` },
      { q: `How is image quality controlled during compression?`, a: `Lossy formats like JPG and WebP expose an interactive quality slider so you can balance file size against visual sharpness.` },
      { q: `Are transparent backgrounds preserved when converting?`, a: `PNG and WebP exports preserve alpha transparency; converting to JPG composites transparency onto a solid background.` },
    ],
  },
  'image-geometry': {
    formats: () => ['PNG', 'JPG', 'WebP'],
    runtime: 'Canvas 2D affine transforms and grid slicing',
    action: (t) => `executes pixel-accurate ${t.toLowerCase()} operations including cropping, rotation, stitching, borders, and tile splitting`,
    steps: (t) => [
      `Upload one or more PNG, JPG, or WebP images into ${t}.`,
      `Configure crop ratios, rotation angles, border widths, or stitching alignment in the controls.`,
      `Export the transformed image or sliced tiles directly to your downloads folder.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} keep exact pixel dimensions when cropping or stitching?`, a: `Yes. Coordinates and canvas dimensions map 1:1 to output pixels so edges stay sharp without unintended resampling.` },
      { q: `Can I process transparent PNGs with rounded corners or borders?`, a: `Yes. Exporting as PNG or WebP retains full alpha transparency around rounded corners and frames.` },
      { q: `Are my original files modified?`, a: `Never. Browser tools always read a copy in memory and generate a new downloadable file.` },
    ],
  },
  'image-annotate-bg': {
    formats: () => ['PNG', 'JPG', 'WebP'],
    runtime: 'Canvas 2D compositing and chroma/luminance masking',
    action: (t) => `handles ${t.toLowerCase()} tasks such as redaction, watermarking, caption overlays, and background removal locally`,
    steps: (t) => [
      `Open a PNG, JPG, or WebP image inside ${t}.`,
      `Configure brush/selection zones, watermark text, or background threshold tolerance.`,
      `Download the finished PNG with transparency or flattened JPG without server uploads.`,
    ],
    faqs: (t) => [
      { q: `Is redaction or pixelation in ${t} irreversible on exported files?`, a: `Yes. Exported images flatten the redacted or pixelated pixels into a new raster file with no reversible layers.` },
      { q: `Can background removal output a transparent PNG?`, a: `Yes. Matching white or green-screen pixels are converted to zero alpha and exported as PNG.` },
      { q: `Why run ${t} locally instead of an online upload service?`, a: `Sensitive screenshots, signatures, and documents stay strictly inside your browser memory.` },
    ],
  },
  'image-inspect-assets': {
    formats: (s) => s.includes('gif') ? ['GIF', 'PNG', 'WebP'] : s.includes('ico') || s.includes('favicon') ? ['ICO', 'PNG', 'SVG'] : ['PNG', 'JPG', 'WebP', 'Base64', 'EXIF'],
    runtime: 'exifr metadata parsing, gifenc encoding, and Canvas APIs',
    action: (t) => `provides ${t.toLowerCase()} capabilities for inspecting EXIF metadata, extracting palettes, building favicons/GIFs, or encoding assets`,
    steps: (t) => [
      `Drop an image file into ${t} (or enter text/colors for asset generators).`,
      `Inspect extracted EXIF fields, color swatches, animation frames, or icon sizes in real time.`,
      `Copy generated Base64/ASCII output or download ICO, PNG, or GIF assets locally.`,
    ],
    faqs: (t) => [
      { q: `What metadata can ${t} read or strip?`, a: `EXIF tools parse camera make, model, exposure, dimensions, and GPS tags, and can strip them cleanly by re-encoding pixel data.` },
      { q: `Can favicon and app icon tools generate multiple sizes?`, a: `Yes. Icon generators produce standard web and app dimensions ready for immediate download.` },
      { q: `Do GIF and sprite tools upload frames to a server?`, a: `No. Frame encoding and sprite packing run in JavaScript inside your browser.` },
    ],
  },
  'social-image-maker': {
    formats: () => ['PNG', 'JPG', 'WebP'],
    runtime: 'Canvas 2D platform-dimension presets',
    action: (t) => `creates properly sized ${t.toLowerCase()} graphics matching exact platform aspect ratios and safe zones`,
    steps: (t) => [
      `Drop a source photo or graphic into ${t}, or start with a solid or gradient canvas.`,
      `Adjust framing, fit mode (cover or contain), and optional title/overlay styling.`,
      `Download the platform-ready PNG or JPG at exact recommended pixel dimensions.`,
    ],
    faqs: (t) => [
      { q: `Are the output dimensions in ${t} tailored to current social specs?`, a: `Yes. Each preset targets standard aspect ratios and pixel sizes for X, Instagram, LinkedIn, YouTube, or Open Graph cards.` },
      { q: `Can I prevent awkward cropping on uploaded photos?`, a: `Yes. Toggle between cover fill and padded fit modes and reposition focal framing live.` },
      { q: `Are my brand graphics stored anywhere?`, a: `No. Rendering happens locally in Canvas 2D with zero cloud storage.` },
    ],
  },
  'social-text-tools': {
    formats: () => ['Plain Text', 'UTF-8'],
    runtime: 'Unicode grapheme counting and pure JavaScript formatting',
    action: (t) => `formats social copy with ${t.toLowerCase()} rules for platform character limits, line breaks, hashtags, and threads`,
    steps: (t) => [
      `Paste or type your draft post into ${t}.`,
      `Adjust platform limit presets, numbering styles, or line-break spacing options.`,
      `Copy the formatted post or individual thread chunks with one click.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} count emojis and URLs accurately?`, a: `Yes. Character counters handle Unicode code points and show platform-specific limits for X, LinkedIn, Instagram, and Threads.` },
      { q: `How does thread splitting keep sentences intact?`, a: `It splits at word and paragraph boundaries under your chosen character cap and optionally adds 1/N counters.` },
      { q: `Is my unpublished draft text sent anywhere?`, a: `No. Text formatting runs synchronously inside your browser.` },
    ],
  },
  'pdf-studio': {
    formats: () => ['PDF'],
    runtime: 'PDF.js page rendering and pdf-lib manipulation',
    action: (t) => `lets you inspect, organize, rotate, extract, sign, or annotate pages with ${t.toLowerCase()} directly in-browser`,
    steps: (t) => [
      `Drop a PDF file into ${t} to render page thumbnails locally via PDF.js.`,
      `Select, reorder, rotate, delete, or annotate pages directly in the visual workspace.`,
      `Export a clean, updated PDF assembled locally with pdf-lib and zero server uploads.`,
    ],
    faqs: (t) => [
      { q: `Can ${t} handle confidential contracts or financial PDFs safely?`, a: `Yes. PDF parsing and page rewriting happen strictly in browser memory with zero network transfer.` },
      { q: `Are vector text and bookmarks preserved on modified pages?`, a: `Page reordering, extraction, and rotation copy native PDF page objects via pdf-lib without rasterizing text.` },
      { q: `Is there a page limit or file-size paywall?`, a: `No. Limits depend only on your local device memory and browser tab.` },
    ],
  },
  'pdf-assembly': {
    formats: () => ['PDF'],
    runtime: 'pdf-lib document assembly and PDF.js rasterization',
    action: (t) => `executes ${t.toLowerCase()} workflows including merging, splitting, watermarking, numbering, cropping, and security controls`,
    steps: (t) => [
      `Select one or multiple PDF files to load into ${t}.`,
      `Configure page ranges, watermark text, Bates/page numbers, margins, or N-up layout options.`,
      `Generate and download the assembled PDF file immediately from your browser.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} merge or split PDFs without losing vector quality?`, a: `Yes. Structural operations copy pages natively with pdf-lib so fonts and vectors stay crisp.` },
      { q: `How does PDF compression work client-side?`, a: `Compression tools optimize streams or re-render heavy pages at controllable DPI and JPEG quality.` },
      { q: `Can I process multiple PDFs offline?`, a: `Yes. Once the app loads, all PDF assembly runs offline in your browser.` },
    ],
  },
  'pdf-convert-inspect': {
    formats: (s) => s.includes('docx') ? ['DOCX', 'PDF'] : s.includes('markdown') ? ['Markdown', 'PDF'] : ['PDF', 'PNG', 'JPG', 'WebP', 'Text', 'HTML'],
    runtime: 'PDF.js text/canvas extraction, pdf-lib, and Mammoth',
    action: (t) => `handles ${t.toLowerCase()} conversions and deep PDF inspection for fonts, metadata, text, images, and page geometry`,
    steps: (t) => [
      `Drop a PDF, image batch, DOCX, or text source into ${t}.`,
      `Inspect extracted text, structural metrics, or conversion settings like DPI and page size.`,
      `Copy extracted output or download the converted PDF, images, or ZIP archive locally.`,
    ],
    faqs: (t) => [
      { q: `What image formats can ${t} convert to or from PDF?`, a: `You can export PDF pages to PNG, JPG, or WebP, or combine PNG/JPG images into a multi-page PDF.` },
      { q: `Can ${t} inspect PDF metadata, fonts, and page dimensions?`, a: `Yes. Inspector modes decode document info dictionaries, page MediaBox sizes, and embedded font names locally.` },
      { q: `Does DOCX or HTML conversion upload files to a cloud converter?`, a: `No. Document parsing and PDF generation run inside your browser tab.` },
    ],
  },
  'invoice-document': {
    formats: () => ['PDF', 'Print', 'JSON'],
    runtime: 'client-side line-item math and print/PDF layout',
    action: (t) => `creates itemized ${t.toLowerCase()} documents with tax, discount, multi-currency totals, and clean PDF/print output`,
    steps: (t) => [
      `Fill in sender, client, invoice/document number, currency, and due date in ${t}.`,
      `Add line items with quantities, rates, discounts, and tax percentages to compute totals live.`,
      `Print or save a clean PDF copy directly from your browser with local draft persistence.`,
    ],
    faqs: (t) => [
      { q: `Which currencies and tax structures does ${t} support?`, a: `It supports major currency symbols (USD, EUR, GBP, JPY, INR, and more) with configurable tax and discount lines.` },
      { q: `Are my client names and billing amounts stored on a server?`, a: `No. Document drafts stay in your browser's local storage and are never transmitted externally.` },
      { q: `Can I export a clean PDF without browser UI chrome?`, a: `Yes. Print styles hide navigation chrome so only the formatted business document prints or saves to PDF.` },
    ],
  },
  'json-studio': {
    formats: () => ['JSON', 'YAML', 'TypeScript', 'JSON Schema'],
    runtime: 'native JSON parser, js-yaml, and recursive AST transforms',
    action: (t) => `performs ${t.toLowerCase()} validation, formatting, key sorting, flattening, path querying, and YAML/TypeScript conversion`,
    steps: (t) => [
      `Paste JSON/YAML text or drop a .json file into ${t}.`,
      `Select indentation, key sorting, JSONPath query, or target output format and inspect live diagnostics.`,
      `Copy the formatted result or download the transformed file locally.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} pinpoint syntax errors with line or character context?`, a: `Yes. Invalid JSON triggers an immediate parse diagnostic so you can locate missing commas or quotes fast.` },
      { q: `Can ${t} convert between JSON, YAML, and TypeScript interfaces?`, a: `Yes. It converts cleanly between JSON and YAML and infers nested TypeScript type definitions.` },
      { q: `Is API payload data sent to any server?`, a: `No. All parsing, formatting, and schema inference happen locally in JavaScript (and via local MCP when connected).` },
    ],
  },
  'csv-studio': {
    formats: () => ['CSV', 'TSV', 'JSON', 'SQL'],
    runtime: 'PapaParse RFC 4180 parser and Canvas charting',
    action: (t) => `parses, cleans, filters, deduplicates, analyzes, and converts tabular datasets via ${t.toLowerCase()}`,
    steps: (t) => [
      `Paste CSV/TSV text or drop a spreadsheet export into ${t}.`,
      `Review column stats, filter or clean rows, or map delimiters and target export formats.`,
      `Copy or download the cleaned CSV, TSV, JSON, or SQL INSERT output locally.`,
    ],
    faqs: (t) => [
      { q: `How does ${t} handle quoted commas and custom delimiters?`, a: `It uses RFC 4180-compliant PapaParse parsing with auto-detection for comma, tab, semicolon, and pipe delimiters.` },
      { q: `Can I convert CSV rows directly into JSON or SQL INSERT statements?`, a: `Yes. One-click conversion modes generate structured JSON arrays or escaped SQL INSERT batches.` },
      { q: `Are sensitive customer or analytics spreadsheets uploaded?`, a: `Never. Even multi-megabyte CSV files are parsed entirely in browser memory.` },
    ],
  },
  'stats-mock-data': {
    formats: () => ['JSON', 'CSV', 'Numbers'],
    runtime: 'deterministic client-side math and seeded/random generators',
    action: (t) => `computes descriptive statistics or generates structured ${t.toLowerCase()} datasets in JSON and CSV`,
    steps: (t) => [
      `Enter numeric samples or pick schema fields and row counts in ${t}.`,
      `Inspect computed mean, median, standard deviation, percentiles, or generated mock records.`,
      `Copy the numbers, JSON array, or CSV table directly to your clipboard or file.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} distinguish between sample and population standard deviation?`, a: `Yes. Statistics tools report both sample (N-1) and population (N) metrics along with quartiles and variance.` },
      { q: `Can mock data generators export both JSON and CSV?`, a: `Yes. Generated records can be copied or downloaded as formatted JSON or CSV.` },
      { q: `Do generated mock datasets hit external APIs?`, a: `No. All records and statistical computations are generated locally in the browser.` },
    ],
  },
  'encoding-bytes': {
    formats: () => ['UTF-8', 'Base64', 'Base32', 'Hex', 'Binary', 'URL'],
    runtime: 'TextEncoder/TextDecoder UTF-8 byte codecs',
    action: (t) => `encodes and decodes text or byte representations with ${t.toLowerCase()} using strict UTF-8 handling`,
    steps: (t) => [
      `Paste text, encoded tokens, or numeric byte values into ${t}.`,
      `Switch encode/decode direction or radix options and view instant UTF-8 output.`,
      `Copy the converted string or inspect individual Unicode code points and byte lengths.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} handle multi-byte UTF-8 characters and emojis properly?`, a: `Yes. Encoding uses TextEncoder and TextDecoder rather than legacy ASCII-only functions so emojis and CJK characters round-trip cleanly.` },
      { q: `Can I decode malformed or URL-safe Base64 variants?`, a: `Yes. Base64 modes normalize whitespace and support standard as well as URL-safe characters.` },
      { q: `Is decoded token or string data ever logged?`, a: `No. All encoding and decoding run in local browser memory.` },
    ],
  },
  'regex-suite': {
    formats: () => ['RegExp', 'Plain Text', 'JSON'],
    runtime: 'JavaScript RegExp engine with flag controls',
    action: (t) => `tests, highlights, escapes, splits, and extracts matches using ${t.toLowerCase()} in real time`,
    steps: (t) => [
      `Enter a regular expression pattern, flags (g, i, m, s, u), and sample text into ${t}.`,
      `Inspect highlighted matches, capture groups, split tokens, or escaped literals live.`,
      `Copy the verified pattern, extracted matches, or match JSON output.`,
    ],
    faqs: (t) => [
      { q: `Which regex flags are supported in ${t}?`, a: `It supports global (g), case-insensitive (i), multiline (m), dotAll (s), and Unicode (u) flags.` },
      { q: `Can I view numbered capture groups and match indices?`, a: `Yes. Every match lists its full text, character offset, and individual capture groups.` },
      { q: `Are sample logs or strings kept private?`, a: `Yes. Pattern evaluation uses your browser's native RegExp engine with zero server requests.` },
    ],
  },
  'http-url-network': {
    formats: () => ['URL', 'CIDR', 'IPv4/IPv6', 'cURL', 'JSON'],
    runtime: 'client-side bitwise IP/CIDR math and URL/cURL parsers',
    action: (t) => `handles ${t.toLowerCase()} parsing, subnet/CIDR math, Unix chmod permissions, and HTTP/cURL snippet generation`,
    steps: (t) => [
      `Input a URL, IP/CIDR block, cURL command, or permission flags into ${t}.`,
      `Adjust parameters, query parameters, or target client language (fetch, axios, HTTPie).`,
      `Copy the calculated network ranges, octal/symbolic permissions, or generated code.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} calculate exact CIDR netmasks and host ranges?`, a: `Yes. Bitwise IPv4 and IPv6 calculators compute network address, broadcast address, wildcard mask, and usable host counts.` },
      { q: `Can URL tools strip UTM tracking parameters in bulk?`, a: `Yes. URL and UTM cleaners parse query strings cleanly and remove tracking keys while preserving core parameters.` },
      { q: `Do HTTP snippet generators make live network calls?`, a: `No, code and cURL generators format request snippets locally unless you explicitly trigger a browser fetch in HTTP Client.` },
    ],
  },
  'code-format-playground': {
    formats: () => ['HTML', 'CSS', 'JS', 'SQL', 'XML', 'YAML'],
    runtime: 'sql-formatter, DOMPurify, diff, and sandboxed iframe preview',
    action: (t) => `provides ${t.toLowerCase()} formatting, minification, diffing, or live sandboxed execution directly in your browser`,
    steps: (t) => [
      `Paste source code, SQL queries, XML, or comparison snippets into ${t}.`,
      `Choose indentation, SQL dialect, minification, or live sandbox preview options.`,
      `Copy the formatted code, inspect line diffs, or download the result locally.`,
    ],
    faqs: (t) => [
      { q: `Which SQL dialects does ${t} support?`, a: `SQL formatting powered by sql-formatter supports Standard SQL, PostgreSQL, MySQL, SQLite, BigQuery, and T-SQL.` },
      { q: `Is the HTML/JS playground isolated safely?`, a: `Yes. Live HTML/CSS/JS previews render inside a sandboxed iframe and HTML previews sanitize untrusted markup.` },
      { q: `Does proprietary source code leave my machine?`, a: `No. Formatting, minifying, and diffing run 100% locally in your browser.` },
    ],
  },
  'dev-ref-generators': {
    formats: () => ['UUID', 'NanoID', 'JWT', 'Cron', 'SemVer', 'JSON'],
    runtime: 'Web Crypto CSPRNG, JWT Base64URL decoder, and SemVer/Cron parsers',
    action: (t) => `handles ${t.toLowerCase()} generation, token inspection, cron schedule explanation, and developer reference lookups`,
    steps: (t) => [
      `Enter a JWT, timestamp, cron expression, or SemVer range into ${t} (or click generate).`,
      `Inspect decoded headers/claims, human-readable schedule breakdowns, or version comparisons.`,
      `Copy generated IDs, tokens, or reference commands with a single click.`,
    ],
    faqs: (t) => [
      { q: `Are UUIDs and NanoIDs generated cryptographically in ${t}?`, a: `Yes. ID generators use Web Crypto crypto.randomUUID() and crypto.getRandomValues() for unbiased randomness.` },
      { q: `Is it safe to paste production JWTs into ${t}?`, a: `Yes. JWT decoding and HS256 signing run strictly in browser memory with zero external requests.` },
      { q: `Can Cron Helper explain non-standard or 5-field expressions?`, a: `Yes. It parses minute, hour, day-of-month, month, and weekday fields into plain-English descriptions and next run times.` },
    ],
  },
  'text-cleaner-extractor': {
    formats: () => ['Plain Text', 'Lines', 'CSV'],
    runtime: 'deterministic JavaScript string and regex pipelines',
    action: (t) => `executes ${t.toLowerCase()} transformations to clean whitespace, sort or deduplicate lines, and extract structured tokens`,
    steps: (t) => [
      `Paste raw text, logs, or lists into ${t} (or load a text file).`,
      `Toggle cleaning, deduplication, sorting, or extraction rules and review live match counts.`,
      `Copy the cleaned output or download it as a plain text file.`,
    ],
    faqs: (t) => [
      { q: `Can ${t} process thousands of lines smoothly?`, a: `Yes. Line sorting, deduplication, and regex extraction run in milliseconds using Set and Array pipelines.` },
      { q: `Does deduplication preserve original line order?`, a: `Yes. Unique-line filtering keeps the first occurrence of each line in its original order.` },
      { q: `Are extracted emails, URLs, or phone numbers sent anywhere?`, a: `No. All extraction and text normalization happen locally in your browser.` },
    ],
  },
  'case-unicode-text': {
    formats: () => ['Plain Text', 'Unicode', 'Identifiers'],
    runtime: 'word-boundary tokenizers and Unicode character maps',
    action: (t) => `converts text into ${t.toLowerCase()} formatting for code identifiers, URL slugs, or styled Unicode glyphs`,
    steps: (t) => [
      `Type or paste words, headings, or identifier names into ${t}.`,
      `Preview camelCase, snake_case, kebab-case, Title Case, or Unicode glyph styles instantly.`,
      `Copy any converted variant with one click.`,
    ],
    faqs: (t) => [
      { q: `How does ${t} split mixed camelCase and snake_case inputs?`, a: `Tokenizers split on spaces, underscores, hyphens, dots, and case transitions before rejoining into the target convention.` },
      { q: `Do styled Unicode fonts work in social bios and posts?`, a: `Yes. Bold, italic, small caps, and bubble styles map standard ASCII letters to Unicode Mathematical Alphanumeric code points.` },
      { q: `Can I convert fancy Unicode text back to plain ASCII?`, a: `Yes. Plain-text normalization reverses styled mathematical code points back to standard characters.` },
    ],
  },
  'word-markdown-suite': {
    formats: () => ['Markdown', 'HTML', 'Plain Text'],
    runtime: 'marked, Turndown, DOMPurify, and jsdiff',
    action: (t) => `provides ${t.toLowerCase()} editing, HTML conversion, word/reading-time metrics, TOC extraction, and text diffing`,
    steps: (t) => [
      `Paste Markdown, HTML, or prose into ${t} (two panes for diff tools).`,
      `Inspect live word/character counts, sanitized HTML preview, or inline diff highlights.`,
      `Copy the converted Markdown/HTML or download the document locally.`,
    ],
    faqs: (t) => [
      { q: `Is rendered Markdown HTML sanitized against XSS?`, a: `Yes. All Markdown-to-HTML previews pass through DOMPurify before rendering.` },
      { q: `How is reading time estimated in ${t}?`, a: `Reading time divides total word count by standard average reading speed (~200–225 WPM) alongside sentence and paragraph metrics.` },
      { q: `Are drafts or diff comparisons uploaded anywhere?`, a: `No. Markdown parsing, Turndown HTML conversion, and diffing run locally in JavaScript.` },
    ],
  },
  'color-suite': {
    formats: () => ['HEX', 'RGB', 'HSL', 'OKLCH', 'CSS'],
    runtime: 'sRGB/HSL/OKLCH color math and WCAG 2.1 luminance contrast',
    action: (t) => `provides ${t.toLowerCase()} color conversions, harmonious palette generation, and WCAG AA/AAA contrast checking`,
    steps: (t) => [
      `Pick a color or enter HEX, RGB, or HSL values into ${t}.`,
      `Inspect converted color spaces, generated harmonies, or foreground/background contrast ratios.`,
      `Copy CSS variables, palette hex codes, or WCAG compliance results.`,
    ],
    faqs: (t) => [
      { q: `How does ${t} verify accessibility contrast?`, a: `It computes relative luminance per WCAG 2.1 and reports exact contrast ratios against AA (4.5:1) and AAA (7:1) thresholds.` },
      { q: `Which color formats are converted automatically?`, a: `Any valid HEX, RGB, or HSL input converts simultaneously to HEX, RGB, HSL, and CSS custom property formats.` },
      { q: `Can I export palettes for CSS or Tailwind?`, a: `Yes. Color palettes copy directly as HEX lists or CSS custom properties.` },
    ],
  },
  'gradient-background': {
    formats: () => ['CSS', 'SVG', 'PNG'],
    runtime: 'live CSS gradient/pattern rendering and Canvas/SVG export',
    action: (t) => `builds customizable ${t.toLowerCase()} backdrops with multi-stop controls and copyable CSS or PNG/SVG export`,
    steps: (t) => [
      `Select colors, stops, angle, pattern density, or noise grain in ${t}.`,
      `Preview the background live at full scale and tweak parameters until balanced.`,
      `Copy production CSS rules or export a high-resolution PNG/SVG tile.`,
    ],
    faqs: (t) => [
      { q: `Can I export both CSS code and raster PNG images from ${t}?`, a: `Yes. Copy clean cross-browser CSS gradients or render the backdrop to a downloadable PNG or SVG.` },
      { q: `Are generated SVG patterns and noise textures tileable?`, a: `Yes. Pattern and noise generators produce repeatable CSS backgrounds and SVG tiles.` },
      { q: `Do I need any design account to use these generators?`, a: `No. Everything renders and exports locally in your browser.` },
    ],
  },
  'css-effects': {
    formats: () => ['CSS', 'HTML'],
    runtime: 'interactive CSS box-shadow, border-radius, and filter synthesis',
    action: (t) => `generates live ${t.toLowerCase()} CSS rules with interactive sliders and instant copyable stylesheets`,
    steps: (t) => [
      `Adjust offset, blur, spread, corner radii, backdrop blur, or border thickness in ${t}.`,
      `Inspect the live component preview on light or dark surfaces.`,
      `Copy the clean, dependency-free CSS snippet directly into your project.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} output vendor-free modern CSS?`, a: `Yes. Generated rules use standard CSS properties ready to paste into any stylesheet or Tailwind arbitrary class.` },
      { q: `Can I layer multiple shadows or asymmetric border radii?`, a: `Yes. Controls support multi-value radii and layered elevation shadows with live preview.` },
      { q: `Are presets included for quick starting points?`, a: `Yes. One-click presets let you start from common UI styles and refine from there.` },
    ],
  },
  'typography-svg-layout': {
    formats: () => ['SVG', 'PNG', 'CSS', 'OTF/TTF/WOFF'],
    runtime: 'opentype.js font parsing, SVG DOM/Canvas rendering, and CSS clamp math',
    action: (t) => `handles ${t.toLowerCase()} workflows for SVG optimization/conversion, font inspection, modular type scales, and fluid CSS layout`,
    steps: (t) => [
      `Drop an SVG/font file or enter base typography/viewport sizes in ${t}.`,
      `Adjust ratio steps, optimization flags, or breakpoint bounds while checking the live preview.`,
      `Copy generated CSS clamp() rules, inspect glyph metrics, or download optimized SVG/PNG assets.`,
    ],
    faqs: (t) => [
      { q: `What font formats can Font Inspector read?`, a: `Powered by opentype.js, it inspects TTF, OTF, and WOFF files locally to show family metadata, metrics, and glyph counts.` },
      { q: `How does ${t} compute fluid CSS clamp() values?`, a: `It interpolates linear slope and intercept across your min and max viewport widths into a valid rem + vw clamp() expression.` },
      { q: `Does SVG to PNG preserve sharp vector edges?`, a: `Yes. Vector paths rasterize onto a scaled Canvas at your chosen pixel width or multiplier.` },
    ],
  },
  'zip-file-tools': {
    formats: () => ['ZIP', 'Binary', 'Any File'],
    runtime: 'JSZip archive engine and FileReader ArrayBuffer inspection',
    action: (t) => `handles ${t.toLowerCase()} tasks for creating, browsing, and inspecting ZIP archives, magic bytes, hex dumps, and file comparisons`,
    steps: (t) => [
      `Drop files, folders, or a .zip archive into ${t}.`,
      `Browse archive contents, inspect hex offsets and magic bytes, or compare file sizes and hashes.`,
      `Extract individual files or download a newly compressed ZIP archive locally.`,
    ],
    faqs: (t) => [
      { q: `How does ${t} detect true file types?`, a: `File type detectors inspect leading magic bytes in the ArrayBuffer rather than trusting filename extensions alone.` },
      { q: `Can I extract a single file from a multi-file ZIP without extracting everything?`, a: `Yes. The ZIP browser lists every entry with compressed/uncompressed sizes and lets you download individual files.` },
      { q: `Are large local archives ever uploaded?`, a: `No. JSZip and ArrayBuffer inspection run strictly in browser memory.` },
    ],
  },
  'unit-converter': {
    formats: () => ['Numeric', 'Metric', 'Imperial', 'SI/IEC'],
    runtime: 'high-precision JavaScript conversion tables',
    action: (t) => `converts measurements accurately across metric, imperial, scientific, and digital ${t.toLowerCase()} units`,
    steps: (t) => [
      `Enter a numeric value in ${t} and pick your source unit.`,
      `Compare simultaneous conversions across all related units or pick a specific target unit.`,
      `Copy any converted value with full precision in one click.`,
    ],
    faqs: (t) => [
      { q: `Does Bytes Converter support both decimal (KB/MB) and binary (KiB/MiB) units?`, a: `Yes. Data size conversions distinguish base-1000 SI prefixes from base-1024 IEC prefixes.` },
      { q: `How accurate are temperature and scientific conversions?`, a: `Conversions apply exact affine and SI definitions without rounding intermediate steps.` },
      { q: `Does ${t} work offline?`, a: `Yes. All conversion factors are bundled locally with zero API lookups.` },
    ],
  },
  'formula-calculator': {
    formats: () => ['Numeric', 'Percent', 'Currency'],
    runtime: 'deterministic client-side mathematical formulas',
    action: (t) => `computes accurate ${t.toLowerCase()} results with live formula breakdowns and instant sensitivity updates`,
    steps: (t) => [
      `Enter your input values into the labeled fields of ${t}.`,
      `Adjust sliders or parameters to see immediate recalculations and intermediate breakdowns.`,
      `Copy the computed summary or export figures directly from your browser.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} update results automatically as I type?`, a: `Yes. Every input change recalculates totals, ratios, or amortization figures immediately.` },
      { q: `Are financial or personal numbers stored on a server?`, a: `No. All calculations execute locally inside your browser tab.` },
      { q: `Can I verify the exact formula used?`, a: `Yes. Calculator outputs display clear breakdowns of intermediate terms alongside the final answer.` },
    ],
  },
  'datetime-clock': {
    formats: () => ['ISO 8601', 'Unix', 'IANA Timezone'],
    runtime: 'Intl.DateTimeFormat and monotonic browser timers',
    action: (t) => `handles ${t.toLowerCase()} calculations across timezones, ISO 8601 strings, date differences, working days, and live timers`,
    steps: (t) => [
      `Pick dates, timezones, or timer durations in ${t}.`,
      `Inspect live converted timestamps, business-day counts, or countdown progress.`,
      `Copy formatted ISO 8601/RFC timestamps or timer logs locally.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} respect Daylight Saving Time across IANA timezones?`, a: `Yes. Timezone converters use the browser's Intl.DateTimeFormat IANA database for accurate DST offsets.` },
      { q: `Can working-day calculators exclude weekends automatically?`, a: `Yes. Date range tools count Monday–Friday business days cleanly across months and years.` },
      { q: `Do timers and stopwatches keep running offline?`, a: `Yes. Timers rely on browser monotonic clocks and work without an internet connection.` },
    ],
  },
  'qr-barcode-random': {
    formats: () => ['PNG', 'SVG', 'QR', 'EAN/UPC'],
    runtime: 'qrcode, jsQR, JsBarcode, and Web Crypto randomness',
    action: (t) => `generates or scans ${t.toLowerCase()} outputs including QR codes, retail barcodes, and unbiased random picks`,
    steps: (t) => [
      `Enter text, Wi-Fi credentials, vCard fields, barcode digits, or random bounds into ${t}.`,
      `Customize size, error correction level, colors, or barcode symbology live.`,
      `Copy the generated value or download crisp SVG and PNG graphics locally.`,
    ],
    faqs: (t) => [
      { q: `Can ${t} export scalable SVG QR codes and barcodes?`, a: `Yes. Both vector SVG and high-DPI PNG downloads are generated directly in your browser.` },
      { q: `Does QR Scanner work without uploading photos?`, a: `Yes. jsQR decodes QR payloads from local image files or Canvas frames entirely client-side.` },
      { q: `Are random draws and dice rolls unbiased?`, a: `Yes. Randomizers use crypto.getRandomValues() rather than weak linear generators.` },
    ],
  },
  'password-secret': {
    formats: () => ['Plain Text', 'Hex', 'Base64', 'PIN'],
    runtime: 'Web Crypto crypto.getRandomValues() CSPRNG',
    action: (t) => `generates cryptographically strong ${t.toLowerCase()} credentials using your browser's hardware-backed CSPRNG`,
    steps: (t) => [
      `Choose length, character sets, word count, or encoding format in ${t}.`,
      `Inspect the calculated entropy bits and strength indicator in real time.`,
      `Copy the generated secret to your clipboard locally with zero network transmission.`,
    ],
    faqs: (t) => [
      { q: `Why is Web Crypto getRandomValues() required for ${t}?`, a: `Unlike Math.random(), crypto.getRandomValues() pulls from your OS entropy pool and avoids modulo bias via rejection sampling.` },
      { q: `Are generated passwords or API secrets ever logged or sent over the network?`, a: `Never. Generation occurs strictly inside browser memory and disappears when you close the tab.` },
      { q: `Can I generate batch secrets or hex/Base64 keys?`, a: `Yes. You can adjust bit lengths and generate multiple cryptographically random tokens at once.` },
    ],
  },
  'crypto-hash-auth': {
    formats: () => ['SHA-256/512', 'AES-GCM', 'TOTP', 'RSA/Ed25519'],
    runtime: 'Web Crypto API (SubtleCrypto) and HMAC-SHA1 TOTP',
    action: (t) => `executes ${t.toLowerCase()} cryptographic operations including hashing, AES-GCM encryption, 2FA TOTP codes, and keypair generation`,
    steps: (t) => [
      `Provide text, a file, a Base32 TOTP secret, or passphrase into ${t}.`,
      `Select the digest algorithm, key size, or encryption/decryption mode.`,
      `Copy the resulting hash, ciphertext, 6-digit TOTP code, or PEM keypair locally.`,
    ],
    faqs: (t) => [
      { q: `What encryption standard does ${t} use for text and files?`, a: `Encryption uses authenticated AES-256-GCM with PBKDF2-SHA256 key derivation and a fresh random salt and IV per operation.` },
      { q: `Do file hashes upload large files to compute SHA-256?`, a: `No. Files are read locally via ArrayBuffer and hashed via SubtleCrypto.digest() in your browser.` },
      { q: `Are generated SSH/RSA private keys ever exposed to a server?`, a: `No. Keypairs are synthesized inside SubtleCrypto in memory and downloaded directly to your device.` },
    ],
  },
  'webaudio-synth': {
    formats: () => ['Web Audio', 'WAV', 'Hz/BPM'],
    runtime: 'Web Audio API oscillators and AudioWorklet/Script nodes',
    action: (t) => `synthesizes accurate ${t.toLowerCase()} audio signals, noise colors, binaural frequencies, or tempo clicks in real time`,
    steps: (t) => [
      `Set frequency in Hz, waveform shape, noise color, or BPM tempo in ${t}.`,
      `Press Play to listen with real-time volume and stereo balance controls.`,
      `Adjust parameters live without latency or external audio downloads.`,
    ],
    faqs: (t) => [
      { q: `How accurate are oscillator frequencies in ${t}?`, a: `Web Audio OscillatorNode runs on your audio hardware clock at 44.1 kHz or 48 kHz for sample-accurate pitch.` },
      { q: `What waveforms and noise types are supported?`, a: `Synthesizers support sine, square, triangle, and sawtooth oscillators plus white, pink, and brown noise.` },
      { q: `Does ${t} work offline?`, a: `Yes. All audio is synthesized mathematically in your browser with zero audio file streaming.` },
    ],
  },
  'audio-processor': {
    formats: () => ['WAV', 'MP3', 'OGG', 'WebM', 'FLAC'],
    runtime: 'Web Audio API AudioBuffer decoding and PCM WAV encoding',
    action: (t) => `performs ${t.toLowerCase()} editing, inspection, normalization, speed/pitch adjustment, and waveform analysis locally`,
    steps: (t) => [
      `Drop an audio or video file into ${t} to decode its PCM waveform in memory.`,
      `Inspect the waveform/spectrogram or dial in trim points, gain, fade, or playback speed.`,
      `Preview the result live and export a clean PCM WAV file without uploading.`,
    ],
    faqs: (t) => [
      { q: `Which audio formats can ${t} open?`, a: `It decodes any format supported by your browser's AudioContext, including MP3, WAV, OGG, AAC/M4A, WebM, and FLAC.` },
      { q: `Can I extract audio tracks from local video files?`, a: `Yes. Dropping an MP4 or WebM video decodes the audio track directly in memory for trimming or WAV export.` },
      { q: `Are recordings or voice memos uploaded to a cloud studio?`, a: `No. Decoding, DSP transforms, and WAV export execute 100% client-side.` },
    ],
  },
  'video-suite': {
    formats: () => ['MP4', 'WebM', 'MOV', 'GIF', 'PNG'],
    runtime: 'HTML5 Video, Canvas 2D frame capture, and MediaRecorder/gifenc',
    action: (t) => `handles ${t.toLowerCase()} tasks including frame extraction, trimming, cropping, resizing, muting, and GIF conversion locally`,
    steps: (t) => [
      `Drop an MP4, WebM, or MOV video into ${t} to load metadata and seekable frames.`,
      `Set trim timestamps, crop region, frame rate, or resolution scaling options.`,
      `Export extracted PNG frames, an animated GIF, or a re-encoded WebM video locally.`,
    ],
    faqs: (t) => [
      { q: `How does ${t} process video without uploading gigabytes to a server?`, a: `It uses native browser video decoding paired with Canvas 2D frame capture, gifenc, and MediaRecorder streams.` },
      { q: `Can I extract individual high-resolution frames as PNGs?`, a: `Yes. Seek to any timestamp or sample interval and save exact video frames as PNG files.` },
      { q: `Is video processing private for sensitive screen recordings?`, a: `Yes. Your video file never leaves your browser tab.` },
    ],
  },
  'media-recorder': {
    formats: () => ['WebM', 'WAV', 'PNG'],
    runtime: 'navigator.mediaDevices and MediaRecorder API',
    action: (t) => `captures ${t.toLowerCase()} streams directly from your screen, webcam, or microphone with local download`,
    steps: (t) => [
      `Grant local browser permission for your screen, camera, or microphone in ${t}.`,
      `Start recording and monitor live duration, audio levels, or video preview.`,
      `Stop recording to preview immediately and save the WebM, WAV, or PNG file to disk.`,
    ],
    faqs: (t) => [
      { q: `Does ${t} stream my screen or camera to any external server?`, a: `No. MediaRecorder buffers chunks strictly inside browser memory until you save the file.` },
      { q: `What file format do screen and webcam recordings export?`, a: `Video captures save as WebM (VP9/VP8 + Opus) and voice captures can export as WebM or WAV.` },
      { q: `Can I pause and retake before saving?`, a: `Yes. You can preview the captured recording locally and discard or download at any time.` },
    ],
  },
};

function buildAnswerSummary(title, description, engineId, slug, mcpTool) {
  const profile = ENGINE_SEO[engineId];
  const formats = profile.formats(slug);
  const formatsText = formats.join(', ');
  const mcpClause = mcpTool ? `, plus direct AI agent access via the ${mcpTool} MCP tool` : '';
  let summary = `${title} is a free online tool that ${profile.action(title)}. It supports ${formatsText} inputs and outputs using ${profile.runtime} with live previews and instant export. All processing runs locally inside your browser tab with zero server uploads, no sign-up, and full offline support${mcpClause}.`;
  // Ensure 60-90 words consistently
  let words = summary.trim().split(/\s+/);
  if (words.length < 60) {
    summary += ' Ideal for fast everyday workflows where privacy, speed, and zero installation matter most.';
    words = summary.trim().split(/\s+/);
  }
  if (words.length > 90) {
    summary = words.slice(0, 88).join(' ').replace(/[.,;:]+$/, '') + '.';
  }
  return { summary, formats };
}

function defaultDescription(slug, title, primaryCategory) {
  if (primaryCategory === 'images') return `${title} directly in your browser using Canvas 2D with zero uploads.`;
  if (primaryCategory === 'pdf') return `${title} locally in your browser. Your PDF documents stay on your device.`;
  if (primaryCategory === 'data') return `${title} offline in your browser with instant preview and export.`;
  if (primaryCategory === 'developer') return `${title} client-side with instant live output and one-click copy.`;
  if (primaryCategory === 'text') return `${title} instantly in your browser with real-time statistics and export.`;
  if (primaryCategory === 'design') return `${title} with live interactive preview and production-ready CSS/SVG export.`;
  if (primaryCategory === 'files') return `${title} locally in your browser without uploading files to any server.`;
  if (primaryCategory === 'utilities') return `${title} with accurate real-time browser calculations and copyable results.`;
  if (primaryCategory === 'business') return `${title} privately in your browser with multi-currency support and PDF export.`;
  if (primaryCategory === 'social') return `${title} tailored for social platforms with live preview and instant export.`;
  if (primaryCategory === 'security') return `${title} locally via Web Crypto API with zero network transmission.`;
  return `${title} directly in your browser using Web Audio and Media APIs.`;
}

const tools = [];
let matchedSearchMeta = 0;
let appliedOverrides = 0;

for (const [slug, ov] of Object.entries(ENGLISH_OVERRIDES)) {
  if (!slugMap.has(slug)) {
    console.error(`Unknown slug in english-overrides.json: ${slug}`);
    process.exit(1);
  }
  const wc = String(ov.answerSummary || '').trim().split(/\s+/).filter(Boolean).length;
  if (wc < 60 || wc > 90) {
    console.error(`english-overrides.json "${slug}" answerSummary must be 60-90 words, got ${wc}`);
    process.exit(1);
  }
  if (!Array.isArray(ov.howToSteps) || ov.howToSteps.length !== 3) {
    console.error(`english-overrides.json "${slug}" howToSteps must have 3 steps`);
    process.exit(1);
  }
  if (!Array.isArray(ov.faqs) || ov.faqs.length !== 3) {
    console.error(`english-overrides.json "${slug}" faqs must have 3 items`);
    process.exit(1);
  }
}

for (const rec of slugMap.values()) {
  const override = ENGLISH_OVERRIDES[rec.slug];
  if (override) appliedOverrides++;
  const captured = findCapturedMeta(rec.slug);
  if (captured) matchedSearchMeta++;
  const title = override?.title || captured?.title || slugToTitle(rec.slug);
  const description = override?.description || captured?.description || defaultDescription(rec.slug, title, rec.primaryCategory);
  const { engineId, preset } = ASSIGNMENTS[rec.slug];
  const inputTypes = inferInputTypes(rec.slug, rec.primaryCategory, engineId);
  const popIdx = MOST_USED_SLUGS.indexOf(rec.slug);
  const popularRank = popIdx >= 0 ? popIdx + 1 : 20 + rec.recommendedRank;

  const sameCatSlugs = (CATEGORY_SLUGS[rec.primaryCategory] || []).filter(
    (s) => s !== rec.slug && !CANONICAL_SLUG_MAP[s]
  );
  const sameEngineCanonical = Array.from(slugMap.values())
    .filter((other) => other.slug !== rec.slug && !CANONICAL_SLUG_MAP[other.slug] && ASSIGNMENTS[other.slug].engineId === engineId)
    .sort((a, b) => Number(b.primaryCategory === rec.primaryCategory) - Number(a.primaryCategory === rec.primaryCategory))
    .map((other) => other.slug)
    .slice(0, 2);

  const relatedSet = new Set(sameEngineCanonical);
  if (sameCatSlugs.length > 0) {
    const fullCatList = (CATEGORY_SLUGS[rec.primaryCategory] || []).filter((s) => !CANONICAL_SLUG_MAP[s]);
    const myIdx = Math.max(0, fullCatList.indexOf(rec.slug));
    for (const offset of [1, 2, -1, -2]) {
      const idx = (myIdx + offset + fullCatList.length) % fullCatList.length;
      const cand = fullCatList[idx];
      if (cand && cand !== rec.slug && relatedSet.size < 4) relatedSet.add(cand);
    }
    for (const s of sameCatSlugs) {
      if (relatedSet.size >= 6) break;
      relatedSet.add(s);
    }
  }
  const relatedSlugs = Array.from(relatedSet).slice(0, 6);

  const mcpTool = MCP_TOOL_BY_SLUG[rec.slug];
  const profile = ENGINE_SEO[engineId];
  const { summary: builtSummary, formats: supportedFormats } = buildAnswerSummary(
    title,
    description,
    engineId,
    rec.slug,
    mcpTool
  );

  const canonicalSlug = CANONICAL_SLUG_MAP[rec.slug] || override?.canonicalSlug;

  const toolObj = {
    slug: rec.slug,
    title,
    description,
    ...(override?.seoTitle ? { seoTitle: override.seoTitle } : {}),
    ...(override?.seoDescription ? { seoDescription: override.seoDescription } : {}),
    ...(canonicalSlug ? { canonicalSlug } : {}),
    answerSummary: override?.answerSummary || builtSummary,
    supportedFormats,
    ...(mcpTool ? { mcpTool } : {}),
    primaryCategory: rec.primaryCategory,
    categories: rec.categories,
    inputTypes,
    popularRank,
    recommendedRank: rec.recommendedRank,
    relatedSlugs,
    engineId,
    preset,
    howToSteps: override?.howToSteps || profile.steps(title),
    faqs: override?.faqs || profile.faqs(title),
    ...(Array.isArray(override?.referenceSections) && override.referenceSections.length > 0
      ? { referenceSections: override.referenceSections }
      : {}),
  };

  tools.push(toolObj);
}

const categoryListingsMap = {};
for (const cat of categoryOrder) {
  categoryListingsMap[cat] = CATEGORY_SLUGS[cat];
}

const output = `// AUTO-GENERATED BY scripts/build-registry.mjs — DO NOT EDIT MANUALLY
import type { CategoryId, ToolDefinition } from '../types/tool';

export const TOOLS: ToolDefinition[] = ${JSON.stringify(tools, null, 2)};

export const CATEGORY_LISTINGS: Record<CategoryId, string[]> = ${JSON.stringify(categoryListingsMap, null, 2)};

export const MOST_USED_SLUGS: string[] = ${JSON.stringify(MOST_USED_SLUGS, null, 2)};

export const FEATURED_RISING_SLUGS: string[] = ${JSON.stringify(FEATURED_RISING_SLUGS, null, 2)};
`;

fs.writeFileSync(OUT_FILE, output, 'utf8');
console.log(`Generated ${tools.length} unique tools (${Object.values(categoryListingsMap).reduce((a, b) => a + b.length, 0)} category listings). Matched ${matchedSearchMeta} captured titles/descriptions; applied ${appliedOverrides} English overrides.`);
