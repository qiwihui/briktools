import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Circle,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FolderOpen,
  Frame,
  ImagePlus,
  Layers,
  Lock,
  Minus,
  MousePointer,
  Paintbrush,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalToggle,
  FileDropzone,
  Modal,
  triggerBlobDownload,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { loadProject, saveProject } from '../../store/db';
import type { ToolEngineProps } from '../../types/tool';
import {
  canvasToBlob,
  clamp,
  copyCanvasToClipboard,
  createSampleGradientCanvas,
  drawRoundedRectPath,
  extensionForMime,
  fileToDataUrl,
  loadImageFromUrl,
  renderPerspectiveCanvas,
  stripExtension,
} from './imageUtils';

type EditorTool =
  | 'select'
  | 'crop'
  | 'perspective'
  | 'adjust'
  | 'filters'
  | 'text'
  | 'rectangle'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'brush'
  | 'eraser'
  | 'frame'
  | 'layers';

const LEFT_RAIL_TOOLS: { id: EditorTool; label: string; icon: React.ReactNode }[] = [
  { id: 'select', label: 'Select', icon: <MousePointer className="h-4 w-4" /> },
  { id: 'crop', label: 'Crop', icon: <Crop className="h-4 w-4" /> },
  { id: 'perspective', label: 'Transform', icon: <RotateCw className="h-4 w-4" /> },
  { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal className="h-4 w-4" /> },
  { id: 'filters', label: 'Filters', icon: <Sparkles className="h-4 w-4" /> },
  { id: 'text', label: 'Text', icon: <Type className="h-4 w-4" /> },
  { id: 'rectangle', label: 'Rect', icon: <Square className="h-4 w-4" /> },
  { id: 'ellipse', label: 'Ellipse', icon: <Circle className="h-4 w-4" /> },
  { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="h-4 w-4" /> },
  { id: 'line', label: 'Line', icon: <Minus className="h-4 w-4" /> },
  { id: 'brush', label: 'Brush', icon: <Paintbrush className="h-4 w-4" /> },
  { id: 'eraser', label: 'Eraser', icon: <Eraser className="h-4 w-4" /> },
  { id: 'frame', label: 'Frame', icon: <Frame className="h-4 w-4" /> },
  { id: 'layers', label: 'Layers', icon: <Layers className="h-4 w-4" /> },
];

type FilterPresetId =
  | 'Original'
  | 'Cinematic'
  | 'Warm'
  | 'Cool'
  | 'Vintage'
  | 'Noir'
  | 'Fade'
  | 'Dramatic'
  | 'Mono'
  | 'Sepia'
  | 'Film'
  | 'Matte';

const FILTER_PRESETS: FilterPresetId[] = [
  'Original',
  'Cinematic',
  'Warm',
  'Cool',
  'Vintage',
  'Noir',
  'Fade',
  'Dramatic',
  'Mono',
  'Sepia',
  'Film',
  'Matte',
];

const CROP_RATIOS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'Free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

interface Adjustments {
  exposure: number;    // -100..100
  brightness: number;  // -100..100
  contrast: number;    // -100..100
  highlights: number;  // -100..100
  shadows: number;     // -100..100
  saturation: number;  // -100..100
  vibrance: number;    // -100..100
  temperature: number; // -100..100
  tint: number;        // -100..100
  sharpness: number;   // 0..100
  blur: number;        // 0..30
  vignette: number;    // 0..100
  grain: number;       // 0..100
}

const DEFAULT_ADJUSTMENTS: Adjustments = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  saturation: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  sharpness: 0,
  blur: 0,
  vignette: 0,
  grain: 0,
};

