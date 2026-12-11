import yaml from 'js-yaml';
import {
  canvasToBlob,
  clamp,
  extensionForMime,
  formatBytes,
  loadImageFromBlob,
  stripExtension,
} from '../engines/images/imageUtils';

export type PipelinePresetId =
  | 'web-ready-image-pack'
  | 'clean-text-pipeline'
  | 'dev-json-pipeline';

export interface PipelineStepTrace {
  index: number;
  title: string;
  summary: string;
  durationMs: number;
  toolSlug: string;
}

export interface PipelineKpi {
  label: string;
  value: string;
  accent?: 'default' | 'success';
}

export interface PipelinePresetMeta {
  id: PipelinePresetId;
  title: string;
  subtitle: string;
  steps: Array<{
    title: string;
    description: string;
    toolSlug: string;
  }>;
}

export const PIPELINE_PRESETS: readonly PipelinePresetMeta[] = [
  {
    id: 'web-ready-image-pack',
    title: 'Web-Ready Image Pack',
    subtitle: 'Resize -> Strip EXIF Metadata -> Convert to WebP in one local click',
    steps: [
      {
        title: 'Resize to Web Max Width',
        description: 'Downscales oversized photos while preserving original aspect ratio.',
        toolSlug: 'image-resize',
      },
      {
        title: 'Strip EXIF & GPS Metadata',
        description: 'Clean RGBA pixel re-render drops camera serials, timestamps, and GPS tags.',
        toolSlug: 'remove-metadata',
      },
      {
        title: 'Encode Optimized WebP',
        description: 'Compresses into web-ready WebP without touching a server.',
        toolSlug: 'image-compress',
      },
    ],
  },
  {
    id: 'clean-text-pipeline',
    title: 'Clean Text Pipeline',
    subtitle: 'Strip HTML -> Normalize Whitespace -> Deduplicate Lines -> Word Count',
    steps: [
      {
        title: 'Strip HTML & Decode Entities',
        description: 'Removes tags, scripts, styles, comments, and decodes entities.',
        toolSlug: 'text-cleaner',
      },
      {
        title: 'Normalize Whitespace',
        description: 'Strips BOM/ZWSP, normalizes line endings, and collapses blank runs.',
        toolSlug: 'text-cleaner',
      },
      {
        title: 'Deduplicate Lines',
        description: 'Keeps the first occurrence of every line in original order.',
        toolSlug: 'remove-duplicate-lines',
      },
      {
        title: 'Word & Reading-Time Audit',
        description: 'Computes word count, unique vocabulary, and estimated reading time.',
        toolSlug: 'word-counter',
      },
    ],
  },
  {
    id: 'dev-json-pipeline',
    title: 'Dev JSON Pipeline',
    subtitle: 'Format & Validate -> Deep Sort Keys -> Convert to YAML / CSV / JSON',
    steps: [
      {
        title: 'Parse & Pretty-Format JSON',
        description: 'Validates JSON syntax and builds an inspectable normalized structure.',
        toolSlug: 'json-formatter',
      },
      {
        title: 'Deep Sort Object Keys',
        description: 'Recursively sorts all nested object keys A-Z for deterministic diffs.',
        toolSlug: 'json-formatter',
      },
      {
        title: 'Convert to YAML / CSV / JSON',
        description: 'Serializes the canonical structure into clean YAML, RFC 4180 CSV, or JSON.',
        toolSlug: 'yaml-json',
      },
    ],
  },
];

export function isValidPresetId(value: string | null): value is PipelinePresetId {
  return (
    value === 'web-ready-image-pack' ||
    value === 'clean-text-pipeline' ||
    value === 'dev-json-pipeline'
  );
}

// ============================================================================
// Preset 1: Web-Ready Image Pack
// ============================================================================

export type ImageMaxWidth = 800 | 1200 | 1600 | 2400;

export interface ImagePipelineOptions {
  maxWidth: ImageMaxWidth;
  quality: number;
  allowAnimatedFirstFrame: boolean;
}

export interface ImagePipelineResult {
  outputBlob: Blob;
  outputFilename: string;
  outputMime: string;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  originalBytes: number;
  outputBytes: number;
  reductionPct: number;
  kpis: PipelineKpi[];
  traces: PipelineStepTrace[];
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function skipGifSubBlocks(bytes: Uint8Array, pos: number): number {
  let cursor = pos;
  while (cursor < bytes.length) {
    const size = bytes[cursor++];
    if (size === 0) break;
    cursor += size;
  }
  return cursor;
}

/**
 * Inspect image container headers in memory to detect multi-frame animations.
 */
export function detectAnimatedImage(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12) return false;

