import JSZip from 'jszip';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  getStandardFont,
  PDF_PAGE_PRESETS,
  safeWinAnsi,
  wrapTextLines,
} from './pdfCore';

export type DocBlock =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list-item'; bullet: string; text: string; indent: number }
  | { kind: 'code'; text: string }
  | { kind: 'blockquote'; text: string }
  | { kind: 'hr' }
  | { kind: 'table'; rows: string[][] }
  | { kind: 'image'; dataUri: string };

export function plainTextToBlocks(text: string): DocBlock[] {
  return text.split(/\n{2,}/).map((para) => ({
    kind: 'paragraph',
    text: para,
  }));
}

export function markdownToBlocks(md: string): DocBlock[] {
  const tokens = marked.lexer(md);
  const blocks: DocBlock[] = [];

  const walkTokens = (list: ReturnType<typeof marked.lexer>, indent = 0) => {
    for (const tok of list) {
      if (tok.type === 'heading') {
        blocks.push({ kind: 'heading', level: tok.depth, text: tok.text });
      } else if (tok.type === 'paragraph') {
        blocks.push({ kind: 'paragraph', text: tok.text });
      } else if (tok.type === 'code') {
        blocks.push({ kind: 'code', text: tok.text });
      } else if (tok.type === 'blockquote') {
        blocks.push({ kind: 'blockquote', text: tok.text });
      } else if (tok.type === 'hr') {
        blocks.push({ kind: 'hr' });
      } else if (tok.type === 'list') {
        const listItems = (tok.items ?? []) as { text: string }[];
        listItems.forEach((item, idx) => {
          const bullet = tok.ordered ? `${(Number(tok.start) || 1) + idx}.` : '•';
          const textOnly = item.text.split('\n')[0] || item.text;
          blocks.push({ kind: 'list-item', bullet, text: textOnly, indent });
        });
      } else if (tok.type === 'table') {
        const rows: string[][] = [
          tok.header.map((h: { text: string }) => h.text),
          ...tok.rows.map((r: { text: string }[]) => r.map((c) => c.text)),
        ];
        blocks.push({ kind: 'table', rows });
      } else if (tok.type === 'text' && 'text' in tok && tok.text) {
        blocks.push({ kind: 'paragraph', text: String(tok.text) });
      }
    }
  };

  walkTokens(tokens);
  return blocks;
}

export function htmlToBlocks(rawHtml: string): { sanitizedHtml: string; blocks: DocBlock[] } {
  const sanitizedHtml = DOMPurify.sanitize(rawHtml);
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitizedHtml, 'text/html');
  const blocks: DocBlock[] = [];

  const extractInlineText = (el: Element): string => {
    return (el.textContent || '').replace(/\s+/g, ' ').trim();
  };

  const walk = (node: Element, listIndent = 0) => {
    const tag = node.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const txt = extractInlineText(node);
      if (txt) blocks.push({ kind: 'heading', level: Number(tag[1]), text: txt });
      return;
    }
    if (tag === 'p') {
      const imgs = node.querySelectorAll('img');
      imgs.forEach((img) => {
        const src = img.getAttribute('src') || '';
        if (src.startsWith('data:image/')) blocks.push({ kind: 'image', dataUri: src });
      });
      const txt = extractInlineText(node);
      if (txt) blocks.push({ kind: 'paragraph', text: txt });
      return;
    }
    if (tag === 'pre') {
      const txt = node.textContent || '';
      if (txt.trim()) blocks.push({ kind: 'code', text: txt });
      return;
    }
    if (tag === 'blockquote') {
      const txt = extractInlineText(node);
      if (txt) blocks.push({ kind: 'blockquote', text: txt });
      return;
    }
    if (tag === 'hr') {
      blocks.push({ kind: 'hr' });
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      let idx = 1;
      for (const child of Array.from(node.children)) {
        if (child.tagName.toLowerCase() === 'li') {
          const bullet = tag === 'ol' ? `${idx++}.` : '•';
          // Grab direct text excluding nested lists
          const clone = child.cloneNode(true) as Element;
          clone.querySelectorAll('ul,ol').forEach((n) => n.remove());
          const txt = extractInlineText(clone);
          if (txt) blocks.push({ kind: 'list-item', bullet, text: txt, indent: listIndent });
          child.querySelectorAll(':scope > ul, :scope > ol').forEach((nested) => walk(nested, listIndent + 1));
        }
      }
      return;
    }
    if (tag === 'table') {
      const rows: string[][] = [];
      node.querySelectorAll('tr').forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll('th, td').forEach((c) => cells.push(extractInlineText(c)));
        if (cells.length) rows.push(cells);
      });
      if (rows.length) blocks.push({ kind: 'table', rows });
      return;
    }
    if (tag === 'img') {
      const src = node.getAttribute('src') || '';
      if (src.startsWith('data:image/')) {
        blocks.push({ kind: 'image', dataUri: src });
      }
      return;
    }
    for (const child of Array.from(node.children)) {
      walk(child, listIndent);
    }
    if (node.children.length === 0) {
      const txt = extractInlineText(node);
      if (txt) blocks.push({ kind: 'paragraph', text: txt });
    }
  };

  for (const child of Array.from(doc.body.children)) {
    walk(child);
  }
  if (blocks.length === 0) {
    const fallback = (doc.body.textContent || '').trim();
    if (fallback) return { sanitizedHtml, blocks: plainTextToBlocks(fallback) };
  }
  return { sanitizedHtml, blocks };
}

