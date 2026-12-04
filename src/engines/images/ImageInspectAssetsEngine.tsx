import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import exifr from 'exifr';
import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import JSZip from 'jszip';
import {
  Archive,
  Copy,
  Download,
  Film,
  Grid,
  Info,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalToggle,
  CodeOutput,
  CopyButton,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';
import { decodeGifFrames, type DecodedGifFrame } from './gifDecoder';
import {
  canvasToBlob,
  clamp,
  drawRoundedRectPath,
  encodeIcoFromCanvas,
  extensionForMime,
  fileToDataUrl,
  formatAspectRatio,
  formatBytes,
  loadImageFromBlob,
  stripExtension,
} from './imageUtils';

type InspectMode =
  | 'image-metadata'
  | 'remove-metadata'
  | 'exif-viewer'
  | 'exif-remover'
  | 'image-dimensions'
  | 'image-compare'
  | 'image-viewer'
  | 'color-extractor'
  | 'image-palette'
  | 'favicon-generator'
  | 'text-favicon'
  | 'image-to-ico'
  | 'app-icon-generator'
  | 'image-to-ascii'
  | 'sprite-sheet-generator'
  | 'placeholder-image'
  | 'image-to-base64'
  | 'gif-maker'
  | 'gif-frames'
  | 'gif-maker-media';

const MODE_OPTIONS: { id: InspectMode; label: string }[] = [
  { id: 'image-metadata', label: 'Image Metadata / EXIF' },
  { id: 'exif-viewer', label: 'EXIF Viewer' },
  { id: 'remove-metadata', label: 'Remove Metadata' },
  { id: 'exif-remover', label: 'EXIF Remover' },
  { id: 'image-dimensions', label: 'Image Dimensions' },
  { id: 'image-compare', label: 'Image Compare' },
  { id: 'image-viewer', label: 'Image Inspector / Zoom' },
  { id: 'color-extractor', label: 'Color Extractor' },
  { id: 'image-palette', label: 'Color Palette' },
  { id: 'favicon-generator', label: 'Favicon Generator' },
  { id: 'text-favicon', label: 'Text / Emoji Favicon' },
  { id: 'image-to-ico', label: 'Image to .ICO' },
  { id: 'app-icon-generator', label: 'App Icon Bundle (ZIP)' },
  { id: 'image-to-ascii', label: 'Image to ASCII' },
  { id: 'sprite-sheet-generator', label: 'Sprite Sheet Generator' },
  { id: 'placeholder-image', label: 'Placeholder Generator' },
  { id: 'image-to-base64', label: 'Image to Base64' },
  { id: 'gif-maker', label: 'Animated GIF Maker' },
  { id: 'gif-maker-media', label: 'GIF Maker (Frames)' },
  { id: 'gif-frames', label: 'GIF Frame Extractor' },
];

function resolveInspectMode(raw: unknown): InspectMode {
  const s = String(raw ?? '');
  if (MODE_OPTIONS.some((m) => m.id === s)) return s as InspectMode;
  return 'image-metadata';
}

function rgbToHexStr(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')
  );
}

