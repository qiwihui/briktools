import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  FilePlus2,
  FlipHorizontal,
  ImagePlus,
  Layers,
  Maximize2,
  Minimize2,
  PenTool,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import { degrees, LineCapStyle, PDFDocument } from 'pdf-lib';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSlider,
  BrutalToggle,
  FileDropzone,
  Modal,
  triggerBlobDownload,
} from '../../components/ui';
import {
  canvasToBlob,
  drawWatermarkOnPage,
  embedImageFileInPdf,
  formatBytes,
  getStandardFont,
  hexToRgbColor,
  imageFileToPdfEmbeddable,
  isCanvasBlank,
  loadPdfJsDoc,
  renderPdfPageToCanvas,
  safeWinAnsi,
} from './pdfCore';

interface StrokeAnnotation {
  id: string;
  color: string;
  width: number; // normalized fraction of page width (~0.004)
  points: { x: number; y: number }[]; // normalized 0..1 in display space
}

interface TextAnnotation {
  id: string;
  text: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  size: number; // px in 600pt reference width
  color: string;
}

interface SourceDoc {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  bytes: Uint8Array;
  imageKind?: 'png' | 'jpg';
  imageWidth?: number;
  imageHeight?: number;
}

interface StudioPage {
  id: string;
  sourceId: string;
  sourcePageIndex: number; // 0-based
  sourceName: string;
  rotation: number; // extra rotation in degrees (0, 90, 180, 270)
  thumbUrl: string;
  width: number;
  height: number;
  isBlank: boolean;
  selected: boolean;
  strokes: StrokeAnnotation[];
  texts: TextAnnotation[];
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

const STUDIO_MODE_HINTS: Record<string, { badge: string; hint: string }> = {
  'pdf-studio': { badge: 'ALL-IN-ONE STUDIO', hint: 'Reorder, rotate, duplicate, annotate, sign, watermark, or extract pages.' },
  'pdf-editor': { badge: 'PAGE EDITOR', hint: 'Click any page to draw, sign, or add text annotations, then export PDF.' },
  'pdf-viewer': { badge: 'READER & VIEWER', hint: 'Inspect pages at full resolution or launch slideshow presentation mode.' },
  'pdf-extract': { badge: 'EXTRACT PAGES', hint: 'Select the pages you want to keep and export them as a new PDF.' },
  'pdf-delete-pages': { badge: 'DELETE PAGES', hint: 'Select unwanted pages and remove them before downloading.' },
  'pdf-reorder': { badge: 'REORDER PAGES', hint: 'Drag and drop thumbnails or use arrows to change page order.' },
  'pdf-rotate': { badge: 'ROTATE PAGES', hint: 'Select pages (or all) and rotate 90° left or right.' },
  'pdf-duplicate': { badge: 'DUPLICATE PAGES', hint: 'Select one or more pages and clone them inline.' },
  'pdf-reverse': { badge: 'REVERSE ORDER', hint: 'Flip the entire page order or selected pages back-to-front.' },
  'pdf-organizer': { badge: 'PAGE ORGANIZER', hint: 'Combine multiple PDFs and images, reorder, rotate, and export.' },
  'pdf-annotate': { badge: 'ANNOTATE', hint: 'Click any page to open the freehand marker & text annotation editor.' },
  'pdf-sign': { badge: 'SIGN PDF', hint: 'Click any page to draw your signature and place date/name text.' },
  'pdf-screenshot': { badge: 'PAGE SCREENSHOTS', hint: 'Export high-resolution PNG screenshots of selected or all pages.' },
  'pdf-delete-blank': { badge: 'BLANK CLEANER', hint: 'Auto-detect blank pages by pixel density and delete them in one click.' },
  'pdf-extract-odd-even': { badge: 'ODD / EVEN SPLIT', hint: 'Select odd or even pages and extract them into a new PDF.' },
  'pdf-presentation': { badge: 'PRESENTATION', hint: 'Present your PDF full-screen with keyboard arrow navigation.' },
};

const PdfStudioEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset.mode ?? tool.slug);
  const { showToast, registerFile } = useApp();

  const [sources, setSources] = useState<Record<string, SourceDoc>>({});
  const [pages, setPages] = useState<StudioPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [blankThreshold, setBlankThreshold] = useState(248);

  // Watermark drawer
  const [watermarkOpen, setWatermarkOpen] = useState(false);
  const [wmEnabled, setWmEnabled] = useState(false);
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.22);
  const [wmRotation, setWmRotation] = useState(-35);
  const [wmSize, setWmSize] = useState(44);
  const [wmColor, setWmColor] = useState('#d4291b');
  const [wmTiled, setWmTiled] = useState(false);

  // Drag reorder
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Page editor modal (double-click or annotate/sign/viewer)
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const [modalPreviewUrl, setModalPreviewUrl] = useState<string>('');
  const [modalNaturalSize, setModalNaturalSize] = useState<{ w: number; h: number }>({ w: 600, h: 800 });
  const [annotTool, setAnnotTool] = useState<'pen' | 'text'>(mode === 'pdf-sign' ? 'pen' : mode === 'pdf-annotate' ? 'pen' : 'pen');
  const [penColor, setPenColor] = useState('#1d4ed8');
  const [penWidth, setPenWidth] = useState(3);
  const [textDraft, setTextDraft] = useState('Approved');
  const [textSize, setTextSize] = useState(18);
  const [isDrawing, setIsDrawing] = useState(false);
  const [activeStroke, setActiveStroke] = useState<StrokeAnnotation | null>(null);

  // Presentation mode
  const [presentIndex, setPresentIndex] = useState<number | null>(null);
  const [presentUrl, setPresentUrl] = useState<string>('');

  const addFileInputRef = useRef<HTMLInputElement>(null);
  const canvasOverlayRef = useRef<HTMLCanvasElement>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const selectedPages = useMemo(() => pages.filter((p) => p.selected), [pages]);

  const updateStatus = useCallback(
    (msg: string) => {
      onStatusChange?.(msg);
    },
    [onStatusChange]
  );

  useEffect(() => {
    if (pages.length === 0) {
      updateStatus('Drop one or more PDFs or images to start');
    } else {
      updateStatus(
        `${pages.length} page${pages.length === 1 ? '' : 's'} loaded · ${selectedPages.length} selected`
      );
    }
  }, [pages.length, selectedPages.length, updateStatus]);

  const ingestFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      setLoading(true);
      updateStatus(`Loading ${files.length} file${files.length > 1 ? 's' : ''}…`);
      try {
        const newSources: Record<string, SourceDoc> = {};
        const newPages: StudioPage[] = [];

        for (const file of files) {
          void registerFile(file);
          const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
          const isImage =
            file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);

          if (isPdf) {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const srcId = uid();
            newSources[srcId] = { id: srcId, name: file.name, kind: 'pdf', bytes };
            const pdfJsDoc = await loadPdfJsDoc(bytes);
            try {
              for (let i = 1; i <= pdfJsDoc.numPages; i++) {
                const page = await pdfJsDoc.getPage(i);
                const baseVp = page.getViewport({ scale: 1 });
                const thumbScale = Math.min(0.65, 240 / Math.max(baseVp.width, 1));
                const { canvas } = await renderPdfPageToCanvas(page, thumbScale);
                const thumbUrl = canvas.toDataURL('image/jpeg', 0.82);
                const blank = isCanvasBlank(canvas, blankThreshold);
                newPages.push({
                  id: uid(),
                  sourceId: srcId,
                  sourcePageIndex: i - 1,
                  sourceName: file.name,
                  rotation: 0,
                  thumbUrl,
                  width: baseVp.width,
                  height: baseVp.height,
                  isBlank: blank,
                  selected: false,
                  strokes: [],
                  texts: [],
                });
              }
            } finally {
              await pdfJsDoc.destroy();
            }
          } else if (isImage) {
            const embed = await imageFileToPdfEmbeddable(file);
            const srcId = uid();
            newSources[srcId] = {
              id: srcId,
              name: file.name,
              kind: 'image',
              bytes: embed.bytes,
              imageKind: embed.kind,
              imageWidth: embed.width,
              imageHeight: embed.height,
            };
            const url = URL.createObjectURL(file);
            try {
              const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = reject;
                el.src = url;
              });
              const tw = Math.min(240, embed.width);
              const th = Math.max(1, Math.round((tw * embed.height) / embed.width));
              const c = document.createElement('canvas');
              c.width = tw;
              c.height = th;
              const ctx = c.getContext('2d');
              if (ctx) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, tw, th);
                ctx.drawImage(img, 0, 0, tw, th);
              }
              newPages.push({
                id: uid(),
                sourceId: srcId,
                sourcePageIndex: 0,
                sourceName: file.name,
                rotation: 0,
                thumbUrl: c.toDataURL('image/jpeg', 0.85),
                width: embed.width,
                height: embed.height,
                isBlank: false,
                selected: false,
                strokes: [],
                texts: [],
              });
            } finally {
              URL.revokeObjectURL(url);
            }
          }
        }

        if (Object.keys(newSources).length > 0) {
          setSources((prev) => ({ ...prev, ...newSources }));
          setPages((prev) => {
            const next = [...prev, ...newPages];
            if (mode === 'pdf-delete-blank') {
              return next.map((p) => ({ ...p, selected: p.isBlank }));
            }
            return next;
          });
          showToast(`Added ${newPages.length} page${newPages.length === 1 ? '' : 's'}`);
        } else {
          showToast('Please choose valid PDF or image files');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load PDF';
        showToast(msg);
        updateStatus(`Error: ${msg}`);
      } finally {
        setLoading(false);
      }
    },
    [blankThreshold, mode, registerFile, showToast, updateStatus]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void ingestFiles([initialFile]);
    }
  }, [initialFile, ingestFiles]);

  // Selection helpers
  const selectMode = useCallback(
    (kind: 'all' | 'none' | 'odd' | 'even' | 'blank' | 'invert') => {
      setPages((prev) =>
        prev.map((p, idx) => {
          if (kind === 'all') return { ...p, selected: true };
          if (kind === 'none') return { ...p, selected: false };
          if (kind === 'odd') return { ...p, selected: idx % 2 === 0 };
          if (kind === 'even') return { ...p, selected: idx % 2 === 1 };
          if (kind === 'blank') return { ...p, selected: p.isBlank };
          return { ...p, selected: !p.selected };
        })
      );
    },
    []
  );

  const toggleSelect = (id: string) => {
    setPages((prev) => prev.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p)));
  };

  const rotatePages = useCallback(
    (delta: number, onlySelected = true) => {
      setPages((prev) => {
        const hasSel = prev.some((p) => p.selected);
        const targetSelected = onlySelected && hasSel;
        return prev.map((p) => {
          if (targetSelected && !p.selected) return p;
          return { ...p, rotation: (((p.rotation + delta) % 360) + 360) % 360 };
        });
      });
    },
    []
  );

  const duplicateSelected = useCallback(() => {
    setPages((prev) => {
      const hasSel = prev.some((p) => p.selected);
      if (!hasSel) return prev;
      const out: StudioPage[] = [];
      for (const p of prev) {
        out.push(p);
        if (p.selected) {
          out.push({
            ...p,
            id: uid(),
            selected: false,
            strokes: p.strokes.map((s) => ({ ...s, id: uid() })),
            texts: p.texts.map((t) => ({ ...t, id: uid() })),
          });
        }
      }
      return out;
    });
  }, []);

  const deleteSelected = useCallback(() => {
    setPages((prev) => prev.filter((p) => !p.selected));
  }, []);

  const moveSelectedToEdge = useCallback((edge: 'start' | 'end') => {
    setPages((prev) => {
      const sel = prev.filter((p) => p.selected);
      if (!sel.length) return prev;
      const rest = prev.filter((p) => !p.selected);
      return edge === 'start' ? [...sel, ...rest] : [...rest, ...sel];
    });
  }, []);

  const reverseOrder = useCallback(() => {
    setPages((prev) => {
      const selIndices = prev.map((p, i) => (p.selected ? i : -1)).filter((i) => i >= 0);
      if (selIndices.length >= 2) {
        const copy = [...prev];
        const reversed = selIndices.map((i) => prev[i]).reverse();
        selIndices.forEach((idx, k) => {
          copy[idx] = reversed[k];
        });
        return copy;
      }
      return [...prev].reverse();
    });
  }, []);

  const moveSinglePage = (index: number, delta: -1 | 1) => {
    setPages((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  // Build & export PDF via pdf-lib
  const buildPdfBlob = useCallback(
    async (targetPages: StudioPage[]): Promise<Blob | null> => {
      if (!targetPages.length) return null;
      const outDoc = await PDFDocument.create();
      const loadedSrcDocs = new Map<string, PDFDocument>();
      const helvetica = await getStandardFont(outDoc, 'sans');
      const helveticaBold = await getStandardFont(outDoc, 'bold');

      for (const p of targetPages) {
        const src = sources[p.sourceId];
        if (!src) continue;

        let outPage;
        if (src.kind === 'pdf') {
          let srcPdf = loadedSrcDocs.get(src.id);
          if (!srcPdf) {
            srcPdf = await PDFDocument.load(src.bytes, { ignoreEncryption: true });
            loadedSrcDocs.set(src.id, srcPdf);
          }
          const srcPage = srcPdf.getPage(p.sourcePageIndex);
          const baseRot = srcPage.getRotation().angle;
          const totalRot = (((baseRot + p.rotation) % 360) + 360) % 360;

          if (p.strokes.length === 0 && p.texts.length === 0) {
            const [copied] = await outDoc.copyPages(srcPdf, [p.sourcePageIndex]);
            copied.setRotation(degrees(totalRot));
            outPage = outDoc.addPage(copied);
          } else {
            // Embed page into upright normalized page so stroke & text coordinates map 1:1
            const { width: rawW, height: rawH } = srcPage.getSize();
            const isQuarter = totalRot === 90 || totalRot === 270;
            const dispW = isQuarter ? rawH : rawW;
            const dispH = isQuarter ? rawW : rawH;
            outPage = outDoc.addPage([dispW, dispH]);
            const embedded = await outDoc.embedPage(srcPage);
            let drawX = 0;
            let drawY = 0;
            // Rotate CCW by -totalRot to represent CW totalRot
            const pdfRot = (360 - totalRot) % 360;
            if (pdfRot === 90) {
              drawX = dispW;
              drawY = 0;
            } else if (pdfRot === 180) {
              drawX = dispW;
              drawY = dispH;
            } else if (pdfRot === 270) {
              drawX = 0;
              drawY = dispH;
            }
            outPage.drawPage(embedded, {
              x: drawX,
              y: drawY,
              width: rawW,
              height: rawH,
              rotate: degrees(pdfRot),
            });
          }
        } else {
          const img =
            src.imageKind === 'jpg'
              ? await outDoc.embedJpg(src.bytes)
              : await outDoc.embedPng(src.bytes);
          const rawW = src.imageWidth || img.width;
          const rawH = src.imageHeight || img.height;
          const isQuarter = p.rotation === 90 || p.rotation === 270;
          const dispW = isQuarter ? rawH : rawW;
          const dispH = isQuarter ? rawW : rawH;
          outPage = outDoc.addPage([dispW, dispH]);
          const pdfRot = (360 - p.rotation) % 360;
          let drawX = 0;
          let drawY = 0;
          if (pdfRot === 90) {
            drawX = dispW;
            drawY = 0;
          } else if (pdfRot === 180) {
            drawX = dispW;
            drawY = dispH;
          } else if (pdfRot === 270) {
            drawX = 0;
            drawY = dispH;
          }
          outPage.drawImage(img, {
            x: drawX,
            y: drawY,
            width: rawW,
            height: rawH,
            rotate: degrees(pdfRot),
          });
        }

        const { width: pageW, height: pageH } = outPage.getSize();

        // Burn strokes
        for (const stroke of p.strokes) {
          if (stroke.points.length < 2) continue;
          const color = hexToRgbColor(stroke.color);
          const thickness = Math.max(1, stroke.width * pageW);
          for (let i = 1; i < stroke.points.length; i++) {
            const a = stroke.points[i - 1];
            const b = stroke.points[i];
            outPage.drawLine({
              start: { x: a.x * pageW, y: (1 - a.y) * pageH },
              end: { x: b.x * pageW, y: (1 - b.y) * pageH },
              thickness,
              color,
              lineCap: LineCapStyle.Round,
            });
          }
        }

        // Burn text annotations
        for (const t of p.texts) {
          const scaleFactor = pageW / 600;
          const fontSize = Math.max(8, t.size * scaleFactor);
          outPage.drawText(safeWinAnsi(t.text), {
            x: t.x * pageW,
            y: (1 - t.y) * pageH - fontSize * 0.8,
            size: fontSize,
            font: helveticaBold,
            color: hexToRgbColor(t.color),
          });
        }

        // Burn optional watermark
        if (wmEnabled && wmText.trim()) {
          await drawWatermarkOnPage(outPage, helvetica, {
            text: wmText,
            opacity: wmOpacity,
            fontSize: wmSize,
            rotationDeg: wmRotation,
            colorHex: wmColor,
            tiled: wmTiled,
          });
        }
      }

      const outBytes = await outDoc.save({ useObjectStreams: true });
      return new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    },
    [sources, wmColor, wmEnabled, wmOpacity, wmRotation, wmSize, wmText, wmTiled]
  );

  const handleExportPdf = useCallback(
    async (onlySelected = false) => {
      const target = onlySelected && selectedPages.length > 0 ? selectedPages : pages;
      if (!target.length) return;
      setExporting(true);
      updateStatus(`Building PDF (${target.length} pages)…`);
      try {
        const blob = await buildPdfBlob(target);
        if (!blob) return;
        const baseName = (pages[0]?.sourceName || 'document').replace(/\.[^.]+$/, '');
        const suffix = onlySelected && selectedPages.length > 0 ? '-extracted' : '-edited';
        const outName = `${baseName}${suffix}.pdf`;
        triggerBlobDownload(blob, outName);
        showToast(`Exported ${outName} (${formatBytes(blob.size)})`);
        updateStatus(`Exported ${outName} · ${target.length} pages · ${formatBytes(blob.size)}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'PDF export failed';
        showToast(msg);
      } finally {
        setExporting(false);
      }
    },
    [buildPdfBlob, pages, selectedPages, showToast, updateStatus]
  );

  const renderPageHighResCanvas = useCallback(
    async (pageItem: StudioPage, scale = 2): Promise<HTMLCanvasElement> => {
      const src = sources[pageItem.sourceId];
      if (!src) throw new Error('Source missing');

      let baseCanvas: HTMLCanvasElement;
      if (src.kind === 'pdf') {
        const pdfJsDoc = await loadPdfJsDoc(src.bytes);
        try {
          const page = await pdfJsDoc.getPage(pageItem.sourcePageIndex + 1);
          const rendered = await renderPdfPageToCanvas(page, scale, pageItem.rotation);
          baseCanvas = rendered.canvas;
        } finally {
          await pdfJsDoc.destroy();
        }
      } else {
        const blob = new Blob([new Uint8Array(src.bytes)], {
          type: src.imageKind === 'jpg' ? 'image/jpeg' : 'image/png',
        });
        const url = URL.createObjectURL(blob);
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = url;
          });
          const isQuarter = pageItem.rotation === 90 || pageItem.rotation === 270;
          const w = isQuarter ? img.height : img.width;
          const h = isQuarter ? img.width : img.height;
          baseCanvas = document.createElement('canvas');
          baseCanvas.width = w;
          baseCanvas.height = h;
          const ctx = baseCanvas.getContext('2d')!;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate((pageItem.rotation * Math.PI) / 180);
          ctx.drawImage(img, -img.width / 2, -img.height / 2);
          ctx.restore();
        } finally {
          URL.revokeObjectURL(url);
        }
      }

      // Composite strokes and texts
      const ctx = baseCanvas.getContext('2d');
      if (ctx) {
        const cw = baseCanvas.width;
        const ch = baseCanvas.height;
        for (const stroke of pageItem.strokes) {
          if (stroke.points.length < 2) continue;
          ctx.strokeStyle = stroke.color;
          ctx.lineWidth = Math.max(1.5, stroke.width * cw);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(stroke.points[0].x * cw, stroke.points[0].y * ch);
          for (let i = 1; i < stroke.points.length; i++) {
            ctx.lineTo(stroke.points[i].x * cw, stroke.points[i].y * ch);
          }
          ctx.stroke();
        }
        for (const t of pageItem.texts) {
          const fontSize = Math.max(10, t.size * (cw / 600));
          ctx.fillStyle = t.color;
          ctx.font = `700 ${fontSize}px sans-serif`;
          ctx.textBaseline = 'top';
          ctx.fillText(t.text, t.x * cw, t.y * ch);
        }
      }
      return baseCanvas;
    },
    [sources]
  );

  const handleScreenshotExport = useCallback(
    async (targetIds?: string[]) => {
      const chosen = targetIds
        ? pages.filter((p) => targetIds.includes(p.id))
        : selectedPages.length > 0
        ? selectedPages
        : pages;
      if (!chosen.length) return;
      setExporting(true);
      updateStatus(`Capturing ${chosen.length} screenshot${chosen.length > 1 ? 's' : ''}…`);
      try {
        if (chosen.length === 1) {
          const canvas = await renderPageHighResCanvas(chosen[0], 2);
          const blob = await canvasToBlob(canvas, 'image/png');
          const idx = pages.findIndex((p) => p.id === chosen[0].id) + 1;
          triggerBlobDownload(blob, `page-${idx}.png`);
          showToast(`Saved page-${idx}.png`);
        } else {
          const zip = new JSZip();
          for (let i = 0; i < chosen.length; i++) {
            const p = chosen[i];
            const canvas = await renderPageHighResCanvas(p, 2);
            const blob = await canvasToBlob(canvas, 'image/png');
            const pageNum = pages.findIndex((x) => x.id === p.id) + 1;
            zip.file(`page-${String(pageNum).padStart(3, '0')}.png`, blob);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          triggerBlobDownload(zipBlob, 'pdf-screenshots.zip');
          showToast(`Saved ${chosen.length} PNGs in zip`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Screenshot failed');
      } finally {
        setExporting(false);
      }
    },
    [pages, renderPageHighResCanvas, selectedPages, showToast, updateStatus]
  );

  // Register quick header actions
  useEffect(() => {
    if (!onRegisterActions) return;
    if (pages.length === 0) {
      onRegisterActions(null);
      return;
    }
    onRegisterActions(
      <div className="flex items-center gap-1.5">
        <BrutalButton size="sm" onClick={() => addFileInputRef.current?.click()}>
          <FilePlus2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add</span>
        </BrutalButton>
        {mode === 'pdf-presentation' ? (
          <BrutalButton size="sm" variant="accent" onClick={() => setPresentIndex(0)}>
            <Play className="h-3.5 w-3.5" />
            <span>Present</span>
          </BrutalButton>
        ) : (
          <BrutalButton
            size="sm"
            variant="primary"
            disabled={exporting}
            onClick={() =>
              mode === 'pdf-screenshot'
                ? void handleScreenshotExport()
                : void handleExportPdf(mode === 'pdf-extract' || mode === 'pdf-extract-odd-even')
            }
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Saving…' : mode === 'pdf-screenshot' ? 'Save PNG' : 'Export PDF'}</span>
          </BrutalButton>
        )}
      </div>
    );
  }, [exporting, handleExportPdf, handleScreenshotExport, mode, onRegisterActions, pages.length]);

  // Modal preview rendering for Page Annotate/Viewer
  const editingPage = useMemo(
    () => pages.find((p) => p.id === editingPageId) ?? null,
    [editingPageId, pages]
  );

  useEffect(() => {
    if (!editingPage) {
      setModalPreviewUrl('');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        // Render clean base without annotations because overlay canvas draws strokes/texts live
        const cleanCopy: StudioPage = { ...editingPage, strokes: [], texts: [] };
        const canvas = await renderPageHighResCanvas(cleanCopy, 1.8);
        if (cancelled) return;
        setModalNaturalSize({ w: canvas.width, h: canvas.height });
        setModalPreviewUrl(canvas.toDataURL('image/png'));
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editingPage?.id, editingPage?.rotation, renderPageHighResCanvas]);

  // Draw live annotations onto overlay canvas in modal
  useEffect(() => {
    const canvas = canvasOverlayRef.current;
    if (!canvas || !editingPage) return;
    canvas.width = modalNaturalSize.w;
    canvas.height = modalNaturalSize.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const drawStroke = (s: StrokeAnnotation) => {
      if (s.points.length < 2) return;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1.5, s.width * canvas.width);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * canvas.width, s.points[0].y * canvas.height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * canvas.width, s.points[i].y * canvas.height);
      }
      ctx.stroke();
    };

    editingPage.strokes.forEach(drawStroke);
    if (activeStroke) drawStroke(activeStroke);

    for (const t of editingPage.texts) {
      const fontSize = Math.max(10, t.size * (canvas.width / 600));
      ctx.fillStyle = t.color;
      ctx.font = `700 ${fontSize}px sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(t.text, t.x * canvas.width, t.y * canvas.height);
    }
  }, [activeStroke, editingPage, modalNaturalSize]);

  // Presentation mode rendering & keyboard
  useEffect(() => {
    if (presentIndex === null) return;
    const p = pages[presentIndex];
    if (!p) return;
    let cancelled = false;
    (async () => {
      const canvas = await renderPageHighResCanvas(p, 2);
      if (!cancelled) setPresentUrl(canvas.toDataURL('image/png'));
    })();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresentIndex(null);
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        setPresentIndex((idx) => (idx === null ? null : Math.min(pages.length - 1, idx + 1)));
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setPresentIndex((idx) => (idx === null ? null : Math.max(0, idx - 1)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
    };
  }, [pages, presentIndex, renderPageHighResCanvas]);

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editingPage) return;
    const pt = getNormPoint(e);
    if (annotTool === 'text') {
      if (!textDraft.trim()) return;
      const newText: TextAnnotation = {
        id: uid(),
        text: textDraft.trim(),
        x: pt.x,
        y: pt.y,
        size: textSize,
        color: penColor,
      };
      setPages((prev) =>
        prev.map((p) => (p.id === editingPage.id ? { ...p, texts: [...p.texts, newText] } : p))
      );
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDrawing(true);
    setActiveStroke({
      id: uid(),
      color: penColor,
      width: penWidth / 600,
      points: [pt],
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !activeStroke) return;
    const pt = getNormPoint(e);
    setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
  };

  const handleCanvasPointerUp = () => {
    if (!isDrawing || !activeStroke || !editingPage) {
      setIsDrawing(false);
      return;
    }
    setIsDrawing(false);
    if (activeStroke.points.length >= 2) {
      const committed = activeStroke;
      setPages((prev) =>
        prev.map((p) =>
          p.id === editingPage.id ? { ...p, strokes: [...p.strokes, committed] } : p
        )
      );
    }
    setActiveStroke(null);
  };

  const undoLastAnnotation = () => {
    if (!editingPage) return;
    setPages((prev) =>
      prev.map((p) => {
        if (p.id !== editingPage.id) return p;
        if (annotTool === 'text' && p.texts.length > 0) {
          return { ...p, texts: p.texts.slice(0, -1) };
        }
        if (p.strokes.length > 0) {
          return { ...p, strokes: p.strokes.slice(0, -1) };
        }
        if (p.texts.length > 0) {
          return { ...p, texts: p.texts.slice(0, -1) };
        }
        return p;
      })
    );
  };

  const clearPageAnnotations = () => {
    if (!editingPage) return;
    setPages((prev) =>
      prev.map((p) => (p.id === editingPage.id ? { ...p, strokes: [], texts: [] } : p))
    );
  };

  const closeEditorModal = useCallback(async () => {
    const id = editingPageId;
    setEditingPageId(null);
    if (!id) return;
    const target = pages.find((p) => p.id === id);
    if (!target) return;
    try {
      const unrotatePt = (pt: { x: number; y: number }, rot: number) => {
        if (rot === 90) return { x: pt.y, y: 1 - pt.x };
        if (rot === 180) return { x: 1 - pt.x, y: 1 - pt.y };
        if (rot === 270) return { x: 1 - pt.y, y: pt.x };
        return pt;
      };
      const baseTarget: StudioPage = {
        ...target,
        rotation: 0,
        strokes: target.strokes.map((s) => ({
          ...s,
          points: s.points.map((pt) => unrotatePt(pt, target.rotation)),
        })),
        texts: target.rotation === 0 ? target.texts : [],
      };
      const thumbCanvas = await renderPageHighResCanvas(baseTarget, 0.45);
      const nextUrl = thumbCanvas.toDataURL('image/jpeg', 0.82);
      setPages((prev) => prev.map((p) => (p.id === id ? { ...p, thumbUrl: nextUrl } : p)));
    } catch {
      // ignore thumbnail refresh failure
    }
  }, [editingPageId, pages, renderPageHighResCanvas]);

  const modeHint = STUDIO_MODE_HINTS[mode] ?? STUDIO_MODE_HINTS['pdf-studio'];
  const blankCount = useMemo(() => pages.filter((p) => p.isBlank).length, [pages]);

  return (
    <div className="space-y-4">
      <input
        ref={addFileInputRef}
        type="file"
        accept=".pdf,application/pdf,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void ingestFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
      />

      {/* Mode Header Banner */}
      <BrutalCard className="flex flex-wrap items-center justify-between gap-3 bg-[var(--cat-tint)] p-3.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="rounded bg-[var(--ink)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--surface)]">
              {modeHint.badge}
            </span>
            {pages.length > 0 && (
              <span className="font-mono text-xs font-bold text-[var(--ink-2)]">
                {pages.length} pages · {selectedPages.length} selected
                {blankCount > 0 ? ` · ${blankCount} blank detected` : ''}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ink-2)]">{modeHint.hint}</p>
        </div>
        {pages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <BrutalButton size="sm" onClick={() => addFileInputRef.current?.click()}>
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Add PDF / Images</span>
            </BrutalButton>
            <BrutalButton size="sm" onClick={() => setPresentIndex(0)}>
              <Play className="h-3.5 w-3.5" />
              <span>Present</span>
            </BrutalButton>
            {selectedPages.length > 0 && (
              <BrutalButton
                size="sm"
                variant="accent"
                disabled={exporting}
                onClick={() => void handleExportPdf(true)}
              >
                <Scissors className="h-3.5 w-3.5" />
                <span>Extract Selected ({selectedPages.length})</span>
              </BrutalButton>
            )}
            <BrutalButton
              size="sm"
              variant="primary"
              disabled={exporting}
              onClick={() => void handleExportPdf(false)}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Exporting…' : 'Export PDF'}</span>
            </BrutalButton>
          </div>
        )}
      </BrutalCard>

      {pages.length === 0 ? (
        <FileDropzone
          accept=".pdf,application/pdf,image/*"
          multiple
          title={loading ? 'Rendering PDF pages…' : 'Drop PDF files or images here'}
          subtitle="Multi-PDF & image-to-page ingestion · 100% local in your browser"
          onFiles={(files) => void ingestFiles(files)}
        />
      ) : (
        <>
          {/* Studio Action Bar */}
          <BrutalCard className="space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mono-label mr-1 text-[var(--ink-3)]">Select:</span>
              <BrutalButton size="sm" onClick={() => selectMode('all')}>
                <CheckSquare className="h-3.5 w-3.5" />
                All
              </BrutalButton>
              <BrutalButton size="sm" onClick={() => selectMode('none')}>
                <Square className="h-3.5 w-3.5" />
                None
              </BrutalButton>
              <BrutalButton size="sm" onClick={() => selectMode('odd')}>
                Odd
              </BrutalButton>
              <BrutalButton size="sm" onClick={() => selectMode('even')}>
                Even
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant={mode === 'pdf-delete-blank' ? 'accent' : 'default'}
                onClick={() => selectMode('blank')}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Blank ({blankCount})
              </BrutalButton>
              <BrutalButton size="sm" onClick={() => selectMode('invert')}>
                Invert
              </BrutalButton>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--line-soft)] pt-2.5">
              <span className="mono-label mr-1 text-[var(--ink-3)]">Transform:</span>
              <BrutalButton
                size="sm"
                variant={mode === 'pdf-rotate' ? 'accent' : 'default'}
                onClick={() => rotatePages(-90)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Rotate Left
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant={mode === 'pdf-rotate' ? 'accent' : 'default'}
                onClick={() => rotatePages(90)}
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate Right
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant={mode === 'pdf-duplicate' ? 'accent' : 'default'}
                disabled={selectedPages.length === 0}
                onClick={duplicateSelected}
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant={mode === 'pdf-reverse' ? 'accent' : 'default'}
                onClick={reverseOrder}
              >
                <FlipHorizontal className="h-3.5 w-3.5" />
                Reverse
              </BrutalButton>
              <BrutalButton
                size="sm"
                disabled={selectedPages.length === 0}
                onClick={() => moveSelectedToEdge('start')}
              >
                Move Start
              </BrutalButton>
              <BrutalButton
                size="sm"
                disabled={selectedPages.length === 0}
                onClick={() => moveSelectedToEdge('end')}
              >
                Move End
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant={mode === 'pdf-screenshot' ? 'accent' : 'default'}
                disabled={exporting}
                onClick={() => void handleScreenshotExport()}
              >
                <Camera className="h-3.5 w-3.5" />
                Screenshot
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant={wmEnabled ? 'accent' : 'default'}
                onClick={() => setWatermarkOpen((v) => !v)}
              >
                <Layers className="h-3.5 w-3.5" />
                Watermark {wmEnabled ? 'ON' : ''}
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant="danger"
                disabled={selectedPages.length === 0}
                onClick={deleteSelected}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete ({selectedPages.length})
              </BrutalButton>
              <BrutalButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPages([]);
                  setSources({});
                }}
              >
                Clear Workspace
              </BrutalButton>
            </div>

            {mode === 'pdf-delete-blank' && (
              <div className="flex flex-wrap items-center gap-4 border-t border-[var(--line-soft)] pt-2.5">
                <div className="w-56">
                  <BrutalSlider
                    label="Blank white sensitivity"
                    value={blankThreshold}
                    min={220}
                    max={254}
                    onChange={setBlankThreshold}
                  />
                </div>
                <BrutalButton
                  size="sm"
                  variant="danger"
                  disabled={blankCount === 0}
                  onClick={() => setPages((prev) => prev.filter((p) => !p.isBlank))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete All {blankCount} Blank Page{blankCount === 1 ? '' : 's'}
                </BrutalButton>
              </div>
            )}

            {watermarkOpen && (
              <div className="grid gap-3 border-t border-[var(--line-soft)] pt-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="sm:col-span-2 lg:col-span-1 flex items-center">
                  <BrutalToggle
                    label="Enable Watermark"
                    checked={wmEnabled}
                    onChange={setWmEnabled}
                  />
                </div>
                <BrutalInput
                  label="Watermark Text"
                  value={wmText}
                  onChange={(e) => setWmText(e.target.value)}
                />
                <BrutalSlider
                  label="Opacity"
                  value={Math.round(wmOpacity * 100)}
                  min={5}
                  max={90}
                  unit="%"
                  onChange={(v) => setWmOpacity(v / 100)}
                />
                <BrutalSlider
                  label="Angle"
                  value={wmRotation}
                  min={-90}
                  max={90}
                  unit="°"
                  onChange={setWmRotation}
                />
                <div className="flex items-end gap-2">
                  <label className="block space-y-1">
                    <span className="block text-xs font-bold text-[var(--ink-2)]">Color</span>
                    <input
                      type="color"
                      value={wmColor}
                      onChange={(e) => setWmColor(e.target.value)}
                      className="h-9 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--surface)]"
                    />
                  </label>
                  <div className="pb-1.5">
                    <BrutalToggle label="Tile" checked={wmTiled} onChange={setWmTiled} />
                  </div>
                </div>
              </div>
            )}
          </BrutalCard>

          {/* Thumbnail Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {pages.map((p, idx) => {
              const hasEdits = p.strokes.length > 0 || p.texts.length > 0;
              return (
                <div
                  key={p.id}
                  draggable
                  onDragStart={() => setDragId(p.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverId !== p.id) setDragOverId(p.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === p.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    if (!dragId || dragId === p.id) return;
                    setPages((prev) => {
                      const from = prev.findIndex((x) => x.id === dragId);
                      const to = prev.findIndex((x) => x.id === p.id);
                      if (from < 0 || to < 0) return prev;
                      const copy = [...prev];
                      const [moved] = copy.splice(from, 1);
                      copy.splice(to, 0, moved);
                      return copy;
                    });
                    setDragId(null);
                  }}
                  onDoubleClick={() => setEditingPageId(p.id)}
                  className={`brutal-card group relative flex flex-col overflow-hidden p-2 transition-all ${
                    p.selected
                      ? 'ring-2 ring-[var(--accent)] bg-[var(--cat-tint)]'
                      : ''
                  } ${dragOverId === p.id ? 'outline-2 outline-dashed outline-[var(--accent)]' : ''}`}
                >
                  {/* Top Bar */}
                  <div className="mb-1.5 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => toggleSelect(p.id)}
                      className={`flex h-6 items-center gap-1 rounded border-[1.5px] border-[var(--ink)] px-1.5 font-mono text-[11px] font-black cursor-pointer ${
                        p.selected
                          ? 'bg-[var(--ink)] text-[var(--surface)]'
                          : 'bg-[var(--surface)] text-[var(--ink)]'
                      }`}
                    >
                      <span>#{idx + 1}</span>
                    </button>
                    <div className="flex items-center gap-1">
                      {p.isBlank && (
                        <span className="rounded border border-[var(--ink)] bg-[var(--yellow)] px-1 font-mono text-[9px] font-black text-[#1f1e1a]">
                          BLANK
                        </span>
                      )}
                      {hasEdits && (
                        <span className="rounded border border-[var(--ink)] bg-[var(--mint)] px-1 font-mono text-[9px] font-black text-[#15241c]">
                          EDITED
                        </span>
                      )}
                      <button
                        type="button"
                        title="Annotate / Sign / View"
                        onClick={() => setEditingPageId(p.id)}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[var(--line-mid)] bg-[var(--surface)] hover:border-[var(--ink)]"
                      >
                        {mode === 'pdf-viewer' ? (
                          <Maximize2 className="h-3 w-3" />
                        ) : (
                          <PenTool className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Thumbnail Preview */}
                  <div
                    onClick={() =>
                      mode === 'pdf-annotate' || mode === 'pdf-sign' || mode === 'pdf-editor'
                        ? setEditingPageId(p.id)
                        : toggleSelect(p.id)
                    }
                    className="relative flex aspect-[3/4] cursor-pointer items-center justify-center overflow-hidden rounded border border-[var(--line-mid)] bg-white p-1"
                  >
                    <img
                      src={p.thumbUrl}
                      alt={`Page ${idx + 1}`}
                      className="max-h-full max-w-full object-contain transition-transform"
                      style={{ transform: `rotate(${p.rotation}deg)` }}
                    />
                    {p.rotation !== 0 && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 font-mono text-[9px] font-bold text-white">
                        {p.rotation}°
                      </span>
                    )}
                  </div>

                  {/* Footer Controls */}
                  <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] text-[var(--ink-3)]">
                    <span className="truncate font-mono" title={p.sourceName}>
                      {p.sourceName}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSinglePage(idx, -1)}
                        className="cursor-pointer rounded p-0.5 hover:bg-[var(--surface-2)] disabled:opacity-30"
                        title="Move earlier"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === pages.length - 1}
                        onClick={() => moveSinglePage(idx, 1)}
                        className="cursor-pointer rounded p-0.5 hover:bg-[var(--surface-2)] disabled:opacity-30"
                        title="Move later"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleScreenshotExport([p.id])}
                        className="cursor-pointer rounded p-0.5 hover:bg-[var(--surface-2)]"
                        title="Save page as PNG"
                      >
                        <Camera className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Double-Click / Annotate / Sign Page Modal */}
      <Modal
        open={Boolean(editingPage)}
        onClose={() => void closeEditorModal()}
        title={
          editingPage
            ? `Page #${pages.findIndex((p) => p.id === editingPage.id) + 1} — Annotate & Sign`
            : 'Page Editor'
        }
        maxWidth="max-w-4xl"
      >
        {editingPage && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r)] border-[1.5px] border-[var(--ink)] bg-[var(--surface-2)] p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <BrutalButton
                  size="sm"
                  variant={annotTool === 'pen' ? 'primary' : 'default'}
                  onClick={() => setAnnotTool('pen')}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  Draw / Sign
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant={annotTool === 'text' ? 'primary' : 'default'}
                  onClick={() => setAnnotTool('text')}
                >
                  <Type className="h-3.5 w-3.5" />
                  Text Stamp
                </BrutalButton>
                <input
                  type="color"
                  value={penColor}
                  onChange={(e) => setPenColor(e.target.value)}
                  title="Ink color"
                  className="h-7 w-9 cursor-pointer rounded border-[1.5px] border-[var(--ink)] bg-[var(--surface)]"
                />
                {annotTool === 'pen' ? (
                  <div className="w-32 px-1">
                    <BrutalSlider
                      label="Stroke"
                      value={penWidth}
                      min={1}
                      max={14}
                      unit="px"
                      onChange={setPenWidth}
                    />
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={textDraft}
                      onChange={(e) => setTextDraft(e.target.value)}
                      placeholder="Click page to place text"
                      className="brutal-input h-7 w-44 text-xs"
                    />
                    <select
                      value={textSize}
                      onChange={(e) => setTextSize(Number(e.target.value))}
                      className="brutal-select h-7 text-xs"
                    >
                      {[12, 16, 20, 26, 34, 48].map((s) => (
                        <option key={s} value={s}>
                          {s}pt
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <BrutalButton size="sm" onClick={undoLastAnnotation}>
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </BrutalButton>
                <BrutalButton size="sm" variant="danger" onClick={clearPageAnnotations}>
                  <Eraser className="h-3.5 w-3.5" />
                  Clear
                </BrutalButton>
              </div>
            </div>

            <div className="text-xs text-[var(--ink-2)]">
              {annotTool === 'pen'
                ? 'Drag on the page below to draw freehand or write a signature. Changes burn into exported PDF.'
                : 'Type your text above, then click anywhere on the page below to place it.'}
            </div>

            <div className="flex justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-3">
              <div className="relative inline-block max-w-full shadow-[var(--sh)]">
                {modalPreviewUrl ? (
                  <img
                    src={modalPreviewUrl}
                    alt="Page preview"
                    className="block max-h-[60vh] w-auto select-none bg-white"
                    draggable={false}
                  />
                ) : (
                  <div className="flex h-64 w-48 items-center justify-center bg-white text-xs text-neutral-500">
                    Rendering…
                  </div>
                )}
                <canvas
                  ref={canvasOverlayRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className={`absolute inset-0 h-full w-full touch-none ${
                    annotTool === 'pen' ? 'cursor-crosshair' : 'cursor-text'
                  }`}
                />
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Presentation Slideshow Overlay */}
      {presentIndex !== null && pages[presentIndex] && (
        <div className="fixed inset-0 z-[100] flex flex-col bg-neutral-950 text-white">
          <div className="flex items-center justify-between border-b border-white/15 px-4 py-2.5">
            <span className="font-mono text-xs font-bold">
              Slide {presentIndex + 1} / {pages.length} · {pages[presentIndex].sourceName}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={presentIndex <= 0}
                onClick={() => setPresentIndex((i) => (i !== null ? Math.max(0, i - 1) : 0))}
                className="cursor-pointer rounded border border-white/25 px-2.5 py-1 text-xs font-bold hover:bg-white/10 disabled:opacity-30"
              >
                Prev (←)
              </button>
              <button
                type="button"
                disabled={presentIndex >= pages.length - 1}
                onClick={() =>
                  setPresentIndex((i) => (i !== null ? Math.min(pages.length - 1, i + 1) : 0))
                }
                className="cursor-pointer rounded border border-white/25 px-2.5 py-1 text-xs font-bold hover:bg-white/10 disabled:opacity-30"
              >
                Next (→)
              </button>
              <button
                type="button"
                onClick={() => setPresentIndex(null)}
                className="flex cursor-pointer items-center gap-1 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-bold hover:bg-white/20"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Exit (Esc)
              </button>
            </div>
          </div>
          <div className="flex flex-1 items-center justify-center overflow-hidden p-4">
            {presentUrl ? (
              <img
                src={presentUrl}
                alt={`Slide ${presentIndex + 1}`}
                className="max-h-full max-w-full rounded shadow-2xl"
              />
            ) : (
              <div className="font-mono text-sm text-white/70">Rendering slide…</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PdfStudioEngine;
