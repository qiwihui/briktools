import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FlipHorizontal,
  FlipVertical,
  Grid,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalToggle,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';
import {
  canvasToBlob,
  clamp,
  copyCanvasToClipboard,
  drawRoundedRectPath,
  loadImageFromBlob,
  stripExtension,
} from './imageUtils';

type GeometryMode =
  | 'image-crop'
  | 'image-rotate'
  | 'image-transform'
  | 'image-flip'
  | 'batch-rotate'
  | 'batch-crop'
  | 'image-border'
  | 'rounded-corners'
  | 'circle-crop'
  | 'image-split'
  | 'image-combine'
  | 'screenshot-stitch-vertical'
  | 'screenshot-stitch-horizontal'
  | 'contact-sheet';

interface LoadedEntry {
  id: string;
  file: File;
  img: HTMLImageElement;
  width: number;
  height: number;
}

const MODE_LABELS: { id: GeometryMode; label: string }[] = [
  { id: 'image-crop', label: 'Crop' },
  { id: 'batch-crop', label: 'Batch Crop' },
  { id: 'image-rotate', label: 'Rotate' },
  { id: 'batch-rotate', label: 'Batch Rotate' },
  { id: 'image-flip', label: 'Flip' },
  { id: 'image-transform', label: 'Transform' },
  { id: 'image-border', label: 'Border' },
  { id: 'rounded-corners', label: 'Rounded Corners' },
  { id: 'circle-crop', label: 'Circle Crop' },
  { id: 'image-split', label: 'Grid Split' },
  { id: 'screenshot-stitch-vertical', label: 'Stitch Vertical' },
  { id: 'screenshot-stitch-horizontal', label: 'Stitch Horizontal' },
  { id: 'image-combine', label: 'Combine Images' },
  { id: 'contact-sheet', label: 'Contact Sheet' },
];

const ASPECT_RATIOS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1 Square', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:5', label: '4:5 Portrait', ratio: 4 / 5 },
  { id: '9:16', label: '9:16 Story', ratio: 9 / 16 },
];

function resolveGeometryMode(raw: unknown): GeometryMode {
  const s = String(raw ?? '');
  if (MODE_LABELS.some((m) => m.id === s)) return s as GeometryMode;
  return 'image-crop';
}

function isComposerMode(m: GeometryMode): boolean {
  return (
    m === 'image-combine' ||
    m === 'screenshot-stitch-vertical' ||
    m === 'screenshot-stitch-horizontal' ||
    m === 'contact-sheet'
  );
}

