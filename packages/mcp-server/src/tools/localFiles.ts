import fs from 'node:fs';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import Papa from 'papaparse';
import { PDFDocument } from 'pdf-lib';
import { z } from 'zod';
import { fail, getToolAnnotations, ok } from '../config.js';

export const LOCAL_FILE_TOOL_NAMES = [
  'image_strip_exif',
  'image_batch_inspect',
  'pdf_merge_local',
  'pdf_extract_pages_local',
  'csv_clean_file',
  'asset_generate_og',
] as const;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const STRIP_PNG_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);
const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);
const STRIPPABLE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png']);
const INSPECTABLE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']);

function insertFilenameSuffix(filePath: string, suffix: string, newExt?: string): string {
  const parsed = path.parse(filePath);
  const ext = newExt ?? parsed.ext;
  return path.join(parsed.dir, `${parsed.name}${suffix}${ext}`);
}

function ensureReadableFile(filePath: string): string {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Input file not found: ${filePath}`);
  }
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    throw new Error(`Expected a file, got directory or special file: ${filePath}`);
  }
  return resolved;
}

function assertWritableOutput(
  targetPath: string,
  overwrite: boolean,
  protectedInputPaths: string[] = []
): string {
  const resolvedTarget = path.resolve(targetPath);
  const protectedSet = new Set(protectedInputPaths.map((p) => path.resolve(p)));
  if (!overwrite && protectedSet.has(resolvedTarget)) {
    throw new Error(
      `Refusing to overwrite input file "${targetPath}". Pass overwrite: true or choose a different outputPath.`
    );
  }
  if (!overwrite && fs.existsSync(resolvedTarget)) {
    throw new Error(
      `Output file already exists: "${targetPath}". Pass overwrite: true or choose a different outputPath.`
    );
  }
  return resolvedTarget;
}

function writeFileEnsuringDir(filePath: string, data: Uint8Array | string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, data);
}

function collectFiles(
  targetPath: string,
  allowedExts: Set<string>,
  recursive: boolean,
  skipSuffix?: string
): { isDirectory: boolean; baseDir: string; files: string[] } {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Path not found: ${targetPath}`);
  }
  const stat = fs.statSync(resolved);
  if (stat.isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    if (!allowedExts.has(ext)) {
      throw new Error(`Unsupported file extension "${ext || '(none)'}" for ${targetPath}`);
    }
    return { isDirectory: false, baseDir: path.dirname(resolved), files: [resolved] };
  }
  if (!stat.isDirectory()) {
    throw new Error(`Path is neither a file nor a directory: ${targetPath}`);
  }

  const collected: string[] = [];
  function walk(dir: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (recursive) walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!allowedExts.has(ext)) continue;
        if (skipSuffix && path.parse(entry.name).name.endsWith(skipSuffix)) continue;
        collected.push(fullPath);
      }
    }
  }
  walk(resolved);
  return { isDirectory: true, baseDir: resolved, files: collected };
}

function isJpeg(buf: Buffer): boolean {
  return buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8;
}

function isPng(buf: Buffer): boolean {
  return buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE);
}

function findNextJpegMarkerOffset(buf: Buffer, scanStart: number): number {
  let pos = scanStart;
  while (pos < buf.length) {
    if (buf[pos] !== 0xff) {
      pos++;
      continue;
    }
    if (pos + 1 >= buf.length) return buf.length;
    const next = buf[pos + 1];
    if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
      pos += 2;
      continue;
    }
    if (next === 0xff) {
      pos++;
      continue;
    }
    return pos;
  }
  return buf.length;
}

export function stripJpegMetadata(buf: Buffer): { output: Buffer; removed: string[] } {
  if (!isJpeg(buf)) {
    throw new Error('Invalid JPEG header (missing SOI marker).');
  }
  const chunks: Buffer[] = [Buffer.from([0xff, 0xd8])];
  const removed: string[] = [];
  let pos = 2;

  while (pos < buf.length) {
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    if (pos >= buf.length) break;

    const marker = buf[pos++];
    if (marker === 0xd9) {
      chunks.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(Buffer.from([0xff, marker]));
      continue;
    }

    if (pos + 2 > buf.length) {
      throw new Error(`Truncated JPEG segment length at offset ${pos}.`);
    }
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) {
      throw new Error(`Invalid JPEG segment length ${segLen} at offset ${pos}.`);
    }

    if (marker === 0xda) {
      const nextMarkerPos = findNextJpegMarkerOffset(buf, pos + segLen);
      chunks.push(Buffer.from([0xff, marker]), buf.subarray(pos, nextMarkerPos));
      pos = nextMarkerPos;
      continue;
    }

    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) {
      removed.push(marker === 0xfe ? 'COM' : `APP${marker - 0xe0}`);
    } else {
      chunks.push(Buffer.from([0xff, marker]), buf.subarray(pos, pos + segLen));
    }
    pos += segLen;
  }

  return { output: Buffer.concat(chunks), removed };
}