  // GIF87a / GIF89a: count image descriptor blocks (0x2C)
  const sig6 = readAscii(bytes, 0, 6);
  if (sig6 === 'GIF87a' || sig6 === 'GIF89a' || mime === 'image/gif') {
    if (bytes.length < 13) return false;
    const packed = bytes[10];
    const hasGct = (packed & 0x80) !== 0;
    const gctSize = hasGct ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
    let pos = 13 + gctSize;
    let frames = 0;

    while (pos < bytes.length) {
      const introducer = bytes[pos++];
      if (introducer === 0x3b) break;
      if (introducer === 0x21) {
        if (pos >= bytes.length) break;
        pos++; // extension label
        pos = skipGifSubBlocks(bytes, pos);
      } else if (introducer === 0x2c) {
        frames++;
        if (frames > 1) return true;
        if (pos + 9 > bytes.length) break;
        const imgPacked = bytes[pos + 8];
        const hasLct = (imgPacked & 0x80) !== 0;
        const lctSize = hasLct ? 3 * (1 << ((imgPacked & 0x07) + 1)) : 0;
        pos += 9 + lctSize;
        if (pos >= bytes.length) break;
        pos++; // LZW minimum code size
        pos = skipGifSubBlocks(bytes, pos);
      } else {
        break;
      }
    }
    return false;
  }

  // Animated WebP: RIFF....WEBP containing ANIM chunk
  if (readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WEBP') {
    let pos = 12;
    while (pos + 8 <= bytes.length) {
      const chunkId = readAscii(bytes, pos, 4);
      const chunkSize =
        bytes[pos + 4] |
        (bytes[pos + 5] << 8) |
        (bytes[pos + 6] << 16) |
        ((bytes[pos + 7] << 24) >>> 0);
      if (chunkId === 'ANIM') return true;
      pos += 8 + chunkSize + (chunkSize & 1);
    }
    return false;
  }

  // APNG: PNG signature + acTL chunk before IDAT
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    let pos = 8;
    while (pos + 8 <= bytes.length) {
      const len =
        ((bytes[pos] << 24) >>> 0) |
        (bytes[pos + 1] << 16) |
        (bytes[pos + 2] << 8) |
        bytes[pos + 3];
      const type = readAscii(bytes, pos + 4, 4);
      if (type === 'acTL') return true;
      if (type === 'IDAT' || type === 'IEND') return false;
      pos += 12 + len;
    }
  }

  return false;
}

/**
 * Generate a local 2200x1400 synthetic PNG banner cleanly inside the browser tab.
 */
export async function generateSampleHeroImage(): Promise<File> {
  const width = 2200;
  const height = 1400;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D Canvas context unavailable in this browser.');
  }

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#eef4ff');
  grad.addColorStop(0.52, '#dbeafe');
  grad.addColorStop(1, '#bfdbfe');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative glow orbs
  ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
  ctx.beginPath();
  ctx.arc(1880, 260, 420, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
  ctx.beginPath();
  ctx.arc(320, 1140, 360, 0, Math.PI * 2);
  ctx.fill();

  // Add subtle pixel texture so PNG compresses realistically (~1-2 MB) while remaining fast
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  let seed = 1337;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const jitter = ((seed >>> 24) & 7) - 3;
    data[i] = clamp(data[i] + jitter, 0, 255);
    data[i + 1] = clamp(data[i + 1] + jitter, 0, 255);
    data[i + 2] = clamp(data[i + 2] + jitter, 0, 255);
  }
  ctx.putImageData(imgData, 0, 0);

  // Foreground Soft Bento card
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(180, 220, 1840, 960, 44);
  ctx.fill();
  ctx.stroke();

  // Brand emblem (BrikTools modular bricks)
  const logoGrad = ctx.createLinearGradient(280, 320, 420, 460);
  logoGrad.addColorStop(0, '#1d4ed8');
  logoGrad.addColorStop(1, '#0ea5e9');
  ctx.fillStyle = logoGrad;
  ctx.beginPath();
  ctx.roundRect(280, 320, 140, 140, 34);
  ctx.fill();

  const scale = 140 / 32;
  const drawBrick = (x: number, y: number, w: number, h: number, alpha: number) => {
    ctx.fillStyle = alpha < 1 ? `rgba(255,255,255,${alpha})` : '#ffffff';
    ctx.beginPath();
    ctx.roundRect(280 + x * scale, 320 + y * scale, w * scale, h * scale, 1.6 * scale);
    ctx.fill();
  };
  drawBrick(5.5, 6.5, 12, 5, 1);
  drawBrick(19, 6.5, 7.5, 5, 0.72);
  drawBrick(5.5, 13.5, 7.5, 5, 0.72);
  drawBrick(14.5, 13.5, 12, 5, 1);
  drawBrick(5.5, 20.5, 12, 5, 1);
  drawBrick(19, 20.5, 7.5, 5, 0.72);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 96px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('BrikTools Image Pipeline', 280, 620);

  ctx.fillStyle = '#475569';
  ctx.font = '500 46px Inter, system-ui, -apple-system, sans-serif';
  ctx.fillText('2200 x 1400 synthetic PNG benchmark · Zero server uploads', 280, 705);

  ctx.fillStyle = '#ecfdf5';
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.beginPath();
  ctx.roundRect(280, 820, 560, 86, 43);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#047857';
  ctx.font = '700 34px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText('100% LOCAL IN BROWSER', 332, 875);

  const blob = await canvasToBlob(canvas, 'image/png', 1);
  return new File([blob], 'hero-banner-sample.png', { type: 'image/png' });
}