function renderSingleGeometry(
  img: HTMLImageElement,
  w: number,
  h: number,
  opts: {
    mode: GeometryMode;
    crop: { x: number; y: number; w: number; h: number }; // normalized 0..1
    rotateDeg: number;
    flipH: boolean;
    flipV: boolean;
    scalePct: number;
    borderWidth: number;
    borderColor: string;
    cornerRadius: number;
    circleBgTransparent: boolean;
    circleRingColor: string;
    circleRingWidth: number;
  }
): HTMLCanvasElement {
  // 1. Source crop
  const sx = Math.round(clamp(opts.crop.x, 0, 0.99) * w);
  const sy = Math.round(clamp(opts.crop.y, 0, 0.99) * h);
  const sw = Math.max(1, Math.round(clamp(opts.crop.w, 0.01, 1 - opts.crop.x) * w));
  const sh = Math.max(1, Math.round(clamp(opts.crop.h, 0.01, 1 - opts.crop.y) * h));

  const cropped = document.createElement('canvas');
  cropped.width = sw;
  cropped.height = sh;
  const cCtx = cropped.getContext('2d');
  cCtx?.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  // 2. Transform (rotate + flip + scale)
  const rad = (opts.rotateDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const scale = opts.scalePct / 100;
  const tw = Math.max(1, Math.round((sw * cos + sh * sin) * scale));
  const th = Math.max(1, Math.round((sw * sin + sh * cos) * scale));

  const trans = document.createElement('canvas');
  trans.width = tw;
  trans.height = th;
  const tCtx = trans.getContext('2d');
  if (tCtx) {
    tCtx.save();
    tCtx.translate(tw / 2, th / 2);
    tCtx.rotate(rad);
    tCtx.scale(opts.flipH ? -scale : scale, opts.flipV ? -scale : scale);
    tCtx.drawImage(cropped, -sw / 2, -sh / 2);
    tCtx.restore();
  }

  // 3. Circle crop
  if (opts.mode === 'circle-crop') {
    const size = Math.min(tw, th);
    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const ctx = out.getContext('2d');
    if (ctx) {
      if (!opts.circleBgTransparent) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - opts.circleRingWidth / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(trans, (size - tw) / 2, (size - th) / 2);
      ctx.restore();
      if (opts.circleRingWidth > 0) {
        ctx.strokeStyle = opts.circleRingColor;
        ctx.lineWidth = opts.circleRingWidth;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - opts.circleRingWidth / 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    return out;
  }

  // 4. Rounded corners
  if (opts.mode === 'rounded-corners' || opts.cornerRadius > 0) {
    const out = document.createElement('canvas');
    out.width = tw;
    out.height = th;
    const ctx = out.getContext('2d');
    if (ctx) {
      drawRoundedRectPath(ctx, 0, 0, tw, th, opts.cornerRadius);
      ctx.clip();
      ctx.drawImage(trans, 0, 0);
    }
    if (opts.mode !== 'image-border' || opts.borderWidth <= 0) return out;
    // fallthrough if border also requested
  }

  // 5. Border
  if (opts.borderWidth > 0 && (opts.mode === 'image-border' || opts.borderWidth > 0)) {
    const bw = opts.borderWidth;
    const out = document.createElement('canvas');
    out.width = tw + bw * 2;
    out.height = th + bw * 2;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.fillStyle = opts.borderColor;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(trans, bw, bw);
    }
    return out;
  }

  return trans;
}

const ImageGeometryEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const initialMode = useMemo(
    () => resolveGeometryMode(tool.preset?.mode ?? tool.slug),
    [tool.preset?.mode, tool.slug]
  );

  const [mode, setMode] = useState<GeometryMode>(initialMode);
  const [entries, setEntries] = useState<LoadedEntry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Crop state (normalized 0..1)
  const [aspectId, setAspectId] = useState<string>('free');
  const [crop, setCrop] = useState({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const cropDragRef = useRef<{
    kind: 'move' | 'se' | null;
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
  }>({ kind: null, startX: 0, startY: 0, orig: { x: 0, y: 0, w: 1, h: 1 } });

  // Transform / Border / Radius
  const [rotateDeg, setRotateDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [scalePct, setScalePct] = useState(100);
  const [borderWidth, setBorderWidth] = useState(initialMode === 'image-border' ? 24 : 0);
  const [borderColor, setBorderColor] = useState('#1f1e1a');
  const [cornerRadius, setCornerRadius] = useState(initialMode === 'rounded-corners' ? 48 : 0);
  const [circleRingWidth, setCircleRingWidth] = useState(0);
  const [circleRingColor, setCircleRingColor] = useState('#1f1e1a');

  // Split
  const [splitRows, setSplitRows] = useState(3);
  const [splitCols, setSplitCols] = useState(3);

  // Composer (stitch & contact sheet)
  const [stitchDirection, setStitchDirection] = useState<'vertical' | 'horizontal' | 'grid'>(
    initialMode === 'screenshot-stitch-horizontal'
      ? 'horizontal'
      : initialMode === 'contact-sheet'
      ? 'grid'
      : 'vertical'
  );
  const [gridCols, setGridCols] = useState(3);
  const [gapPx, setGapPx] = useState(16);
  const [bgColor, setBgColor] = useState('#f8f5ee');
  const [matchSize, setMatchSize] = useState(true);
  const [showCaptions, setShowCaptions] = useState(initialMode === 'contact-sheet');

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setMode(initialMode);
    if (initialMode === 'image-border') setBorderWidth((v) => (v === 0 ? 24 : v));
    if (initialMode === 'rounded-corners') setCornerRadius((v) => (v === 0 ? 48 : v));
    if (initialMode === 'screenshot-stitch-horizontal') setStitchDirection('horizontal');
    else if (initialMode === 'screenshot-stitch-vertical') setStitchDirection('vertical');
    else if (initialMode === 'contact-sheet') {
      setStitchDirection('grid');
      setShowCaptions(true);
    }
  }, [initialMode]);

  const addFiles = useCallback(
    async (files: File[]) => {
      const loaded: LoadedEntry[] = [];
      for (const f of files) {
        try {
          const res = await loadImageFromBlob(f, f.name);
          loaded.push({
            id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
            file: f,
            img: res.img,
            width: res.width,
            height: res.height,
          });
        } catch (err) {
          showToast(`Failed to load ${f.name}: ${err instanceof Error ? err.message : 'invalid'}`);
        }
      }
      if (!loaded.length) return;
      setEntries((prev) => [...prev, ...loaded]);
      setActiveId((prev) => prev ?? loaded[0].id);
      if (initialMode === 'image-crop' || initialMode === 'batch-crop') {
        setCrop({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
      } else {
        setCrop({ x: 0, y: 0, w: 1, h: 1 });
      }
    },
    [initialMode, showToast]
  );

  useEffect(() => {
    if (initialFile) void addFiles([initialFile]);
  }, [initialFile, addFiles]);

  const activeEntry = useMemo(
    () => entries.find((e) => e.id === activeId) ?? entries[0] ?? null,
    [entries, activeId]
  );

  const isCropInteractive = mode === 'image-crop' || mode === 'batch-crop';

  // Apply aspect constraint when aspectId changes
  const applyAspectPreset = (id: string) => {
    setAspectId(id);
    const found = ASPECT_RATIOS.find((a) => a.id === id);
    if (!found?.ratio || !activeEntry) return;
    const imgAspect = activeEntry.width / activeEntry.height;
    // normalized w/h ratio: (nw * W) / (nh * H) = targetRatio => nh = nw * imgAspect / targetRatio
    let nw = crop.w;
    let nh = (nw * imgAspect) / found.ratio;
    if (nh > 1 - crop.y) {
      nh = 1 - crop.y;
      nw = (nh * found.ratio) / imgAspect;
    }
    if (nw > 1 - crop.x) {
      nw = 1 - crop.x;
      nh = (nw * imgAspect) / found.ratio;
    }
    setCrop((c) => ({ ...c, w: clamp(nw, 0.05, 1 - c.x), h: clamp(nh, 0.05, 1 - c.y) }));
  };

  const buildComposerCanvas = useCallback((): HTMLCanvasElement => {
    const out = document.createElement('canvas');
    if (!entries.length) return out;
    const ctx = out.getContext('2d');
    if (!ctx) return out;

    const pad = gapPx;
    const captionH = showCaptions ? 26 : 0;

    if (stitchDirection === 'vertical') {
      const targetW = matchSize
        ? Math.max(...entries.map((e) => e.width))
        : Math.max(...entries.map((e) => e.width));
      const scaled = entries.map((e) => {
        const w = matchSize ? targetW : e.width;
        const h = matchSize ? Math.round((e.height * targetW) / e.width) : e.height;
        return { e, w, h };
      });
      const totalW = targetW + pad * 2;
      const totalH =
        scaled.reduce((s, item) => s + item.h + captionH, 0) +
        pad * (scaled.length + 1);

      out.width = totalW;
      out.height = totalH;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, totalW, totalH);

      let y = pad;
      for (const item of scaled) {
        const x = pad + (targetW - item.w) / 2;
        ctx.drawImage(item.e.img, x, y, item.w, item.h);
        if (showCaptions) {
          ctx.fillStyle = '#1f1e1a';
          ctx.font = '700 14px ui-monospace, monospace';
          ctx.fillText(item.e.file.name, x + 4, y + item.h + 18, item.w - 8);
        }
        y += item.h + captionH + pad;
      }
      return out;
    }

    if (stitchDirection === 'horizontal') {
      const targetH = Math.max(...entries.map((e) => e.height));
      const scaled = entries.map((e) => {
        const h = matchSize ? targetH : e.height;
        const w = matchSize ? Math.round((e.width * targetH) / e.height) : e.width;
        return { e, w, h };
      });
      const totalW =
        scaled.reduce((s, item) => s + item.w, 0) + pad * (scaled.length + 1);
      const totalH = targetH + captionH + pad * 2;

      out.width = totalW;
      out.height = totalH;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, totalW, totalH);

      let x = pad;
      for (const item of scaled) {
        const y = pad + (targetH - item.h) / 2;
        ctx.drawImage(item.e.img, x, y, item.w, item.h);
        if (showCaptions) {
          ctx.fillStyle = '#1f1e1a';
          ctx.font = '700 14px ui-monospace, monospace';
          ctx.fillText(item.e.file.name, x + 4, y + item.h + 18, item.w - 8);
        }
        x += item.w + pad;
      }
      return out;
    }

    // Contact sheet grid
    const cols = Math.max(1, gridCols);
    const rows = Math.ceil(entries.length / cols);
    const cellW = 480;
    const cellH = 360;
    const totalW = cols * cellW + pad * (cols + 1);
    const totalH = rows * (cellH + captionH) + pad * (rows + 1);

    out.width = totalW;
    out.height = totalH;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, totalW, totalH);

    entries.forEach((entry, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = pad + c * (cellW + pad);
      const y = pad + r * (cellH + captionH + pad);
      const s = Math.min(cellW / entry.width, cellH / entry.height);
      const dw = entry.width * s;
      const dh = entry.height * s;
      ctx.drawImage(entry.img, x + (cellW - dw) / 2, y + (cellH - dh) / 2, dw, dh);
      if (showCaptions) {
        ctx.fillStyle = '#1f1e1a';
        ctx.font = '700 14px ui-monospace, monospace';
        ctx.fillText(entry.file.name, x + 4, y + cellH + 18, cellW - 8);
      }
    });
    return out;
  }, [entries, gapPx, showCaptions, stitchDirection, matchSize, bgColor, gridCols]);

  // Render preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !entries.length) return;

    if (isComposerMode(mode)) {
      const composed = buildComposerCanvas();
      canvas.width = composed.width;
      canvas.height = composed.height;
      canvas.getContext('2d')?.drawImage(composed, 0, 0);
      return;
    }

    if (!activeEntry) return;

    if (isCropInteractive) {
      canvas.width = activeEntry.width;
      canvas.height = activeEntry.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(activeEntry.img, 0, 0);
      // Darken outside crop box
      const cx = crop.x * activeEntry.width;
      const cy = crop.y * activeEntry.height;
      const cw = crop.w * activeEntry.width;
      const ch = crop.h * activeEntry.height;
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.fillRect(0, 0, activeEntry.width, cy);
      ctx.fillRect(0, cy + ch, activeEntry.width, activeEntry.height - (cy + ch));
      ctx.fillRect(0, cy, cx, ch);
      ctx.fillRect(cx + cw, cy, activeEntry.width - (cx + cw), ch);

      ctx.strokeStyle = '#fadd7c';
      ctx.lineWidth = Math.max(2, Math.round(activeEntry.width * 0.004));
      ctx.strokeRect(cx, cy, cw, ch);

      // Rule of thirds
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + (cw * i) / 3, cy);
        ctx.lineTo(cx + (cw * i) / 3, cy + ch);
        ctx.moveTo(cx, cy + (ch * i) / 3);
        ctx.lineTo(cx + cw, cy + (ch * i) / 3);
        ctx.stroke();
      }
      // Corner handle SE
      const hs = Math.max(14, Math.round(Math.min(activeEntry.width, activeEntry.height) * 0.025));
      ctx.fillStyle = '#fadd7c';
      ctx.fillRect(cx + cw - hs, cy + ch - hs, hs, hs);
      ctx.strokeStyle = '#1f1e1a';
      ctx.strokeRect(cx + cw - hs, cy + ch - hs, hs, hs);
      return;
    }

    const rendered = renderSingleGeometry(activeEntry.img, activeEntry.width, activeEntry.height, {
      mode,
      crop: { x: 0, y: 0, w: 1, h: 1 },
      rotateDeg,
      flipH,
      flipV,
      scalePct,
      borderWidth,
      borderColor,
      cornerRadius,
      circleBgTransparent: true,
      circleRingColor,
      circleRingWidth,
    });
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(rendered, 0, 0);

    if (mode === 'image-split') {
      ctx.strokeStyle = '#3554f5';
      ctx.lineWidth = Math.max(2, Math.round(rendered.width * 0.004));
      ctx.setLineDash([10, 6]);
      for (let c = 1; c < splitCols; c++) {
        const x = (rendered.width * c) / splitCols;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, rendered.height);
        ctx.stroke();
      }
      for (let r = 1; r < splitRows; r++) {
        const y = (rendered.height * r) / splitRows;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(rendered.width, y);
        ctx.stroke();
      }
    }
  }, [
    entries,
    activeEntry,
    mode,
    isCropInteractive,
    crop,
    rotateDeg,
    flipH,
    flipV,
    scalePct,
    borderWidth,
    borderColor,
    cornerRadius,
    circleRingColor,
    circleRingWidth,
    splitRows,
    splitCols,
    buildComposerCanvas,
  ]);

  useEffect(() => {
    if (!entries.length) {
      onStatusChange?.('Ready · Drop image(s) to transform, crop, split, or stitch');
      return;
    }
    const label = MODE_LABELS.find((m) => m.id === mode)?.label ?? mode;
    if (isComposerMode(mode)) {
      onStatusChange?.(`${label} · ${entries.length} images queued`);
    } else if (activeEntry) {
      onStatusChange?.(`${label} · ${activeEntry.width}×${activeEntry.height}px`);
    }
  }, [entries.length, activeEntry, mode, onStatusChange]);

  const buildOutputCanvas = (entry: LoadedEntry): HTMLCanvasElement =>
    renderSingleGeometry(entry.img, entry.width, entry.height, {
      mode,
      crop: isCropInteractive ? crop : { x: 0, y: 0, w: 1, h: 1 },
      rotateDeg,
      flipH,
      flipV,
      scalePct,
      borderWidth,
      borderColor,
      cornerRadius,
      circleBgTransparent: true,
      circleRingColor,
      circleRingWidth,
    });

  const handleDownload = async () => {
    if (!entries.length) return;
    if (isComposerMode(mode)) {
      const composed = buildComposerCanvas();
      const blob = await canvasToBlob(composed, 'image/png', 1);
      triggerBlobDownload(blob, `${mode}.png`);
      showToast(`Exported ${composed.width}×${composed.height} PNG`);
      return;
    }

    if (mode === 'image-split' && activeEntry) {
      const baseCanvas = buildOutputCanvas(activeEntry);
      const tileW = Math.floor(baseCanvas.width / splitCols);
      const tileH = Math.floor(baseCanvas.height / splitRows);
      const zip = new JSZip();
      const baseName = stripExtension(activeEntry.file.name);
      for (let r = 0; r < splitRows; r++) {
        for (let c = 0; c < splitCols; c++) {
          const tile = document.createElement('canvas');
          tile.width = tileW;
          tile.height = tileH;
          tile.getContext('2d')?.drawImage(
            baseCanvas,
            c * tileW,
            r * tileH,
            tileW,
            tileH,
            0,
            0,
            tileW,
            tileH
          );
          const b = await canvasToBlob(tile, 'image/png', 1);
          zip.file(`${baseName}-r${r + 1}-c${c + 1}.png`, b);
        }
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(zipBlob, `${baseName}-${splitRows}x${splitCols}-slices.zip`);
      showToast(`Downloaded ${splitRows * splitCols} slices in ZIP`);
      return;
    }

    if ((mode === 'batch-crop' || mode === 'batch-rotate') && entries.length > 1) {
      const zip = new JSZip();
      for (let i = 0; i < entries.length; i++) {
        const c = buildOutputCanvas(entries[i]);
        const b = await canvasToBlob(c, 'image/png', 1);
        zip.file(`${stripExtension(entries[i].file.name)}-${mode}.png`, b);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(zipBlob, `jellytools-${mode}.zip`);
      showToast(`Exported ${entries.length} images in ZIP`);
      return;
    }

    if (activeEntry) {
      const out = buildOutputCanvas(activeEntry);
      const blob = await canvasToBlob(out, 'image/png', 1);
      triggerBlobDownload(blob, `${stripExtension(activeEntry.file.name)}-${mode}.png`);
      showToast(`Saved ${out.width}×${out.height} PNG`);
    }
  };

  const handleCopy = async () => {
    if (!entries.length) return;
    const canvas = isComposerMode(mode)
      ? buildComposerCanvas()
      : activeEntry
      ? buildOutputCanvas(activeEntry)
      : null;
    if (!canvas) return;
    const ok = await copyCanvasToClipboard(canvas);
    showToast(ok ? 'Copied PNG to clipboard' : 'Clipboard copy unavailable');
  };

  const moveEntry = (idx: number, dir: -1 | 1) => {
    setEntries((prev) => {
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  if (!entries.length) {
    return (
      <FileDropzone
        accept="image/*"
        multiple
        initialFile={initialFile}
        title={
          isComposerMode(mode)
            ? 'Drop multiple images to stitch or build a contact sheet'
            : 'Drop an image (or multiple for batch tools)'
        }
        subtitle="Crop, rotate, flip, split grids, stitch screenshots, or make rounded/circle PNGs"
        onFiles={addFiles}
      />
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Controls */}
      <div className="space-y-3 lg:col-span-4">
        <div className="brutal-card p-3.5 space-y-3">
          <BrutalSelect
            label="Geometry Tool (14)"
            value={mode}
            onChange={(e) => {
              const next = e.target.value as GeometryMode;
              setMode(next);
              if (next === 'screenshot-stitch-horizontal') setStitchDirection('horizontal');
              else if (next === 'screenshot-stitch-vertical') setStitchDirection('vertical');
              else if (next === 'contact-sheet') setStitchDirection('grid');
            }}
          >
            {MODE_LABELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </BrutalSelect>

          {isCropInteractive && (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <div className="mono-label text-[var(--ink-2)]">Aspect Ratio</div>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_RATIOS.map((a) => (
                  <BrutalButton
                    key={a.id}
                    size="sm"
                    variant={aspectId === a.id ? 'primary' : 'default'}
                    onClick={() => applyAspectPreset(a.id)}
                  >
                    {a.label}
                  </BrutalButton>
                ))}
              </div>
              {activeEntry && (
                <div className="font-mono text-xs text-[var(--ink-2)]">
                  Selection: {Math.round(crop.w * activeEntry.width)} ×{' '}
                  {Math.round(crop.h * activeEntry.height)} px
                </div>
              )}
              <BrutalButton
                size="sm"
                onClick={() => {
                  setAspectId('free');
                  setCrop({ x: 0, y: 0, w: 1, h: 1 });
                }}
              >
                Reset full image
              </BrutalButton>
            </div>
          )}

          {!isComposerMode(mode) && (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <div className="flex flex-wrap gap-1.5">
                <BrutalButton size="sm" onClick={() => setRotateDeg((d) => (d - 90 + 360) % 360)}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  -90°
                </BrutalButton>
                <BrutalButton size="sm" onClick={() => setRotateDeg((d) => (d + 90) % 360)}>
                  <RotateCw className="h-3.5 w-3.5" />
                  +90°
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant={flipH ? 'accent' : 'default'}
                  onClick={() => setFlipH((v) => !v)}
                >
                  <FlipHorizontal className="h-3.5 w-3.5" />
                  Flip H
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant={flipV ? 'accent' : 'default'}
                  onClick={() => setFlipV((v) => !v)}
                >
                  <FlipVertical className="h-3.5 w-3.5" />
                  Flip V
                </BrutalButton>
              </div>
              <BrutalSlider
                label="Free angle"
                value={rotateDeg}
                min={-180}
                max={180}
                defaultValue={0}
                unit="°"
                onChange={setRotateDeg}
              />
              {mode === 'image-transform' && (
                <BrutalSlider
                  label="Scale"
                  value={scalePct}
                  min={25}
                  max={200}
                  defaultValue={100}
                  unit="%"
                  onChange={setScalePct}
                />
              )}
            </div>
          )}

          {(mode === 'image-border' || mode === 'rounded-corners') && (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <BrutalSlider
                label="Border width"
                value={borderWidth}
                min={0}
                max={120}
                defaultValue={24}
                unit="px"
                onChange={setBorderWidth}
              />
              {borderWidth > 0 && (
                <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                  <span>Border color</span>
                  <input
                    type="color"
                    value={borderColor}
                    onChange={(e) => setBorderColor(e.target.value)}
                    className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                  />
                </label>
              )}
              <BrutalSlider
                label="Corner radius"
                value={cornerRadius}
                min={0}
                max={300}
                defaultValue={48}
                unit="px"
                onChange={setCornerRadius}
              />
            </div>
          )}

          {mode === 'circle-crop' && (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <BrutalSlider
                label="Outer ring width"
                value={circleRingWidth}
                min={0}
                max={40}
                defaultValue={0}
                unit="px"
                onChange={setCircleRingWidth}
              />
              {circleRingWidth > 0 && (
                <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                  <span>Ring color</span>
                  <input
                    type="color"
                    value={circleRingColor}
                    onChange={(e) => setCircleRingColor(e.target.value)}
                    className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                  />
                </label>
              )}
            </div>
          )}

          {mode === 'image-split' && (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <div className="flex items-center gap-2">
                <Grid className="h-4 w-4" />
                <span className="mono-label text-[var(--ink-2)]">Grid Split</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <BrutalInput
                  label="Rows"
                  type="number"
                  min={1}
                  max={10}
                  value={splitRows}
                  onChange={(e) => setSplitRows(clamp(Number(e.target.value) || 1, 1, 10))}
                />
                <BrutalInput
                  label="Columns"
                  type="number"
                  min={1}
                  max={10}
                  value={splitCols}
                  onChange={(e) => setSplitCols(clamp(Number(e.target.value) || 1, 1, 10))}
                />
              </div>
              <div className="text-xs text-[var(--ink-3)]">
                Exports {splitRows * splitCols} PNG tiles inside a ZIP archive.
              </div>
            </div>
          )}

          {isComposerMode(mode) && (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <BrutalSelect
                label="Layout"
                value={stitchDirection}
                onChange={(e) =>
                  setStitchDirection(e.target.value as 'vertical' | 'horizontal' | 'grid')
                }
              >
                <option value="vertical">Vertical Stitch</option>
                <option value="horizontal">Horizontal Stitch</option>
                <option value="grid">Contact Sheet Grid</option>
              </BrutalSelect>
              {stitchDirection === 'grid' && (
                <BrutalSlider
                  label="Grid columns"
                  value={gridCols}
                  min={1}
                  max={8}
                  defaultValue={3}
                  onChange={setGridCols}
                />
              )}
              <BrutalSlider
                label="Gap / padding"
                value={gapPx}
                min={0}
                max={80}
                defaultValue={16}
                unit="px"
                onChange={setGapPx}
              />
              <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                <span>Background</span>
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                />
              </label>
              {stitchDirection !== 'grid' && (
                <BrutalToggle
                  label="Match widths / heights"
                  checked={matchSize}
                  onChange={setMatchSize}
                />
              )}
              <BrutalToggle
                label="Show filename labels"
                checked={showCaptions}
                onChange={setShowCaptions}
              />
            </div>
          )}
        </div>

        {/* File list */}
        <div className="brutal-card p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">Images ({entries.length})</span>
            <div className="flex gap-1.5">
              <label className="brutal-btn px-2 py-1 text-xs cursor-pointer">
                <Plus className="h-3.5 w-3.5" />
                Add
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) void addFiles(Array.from(e.target.files));
                  }}
                />
              </label>
              <BrutalButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEntries([]);
                  setActiveId(null);
                }}
              >
                Clear
              </BrutalButton>
            </div>
          </div>

          <div className="space-y-1 max-h-[200px] overflow-y-auto">
            {entries.map((entry, idx) => (
              <div
                key={entry.id}
                onClick={() => setActiveId(entry.id)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded border px-2 py-1.5 text-xs ${
                  activeEntry?.id === entry.id && !isComposerMode(mode)
                    ? 'border-[var(--ink)] bg-[var(--cat-soft)]'
                    : 'border-[var(--line-soft)] bg-[var(--field)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-bold">{entry.file.name}</div>
                  <div className="font-mono text-[10px] text-[var(--ink-3)]">
                    {entry.width}×{entry.height}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {isComposerMode(mode) && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveEntry(idx, -1);
                        }}
                        className="p-1 hover:bg-[var(--surface-2)] rounded cursor-pointer"
                        title="Move up"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveEntry(idx, 1);
                        }}
                        className="p-1 hover:bg-[var(--surface-2)] rounded cursor-pointer"
                        title="Move down"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEntries((prev) => prev.filter((x) => x.id !== entry.id));
                    }}
                    className="p-1 hover:text-[var(--danger)] cursor-pointer"
                    title="Remove"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Preview Right */}
      <div className="space-y-3 lg:col-span-8">
        <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="font-mono text-xs font-bold text-[var(--ink-2)]">
            {isCropInteractive
              ? 'Drag inside box to move · Drag bottom-right corner to resize'
              : MODE_LABELS.find((m) => m.id === mode)?.label}
          </span>
          <div className="flex flex-wrap gap-2">
            {!isComposerMode(mode) && (
              <BrutalButton size="sm" onClick={() => void handleCopy()}>
                <Copy className="h-3.5 w-3.5" />
                Copy PNG
              </BrutalButton>
            )}
            <BrutalButton size="sm" variant="primary" onClick={() => void handleDownload()}>
              {mode === 'image-split' || ((mode === 'batch-crop' || mode === 'batch-rotate') && entries.length > 1) ? (
                <Archive className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {mode === 'image-split'
                ? `Download ${splitRows * splitCols} Slices (ZIP)`
                : (mode === 'batch-crop' || mode === 'batch-rotate') && entries.length > 1
                ? `Download All (${entries.length}) ZIP`
                : 'Download PNG'}
            </BrutalButton>
          </div>
        </div>

        <div className="brutal-card checker-bg flex min-h-[420px] items-center justify-center overflow-hidden p-4">
          <canvas
            ref={previewCanvasRef}
            className={`max-h-[600px] max-w-full rounded-[var(--r)] shadow-[var(--sh)] ${
              isCropInteractive ? 'cursor-crosshair' : ''
            }`}
            style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
            onPointerDown={(e) => {
              if (!isCropInteractive || !activeEntry) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width;
              const ny = (e.clientY - rect.top) / rect.height;
              const nearCorner =
                Math.abs(nx - (crop.x + crop.w)) < 0.06 &&
                Math.abs(ny - (crop.y + crop.h)) < 0.06;
              cropDragRef.current = {
                kind: nearCorner ? 'se' : 'move',
                startX: nx,
                startY: ny,
                orig: { ...crop },
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!cropDragRef.current.kind || !activeEntry) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width;
              const ny = (e.clientY - rect.top) / rect.height;
              const dx = nx - cropDragRef.current.startX;
              const dy = ny - cropDragRef.current.startY;
              const orig = cropDragRef.current.orig;

              if (cropDragRef.current.kind === 'move') {
                setCrop({
                  ...orig,
                  x: clamp(orig.x + dx, 0, 1 - orig.w),
                  y: clamp(orig.y + dy, 0, 1 - orig.h),
                });
              } else {
                const found = ASPECT_RATIOS.find((a) => a.id === aspectId);
                let nw = clamp(orig.w + dx, 0.05, 1 - orig.x);
                let nh = clamp(orig.h + dy, 0.05, 1 - orig.y);
                if (found?.ratio) {
                  const imgAspect = activeEntry.width / activeEntry.height;
                  nh = (nw * imgAspect) / found.ratio;
                  if (nh > 1 - orig.y) {
                    nh = 1 - orig.y;
                    nw = (nh * found.ratio) / imgAspect;
                  }
                }
                setCrop({ ...orig, w: clamp(nw, 0.05, 1 - orig.x), h: clamp(nh, 0.05, 1 - orig.y) });
              }
            }}
            onPointerUp={() => {
              cropDragRef.current.kind = null;
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default ImageGeometryEngine;