export function stripPngMetadata(buf: Buffer): { output: Buffer; removed: string[] } {
  if (!isPng(buf)) {
    throw new Error('Invalid PNG signature.');
  }
  const chunks: Buffer[] = [buf.subarray(0, 8)];
  const removed: string[] = [];
  let pos = 8;

  while (pos + 12 <= buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (length > buf.length - pos - 12) {
      throw new Error(`Truncated PNG chunk "${type}" at offset ${pos}.`);
    }
    const totalLen = 12 + length;

    if (STRIP_PNG_CHUNKS.has(type)) {
      removed.push(type);
    } else {
      chunks.push(buf.subarray(pos, pos + totalLen));
    }

    pos += totalLen;
    if (type === 'IEND') break;
  }

  return { output: Buffer.concat(chunks), removed };
}

interface ImageInspectResult {
  format: 'png' | 'jpeg' | 'webp' | 'gif' | 'svg';
  width: number | null;
  height: number | null;
  bytes: number;
  metadataChunks: string[];
  hasMetadata: boolean;
}

function inspectJpeg(buf: Buffer): ImageInspectResult {
  let width: number | null = null;
  let height: number | null = null;
  const metadataChunks: string[] = [];
  let pos = 2;

  while (pos < buf.length) {
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    if (pos >= buf.length) break;
    const marker = buf[pos++];
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (pos + 2 > buf.length) break;
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) break;

    if (marker === 0xda) {
      pos = findNextJpegMarkerOffset(buf, pos + segLen);
      continue;
    }

    if (SOF_MARKERS.has(marker) && segLen >= 7 && width === null) {
      height = buf.readUInt16BE(pos + 3);
      width = buf.readUInt16BE(pos + 5);
    } else if (marker >= 0xe1 && marker <= 0xef) {
      metadataChunks.push(`APP${marker - 0xe0}`);
    } else if (marker === 0xfe) {
      metadataChunks.push('COM');
    }
    pos += segLen;
  }

  return {
    format: 'jpeg',
    width,
    height,
    bytes: buf.length,
    metadataChunks,
    hasMetadata: metadataChunks.length > 0,
  };
}

function inspectPng(buf: Buffer): ImageInspectResult {
  let width: number | null = null;
  let height: number | null = null;
  const metadataChunks: string[] = [];
  let pos = 8;

  while (pos + 12 <= buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (length > buf.length - pos - 12) break;
    if (type === 'IHDR' && length >= 8) {
      width = buf.readUInt32BE(pos + 8);
      height = buf.readUInt32BE(pos + 12);
    } else if (STRIP_PNG_CHUNKS.has(type)) {
      metadataChunks.push(type);
    }
    pos += 12 + length;
    if (type === 'IEND') break;
  }

  return {
    format: 'png',
    width,
    height,
    bytes: buf.length,
    metadataChunks,
    hasMetadata: metadataChunks.length > 0,
  };
}

function inspectWebp(buf: Buffer): ImageInspectResult {
  let width: number | null = null;
  let height: number | null = null;
  const metadataChunks: string[] = [];
  let pos = 12;

  while (pos + 8 <= buf.length) {
    const fourCC = buf.subarray(pos, pos + 4).toString('ascii');
    const chunkSize = buf.readUInt32LE(pos + 4);
    const dataOffset = pos + 8;
    if (chunkSize > buf.length - dataOffset) break;

    if (fourCC === 'VP8X' && chunkSize >= 10 && width === null) {
      width = (buf[dataOffset + 4] | (buf[dataOffset + 5] << 8) | (buf[dataOffset + 6] << 16)) + 1;
      height = (buf[dataOffset + 7] | (buf[dataOffset + 8] << 8) | (buf[dataOffset + 9] << 16)) + 1;
    } else if (fourCC === 'VP8 ' && chunkSize >= 10 && width === null) {
      if (buf[dataOffset + 3] === 0x9d && buf[dataOffset + 4] === 0x01 && buf[dataOffset + 5] === 0x2a) {
        width = buf.readUInt16LE(dataOffset + 6) & 0x3fff;
        height = buf.readUInt16LE(dataOffset + 8) & 0x3fff;
      }
    } else if (fourCC === 'VP8L' && chunkSize >= 5 && width === null) {
      if (buf[dataOffset] === 0x2f) {
        const bits = buf.readUInt32LE(dataOffset + 1);
        width = (bits & 0x3fff) + 1;
        height = ((bits >> 14) & 0x3fff) + 1;
      }
    } else if (fourCC === 'EXIF' || fourCC === 'XMP ') {
      metadataChunks.push(fourCC.trim());
    }

    pos = dataOffset + chunkSize + (chunkSize % 2);
  }

  return {
    format: 'webp',
    width,
    height,
    bytes: buf.length,
    metadataChunks,
    hasMetadata: metadataChunks.length > 0,
  };
}