export async function runImagePipeline(
  file: File,
  opts: ImagePipelineOptions
): Promise<ImagePipelineResult> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (detectAnimatedImage(bytes, file.type) && !opts.allowAnimatedFirstFrame) {
    throw new Error(
      'Animated image detected. Check "Extract first frame as static image" to flatten and optimize the first frame.'
    );
  }

  const loaded = await loadImageFromBlob(file, file.name);
  const traces: PipelineStepTrace[] = [];

  // Step 1: Resize to Web Max Width (downscale only)
  const t1 = performance.now();
  const scale = loaded.width > opts.maxWidth ? opts.maxWidth / loaded.width : 1;
  const targetWidth = Math.max(1, Math.round(loaded.width * scale));
  const targetHeight = Math.max(1, Math.round(loaded.height * scale));
  const resizedCanvas = document.createElement('canvas');
  resizedCanvas.width = targetWidth;
  resizedCanvas.height = targetHeight;
  const rCtx = resizedCanvas.getContext('2d');
  if (!rCtx) throw new Error('2D Canvas context unavailable.');
  rCtx.imageSmoothingEnabled = true;
  rCtx.imageSmoothingQuality = 'high';
  rCtx.drawImage(loaded.img, 0, 0, targetWidth, targetHeight);
  const d1 = Number((performance.now() - t1).toFixed(1));
  traces.push({
    index: 1,
    title: 'Resize to Web Max Width',
    summary:
      scale < 1
        ? `Resized ${loaded.width}×${loaded.height} -> ${targetWidth}×${targetHeight}`
        : `Kept original ${targetWidth}×${targetHeight} (within ${opts.maxWidth}px max)`,
    durationMs: d1,
    toolSlug: 'image-resize',
  });

  // Step 2: Clean RGBA pixel buffer re-render (strips EXIF / GPS / ICC)
  const t2 = performance.now();
  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = targetWidth;
  cleanCanvas.height = targetHeight;
  const cCtx = cleanCanvas.getContext('2d');
  if (!cCtx) throw new Error('2D Canvas context unavailable.');
  const pixelBuffer = rCtx.getImageData(0, 0, targetWidth, targetHeight);
  cCtx.putImageData(pixelBuffer, 0, 0);
  const d2 = Number((performance.now() - t2).toFixed(1));
  traces.push({
    index: 2,
    title: 'Strip EXIF & GPS Metadata',
    summary: 'Re-rendered clean RGBA pixel buffer (0 EXIF/GPS tags retained)',
    durationMs: d2,
    toolSlug: 'remove-metadata',
  });

  // Step 3: Encode Optimized WebP
  const t3 = performance.now();
  const qualityDecimal = clamp(opts.quality, 10, 100) / 100;
  const outputBlob = await canvasToBlob(cleanCanvas, 'image/webp', qualityDecimal);
  const d3 = Number((performance.now() - t3).toFixed(1));
  const reductionPct =
    file.size > 0 ? Math.round(((outputBlob.size - file.size) / file.size) * 100) : 0;
  const ext = extensionForMime(outputBlob.type || 'image/webp');
  const outputFilename = `${stripExtension(file.name) || 'image'}-web-ready.${ext}`;

  traces.push({
    index: 3,
    title: 'Encode Optimized WebP',
    summary: `${formatBytes(file.size)} -> ${formatBytes(outputBlob.size)} (${reductionPct}%) · ${outputBlob.type || 'image/webp'}`,
    durationMs: d3,
    toolSlug: 'image-compress',
  });

  const kpis: PipelineKpi[] = [
    { label: 'Dimensions', value: `${loaded.width}×${loaded.height} -> ${targetWidth}×${targetHeight}` },
    { label: 'Payload Weight', value: `${formatBytes(file.size)} -> ${formatBytes(outputBlob.size)}` },
    { label: 'Size Reduction', value: `${reductionPct}%`, accent: 'success' },
    { label: 'Uploaded', value: '0 bytes', accent: 'success' },
  ];

  return {
    outputBlob,
    outputFilename,
    outputMime: outputBlob.type || 'image/webp',
    originalWidth: loaded.width,
    originalHeight: loaded.height,
    outputWidth: targetWidth,
    outputHeight: targetHeight,
    originalBytes: file.size,
    outputBytes: outputBlob.size,
    reductionPct,
    kpis,
    traces,
  };
}

