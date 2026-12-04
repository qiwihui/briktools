import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Pipette,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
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
  loadImageFromBlob,
  stripExtension,
} from './imageUtils';

type AnnotateSlug =
  | 'image-redact'
  | 'image-pixelate'
  | 'image-watermark'
  | 'meme-generator'
  | 'add-caption'
  | 'add-text-to-image'
  | 'remove-background'
  | 'remove-white-background'
  | 'signature-extractor'
  | 'green-screen-remover';

type TabGroup = 'redact' | 'watermark' | 'meme' | 'bg';

interface RedactBox {
  id: string;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  kind: 'solid' | 'pixelate' | 'blur';
  color: string;
  blockSize: number;
}

interface TextItem {
  id: string;
  text: string;
  x: number; // normalized 0..1
  y: number;
  size: number;
  color: string;
  stroke: string;
}

function slugToTab(slug: string): TabGroup {
  if (slug === 'image-redact' || slug === 'image-pixelate') return 'redact';
  if (slug === 'image-watermark') return 'watermark';
  if (slug === 'meme-generator' || slug === 'add-caption' || slug === 'add-text-to-image') return 'meme';
  return 'bg';
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')
  );
}

const ImageAnnotateBgEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const initialSlug = String(tool.preset?.mode ?? tool.slug) as AnnotateSlug;

  const [tab, setTab] = useState<TabGroup>(() => slugToTab(initialSlug));
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [fileName, setFileName] = useState('image');

  // Redact / Pixelate state
  const [redactKind, setRedactKind] = useState<'solid' | 'pixelate' | 'blur'>(
    initialSlug === 'image-pixelate' ? 'pixelate' : 'solid'
  );
  const [redactColor, setRedactColor] = useState('#111111');
  const [pixelSize, setPixelSize] = useState(14);
  const [boxes, setBoxes] = useState<RedactBox[]>([]);
  const [draftBox, setDraftBox] = useState<RedactBox | null>(null);
  const dragBoxRef = useRef<{ active: boolean; sx: number; sy: number }>({
    active: false,
    sx: 0,
    sy: 0,
  });

  // Watermark state
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmTiled, setWmTiled] = useState(true);
  const [wmOpacity, setWmOpacity] = useState(28);
  const [wmAngle, setWmAngle] = useState(-30);
  const [wmSize, setWmSize] = useState(36);
  const [wmGap, setWmGap] = useState(180);
  const [wmColor, setWmColor] = useState('#ffffff');

  // Meme / Caption / Text state
  const [memeTop, setMemeTop] = useState(initialSlug === 'meme-generator' ? 'WHEN IT RUNS' : '');
  const [memeBottom, setMemeBottom] = useState(
    initialSlug === 'meme-generator' ? '100% LOCALLY IN BROWSER' : ''
  );
  const [captionStrip, setCaptionStrip] = useState(initialSlug === 'add-caption');
  const [captionText, setCaptionText] = useState(
    initialSlug === 'add-caption' ? 'Local processing — zero server uploads' : ''
  );
  const [memeFontSize, setMemeFontSize] = useState(48);
  const [memeColor, setMemeColor] = useState('#ffffff');
  const [freeTexts, setFreeTexts] = useState<TextItem[]>(
    initialSlug === 'add-text-to-image'
      ? [{ id: 't1', text: 'Your text here', x: 0.5, y: 0.5, size: 42, color: '#ffffff', stroke: '#111111' }]
      : []
  );

  // Background removal state
  const [bgSubMode, setBgSubMode] = useState<
    'color-key' | 'white' | 'green-screen' | 'signature'
  >(
    initialSlug === 'remove-white-background'
      ? 'white'
      : initialSlug === 'green-screen-remover'
      ? 'green-screen'
      : initialSlug === 'signature-extractor'
      ? 'signature'
      : 'color-key'
  );
  const [keyColor, setKeyColor] = useState(
    initialSlug === 'green-screen-remover' ? '#00b140' : '#ffffff'
  );
  const [tolerance, setTolerance] = useState(
    initialSlug === 'signature-extractor' ? 140 : 38
  );
  const [feather, setFeather] = useState(18);
  const [recolorInk, setRecolorInk] = useState(false);
  const [inkColor, setInkColor] = useState('#111111');
  const [eyedropperActive, setEyedropperActive] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setTab(slugToTab(initialSlug));
    if (initialSlug === 'image-pixelate') setRedactKind('pixelate');
    if (initialSlug === 'image-redact') setRedactKind('solid');
    if (initialSlug === 'add-caption') setCaptionStrip(true);
    if (initialSlug === 'remove-white-background') setBgSubMode('white');
    if (initialSlug === 'green-screen-remover') {
      setBgSubMode('green-screen');
      setKeyColor('#00b140');
    }
    if (initialSlug === 'signature-extractor') {
      setBgSubMode('signature');
      setTolerance(140);
    }
  }, [initialSlug]);

  const loadFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      try {
        const res = await loadImageFromBlob(f, f.name);
        setSourceImg(res.img);
        setDims({ w: res.width, h: res.height });
        setFileName(stripExtension(f.name));
        setBoxes([]);

        // Auto-sample top-left pixel for color-key mode
        if (initialSlug === 'remove-background') {
          const probe = document.createElement('canvas');
          probe.width = 1;
          probe.height = 1;
          const pCtx = probe.getContext('2d');
          if (pCtx) {
            pCtx.drawImage(res.img, 0, 0, 1, 1, 0, 0, 1, 1);
            const px = pCtx.getImageData(0, 0, 1, 1).data;
            setKeyColor(rgbToHex(px[0], px[1], px[2]));
          }
        }
        showToast(`Loaded ${f.name} (${res.width}×${res.height})`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to decode image');
      }
    },
    [initialSlug, showToast]
  );

  useEffect(() => {
    if (initialFile) void loadFiles([initialFile]);
  }, [initialFile, loadFiles]);

  const renderCanvas = useCallback(
    (canvas: HTMLCanvasElement, maxDim?: number) => {
      if (!sourceImg) return;
      let w = dims.w;
      let h = dims.h;
      if (maxDim && Math.max(w, h) > maxDim) {
        const s = maxDim / Math.max(w, h);
        w = Math.max(1, Math.round(w * s));
        h = Math.max(1, Math.round(h * s));
      }

      const stripH = tab === 'meme' && captionStrip && captionText.trim() ? Math.round(h * 0.16) : 0;
      canvas.width = w;
      canvas.height = h + stripH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (stripH > 0) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, stripH);
        ctx.fillStyle = '#111111';
        const cSize = Math.max(16, Math.round(stripH * 0.36));
        ctx.font = `800 ${cSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(captionText, w / 2, stripH / 2, w * 0.92);
      }

      ctx.drawImage(sourceImg, 0, stripH, w, h);

      // Background removal pass
      if (tab === 'bg') {
        const id = ctx.getImageData(0, stripH, w, h);
        const d = id.data;
        const [kr, kg, kb] =
          bgSubMode === 'white'
            ? [255, 255, 255]
            : bgSubMode === 'green-screen'
            ? [0, 177, 64]
            : hexToRgbTuple(keyColor);
        const [ir, ig, ib] = hexToRgbTuple(inkColor);

        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];

          if (bgSubMode === 'signature') {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const cutoff = tolerance; // 0..255 luminance threshold
            if (lum > cutoff + feather) {
              d[i + 3] = 0;
            } else if (lum > cutoff - feather) {
              const t = 1 - (lum - (cutoff - feather)) / Math.max(1, feather * 2);
              d[i + 3] = clamp(Math.round(t * d[i + 3]), 0, 255);
            }
            if (recolorInk && d[i + 3] > 0) {
              d[i] = ir;
              d[i + 1] = ig;
              d[i + 2] = ib;
            }
          } else if (bgSubMode === 'green-screen') {
            const greenDom = g - Math.max(r, b);
            const dist = Math.hypot(r - kr, g - kg, b - kb) / 4.41; // 0..100
            const score = Math.min(dist, Math.max(0, 50 - greenDom * 0.6));
            if (greenDom > 15 && score < tolerance) {
              d[i + 3] = 0;
            } else if (greenDom > 8 && score < tolerance + feather) {
              const t = (score - tolerance) / Math.max(1, feather);
              d[i + 3] = clamp(Math.round(t * 255), 0, 255);
              // Spill suppression
              d[i + 1] = Math.min(g, Math.round((r + b) / 2 + 12));
            }
          } else {
            const dist = Math.hypot(r - kr, g - kg, b - kb) / 4.416; // 0..100
            if (dist <= tolerance) {
              d[i + 3] = 0;
            } else if (dist < tolerance + feather) {
              const t = (dist - tolerance) / Math.max(1, feather);
              d[i + 3] = clamp(Math.round(t * d[i + 3]), 0, 255);
            }
          }
        }
        ctx.putImageData(id, 0, stripH);
      }

      // Redact / Pixelate boxes
      const allBoxes = draftBox ? [...boxes, draftBox] : boxes;
      for (const box of allBoxes) {
        const bx = Math.round(box.x * w);
        const by = Math.round(box.y * h) + stripH;
        const bw = Math.max(2, Math.round(box.w * w));
        const bh = Math.max(2, Math.round(box.h * h));

        if (box.kind === 'solid') {
          ctx.fillStyle = box.color;
          ctx.fillRect(bx, by, bw, bh);
        } else if (box.kind === 'pixelate') {
          const ps = Math.max(4, Math.round((box.blockSize * w) / dims.w));
          const sw = Math.max(1, Math.ceil(bw / ps));
          const sh = Math.max(1, Math.ceil(bh / ps));
          const tmp = document.createElement('canvas');
          tmp.width = sw;
          tmp.height = sh;
          tmp.getContext('2d')?.drawImage(canvas, bx, by, bw, bh, 0, 0, sw, sh);
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(tmp, 0, 0, sw, sh, bx, by, bw, bh);
          ctx.restore();
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.rect(bx, by, bw, bh);
          ctx.clip();
          ctx.filter = 'blur(12px)';
          ctx.drawImage(sourceImg, 0, stripH, w, h);
          ctx.restore();
        }
      }

      // Watermark
      if (tab === 'watermark' && wmText.trim()) {
        ctx.save();
        ctx.globalAlpha = wmOpacity / 100;
        ctx.fillStyle = wmColor;
        const scaledSize = Math.max(12, Math.round((wmSize * w) / dims.w));
        ctx.font = `900 ${scaledSize}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (wmTiled) {
          ctx.translate(w / 2, stripH + h / 2);
          ctx.rotate((wmAngle * Math.PI) / 180);
          const stepX = Math.max(80, Math.round((wmGap * w) / dims.w));
          const stepY = Math.max(60, Math.round(stepX * 0.65));
          const span = Math.hypot(w, h);
          for (let y = -span; y <= span; y += stepY) {
            for (let x = -span; x <= span; x += stepX) {
              ctx.fillText(wmText, x, y);
            }
          }
        } else {
          ctx.translate(w / 2, stripH + h / 2);
          ctx.rotate((wmAngle * Math.PI) / 180);
          ctx.fillText(wmText, 0, 0);
        }
        ctx.restore();
      }

      // Meme / Text overlays
      if (tab === 'meme') {
        const drawOutlined = (text: string, x: number, y: number, pxSize: number, fill: string, stroke: string) => {
          if (!text.trim()) return;
          ctx.save();
          ctx.font = `900 ${pxSize}px Impact, "Arial Black", Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(3, Math.round(pxSize * 0.14));
          ctx.strokeStyle = stroke;
          ctx.fillStyle = fill;
          ctx.strokeText(text, x, y, w * 0.92);
          ctx.fillText(text, x, y, w * 0.92);
          ctx.restore();
        };

        const scaledMeme = Math.max(16, Math.round((memeFontSize * w) / dims.w));
        if (memeTop.trim()) {
          drawOutlined(memeTop.toUpperCase(), w / 2, stripH + scaledMeme * 0.9, scaledMeme, memeColor, '#111111');
        }
        if (memeBottom.trim()) {
          drawOutlined(memeBottom.toUpperCase(), w / 2, stripH + h - scaledMeme * 0.9, scaledMeme, memeColor, '#111111');
        }
        for (const item of freeTexts) {
          const s = Math.max(12, Math.round((item.size * w) / dims.w));
          drawOutlined(item.text, item.x * w, stripH + item.y * h, s, item.color, item.stroke);
        }
      }
    },
    [
      sourceImg,
      dims,
      tab,
      captionStrip,
      captionText,
      bgSubMode,
      keyColor,
      inkColor,
      tolerance,
      feather,
      recolorInk,
      boxes,
      draftBox,
      wmText,
      wmOpacity,
      wmColor,
      wmSize,
      wmTiled,
      wmAngle,
      wmGap,
      memeFontSize,
      memeTop,
      memeBottom,
      memeColor,
      freeTexts,
    ]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !sourceImg) return;
    renderCanvas(canvas, 1200);
  }, [sourceImg, renderCanvas]);

  useEffect(() => {
    if (!sourceImg) {
      onStatusChange?.('Ready · Drop an image to redact, watermark, caption, or remove background');
      return;
    }
    onStatusChange?.(`${dims.w}×${dims.h}px · Mode: ${tab}`);
  }, [sourceImg, dims, tab, onStatusChange]);

  const buildFullCanvas = () => {
    const out = document.createElement('canvas');
    renderCanvas(out);
    return out;
  };

  const handleDownload = async () => {
    if (!sourceImg) return;
    const out = buildFullCanvas();
    const blob = await canvasToBlob(out, 'image/png', 1);
    triggerBlobDownload(blob, `${fileName}-${tab}.png`);
    showToast(`Exported ${out.width}×${out.height} PNG`);
  };

  const handleCopy = async () => {
    if (!sourceImg) return;
    const ok = await copyCanvasToClipboard(buildFullCanvas());
    showToast(ok ? 'Copied PNG to clipboard' : 'Clipboard copy unavailable');
  };

  if (!sourceImg) {
    return (
      <FileDropzone
        accept="image/*"
        initialFile={initialFile}
        title="Drop an image to annotate, redact, or remove background"
        subtitle="100% local Canvas 2D & pixel alpha processing"
        onFiles={loadFiles}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BrutalTabs
          tabs={[
            { id: 'redact', label: 'Redact & Pixelate' },
            { id: 'watermark', label: 'Watermark' },
            { id: 'meme', label: 'Meme & Captions' },
            { id: 'bg', label: 'Remove BG / Key' },
          ]}
          active={tab}
          onChange={(id) => setTab(id as TabGroup)}
        />
        <div className="flex flex-wrap gap-2">
          <label className="brutal-btn px-2.5 py-1 text-xs cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            Replace
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void loadFiles(Array.from(e.target.files));
              }}
            />
          </label>
          <BrutalButton size="sm" onClick={() => void handleCopy()}>
            <Copy className="h-3.5 w-3.5" />
            Copy
          </BrutalButton>
          <BrutalButton size="sm" variant="primary" onClick={() => void handleDownload()}>
            <Download className="h-3.5 w-3.5" />
            Download PNG
          </BrutalButton>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          {tab === 'redact' && (
            <div className="brutal-card p-3.5 space-y-3">
              <div className="text-xs font-bold text-[var(--ink-2)]">
                Drag directly on the image to draw redaction or pixelation regions.
              </div>
              <BrutalSelect
                label="Region style"
                value={redactKind}
                onChange={(e) =>
                  setRedactKind(e.target.value as 'solid' | 'pixelate' | 'blur')
                }
              >
                <option value="solid">Solid Redact Bar</option>
                <option value="pixelate">Pixelate Mosaic</option>
                <option value="blur">Gaussian Blur Box</option>
              </BrutalSelect>
              {redactKind === 'solid' && (
                <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                  <span>Redact color</span>
                  <input
                    type="color"
                    value={redactColor}
                    onChange={(e) => setRedactColor(e.target.value)}
                    className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                  />
                </label>
              )}
              {redactKind === 'pixelate' && (
                <BrutalSlider
                  label="Pixel block size"
                  value={pixelSize}
                  min={4}
                  max={48}
                  defaultValue={14}
                  unit="px"
                  onChange={setPixelSize}
                />
              )}
              <div className="flex gap-2">
                <BrutalButton
                  size="sm"
                  disabled={!boxes.length}
                  onClick={() => setBoxes((b) => b.slice(0, -1))}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo box
                </BrutalButton>
                <BrutalButton
                  size="sm"
                  variant="ghost"
                  disabled={!boxes.length}
                  onClick={() => setBoxes([])}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear ({boxes.length})
                </BrutalButton>
              </div>
            </div>
          )}

          {tab === 'watermark' && (
            <div className="brutal-card p-3.5 space-y-3">
              <BrutalInput
                label="Watermark text"
                value={wmText}
                onChange={(e) => setWmText(e.target.value)}
              />
              <BrutalToggle
                label="Tiled pattern across image"
                checked={wmTiled}
                onChange={setWmTiled}
              />
              <BrutalSlider
                label="Opacity"
                value={wmOpacity}
                min={5}
                max={100}
                defaultValue={28}
                unit="%"
                onChange={setWmOpacity}
              />
              <BrutalSlider
                label="Angle"
                value={wmAngle}
                min={-90}
                max={90}
                defaultValue={-30}
                unit="°"
                onChange={setWmAngle}
              />
              <BrutalSlider
                label="Font size"
                value={wmSize}
                min={12}
                max={140}
                defaultValue={36}
                unit="px"
                onChange={setWmSize}
              />
              {wmTiled && (
                <BrutalSlider
                  label="Tile spacing"
                  value={wmGap}
                  min={60}
                  max={400}
                  defaultValue={180}
                  unit="px"
                  onChange={setWmGap}
                />
              )}
              <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                <span>Watermark color</span>
                <input
                  type="color"
                  value={wmColor}
                  onChange={(e) => setWmColor(e.target.value)}
                  className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                />
              </label>
            </div>
          )}

          {tab === 'meme' && (
            <div className="brutal-card p-3.5 space-y-3">
              <BrutalInput
                label="Top meme text"
                value={memeTop}
                onChange={(e) => setMemeTop(e.target.value)}
                placeholder="TOP TEXT..."
              />
              <BrutalInput
                label="Bottom meme text"
                value={memeBottom}
                onChange={(e) => setMemeBottom(e.target.value)}
                placeholder="BOTTOM TEXT..."
              />
              <BrutalToggle
                label="Top white caption bar"
                checked={captionStrip}
                onChange={setCaptionStrip}
              />
              {captionStrip && (
                <BrutalInput
                  label="Caption bar text"
                  value={captionText}
                  onChange={(e) => setCaptionText(e.target.value)}
                />
              )}
              <BrutalSlider
                label="Font size"
                value={memeFontSize}
                min={18}
                max={120}
                defaultValue={48}
                unit="px"
                onChange={setMemeFontSize}
              />
              <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                <span>Text color</span>
                <input
                  type="color"
                  value={memeColor}
                  onChange={(e) => setMemeColor(e.target.value)}
                  className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                />
              </label>

              <div className="border-t border-[var(--line-soft)] pt-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">Free Text Labels</span>
                  <BrutalButton
                    size="sm"
                    onClick={() =>
                      setFreeTexts((prev) => [
                        ...prev,
                        {
                          id: `t-${Date.now()}`,
                          text: 'Label',
                          x: 0.5,
                          y: 0.5,
                          size: 36,
                          color: '#ffffff',
                          stroke: '#111111',
                        },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add label
                  </BrutalButton>
                </div>
                {freeTexts.map((ft) => (
                  <div key={ft.id} className="space-y-1.5 rounded border border-[var(--line-mid)] p-2">
                    <div className="flex gap-1.5">
                      <input
                        className="brutal-input flex-1 text-xs"
                        value={ft.text}
                        onChange={(e) =>
                          setFreeTexts((prev) =>
                            prev.map((x) => (x.id === ft.id ? { ...x, text: e.target.value } : x))
                          )
                        }
                      />
                      <BrutalButton
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setFreeTexts((prev) => prev.filter((x) => x.id !== ft.id))
                        }
                      >
                        <Trash2 className="h-3 w-3" />
                      </BrutalButton>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <BrutalSlider
                        label="X %"
                        value={Math.round(ft.x * 100)}
                        min={5}
                        max={95}
                        onChange={(v) =>
                          setFreeTexts((prev) =>
                            prev.map((x) => (x.id === ft.id ? { ...x, x: v / 100 } : x))
                          )
                        }
                      />
                      <BrutalSlider
                        label="Y %"
                        value={Math.round(ft.y * 100)}
                        min={5}
                        max={95}
                        onChange={(v) =>
                          setFreeTexts((prev) =>
                            prev.map((x) => (x.id === ft.id ? { ...x, y: v / 100 } : x))
                          )
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'bg' && (
            <div className="brutal-card p-3.5 space-y-3">
              <BrutalSelect
                label="Removal method"
                value={bgSubMode}
                onChange={(e) =>
                  setBgSubMode(
                    e.target.value as 'color-key' | 'white' | 'green-screen' | 'signature'
                  )
                }
              >
                <option value="color-key">Color Key + Eyedropper</option>
                <option value="white">Remove White Background</option>
                <option value="green-screen">Green Screen Chroma Key</option>
                <option value="signature">Signature / Ink Extractor</option>
              </BrutalSelect>

              {bgSubMode === 'color-key' && (
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-[var(--ink-2)]">
                    <span>Key color</span>
                    <input
                      type="color"
                      value={keyColor}
                      onChange={(e) => setKeyColor(e.target.value)}
                      className="h-8 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                    />
                  </label>
                  <BrutalButton
                    size="sm"
                    variant={eyedropperActive ? 'accent' : 'default'}
                    onClick={() => setEyedropperActive((v) => !v)}
                  >
                    <Pipette className="h-3.5 w-3.5" />
                    {eyedropperActive ? 'Click image…' : 'Pick from image'}
                  </BrutalButton>
                </div>
              )}

              <BrutalSlider
                label={bgSubMode === 'signature' ? 'Ink luminance cutoff' : 'Color tolerance'}
                value={tolerance}
                min={bgSubMode === 'signature' ? 40 : 2}
                max={bgSubMode === 'signature' ? 240 : 90}
                defaultValue={bgSubMode === 'signature' ? 140 : 38}
                onChange={setTolerance}
              />
              <BrutalSlider
                label="Edge feathering"
                value={feather}
                min={0}
                max={60}
                defaultValue={18}
                onChange={setFeather}
              />

              {bgSubMode === 'signature' && (
                <div className="space-y-2 border-t border-[var(--line-soft)] pt-2">
                  <BrutalToggle
                    label="Recolor extracted signature ink"
                    checked={recolorInk}
                    onChange={setRecolorInk}
                  />
                  {recolorInk && (
                    <label className="flex items-center justify-between text-xs font-bold text-[var(--ink-2)]">
                      <span>Ink color</span>
                      <input
                        type="color"
                        value={inkColor}
                        onChange={(e) => setInkColor(e.target.value)}
                        className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
                      />
                    </label>
                  )}
                </div>
              )}

              <BrutalButton
                size="sm"
                onClick={() => {
                  setTolerance(bgSubMode === 'signature' ? 140 : 38);
                  setFeather(18);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset sliders
              </BrutalButton>
            </div>
          )}
        </div>

        {/* Canvas Right */}
        <div className="lg:col-span-8">
          <div className="brutal-card checker-bg flex min-h-[440px] items-center justify-center overflow-hidden p-4">
            <canvas
              ref={previewCanvasRef}
              className={`max-h-[600px] max-w-full rounded-[var(--r)] shadow-[var(--sh)] ${
                tab === 'redact' || (tab === 'bg' && eyedropperActive)
                  ? 'cursor-crosshair'
                  : ''
              }`}
              style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
              onPointerDown={(e) => {
                if (tab === 'bg' && eyedropperActive && sourceImg) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                  const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
                  const probe = document.createElement('canvas');
                  probe.width = dims.w;
                  probe.height = dims.h;
                  const pCtx = probe.getContext('2d');
                  if (pCtx) {
                    pCtx.drawImage(sourceImg, 0, 0);
                    const px = pCtx.getImageData(
                      Math.min(dims.w - 1, Math.floor(nx * dims.w)),
                      Math.min(dims.h - 1, Math.floor(ny * dims.h)),
                      1,
                      1
                    ).data;
                    setKeyColor(rgbToHex(px[0], px[1], px[2]));
                    setEyedropperActive(false);
                    showToast(`Picked ${rgbToHex(px[0], px[1], px[2])}`);
                  }
                  return;
                }

                if (tab !== 'redact') return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
                dragBoxRef.current = { active: true, sx: nx, sy: ny };
                setDraftBox({
                  id: 'draft',
                  x: nx,
                  y: ny,
                  w: 0.01,
                  h: 0.01,
                  kind: redactKind,
                  color: redactColor,
                  blockSize: pixelSize,
                });
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragBoxRef.current.active) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
                const x = Math.min(dragBoxRef.current.sx, nx);
                const y = Math.min(dragBoxRef.current.sy, ny);
                const w = Math.max(0.01, Math.abs(nx - dragBoxRef.current.sx));
                const h = Math.max(0.01, Math.abs(ny - dragBoxRef.current.sy));
                setDraftBox({
                  id: 'draft',
                  x,
                  y,
                  w,
                  h,
                  kind: redactKind,
                  color: redactColor,
                  blockSize: pixelSize,
                });
              }}
              onPointerUp={() => {
                if (!dragBoxRef.current.active) return;
                dragBoxRef.current.active = false;
                if (draftBox && draftBox.w > 0.015 && draftBox.h > 0.015) {
                  setBoxes((prev) => [...prev, { ...draftBox, id: `b-${Date.now()}` }]);
                }
                setDraftBox(null);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImageAnnotateBgEngine;