function inspectGif(buf: Buffer): ImageInspectResult {
  const width = buf.length >= 10 ? buf.readUInt16LE(6) : null;
  const height = buf.length >= 10 ? buf.readUInt16LE(8) : null;
  return {
    format: 'gif',
    width,
    height,
    bytes: buf.length,
    metadataChunks: [],
    hasMetadata: false,
  };
}

function parseSvgNumericAttr(tag: string, attrName: string): number | null {
  const match = tag.match(new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']+)["']`, 'i'));
  if (!match) return null;
  const raw = match[1].trim();
  if (raw.endsWith('%')) return null;
  const numMatch = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:px)?$/i);
  return numMatch ? Math.round(Number(numMatch[1])) : null;
}

function inspectSvg(buf: Buffer): ImageInspectResult {
  const text = buf.toString('utf8');
  const svgTagMatch = text.match(/<svg\b[^>]*>/i);
  if (!svgTagMatch) {
    throw new Error('Invalid SVG file (missing <svg> root element).');
  }
  const svgTag = svgTagMatch[0];
  let width = parseSvgNumericAttr(svgTag, 'width');
  let height = parseSvgNumericAttr(svgTag, 'height');

  if (width === null || height === null) {
    const vbMatch = svgTag.match(/\bviewBox\s*=\s*["']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)\s*["']/i);
    if (vbMatch) {
      if (width === null) width = Math.round(Number(vbMatch[1]));
      if (height === null) height = Math.round(Number(vbMatch[2]));
    }
  }

  const metadataChunks: string[] = [];
  if (/<metadata\b/i.test(text)) {
    metadataChunks.push('metadata');
  }

  return {
    format: 'svg',
    width,
    height,
    bytes: buf.length,
    metadataChunks,
    hasMetadata: metadataChunks.length > 0,
  };
}

function inspectImageBuffer(buf: Buffer, filePath: string): ImageInspectResult {
  if (isPng(buf)) return inspectPng(buf);
  if (isJpeg(buf)) return inspectJpeg(buf);
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return inspectWebp(buf);
  }
  const gifHeader = buf.length >= 6 ? buf.subarray(0, 6).toString('ascii') : '';
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
    return inspectGif(buf);
  }
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.svg' || /<svg\b/i.test(buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8'))) {
    return inspectSvg(buf);
  }
  throw new Error(`Unrecognized or unsupported image format: ${filePath}`);
}

export function parsePageRanges(pageRanges: string | undefined, pageCount: number): number[] {
  if (!pageRanges || !pageRanges.trim()) {
    return Array.from({ length: pageCount }, (_, i) => i);
  }
  const indices: number[] = [];
  const parts = pageRanges.split(',').map((p) => p.trim());
  for (const part of parts) {
    if (!part) {
      throw new Error(`Invalid empty segment in pageRanges "${pageRanges}".`);
    }
    const single = part.match(/^(\d+)$/);
    if (single) {
      const page = Number(single[1]);
      if (page < 1 || page > pageCount) {
        throw new Error(`Page ${page} out of range (1..${pageCount}).`);
      }
      indices.push(page - 1);
      continue;
    }
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end > pageCount || start > end) {
        throw new Error(`Page range "${part}" out of range (1..${pageCount}).`);
      }
      for (let p = start; p <= end; p++) {
        indices.push(p - 1);
      }
      continue;
    }
    throw new Error(`Invalid pageRanges token "${part}". Use 1-based numbers or ranges like "1-2,4".`);
  }
  return indices;
}

function clearPdfMetadata(doc: PDFDocument): void {
  doc.setTitle('');
  doc.setAuthor('');
  doc.setSubject('');
  doc.setKeywords([]);
  doc.setCreator('');
  doc.setProducer('');
  doc.setLanguage('');
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
}

function tokenizeHeader(raw: string): string[] {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

function normalizeHeaderName(raw: string, mode: 'snake_case' | 'camelCase' | 'keep', fallbackIdx: number): string {
  const trimmed = raw.trim();
  if (mode === 'keep') {
    return trimmed || `col_${fallbackIdx + 1}`;
  }
  const words = tokenizeHeader(trimmed);
  if (words.length === 0) return `col_${fallbackIdx + 1}`;
  if (mode === 'snake_case') {
    return words.join('_');
  }
  return words.map((w, idx) => (idx === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1))).join('');
}

function makeUniqueHeaders(
  rawHeaders: string[],
  mode: 'snake_case' | 'camelCase' | 'keep'
): { normalized: string[]; originalToNormalized: Map<string, string> } {
  const counts = new Map<string, number>();
  const normalized: string[] = [];
  const originalToNormalized = new Map<string, string>();

  rawHeaders.forEach((raw, idx) => {
    const trimmed = raw.trim();
    const base = normalizeHeaderName(trimmed, mode, idx);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    const unique = seen === 0 ? base : `${base}_${seen + 1}`;
    normalized.push(unique);
    if (trimmed && !originalToNormalized.has(trimmed)) {
      originalToNormalized.set(trimmed, unique);
    }
  });

  return { normalized, originalToNormalized };
}

function sqlEscapeLiteral(value: string): string {
  if (value === '') return 'NULL';
  if (/^-?\d+(\.\d+)?$/.test(value)) return value;
  if (value.toLowerCase() === 'true' || value.toLowerCase() === 'false') return value.toUpperCase();
  return `'${value.replace(/'/g, "''")}'`;
}