async function dataUriToBytes(dataUri: string): Promise<{ bytes: Uint8Array; kind: 'png' | 'jpg' } | null> {
  const m = dataUri.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/i);
  if (!m) return null;
  const rawBin = atob(m[2]);
  const bytes = new Uint8Array(rawBin.length);
  for (let i = 0; i < rawBin.length; i++) bytes[i] = rawBin.charCodeAt(i);
  const fmt = m[1].toLowerCase();
  if (fmt === 'png') return { bytes, kind: 'png' };
  if (fmt === 'jpg' || fmt === 'jpeg') return { bytes, kind: 'jpg' };

  // Convert webp/gif to png via canvas
  const blob = new Blob([bytes], { type: `image/${fmt}` });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 100;
    c.height = img.naturalHeight || 100;
    c.getContext('2d')?.drawImage(img, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
    );
    return { bytes: new Uint8Array(await pngBlob.arrayBuffer()), kind: 'png' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderDocBlocksToPdf(
  blocks: DocBlock[],
  opts: {
    presetId?: string;
    fontFamily?: 'sans' | 'serif' | 'mono';
    fontSize?: number;
    lineHeight?: number;
    margin?: number;
  } = {}
): Promise<Uint8Array> {
  const preset = PDF_PAGE_PRESETS.find((p) => p.id === opts.presetId) ?? PDF_PAGE_PRESETS[0];
  const pageW = preset.width;
  const pageH = preset.height;
  const margin = opts.margin ?? 50;
  const baseSize = opts.fontSize ?? 11;
  const lineRatio = opts.lineHeight ?? 1.45;
  const contentW = pageW - margin * 2;

  const pdfDoc = await PDFDocument.create();
  const bodyFont = await getStandardFont(pdfDoc, opts.fontFamily ?? 'sans');
  const boldFont = await getStandardFont(pdfDoc, 'bold');
  const monoFont = await getStandardFont(pdfDoc, 'mono');

  let page = pdfDoc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  const ensureSpace = (needed: number) => {
    if (cursorY - needed < margin) {
      page = pdfDoc.addPage([pageW, pageH]);
      cursorY = pageH - margin;
    }
  };

  for (const b of blocks) {
    if (b.kind === 'hr') {
      ensureSpace(16);
      cursorY -= 6;
      page.drawLine({
        start: { x: margin, y: cursorY },
        end: { x: pageW - margin, y: cursorY },
        thickness: 0.75,
        color: rgb(0.75, 0.75, 0.75),
      });
      cursorY -= 10;
      continue;
    }

    if (b.kind === 'image') {
      const decoded = await dataUriToBytes(b.dataUri);
      if (!decoded) continue;
      const img =
        decoded.kind === 'jpg'
          ? await pdfDoc.embedJpg(decoded.bytes)
          : await pdfDoc.embedPng(decoded.bytes);
      const scale = Math.min(1, contentW / img.width, (pageH - margin * 2) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ensureSpace(dh + 10);
      page.drawImage(img, {
        x: margin,
        y: cursorY - dh,
        width: dw,
        height: dh,
      });
      cursorY -= dh + 10;
      continue;
    }

    if (b.kind === 'heading') {
      const sizeMap: Record<number, number> = { 1: baseSize + 10, 2: baseSize + 6, 3: baseSize + 3 };
      const size = sizeMap[b.level] ?? baseSize + 1.5;
      const lh = size * 1.3;
      const lines = wrapTextLines(b.text, boldFont, size, contentW);
      ensureSpace(lh * lines.length + 8);
      cursorY -= 6;
      for (const ln of lines) {
        ensureSpace(lh);
        page.drawText(ln, { x: margin, y: cursorY - size, size, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
        cursorY -= lh;
      }
      cursorY -= 4;
      continue;
    }

    if (b.kind === 'code') {
      const size = Math.max(8.5, baseSize - 1.5);
      const lh = size * 1.35;
      const rawLines = safeWinAnsi(b.text).split('\n');
      const wrapped: string[] = [];
      for (const rl of rawLines) {
        wrapped.push(...wrapTextLines(rl || ' ', monoFont, size, contentW - 16));
      }
      const boxH = wrapped.length * lh + 12;
      if (boxH <= pageH - margin * 2) {
        ensureSpace(boxH + 6);
        page.drawRectangle({
          x: margin,
          y: cursorY - boxH,
          width: contentW,
          height: boxH,
          color: rgb(0.95, 0.95, 0.94),
          borderColor: rgb(0.82, 0.82, 0.8),
          borderWidth: 0.5,
        });
        cursorY -= 6;
        for (const ln of wrapped) {
          page.drawText(ln, { x: margin + 8, y: cursorY - size, size, font: monoFont, color: rgb(0.15, 0.15, 0.15) });
          cursorY -= lh;
        }
        cursorY -= 10;
      } else {
        for (const ln of wrapped) {
          ensureSpace(lh);
          page.drawText(ln, { x: margin + 8, y: cursorY - size, size, font: monoFont, color: rgb(0.15, 0.15, 0.15) });
          cursorY -= lh;
        }
        cursorY -= 6;
      }
      continue;
    }

    if (b.kind === 'blockquote') {
      const lh = baseSize * lineRatio;
      const lines = wrapTextLines(b.text, bodyFont, baseSize, contentW - 16);
      const startY = cursorY;
      for (const ln of lines) {
        ensureSpace(lh);
        page.drawText(ln, {
          x: margin + 14,
          y: cursorY - baseSize,
          size: baseSize,
          font: bodyFont,
          color: rgb(0.32, 0.32, 0.32),
        });
        cursorY -= lh;
      }
      if (startY > cursorY) {
        page.drawLine({
          start: { x: margin + 4, y: startY - 2 },
          end: { x: margin + 4, y: cursorY + 2 },
          thickness: 2.5,
          color: rgb(0.6, 0.6, 0.6),
        });
      }
      cursorY -= 6;
      continue;
    }

    if (b.kind === 'list-item') {
      const lh = baseSize * lineRatio;
      const indentX = margin + 12 + b.indent * 14;
      const bullet = safeWinAnsi(b.bullet);
      const lines = wrapTextLines(b.text, bodyFont, baseSize, contentW - (indentX - margin) - 16);
      for (let i = 0; i < lines.length; i++) {
        ensureSpace(lh);
        if (i === 0) {
          page.drawText(bullet, {
            x: indentX,
            y: cursorY - baseSize,
            size: baseSize,
            font: boldFont,
            color: rgb(0.15, 0.15, 0.15),
          });
        }
        page.drawText(lines[i], {
          x: indentX + 14,
          y: cursorY - baseSize,
          size: baseSize,
          font: bodyFont,
          color: rgb(0.12, 0.12, 0.12),
        });
        cursorY -= lh;
      }
      cursorY -= 2;
      continue;
    }

    if (b.kind === 'table') {
      const size = Math.max(8.5, baseSize - 1);
      const lh = size * 1.3;
      const cols = Math.max(1, ...b.rows.map((r) => r.length));
      const colW = contentW / cols;
      for (let r = 0; r < b.rows.length; r++) {
        const row = b.rows[r];
        const cellFont = r === 0 ? boldFont : bodyFont;
        const cellWrapped = row.map((cell) => wrapTextLines(cell || '', cellFont, size, colW - 8));
        const maxLines = Math.max(1, ...cellWrapped.map((w) => w.length));
        const rowH = maxLines * lh + 8;
        ensureSpace(rowH);
        if (r === 0) {
          page.drawRectangle({
            x: margin,
            y: cursorY - rowH,
            width: contentW,
            height: rowH,
            color: rgb(0.92, 0.92, 0.9),
          });
        }
        for (let c = 0; c < cols; c++) {
          const cx = margin + c * colW;
          page.drawRectangle({
            x: cx,
            y: cursorY - rowH,
            width: colW,
            height: rowH,
            borderColor: rgb(0.75, 0.75, 0.75),
            borderWidth: 0.5,
          });
          const lines = cellWrapped[c] || [];
          lines.forEach((ln, li) => {
            page.drawText(ln, {
              x: cx + 4,
              y: cursorY - 4 - size - li * lh,
              size,
              font: cellFont,
              color: rgb(0.12, 0.12, 0.12),
            });
          });
        }
        cursorY -= rowH;
      }
      cursorY -= 8;
      continue;
    }

    // paragraph
    const lh = baseSize * lineRatio;
    const lines = wrapTextLines(b.text, bodyFont, baseSize, contentW);
    if (lines.length === 0 || (lines.length === 1 && lines[0] === '')) {
      cursorY -= lh * 0.6;
      continue;
    }
    for (const ln of lines) {
      ensureSpace(lh);
      page.drawText(ln, {
        x: margin,
        y: cursorY - baseSize,
        size: baseSize,
        font: bodyFont,
        color: rgb(0.12, 0.12, 0.12),
      });
      cursorY -= lh;
    }
    cursorY -= 6;
  }

  return pdfDoc.save({ useObjectStreams: true });
}

export interface PptxSlideData {
  index: number;
  title: string;
  paragraphs: string[];
  notes: string;
  images: { bytes: Uint8Array; kind: 'png' | 'jpg'; dataUrl: string }[];
}

export async function pptxToSlidesAndPdf(file: File): Promise<{
  slides: PptxSlideData[];
  pdfBytes: Uint8Array;
}> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  if (!slidePaths.length) {
    throw new Error('No slides found inside PPTX archive');
  }

  const parser = new DOMParser();
  const slides: PptxSlideData[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const path = slidePaths[i];
    const xmlStr = await zip.files[path].async('string');
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs: string[] = [];

    const pNodes = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
    for (const pNode of pNodes) {
      const tNodes = Array.from(pNode.getElementsByTagNameNS('*', 't'));
      const joined = tNodes.map((n) => n.textContent || '').join('').trim();
      if (joined) paragraphs.push(joined);
    }

    const title = paragraphs[0] || `Slide ${i + 1}`;
    const body = paragraphs.slice(1);

    // Resolve embedded images via slide rels
    const slideName = path.split('/').pop()!;
    const relsPath = `ppt/slides/_rels/${slideName}.rels`;
    const images: PptxSlideData['images'] = [];
    if (zip.files[relsPath]) {
      const relsXml = await zip.files[relsPath].async('string');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const relNodes = Array.from(relsDoc.getElementsByTagName('Relationship'));
      for (const rel of relNodes) {
        const target = rel.getAttribute('Target') || '';
        const type = rel.getAttribute('Type') || '';
        if (!type.includes('/image')) continue;
        const normalized = target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^\//, '');
        const mediaFile = zip.files[normalized] || zip.files[`ppt/${normalized}`];
        if (!mediaFile) continue;
        const raw = await mediaFile.async('uint8array');
        if (/\.png$/i.test(normalized)) {
          const blob = new Blob([new Uint8Array(raw)], { type: 'image/png' });
          const dataUrl = await blobToDataUrl(blob);
          images.push({ bytes: raw, kind: 'png', dataUrl });
        } else if (/\.jpe?g$/i.test(normalized)) {
          const blob = new Blob([new Uint8Array(raw)], { type: 'image/jpeg' });
          const dataUrl = await blobToDataUrl(blob);
          images.push({ bytes: raw, kind: 'jpg', dataUrl });
        }
      }
    }

    // Optional notes
    let notes = '';
    const notesPath = `ppt/notesSlides/notesSlide${i + 1}.xml`;
    if (zip.files[notesPath]) {
      const nXml = await zip.files[notesPath].async('string');
      const nDoc = parser.parseFromString(nXml, 'application/xml');
      notes = Array.from(nDoc.getElementsByTagNameNS('*', 't'))
        .map((n) => n.textContent || '')
        .join(' ')
        .trim();
    }

    slides.push({ index: i + 1, title, paragraphs: body, notes, images });
  }

  // Render 16:9 widescreen PDF (960 x 540 pt)
  const pdfDoc = await PDFDocument.create();
  const titleFont = await getStandardFont(pdfDoc, 'bold');
  const bodyFont = await getStandardFont(pdfDoc, 'sans');
  const slideW = 960;
  const slideH = 540;

  for (const s of slides) {
    const page = pdfDoc.addPage([slideW, slideH]);
    page.drawRectangle({ x: 0, y: 0, width: slideW, height: slideH, color: rgb(0.99, 0.985, 0.97) });
    page.drawRectangle({ x: 0, y: slideH - 74, width: slideW, height: 74, color: rgb(0.16, 0.16, 0.15) });

    const safeTitle = wrapTextLines(s.title, titleFont, 24, slideW - 80)[0] || `Slide ${s.index}`;
    page.drawText(safeTitle, { x: 40, y: slideH - 48, size: 24, font: titleFont, color: rgb(0.98, 0.97, 0.94) });

    const hasImage = s.images.length > 0;
    const textMaxW = hasImage ? 480 : slideW - 80;
    let cy = slideH - 110;

    for (const para of s.paragraphs) {
      const wrapped = wrapTextLines(`• ${para}`, bodyFont, 15, textMaxW);
      for (const ln of wrapped) {
        if (cy < 45) break;
        page.drawText(ln, { x: 40, y: cy, size: 15, font: bodyFont, color: rgb(0.15, 0.15, 0.15) });
        cy -= 22;
      }
      cy -= 6;
    }

    if (hasImage) {
      const firstImg = s.images[0];
      try {
        const embedded =
          firstImg.kind === 'jpg'
            ? await pdfDoc.embedJpg(firstImg.bytes)
            : await pdfDoc.embedPng(firstImg.bytes);
        const boxW = 380;
        const boxH = 380;
        const scale = Math.min(boxW / embedded.width, boxH / embedded.height);
        const dw = embedded.width * scale;
        const dh = embedded.height * scale;
        page.drawImage(embedded, {
          x: slideW - 40 - dw,
          y: (slideH - 74 - dh) / 2,
          width: dw,
          height: dh,
        });
      } catch {
        // Skip unsupported image encoding
      }
    }

    page.drawText(`${s.index} / ${slides.length}`, {
      x: slideW - 70,
      y: 18,
      size: 10,
      font: bodyFont,
      color: rgb(0.45, 0.45, 0.45),
    });
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  return { slides, pdfBytes };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