// ============================================================================
// Preset 2: Clean Text Pipeline
// ============================================================================

export type TextInputMode = 'auto' | 'plain' | 'html';

export interface TextPipelineOptions {
  inputMode: TextInputMode;
  caseInsensitiveDedup: boolean;
}

export interface TextPipelineResult {
  outputText: string;
  wordCount: number;
  uniqueWordCount: number;
  duplicatesRemoved: number;
  lineCount: number;
  readingTimeLabel: string;
  kpis: PipelineKpi[];
  traces: PipelineStepTrace[];
}

export const DEFAULT_TEXT_SAMPLE = `<article class="post">
  <!-- Draft exported from CMS -->
  <style>.post { color: #111; }</style>
  <h1>Zero-Upload   Browser&nbsp;Pipelines</h1>
  <p>BrikTools runs 100% locally&mdash;files &amp; snippets never leave your tab.</p>
  <p>Drag in raw HTML,   normalize whitespace,   and remove duplicate lines.</p>
  <p>BrikTools runs 100% locally&mdash;files &amp; snippets never leave your tab.</p>
  <ul>
    <li>Fast in-memory Web APIs</li>
    <li>Zero server uploads</li>
    <li>Fast in-memory Web APIs</li>
  </ul>
  <script>console.log("tracking snippet stripped");</script>
</article>`;

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, num) => {
      const cp = parseInt(num, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : _;
    })
    .replace(/&([a-z][a-z0-9]+);/gi, (full, name: string) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? full);
}

export function stripHtmlSafely(raw: string): { text: string; strippedCount: number } {
  let strippedCount = 0;
  let next = raw
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, () => {
      strippedCount += 2;
      return '\n';
    })
    .replace(/<!--[\s\S]*?-->/g, () => {
      strippedCount++;
      return '';
    })
    .replace(/<\/?(?:p|div|section|article|header|footer|aside|main|nav|blockquote|pre|ul|ol|li|h[1-6]|tr|br)\b[^>]*>/gi, () => {
      strippedCount++;
      return '\n';
    })
    .replace(/<\/?[a-zA-Z][^>]*>/g, () => {
      strippedCount++;
      return '';
    });

  next = decodeHtmlEntities(next);
  return { text: next, strippedCount };
}

function looksLikeHtml(raw: string): boolean {
  return /<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^>]*)?>/.test(raw);
}