function escapeXml(value: string): string {
  return value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) break;
      }
      current = word.length > maxCharsPerLine ? `${word.slice(0, maxCharsPerLine - 1)}…` : word;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

interface OgThemePalette {
  bg: string;
  panel: string;
  border: string;
  accent: string;
  accentText: string;
  badgeBg: string;
  badgeText: string;
  titleColor: string;
  subtitleColor: string;
  footerColor: string;
  gridColor?: string;
}

const OG_THEMES: Record<'light' | 'dark' | 'blueprint', OgThemePalette> = {
  light: {
    bg: '#f8fafc',
    panel: '#ffffff',
    border: '#cbd5e1',
    accent: '#2563eb',
    accentText: '#ffffff',
    badgeBg: '#dbeafe',
    badgeText: '#1e40af',
    titleColor: '#0f172a',
    subtitleColor: '#475569',
    footerColor: '#64748b',
  },
  dark: {
    bg: '#09090b',
    panel: '#18181b',
    border: '#27272a',
    accent: '#38bdf8',
    accentText: '#09090b',
    badgeBg: '#1e293b',
    badgeText: '#7dd3fc',
    titleColor: '#fafafa',
    subtitleColor: '#a1a1aa',
    footerColor: '#71717a',
  },
  blueprint: {
    bg: '#0c2340',
    panel: '#102e52',
    border: '#1e4976',
    accent: '#38bdf8',
    accentText: '#0c2340',
    badgeBg: '#163d6b',
    badgeText: '#bae6fd',
    titleColor: '#f0f9ff',
    subtitleColor: '#bae6fd',
    footerColor: '#7dd3fc',
    gridColor: '#1a3f6b',
  },
};

export function renderOgSvg(options: {
  title: string;
  subtitle?: string;
  badge?: string;
  footer?: string;
  theme: 'light' | 'dark' | 'blueprint';
}): string {
  const palette = OG_THEMES[options.theme];
  const titleLines = wrapTextLines(options.title, 26, 3);
  const subtitleLines = options.subtitle ? wrapTextLines(options.subtitle, 54, 2) : [];

  const badgeText = options.badge?.trim() || '';
  const badgeWidth = badgeText ? Math.min(460, Math.max(120, badgeText.length * 13 + 44)) : 0;

  const titleStartY = badgeText ? 235 : 195;
  const titleLineHeight = 76;
  const subtitleStartY = titleStartY + titleLines.length * titleLineHeight + 28;

  const parts: string[] = [
    `<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(options.title)}">`,
    `  <defs>`,
    ...(palette.gridColor
      ? [
          `    <pattern id="og-grid" width="40" height="40" patternUnits="userSpaceOnUse">`,
          `      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="${palette.gridColor}" stroke-width="1"/>`,
          `    </pattern>`,
        ]
      : []),
    `  </defs>`,
    `  <rect width="1200" height="630" fill="${palette.bg}"/>`,
    ...(palette.gridColor ? [`  <rect width="1200" height="630" fill="url(#og-grid)"/>`] : []),
    `  <rect x="48" y="48" width="1104" height="534" rx="24" fill="${palette.panel}" stroke="${palette.border}" stroke-width="2"/>`,
    `  <rect x="48" y="48" width="1104" height="10" rx="5" fill="${palette.accent}"/>`,
  ];

  if (badgeText) {
    parts.push(
      `  <rect x="96" y="108" width="${badgeWidth}" height="44" rx="22" fill="${palette.badgeBg}" stroke="${palette.border}" stroke-width="1"/>`,
      `  <text x="118" y="137" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="22" font-weight="600" fill="${palette.badgeText}">${escapeXml(badgeText)}</text>`
    );
  }

  titleLines.forEach((line, idx) => {
    const y = titleStartY + idx * titleLineHeight;
    parts.push(
      `  <text x="96" y="${y}" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="60" font-weight="700" letter-spacing="-0.02em" fill="${palette.titleColor}">${escapeXml(line)}</text>`
    );
  });

  subtitleLines.forEach((line, idx) => {
    const y = subtitleStartY + idx * 40;
    parts.push(
      `  <text x="96" y="${y}" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="28" font-weight="400" fill="${palette.subtitleColor}">${escapeXml(line)}</text>`
    );
  });

  if (options.footer?.trim()) {
    parts.push(
      `  <line x1="96" y1="508" x2="1104" y2="508" stroke="${palette.border}" stroke-width="1"/>`,
      `  <text x="96" y="546" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="22" font-weight="500" fill="${palette.footerColor}">${escapeXml(options.footer.trim())}</text>`
    );
  }

  parts.push(`</svg>`, '');
  return parts.join('\n');
}

