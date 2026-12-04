import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Eye, Image as ImageIcon, RotateCcw, Upload } from 'lucide-react';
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
  copyCanvasToClipboard,
  drawRoundedRectPath,
  loadImageFromBlob,
  stripExtension,
} from '../images/imageUtils';

interface PlatformPreset {
  id: string;
  label: string;
  platform: string;
  width: number;
  height: number;
  defaultRound?: boolean;
  safeGuide: 'none' | 'youtube-banner' | 'ig-story' | 'x-header' | 'circle' | 'margin';
}

// 13 platform aspect presets covering all 12 slugs + Facebook Cover
const PLATFORM_PRESETS: PlatformPreset[] = [
  { id: 'og-image-maker', label: 'OG / Link Preview', platform: 'Open Graph', width: 1200, height: 630, safeGuide: 'margin' },
  { id: 'instagram-post-image', label: 'Instagram Square', platform: 'Instagram', width: 1080, height: 1080, safeGuide: 'margin' },
  { id: 'instagram-portrait', label: 'Instagram Portrait 4:5', platform: 'Instagram', width: 1080, height: 1350, safeGuide: 'margin' },
  { id: 'instagram-story-image', label: 'Instagram Story / Reels', platform: 'Instagram', width: 1080, height: 1920, safeGuide: 'ig-story' },
  { id: 'x-post-image', label: 'X / Twitter Post', platform: 'X', width: 1600, height: 900, safeGuide: 'margin' },
  { id: 'x-header-image', label: 'X / Twitter Header', platform: 'X', width: 1500, height: 500, safeGuide: 'x-header' },
  { id: 'linkedin-post-image', label: 'LinkedIn Post', platform: 'LinkedIn', width: 1200, height: 627, safeGuide: 'margin' },
  { id: 'linkedin-banner-image', label: 'LinkedIn Banner', platform: 'LinkedIn', width: 1584, height: 396, safeGuide: 'x-header' },
  { id: 'youtube-thumbnail-image', label: 'YouTube Thumbnail', platform: 'YouTube', width: 1280, height: 720, safeGuide: 'margin' },
  { id: 'youtube-banner-image', label: 'YouTube Channel Banner', platform: 'YouTube', width: 2560, height: 1440, safeGuide: 'youtube-banner' },
  { id: 'profile-picture-maker', label: 'Profile Picture / Avatar', platform: 'Universal', width: 800, height: 800, defaultRound: true, safeGuide: 'circle' },
  { id: 'facebook-cover', label: 'Facebook Page Cover', platform: 'Facebook', width: 820, height: 312, safeGuide: 'margin' },
  { id: 'pinterest-pin', label: 'Pinterest Pin 2:3', platform: 'Pinterest', width: 1000, height: 1500, safeGuide: 'margin' },
];

type BgType =
  | 'solid-light'
  | 'solid-dark'
  | 'brand-blue'
  | 'grad-sunset'
  | 'grad-ocean'
  | 'grad-dusk'
  | 'grad-mint'
  | 'grad-aurora'
  | 'grad-ember'
  | 'grad-mono'
  | 'mesh-glow'
  | 'stripes'
  | 'dots'
  | 'blurred-photo';

const BG_OPTIONS: { id: BgType; label: string }[] = [
  { id: 'grad-dusk', label: 'Gradient Dusk' },
  { id: 'grad-ocean', label: 'Gradient Ocean' },
  { id: 'grad-sunset', label: 'Gradient Sunset' },
  { id: 'grad-mint', label: 'Gradient Mint' },
  { id: 'grad-aurora', label: 'Gradient Aurora' },
  { id: 'grad-ember', label: 'Gradient Ember' },
  { id: 'grad-mono', label: 'Gradient Mono' },
  { id: 'solid-light', label: 'Solid Paper' },
  { id: 'solid-dark', label: 'Solid Charcoal' },
  { id: 'brand-blue', label: 'Solid Cobalt' },
  { id: 'mesh-glow', label: 'Mesh Spotlight' },
  { id: 'stripes', label: 'Diagonal Stripes' },
  { id: 'dots', label: 'Brutal Dot Grid' },
  { id: 'blurred-photo', label: 'Blurred Photo' },
];