export function runTextPipeline(
  rawInput: string,
  opts: TextPipelineOptions
): TextPipelineResult {
  const traces: PipelineStepTrace[] = [];

  // Step 1: Strip HTML & Decode Entities
  const t1 = performance.now();
  let stage1Text = rawInput;
  let step1Summary = '';

  if (opts.inputMode === 'plain') {
    step1Summary = 'Plain text mode — preserved < > & characters (0 tags stripped)';
  } else if (opts.inputMode === 'auto' && !looksLikeHtml(rawInput)) {
    step1Summary = 'Auto-detected plain text — skipped HTML tag stripping';
  } else {
    const res = stripHtmlSafely(rawInput);
    stage1Text = res.text;
    step1Summary = `Stripped ${res.strippedCount} HTML tags / comments`;
  }
  traces.push({
    index: 1,
    title: 'Strip HTML & Decode Entities',
    summary: step1Summary,
    durationMs: Number((performance.now() - t1).toFixed(1)),
    toolSlug: 'text-cleaner',
  });

  // Step 2: Normalize Whitespace (strip BOM/ZWSP, preserve ZWJ/ZWNJ, collapse extra spaces)
  const t2 = performance.now();
  const normalizedLines = stage1Text
    .replace(/[\uFEFF\u200B\u00A0]/g, (ch) => (ch === '\u00A0' ? ' ' : ''))
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0);
  traces.push({
    index: 2,
    title: 'Normalize Whitespace',
    summary: `Normalized to ${normalizedLines.length} clean lines`,
    durationMs: Number((performance.now() - t2).toFixed(1)),
    toolSlug: 'text-cleaner',
  });

  // Step 3: Deduplicate Lines
  const t3 = performance.now();
  const seen = new Set<string>();
  const dedupedLines: string[] = [];
  let duplicatesRemoved = 0;
  for (const line of normalizedLines) {
    const key = opts.caseInsensitiveDedup ? line.toLowerCase() : line;
    if (seen.has(key)) {
      duplicatesRemoved++;
    } else {
      seen.add(key);
      dedupedLines.push(line);
    }
  }
  const outputText = dedupedLines.join('\n');
  traces.push({
    index: 3,
    title: 'Deduplicate Lines',
    summary: `Removed ${duplicatesRemoved} duplicate lines`,
    durationMs: Number((performance.now() - t3).toFixed(1)),
    toolSlug: 'remove-duplicate-lines',
  });

  // Step 4: Word & Reading-Time Audit
  const t4 = performance.now();
  const words = outputText.trim() ? outputText.trim().split(/\s+/) : [];
  const wordCount = words.length;
  const uniqueWordCount = new Set(words.map((w) => w.toLowerCase())).size;
  const totalSeconds = Math.round((wordCount / 200) * 60);
  let readingTimeLabel = '~0s';
  if (totalSeconds > 0 && totalSeconds < 60) {
    readingTimeLabel = `~${totalSeconds}s`;
  } else if (totalSeconds >= 60) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    readingTimeLabel = secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`;
  }

  traces.push({
    index: 4,
    title: 'Word & Reading-Time Audit',
    summary: `${wordCount} words (${uniqueWordCount} unique) · ${readingTimeLabel} read`,
    durationMs: Number((performance.now() - t4).toFixed(1)),
    toolSlug: 'word-counter',
  });

  const kpis: PipelineKpi[] = [
    { label: 'Words (unique)', value: `${wordCount} (${uniqueWordCount})` },
    { label: 'Duplicates Removed', value: String(duplicatesRemoved) },
    { label: 'Clean Lines', value: String(dedupedLines.length) },
    { label: 'Reading Time', value: readingTimeLabel, accent: 'success' },
  ];

  return {
    outputText,
    wordCount,
    uniqueWordCount,
    duplicatesRemoved,
    lineCount: dedupedLines.length,
    readingTimeLabel,
    kpis,
    traces,
  };
}

// ============================================================================
// Preset 3: Dev JSON Pipeline
// ============================================================================

export type JsonTargetFormat = 'yaml' | 'csv' | 'json';

export interface JsonPipelineOptions {
  targetFormat: JsonTargetFormat;
}

export interface JsonPipelineResult {
  outputText: string;
  outputFilename: string;
  outputMime: string;
  keysSorted: number;
  outputBytes: number;
  formatLabel: string;
  kpis: PipelineKpi[];
  traces: PipelineStepTrace[];
}

export const DEFAULT_JSON_SAMPLE = JSON.stringify(
  {
    service: 'briktools-edge',
    region: 'global',
    version: '2.0.0',
    privacy: {
      uploads: 0,
      offlinePwa: true,
      mode: 'client-side',
    },
    items: [
      { id: 'img-webp', category: 'images', latencyMs: 14 },
      { id: 'pdf-redact', category: 'pdf', latencyMs: 38 },
      { id: 'aes-gcm', category: 'security', latencyMs: 4 },
    ],
  },
  null,
  2
);

export function deepSortValue(value: unknown): { sorted: unknown; keyCount: number } {
  if (Array.isArray(value)) {
    let totalKeys = 0;
    const mapped = value.map((item) => {
      const res = deepSortValue(item);
      totalKeys += res.keyCount;
      return res.sorted;
    });
    return { sorted: mapped, keyCount: totalKeys };
  }

  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort((a, b) => a.localeCompare(b));
    let totalKeys = keys.length;
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      const res = deepSortValue(record[key]);
      totalKeys += res.keyCount;
      out[key] = res.sorted;
    }
    return { sorted: out, keyCount: totalKeys };
  }

  return { sorted: value, keyCount: 0 };
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str =
    typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toRfc4180Csv(value: unknown): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return '';
    const allObjects = value.every(
      (item) => item !== null && typeof item === 'object' && !Array.isArray(item)
    );
    if (allObjects) {
      const headers: string[] = [];
      const seen = new Set<string>();
      for (const row of value as Record<string, unknown>[]) {
        for (const k of Object.keys(row)) {
          if (!seen.has(k)) {
            seen.add(k);
            headers.push(k);
          }
        }
      }
      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...(value as Record<string, unknown>[]).map((row) =>
          headers.map((h) => escapeCsvCell(row[h])).join(',')
        ),
      ];
      return lines.join('\r\n');
    }
    return ['value', ...value.map(escapeCsvCell)].join('\r\n');
  }

  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const headers = Object.keys(obj);
    if (headers.length === 0) return '';
    return [
      headers.map(escapeCsvCell).join(','),
      headers.map((h) => escapeCsvCell(obj[h])).join(','),
    ].join('\r\n');
  }

  return `value\r\n${escapeCsvCell(value)}`;
}

export function runJsonPipeline(
  rawInput: string,
  opts: JsonPipelineOptions
): JsonPipelineResult {
  const traces: PipelineStepTrace[] = [];

  // Step 1: Parse & Pretty-Format JSON
  const t1 = performance.now();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawInput);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON syntax: ${msg}`);
  }
  const kindLabel = Array.isArray(parsed)
    ? `array (${parsed.length} items)`
    : parsed === null
      ? 'null'
      : typeof parsed;
  traces.push({
    index: 1,
    title: 'Parse & Pretty-Format JSON',
    summary: `Valid JSON parsed (${kindLabel})`,
    durationMs: Number((performance.now() - t1).toFixed(1)),
    toolSlug: 'json-formatter',
  });

  // Step 2: Deep Sort Object Keys
  const t2 = performance.now();
  const { sorted, keyCount } = deepSortValue(parsed);
  traces.push({
    index: 2,
    title: 'Deep Sort Object Keys',
    summary: `Sorted ${keyCount} object keys recursively`,
    durationMs: Number((performance.now() - t2).toFixed(1)),
    toolSlug: 'json-formatter',
  });

  // Step 3: Convert to YAML / CSV / JSON
  const t3 = performance.now();
  let outputText = '';
  let outputFilename = 'briktools-pipeline.yaml';
  let outputMime = 'application/yaml';
  let formatLabel = 'YAML';

  if (opts.targetFormat === 'yaml') {
    outputText = yaml.dump(sorted, { lineWidth: -1, noRefs: true });
    outputFilename = 'briktools-pipeline.yaml';
    outputMime = 'application/yaml';
    formatLabel = 'YAML';
  } else if (opts.targetFormat === 'csv') {
    outputText = toRfc4180Csv(sorted);
    outputFilename = 'briktools-pipeline.csv';
    outputMime = 'text/csv;charset=utf-8';
    formatLabel = 'CSV';
  } else {
    outputText = JSON.stringify(sorted, null, 2);
    outputFilename = 'briktools-pipeline.json';
    outputMime = 'application/json;charset=utf-8';
    formatLabel = 'JSON';
  }

  const outputBytes = new TextEncoder().encode(outputText).length;
  traces.push({
    index: 3,
    title: 'Convert to YAML / CSV / JSON',
    summary: `Generated ${outputBytes} bytes of clean ${formatLabel}`,
    durationMs: Number((performance.now() - t3).toFixed(1)),
    toolSlug: 'yaml-json',
  });

  const kpis: PipelineKpi[] = [
    { label: 'Keys Deep-Sorted', value: String(keyCount) },
    { label: 'Output Format', value: formatLabel },
    { label: 'Output Size (UTF-8)', value: `${outputBytes} bytes` },
    { label: 'Uploaded', value: '0 bytes', accent: 'success' },
  ];

  return {
    outputText,
    outputFilename,
    outputMime,
    keysSorted: keyCount,
    outputBytes,
    formatLabel,
    kpis,
    traces,
  };
}
