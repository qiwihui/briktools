import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'og');
const SEO_CONTENT = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src', 'config', 'seo-content.json'), 'utf8')
);

const CATEGORY_COLORS = {
  images: { hex: '#2563eb', soft: '#dbeafe', count: 99 },
  pdf: { hex: '#ea580c', soft: '#ffedd5', count: 61 },
  data: { hex: '#65a30d', soft: '#ecfccb', count: 38 },
  developer: { hex: '#7c3aed', soft: '#ede9fe', count: 134 },
  text: { hex: '#ca8a04', soft: '#fef9c3', count: 68 },
  design: { hex: '#db2777', soft: '#fce7f3', count: 45 },
  files: { hex: '#059669', soft: '#d1fae5', count: 17 },
  utilities: { hex: '#d97706', soft: '#fef3c7', count: 90 },
  business: { hex: '#a16207', soft: '#fef3c7', count: 32 },
  social: { hex: '#e11d48', soft: '#ffe4e6', count: 33 },
  security: { hex: '#0891b2', soft: '#cffafe', count: 36 },
  media: { hex: '#c026d3', soft: '#fae8ff', count: 41 },
};

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapLines(text, maxChars = 54) {
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
    if (lines.length >= 2) break;
  }
  if (current && lines.length < 2) lines.push(current);
  return lines.slice(0, 2);
}

function buildOgSvg({
  eyebrow,
  title,
  subtitle,
  accentHex,
  accentSoft,
  pillLeft,
  pillRight,
}) {
  const subtitleLines = wrapLines(subtitle, 56);
  const subtitleMarkup = subtitleLines
    .map(
      (line, idx) =>
        `<text x="108" y="${376 + idx * 40}" font-family="Inter, -apple-system, BlinkMacSystemFont, Helvetica Neue, Arial, sans-serif" font-size="28" font-weight="500" fill="#475569">${escXml(line)}</text>`
    )
    .join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#f2f5fa"/>
      <stop offset="55%" stop-color="#e9eff8"/>
      <stop offset="100%" stop-color="${accentSoft}"/>
    </linearGradient>
    <linearGradient id="logoGrad" x1="0" y1="0" x2="56" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${accentHex}"/>
      <stop offset="100%" stop-color="#2563eb"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bgGrad)"/>
  <circle cx="1060" cy="110" r="220" fill="${accentHex}" fill-opacity="0.08"/>
  <circle cx="160" cy="560" r="180" fill="#2563eb" fill-opacity="0.06"/>

  <!-- Main Soft Bento Card -->
  <rect x="64" y="58" width="1072" height="514" rx="28" fill="#ffffff" fill-opacity="0.94" stroke="#cbd5e1" stroke-opacity="0.85" stroke-width="2"/>

  <!-- Top Brand Row -->
  <g transform="translate(108, 106)">
    <rect width="56" height="56" rx="14" fill="url(#logoGrad)"/>
    <g transform="scale(1.75)">
      <rect x="5.5" y="6.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
      <rect x="19" y="6.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
      <rect x="5.5" y="13.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
      <rect x="14.5" y="13.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
      <rect x="5.5" y="20.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
      <rect x="19" y="20.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
    </g>
  </g>

  <text x="182" y="131" font-family="Inter, -apple-system, BlinkMacSystemFont, Helvetica Neue, Arial, sans-serif" font-size="24" font-weight="800" fill="#0f172a">BrikTools</text>
  <text x="182" y="157" font-family="SF Mono, Menlo, Monaco, Consolas, monospace" font-size="16" font-weight="700" fill="${accentHex}">${escXml(eyebrow)}</text>

  <!-- Right Pill -->
  <rect x="820" y="108" width="272" height="44" rx="22" fill="#ecfdf5" stroke="#10b981" stroke-opacity="0.45" stroke-width="1.5"/>
  <circle cx="848" cy="130" r="6" fill="#10b981"/>
  <text x="866" y="136" font-family="SF Mono, Menlo, Monaco, Consolas, monospace" font-size="16" font-weight="700" fill="#047857">${escXml(pillRight)}</text>

  <!-- Title & Subtitle -->
  <text x="108" y="294" font-family="Inter, -apple-system, BlinkMacSystemFont, Helvetica Neue, Arial, sans-serif" font-size="60" font-weight="800" letter-spacing="-1.5" fill="#0f172a">${escXml(title)}</text>
  ${subtitleMarkup}

  <!-- Bottom Meta Footer -->
  <line x1="108" y1="472" x2="1092" y2="472" stroke="#e2e8f0" stroke-width="2"/>
  <rect x="108" y="494" width="330" height="42" rx="12" fill="${accentSoft}" stroke="${accentHex}" stroke-opacity="0.32" stroke-width="1.5"/>
  <text x="128" y="521" font-family="SF Mono, Menlo, Monaco, Consolas, monospace" font-size="17" font-weight="700" fill="${accentHex}">${escXml(pillLeft)}</text>

  <text x="1092" y="521" text-anchor="end" font-family="SF Mono, Menlo, Monaco, Consolas, monospace" font-size="18" font-weight="700" fill="#475569">briktools.com · @qiwihuix</text>
</svg>
`;
}

function resolveRsvgConvert() {
  const candidates = ['/opt/homebrew/bin/rsvg-convert', '/usr/local/bin/rsvg-convert', 'rsvg-convert'];
  for (const bin of candidates) {
    if (bin === 'rsvg-convert' || fs.existsSync(bin)) {
      return bin;
    }
  }
  throw new Error('rsvg-convert binary not found');
}

function renderPng(rsvgBin, svgText, outPath) {
  execFileSync(rsvgBin, ['--width=1200', '--height=630', '--format=png', '--output', outPath], {
    input: svgText,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

function main() {
  const rsvgBin = resolveRsvgConvert();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const enCats = SEO_CONTENT.locales.en.categories;
  const specs = [
    {
      file: 'default.png',
      eyebrow: '100% CLIENT-SIDE · 10 LANGUAGES',
      title: '271 Free Browser Tools',
      subtitle: 'Images, PDFs, Data, Code, Security and Media processed locally without uploads.',
      accentHex: '#2563eb',
      accentSoft: '#dbeafe',
      pillLeft: '12 Categories · Zero Upload',
      pillRight: 'NO SERVER UPLOAD',
    },
    {
      file: 'mcp.png',
      eyebrow: 'MODEL CONTEXT PROTOCOL · AEO',
      title: 'BrikTools MCP Server',
      subtitle: '24 deterministic tools for Claude Desktop, Cursor, ChatGPT and coding agents.',
      accentHex: '#059669',
      accentSoft: '#d1fae5',
      pillLeft: 'npx @qiwihui/briktools-mcp',
      pillRight: 'STDIO + STREAM HTTP',
    },
    ...Object.entries(CATEGORY_COLORS).map(([catId, meta]) => {
      const catInfo = enCats[catId];
      return {
        file: `${catId}.png`,
        eyebrow: `${catInfo.name.toUpperCase()} CATEGORY · ZERO UPLOAD`,
        title: `${catInfo.name} Tools`,
        subtitle: catInfo.description,
        accentHex: meta.hex,
        accentSoft: meta.soft,
        pillLeft: `${meta.count} Browser Utilities`,
        pillRight: '100% LOCAL IN TAB',
      };
    }),
  ];

  for (const spec of specs) {
    const outPath = path.join(OUT_DIR, spec.file);
    const svg = buildOgSvg(spec);
    renderPng(rsvgBin, svg, outPath);
  }

  console.log(`Generated ${specs.length} crisp 1200x630 PNG OG images in public/og/.`);
}

main();
