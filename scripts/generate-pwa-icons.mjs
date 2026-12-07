import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'icons');

function resolveRsvgConvert() {
  const candidates = ['/opt/homebrew/bin/rsvg-convert', '/usr/local/bin/rsvg-convert', 'rsvg-convert'];
  for (const bin of candidates) {
    if (bin === 'rsvg-convert' || fs.existsSync(bin)) {
      return bin;
    }
  }
  throw new Error('rsvg-convert binary not found');
}

function buildBrandSvg(maskable = false) {
  if (maskable) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0ea5e9"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#g)"/>
  <g transform="translate(96, 96) scale(10)">
    <rect x="5.5" y="6.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
    <rect x="19" y="6.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
    <rect x="5.5" y="13.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
    <rect x="14.5" y="13.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
    <rect x="5.5" y="20.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
    <rect x="19" y="20.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
  </g>
</svg>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 32 32">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0ea5e9"/>
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="8" fill="url(#g)"/>
  <rect x="5.5" y="6.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
  <rect x="19" y="6.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
  <rect x="5.5" y="13.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
  <rect x="14.5" y="13.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
  <rect x="5.5" y="20.5" width="12" height="5" rx="1.6" fill="#ffffff"/>
  <rect x="19" y="20.5" width="7.5" height="5" rx="1.6" fill="#ffffff" fill-opacity="0.72"/>
</svg>`;
}

function renderPng(rsvgBin, svgText, size, outPath) {
  execFileSync(
    rsvgBin,
    [`--width=${size}`, `--height=${size}`, '--format=png', '--output', outPath],
    {
      input: svgText,
      stdio: ['pipe', 'inherit', 'inherit'],
    }
  );
}

function main() {
  const rsvgBin = resolveRsvgConvert();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const specs = [
    { file: 'icon-192.png', size: 192, maskable: false },
    { file: 'icon-512.png', size: 512, maskable: false },
    { file: 'icon-maskable-512.png', size: 512, maskable: true },
    { file: 'apple-touch-icon.png', size: 180, maskable: true },
  ];

  for (const spec of specs) {
    renderPng(rsvgBin, buildBrandSvg(spec.maskable), spec.size, path.join(OUT_DIR, spec.file));
  }

  console.log(`Generated ${specs.length} PWA PNG icons in public/icons/.`);
}

main();
