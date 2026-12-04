import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };
export type PDFDocumentProxy = pdfjsLib.PDFDocumentProxy;
export type PDFPageProxy = pdfjsLib.PDFPageProxy;

export async function loadPdfJsDoc(
  bytes: Uint8Array,
  password?: string
): Promise<PDFDocumentProxy> {
  const task = pdfjsLib.getDocument({
    data: bytes.slice(),
    password: password || undefined,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });
  return task.promise;
}

export async function renderPdfPageToCanvas(
  page: PDFPageProxy,
  scale = 1,
  extraRotationDeg = 0
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  const baseRotation = page.rotate || 0;
  const totalRotation = (((baseRotation + extraRotationDeg) % 360) + 360) % 360;
  const viewport = page.getViewport({ scale, rotation: totalRotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  await page.render({ canvas, viewport }).promise;
  return { canvas, width: canvas.width, height: canvas.height };
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode canvas as ${mime}`));
      },
      mime,
      quality
    );
  });
}

export function isCanvasBlank(canvas: HTMLCanvasElement, whiteThreshold = 248, maxInkRatio = 0.002): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const totalPixels = width * height;
  if (totalPixels === 0) return true;
  let nonWhite = 0;
  // Sample every 2nd pixel on large canvases for speed
  const step = totalPixels > 250_000 ? 2 : 1;
  let sampled = 0;
  for (let i = 0; i < data.length; i += 4 * step) {
    sampled++;
    const a = data[i + 3];
    if (a < 15) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r < whiteThreshold || g < whiteThreshold || b < whiteThreshold) {
      nonWhite++;
    }
  }
  return sampled > 0 ? nonWhite / sampled <= maxInkRatio : true;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function parsePageRange(spec: string, totalPages: number): number[] {
  const trimmed = spec.trim();
  if (!trimmed) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const result: number[] = [];
  const parts = trimmed.split(/[,;]+/);
  for (const part of parts) {
    const seg = part.trim();
    if (!seg) continue;
    const dash = seg.match(/^(\d*)\s*-\s*(\d*)$/);
    if (dash) {
      const start = dash[1] ? Math.max(1, parseInt(dash[1], 10)) : 1;
      const end = dash[2] ? Math.min(totalPages, parseInt(dash[2], 10)) : totalPages;
      if (start <= end) {
        for (let p = start; p <= end; p++) result.push(p);
      } else {
        for (let p = start; p >= end; p--) result.push(p);
      }
    } else if (/^\d+$/.test(seg)) {
      const p = parseInt(seg, 10);
      if (p >= 1 && p <= totalPages) result.push(p);
    }
  }
  return result;
}

export function parsePageRangeGroups(spec: string, totalPages: number): number[][] {
  const parts = spec
    .split(/[;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) {
    return [Array.from({ length: totalPages }, (_, i) => i + 1)];
  }
  return parts
    .map((group) => parsePageRange(group, totalPages))
    .filter((pages) => pages.length > 0);
}

const WINANSI_MAP: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': ',',
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u2013': '-',
  '\u2014': '--',
  '\u2026': '...',
  '\u2022': '*',
  '\u2192': '->',
  '\u2190': '<-',
  '\u2194': '<->',
  '\u2264': '<=',
  '\u2265': '>=',
  '\u2260': '!=',
  '\u00A0': ' ',
  '\u200B': '',
  '\u20B9': 'INR ',
  '\u20A9': 'KRW ',
  '\u20AA': 'ILS ',
  '\u20AB': 'VND ',
  '\u20BA': 'TRY ',
  '\u20BD': 'RUB ',
  '\u20BF': 'BTC ',
};

/**
 * Normalizes arbitrary Unicode text to WinAnsi-safe characters so StandardFonts
 * in pdf-lib never throw encoding errors.
 */
export function safeWinAnsi(input: string): string {
  let out = '';
  for (const ch of input) {
    if (ch === '\r') continue;
    if (ch === '\t') {
      out += '  ';
      continue;
    }
    if (ch === '\n') {
      out += '\n';
      continue;
    }
    if (ch in WINANSI_MAP) {
      out += WINANSI_MAP[ch];
      continue;
    }
    const code = ch.charCodeAt(0);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += ch;
    } else if (code === 0x20ac || code === 0x0152 || code === 0x0153 || code === 0x0160 || code === 0x0161 || code === 0x0178 || code === 0x017d || code === 0x017e || code === 0x0192) {
      // Valid WinAnsi extensions (€, Œ, œ, Š, š, Ÿ, Ž, ž, ƒ)
      out += ch;
    } else {
      out += '?';
    }
  }
  return out;
}

export function hexToRgbColor(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0
  );
}

export async function imageFileToPdfEmbeddable(
  file: File
): Promise<{ bytes: Uint8Array; kind: 'png' | 'jpg'; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode image "${file.name}"`));
      el.src = url;
    });
    const w = Math.max(1, img.naturalWidth || img.width);
    const h = Math.max(1, img.naturalHeight || img.height);
    const raw = new Uint8Array(await file.arrayBuffer());
    if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) {
      return { bytes: raw, kind: 'jpg', width: w, height: h };
    }
    if (file.type === 'image/png' || /\.png$/i.test(file.name)) {
      return { bytes: raw, kind: 'png', width: w, height: h };
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, w, h);
    }
    const pngBlob = await canvasToBlob(canvas, 'image/png');
    return { bytes: new Uint8Array(await pngBlob.arrayBuffer()), kind: 'png', width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function embedImageFileInPdf(
  pdfDoc: PDFDocument,
  file: File
): Promise<{ image: Awaited<ReturnType<PDFDocument['embedPng']>>; width: number; height: number }> {
  const { bytes, kind, width, height } = await imageFileToPdfEmbeddable(file);
  const image = kind === 'jpg' ? await pdfDoc.embedJpg(bytes) : await pdfDoc.embedPng(bytes);
  return { image, width, height };
}

export function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const safe = safeWinAnsi(text);
  const paragraphs = safe.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const candidate = current + token;
      const width = font.widthOfTextAtSize(candidate.trimEnd(), fontSize);
      if (width <= maxWidth || !current) {
        if (font.widthOfTextAtSize(token, fontSize) > maxWidth && !current) {
          // Break single oversized token by character
          let chunk = '';
          for (const ch of token) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = candidate;
        }
      } else {
        lines.push(current.trimEnd());
        current = token.trimStart();
      }
    }
    if (current.trimEnd().length > 0 || para.length === 0) {
      lines.push(current.trimEnd());
    }
  }
  return lines;
}