function resolveInitialPreset(slug: unknown): PlatformPreset {
  const s = String(slug ?? '');
  const exact = PLATFORM_PRESETS.find((p) => p.id === s);
  if (exact) return exact;
  if (s === 'social-image-resizer') return PLATFORM_PRESETS[1]; // IG Square
  return PLATFORM_PRESETS[0]; // OG Image 1200x630
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bgType: BgType,
  photo: HTMLImageElement | null
): void {
  const grad = (c1: string, c2: string, angle = 135) => {
    const rad = (angle * Math.PI) / 180;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.hypot(w, h) / 2;
    const g = ctx.createLinearGradient(
      cx - Math.cos(rad) * r,
      cy - Math.sin(rad) * r,
      cx + Math.cos(rad) * r,
      cy + Math.sin(rad) * r
    );
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };

  switch (bgType) {
    case 'solid-light':
      ctx.fillStyle = '#f8f5ee';
      ctx.fillRect(0, 0, w, h);
      break;
    case 'solid-dark':
      ctx.fillStyle = '#1b1b1a';
      ctx.fillRect(0, 0, w, h);
      break;
    case 'brand-blue':
      ctx.fillStyle = '#3554f5';
      ctx.fillRect(0, 0, w, h);
      break;
    case 'grad-sunset':
      grad('#ff7b72', '#fadd7c');
      break;
    case 'grad-ocean':
      grad('#1d4ed8', '#7cdbe4');
      break;
    case 'grad-dusk':
      grad('#3554f5', '#fa89ba');
      break;
    case 'grad-mint':
      grad('#12804a', '#8be4b6');
      break;
    case 'grad-aurora':
      grad('#0f172a', '#7c3aed');
      break;
    case 'grad-ember':
      grad('#7c2d12', '#fab775');
      break;
    case 'grad-mono':
      grad('#2b2a27', '#524f47');
      break;
    case 'mesh-glow': {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, w, h);
      const r1 = ctx.createRadialGradient(w * 0.25, h * 0.25, 0, w * 0.25, h * 0.25, w * 0.6);
      r1.addColorStop(0, 'rgba(53,84,245,0.65)');
      r1.addColorStop(1, 'rgba(53,84,245,0)');
      ctx.fillStyle = r1;
      ctx.fillRect(0, 0, w, h);
      const r2 = ctx.createRadialGradient(w * 0.8, h * 0.75, 0, w * 0.8, h * 0.75, w * 0.55);
      r2.addColorStop(0, 'rgba(250,137,186,0.55)');
      r2.addColorStop(1, 'rgba(250,137,186,0)');
      ctx.fillStyle = r2;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'stripes': {
      ctx.fillStyle = '#fadd7c';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.strokeStyle = 'rgba(43,42,39,0.14)';
      const step = Math.max(24, Math.round(w / 28));
      ctx.lineWidth = step * 0.4;
      for (let x = -h; x < w + h; x += step * 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'dots': {
      ctx.fillStyle = '#eee9df';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(43,42,39,0.2)';
      const gap = Math.max(20, Math.round(w / 32));
      const rad = Math.max(2, gap * 0.12);
      for (let y = gap / 2; y < h; y += gap) {
        for (let x = gap / 2; x < w; x += gap) {
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'blurred-photo': {
      if (photo) {
        ctx.save();
        const scale = Math.max(w / photo.width, h / photo.height) * 1.15;
        const dw = photo.width * scale;
        const dh = photo.height * scale;
        ctx.filter = 'blur(36px) brightness(0.85)';
        ctx.drawImage(photo, (w - dw) / 2, (h - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        grad('#3554f5', '#8196f5');
      }
      break;
    }
  }
}

function drawSafeGuideOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  guide: PlatformPreset['safeGuide'],
  roundCrop: boolean
): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 59, 48, 0.9)';
  ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) * 0.004));
  ctx.setLineDash([12, 8]);
  ctx.font = `700 ${Math.max(14, Math.round(Math.min(w, h) * 0.024))}px ui-monospace, monospace`;
  ctx.fillStyle = 'rgba(255, 59, 48, 0.92)';

  if (roundCrop || guide === 'circle') {
    const r = Math.min(w, h) / 2 - 4;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('CIRCLE SAFE AREA', 18, 30);
  } else if (guide === 'youtube-banner') {
    // YouTube Banner 2560x1440 -> Desktop & Mobile safe zone 1546x423 centered
    const sw = (1546 / 2560) * w;
    const sh = (423 / 1440) * h;
    ctx.strokeRect((w - sw) / 2, (h - sh) / 2, sw, sh);
    ctx.fillText('ALL DEVICES SAFE ZONE (1546×423)', (w - sw) / 2 + 10, (h - sh) / 2 + 28);
  } else if (guide === 'ig-story') {
    // Top 14% and Bottom 18% HUD zone
    const topY = h * 0.14;
    const botY = h * 0.82;
    ctx.strokeRect(w * 0.06, topY, w * 0.88, botY - topY);
    ctx.fillText('STORY SAFE ZONE', w * 0.06 + 12, topY + 28);
  } else if (guide === 'x-header') {
    // Bottom-left avatar overlap
    ctx.strokeRect(w * 0.05, h * 0.08, w * 0.9, h * 0.84);
    ctx.beginPath();
    ctx.arc(w * 0.13, h * 0.85, h * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('AVATAR OVERLAP', w * 0.05, h * 0.5);
  } else {
    const padX = w * 0.06;
    const padY = h * 0.08;
    ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);
  }
  ctx.restore();
}

const SocialImageMakerEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const initialPreset = useMemo(
    () => resolveInitialPreset(tool.preset?.presetSlug ?? tool.slug),
    [tool.preset?.presetSlug, tool.slug]
  );

  const [presetId, setPresetId] = useState<string>(initialPreset.id);
  const [roundCrop, setRoundCrop] = useState<boolean>(Boolean(initialPreset.defaultRound));
  const [bgType, setBgType] = useState<BgType>('grad-dusk');
  const [showSafeArea, setShowSafeArea] = useState<boolean>(false);

  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [photoName, setPhotoName] = useState<string>('social-graphic');
  const [fitMode, setFitMode] = useState<'cover' | 'contain' | 'fill'>('cover');
  const [photoScale, setPhotoScale] = useState<number>(100);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [scrimOpacity, setScrimOpacity] = useState<number>(30);

  const [badge, setBadge] = useState<string>('NEW RELEASE');
  const [headline, setHeadline] = useState<string>('Design once, ship everywhere');
  const [subtitle, setSubtitle] = useState<string>('Processed 100% locally inside your browser');
  const [textColor, setTextColor] = useState<string>('#ffffff');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('center');
  const [fontScale, setFontScale] = useState<number>(100);
  const [fontFamily, setFontFamily] = useState<string>('Inter, system-ui, sans-serif');

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const activePreset = useMemo(
    () => PLATFORM_PRESETS.find((p) => p.id === presetId) ?? PLATFORM_PRESETS[0],
    [presetId]
  );

  useEffect(() => {
    setPresetId(initialPreset.id);
    setRoundCrop(Boolean(initialPreset.defaultRound));
  }, [initialPreset]);

  const handleLoadFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      try {
        const loaded = await loadImageFromBlob(f, f.name);
        setPhoto(loaded.img);
        setPhotoName(stripExtension(f.name));
        setOffsetX(0);
        setOffsetY(0);
        setPhotoScale(100);
        showToast(`Loaded ${f.name} (${loaded.width}×${loaded.height})`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load image');
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile) {
      void handleLoadFiles([initialFile]);
    }
  }, [initialFile, handleLoadFiles]);

  const renderComposite = useCallback(
    (canvas: HTMLCanvasElement, includeSafeGuide: boolean) => {
      const w = activePreset.width;
      const h = activePreset.height;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      ctx.save();

      if (roundCrop) {
        const r = Math.min(w, h) / 2;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
      }

      drawBackground(ctx, w, h, bgType, photo);

      if (photo) {
        const scaleFactor = photoScale / 100;
        let dw = w;
        let dh = h;
        if (fitMode === 'cover') {
          const s = Math.max(w / photo.width, h / photo.height) * scaleFactor;
          dw = photo.width * s;
          dh = photo.height * s;
        } else if (fitMode === 'contain') {
          const s = Math.min(w / photo.width, h / photo.height) * scaleFactor;
          dw = photo.width * s;
          dh = photo.height * s;
        } else {
          dw = w * scaleFactor;
          dh = h * scaleFactor;
        }
        const dx = (w - dw) / 2 + (offsetX / 100) * w;
        const dy = (h - dh) / 2 + (offsetY / 100) * h;
        ctx.drawImage(photo, dx, dy, dw, dh);
      }

      if (scrimOpacity > 0 && (headline.trim() || subtitle.trim() || badge.trim())) {
        ctx.fillStyle = `rgba(17, 17, 16, ${scrimOpacity / 100})`;
        ctx.fillRect(0, 0, w, h);
      }

      // Typography
      const hasText = headline.trim() || subtitle.trim() || badge.trim();
      if (hasText) {
        const minDim = Math.min(w, h);
        const padX = w * 0.08;
        const anchorX =
          textAlign === 'left' ? padX : textAlign === 'right' ? w - padX : w / 2;
        const maxWidth = w - padX * 2;
        const scale = fontScale / 100;

        ctx.textAlign = textAlign;
        ctx.textBaseline = 'middle';

        const headlineSize = Math.round(minDim * 0.095 * scale);
        const subtitleSize = Math.round(minDim * 0.042 * scale);

        // Word-wrap headline
        ctx.font = `900 ${headlineSize}px ${fontFamily}`;
        const words = headline.trim().split(/\s+/).filter(Boolean);
        const lines: string[] = [];
        let line = '';
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = word;
          } else {
            line = test;
          }
        }
        if (line) lines.push(line);

        const lineHeight = headlineSize * 1.12;
        const totalHeadlineH = lines.length * lineHeight;
        const badgeH = badge.trim() ? Math.round(minDim * 0.055 * scale) : 0;
        const subH = subtitle.trim() ? subtitleSize * 1.4 : 0;
        const blockH =
          (badgeH ? badgeH + headlineSize * 0.35 : 0) +
          totalHeadlineH +
          (subH ? headlineSize * 0.25 + subH : 0);

        let curY = (h - blockH) / 2;

        if (badge.trim()) {
          const badgeFont = Math.round(minDim * 0.025 * scale);
          ctx.font = `800 ${badgeFont}px ui-monospace, monospace`;
          const textW = ctx.measureText(badge.trim().toUpperCase()).width;
          const bw = textW + badgeFont * 1.6;
          const bx =
            textAlign === 'left'
              ? anchorX
              : textAlign === 'right'
              ? anchorX - bw
              : anchorX - bw / 2;
          ctx.fillStyle = '#fadd7c';
          drawRoundedRectPath(ctx, bx, curY, bw, badgeH, badgeH / 2);
          ctx.fill();
          ctx.strokeStyle = '#1f1e1a';
          ctx.lineWidth = Math.max(2, badgeFont * 0.12);
          ctx.stroke();

          ctx.save();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#1f1e1a';
          ctx.fillText(badge.trim().toUpperCase(), bx + bw / 2, curY + badgeH / 2 + 1);
          ctx.restore();
          curY += badgeH + headlineSize * 0.35;
        }

        ctx.fillStyle = textColor;
        ctx.font = `900 ${headlineSize}px ${fontFamily}`;
        ctx.shadowColor = 'rgba(0,0,0,0.32)';
        ctx.shadowBlur = Math.round(headlineSize * 0.16);
        ctx.shadowOffsetY = Math.round(headlineSize * 0.04);

        lines.forEach((l, idx) => {
          ctx.fillText(l, anchorX, curY + lineHeight * (idx + 0.5));
        });
        curY += totalHeadlineH;

        if (subtitle.trim()) {
          curY += headlineSize * 0.25;
          ctx.font = `600 ${subtitleSize}px ${fontFamily}`;
          ctx.globalAlpha = 0.9;
          ctx.fillText(subtitle.trim(), anchorX, curY + subH / 2, maxWidth);
          ctx.globalAlpha = 1;
        }
        ctx.shadowColor = 'transparent';
      }

      ctx.restore();

      if (includeSafeGuide && showSafeArea) {
        drawSafeGuideOverlay(ctx, w, h, activePreset.safeGuide, roundCrop);
      }
    },
    [
      activePreset,
      roundCrop,
      bgType,
      photo,
      photoScale,
      fitMode,
      offsetX,
      offsetY,
      scrimOpacity,
      headline,
      subtitle,
      badge,
      textAlign,
      fontScale,
      fontFamily,
      textColor,
      showSafeArea,
    ]
  );

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderComposite(canvas, true);
  }, [renderComposite]);

  useEffect(() => {
    onStatusChange?.(
      `${activePreset.label} · ${activePreset.width}×${activePreset.height}px${
        roundCrop ? ' · Circle' : ''
      }`
    );
  }, [activePreset, roundCrop, onStatusChange]);

  const buildCleanCanvas = () => {
    const out = document.createElement('canvas');
    renderComposite(out, false);
    return out;
  };

  const handleExport = async (mime: 'image/png' | 'image/jpeg') => {
    const canvas = buildCleanCanvas();
    const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
    const blob = await canvasToBlob(canvas, mime, 0.94);
    triggerBlobDownload(blob, `${photoName}-${activePreset.id}.${ext}`);
    showToast(`Exported ${activePreset.width}×${activePreset.height} ${ext.toUpperCase()}`);
  };

  const handleCopy = async () => {
    try {
      const ok = await copyCanvasToClipboard(buildCleanCanvas());
      showToast(ok ? 'Copied image to clipboard' : 'Clipboard image copy unavailable');
    } catch {
      showToast('Copy failed');
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Controls Left */}
      <div className="space-y-3 lg:col-span-4">
        <div className="brutal-card p-3.5 space-y-3">
          <BrutalSelect
            label="Platform & Aspect Preset (13)"
            value={presetId}
            onChange={(e) => {
              const next = PLATFORM_PRESETS.find((p) => p.id === e.target.value);
              setPresetId(e.target.value);
              if (next?.defaultRound !== undefined) setRoundCrop(next.defaultRound);
            }}
          >
            {PLATFORM_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.platform}: {p.label} ({p.width}×{p.height})
              </option>
            ))}
          </BrutalSelect>

          <div className="grid gap-2">
            <BrutalToggle
              label="Round circle crop"
              description="Transparent circular mask on PNG export"
              checked={roundCrop}
              onChange={setRoundCrop}
            />
            <BrutalToggle
              label="Safe-area guide overlay"
              description="Preview only — never exported"
              checked={showSafeArea}
              onChange={setShowSafeArea}
            />
          </div>
        </div>

        <div className="brutal-card p-3.5 space-y-3">
          <BrutalSelect
            label="Background style (14)"
            value={bgType}
            onChange={(e) => setBgType(e.target.value as BgType)}
          >
            {BG_OPTIONS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </BrutalSelect>

          {!photo ? (
            <FileDropzone
              compact
              accept="image/*"
              title="Add photo / screenshot"
              subtitle="Optional: place photo behind typography"
              onFiles={handleLoadFiles}
            />
          ) : (
            <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs font-bold text-[var(--ink-2)]">
                  <ImageIcon className="mr-1 inline h-3.5 w-3.5" />
                  {photoName}
                </span>
                <div className="flex gap-1">
                  <label className="brutal-btn px-2 py-1 text-xs cursor-pointer">
                    <Upload className="h-3 w-3" />
                    Replace
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) void handleLoadFiles(Array.from(e.target.files));
                      }}
                    />
                  </label>
                  <BrutalButton size="sm" variant="ghost" onClick={() => setPhoto(null)}>
                    Remove
                  </BrutalButton>
                </div>
              </div>
              <BrutalSelect
                label="Photo fit"
                value={fitMode}
                onChange={(e) => setFitMode(e.target.value as 'cover' | 'contain' | 'fill')}
              >
                <option value="cover">Cover (fill frame)</option>
                <option value="contain">Contain (fit inside)</option>
                <option value="fill">Stretch to fill</option>
              </BrutalSelect>
              <BrutalSlider
                label="Photo zoom"
                value={photoScale}
                min={25}
                max={250}
                defaultValue={100}
                unit="%"
                onChange={setPhotoScale}
              />
              <div className="grid grid-cols-2 gap-2">
                <BrutalSlider
                  label="Pan X"
                  value={offsetX}
                  min={-50}
                  max={50}
                  defaultValue={0}
                  unit="%"
                  onChange={setOffsetX}
                />
                <BrutalSlider
                  label="Pan Y"
                  value={offsetY}
                  min={-50}
                  max={50}
                  defaultValue={0}
                  unit="%"
                  onChange={setOffsetY}
                />
              </div>
            </div>
          )}
        </div>

        <div className="brutal-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">Typography</span>
            <BrutalButton
              size="sm"
              variant="ghost"
              onClick={() => {
                setBadge('');
                setHeadline('');
                setSubtitle('');
              }}
            >
              Hide text
            </BrutalButton>
          </div>
          <BrutalInput
            label="Badge pill"
            value={badge}
            onChange={(e) => setBadge(e.target.value)}
            placeholder="Optional tag..."
          />
          <BrutalInput
            label="Headline"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Main headline..."
          />
          <BrutalInput
            label="Subtitle"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Supporting line..."
          />
          <div className="grid grid-cols-2 gap-2">
            <BrutalSelect
              label="Align"
              value={textAlign}
              onChange={(e) => setTextAlign(e.target.value as 'left' | 'center' | 'right')}
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </BrutalSelect>
            <BrutalSelect
              label="Font"
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value)}
            >
              <option value="Inter, system-ui, sans-serif">Inter Sans</option>
              <option value="Georgia, serif">Editorial Serif</option>
              <option value="ui-monospace, SFMono-Regular, monospace">Monospace</option>
            </BrutalSelect>
          </div>
          <div className="grid grid-cols-2 gap-2 items-end">
            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[var(--ink-2)]">Text color</span>
              <input
                type="color"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-1"
              />
            </label>
            <BrutalSlider
              label="Text size"
              value={fontScale}
              min={50}
              max={160}
              defaultValue={100}
              unit="%"
              onChange={setFontScale}
            />
          </div>
          <BrutalSlider
            label="Backdrop scrim"
            value={scrimOpacity}
            min={0}
            max={80}
            defaultValue={30}
            unit="%"
            onChange={setScrimOpacity}
          />
        </div>
      </div>

      {/* Canvas Preview Right */}
      <div className="space-y-3 lg:col-span-8">
        <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="flex items-center gap-2 font-mono text-xs font-bold text-[var(--ink-2)]">
            <Eye className="h-4 w-4" />
            <span>
              {activePreset.width} × {activePreset.height}px
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {photo && (
              <BrutalButton
                size="sm"
                onClick={() => {
                  setOffsetX(0);
                  setOffsetY(0);
                  setPhotoScale(100);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset pan
              </BrutalButton>
            )}
            <BrutalButton size="sm" onClick={() => void handleCopy()}>
              <Copy className="h-3.5 w-3.5" />
              Copy PNG
            </BrutalButton>
            <BrutalButton size="sm" onClick={() => void handleExport('image/jpeg')}>
              <Download className="h-3.5 w-3.5" />
              JPG
            </BrutalButton>
            <BrutalButton size="sm" variant="primary" onClick={() => void handleExport('image/png')}>
              <Download className="h-3.5 w-3.5" />
              PNG
            </BrutalButton>
          </div>
        </div>

        <div className="brutal-card checker-bg flex min-h-[420px] items-center justify-center overflow-hidden p-4">
          <canvas
            ref={previewCanvasRef}
            className={`max-h-[620px] max-w-full rounded-[var(--r)] shadow-[var(--sh)] ${
              photo ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
            onPointerDown={(e) => {
              if (!photo) return;
              dragRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: offsetX,
                origY: offsetY,
              };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!dragRef.current.active) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (!rect.width || !rect.height) return;
              const dxPct = ((e.clientX - dragRef.current.startX) / rect.width) * 100;
              const dyPct = ((e.clientY - dragRef.current.startY) / rect.height) * 100;
              setOffsetX(Math.max(-50, Math.min(50, Math.round(dragRef.current.origX + dxPct))));
              setOffsetY(Math.max(-50, Math.min(50, Math.round(dragRef.current.origY + dyPct))));
            }}
            onPointerUp={() => {
              dragRef.current.active = false;
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default SocialImageMakerEngine;
