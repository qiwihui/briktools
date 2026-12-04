import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  Download,
  EyeOff,
  FilePlus,
  Grid,
  Highlighter,
  Lock,
  MousePointer,
  Palette,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  FileDropzone,
  Modal,
  triggerBlobDownload,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';
import {
  canvasToBlob,
  clamp,
  copyCanvasToClipboard,
  createSampleGradientCanvas,
  drawRoundedRectPath,
  extensionForMime,
  loadImageFromBlob,
  loadImageFromUrl,
  renderPerspectiveCanvas,
  stripExtension,
} from './imageUtils';

type StudioTool =
  | 'design'
  | 'select'
  | 'arrow'
  | 'text'
  | 'box'
  | 'highlight'
  | 'redact'
  | 'pixelate';

type FrameKind = 'none' | 'macos' | 'windows' | 'browser' | 'phone' | 'laptop';
type BgMode = 'gradient' | 'solid' | 'blur' | 'none';
type AspectChoice = 'auto' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';

interface GradientPreset {
  id: string;
  label: string;
  start: string;
  end: string;
  angle: number;
}

const GRADIENT_PRESETS: GradientPreset[] = [
  { id: 'dusk', label: 'Dusk', start: '#3554f5', end: '#fa89ba', angle: 135 },
  { id: 'ocean', label: 'Ocean', start: '#1d4ed8', end: '#7cdbe4', angle: 120 },
  { id: 'ember', label: 'Ember', start: '#d4291b', end: '#fab775', angle: 135 },
  { id: 'mint', label: 'Mint', start: '#12804a', end: '#8be4b6', angle: 140 },
  { id: 'slate', label: 'Slate', start: '#1f2937', end: '#64748b', angle: 150 },
  { id: 'aurora', label: 'Aurora', start: '#312e81', end: '#10b981', angle: 125 },
];

interface Annotation {
  id: string;
  kind: 'arrow' | 'text' | 'box' | 'highlight' | 'redact' | 'pixelate';
  x: number; // normalized 0..1 relative to screenshot image
  y: number;
  w: number; // for arrow: x2 = x + w, y2 = y + h
  h: number;
  color: string;
  strokeWidth: number;
  text?: string;
  fontSize?: number;
}

interface StudioDesignState {
  bgMode: BgMode;
  bgPresetId: string;
  bgStart: string;
  bgEnd: string;
  bgAngle: number;
  bgSolid: string;
  frame: FrameKind;
  frameTheme: 'dark' | 'light';
  frameTitle: string;
  cornerRadius: number;
  paddingPct: number;
  shadow: number;
  aspect: AspectChoice;
  rotate: number;
  tiltH: number;
  tiltV: number;
  annotations: Annotation[];
}

function resolveInitialFrame(raw: unknown): FrameKind {
  const s = String(raw ?? '').toLowerCase();
  if (
    s === 'none' ||
    s === 'macos' ||
    s === 'windows' ||
    s === 'browser' ||
    s === 'phone' ||
    s === 'laptop'
  ) {
    return s;
  }
  return 'macos';
}

const LEFT_TOOLS: { id: StudioTool; label: string; icon: React.ReactNode }[] = [
  { id: 'design', label: 'Design', icon: <Palette className="h-4 w-4" /> },
  { id: 'select', label: 'Select', icon: <MousePointer className="h-4 w-4" /> },
  { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="h-4 w-4" /> },
  { id: 'text', label: 'Text', icon: <Type className="h-4 w-4" /> },
  { id: 'box', label: 'Box', icon: <Square className="h-4 w-4" /> },
  { id: 'highlight', label: 'Highlight', icon: <Highlighter className="h-4 w-4" /> },
  { id: 'redact', label: 'Redact', icon: <EyeOff className="h-4 w-4" /> },
  { id: 'pixelate', label: 'Pixelate', icon: <Grid className="h-4 w-4" /> },
];

const ASPECT_RATIO_NUM: Record<Exclude<AspectChoice, 'auto'>, number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '4:5': 4 / 5,
  '9:16': 9 / 16,
};