export interface PageSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const PDF_PAGE_PRESETS: PageSizePreset[] = [
  { id: 'a4', label: 'A4 (210 × 297 mm)', width: 595.28, height: 841.89 },
  { id: 'letter', label: 'Letter (8.5 × 11 in)', width: 612, height: 792 },
  { id: 'legal', label: 'Legal (8.5 × 14 in)', width: 612, height: 1008 },
  { id: 'a3', label: 'A3 (297 × 420 mm)', width: 841.89, height: 1190.55 },
  { id: 'a5', label: 'A5 (148 × 210 mm)', width: 419.53, height: 595.28 },
  { id: 'tabloid', label: 'Tabloid (11 × 17 in)', width: 792, height: 1224 },
];

export function matchPaperName(widthPt: number, heightPt: number): string {
  const minDim = Math.min(widthPt, heightPt);
  const maxDim = Math.max(widthPt, heightPt);
  const tol = 6;
  for (const p of PDF_PAGE_PRESETS) {
    const pMin = Math.min(p.width, p.height);
    const pMax = Math.max(p.width, p.height);
    if (Math.abs(minDim - pMin) <= tol && Math.abs(maxDim - pMax) <= tol) {
      return p.id.toUpperCase();
    }
  }
  return 'Custom';
}

export async function renderRasterizedPdf(
  sourceBytes: Uint8Array,
  options: {
    scale?: number;
    jpegQuality?: number;
    password?: string;
    onProgress?: (current: number, total: number) => void;
  } = {}
): Promise<Uint8Array> {
  const scale = options.scale ?? 1.5;
  const quality = options.jpegQuality ?? 0.85;
  const pdfJsDoc = await loadPdfJsDoc(sourceBytes, options.password);
  const outDoc = await PDFDocument.create();
  try {
    const total = pdfJsDoc.numPages;
    for (let i = 1; i <= total; i++) {
      options.onProgress?.(i, total);
      const page = await pdfJsDoc.getPage(i);
      const origViewport = page.getViewport({ scale: 1 });
      const { canvas } = await renderPdfPageToCanvas(page, scale);
      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      const jpgBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpgBytes);
      const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });
    }
    return outDoc.save({ useObjectStreams: true });
  } finally {
    await pdfJsDoc.destroy();
  }
}

export async function drawWatermarkOnPage(
  page: PDFPage,
  font: PDFFont,
  opts: {
    text: string;
    opacity: number;
    fontSize: number;
    rotationDeg: number;
    colorHex: string;
    tiled?: boolean;
  }
): Promise<void> {
  const { width, height } = page.getSize();
  const safeText = safeWinAnsi(opts.text.trim() || 'CONFIDENTIAL');
  const color = hexToRgbColor(opts.colorHex);
  const { degrees } = await import('pdf-lib');

  if (opts.tiled) {
    const stepX = Math.max(140, opts.fontSize * safeText.length * 0.65 + 40);
    const stepY = Math.max(110, opts.fontSize * 3);
    for (let y = 30; y < height; y += stepY) {
      for (let x = 20; x < width; x += stepX) {
        page.drawText(safeText, {
          x,
          y,
          size: opts.fontSize,
          font,
          color,
          opacity: opts.opacity,
          rotate: degrees(opts.rotationDeg),
        });
      }
    }
    return;
  }

  const textWidth = font.widthOfTextAtSize(safeText, opts.fontSize);
  const rad = (opts.rotationDeg * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const x = cx - (textWidth / 2) * Math.cos(rad) + (opts.fontSize / 3) * Math.sin(rad);
  const y = cy - (textWidth / 2) * Math.sin(rad) - (opts.fontSize / 3) * Math.cos(rad);
  page.drawText(safeText, {
    x,
    y,
    size: opts.fontSize,
    font,
    color,
    opacity: opts.opacity,
    rotate: degrees(opts.rotationDeg),
  });
}

export async function getStandardFont(pdfDoc: PDFDocument, family: 'sans' | 'serif' | 'mono' | 'bold' = 'sans'): Promise<PDFFont> {
  if (family === 'bold') return pdfDoc.embedFont(StandardFonts.HelveticaBold);
  if (family === 'serif') return pdfDoc.embedFont(StandardFonts.TimesRoman);
  if (family === 'mono') return pdfDoc.embedFont(StandardFonts.Courier);
  return pdfDoc.embedFont(StandardFonts.Helvetica);
}