function rgbToHslStr(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

interface FrameEntry {
  id: string;
  file: File;
  img: HTMLImageElement;
  width: number;
  height: number;
  url: string;
}

const ASCII_RAMPS: Record<string, string> = {
  standard: '@%#*+=-:. ',
  dense: '$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`\'. ',
  blocks: '█▓▒░ ',
  binary: '10 ',
};

const ImageInspectAssetsEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const initialMode = useMemo(
    () => resolveInspectMode(tool.preset?.mode ?? tool.slug),
    [tool.preset?.mode, tool.slug]
  );

  const [mode, setMode] = useState<InspectMode>(initialMode);
  const [frames, setFrames] = useState<FrameEntry[]>([]);
  const urlsRef = useRef<Set<string>>(new Set());

  // EXIF / Metadata state
  const [exifData, setExifData] = useState<Record<string, unknown> | null>(null);
  const [gpsData, setGpsData] = useState<{ latitude: number; longitude: number } | null>(null);
  const [strippedInfo, setStrippedInfo] = useState<{
    blob: Blob;
    tagCountAfter: number;
    url: string;
  } | null>(null);

  // Image Compare state
  const [compareImgA, setCompareImgA] = useState<FrameEntry | null>(null);
  const [compareImgB, setCompareImgB] = useState<FrameEntry | null>(null);
  const [comparePos, setComparePos] = useState(50);

  // Image Viewer state
  const [viewerZoom, setViewerZoom] = useState(100);
  const [hoverPixel, setHoverPixel] = useState<{ x: number; y: number; hex: string; rgba: string } | null>(null);
  const viewerCanvasRef = useRef<HTMLCanvasElement>(null);

  // Palette state
  const [paletteCount, setPaletteCount] = useState(8);
  const [paletteColors, setPaletteColors] = useState<{ hex: string; rgb: string; hsl: string }[]>([]);

  // Favicon / Icon state
  const [favText, setFavText] = useState(initialText?.trim() || 'JK');
  const [favBg, setFavBg] = useState('#3554f5');
  const [favFg, setFavFg] = useState('#ffffff');
  const [favRadius, setFavRadius] = useState(24);
  const favCanvasRef = useRef<HTMLCanvasElement>(null);

  // ASCII state
  const [asciiCols, setAsciiCols] = useState(90);
  const [asciiRamp, setAsciiRamp] = useState<keyof typeof ASCII_RAMPS>('standard');
  const [asciiInvert, setAsciiInvert] = useState(false);

  // Sprite sheet state
  const [spriteCols, setSpriteCols] = useState(4);
  const [spritePad, setSpritePad] = useState(4);
  const spriteCanvasRef = useRef<HTMLCanvasElement>(null);

  // Placeholder state
  const [phWidth, setPhWidth] = useState(800);
  const [phHeight, setPhHeight] = useState(450);
  const [phBg, setPhBg] = useState('#e4ddd0');
  const [phFg, setPhFg] = useState('#2b2a27');
  const [phLabel, setPhLabel] = useState(initialText?.trim() || '');
  const [phPattern, setPhPattern] = useState<'solid' | 'grid' | 'stripes'>('grid');
  const phCanvasRef = useRef<HTMLCanvasElement>(null);

  // Base64 state
  const [base64DataUrl, setBase64DataUrl] = useState('');

  // GIF Maker state
  const [gifDelayMs, setGifDelayMs] = useState(250);
  const [gifWidth, setGifWidth] = useState(480);
  const [gifLoop, setGifLoop] = useState(true);
  const [gifPreviewUrl, setGifPreviewUrl] = useState<string | null>(null);
  const [gifBlob, setGifBlob] = useState<Blob | null>(null);
  const [gifBusy, setGifBusy] = useState(false);

  // GIF Frames extractor state
  const [decodedFrames, setDecodedFrames] = useState<DecodedGifFrame[]>([]);
  const [gifInfo, setGifInfo] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    return () => {
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current.clear();
    };
  }, []);

  const primary = frames[0] ?? null;

  const inspectFile = useCallback(async (entry: FrameEntry) => {
    // EXIF parsing
    try {
      const parsed = (await exifr.parse(entry.file, {
        tiff: true,
        exif: true,
        gps: true,
        xmp: true,
        icc: true,
        iptc: true,
        jfif: true,
        ihdr: true,
      })) as Record<string, unknown> | undefined;
      setExifData(parsed ?? {});
    } catch {
      setExifData({});
    }
    try {
      const gps = await exifr.gps(entry.file);
      setGpsData(gps ?? null);
    } catch {
      setGpsData(null);
    }
    setStrippedInfo(null);

    // Base64
    try {
      const dataUrl = await fileToDataUrl(entry.file);
      setBase64DataUrl(dataUrl);
    } catch {
      setBase64DataUrl('');
    }
  }, []);

  const handleLoadFiles = useCallback(
    async (files: File[]) => {
      if (mode === 'gif-frames') {
        const gifFile = files[0];
        if (!gifFile) return;
        try {
          const decoded = await decodeGifFrames(gifFile);
          setDecodedFrames(decoded.frames);
          setGifInfo({ width: decoded.width, height: decoded.height });
          showToast(`Extracted ${decoded.frames.length} GIF frames`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to parse GIF');
        }
        return;
      }

      const loaded: FrameEntry[] = [];
      for (const f of files) {
        try {
          const res = await loadImageFromBlob(f, f.name);
          const url = URL.createObjectURL(f);
          urlsRef.current.add(url);
          loaded.push({
            id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
            file: f,
            img: res.img,
            width: res.width,
            height: res.height,
            url,
          });
        } catch (err) {
          showToast(`Skipped ${f.name}: ${err instanceof Error ? err.message : 'invalid image'}`);
        }
      }
      if (!loaded.length) return;
      setFrames((prev) => [...prev, ...loaded]);
      if (!compareImgA) setCompareImgA(loaded[0]);
      if (loaded[1] && !compareImgB) setCompareImgB(loaded[1]);
      if (frames.length === 0 && loaded[0]) {
        void inspectFile(loaded[0]);
      }
    },
    [mode, compareImgA, compareImgB, frames.length, inspectFile, showToast]
  );

  useEffect(() => {
    if (initialFile) void handleLoadFiles([initialFile]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Extract palette when primary image or paletteCount changes
  useEffect(() => {
    if (!primary || (mode !== 'color-extractor' && mode !== 'image-palette')) return;
    const c = document.createElement('canvas');
    const maxSample = 160;
    const s = Math.min(1, maxSample / Math.max(primary.width, primary.height));
    c.width = Math.max(1, Math.round(primary.width * s));
    c.height = Math.max(1, Math.round(primary.height * s));
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(primary.img, 0, 0, c.width, c.height);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    const pal = quantize(id.data, paletteCount);
    setPaletteColors(
      pal.map(([r, g, b]) => ({
        hex: rgbToHexStr(r, g, b),
        rgb: `rgb(${r}, ${g}, ${b})`,
        hsl: rgbToHslStr(r, g, b),
      }))
    );
  }, [primary, paletteCount, mode]);

  // Viewer canvas draw
  useEffect(() => {
    if (!primary || mode !== 'image-viewer' || !viewerCanvasRef.current) return;
    const c = viewerCanvasRef.current;
    c.width = primary.width;
    c.height = primary.height;
    c.getContext('2d')?.drawImage(primary.img, 0, 0);
  }, [primary, mode]);

  // Favicon canvas draw
  const renderFaviconCanvas = useCallback(
    (target: HTMLCanvasElement, size = 512) => {
      target.width = size;
      target.height = size;
      const ctx = target.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      const rad = (favRadius / 100) * (size / 2);
      drawRoundedRectPath(ctx, 0, 0, size, size, rad);
      ctx.clip();

      if (mode !== 'text-favicon' && primary) {
        const s = Math.max(size / primary.width, size / primary.height);
        const dw = primary.width * s;
        const dh = primary.height * s;
        ctx.drawImage(primary.img, (size - dw) / 2, (size - dh) / 2, dw, dh);
      } else {
        ctx.fillStyle = favBg;
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = favFg;
        ctx.font = `900 ${Math.round(size * 0.46)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(favText || 'JK', size / 2, size / 2 + size * 0.03, size * 0.84);
      }
      ctx.restore();
    },
    [favRadius, mode, primary, favBg, favFg, favText]
  );

  useEffect(() => {
    if (
      favCanvasRef.current &&
      (mode === 'favicon-generator' ||
        mode === 'text-favicon' ||
        mode === 'image-to-ico' ||
        mode === 'app-icon-generator')
    ) {
      renderFaviconCanvas(favCanvasRef.current, 256);
    }
  }, [mode, renderFaviconCanvas]);

  // ASCII computation
  const asciiOutput = useMemo(() => {
    if (!primary || mode !== 'image-to-ascii') return '';
    const ramp = ASCII_RAMPS[asciiRamp] ?? ASCII_RAMPS.standard;
    const cols = clamp(asciiCols, 20, 200);
    const rows = Math.max(1, Math.round((primary.height / primary.width) * cols * 0.5));
    const c = document.createElement('canvas');
    c.width = cols;
    c.height = rows;
    const ctx = c.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(primary.img, 0, 0, cols, rows);
    const d = ctx.getImageData(0, 0, cols, rows).data;
    const lines: string[] = [];
    for (let y = 0; y < rows; y++) {
      let line = '';
      for (let x = 0; x < cols; x++) {
        const o = (y * cols + x) * 4;
        let lum = (0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]) / 255;
        if (asciiInvert) lum = 1 - lum;
        const idx = Math.min(ramp.length - 1, Math.floor(lum * (ramp.length - 1)));
        line += ramp[idx];
      }
      lines.push(line);
    }
    return lines.join('\n');
  }, [primary, mode, asciiCols, asciiRamp, asciiInvert]);

  // Sprite sheet computation
  const spriteManifest = useMemo(() => {
    if (!frames.length || mode !== 'sprite-sheet-generator') return '';
    const cols = Math.max(1, spriteCols);
    const pad = Math.max(0, spritePad);
    const cellW = Math.max(...frames.map((f) => f.width));
    const cellH = Math.max(...frames.map((f) => f.height));
    const rows = Math.ceil(frames.length / cols);
    const sheetW = cols * cellW + pad * (cols + 1);
    const sheetH = rows * cellH + pad * (rows + 1);

    const c = spriteCanvasRef.current;
    if (c) {
      c.width = sheetW;
      c.height = sheetH;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, sheetW, sheetH);
        frames.forEach((f, idx) => {
          const r = Math.floor(idx / cols);
          const col = idx % cols;
          const x = pad + col * (cellW + pad);
          const y = pad + r * (cellH + pad);
          ctx.drawImage(f.img, x, y);
        });
      }
    }

    const entries = frames.map((f, idx) => {
      const r = Math.floor(idx / cols);
      const col = idx % cols;
      return {
        name: f.file.name,
        x: pad + col * (cellW + pad),
        y: pad + r * (cellH + pad),
        width: f.width,
        height: f.height,
      };
    });
    return JSON.stringify({ width: sheetW, height: sheetH, sprites: entries }, null, 2);
  }, [frames, mode, spriteCols, spritePad]);

  // Placeholder canvas draw
  useEffect(() => {
    if (mode !== 'placeholder-image' || !phCanvasRef.current) return;
    const c = phCanvasRef.current;
    const w = clamp(phWidth, 16, 4000);
    const h = clamp(phHeight, 16, 4000);
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = phBg;
    ctx.fillRect(0, 0, w, h);

    if (phPattern === 'grid') {
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    } else if (phPattern === 'stripes') {
      ctx.strokeStyle = 'rgba(0,0,0,0.07)';
      ctx.lineWidth = 14;
      for (let x = -h; x < w + h; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
      }
    }

    const label = phLabel.trim() || `${w} × ${h}`;
    ctx.fillStyle = phFg;
    ctx.font = `900 ${Math.max(16, Math.round(Math.min(w, h) * 0.11))}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2, w * 0.88);
  }, [mode, phWidth, phHeight, phBg, phFg, phLabel, phPattern]);

  // Status reporting
  useEffect(() => {
    const label = MODE_OPTIONS.find((m) => m.id === mode)?.label ?? mode;
    if (mode === 'gif-frames') {
      onStatusChange?.(
        decodedFrames.length
          ? `${decodedFrames.length} frames (${gifInfo?.width}×${gifInfo?.height}px)`
          : `${label} · Waiting for .gif`
      );
      return;
    }
    if (mode === 'placeholder-image') {
      onStatusChange?.(`${label} · ${phWidth}×${phHeight}px`);
      return;
    }
    onStatusChange?.(
      primary
        ? `${label} · ${primary.width}×${primary.height}px (${formatBytes(primary.file.size)})`
        : `${label} · Ready`
    );
  }, [mode, primary, decodedFrames.length, gifInfo, phWidth, phHeight, onStatusChange]);

  const handleStripMetadata = async () => {
    if (!primary) return;
    const c = document.createElement('canvas');
    c.width = primary.width;
    c.height = primary.height;
    c.getContext('2d')?.drawImage(primary.img, 0, 0);
    const outMime =
      primary.file.type === 'image/jpeg'
        ? 'image/jpeg'
        : primary.file.type === 'image/webp'
        ? 'image/webp'
        : 'image/png';
    const cleanBlob = await canvasToBlob(c, outMime, 0.94);
    let afterTags: Record<string, unknown> = {};
    try {
      afterTags = (await exifr.parse(cleanBlob)) ?? {};
    } catch {
      afterTags = {};
    }
    const url = URL.createObjectURL(cleanBlob);
    urlsRef.current.add(url);
    setStrippedInfo({
      blob: cleanBlob,
      tagCountAfter: Object.keys(afterTags).length,
      url,
    });
    showToast('Metadata stripped via clean Canvas re-encode');
  };

  const handleGenerateGif = async () => {
    if (!frames.length) return;
    setGifBusy(true);
    try {
      const targetW = clamp(gifWidth, 64, 1280);
      const first = frames[0];
      const targetH = Math.max(1, Math.round((first.height / first.width) * targetW));
      const enc = GIFEncoder();

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable');

      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        const s = Math.min(targetW / f.width, targetH / f.height);
        const dw = f.width * s;
        const dh = f.height * s;
        ctx.drawImage(f.img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
        const { data } = ctx.getImageData(0, 0, targetW, targetH);
        const palette = quantize(data, 256);
        const index = applyPalette(data, palette);
        enc.writeFrame(index, targetW, targetH, {
          palette,
          delay: gifDelayMs,
          repeat: gifLoop ? 0 : -1,
        });
      }

      enc.finish();
      const bytes = new Uint8Array(enc.bytes());
      const blob = new Blob([bytes], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);
      urlsRef.current.add(url);
      setGifBlob(blob);
      setGifPreviewUrl(url);
      showToast(`Encoded ${frames.length}-frame GIF (${formatBytes(blob.size)})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GIF encoding failed');
    } finally {
      setGifBusy(false);
    }
  };

  const needsFileUpload =
    mode !== 'placeholder-image' && mode !== 'text-favicon';

  return (
    <div className="space-y-4">
      <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
        <BrutalSelect
          label="Asset & Inspection Mode (20)"
          value={mode}
          onChange={(e) => setMode(e.target.value as InspectMode)}
          className="min-w-[260px]"
        >
          {MODE_OPTIONS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </BrutalSelect>

        {frames.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="brutal-btn px-2.5 py-1 text-xs cursor-pointer">
              <Plus className="h-3.5 w-3.5" />
              Add image(s)
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void handleLoadFiles(Array.from(e.target.files));
                }}
              />
            </label>
            <BrutalButton
              size="sm"
              variant="ghost"
              onClick={() => {
                setFrames([]);
                setExifData(null);
                setStrippedInfo(null);
                setDecodedFrames([]);
                setGifBlob(null);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset
            </BrutalButton>
          </div>
        )}
      </div>

      {/* Dropzone when waiting for input */}
      {needsFileUpload &&
        ((mode === 'gif-frames' && decodedFrames.length === 0) ||
          (mode !== 'gif-frames' && frames.length === 0)) && (
          <FileDropzone
            accept={mode === 'gif-frames' ? 'image/gif' : 'image/*'}
            multiple={
              mode === 'gif-maker' ||
              mode === 'gif-maker-media' ||
              mode === 'sprite-sheet-generator' ||
              mode === 'image-compare' ||
              mode === 'image-dimensions'
            }
            initialFile={initialFile}
            title={
              mode === 'gif-frames'
                ? 'Drop an animated .gif file'
                : mode === 'gif-maker' || mode === 'gif-maker-media'
                ? 'Drop multiple frames to encode an animated GIF'
                : 'Drop an image to inspect or generate assets'
            }
            subtitle="100% local in your browser · nothing uploaded"
            onFiles={handleLoadFiles}
          />
        )}

      {/* 1. Metadata / EXIF Viewer & Remover */}
      {(mode === 'image-metadata' ||
        mode === 'exif-viewer' ||
        mode === 'remove-metadata' ||
        mode === 'exif-remover') &&
        primary && (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="brutal-card p-3.5 space-y-2.5">
                <img
                  src={primary.url}
                  alt={primary.file.name}
                  className="max-h-[220px] w-full rounded border border-[var(--ink)] object-contain checker-bg"
                />
                <div className="font-mono text-xs space-y-1">
                  <div><strong>File:</strong> {primary.file.name}</div>
                  <div><strong>Size:</strong> {formatBytes(primary.file.size)}</div>
                  <div><strong>Dimensions:</strong> {primary.width} × {primary.height}px</div>
                  <div><strong>Aspect:</strong> {formatAspectRatio(primary.width, primary.height)}</div>
                </div>
                <BrutalButton
                  size="sm"
                  variant="primary"
                  onClick={() => void handleStripMetadata()}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Strip Metadata & Re-encode
                </BrutalButton>
                {strippedInfo && (
                  <div className="rounded border-[1.5px] border-[var(--success)] bg-[var(--field)] p-2.5 text-xs space-y-2">
                    <div className="font-bold text-[var(--success)]">
                      Cleaned · {strippedInfo.tagCountAfter} EXIF tags remaining · {formatBytes(strippedInfo.blob.size)}
                    </div>
                    <BrutalButton
                      size="sm"
                      variant="accent"
                      onClick={() =>
                        triggerBlobDownload(
                          strippedInfo.blob,
                          `${stripExtension(primary.file.name)}-clean.${extensionForMime(strippedInfo.blob.type)}`
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Clean Image
                    </BrutalButton>
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-3 lg:col-span-7">
              {gpsData && (
                <div className="brutal-card border-[var(--warning)] p-3 text-xs">
                  <strong className="text-[var(--warning)]">GPS Coordinates Embedded:</strong>{' '}
                  <span className="font-mono">
                    {gpsData.latitude.toFixed(6)}, {gpsData.longitude.toFixed(6)}
                  </span>
                </div>
              )}
              <CodeOutput
                title={`Parsed EXIF / Metadata (${Object.keys(exifData ?? {}).length} tags)`}
                code={
                  exifData && Object.keys(exifData).length > 0
                    ? JSON.stringify(exifData, null, 2)
                    : '// No EXIF / XMP / IPTC metadata tags found in this file.'
                }
                filename={`${stripExtension(primary.file.name)}-metadata.json`}
                maxHeight="420px"
              />
            </div>
          </div>
        )}

      {/* 2. Image Dimensions */}
      {mode === 'image-dimensions' && frames.length > 0 && (
        <div className="brutal-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] font-mono uppercase">
              <tr>
                <th className="p-3">Preview</th>
                <th className="p-3">File</th>
                <th className="p-3">Width × Height</th>
                <th className="p-3">Aspect</th>
                <th className="p-3">Megapixels</th>
                <th className="p-3">File Size</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line-soft)]">
              {frames.map((f) => (
                <tr key={f.id}>
                  <td className="p-2.5">
                    <img src={f.url} alt="" className="h-10 w-10 rounded border border-[var(--ink)] object-cover" />
                  </td>
                  <td className="p-2.5 font-bold">{f.file.name}</td>
                  <td className="p-2.5 font-mono">{f.width} × {f.height}px</td>
                  <td className="p-2.5 font-mono">{formatAspectRatio(f.width, f.height)}</td>
                  <td className="p-2.5 font-mono">{((f.width * f.height) / 1_000_000).toFixed(2)} MP</td>
                  <td className="p-2.5 font-mono">{formatBytes(f.file.size)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. Image Compare */}
      {mode === 'image-compare' && frames.length > 0 && (
        <div className="space-y-3">
          <div className="brutal-card p-3.5 grid gap-3 sm:grid-cols-2">
            <div>
              <span className="mono-label text-[var(--ink-2)]">Image A (Left)</span>
              <input
                type="file"
                accept="image/*"
                className="mt-1 block w-full text-xs"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const res = await loadImageFromBlob(f, f.name);
                  const url = URL.createObjectURL(f);
                  urlsRef.current.add(url);
                  setCompareImgA({ id: 'a', file: f, img: res.img, width: res.width, height: res.height, url });
                }}
              />
            </div>
            <div>
              <span className="mono-label text-[var(--ink-2)]">Image B (Right)</span>
              <input
                type="file"
                accept="image/*"
                className="mt-1 block w-full text-xs"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const res = await loadImageFromBlob(f, f.name);
                  const url = URL.createObjectURL(f);
                  urlsRef.current.add(url);
                  setCompareImgB({ id: 'b', file: f, img: res.img, width: res.width, height: res.height, url });
                }}
              />
            </div>
          </div>

          {compareImgA && (
            <div className="brutal-card p-3.5 space-y-3">
              <BrutalSlider
                label="Comparison split"
                value={comparePos}
                min={0}
                max={100}
                defaultValue={50}
                unit="%"
                onChange={setComparePos}
              />
              <div className="checker-bg relative flex min-h-[340px] items-center justify-center overflow-hidden rounded border border-[var(--ink)] p-3">
                <div className="relative inline-block max-h-[500px] max-w-full">
                  <img
                    src={(compareImgB ?? compareImgA).url}
                    alt="B"
                    className="block max-h-[480px] max-w-full object-contain"
                  />
                  <img
                    src={compareImgA.url}
                    alt="A"
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                    style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                  />
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_0_1px_#1f1e1a]"
                    style={{ left: `${comparePos}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Image Viewer */}
      {mode === 'image-viewer' && primary && (
        <div className="space-y-3">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-3">
            <div className="flex items-center gap-2">
              <BrutalButton size="sm" onClick={() => setViewerZoom((z) => Math.max(25, z - 25))}>
                <ZoomOut className="h-3.5 w-3.5" />
              </BrutalButton>
              <span className="font-mono text-xs font-bold">{viewerZoom}%</span>
              <BrutalButton size="sm" onClick={() => setViewerZoom((z) => Math.min(400, z + 25))}>
                <ZoomIn className="h-3.5 w-3.5" />
              </BrutalButton>
              <BrutalButton size="sm" onClick={() => setViewerZoom(100)}>100%</BrutalButton>
            </div>
            {hoverPixel ? (
              <div className="flex items-center gap-2 font-mono text-xs">
                <span
                  className="inline-block h-4 w-4 rounded border border-[var(--ink)]"
                  style={{ backgroundColor: hoverPixel.hex }}
                />
                <span>
                  ({hoverPixel.x}, {hoverPixel.y}) · {hoverPixel.hex} · {hoverPixel.rgba}
                </span>
              </div>
            ) : (
              <span className="font-mono text-xs text-[var(--ink-3)]">
                Hover image to inspect pixel coordinates & RGB
              </span>
            )}
          </div>
          <div className="brutal-card checker-bg max-h-[560px] overflow-auto p-4 text-center">
            <canvas
              ref={viewerCanvasRef}
              className="inline-block shadow-[var(--sh)] cursor-crosshair"
              style={{
                width: `${(primary.width * viewerZoom) / 100}px`,
                height: `${(primary.height * viewerZoom) / 100}px`,
                imageRendering: viewerZoom >= 200 ? 'pixelated' : 'auto',
              }}
              onMouseMove={(e) => {
                const c = viewerCanvasRef.current;
                if (!c) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = clamp(Math.floor(((e.clientX - rect.left) / rect.width) * c.width), 0, c.width - 1);
                const y = clamp(Math.floor(((e.clientY - rect.top) / rect.height) * c.height), 0, c.height - 1);
                const px = c.getContext('2d')?.getImageData(x, y, 1, 1).data;
                if (px) {
                  setHoverPixel({
                    x,
                    y,
                    hex: rgbToHexStr(px[0], px[1], px[2]),
                    rgba: `rgba(${px[0]}, ${px[1]}, ${px[2]}, ${(px[3] / 255).toFixed(2)})`,
                  });
                }
              }}
            />
          </div>
        </div>
      )}

      {/* 5. Color Extractor & Palette */}
      {(mode === 'color-extractor' || mode === 'image-palette') && primary && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="brutal-card p-3.5 space-y-3 lg:col-span-5">
            <img
              src={primary.url}
              alt={primary.file.name}
              className="max-h-[260px] w-full rounded border border-[var(--ink)] object-contain checker-bg"
            />
            <BrutalSlider
              label="Palette size"
              value={paletteCount}
              min={3}
              max={16}
              defaultValue={8}
              onChange={setPaletteCount}
            />
            <CopyButton
              text={paletteColors.map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n')}
              label="Copy CSS Variables"
            />
          </div>
          <div className="brutal-card p-3.5 space-y-2.5 lg:col-span-7">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4" />
              <span className="mono-label text-[var(--ink-2)]">Extracted Palette ({paletteColors.length})</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {paletteColors.map((c, idx) => (
                <button
                  key={`${c.hex}-${idx}`}
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(c.hex);
                    showToast(`Copied ${c.hex}`);
                  }}
                  className="flex cursor-pointer items-center gap-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-2 text-left hover:bg-[var(--surface-2)]"
                >
                  <div
                    className="h-10 w-10 shrink-0 rounded border border-[var(--ink)]"
                    style={{ backgroundColor: c.hex }}
                  />
                  <div className="min-w-0 font-mono text-xs">
                    <div className="font-black">{c.hex.toUpperCase()}</div>
                    <div className="truncate text-[10px] text-[var(--ink-3)]">{c.rgb}</div>
                    <div className="truncate text-[10px] text-[var(--ink-3)]">{c.hsl}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 6. Favicon / ICO / App Icon Generator */}
      {(mode === 'favicon-generator' ||
        mode === 'text-favicon' ||
        mode === 'image-to-ico' ||
        mode === 'app-icon-generator') && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="brutal-card p-3.5 space-y-3 lg:col-span-5">
            {(mode === 'text-favicon' || !primary) && (
              <>
                <BrutalInput
                  label="Text or Emoji"
                  value={favText}
                  onChange={(e) => setFavText(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                    <span>Background</span>
                    <input
                      type="color"
                      value={favBg}
                      onChange={(e) => setFavBg(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                    <span>Text color</span>
                    <input
                      type="color"
                      value={favFg}
                      onChange={(e) => setFavFg(e.target.value)}
                      className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                </div>
              </>
            )}
            <BrutalSlider
              label="Corner radius"
              value={favRadius}
              min={0}
              max={100}
              defaultValue={24}
              unit="%"
              onChange={setFavRadius}
            />
            <div className="flex flex-wrap gap-2">
              <BrutalButton
                size="sm"
                variant="primary"
                onClick={async () => {
                  const master = document.createElement('canvas');
                  renderFaviconCanvas(master, 512);
                  const icoBlob = await encodeIcoFromCanvas(master, [16, 32, 48, 64]);
                  triggerBlobDownload(icoBlob, 'favicon.ico');
                  showToast('Exported multi-size favicon.ico');
                }}
              >
                <Download className="h-3.5 w-3.5" />
                Download .ICO
              </BrutalButton>
              <BrutalButton
                size="sm"
                onClick={async () => {
                  const master = document.createElement('canvas');
                  renderFaviconCanvas(master, 512);
                  const zip = new JSZip();
                  const sizes = [16, 32, 48, 64, 180, 192, 512];
                  for (const s of sizes) {
                    const c = document.createElement('canvas');
                    renderFaviconCanvas(c, s);
                    const b = await canvasToBlob(c, 'image/png', 1);
                    zip.file(`icon-${s}x${s}.png`, b);
                  }
                  const icoBlob = await encodeIcoFromCanvas(master, [16, 32, 48]);
                  zip.file('favicon.ico', icoBlob);
                  zip.file(
                    'site.webmanifest',
                    JSON.stringify(
                      {
                        name: 'App',
                        icons: [
                          { src: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
                          { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png' },
                        ],
                      },
                      null,
                      2
                    )
                  );
                  const z = await zip.generateAsync({ type: 'blob' });
                  triggerBlobDownload(z, 'jellytools-icons-bundle.zip');
                  showToast('Downloaded ZIP icon bundle');
                }}
              >
                <Archive className="h-3.5 w-3.5" />
                Download Bundle (ZIP)
              </BrutalButton>
            </div>
          </div>
          <div className="brutal-card checker-bg flex flex-col items-center justify-center gap-4 p-6 lg:col-span-7">
            <canvas ref={favCanvasRef} className="h-40 w-40 rounded shadow-[var(--sh)]" />
            <div className="font-mono text-xs text-[var(--ink-2)]">
              Multi-size ICO (16, 32, 48, 64px) + PNG bundle (up to 512×512)
            </div>
          </div>
        </div>
      )}

      {/* 7. Image to ASCII */}
      {mode === 'image-to-ascii' && primary && (
        <div className="space-y-3">
          <div className="brutal-card p-3.5 grid gap-3 sm:grid-cols-3">
            <BrutalSlider
              label="ASCII columns"
              value={asciiCols}
              min={20}
              max={180}
              defaultValue={90}
              onChange={setAsciiCols}
            />
            <BrutalSelect
              label="Character ramp"
              value={asciiRamp}
              onChange={(e) => setAsciiRamp(e.target.value as keyof typeof ASCII_RAMPS)}
            >
              <option value="standard">Standard (@%#*+=-:. )</option>
              <option value="dense">Dense 70-char ramp</option>
              <option value="blocks">Unicode Blocks (█▓▒░)</option>
              <option value="binary">Binary (1/0)</option>
            </BrutalSelect>
            <div className="flex items-end pb-1">
              <BrutalToggle label="Invert brightness" checked={asciiInvert} onChange={setAsciiInvert} />
            </div>
          </div>
          <CodeOutput
            title="ASCII Art Output"
            code={asciiOutput}
            filename={`${stripExtension(primary.file.name)}-ascii.txt`}
            maxHeight="460px"
          />
        </div>
      )}

      {/* 8. Sprite Sheet Generator */}
      {mode === 'sprite-sheet-generator' && frames.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="brutal-card p-3.5 space-y-3 lg:col-span-4">
            <div className="flex items-center gap-2">
              <Grid className="h-4 w-4" />
              <span className="mono-label text-[var(--ink-2)]">Sprite Sheet ({frames.length})</span>
            </div>
            <BrutalSlider
              label="Columns"
              value={spriteCols}
              min={1}
              max={12}
              defaultValue={4}
              onChange={setSpriteCols}
            />
            <BrutalSlider
              label="Padding (px)"
              value={spritePad}
              min={0}
              max={32}
              defaultValue={4}
              unit="px"
              onChange={setSpritePad}
            />
            <BrutalButton
              size="sm"
              variant="primary"
              onClick={async () => {
                if (!spriteCanvasRef.current) return;
                const zip = new JSZip();
                const sheetBlob = await canvasToBlob(spriteCanvasRef.current, 'image/png', 1);
                zip.file('spritesheet.png', sheetBlob);
                zip.file('spritesheet.json', spriteManifest);
                const z = await zip.generateAsync({ type: 'blob' });
                triggerBlobDownload(z, 'spritesheet-bundle.zip');
                showToast('Exported sprite sheet + JSON');
              }}
            >
              <Archive className="h-3.5 w-3.5" />
              Download ZIP (PNG + JSON)
            </BrutalButton>
          </div>
          <div className="space-y-3 lg:col-span-8">
            <div className="brutal-card checker-bg p-4 flex justify-center overflow-auto max-h-[340px]">
              <canvas ref={spriteCanvasRef} className="max-w-full shadow-[var(--sh)]" />
            </div>
            <CodeOutput
              title="Sprite Coordinates JSON"
              code={spriteManifest}
              filename="spritesheet.json"
              maxHeight="200px"
            />
          </div>
        </div>
      )}

      {/* 9. Placeholder Image Generator */}
      {mode === 'placeholder-image' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="brutal-card p-3.5 space-y-3 lg:col-span-4">
            <div className="grid grid-cols-2 gap-2">
              <BrutalInput
                label="Width (px)"
                type="number"
                min={16}
                max={4000}
                value={phWidth}
                onChange={(e) => setPhWidth(clamp(Number(e.target.value) || 800, 16, 4000))}
              />
              <BrutalInput
                label="Height (px)"
                type="number"
                min={16}
                max={4000}
                value={phHeight}
                onChange={(e) => setPhHeight(clamp(Number(e.target.value) || 450, 16, 4000))}
              />
            </div>
            <BrutalInput
              label="Custom text (blank = dimensions)"
              value={phLabel}
              onChange={(e) => setPhLabel(e.target.value)}
              placeholder={`${phWidth} × ${phHeight}`}
            />
            <BrutalSelect
              label="Pattern"
              value={phPattern}
              onChange={(e) => setPhPattern(e.target.value as 'solid' | 'grid' | 'stripes')}
            >
              <option value="grid">Blueprint Grid</option>
              <option value="stripes">Diagonal Stripes</option>
              <option value="solid">Solid Fill</option>
            </BrutalSelect>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                <span>Background</span>
                <input
                  type="color"
                  value={phBg}
                  onChange={(e) => setPhBg(e.target.value)}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                />
              </label>
              <label className="block space-y-1 text-xs font-bold text-[var(--ink-2)]">
                <span>Text color</span>
                <input
                  type="color"
                  value={phFg}
                  onChange={(e) => setPhFg(e.target.value)}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <BrutalButton
                size="sm"
                variant="primary"
                onClick={async () => {
                  if (!phCanvasRef.current) return;
                  const b = await canvasToBlob(phCanvasRef.current, 'image/png', 1);
                  triggerBlobDownload(b, `placeholder-${phWidth}x${phHeight}.png`);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </BrutalButton>
              <BrutalButton
                size="sm"
                onClick={async () => {
                  if (!phCanvasRef.current) return;
                  const b = await canvasToBlob(phCanvasRef.current, 'image/webp', 0.9);
                  triggerBlobDownload(b, `placeholder-${phWidth}x${phHeight}.webp`);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                WebP
              </BrutalButton>
            </div>
          </div>
          <div className="brutal-card checker-bg flex items-center justify-center p-4 lg:col-span-8">
            <canvas
              ref={phCanvasRef}
              className="max-h-[500px] max-w-full rounded shadow-[var(--sh)]"
              style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
            />
          </div>
        </div>
      )}

      {/* 10. Image to Base64 */}
      {mode === 'image-to-base64' && primary && (
        <div className="space-y-3">
          <div className="brutal-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono font-bold">
              {primary.file.name} · {formatBytes(primary.file.size)} → Base64 length {base64DataUrl.length.toLocaleString()} chars
            </span>
            <div className="flex gap-2">
              <CopyButton text={`<img src="${base64DataUrl}" alt="${primary.file.name}" />`} label="Copy <img>" />
              <CopyButton text={`background-image: url('${base64DataUrl}');`} label="Copy CSS" />
            </div>
          </div>
          <CodeOutput
            title="Data URL (Base64)"
            code={base64DataUrl}
            filename={`${stripExtension(primary.file.name)}-base64.txt`}
            maxHeight="360px"
          />
        </div>
      )}

      {/* 11. Animated GIF Maker */}
      {(mode === 'gif-maker' || mode === 'gif-maker-media') && frames.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="brutal-card p-3.5 space-y-3 lg:col-span-4">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4" />
              <span className="mono-label text-[var(--ink-2)]">GIF Encoder ({frames.length} frames)</span>
            </div>
            <BrutalSlider
              label="Frame delay"
              value={gifDelayMs}
              min={40}
              max={2000}
              step={10}
              defaultValue={250}
              unit="ms"
              onChange={setGifDelayMs}
            />
            <BrutalSlider
              label="Output width"
              value={gifWidth}
              min={120}
              max={1024}
              step={16}
              defaultValue={480}
              unit="px"
              onChange={setGifWidth}
            />
            <BrutalToggle label="Loop infinitely" checked={gifLoop} onChange={setGifLoop} />
            <div className="flex flex-wrap gap-2">
              <BrutalButton
                size="sm"
                variant="primary"
                disabled={gifBusy}
                onClick={() => void handleGenerateGif()}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {gifBusy ? 'Encoding GIF…' : 'Encode Animated GIF'}
              </BrutalButton>
              {gifBlob && (
                <BrutalButton
                  size="sm"
                  variant="accent"
                  onClick={() => triggerBlobDownload(gifBlob, 'jellytools-animation.gif')}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .GIF ({formatBytes(gifBlob.size)})
                </BrutalButton>
              )}
            </div>
            <div className="space-y-1 max-h-[200px] overflow-y-auto border-t border-[var(--line-soft)] pt-2">
              {frames.map((f, idx) => (
                <div key={f.id} className="flex items-center justify-between text-xs">
                  <span className="truncate font-mono">
                    #{idx + 1} {f.file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFrames((prev) => prev.filter((x) => x.id !== f.id))}
                    className="p-1 hover:text-[var(--danger)] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="brutal-card checker-bg flex min-h-[340px] items-center justify-center p-4 lg:col-span-8">
            {gifPreviewUrl ? (
              <img
                src={gifPreviewUrl}
                alt="Animated GIF preview"
                className="max-h-[480px] max-w-full rounded shadow-[var(--sh)]"
              />
            ) : (
              <div className="text-center text-xs text-[var(--ink-2)] space-y-2">
                <Info className="mx-auto h-6 w-6" />
                <div>Click “Encode Animated GIF” to render with real LZW quantization.</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 12. GIF Frames Extractor */}
      {mode === 'gif-frames' && decodedFrames.length > 0 && (
        <div className="space-y-3">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-3">
            <span className="font-mono text-xs font-bold">
              Extracted {decodedFrames.length} frames ({gifInfo?.width}×{gifInfo?.height}px)
            </span>
            <BrutalButton
              size="sm"
              variant="primary"
              onClick={async () => {
                const zip = new JSZip();
                decodedFrames.forEach((f) => {
                  zip.file(`frame-${String(f.index + 1).padStart(3, '0')}.png`, f.blob);
                });
                const z = await zip.generateAsync({ type: 'blob' });
                triggerBlobDownload(z, 'gif-frames.zip');
                showToast(`Exported ${decodedFrames.length} frames in ZIP`);
              }}
            >
              <Archive className="h-3.5 w-3.5" />
              Download All Frames (ZIP)
            </BrutalButton>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {decodedFrames.map((f) => (
              <div key={f.index} className="brutal-card p-2 space-y-2">
                <img
                  src={f.dataUrl}
                  alt={`Frame ${f.index + 1}`}
                  className="h-28 w-full rounded border border-[var(--ink)] object-contain checker-bg"
                />
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span>#{f.index + 1} · {f.delayMs}ms</span>
                  <BrutalButton
                    size="sm"
                    onClick={() =>
                      triggerBlobDownload(f.blob, `frame-${String(f.index + 1).padStart(3, '0')}.png`)
                    }
                  >
                    <Download className="h-3 w-3" />
                  </BrutalButton>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ImageInspectAssetsEngine;