function drawFramedScreenshot(
  img: HTMLImageElement,
  state: StudioDesignState
): { canvas: HTMLCanvasElement; imgRect: { x: number; y: number; w: number; h: number } } {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;

  // Build annotated screenshot layer first
  const shotCanvas = document.createElement('canvas');
  shotCanvas.width = iw;
  shotCanvas.height = ih;
  const sCtx = shotCanvas.getContext('2d');
  if (sCtx) {
    sCtx.drawImage(img, 0, 0, iw, ih);
    for (const ann of state.annotations) {
      const ax = ann.x * iw;
      const ay = ann.y * ih;
      const aw = ann.w * iw;
      const ah = ann.h * ih;

      if (ann.kind === 'redact') {
        sCtx.fillStyle = ann.color || '#111111';
        sCtx.fillRect(ax, ay, aw, ah);
      } else if (ann.kind === 'pixelate') {
        const bx = clamp(Math.round(ax), 0, iw - 1);
        const by = clamp(Math.round(ay), 0, ih - 1);
        const bw = clamp(Math.round(aw), 2, iw - bx);
        const bh = clamp(Math.round(ah), 2, ih - by);
        const block = Math.max(8, Math.round(Math.min(iw, ih) * 0.025));
        const sw = Math.max(1, Math.ceil(bw / block));
        const sh = Math.max(1, Math.ceil(bh / block));
        const tmp = document.createElement('canvas');
        tmp.width = sw;
        tmp.height = sh;
        tmp.getContext('2d')?.drawImage(shotCanvas, bx, by, bw, bh, 0, 0, sw, sh);
        sCtx.save();
        sCtx.imageSmoothingEnabled = false;
        sCtx.drawImage(tmp, 0, 0, sw, sh, bx, by, bw, bh);
        sCtx.restore();
      } else if (ann.kind === 'highlight') {
        sCtx.save();
        sCtx.fillStyle = ann.color || '#fadd7c';
        sCtx.globalAlpha = 0.42;
        sCtx.fillRect(ax, ay, aw, ah);
        sCtx.restore();
      } else if (ann.kind === 'box') {
        sCtx.save();
        sCtx.strokeStyle = ann.color || '#d4291b';
        sCtx.lineWidth = Math.max(2, ann.strokeWidth);
        drawRoundedRectPath(sCtx, ax, ay, aw, ah, 6);
        sCtx.stroke();
        sCtx.restore();
      } else if (ann.kind === 'arrow') {
        const x1 = ax;
        const y1 = ay;
        const x2 = ax + aw;
        const y2 = ay + ah;
        const headLen = Math.max(14, ann.strokeWidth * 4);
        const angle = Math.atan2(y2 - y1, x2 - x1);
        sCtx.save();
        sCtx.strokeStyle = ann.color || '#d4291b';
        sCtx.fillStyle = ann.color || '#d4291b';
        sCtx.lineWidth = Math.max(2, ann.strokeWidth);
        sCtx.lineCap = 'round';
        sCtx.beginPath();
        sCtx.moveTo(x1, y1);
        sCtx.lineTo(x2, y2);
        sCtx.stroke();

        sCtx.beginPath();
        sCtx.moveTo(x2, y2);
        sCtx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
        sCtx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
        sCtx.closePath();
        sCtx.fill();
        sCtx.restore();
      } else if (ann.kind === 'text' && ann.text) {
        const fs = ann.fontSize || Math.max(20, Math.round(ih * 0.045));
        sCtx.save();
        sCtx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
        sCtx.textBaseline = 'middle';
        sCtx.textAlign = 'left';
        sCtx.lineWidth = Math.max(3, fs * 0.14);
        sCtx.strokeStyle = '#111111';
        sCtx.fillStyle = ann.color || '#ffffff';
        sCtx.strokeText(ann.text, ax, ay);
        sCtx.fillText(ann.text, ax, ay);
        sCtx.restore();
      }
    }
  }

  // Frame chrome dimensions
  const isDark = state.frameTheme === 'dark';
  const barBg = isDark ? '#1e1e1e' : '#f4f2ee';
  const barFg = isDark ? '#e5e5e5' : '#2b2a27';
  const chromeTop =
    state.frame === 'macos' || state.frame === 'windows'
      ? Math.max(32, Math.round(ih * 0.06))
      : state.frame === 'browser'
      ? Math.max(44, Math.round(ih * 0.08))
      : state.frame === 'phone'
      ? Math.max(36, Math.round(ih * 0.055))
      : state.frame === 'laptop'
      ? Math.max(24, Math.round(iw * 0.025))
      : 0;
  const bezelSide =
    state.frame === 'phone' || state.frame === 'laptop'
      ? Math.max(14, Math.round(iw * 0.024))
      : 0;
  const chromeBottom =
    state.frame === 'phone'
      ? Math.max(26, Math.round(ih * 0.045))
      : state.frame === 'laptop'
      ? Math.max(26, Math.round(iw * 0.032))
      : 0;

  const cardW = iw + bezelSide * 2;
  const cardH = ih + chromeTop + chromeBottom;
  const cardCanvas = document.createElement('canvas');
  cardCanvas.width = cardW;
  cardCanvas.height = cardH;
  const cCtx = cardCanvas.getContext('2d');

  if (cCtx) {
    cCtx.save();
    drawRoundedRectPath(cCtx, 0, 0, cardW, cardH, state.cornerRadius);
    cCtx.clip();

    if (state.frame === 'phone' || state.frame === 'laptop') {
      cCtx.fillStyle = isDark ? '#111113' : '#e5e2dc';
      cCtx.fillRect(0, 0, cardW, cardH);
    }

    if (chromeTop > 0 && (state.frame === 'macos' || state.frame === 'windows' || state.frame === 'browser')) {
      cCtx.fillStyle = barBg;
      cCtx.fillRect(0, 0, cardW, chromeTop);
      cCtx.strokeStyle = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
      cCtx.beginPath();
      cCtx.moveTo(0, chromeTop);
      cCtx.lineTo(cardW, chromeTop);
      cCtx.stroke();
    }

    if (state.frame === 'macos' || state.frame === 'browser') {
      const dotR = Math.max(4, Math.round(chromeTop * 0.16));
      const cy = state.frame === 'browser' ? chromeTop * 0.5 : chromeTop / 2;
      const startX = Math.max(16, dotR * 2.5);
      ['#ff5f56', '#ffbd2e', '#27c93f'].forEach((col, idx) => {
        cCtx.fillStyle = col;
        cCtx.beginPath();
        cCtx.arc(startX + idx * dotR * 3.1, cy, dotR, 0, Math.PI * 2);
        cCtx.fill();
      });

      if (state.frame === 'browser') {
        const pillW = Math.min(cardW * 0.55, 420);
        const pillH = Math.max(20, Math.round(chromeTop * 0.55));
        const px = (cardW - pillW) / 2;
        const py = (chromeTop - pillH) / 2;
        cCtx.fillStyle = isDark ? '#2b2b2b' : '#ffffff';
        drawRoundedRectPath(cCtx, px, py, pillW, pillH, pillH / 2);
        cCtx.fill();
        cCtx.fillStyle = barFg;
        cCtx.globalAlpha = 0.72;
        cCtx.font = `600 ${Math.max(11, Math.round(pillH * 0.48))}px ui-monospace, monospace`;
        cCtx.textAlign = 'center';
        cCtx.textBaseline = 'middle';
        cCtx.fillText(state.frameTitle || 'https://jellytools.qiwihui.com', cardW / 2, chromeTop / 2, pillW - 24);
        cCtx.globalAlpha = 1;
      } else if (state.frameTitle) {
        cCtx.fillStyle = barFg;
        cCtx.globalAlpha = 0.75;
        cCtx.font = `600 ${Math.max(11, Math.round(chromeTop * 0.36))}px Inter, sans-serif`;
        cCtx.textAlign = 'center';
        cCtx.textBaseline = 'middle';
        cCtx.fillText(state.frameTitle, cardW / 2, chromeTop / 2, cardW * 0.5);
        cCtx.globalAlpha = 1;
      }
    } else if (state.frame === 'windows') {
      if (state.frameTitle) {
        cCtx.fillStyle = barFg;
        cCtx.font = `600 ${Math.max(11, Math.round(chromeTop * 0.36))}px Inter, sans-serif`;
        cCtx.textAlign = 'left';
        cCtx.textBaseline = 'middle';
        cCtx.fillText(state.frameTitle, 16, chromeTop / 2, cardW * 0.6);
      }
      cCtx.strokeStyle = barFg;
      cCtx.lineWidth = Math.max(1.5, chromeTop * 0.05);
      const yMid = chromeTop / 2;
      const g = Math.max(8, chromeTop * 0.28);
      // Minimize
      cCtx.beginPath();
      cCtx.moveTo(cardW - g * 4.5, yMid);
      cCtx.lineTo(cardW - g * 3.7, yMid);
      cCtx.stroke();
      // Maximize
      cCtx.strokeRect(cardW - g * 3, yMid - g * 0.35, g * 0.7, g * 0.7);
      // Close
      cCtx.beginPath();
      cCtx.moveTo(cardW - g * 1.6, yMid - g * 0.35);
      cCtx.lineTo(cardW - g * 0.9, yMid + g * 0.35);
      cCtx.moveTo(cardW - g * 0.9, yMid - g * 0.35);
      cCtx.lineTo(cardW - g * 1.6, yMid + g * 0.35);
      cCtx.stroke();
    } else if (state.frame === 'phone') {
      // Dynamic island pill
      const pillW = Math.max(60, cardW * 0.24);
      const pillH = Math.max(14, chromeTop * 0.45);
      cCtx.fillStyle = '#000000';
      drawRoundedRectPath(cCtx, (cardW - pillW) / 2, (chromeTop - pillH) / 2, pillW, pillH, pillH / 2);
      cCtx.fill();
    } else if (state.frame === 'laptop') {
      // Webcam dot + base lip
      cCtx.fillStyle = '#3f3f46';
      cCtx.beginPath();
      cCtx.arc(cardW / 2, chromeTop / 2, Math.max(3, chromeTop * 0.18), 0, Math.PI * 2);
      cCtx.fill();
      cCtx.fillStyle = isDark ? '#52525b' : '#cbd5e1';
      cCtx.fillRect(0, cardH - chromeBottom * 0.55, cardW, chromeBottom * 0.55);
    }

    cCtx.drawImage(shotCanvas, bezelSide, chromeTop);
    cCtx.restore();
  }

  // Apply perspective tilt to cardCanvas
  const warpedCard = renderPerspectiveCanvas(cardCanvas, state.tiltH, state.tiltV);

  // Outer canvas sizing with padding & aspect ratio
  const padPx = Math.round(Math.max(warpedCard.width, warpedCard.height) * (state.paddingPct / 100));
  let outW = warpedCard.width + padPx * 2;
  let outH = warpedCard.height + padPx * 2;

  if (state.aspect !== 'auto') {
    const targetRatio = ASPECT_RATIO_NUM[state.aspect];
    if (outW / outH < targetRatio) {
      outW = Math.round(outH * targetRatio);
    } else {
      outH = Math.round(outW / targetRatio);
    }
  }

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  if (!ctx) return { canvas: out, imgRect: { x: 0, y: 0, w: outW, h: outH } };

  // Draw Background
  if (state.bgMode === 'gradient') {
    const rad = (state.bgAngle * Math.PI) / 180;
    const cx = outW / 2;
    const cy = outH / 2;
    const r = Math.hypot(outW, outH) / 2;
    const g = ctx.createLinearGradient(
      cx - Math.cos(rad) * r,
      cy - Math.sin(rad) * r,
      cx + Math.cos(rad) * r,
      cy + Math.sin(rad) * r
    );
    g.addColorStop(0, state.bgStart);
    g.addColorStop(1, state.bgEnd);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, outW, outH);
  } else if (state.bgMode === 'solid') {
    ctx.fillStyle = state.bgSolid;
    ctx.fillRect(0, 0, outW, outH);
  } else if (state.bgMode === 'blur') {
    ctx.save();
    const s = Math.max(outW / iw, outH / ih) * 1.15;
    ctx.filter = 'blur(38px) brightness(0.88)';
    ctx.drawImage(img, (outW - iw * s) / 2, (outH - ih * s) / 2, iw * s, ih * s);
    ctx.restore();
  }

  // Draw warped card centered with optional rotation + shadow
  const dx = (outW - warpedCard.width) / 2;
  const dy = (outH - warpedCard.height) / 2;

  ctx.save();
  if (state.shadow > 0) {
    ctx.shadowColor = `rgba(0, 0, 0, ${clamp(state.shadow / 130, 0, 0.72)})`;
    ctx.shadowBlur = Math.round(state.shadow * 0.9);
    ctx.shadowOffsetY = Math.round(state.shadow * 0.35);
  }
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((state.rotate * Math.PI) / 180);
  ctx.drawImage(warpedCard, -warpedCard.width / 2, -warpedCard.height / 2);
  ctx.restore();

  return {
    canvas: out,
    imgRect: {
      x: dx + bezelSide,
      y: dy + chromeTop,
      w: iw,
      h: ih,
    },
  };
}

const ScreenshotStudioEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const initialFrame = useMemo(
    () => resolveInitialFrame(tool.preset?.frame),
    [tool.preset?.frame]
  );

  const makeInitialDesign = useCallback(
    (frame: FrameKind): StudioDesignState => ({
      bgMode: 'gradient',
      bgPresetId: 'dusk',
      bgStart: GRADIENT_PRESETS[0].start,
      bgEnd: GRADIENT_PRESETS[0].end,
      bgAngle: GRADIENT_PRESETS[0].angle,
      bgSolid: '#e4ddd0',
      frame,
      frameTheme: 'dark',
      frameTitle: frame === 'browser' ? 'https://jellytools.qiwihui.com' : 'Screenshot',
      cornerRadius: 16,
      paddingPct: 12,
      shadow: 42,
      aspect: 'auto',
      rotate: 0,
      tiltH: 0,
      tiltV: 0,
      annotations: [],
    }),
    []
  );

  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState('screenshot');
  const [activeTool, setActiveTool] = useState<StudioTool>('design');
  const [annColor, setAnnColor] = useState('#d4291b');
  const [annStroke, setAnnStroke] = useState(5);
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);

  const [design, setDesign] = useState<StudioDesignState>(() =>
    makeInitialDesign(initialFrame)
  );
  const [history, setHistory] = useState<StudioDesignState[]>([]);
  const [future, setFuture] = useState<StudioDesignState[]>([]);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportMime, setExportMime] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [exportQuality, setExportQuality] = useState(92);
  const [exportScale, setExportScale] = useState(1);
  const [exportWidth, setExportWidth] = useState(1200);
  const [exportHeight, setExportHeight] = useState(800);
  const [exportLockAspect, setExportLockAspect] = useState(true);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgRectRef = useRef<{ x: number; y: number; w: number; h: number; cw: number; ch: number }>({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    cw: 1,
    ch: 1,
  });
  const [draftAnn, setDraftAnn] = useState<Annotation | null>(null);
  const dragRef = useRef<{
    mode: 'draw' | 'move' | null;
    sx: number;
    sy: number;
    annId?: string;
    origX?: number;
    origY?: number;
  }>({ mode: null, sx: 0, sy: 0 });

  const commitDesign = useCallback(
    (updater: (prev: StudioDesignState) => StudioDesignState) => {
      setDesign((prev) => {
        const next = updater(prev);
        setHistory((h) => [...h.slice(-29), prev]);
        setFuture([]);
        return next;
      });
    },
    []
  );

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [design, ...f]);
      setDesign(prev);
      return h.slice(0, -1);
    });
  };

  const redo = () => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setHistory((h) => [...h, design]);
      setDesign(next);
      return f.slice(1);
    });
  };

  const loadFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      try {
        const res = await loadImageFromBlob(f, f.name);
        setSourceImg(res.img);
        setFileName(stripExtension(f.name));
        showToast(`Loaded ${f.name} (${res.width}×${res.height})`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to decode screenshot');
      }
    },
    [showToast]
  );

  const loadSample = useCallback(async () => {
    const sample = createSampleGradientCanvas(1080, 680);
    const img = await loadImageFromUrl(sample.toDataURL('image/png'));
    setSourceImg(img);
    setFileName('sample-screenshot');
  }, []);

  useEffect(() => {
    if (initialFile) void loadFiles([initialFile]);
  }, [initialFile, loadFiles]);

  useEffect(() => {
    setDesign((d) => ({ ...d, frame: initialFrame }));
  }, [initialFrame]);

  useEffect(() => {
    if (!sourceImg || !previewCanvasRef.current) return;
    const renderState = draftAnn
      ? { ...design, annotations: [...design.annotations, draftAnn] }
      : design;
    const { canvas: rendered, imgRect } = drawFramedScreenshot(sourceImg, renderState);
    const dest = previewCanvasRef.current;
    dest.width = rendered.width;
    dest.height = rendered.height;
    dest.getContext('2d')?.drawImage(rendered, 0, 0);
    imgRectRef.current = {
      ...imgRect,
      cw: rendered.width,
      ch: rendered.height,
    };
  }, [sourceImg, design, draftAnn]);

  useEffect(() => {
    if (!sourceImg) {
      onStatusChange?.(`Screenshot Studio (${initialFrame}) · Waiting for screenshot`);
      return;
    }
    const { cw, ch } = imgRectRef.current;
    onStatusChange?.(
      `${design.frame.toUpperCase()} frame · ${cw}×${ch}px · ${design.annotations.length} annotations`
    );
  }, [sourceImg, design.frame, design.annotations.length, initialFrame, onStatusChange]);

  const openExportModal = () => {
    if (!sourceImg) return;
    const { canvas } = drawFramedScreenshot(sourceImg, design);
    setExportScale(1);
    setExportWidth(canvas.width);
    setExportHeight(canvas.height);
    setExportOpen(true);
  };

  const buildScaledExportCanvas = () => {
    if (!sourceImg) return null;
    const { canvas } = drawFramedScreenshot(sourceImg, design);
    if (exportWidth === canvas.width && exportHeight === canvas.height) return canvas;
    const scaled = document.createElement('canvas');
    scaled.width = Math.max(1, exportWidth);
    scaled.height = Math.max(1, exportHeight);
    const ctx = scaled.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
    }
    return scaled;
  };

  const toNormalizedShotCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { x, y, w, h, cw, ch } = imgRectRef.current;
    const px = ((e.clientX - rect.left) / rect.width) * cw;
    const py = ((e.clientY - rect.top) / rect.height) * ch;
    return {
      nx: clamp((px - x) / Math.max(1, w), 0, 1),
      ny: clamp((py - y) / Math.max(1, h), 0, 1),
    };
  };

  const selectedAnnotation = design.annotations.find((a) => a.id === selectedAnnId) ?? null;

  if (!sourceImg) {
    return (
      <div className="space-y-4">
        <FileDropzone
          accept="image/*"
          initialFile={initialFile}
          title="Drop a screenshot to frame & annotate"
          subtitle={`Initialized with ${initialFrame.toUpperCase()} frame · Processed 100% locally`}
          onFiles={loadFiles}
        />
        <div className="flex justify-center">
          <BrutalButton size="sm" onClick={() => void loadSample()}>
            Try with sample screenshot
          </BrutalButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <BrutalButton size="sm" disabled={!history.length} onClick={undo}>
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </BrutalButton>
          <BrutalButton size="sm" disabled={!future.length} onClick={redo}>
            <Redo2 className="h-3.5 w-3.5" />
            Redo
          </BrutalButton>
          <BrutalButton
            size="sm"
            onClick={() => {
              setSourceImg(null);
              setDesign(makeInitialDesign(initialFrame));
              setHistory([]);
              setFuture([]);
            }}
          >
            <FilePlus className="h-3.5 w-3.5" />
            New
          </BrutalButton>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <BrutalButton
            size="sm"
            onClick={async () => {
              const { canvas } = drawFramedScreenshot(sourceImg, design);
              const ok = await copyCanvasToClipboard(canvas);
              showToast(ok ? 'Copied PNG to clipboard' : 'Clipboard copy unavailable');
            }}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy PNG
          </BrutalButton>
          <BrutalButton size="sm" variant="primary" onClick={openExportModal}>
            <Download className="h-3.5 w-3.5" />
            Export
          </BrutalButton>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* 8 Left-Rail Tools */}
        <div className="brutal-card p-2 flex flex-row flex-wrap gap-1 lg:col-span-1 lg:flex-col">
          {LEFT_TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTool(t.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-[var(--r)] border-[1.5px] px-2 py-2 text-[10px] font-bold transition-all cursor-pointer ${
                activeTool === t.id
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-[var(--sh-sm)]'
                  : 'border-transparent hover:border-[var(--ink)] hover:bg-[var(--surface-2)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Canvas Center */}
        <div className="lg:col-span-7">
          <div className="brutal-card checker-bg flex min-h-[460px] items-center justify-center overflow-hidden p-4">
            <canvas
              ref={previewCanvasRef}
              className={`max-h-[600px] max-w-full rounded-[var(--r)] shadow-[var(--sh)] ${
                activeTool === 'design'
                  ? ''
                  : activeTool === 'select'
                  ? 'cursor-pointer'
                  : 'cursor-crosshair'
              }`}
              style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
              onPointerDown={(e) => {
                const { nx, ny } = toNormalizedShotCoords(e);
                if (activeTool === 'design') return;

                if (activeTool === 'select') {
                  const hit = [...design.annotations]
                    .reverse()
                    .find((a) => {
                      const minX = Math.min(a.x, a.x + a.w) - 0.03;
                      const maxX = Math.max(a.x, a.x + a.w) + 0.03;
                      const minY = Math.min(a.y, a.y + a.h) - 0.03;
                      const maxY = Math.max(a.y, a.y + a.h) + 0.03;
                      return nx >= minX && nx <= maxX && ny >= minY && ny <= maxY;
                    });
                  setSelectedAnnId(hit?.id ?? null);
                  if (hit) {
                    dragRef.current = {
                      mode: 'move',
                      sx: nx,
                      sy: ny,
                      annId: hit.id,
                      origX: hit.x,
                      origY: hit.y,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                  return;
                }

                if (activeTool === 'text') {
                  const newAnn: Annotation = {
                    id: `ann-${Date.now()}`,
                    kind: 'text',
                    x: nx,
                    y: ny,
                    w: 0.2,
                    h: 0.06,
                    color: annColor,
                    strokeWidth: annStroke,
                    text: 'Callout',
                    fontSize: 36,
                  };
                  commitDesign((d) => ({ ...d, annotations: [...d.annotations, newAnn] }));
                  setSelectedAnnId(newAnn.id);
                  setActiveTool('select');
                  return;
                }

                dragRef.current = { mode: 'draw', sx: nx, sy: ny };
                setDraftAnn({
                  id: 'draft',
                  kind: activeTool,
                  x: nx,
                  y: ny,
                  w: 0.01,
                  h: 0.01,
                  color:
                    activeTool === 'highlight'
                      ? '#fadd7c'
                      : activeTool === 'redact'
                      ? '#111111'
                      : annColor,
                  strokeWidth: annStroke,
                });
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.mode) return;
                const { nx, ny } = toNormalizedShotCoords(e);
                if (dragRef.current.mode === 'move' && dragRef.current.annId) {
                  const dx = nx - dragRef.current.sx;
                  const dy = ny - dragRef.current.sy;
                  setDesign((prev) => ({
                    ...prev,
                    annotations: prev.annotations.map((a) =>
                      a.id === dragRef.current.annId
                        ? {
                            ...a,
                            x: clamp((dragRef.current.origX ?? a.x) + dx, 0, 1),
                            y: clamp((dragRef.current.origY ?? a.y) + dy, 0, 1),
                          }
                        : a
                    ),
                  }));
                  return;
                }

                if (dragRef.current.mode === 'draw' && draftAnn) {
                  if (draftAnn.kind === 'arrow') {
                    setDraftAnn({
                      ...draftAnn,
                      w: nx - dragRef.current.sx,
                      h: ny - dragRef.current.sy,
                    });
                  } else {
                    setDraftAnn({
                      ...draftAnn,
                      x: Math.min(dragRef.current.sx, nx),
                      y: Math.min(dragRef.current.sy, ny),
                      w: Math.max(0.01, Math.abs(nx - dragRef.current.sx)),
                      h: Math.max(0.01, Math.abs(ny - dragRef.current.sy)),
                    });
                  }
                }
              }}
              onPointerUp={() => {
                if (dragRef.current.mode === 'draw' && draftAnn) {
                  if (Math.hypot(draftAnn.w, draftAnn.h) > 0.02) {
                    const created = { ...draftAnn, id: `ann-${Date.now()}` };
                    commitDesign((d) => ({ ...d, annotations: [...d.annotations, created] }));
                  }
                  setDraftAnn(null);
                }
                dragRef.current.mode = null;
              }}
            />
          </div>
        </div>

        {/* Inspector Right */}
        <div className="space-y-3 lg:col-span-4">
          {activeTool !== 'design' && (
            <div className="brutal-card p-3.5 space-y-2.5">
              <div className="mono-label text-[var(--ink-2)]">
                Tool: {activeTool.toUpperCase()}
              </div>
              {activeTool !== 'select' && (
                <>
                  <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                    <span>Color</span>
                    <input
                      type="color"
                      value={annColor}
                      onChange={(e) => setAnnColor(e.target.value)}
                      className="h-8 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                  <BrutalSlider
                    label="Stroke thickness"
                    value={annStroke}
                    min={2}
                    max={16}
                    defaultValue={5}
                    unit="px"
                    onChange={setAnnStroke}
                  />
                </>
              )}

              {selectedAnnotation && (
                <div className="space-y-2 border-t border-[var(--line-soft)] pt-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Selected: {selectedAnnotation.kind}</span>
                    <BrutalButton
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        commitDesign((d) => ({
                          ...d,
                          annotations: d.annotations.filter((a) => a.id !== selectedAnnotation.id),
                        }));
                        setSelectedAnnId(null);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </BrutalButton>
                  </div>
                  {selectedAnnotation.kind === 'text' && (
                    <BrutalInput
                      label="Callout text"
                      value={selectedAnnotation.text ?? ''}
                      onChange={(e) =>
                        setDesign((d) => ({
                          ...d,
                          annotations: d.annotations.map((a) =>
                            a.id === selectedAnnotation.id ? { ...a, text: e.target.value } : a
                          ),
                        }))
                      }
                    />
                  )}
                </div>
              )}

              {design.annotations.length > 0 && (
                <BrutalButton
                  size="sm"
                  variant="ghost"
                  onClick={() => commitDesign((d) => ({ ...d, annotations: [] }))}
                >
                  Clear all annotations ({design.annotations.length})
                </BrutalButton>
              )}
            </div>
          )}

          {/* Background */}
          <div className="brutal-card p-3.5 space-y-2.5">
            <BrutalSelect
              label="Background"
              value={design.bgMode}
              onChange={(e) =>
                commitDesign((d) => ({ ...d, bgMode: e.target.value as BgMode }))
              }
            >
              <option value="gradient">Gradient</option>
              <option value="solid">Solid Color</option>
              <option value="blur">Blurred Screenshot</option>
              <option value="none">Transparent (None)</option>
            </BrutalSelect>

            {design.bgMode === 'gradient' && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {GRADIENT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        commitDesign((d) => ({
                          ...d,
                          bgPresetId: p.id,
                          bgStart: p.start,
                          bgEnd: p.end,
                          bgAngle: p.angle,
                        }))
                      }
                      className={`cursor-pointer rounded border-[1.5px] px-2 py-1.5 text-[11px] font-bold text-white ${
                        design.bgPresetId === p.id ? 'border-[var(--ink)] ring-2 ring-[var(--ink)]' : 'border-transparent'
                      }`}
                      style={{
                        background: `linear-gradient(${p.angle}deg, ${p.start}, ${p.end})`,
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                    <span>Start</span>
                    <input
                      type="color"
                      value={design.bgStart}
                      onChange={(e) =>
                        commitDesign((d) => ({ ...d, bgStart: e.target.value, bgPresetId: 'custom' }))
                      }
                      className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                    <span>End</span>
                    <input
                      type="color"
                      value={design.bgEnd}
                      onChange={(e) =>
                        commitDesign((d) => ({ ...d, bgEnd: e.target.value, bgPresetId: 'custom' }))
                      }
                      className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                </div>
                <BrutalSlider
                  label="Gradient angle"
                  value={design.bgAngle}
                  min={0}
                  max={360}
                  defaultValue={135}
                  unit="°"
                  onChange={(v) => setDesign((d) => ({ ...d, bgAngle: v }))}
                />
              </>
            )}

            {design.bgMode === 'solid' && (
              <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                <span>Solid color</span>
                <input
                  type="color"
                  value={design.bgSolid}
                  onChange={(e) =>
                    commitDesign((d) => ({ ...d, bgSolid: e.target.value }))
                  }
                  className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                />
              </label>
            )}
          </div>

          {/* Frame */}
          <div className="brutal-card p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <BrutalSelect
                label="Window / Device Frame"
                value={design.frame}
                onChange={(e) =>
                  commitDesign((d) => ({ ...d, frame: e.target.value as FrameKind }))
                }
              >
                <option value="none">None</option>
                <option value="macos">macOS</option>
                <option value="windows">Windows</option>
                <option value="browser">Browser</option>
                <option value="phone">Phone</option>
                <option value="laptop">Laptop</option>
              </BrutalSelect>
              <BrutalSelect
                label="Theme"
                value={design.frameTheme}
                onChange={(e) =>
                  commitDesign((d) => ({
                    ...d,
                    frameTheme: e.target.value as 'dark' | 'light',
                  }))
                }
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </BrutalSelect>
            </div>
            {(design.frame === 'macos' || design.frame === 'windows' || design.frame === 'browser') && (
              <BrutalInput
                label={design.frame === 'browser' ? 'Address bar URL' : 'Window title'}
                value={design.frameTitle}
                onChange={(e) => setDesign((d) => ({ ...d, frameTitle: e.target.value }))}
              />
            )}
            <BrutalSlider
              label="Corner radius"
              value={design.cornerRadius}
              min={0}
              max={48}
              defaultValue={16}
              unit="px"
              onChange={(v) => setDesign((d) => ({ ...d, cornerRadius: v }))}
            />
          </div>

          {/* Layout & Perspective */}
          <div className="brutal-card p-3.5 space-y-2.5">
            <BrutalSelect
              label="Canvas aspect"
              value={design.aspect}
              onChange={(e) =>
                commitDesign((d) => ({ ...d, aspect: e.target.value as AspectChoice }))
              }
            >
              <option value="auto">Auto (Fit screenshot)</option>
              <option value="16:9">16:9 Widescreen</option>
              <option value="4:3">4:3 Standard</option>
              <option value="1:1">1:1 Square</option>
              <option value="4:5">4:5 Portrait</option>
              <option value="9:16">9:16 Story</option>
            </BrutalSelect>
            <BrutalSlider
              label="Padding"
              value={design.paddingPct}
              min={0}
              max={35}
              defaultValue={12}
              unit="%"
              onChange={(v) => setDesign((d) => ({ ...d, paddingPct: v }))}
            />
            <BrutalSlider
              label="Drop shadow"
              value={design.shadow}
              min={0}
              max={100}
              defaultValue={42}
              onChange={(v) => setDesign((d) => ({ ...d, shadow: v }))}
            />
            <BrutalSlider
              label="Rotate"
              value={design.rotate}
              min={-25}
              max={25}
              defaultValue={0}
              unit="°"
              onChange={(v) => setDesign((d) => ({ ...d, rotate: v }))}
            />
            <div className="grid grid-cols-2 gap-2">
              <BrutalSlider
                label="Tilt H"
                value={design.tiltH}
                min={-25}
                max={25}
                defaultValue={0}
                onChange={(v) => setDesign((d) => ({ ...d, tiltH: v }))}
              />
              <BrutalSlider
                label="Tilt V"
                value={design.tiltV}
                min={-25}
                max={25}
                defaultValue={0}
                onChange={(v) => setDesign((d) => ({ ...d, tiltV: v }))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Export Modal */}
      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export Framed Screenshot"
      >
        <div className="space-y-3">
          <BrutalSelect
            label="Format"
            value={exportMime}
            onChange={(e) =>
              setExportMime(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')
            }
          >
            <option value="image/png">PNG (Lossless & transparent)</option>
            <option value="image/webp">WebP</option>
            <option value="image/jpeg">JPEG</option>
          </BrutalSelect>

          {exportMime !== 'image/png' && (
            <BrutalSlider
              label="Quality"
              value={exportQuality}
              min={10}
              max={100}
              defaultValue={92}
              unit="%"
              onChange={setExportQuality}
            />
          )}

          <div className="flex flex-wrap gap-1.5">
            {[0.5, 1, 1.5, 2].map((s) => (
              <BrutalButton
                key={s}
                size="sm"
                variant={exportScale === s ? 'primary' : 'default'}
                onClick={() => {
                  const { canvas } = drawFramedScreenshot(sourceImg, design);
                  setExportScale(s);
                  setExportWidth(Math.round(canvas.width * s));
                  setExportHeight(Math.round(canvas.height * s));
                }}
              >
                {s}x
              </BrutalButton>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <BrutalInput
              label="Width (px)"
              type="number"
              min={16}
              max={8000}
              value={exportWidth}
              onChange={(e) => {
                const nw = Math.max(16, Number(e.target.value) || 16);
                setExportWidth(nw);
                if (exportLockAspect && exportWidth > 0) {
                  setExportHeight(Math.max(16, Math.round((nw * exportHeight) / exportWidth)));
                }
              }}
            />
            <BrutalInput
              label="Height (px)"
              type="number"
              min={16}
              max={8000}
              disabled={exportLockAspect}
              value={exportHeight}
              onChange={(e) => setExportHeight(Math.max(16, Number(e.target.value) || 16))}
            />
          </div>

          <BrutalButton size="sm" onClick={() => setExportLockAspect((v) => !v)}>
            {exportLockAspect ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            {exportLockAspect ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
          </BrutalButton>

          <div className="flex justify-end gap-2 pt-2">
            <BrutalButton
              size="sm"
              onClick={async () => {
                const c = buildScaledExportCanvas();
                if (!c) return;
                const ok = await copyCanvasToClipboard(c);
                showToast(ok ? 'Copied PNG to clipboard' : 'Clipboard copy unavailable');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy PNG
            </BrutalButton>
            <BrutalButton
              size="sm"
              variant="primary"
              onClick={async () => {
                const c = buildScaledExportCanvas();
                if (!c) return;
                const blob = await canvasToBlob(c, exportMime, exportQuality / 100);
                const ext = extensionForMime(exportMime);
                triggerBlobDownload(blob, `${fileName}-framed.${ext}`);
                setExportOpen(false);
                showToast(`Downloaded ${fileName}-framed.${ext}`);
              }}
            >
              <Download className="h-3.5 w-3.5" />
              Download .{extensionForMime(exportMime)}
            </BrutalButton>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default ScreenshotStudioEngine;