const ADJUSTMENT_META: {
  key: keyof Adjustments;
  label: string;
  min: number;
  max: number;
}[] = [
  { key: 'exposure', label: 'Exposure', min: -100, max: 100 },
  { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100 },
  { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'sharpness', label: 'Sharpness', min: 0, max: 100 },
  { key: 'blur', label: 'Blur', min: 0, max: 30 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
  { key: 'grain', label: 'Grain', min: 0, max: 100 },
];

type EditorLayer =
  | {
      id: string;
      kind: 'text';
      name: string;
      visible: boolean;
      opacity: number;
      x: number;
      y: number;
      text: string;
      font: string;
      weight: '400' | '700' | '900';
      size: number;
      color: string;
      align: 'left' | 'center' | 'right';
      shadow: boolean;
      outline: boolean;
      background: boolean;
      bgColor: string;
    }
  | {
      id: string;
      kind: 'rectangle' | 'ellipse' | 'arrow' | 'line';
      name: string;
      visible: boolean;
      opacity: number;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      fillColor: string;
      filled: boolean;
      strokeWidth: number;
    }
  | {
      id: string;
      kind: 'image';
      name: string;
      visible: boolean;
      opacity: number;
      x: number;
      y: number;
      w: number;
      h: number;
      dataUrl: string;
    };

interface BrushStroke {
  mode: 'brush' | 'eraser';
  color: string;
  size: number;
  opacity: number;
  points: { x: number; y: number }[];
}

interface FrameConfig {
  style: 'none' | 'border' | 'polaroid';
  thickness: number;
  color: string;
  radius: number;
  caption: string;
}

interface EditorState {
  crop: { x: number; y: number; w: number; h: number };
  cropRatio: string;
  rotate90: number;
  flipH: boolean;
  flipV: boolean;
  straighten: number;
  tiltH: number;
  tiltV: number;
  adjustments: Adjustments;
  filter: FilterPresetId;
  frame: FrameConfig;
  layers: EditorLayer[];
  strokes: BrushStroke[];
}

const INITIAL_STATE: EditorState = {
  crop: { x: 0, y: 0, w: 1, h: 1 },
  cropRatio: 'Free',
  rotate90: 0,
  flipH: false,
  flipV: false,
  straighten: 0,
  tiltH: 0,
  tiltV: 0,
  adjustments: { ...DEFAULT_ADJUSTMENTS },
  filter: 'Original',
  frame: {
    style: 'none',
    thickness: 24,
    color: '#ffffff',
    radius: 0,
    caption: 'Jelly Tools Studio',
  },
  layers: [],
  strokes: [],
};

interface SavedPhotoProject {
  fileName: string;
  baseDataUrl: string;
  state: EditorState;
}

function applyAdjustmentsAndFilter(
  canvas: HTMLCanvasElement,
  adj: Adjustments,
  filter: FilterPresetId
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  if (adj.blur > 0) {
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    tmp.getContext('2d')?.drawImage(canvas, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.filter = `blur(${adj.blur}px)`;
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
  }

  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  const expMul = Math.pow(2, adj.exposure / 50);
  const brightAdd = adj.brightness * 1.4;
  const contrastFactor =
    (259 * (adj.contrast * 1.6 + 255)) / (255 * (259 - adj.contrast * 1.6));
  const satMul = 1 + adj.saturation / 100;
  const vibAmt = adj.vibrance / 100;
  const tempShift = adj.temperature * 0.7;
  const tintShift = adj.tint * 0.6;

  const cx = w / 2;
  const cy = h / 2;
  const maxDist = Math.hypot(cx, cy) || 1;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i];
    let g = d[i + 1];
    let b = d[i + 2];

    // Filter preset base
    if (filter !== 'Original') {
      const lum0 = 0.299 * r + 0.587 * g + 0.114 * b;
      if (filter === 'Mono') {
        r = g = b = lum0;
      } else if (filter === 'Noir') {
        const c = (lum0 - 128) * 1.35 + 128;
        r = g = b = c;
      } else if (filter === 'Sepia') {
        const sr = 0.393 * r + 0.769 * g + 0.189 * b;
        const sg = 0.349 * r + 0.686 * g + 0.168 * b;
        const sb = 0.272 * r + 0.534 * g + 0.131 * b;
        r = sr; g = sg; b = sb;
      } else if (filter === 'Cinematic') {
        r = r * 0.94 + 6;
        g = g * 1.02;
        b = b * 1.1 + 12;
      } else if (filter === 'Warm') {
        r = r * 1.1 + 12;
        g = g * 1.03;
        b = b * 0.88;
      } else if (filter === 'Cool') {
        r = r * 0.88;
        g = g * 1.02;
        b = b * 1.14 + 10;
      } else if (filter === 'Vintage') {
        r = r * 0.96 + 18;
        g = g * 0.92 + 12;
        b = b * 0.78 + 20;
      } else if (filter === 'Fade') {
        r = r * 0.84 + 28;
        g = g * 0.84 + 28;
        b = b * 0.84 + 32;
      } else if (filter === 'Dramatic') {
        r = (r - 128) * 1.32 + 128;
        g = (g - 128) * 1.32 + 128;
        b = (b - 128) * 1.32 + 128;
      } else if (filter === 'Film') {
        r = r * 1.06 + 8;
        g = g * 1.04 + 4;
        b = b * 0.92 + 10;
      } else if (filter === 'Matte') {
        r = r * 0.88 + 22;
        g = g * 0.88 + 20;
        b = b * 0.88 + 24;
      }
    }

    // Exposure + Brightness
    r = r * expMul + brightAdd;
    g = g * expMul + brightAdd;
    b = b * expMul + brightAdd;

    // Temperature & Tint
    r += tempShift;
    b -= tempShift;
    g -= tintShift;
    r += tintShift * 0.4;
    b += tintShift * 0.4;

    // Highlights & Shadows
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (adj.shadows !== 0 && lum < 0.5) {
      const wShadow = (0.5 - lum) * 2;
      const delta = adj.shadows * 0.7 * wShadow;
      r += delta; g += delta; b += delta;
    }
    if (adj.highlights !== 0 && lum > 0.5) {
      const wHigh = (lum - 0.5) * 2;
      const delta = adj.highlights * 0.7 * wHigh;
      r += delta; g += delta; b += delta;
    }

    // Contrast
    if (adj.contrast !== 0) {
      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;
    }

    // Saturation + Vibrance
    const gray = 0.299 * r + 0.587 * g + 0.114 * b;
    let totalSat = satMul;
    if (vibAmt !== 0) {
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const curSat = maxC > 0 ? (maxC - minC) / maxC : 0;
      totalSat += vibAmt * (1 - curSat);
    }
    r = gray + (r - gray) * totalSat;
    g = gray + (g - gray) * totalSat;
    b = gray + (b - gray) * totalSat;

    // Vignette
    if (adj.vignette > 0) {
      const px = (i / 4) % w;
      const py = Math.floor(i / 4 / w);
      const dist = Math.hypot(px - cx, py - cy) / maxDist;
      const vig = clamp(1 - Math.pow(Math.max(0, dist - 0.28) / 0.72, 1.8) * (adj.vignette / 100) * 0.92, 0.08, 1);
      r *= vig; g *= vig; b *= vig;
    }

    // Grain
    if (adj.grain > 0) {
      const px = (i / 4) % w;
      const py = Math.floor(i / 4 / w);
      const seed = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
      const noise = ((seed - Math.floor(seed)) - 0.5) * adj.grain * 0.95;
      r += noise; g += noise; b += noise;
    }

    d[i] = clamp(Math.round(r), 0, 255);
    d[i + 1] = clamp(Math.round(g), 0, 255);
    d[i + 2] = clamp(Math.round(b), 0, 255);
  }

  // Sharpness 3x3 unsharp kernel
  if (adj.sharpness > 0) {
    const amt = (adj.sharpness / 100) * 1.25;
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const o = (y * w + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
          const center = copy[o + ch] * (1 + 4 * amt);
          const neighbors =
            (copy[((y - 1) * w + x) * 4 + ch] +
              copy[((y + 1) * w + x) * 4 + ch] +
              copy[(y * w + x - 1) * 4 + ch] +
              copy[(y * w + x + 1) * 4 + ch]) *
            amt;
          d[o + ch] = clamp(Math.round(center - neighbors), 0, 255);
        }
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

const PhotoEditorEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const projectKey = `photo-editor:${tool.slug}`;

  const [baseImg, setBaseImg] = useState<HTMLImageElement | null>(null);
  const [baseDataUrl, setBaseDataUrl] = useState<string>('');
  const [fileName, setFileName] = useState<string>('photo');
  const [savedAvailable, setSavedAvailable] = useState<SavedPhotoProject | null>(null);

  const [activeTool, setActiveTool] = useState<EditorTool>('adjust');
  const [state, setState] = useState<EditorState>(INITIAL_STATE);
  const [history, setHistory] = useState<EditorState[]>([]);
  const [future, setFuture] = useState<EditorState[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);

  // Brush / Shape drawing params
  const [drawColor, setDrawColor] = useState('#3554f5');
  const [drawFillColor, setDrawFillColor] = useState('#fadd7c');
  const [drawFilled, setDrawFilled] = useState(false);
  const [drawStrokeWidth, setDrawStrokeWidth] = useState(6);
  const [brushOpacity, setBrushOpacity] = useState(100);

  // Zoom state
  const [zoom, setZoom] = useState<number | 'fit'>('fit');

  // Export modal state
  const [exportOpen, setExportOpen] = useState(false);
  const [exportMime, setExportMime] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [exportQuality, setExportQuality] = useState(92);
  const [exportScalePct, setExportScalePct] = useState(100);
  const [exportW, setExportW] = useState(1000);
  const [exportH, setExportH] = useState(800);
  const [exportLockAspect, setExportLockAspect] = useState(true);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const layerImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [draftStroke, setDraftStroke] = useState<BrushStroke | null>(null);
  const [draftShape, setDraftShape] = useState<Extract<
    EditorLayer,
    { kind: 'rectangle' | 'ellipse' | 'arrow' | 'line' }
  > | null>(null);
  const pointerRef = useRef<{
    kind: 'crop-move' | 'crop-se' | 'layer-move' | 'shape' | 'brush' | null;
    sx: number;
    sy: number;
    origCrop?: { x: number; y: number; w: number; h: number };
    layerId?: string;
    origX?: number;
    origY?: number;
  }>({ kind: null, sx: 0, sy: 0 });

  const commitState = useCallback(
    (updater: (prev: EditorState) => EditorState) => {
      setState((prev) => {
        const next = updater(prev);
        setHistory((h) => [...h.slice(-29), prev]);
        setFuture([]);
        return next;
      });
    },
    []
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [state, ...f]);
      setState(prev);
      return h.slice(0, -1);
    });
  }, [state]);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setHistory((h) => [...h, state]);
      setState(next);
      return f.slice(1);
    });
  }, [state]);

  // Check IndexedDB saved project on mount
  useEffect(() => {
    void loadProject<SavedPhotoProject>(projectKey).then((entry) => {
      if (entry?.data?.baseDataUrl) {
        setSavedAvailable(entry.data);
      }
    });
  }, [projectKey]);

  const loadFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      try {
        const dataUrl = await fileToDataUrl(f);
        const img = await loadImageFromUrl(dataUrl);
        setBaseImg(img);
        setBaseDataUrl(dataUrl);
        setFileName(stripExtension(f.name));
        setState(INITIAL_STATE);
        setHistory([]);
        setFuture([]);
        setSelectedLayerId(null);
        showToast(`Loaded ${f.name} (${img.width}×${img.height})`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to decode image');
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile) void loadFiles([initialFile]);
  }, [initialFile, loadFiles]);

  const loadSample = async () => {
    const sample = createSampleGradientCanvas(1080, 720);
    const url = sample.toDataURL('image/png');
    const img = await loadImageFromUrl(url);
    setBaseImg(img);
    setBaseDataUrl(url);
    setFileName('sample-photo');
    setState(INITIAL_STATE);
  };

  const restoreSavedProject = async () => {
    if (!savedAvailable) return;
    try {
      const img = await loadImageFromUrl(savedAvailable.baseDataUrl);
      // Preload any image layer bitmaps
      for (const l of savedAvailable.state.layers) {
        if (l.kind === 'image' && !layerImageCacheRef.current.has(l.dataUrl)) {
          const lImg = await loadImageFromUrl(l.dataUrl);
          layerImageCacheRef.current.set(l.dataUrl, lImg);
        }
      }
      setBaseImg(img);
      setBaseDataUrl(savedAvailable.baseDataUrl);
      setFileName(savedAvailable.fileName);
      setState(savedAvailable.state);
      showToast('Restored saved project from IndexedDB');
    } catch {
      showToast('Failed to restore saved project');
    }
  };

  const handleSaveProject = async () => {
    if (!baseDataUrl) return;
    const payload: SavedPhotoProject = {
      fileName,
      baseDataUrl,
      state,
    };
    await saveProject(projectKey, tool.slug, fileName, payload);
    setSavedAvailable(payload);
    showToast('Project saved locally to IndexedDB');
  };

  const renderPipeline = useCallback(
    (maxDim: number | undefined, includeCropUi: boolean): HTMLCanvasElement => {
      const out = document.createElement('canvas');
      if (!baseImg) return out;

      const srcW = baseImg.naturalWidth || baseImg.width;
      const srcH = baseImg.naturalHeight || baseImg.height;

      // Apply crop unless in active crop UI mode (when crop UI is shown, display full image with crop box)
      const c = includeCropUi ? { x: 0, y: 0, w: 1, h: 1 } : state.crop;
      const sx = Math.round(clamp(c.x, 0, 0.99) * srcW);
      const sy = Math.round(clamp(c.y, 0, 0.99) * srcH);
      const sw = Math.max(1, Math.round(clamp(c.w, 0.01, 1 - c.x) * srcW));
      const sh = Math.max(1, Math.round(clamp(c.h, 0.01, 1 - c.y) * srcH));

      let targetW = sw;
      let targetH = sh;
      if (maxDim && Math.max(targetW, targetH) > maxDim) {
        const s = maxDim / Math.max(targetW, targetH);
        targetW = Math.max(1, Math.round(targetW * s));
        targetH = Math.max(1, Math.round(targetH * s));
      }

      // 1. Rotate / Straighten / Flip onto working canvas
      const totalAngle = ((state.rotate90 + state.straighten) * Math.PI) / 180;
      const cos = Math.abs(Math.cos(totalAngle));
      const sin = Math.abs(Math.sin(totalAngle));
      const rotW = Math.max(1, Math.round(targetW * cos + targetH * sin));
      const rotH = Math.max(1, Math.round(targetW * sin + targetH * cos));

      const work = document.createElement('canvas');
      work.width = rotW;
      work.height = rotH;
      const wCtx = work.getContext('2d');
      if (wCtx) {
        wCtx.save();
        wCtx.translate(rotW / 2, rotH / 2);
        wCtx.rotate(totalAngle);
        wCtx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
        wCtx.drawImage(baseImg, sx, sy, sw, sh, -targetW / 2, -targetH / 2, targetW, targetH);
        wCtx.restore();
      }

      // 2. Perspective
      const persp = includeCropUi
        ? work
        : renderPerspectiveCanvas(work, state.tiltH, state.tiltV);

      // 3. Adjustments & Filters
      applyAdjustmentsAndFilter(persp, state.adjustments, state.filter);

      const cw = persp.width;
      const ch = persp.height;

      // 4. Composite Brush + Eraser paint canvas
      const strokes = draftStroke ? [...state.strokes, draftStroke] : state.strokes;
      if (strokes.length > 0 && !includeCropUi) {
        const paint = document.createElement('canvas');
        paint.width = cw;
        paint.height = ch;
        const pCtx = paint.getContext('2d');
        if (pCtx) {
          for (const st of strokes) {
            if (st.points.length < 1) continue;
            pCtx.save();
            pCtx.globalCompositeOperation =
              st.mode === 'eraser' ? 'destination-out' : 'source-over';
            pCtx.globalAlpha = st.mode === 'eraser' ? 1 : st.opacity / 100;
            pCtx.strokeStyle = st.color;
            pCtx.lineWidth = Math.max(2, (st.size * cw) / 1000);
            pCtx.lineCap = 'round';
            pCtx.lineJoin = 'round';
            pCtx.beginPath();
            st.points.forEach((pt, idx) => {
              const px = pt.x * cw;
              const py = pt.y * ch;
              if (idx === 0) pCtx.moveTo(px, py);
              else pCtx.lineTo(px, py);
            });
            pCtx.stroke();
            pCtx.restore();
          }
          persp.getContext('2d')?.drawImage(paint, 0, 0);
        }
      }

      // 5. Composite Layers
      const allLayers = draftShape ? [...state.layers, draftShape] : state.layers;
      const pCtx = persp.getContext('2d');
      if (pCtx && !includeCropUi) {
        for (const layer of allLayers) {
          if (!layer.visible) continue;
          pCtx.save();
          pCtx.globalAlpha = clamp(layer.opacity / 100, 0, 1);

          if (layer.kind === 'image') {
            const imgEl = layerImageCacheRef.current.get(layer.dataUrl);
            if (imgEl) {
              pCtx.drawImage(imgEl, layer.x * cw, layer.y * ch, layer.w * cw, layer.h * ch);
            }
          } else if (layer.kind === 'rectangle') {
            const lx = layer.x * cw;
            const ly = layer.y * ch;
            const lw = layer.w * cw;
            const lh = layer.h * ch;
            if (layer.filled) {
              pCtx.fillStyle = layer.fillColor;
              pCtx.fillRect(lx, ly, lw, lh);
            }
            pCtx.strokeStyle = layer.color;
            pCtx.lineWidth = Math.max(2, (layer.strokeWidth * cw) / 1000);
            pCtx.strokeRect(lx, ly, lw, lh);
          } else if (layer.kind === 'ellipse') {
            const lx = (layer.x + layer.w / 2) * cw;
            const ly = (layer.y + layer.h / 2) * ch;
            const rx = Math.abs((layer.w * cw) / 2);
            const ry = Math.abs((layer.h * ch) / 2);
            pCtx.beginPath();
            pCtx.ellipse(lx, ly, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
            if (layer.filled) {
              pCtx.fillStyle = layer.fillColor;
              pCtx.fill();
            }
            pCtx.strokeStyle = layer.color;
            pCtx.lineWidth = Math.max(2, (layer.strokeWidth * cw) / 1000);
            pCtx.stroke();
          } else if (layer.kind === 'line' || layer.kind === 'arrow') {
            const x1 = layer.x * cw;
            const y1 = layer.y * ch;
            const x2 = (layer.x + layer.w) * cw;
            const y2 = (layer.y + layer.h) * ch;
            const lw = Math.max(2, (layer.strokeWidth * cw) / 1000);
            pCtx.strokeStyle = layer.color;
            pCtx.fillStyle = layer.color;
            pCtx.lineWidth = lw;
            pCtx.lineCap = 'round';
            pCtx.beginPath();
            pCtx.moveTo(x1, y1);
            pCtx.lineTo(x2, y2);
            pCtx.stroke();
            if (layer.kind === 'arrow') {
              const head = Math.max(10, lw * 3.5);
              const ang = Math.atan2(y2 - y1, x2 - x1);
              pCtx.beginPath();
              pCtx.moveTo(x2, y2);
              pCtx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
              pCtx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
              pCtx.closePath();
              pCtx.fill();
            }
          } else if (layer.kind === 'text') {
            const fs = Math.max(14, Math.round((layer.size * cw) / 1000));
            pCtx.font = `${layer.weight} ${fs}px ${layer.font}`;
            pCtx.textAlign = layer.align;
            pCtx.textBaseline = 'middle';
            const tx = layer.x * cw;
            const ty = layer.y * ch;
            const metrics = pCtx.measureText(layer.text);
            if (layer.background) {
              const padX = fs * 0.45;
              const padY = fs * 0.3;
              const bw = metrics.width + padX * 2;
              const bh = fs + padY * 2;
              const bx =
                layer.align === 'left'
                  ? tx - padX
                  : layer.align === 'right'
                  ? tx - metrics.width - padX
                  : tx - bw / 2;
              pCtx.fillStyle = layer.bgColor;
              drawRoundedRectPath(pCtx, bx, ty - bh / 2, bw, bh, 6);
              pCtx.fill();
            }
            if (layer.shadow) {
              pCtx.shadowColor = 'rgba(0,0,0,0.5)';
              pCtx.shadowBlur = Math.round(fs * 0.18);
              pCtx.shadowOffsetY = Math.round(fs * 0.06);
            }
            if (layer.outline) {
              pCtx.lineWidth = Math.max(2, fs * 0.12);
              pCtx.strokeStyle = '#111111';
              pCtx.strokeText(layer.text, tx, ty);
            }
            pCtx.fillStyle = layer.color;
            pCtx.fillText(layer.text, tx, ty);
          }
          pCtx.restore();
        }
      }

      // 6. Frame / Border + Corner Radius
      const frame = state.frame;
      if (frame.style !== 'none' && !includeCropUi) {
        const t = Math.round((frame.thickness * cw) / 1000);
        const botExtra = frame.style === 'polaroid' ? t * 3 : t;
        out.width = cw + t * 2;
        out.height = ch + t + botExtra;
        const oCtx = out.getContext('2d');
        if (oCtx) {
          oCtx.fillStyle = frame.color;
          oCtx.fillRect(0, 0, out.width, out.height);
          oCtx.save();
          if (frame.radius > 0) {
            drawRoundedRectPath(oCtx, t, t, cw, ch, (frame.radius * cw) / 1000);
            oCtx.clip();
          }
          oCtx.drawImage(persp, t, t);
          oCtx.restore();
          if (frame.style === 'polaroid' && frame.caption.trim()) {
            oCtx.fillStyle = '#1f1e1a';
            const cSize = Math.max(14, Math.round(botExtra * 0.34));
            oCtx.font = `700 ${cSize}px Georgia, serif`;
            oCtx.textAlign = 'center';
            oCtx.textBaseline = 'middle';
            oCtx.fillText(frame.caption, out.width / 2, t + ch + botExtra / 2);
          }
        }
        return out;
      }

      if (frame.radius > 0 && !includeCropUi) {
        out.width = cw;
        out.height = ch;
        const oCtx = out.getContext('2d');
        if (oCtx) {
          drawRoundedRectPath(oCtx, 0, 0, cw, ch, (frame.radius * cw) / 1000);
          oCtx.clip();
          oCtx.drawImage(persp, 0, 0);
        }
        return out;
      }

      // Crop overlay UI if activeTool === 'crop'
      if (includeCropUi) {
        const oCtx = persp.getContext('2d');
        if (oCtx) {
          const cx = state.crop.x * cw;
          const cy = state.crop.y * ch;
          const rw = state.crop.w * cw;
          const rh = state.crop.h * ch;
          oCtx.fillStyle = 'rgba(0,0,0,0.5)';
          oCtx.fillRect(0, 0, cw, cy);
          oCtx.fillRect(0, cy + rh, cw, ch - (cy + rh));
          oCtx.fillRect(0, cy, cx, rh);
          oCtx.fillRect(cx + rw, cy, cw - (cx + rw), rh);
          oCtx.strokeStyle = '#fadd7c';
          oCtx.lineWidth = Math.max(2, Math.round(cw * 0.004));
          oCtx.strokeRect(cx, cy, rw, rh);
          const hs = Math.max(14, Math.round(Math.min(cw, ch) * 0.025));
          oCtx.fillStyle = '#fadd7c';
          oCtx.fillRect(cx + rw - hs, cy + rh - hs, hs, hs);
        }
      }

      return persp;
    },
    [baseImg, state, draftStroke, draftShape]
  );

  // Render live preview
  useEffect(() => {
    if (!baseImg || !previewCanvasRef.current) return;
    const rendered = renderPipeline(1100, activeTool === 'crop');
    const dest = previewCanvasRef.current;
    dest.width = rendered.width;
    dest.height = rendered.height;
    dest.getContext('2d')?.drawImage(rendered, 0, 0);
  }, [baseImg, renderPipeline, activeTool]);

  useEffect(() => {
    if (!baseImg) {
      onStatusChange?.('Photo Editor · Ready');
      return;
    }
    const w = Math.round(baseImg.width * state.crop.w);
    const h = Math.round(baseImg.height * state.crop.h);
    onStatusChange?.(
      `${fileName} · ${w}×${h}px · Filter: ${state.filter} · ${state.layers.length} layers`
    );
  }, [baseImg, fileName, state.crop.w, state.crop.h, state.filter, state.layers.length, onStatusChange]);

  const handleAddImageLayer = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    try {
      const dataUrl = await fileToDataUrl(f);
      const imgEl = await loadImageFromUrl(dataUrl);
      layerImageCacheRef.current.set(dataUrl, imgEl);
      const aspect = imgEl.width / Math.max(1, imgEl.height);
      const w = 0.35;
      const h = w / Math.max(0.2, aspect);
      const newLayer: EditorLayer = {
        id: `img-${Date.now()}`,
        kind: 'image',
        name: f.name,
        visible: true,
        opacity: 100,
        x: 0.32,
        y: 0.32,
        w,
        h: clamp(h, 0.1, 0.8),
        dataUrl,
      };
      commitState((s) => ({ ...s, layers: [...s.layers, newLayer] }));
      setSelectedLayerId(newLayer.id);
      setActiveTool('select');
      showToast(`Added image layer "${f.name}"`);
    } catch {
      showToast('Failed to add image layer');
    }
  };

  const selectedLayer = state.layers.find((l) => l.id === selectedLayerId) ?? null;

  const openExportModal = () => {
    if (!baseImg) return;
    const full = renderPipeline(undefined, false);
    setExportScalePct(100);
    setExportW(full.width);
    setExportH(full.height);
    setExportOpen(true);
  };

  const buildScaledExport = () => {
    const full = renderPipeline(undefined, false);
    if (exportW === full.width && exportH === full.height) return full;
    const scaled = document.createElement('canvas');
    scaled.width = Math.max(1, exportW);
    scaled.height = Math.max(1, exportH);
    const ctx = scaled.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(full, 0, 0, scaled.width, scaled.height);
    }
    return scaled;
  };

  if (!baseImg) {
    return (
      <div className="space-y-4">
        <FileDropzone
          accept="image/*"
          initialFile={initialFile}
          title="Drop a photo to open the non-destructive editor"
          subtitle="Crop, 13 adjustments, 12 filters, text, shapes, brush, frames & layers"
          onFiles={loadFiles}
        />
        <div className="flex flex-wrap justify-center gap-2">
          <BrutalButton size="sm" onClick={() => void loadSample()}>
            Open sample photo
          </BrutalButton>
          {savedAvailable && (
            <BrutalButton size="sm" variant="accent" onClick={() => void restoreSavedProject()}>
              <FolderOpen className="h-3.5 w-3.5" />
              Restore saved “{savedAvailable.fileName}”
            </BrutalButton>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Action Bar */}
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
          <BrutalButton size="sm" onClick={() => void handleSaveProject()}>
            <Save className="h-3.5 w-3.5" />
            Save
          </BrutalButton>
          <label className="brutal-btn px-2.5 py-1 text-xs cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            Open
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void loadFiles(Array.from(e.target.files));
              }}
            />
          </label>
        </div>

        {/* Zoom Bar */}
        <div className="flex flex-wrap items-center gap-1">
          <BrutalButton
            size="sm"
            onClick={() => setZoom((z) => Math.max(25, (z === 'fit' ? 100 : z) - 25))}
          >
            -
          </BrutalButton>
          {[25, 50, 100, 200].map((pct) => (
            <BrutalButton
              key={pct}
              size="sm"
              variant={zoom === pct ? 'primary' : 'default'}
              onClick={() => setZoom(pct)}
            >
              {pct}%
            </BrutalButton>
          ))}
          <BrutalButton
            size="sm"
            onClick={() => setZoom((z) => Math.min(300, (z === 'fit' ? 100 : z) + 25))}
          >
            +
          </BrutalButton>
          <BrutalButton
            size="sm"
            variant={zoom === 'fit' ? 'primary' : 'default'}
            onClick={() => setZoom('fit')}
          >
            Fit
          </BrutalButton>
        </div>

        <div className="flex items-center gap-2">
          <BrutalButton size="sm" variant="primary" onClick={openExportModal}>
            <Download className="h-3.5 w-3.5" />
            Export
          </BrutalButton>
        </div>
      </div>

      {/* Main Editor 3-column Layout */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* 14 Left-Rail Tools */}
        <div className="brutal-card p-2 grid grid-cols-7 gap-1 lg:col-span-2 lg:grid-cols-2 lg:content-start">
          {LEFT_RAIL_TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTool(t.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-[var(--r)] border-[1.5px] px-1.5 py-2 text-[10px] font-bold transition-all cursor-pointer ${
                activeTool === t.id
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-[var(--sh-sm)]'
                  : 'border-transparent hover:border-[var(--ink)] hover:bg-[var(--surface-2)]'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
          <label className="col-span-full mt-1 brutal-btn px-2 py-1.5 text-[11px] cursor-pointer">
            <ImagePlus className="h-3.5 w-3.5" />
            Add image layer
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleAddImageLayer(e.target.files)}
            />
          </label>
        </div>

        {/* Center Viewport */}
        <div className="lg:col-span-6">
          <div className="brutal-card checker-bg flex min-h-[480px] max-h-[640px] items-center justify-center overflow-auto p-4">
            <canvas
              ref={previewCanvasRef}
              className={`rounded-[var(--r)] shadow-[var(--sh)] ${
                activeTool === 'select'
                  ? 'cursor-pointer'
                  : activeTool === 'adjust' || activeTool === 'filters' || activeTool === 'perspective' || activeTool === 'frame' || activeTool === 'layers'
                  ? ''
                  : 'cursor-crosshair'
              }`}
              style={
                zoom === 'fit'
                  ? { maxWidth: '100%', maxHeight: '580px', width: 'auto', height: 'auto' }
                  : {
                      width: `${Math.round(((previewCanvasRef.current?.width || 800) * zoom) / 100)}px`,
                      height: 'auto',
                    }
              }
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);

                if (activeTool === 'crop') {
                  const nearSe =
                    Math.abs(nx - (state.crop.x + state.crop.w)) < 0.06 &&
                    Math.abs(ny - (state.crop.y + state.crop.h)) < 0.06;
                  pointerRef.current = {
                    kind: nearSe ? 'crop-se' : 'crop-move',
                    sx: nx,
                    sy: ny,
                    origCrop: { ...state.crop },
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  return;
                }

                if (activeTool === 'select') {
                  const hit = [...state.layers]
                    .reverse()
                    .find((l) => {
                      if (!l.visible) return false;
                      if (l.kind === 'text') {
                        return Math.abs(nx - l.x) < 0.16 && Math.abs(ny - l.y) < 0.08;
                      }
                      const minX = Math.min(l.x, l.x + l.w) - 0.02;
                      const maxX = Math.max(l.x, l.x + l.w) + 0.02;
                      const minY = Math.min(l.y, l.y + l.h) - 0.02;
                      const maxY = Math.max(l.y, l.y + l.h) + 0.02;
                      return nx >= minX && nx <= maxX && ny >= minY && ny <= maxY;
                    });
                  setSelectedLayerId(hit?.id ?? null);
                  if (hit) {
                    pointerRef.current = {
                      kind: 'layer-move',
                      sx: nx,
                      sy: ny,
                      layerId: hit.id,
                      origX: hit.x,
                      origY: hit.y,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
                  return;
                }

                if (activeTool === 'text') {
                  const newText: EditorLayer = {
                    id: `txt-${Date.now()}`,
                    kind: 'text',
                    name: 'Text Layer',
                    visible: true,
                    opacity: 100,
                    x: nx,
                    y: ny,
                    text: 'Double-edit text',
                    font: 'Inter, system-ui, sans-serif',
                    weight: '900',
                    size: 54,
                    color: '#ffffff',
                    align: 'center',
                    shadow: true,
                    outline: true,
                    background: false,
                    bgColor: '#111111',
                  };
                  commitState((s) => ({ ...s, layers: [...s.layers, newText] }));
                  setSelectedLayerId(newText.id);
                  return;
                }

                if (activeTool === 'brush' || activeTool === 'eraser') {
                  pointerRef.current = { kind: 'brush', sx: nx, sy: ny };
                  setDraftStroke({
                    mode: activeTool,
                    color: drawColor,
                    size: drawStrokeWidth * 2,
                    opacity: brushOpacity,
                    points: [{ x: nx, y: ny }],
                  });
                  e.currentTarget.setPointerCapture(e.pointerId);
                  return;
                }

                if (
                  activeTool === 'rectangle' ||
                  activeTool === 'ellipse' ||
                  activeTool === 'arrow' ||
                  activeTool === 'line'
                ) {
                  pointerRef.current = { kind: 'shape', sx: nx, sy: ny };
                  setDraftShape({
                    id: 'draft-shape',
                    kind: activeTool,
                    name: activeTool,
                    visible: true,
                    opacity: 100,
                    x: nx,
                    y: ny,
                    w: 0.01,
                    h: 0.01,
                    color: drawColor,
                    fillColor: drawFillColor,
                    filled: drawFilled,
                    strokeWidth: drawStrokeWidth,
                  });
                  e.currentTarget.setPointerCapture(e.pointerId);
                }
              }}
              onPointerMove={(e) => {
                if (!pointerRef.current.kind) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
                const p = pointerRef.current;

                if ((p.kind === 'crop-move' || p.kind === 'crop-se') && p.origCrop) {
                  const dx = nx - p.sx;
                  const dy = ny - p.sy;
                  const oc = p.origCrop;
                  if (p.kind === 'crop-move') {
                    setState((s) => ({
                      ...s,
                      crop: {
                        ...oc,
                        x: clamp(oc.x + dx, 0, 1 - oc.w),
                        y: clamp(oc.y + dy, 0, 1 - oc.h),
                      },
                    }));
                  } else {
                    const ratioObj = CROP_RATIOS.find((r) => r.id === state.cropRatio);
                    let nw = clamp(oc.w + dx, 0.05, 1 - oc.x);
                    let nh = clamp(oc.h + dy, 0.05, 1 - oc.y);
                    if (ratioObj?.ratio && baseImg) {
                      const imgAspect = baseImg.width / baseImg.height;
                      nh = (nw * imgAspect) / ratioObj.ratio;
                      if (nh > 1 - oc.y) {
                        nh = 1 - oc.y;
                        nw = (nh * ratioObj.ratio) / imgAspect;
                      }
                    }
                    setState((s) => ({
                      ...s,
                      crop: { ...oc, w: clamp(nw, 0.05, 1 - oc.x), h: clamp(nh, 0.05, 1 - oc.y) },
                    }));
                  }
                  return;
                }

                if (p.kind === 'layer-move' && p.layerId) {
                  const dx = nx - p.sx;
                  const dy = ny - p.sy;
                  setState((s) => ({
                    ...s,
                    layers: s.layers.map((l) =>
                      l.id === p.layerId
                        ? { ...l, x: clamp((p.origX ?? l.x) + dx, 0, 1), y: clamp((p.origY ?? l.y) + dy, 0, 1) }
                        : l
                    ),
                  }));
                  return;
                }

                if (p.kind === 'brush' && draftStroke) {
                  setDraftStroke((ds) =>
                    ds ? { ...ds, points: [...ds.points, { x: nx, y: ny }] } : null
                  );
                  return;
                }

                if (p.kind === 'shape' && draftShape) {
                  if (draftShape.kind === 'arrow' || draftShape.kind === 'line') {
                    setDraftShape({ ...draftShape, w: nx - p.sx, h: ny - p.sy });
                  } else {
                    setDraftShape({
                      ...draftShape,
                      x: Math.min(p.sx, nx),
                      y: Math.min(p.sy, ny),
                      w: Math.max(0.01, Math.abs(nx - p.sx)),
                      h: Math.max(0.01, Math.abs(ny - p.sy)),
                    });
                  }
                }
              }}
              onPointerUp={() => {
                if (pointerRef.current.kind === 'brush' && draftStroke) {
                  commitState((s) => ({ ...s, strokes: [...s.strokes, draftStroke] }));
                  setDraftStroke(null);
                } else if (pointerRef.current.kind === 'shape' && draftShape) {
                  if (Math.hypot(draftShape.w, draftShape.h) > 0.02) {
                    const created = { ...draftShape, id: `shp-${Date.now()}` };
                    commitState((s) => ({ ...s, layers: [...s.layers, created] }));
                    setSelectedLayerId(created.id);
                  }
                  setDraftShape(null);
                }
                pointerRef.current.kind = null;
              }}
            />
          </div>
        </div>

        {/* Right Inspector */}
        <div className="brutal-card p-3.5 space-y-3 max-h-[640px] overflow-y-auto lg:col-span-4">
          {activeTool === 'adjust' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[var(--ink-2)]">Adjustments (13)</span>
                <BrutalButton
                  size="sm"
                  onClick={() =>
                    commitState((s) => ({ ...s, adjustments: { ...DEFAULT_ADJUSTMENTS } }))
                  }
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset all
                </BrutalButton>
              </div>
              <div className="text-[11px] text-[var(--ink-3)]">
                Double-click any slider label to reset it to default.
              </div>
              {ADJUSTMENT_META.map((m) => (
                <BrutalSlider
                  key={m.key}
                  label={m.label}
                  value={state.adjustments[m.key]}
                  min={m.min}
                  max={m.max}
                  defaultValue={0}
                  onChange={(v) =>
                    setState((s) => ({
                      ...s,
                      adjustments: { ...s.adjustments, [m.key]: v },
                    }))
                  }
                />
              ))}
            </div>
          )}

          {activeTool === 'filters' && (
            <div className="space-y-2.5">
              <span className="mono-label text-[var(--ink-2)]">Filter Presets (12)</span>
              <div className="grid grid-cols-2 gap-1.5">
                {FILTER_PRESETS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => commitState((s) => ({ ...s, filter: f }))}
                    className={`cursor-pointer rounded-[var(--r)] border-[var(--bw)] px-3 py-2 text-xs font-bold transition-all ${
                      state.filter === f
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-[var(--sh-sm)]'
                        : 'border-[var(--line-mid)] bg-[var(--field)] hover:border-[var(--ink)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTool === 'crop' && (
            <div className="space-y-3">
              <span className="mono-label text-[var(--ink-2)]">Crop Aspect Ratio</span>
              <div className="flex flex-wrap gap-1.5">
                {CROP_RATIOS.map((r) => (
                  <BrutalButton
                    key={r.id}
                    size="sm"
                    variant={state.cropRatio === r.id ? 'primary' : 'default'}
                    onClick={() => {
                      if (!r.ratio || !baseImg) {
                        commitState((s) => ({ ...s, cropRatio: r.id }));
                        return;
                      }
                      const imgAspect = baseImg.width / baseImg.height;
                      let nw = 0.86;
                      let nh = (nw * imgAspect) / r.ratio;
                      if (nh > 0.9) {
                        nh = 0.9;
                        nw = (nh * r.ratio) / imgAspect;
                      }
                      commitState((s) => ({
                        ...s,
                        cropRatio: r.id,
                        crop: { x: (1 - nw) / 2, y: (1 - nh) / 2, w: nw, h: nh },
                      }));
                    }}
                  >
                    {r.label}
                  </BrutalButton>
                ))}
              </div>
              <div className="flex gap-2">
                <BrutalButton size="sm" variant="primary" onClick={() => setActiveTool('adjust')}>
                  Done Cropping
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  onClick={() =>
                    commitState((s) => ({
                      ...s,
                      cropRatio: 'Free',
                      crop: { x: 0, y: 0, w: 1, h: 1 },
                    }))
                  }
                >
                  Reset Crop
                </BrutalButton>
              </div>
            </div>
          )}

          {activeTool === 'perspective' && (
            <div className="space-y-3">
              <span className="mono-label text-[var(--ink-2)]">Rotate & Perspective</span>
              <div className="flex flex-wrap gap-1.5">
                <BrutalButton
                  size="sm"
                  onClick={() => commitState((s) => ({ ...s, rotate90: (s.rotate90 - 90 + 360) % 360 }))}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  -90°
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  onClick={() => commitState((s) => ({ ...s, rotate90: (s.rotate90 + 90) % 360 }))}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  +90°
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant={state.flipH ? 'accent' : 'default'}
                  onClick={() => commitState((s) => ({ ...s, flipH: !s.flipH }))}
                >
                  Flip H
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant={state.flipV ? 'accent' : 'default'}
                  onClick={() => commitState((s) => ({ ...s, flipV: !s.flipV }))}
                >
                  Flip V
                </BrutalButton>
              </div>
              <BrutalSlider
                label="Straighten"
                value={state.straighten}
                min={-45}
                max={45}
                defaultValue={0}
                unit="°"
                onChange={(v) => setState((s) => ({ ...s, straighten: v }))}
              />
              <BrutalSlider
                label="Perspective H"
                value={state.tiltH}
                min={-30}
                max={30}
                defaultValue={0}
                onChange={(v) => setState((s) => ({ ...s, tiltH: v }))}
              />
              <BrutalSlider
                label="Perspective V"
                value={state.tiltV}
                min={-30}
                max={30}
                defaultValue={0}
                onChange={(v) => setState((s) => ({ ...s, tiltV: v }))}
              />
            </div>
          )}

          {(activeTool === 'text' ||
            activeTool === 'select' ||
            activeTool === 'rectangle' ||
            activeTool === 'ellipse' ||
            activeTool === 'arrow' ||
            activeTool === 'line' ||
            activeTool === 'brush' ||
            activeTool === 'eraser') && (
            <div className="space-y-3">
              <span className="mono-label text-[var(--ink-2)]">
                {activeTool.toUpperCase()} PROPERTIES
              </span>

              {(activeTool === 'rectangle' ||
                activeTool === 'ellipse' ||
                activeTool === 'arrow' ||
                activeTool === 'line' ||
                activeTool === 'brush' ||
                activeTool === 'eraser') && (
                <div className="space-y-2.5">
                  {activeTool !== 'eraser' && (
                    <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                      <span>Stroke / Brush color</span>
                      <input
                        type="color"
                        value={drawColor}
                        onChange={(e) => setDrawColor(e.target.value)}
                        className="h-8 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                      />
                    </label>
                  )}
                  {(activeTool === 'rectangle' || activeTool === 'ellipse') && (
                    <>
                      <BrutalToggle label="Fill shape" checked={drawFilled} onChange={setDrawFilled} />
                      {drawFilled && (
                        <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                          <span>Fill color</span>
                          <input
                            type="color"
                            value={drawFillColor}
                            onChange={(e) => setDrawFillColor(e.target.value)}
                            className="h-8 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                          />
                        </label>
                      )}
                    </>
                  )}
                  <BrutalSlider
                    label="Stroke / Brush size"
                    value={drawStrokeWidth}
                    min={1}
                    max={40}
                    defaultValue={6}
                    unit="px"
                    onChange={setDrawStrokeWidth}
                  />
                  {activeTool === 'brush' && (
                    <BrutalSlider
                      label="Brush opacity"
                      value={brushOpacity}
                      min={10}
                      max={100}
                      defaultValue={100}
                      unit="%"
                      onChange={setBrushOpacity}
                    />
                  )}
                  {state.strokes.length > 0 && (
                    <BrutalButton
                      size="sm"
                      variant="ghost"
                      onClick={() => commitState((s) => ({ ...s, strokes: [] }))}
                    >
                      Clear brush strokes ({state.strokes.length})
                    </BrutalButton>
                  )}
                </div>
              )}

              {activeTool === 'text' && !selectedLayer && (
                <div className="text-xs text-[var(--ink-2)]">
                  Click anywhere on the photo to place a new text layer.
                </div>
              )}

              {selectedLayer && selectedLayer.kind === 'text' && (
                <div className="space-y-2 border-t border-[var(--line-soft)] pt-2">
                  <BrutalInput
                    label="Text content"
                    value={selectedLayer.text}
                    onChange={(e) =>
                      setState((s) => ({
                        ...s,
                        layers: s.layers.map((l) =>
                          l.id === selectedLayer.id ? { ...l, text: e.target.value } : l
                        ),
                      }))
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <BrutalSelect
                      label="Font"
                      value={selectedLayer.font}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          layers: s.layers.map((l) =>
                            l.id === selectedLayer.id && l.kind === 'text'
                              ? { ...l, font: e.target.value }
                              : l
                          ),
                        }))
                      }
                    >
                      <option value="Inter, system-ui, sans-serif">Inter</option>
                      <option value="Georgia, serif">Georgia Serif</option>
                      <option value="ui-monospace, monospace">Monospace</option>
                      <option value="Impact, sans-serif">Impact</option>
                    </BrutalSelect>
                    <BrutalSelect
                      label="Weight"
                      value={selectedLayer.weight}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          layers: s.layers.map((l) =>
                            l.id === selectedLayer.id && l.kind === 'text'
                              ? { ...l, weight: e.target.value as '400' | '700' | '900' }
                              : l
                          ),
                        }))
                      }
                    >
                      <option value="400">Regular</option>
                      <option value="700">Bold</option>
                      <option value="900">Black</option>
                    </BrutalSelect>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <BrutalSelect
                      label="Align"
                      value={selectedLayer.align}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          layers: s.layers.map((l) =>
                            l.id === selectedLayer.id && l.kind === 'text'
                              ? { ...l, align: e.target.value as 'left' | 'center' | 'right' }
                              : l
                          ),
                        }))
                      }
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </BrutalSelect>
                    <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                      <span>Color</span>
                      <input
                        type="color"
                        value={selectedLayer.color}
                        onChange={(e) =>
                          setState((s) => ({
                            ...s,
                            layers: s.layers.map((l) =>
                              l.id === selectedLayer.id && l.kind === 'text'
                                ? { ...l, color: e.target.value }
                                : l
                            ),
                          }))
                        }
                        className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                      />
                    </label>
                  </div>
                  <BrutalSlider
                    label="Font size"
                    value={selectedLayer.size}
                    min={16}
                    max={180}
                    defaultValue={54}
                    onChange={(v) =>
                      setState((s) => ({
                        ...s,
                        layers: s.layers.map((l) =>
                          l.id === selectedLayer.id && l.kind === 'text' ? { ...l, size: v } : l
                        ),
                      }))
                    }
                  />
                  <BrutalToggle
                    label="Drop shadow"
                    checked={selectedLayer.shadow}
                    onChange={(v) =>
                      setState((s) => ({
                        ...s,
                        layers: s.layers.map((l) =>
                          l.id === selectedLayer.id && l.kind === 'text' ? { ...l, shadow: v } : l
                        ),
                      }))
                    }
                  />
                  <BrutalToggle
                    label="Outline stroke"
                    checked={selectedLayer.outline}
                    onChange={(v) =>
                      setState((s) => ({
                        ...s,
                        layers: s.layers.map((l) =>
                          l.id === selectedLayer.id && l.kind === 'text' ? { ...l, outline: v } : l
                        ),
                      }))
                    }
                  />
                  <BrutalToggle
                    label="Background pill"
                    checked={selectedLayer.background}
                    onChange={(v) =>
                      setState((s) => ({
                        ...s,
                        layers: s.layers.map((l) =>
                          l.id === selectedLayer.id && l.kind === 'text' ? { ...l, background: v } : l
                        ),
                      }))
                    }
                  />
                </div>
              )}

              {selectedLayer && (
                <BrutalButton
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    commitState((s) => ({
                      ...s,
                      layers: s.layers.filter((l) => l.id !== selectedLayer.id),
                    }));
                    setSelectedLayerId(null);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete selected layer
                </BrutalButton>
              )}
            </div>
          )}

          {activeTool === 'frame' && (
            <div className="space-y-3">
              <BrutalSelect
                label="Frame style"
                value={state.frame.style}
                onChange={(e) =>
                  commitState((s) => ({
                    ...s,
                    frame: {
                      ...s.frame,
                      style: e.target.value as 'none' | 'border' | 'polaroid',
                    },
                  }))
                }
              >
                <option value="none">None</option>
                <option value="border">Solid Border</option>
                <option value="polaroid">Polaroid Frame</option>
              </BrutalSelect>
              {state.frame.style !== 'none' && (
                <>
                  <BrutalSlider
                    label="Thickness"
                    value={state.frame.thickness}
                    min={4}
                    max={120}
                    defaultValue={24}
                    onChange={(v) =>
                      setState((s) => ({ ...s, frame: { ...s.frame, thickness: v } }))
                    }
                  />
                  <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                    <span>Frame color</span>
                    <input
                      type="color"
                      value={state.frame.color}
                      onChange={(e) =>
                        setState((s) => ({ ...s, frame: { ...s.frame, color: e.target.value } }))
                      }
                      className="h-8 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                </>
              )}
              <BrutalSlider
                label="Inner corner radius"
                value={state.frame.radius}
                min={0}
                max={160}
                defaultValue={0}
                onChange={(v) => setState((s) => ({ ...s, frame: { ...s.frame, radius: v } }))}
              />
              {state.frame.style === 'polaroid' && (
                <BrutalInput
                  label="Polaroid caption"
                  value={state.frame.caption}
                  onChange={(e) =>
                    setState((s) => ({ ...s, frame: { ...s.frame, caption: e.target.value } }))
                  }
                />
              )}
            </div>
          )}

          {activeTool === 'layers' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[var(--ink-2)]">
                  Layers ({state.layers.length})
                </span>
                <label className="brutal-btn px-2 py-1 text-xs cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  Add Image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleAddImageLayer(e.target.files)}
                  />
                </label>
              </div>
              {state.layers.length === 0 ? (
                <div className="text-xs text-[var(--ink-3)]">
                  Add text, shapes, or image layers to manage stack order and visibility.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {[...state.layers].reverse().map((layer, revIdx) => {
                    const realIdx = state.layers.length - 1 - revIdx;
                    return (
                      <div
                        key={layer.id}
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`flex cursor-pointer items-center justify-between gap-1.5 rounded border p-2 text-xs ${
                          selectedLayerId === layer.id
                            ? 'border-[var(--ink)] bg-[var(--cat-soft)]'
                            : 'border-[var(--line-soft)] bg-[var(--field)]'
                        }`}
                      >
                        <div className="min-w-0 truncate font-bold">
                          {layer.kind === 'text' ? `T: ${layer.text}` : layer.name}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitState((s) => ({
                                ...s,
                                layers: s.layers.map((l) =>
                                  l.id === layer.id ? { ...l, visible: !l.visible } : l
                                ),
                              }));
                            }}
                            className="p-1 rounded hover:bg-[var(--surface-2)] cursor-pointer"
                            title="Toggle visibility"
                          >
                            {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={realIdx >= state.layers.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              commitState((s) => {
                                const arr = [...s.layers];
                                const [item] = arr.splice(realIdx, 1);
                                arr.splice(realIdx + 1, 0, item);
                                return { ...s, layers: arr };
                              });
                            }}
                            className="p-1 rounded hover:bg-[var(--surface-2)] disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={realIdx <= 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              commitState((s) => {
                                const arr = [...s.layers];
                                const [item] = arr.splice(realIdx, 1);
                                arr.splice(realIdx - 1, 0, item);
                                return { ...s, layers: arr };
                              });
                            }}
                            className="p-1 rounded hover:bg-[var(--surface-2)] disabled:opacity-30 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitState((s) => ({
                                ...s,
                                layers: s.layers.filter((l) => l.id !== layer.id),
                              }));
                            }}
                            className="p-1 rounded hover:text-[var(--danger)] cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Export Modal */}
      <Modal open={exportOpen} onClose={() => setExportOpen(false)} title="Export Photo">
        <div className="space-y-3">
          <BrutalSelect
            label="Format"
            value={exportMime}
            onChange={(e) =>
              setExportMime(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')
            }
          >
            <option value="image/png">PNG (Lossless)</option>
            <option value="image/jpeg">JPEG</option>
            <option value="image/webp">WebP</option>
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
            {[25, 50, 100, 200].map((pct) => (
              <BrutalButton
                key={pct}
                size="sm"
                variant={exportScalePct === pct ? 'primary' : 'default'}
                onClick={() => {
                  const full = renderPipeline(undefined, false);
                  setExportScalePct(pct);
                  setExportW(Math.max(1, Math.round((full.width * pct) / 100)));
                  setExportH(Math.max(1, Math.round((full.height * pct) / 100)));
                }}
              >
                {pct}%
              </BrutalButton>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <BrutalInput
              label="Width (px)"
              type="number"
              min={1}
              max={8000}
              value={exportW}
              onChange={(e) => {
                const nw = Math.max(1, Number(e.target.value) || 1);
                setExportW(nw);
                if (exportLockAspect && exportW > 0) {
                  setExportH(Math.max(1, Math.round((nw * exportH) / exportW)));
                }
              }}
            />
            <BrutalInput
              label="Height (px)"
              type="number"
              min={1}
              max={8000}
              disabled={exportLockAspect}
              value={exportH}
              onChange={(e) => setExportH(Math.max(1, Number(e.target.value) || 1))}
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
                const ok = await copyCanvasToClipboard(buildScaledExport());
                showToast(ok ? 'Copied PNG to clipboard' : 'Clipboard copy unavailable');
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Copy to clipboard
            </BrutalButton>
            <BrutalButton
              size="sm"
              variant="primary"
              onClick={async () => {
                const c = buildScaledExport();
                const blob = await canvasToBlob(c, exportMime, exportQuality / 100);
                const ext = extensionForMime(exportMime);
                triggerBlobDownload(blob, `${fileName}-edited.${ext}`);
                setExportOpen(false);
                showToast(`Downloaded ${fileName}-edited.${ext}`);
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

export default PhotoEditorEngine;