export function registerLocalFileTools(server: McpServer): void {
  server.registerTool(
    'image_strip_exif',
    {
      title: 'Strip Image EXIF & Metadata',
      description:
        'Losslessly strip JPEG APP1-APP15 and COM segments and PNG tEXt, zTXt, iTXt, eXIf, and tIME chunks from a local image file or directory. Writes sidecar ".stripped" files or outputPath unless overwrite: true.',
      inputSchema: {
        inputPath: z.string().describe('Path to a local JPEG/PNG file or directory.'),
        outputPath: z
          .string()
          .optional()
          .describe('Optional output file path (single file) or output directory (directory input).'),
        recursive: z.boolean().default(false).describe('Recurse into subdirectories when inputPath is a directory.'),
        overwrite: z
          .boolean()
          .default(false)
          .describe('Overwrite input files in-place (or existing outputPath). Defaults to false.'),
      },
      annotations: getToolAnnotations('image_strip_exif'),
    },
    async ({ inputPath, outputPath, recursive, overwrite }) => {
      try {
        const { isDirectory, baseDir, files } = collectFiles(
          inputPath,
          STRIPPABLE_IMAGE_EXTS,
          recursive,
          !overwrite && !outputPath ? '.stripped' : undefined
        );
        if (files.length === 0) {
          return fail(`No JPEG or PNG files found at: ${inputPath}`);
        }

        if (isDirectory && outputPath && fs.existsSync(outputPath) && fs.statSync(outputPath).isFile()) {
          return fail(`outputPath "${outputPath}" is an existing file, expected a directory for directory input.`);
        }

        const plan = files.map((srcPath) => {
          let destPath: string;
          if (isDirectory) {
            if (outputPath) {
              const rel = path.relative(baseDir, srcPath);
              destPath = path.resolve(outputPath, rel);
            } else if (overwrite) {
              destPath = srcPath;
            } else {
              destPath = insertFilenameSuffix(srcPath, '.stripped');
            }
          } else if (outputPath) {
            destPath = path.resolve(outputPath);
          } else if (overwrite) {
            destPath = srcPath;
          } else {
            destPath = insertFilenameSuffix(srcPath, '.stripped');
          }

          assertWritableOutput(destPath, overwrite, overwrite ? [] : [srcPath]);
          return { srcPath, destPath };
        });

        let totalBytesBefore = 0;
        let totalBytesAfter = 0;
        let filesModified = 0;
        const results = plan.map(({ srcPath, destPath }) => {
          const inputBuf = fs.readFileSync(srcPath);
          const format = isJpeg(inputBuf) ? 'jpeg' : isPng(inputBuf) ? 'png' : null;
          if (!format) {
            throw new Error(`Unsupported or corrupt JPEG/PNG file: ${srcPath}`);
          }
          const stripped = format === 'jpeg' ? stripJpegMetadata(inputBuf) : stripPngMetadata(inputBuf);
          writeFileEnsuringDir(destPath, stripped.output);

          totalBytesBefore += inputBuf.length;
          totalBytesAfter += stripped.output.length;
          if (stripped.removed.length > 0) filesModified++;

          return {
            inputPath: srcPath,
            outputPath: destPath,
            format,
            bytesBefore: inputBuf.length,
            bytesAfter: stripped.output.length,
            bytesSaved: inputBuf.length - stripped.output.length,
            removedSegments: stripped.removed,
            modified: stripped.removed.length > 0,
          };
        });

        return ok({
          filesProcessed: results.length,
          filesModified,
          totalBytesBefore,
          totalBytesAfter,
          totalBytesSaved: totalBytesBefore - totalBytesAfter,
          files: results,
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to strip image metadata.');
      }
    }
  );

  server.registerTool(
    'image_batch_inspect',
    {
      title: 'Batch Inspect Local Images',
      description:
        'Inspect local PNG, JPEG, WebP, GIF, and SVG files or directories for dimensions, format, byte size, EXIF/text metadata chunks, and optional maxWidth/maxBytes threshold violations.',
      inputSchema: {
        inputPath: z.string().describe('Path to a local image file or directory.'),
        recursive: z.boolean().default(true).describe('Recurse into subdirectories when inputPath is a directory.'),
        maxWidth: z.number().int().positive().optional().describe('Flag images whose width exceeds maxWidth pixels.'),
        maxBytes: z.number().int().positive().optional().describe('Flag images whose size exceeds maxBytes bytes.'),
      },
      annotations: getToolAnnotations('image_batch_inspect'),
    },
    async ({ inputPath, recursive, maxWidth, maxBytes }) => {
      try {
        const { files } = collectFiles(inputPath, INSPECTABLE_IMAGE_EXTS, recursive);
        if (files.length === 0) {
          return fail(`No supported image files found at: ${inputPath}`);
        }

        let totalBytes = 0;
        let metadataFilesCount = 0;
        const inspected = files.map((filePath) => {
          const buf = fs.readFileSync(filePath);
          const info = inspectImageBuffer(buf, filePath);
          totalBytes += info.bytes;
          if (info.hasMetadata) metadataFilesCount++;

          const exceedsMaxWidth = maxWidth !== undefined && info.width !== null && info.width > maxWidth;
          const exceedsMaxBytes = maxBytes !== undefined && info.bytes > maxBytes;
          const reasons: string[] = [];
          if (exceedsMaxWidth) reasons.push(`width ${info.width}px > maxWidth ${maxWidth}px`);
          if (exceedsMaxBytes) reasons.push(`bytes ${info.bytes} > maxBytes ${maxBytes}`);

          return {
            path: filePath,
            ...info,
            exceedsMaxWidth,
            exceedsMaxBytes,
            flagged: reasons.length > 0,
            reasons,
          };
        });

        const flaggedFiles = inspected.filter((item) => item.flagged);
        return ok({
          totalFiles: inspected.length,
          totalBytes,
          metadataFilesCount,
          flaggedCount: flaggedFiles.length,
          flaggedFiles,
          files: inspected,
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to inspect local images.');
      }
    }
  );

  server.registerTool(
    'pdf_merge_local',
    {
      title: 'Merge Local PDFs',
      description:
        'Merge 2 or more local PDF files with optional per-input 1-based pageRanges (e.g. "1-2,4") and optional metadata stripping, writing the merged PDF to outputPath.',
      inputSchema: {
        inputs: z
          .array(
            z.object({
              path: z.string().describe('Path to an input PDF file.'),
              pageRanges: z
                .string()
                .optional()
                .describe('Optional 1-based page ranges for this input, e.g. "1-2,4".'),
            })
          )
          .min(2)
          .describe('Ordered list of 2 or more input PDFs to merge.'),
        outputPath: z.string().describe('Destination path for the merged PDF.'),
        stripMetadata: z
          .boolean()
          .default(false)
          .describe('Clear document metadata fields (Title, Author, Creator, Producer, dates) on the merged PDF.'),
        overwrite: z.boolean().default(false).describe('Allow overwriting an existing outputPath.'),
      },
      annotations: getToolAnnotations('pdf_merge_local'),
    },
    async ({ inputs, outputPath, stripMetadata, overwrite }) => {
      try {
        const resolvedInputs = inputs.map((item) => ({
          path: ensureReadableFile(item.path),
          pageRanges: item.pageRanges,
        }));
        const targetPath = assertWritableOutput(
          outputPath,
          overwrite,
          resolvedInputs.map((i) => i.path)
        );

        const mergedDoc = await PDFDocument.create();
        const inputSummaries: Array<{ path: string; sourcePages: number; includedPages: number[] }> = [];

        for (const item of resolvedInputs) {
          const srcBytes = fs.readFileSync(item.path);
          const srcDoc = await PDFDocument.load(srcBytes);
          const sourcePages = srcDoc.getPageCount();
          const indices = parsePageRanges(item.pageRanges, sourcePages);
          const copiedPages = await mergedDoc.copyPages(srcDoc, indices);
          for (const page of copiedPages) {
            mergedDoc.addPage(page);
          }
          inputSummaries.push({
            path: item.path,
            sourcePages,
            includedPages: indices.map((i) => i + 1),
          });
        }

        if (stripMetadata) {
          clearPdfMetadata(mergedDoc);
        }

        const outBytes = await mergedDoc.save();
        writeFileEnsuringDir(targetPath, outBytes);

        return ok({
          outputPath: targetPath,
          inputCount: resolvedInputs.length,
          totalPages: mergedDoc.getPageCount(),
          bytes: outBytes.length,
          stripMetadata,
          inputs: inputSummaries,
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to merge PDF files.');
      }
    }
  );

  server.registerTool(
    'pdf_extract_pages_local',
    {
      title: 'Inspect & Extract Local PDF Pages',
      description:
        'Inspect a local PDF (page count, page dimensions, title/metadata) and optionally extract selected 1-based pageRanges (with optional stripMetadata) to outputPath or a ".extracted.pdf" sidecar.',
      inputSchema: {
        inputPath: z.string().describe('Path to the local PDF file.'),
        pageRanges: z
          .string()
          .optional()
          .describe('Optional 1-based page ranges to extract, e.g. "1-2,4". Omit to inspect only unless outputPath is provided.'),
        outputPath: z
          .string()
          .optional()
          .describe('Optional output PDF path. When omitted and pageRanges is set, writes to "<name>.extracted.pdf".'),
        stripMetadata: z.boolean().default(false).describe('Strip PDF metadata on the extracted output PDF.'),
        overwrite: z.boolean().default(false).describe('Allow overwriting an existing outputPath.'),
      },
      annotations: getToolAnnotations('pdf_extract_pages_local'),
    },
    async ({ inputPath, pageRanges, outputPath, stripMetadata, overwrite }) => {
      try {
        const resolvedInput = ensureReadableFile(inputPath);
        const srcBytes = fs.readFileSync(resolvedInput);
        const srcDoc = await PDFDocument.load(srcBytes, { updateMetadata: false });
        const pageCount = srcDoc.getPageCount();
        const pages = srcDoc.getPages().map((page, idx) => {
          const size = page.getSize();
          return {
            pageNumber: idx + 1,
            width: Number(size.width.toFixed(2)),
            height: Number(size.height.toFixed(2)),
          };
        });

        const inspection = {
          inputPath: resolvedInput,
          bytes: srcBytes.length,
          pageCount,
          title: srcDoc.getTitle() ?? null,
          author: srcDoc.getAuthor() ?? null,
          subject: srcDoc.getSubject() ?? null,
          creator: srcDoc.getCreator() ?? null,
          producer: srcDoc.getProducer() ?? null,
          pages,
        };

        if (!pageRanges && !outputPath) {
          return ok({ ...inspection, written: false });
        }

        const targetPath = assertWritableOutput(
          outputPath ?? insertFilenameSuffix(resolvedInput, '.extracted', '.pdf'),
          overwrite,
          [resolvedInput]
        );
        const indices = parsePageRanges(pageRanges, pageCount);
        const outDoc = await PDFDocument.create();
        const copied = await outDoc.copyPages(srcDoc, indices);
        for (const page of copied) {
          outDoc.addPage(page);
        }

        if (stripMetadata) {
          clearPdfMetadata(outDoc);
        } else {
          if (inspection.title) outDoc.setTitle(inspection.title);
          if (inspection.author) outDoc.setAuthor(inspection.author);
          if (inspection.subject) outDoc.setSubject(inspection.subject);
          const kw = srcDoc.getKeywords();
          if (kw) outDoc.setKeywords([kw]);
        }

        const outBytes = await outDoc.save();
        writeFileEnsuringDir(targetPath, outBytes);

        return ok({
          ...inspection,
          written: true,
          outputPath: targetPath,
          extractedPages: indices.map((i) => i + 1),
          outputPageCount: outDoc.getPageCount(),
          outputBytes: outBytes.length,
          stripMetadata,
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to inspect or extract PDF pages.');
      }
    }
  );

  server.registerTool(
    'csv_clean_file',
    {
      title: 'Clean Local CSV/TSV File',
      description:
        'Parse a local CSV/TSV file, trim cell whitespace, normalize headers (snake_case, camelCase, or keep), drop empty rows, deduplicate by full row or dedupeColumn, and write csv, json, or sql (INSERT INTO) to outputPath.',
      inputSchema: {
        inputPath: z.string().describe('Path to the local CSV or TSV file.'),
        outputPath: z
          .string()
          .optional()
          .describe('Optional output file path. Defaults to sidecar "<name>.cleaned.<format>".'),
        outputFormat: z.enum(['csv', 'json', 'sql']).default('csv').describe('Output format to write.'),
        headerCase: z
          .enum(['snake_case', 'camelCase', 'keep'])
          .default('keep')
          .describe('Header normalization mode.'),
        delimiter: z.string().optional().describe('Optional explicit input delimiter (auto-detected if omitted).'),
        deduplicate: z.boolean().default(true).describe('Deduplicate rows (default true).'),
        dedupeColumn: z
          .string()
          .optional()
          .describe('Optional column name to deduplicate by instead of full-row deduplication.'),
        tableName: z.string().default('cleaned_data').describe('SQL table name when outputFormat is "sql".'),
        overwrite: z.boolean().default(false).describe('Allow overwriting an existing outputPath.'),
      },
      annotations: getToolAnnotations('csv_clean_file'),
    },
    async ({
      inputPath,
      outputPath,
      outputFormat,
      headerCase,
      delimiter,
      deduplicate,
      dedupeColumn,
      tableName,
      overwrite,
    }) => {
      try {
        const resolvedInput = ensureReadableFile(inputPath);
        const ext = path.extname(resolvedInput).toLowerCase();
        const inferredDelimiter = delimiter ?? (ext === '.tsv' ? '\t' : '');
        const rawText = fs.readFileSync(resolvedInput, 'utf8').replace(/^\uFEFF/, '').replace(/\r?\n$/, '');

        const parsed = Papa.parse<string[]>(rawText, {
          header: false,
          delimiter: inferredDelimiter,
          skipEmptyLines: false,
        });
        if (parsed.errors.length > 0 && parsed.data.length === 0) {
          return fail('Failed to parse CSV/TSV file', parsed.errors);
        }

        const trimmedRows = parsed.data.map((row) =>
          (Array.isArray(row) ? row : [String(row ?? '')]).map((cell) => String(cell ?? '').trim())
        );

        const headerRowIndex = trimmedRows.findIndex((row) => row.some((cell) => cell !== ''));
        if (headerRowIndex === -1) {
          return fail(`CSV/TSV file contains no header or data rows: ${inputPath}`);
        }

        const rawHeaders = trimmedRows[headerRowIndex];
        const { normalized: headers, originalToNormalized } = makeUniqueHeaders(rawHeaders, headerCase);

        const dataRowsAfterHeader = trimmedRows.slice(headerRowIndex + 1);
        let emptyRowsDropped = headerRowIndex;
        const cleanObjects: Record<string, string>[] = [];

        for (const row of dataRowsAfterHeader) {
          if (row.every((cell) => cell === '')) {
            emptyRowsDropped++;
            continue;
          }
          const obj: Record<string, string> = {};
          headers.forEach((h, idx) => {
            obj[h] = row[idx] ?? '';
          });
          cleanObjects.push(obj);
        }

        let resolvedDedupeCol: string | undefined;
        if (deduplicate && dedupeColumn !== undefined && dedupeColumn.trim() !== '') {
          const wanted = dedupeColumn.trim();
          if (headers.includes(wanted)) {
            resolvedDedupeCol = wanted;
          } else if (originalToNormalized.has(wanted)) {
            resolvedDedupeCol = originalToNormalized.get(wanted);
          } else {
            const candidate = normalizeHeaderName(wanted, headerCase, 0);
            if (headers.includes(candidate)) {
              resolvedDedupeCol = candidate;
            }
          }
          if (!resolvedDedupeCol) {
            return fail(`dedupeColumn "${dedupeColumn}" not found in headers: ${headers.join(', ')}`);
          }
        }

        const keptRows: Record<string, string>[] = [];
        const seen = new Set<string>();
        for (const row of cleanObjects) {
          if (!deduplicate) {
            keptRows.push(row);
            continue;
          }
          const key = resolvedDedupeCol
            ? row[resolvedDedupeCol]
            : JSON.stringify(headers.map((h) => row[h]));
          if (!seen.has(key)) {
            seen.add(key);
            keptRows.push(row);
          }
        }

        const targetPath = assertWritableOutput(
          outputPath ?? insertFilenameSuffix(resolvedInput, '.cleaned', `.${outputFormat}`),
          overwrite,
          [resolvedInput]
        );

        let serialized: string;
        if (outputFormat === 'csv') {
          serialized = Papa.unparse({
            fields: headers,
            data: keptRows.map((row) => headers.map((h) => row[h])),
          });
        } else if (outputFormat === 'json') {
          serialized = JSON.stringify(keptRows, null, 2);
        } else {
          const safeTable = tableName.replace(/[^a-zA-Z0-9_]/g, '_') || 'cleaned_data';
          const safeCols = headers.map((h) => h.replace(/[^a-zA-Z0-9_]/g, '_') || 'col');
          const colList = safeCols.join(', ');
          serialized = keptRows
            .map((row) => {
              const vals = headers.map((h) => sqlEscapeLiteral(row[h])).join(', ');
              return `INSERT INTO ${safeTable} (${colList}) VALUES (${vals});`;
            })
            .join('\n');
        }

        writeFileEnsuringDir(targetPath, serialized);
        const bytes = Buffer.byteLength(serialized, 'utf8');

        return ok({
          inputPath: resolvedInput,
          outputPath: targetPath,
          outputFormat,
          headerCase,
          headers,
          inputRows: dataRowsAfterHeader.length,
          emptyRowsDropped,
          duplicateRowsRemoved: cleanObjects.length - keptRows.length,
          outputRows: keptRows.length,
          bytes,
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to clean CSV/TSV file.');
      }
    }
  );

  server.registerTool(
    'asset_generate_og',
    {
      title: 'Generate Open Graph SVG Card',
      description:
        'Generate and write a deterministic 1200x630 Open Graph SVG card with strict XML escaping to outputPath.',
      inputSchema: {
        outputPath: z.string().describe('Destination SVG file path.'),
        title: z.string().min(1).describe('Main headline displayed on the 1200x630 card.'),
        subtitle: z.string().optional().describe('Optional subtitle below the headline.'),
        badge: z.string().optional().describe('Optional top-left pill badge label.'),
        footer: z.string().optional().describe('Optional footer text at the bottom.'),
        theme: z.enum(['light', 'dark', 'blueprint']).default('dark').describe('Visual theme palette.'),
        overwrite: z.boolean().default(false).describe('Allow overwriting an existing outputPath.'),
      },
      annotations: getToolAnnotations('asset_generate_og'),
    },
    async ({ outputPath, title, subtitle, badge, footer, theme, overwrite }) => {
      try {
        const targetPath = assertWritableOutput(outputPath, overwrite);
        const svg = renderOgSvg({ title, subtitle, badge, footer, theme });
        writeFileEnsuringDir(targetPath, svg);
        return ok({
          outputPath: targetPath,
          width: 1200,
          height: 630,
          theme,
          bytes: Buffer.byteLength(svg, 'utf8'),
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to generate Open Graph SVG card.');
      }
    }
  );
}
