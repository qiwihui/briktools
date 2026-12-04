import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Unlock, RefreshCw, ArrowLeftRight, Sparkles, Image as ImageIcon, Pipette } from 'lucide-react';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  CodeOutput,
  CopyButton,
  DownloadButton,
  FileDropzone,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';

type ColorMode = 'color-tools' | 'palette-generator' | 'contrast-checker';
type PaletteHarmony =
  | 'analogous'
  | 'monochromatic'
  | 'triad'
  | 'complementary'
  | 'split-complementary'
  | 'random';
type PaletteExportFormat = 'css' | 'tailwind' | 'json' | 'svg';

interface RgbaColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
}

interface HsvColor {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

interface Swatch {
  id: string;
  hex: string;
  locked: boolean;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function rgbaToHex({ r, g, b, a }: RgbaColor): string {
  const base = rgbToHex({ r, g, b });
  if (a >= 0.999) return base;
  const alphaHex = clamp(Math.round(a * 255), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `${base}${alphaHex}`;
}

function hsvToRgb({ h, s, v }: HsvColor): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const vv = clamp(v, 0, 100) / 100;
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

function rgbToHsv({ r, g, b }: { r: number; g: number; b: number }): HsvColor {
  const rr = clamp(r, 0, 255) / 255;
  const gg = clamp(g, 0, 255) / 255;
  const bb = clamp(b, 0, 255) / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

function rgbToHsl({ r, g, b }: { r: number; g: number; b: number }): HslColor {
  const rr = clamp(r, 0, 255) / 255;
  const gg = clamp(g, 0, 255) / 255;
  const bb = clamp(b, 0, 255) / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function hslToRgb({ h, s, l }: HslColor): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) [r1, g1, b1] = [c, x, 0];
  else if (hh < 120) [r1, g1, b1] = [x, c, 0];
  else if (hh < 180) [r1, g1, b1] = [0, c, x];
  else if (hh < 240) [r1, g1, b1] = [0, x, c];
  else if (hh < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

function rgbToHwb(rgb: { r: number; g: number; b: number }): { h: number; w: number; b: number } {
  const { h } = rgbToHsl(rgb);
  const w = (Math.min(rgb.r, rgb.g, rgb.b) / 255) * 100;
  const bl = (1 - Math.max(rgb.r, rgb.g, rgb.b) / 255) * 100;
  return { h, w, b: bl };
}

function rgbToCmyk({ r, g, b }: { r: number; g: number; b: number }): { c: number; m: number; y: number; k: number } {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const k = 1 - Math.max(rr, gg, bb);
  if (k >= 0.9999) return { c: 0, m: 0, y: 0, k: 100 };
  return {
    c: Math.round(((1 - rr - k) / (1 - k)) * 100),
    m: Math.round(((1 - gg - k) / (1 - k)) * 100),
    y: Math.round(((1 - bb - k) / (1 - k)) * 100),
    k: Math.round(k * 100),
  };
}

function srgbToLinear(c255: number): number {
  const c = clamp(c255, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function rgbToOklch({ r, g, b }: { r: number; g: number; b: number }): { l: number; c: number; h: number } {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bVal = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.hypot(a, bVal);
  let H = (Math.atan2(bVal, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L * 100, c: C, h: C < 0.0001 ? 0 : H };
}

function parseColorString(raw: string): RgbaColor | null {
  const s = raw.trim();
  if (!s) return null;

  // HEX #RGB, #RGBA, #RRGGBB, #RRGGBBAA
  const hexMatch = s.match(/^#?([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split('')
        .map((ch) => ch + ch)
        .join('');
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  // rgb(...) / rgba(...)
  const rgbMatch = s.match(
    /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/i
  );
  if (rgbMatch) {
    const r = clamp(Number(rgbMatch[1]), 0, 255);
    const g = clamp(Number(rgbMatch[2]), 0, 255);
    const b = clamp(Number(rgbMatch[3]), 0, 255);
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
      a = clamp(a, 0, 1);
    }
    if ([r, g, b, a].every(Number.isFinite)) return { r, g, b, a };
  }

  // hsl(...) / hsla(...)
  const hslMatch = s.match(
    /^hsla?\(\s*(-?[0-9.]+)(?:deg)?\s*[,\s]\s*([0-9.]+)%\s*[,\s]\s*([0-9.]+)%(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/i
  );
  if (hslMatch) {
    const h = Number(hslMatch[1]);
    const sat = clamp(Number(hslMatch[2]), 0, 100);
    const lig = clamp(Number(hslMatch[3]), 0, 100);
    let a = 1;
    if (hslMatch[4] !== undefined) {
      a = hslMatch[4].endsWith('%') ? parseFloat(hslMatch[4]) / 100 : parseFloat(hslMatch[4]);
      a = clamp(a, 0, 1);
    }
    const rgb = hslToRgb({ h, s: sat, l: lig });
    return { ...rgb, a };
  }

  return null;
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const R = srgbToLinear(r);
  const G = srgbToLinear(g);
  const B = srgbToLinear(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrastRatio(
  c1: { r: number; g: number; b: number },
  c2: { r: number; g: number; b: number }
): number {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function bestTextForBg(hex: string): '#1B1B1A' | '#F8F5EE' {
  const parsed = parseColorString(hex);
  if (!parsed) return '#1B1B1A';
  const lum = relativeLuminance(parsed);
  return lum > 0.34 ? '#1B1B1A' : '#F8F5EE';
}

function autoFixForeground(fgHex: string, bgHex: string, targetRatio: number): string {
  const fg = parseColorString(fgHex) ?? { r: 53, g: 84, b: 245, a: 1 };
  const bg = parseColorString(bgHex) ?? { r: 248, g: 245, b: 238, a: 1 };
  if (contrastRatio(fg, bg) >= targetRatio) return rgbToHex(fg);

  const hsl = rgbToHsl(fg);
  let bestHex: string | null = null;
  let bestDist = Infinity;

  // Sweep lightness from 0 to 100 in 0.5% increments to find minimal lightness delta
  for (let l = 0; l <= 100; l += 0.5) {
    const candidate = hslToRgb({ h: hsl.h, s: hsl.s, l });
    const ratio = contrastRatio(candidate, bg);
    if (ratio >= targetRatio) {
      const dist = Math.abs(l - hsl.l);
      if (dist < bestDist) {
        bestDist = dist;
        bestHex = rgbToHex(candidate);
      }
    }
  }
  if (bestHex) return bestHex;

  // Fallback to pure black or pure white whichever gives higher contrast
  const blackRatio = contrastRatio({ r: 0, g: 0, b: 0 }, bg);
  const whiteRatio = contrastRatio({ r: 255, g: 255, b: 255 }, bg);
  return blackRatio >= whiteRatio ? '#000000' : '#FFFFFF';
}

function generateHarmonyColors(baseHex: string, mode: PaletteHarmony, count: number): string[] {
  const parsed = parseColorString(baseHex) ?? { r: 53, g: 84, b: 245, a: 1 };
  const base = rgbToHsl(parsed);
  const out: string[] = [];

  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : i / (count - 1);
    let h = base.h;
    let s = base.s;
    let l = base.l;

    if (mode === 'analogous') {
      h = (base.h + (i - Math.floor(count / 2)) * 24 + 360) % 360;
      l = clamp(base.l + ((i % 2 === 0 ? 1 : -1) * Math.floor(i / 2) * 7), 18, 86);
    } else if (mode === 'monochromatic') {
      l = clamp(18 + frac * 68, 12, 92);
      s = clamp(base.s - Math.abs(frac - 0.5) * 18, 12, 95);
    } else if (mode === 'triad') {
      const anchors = [0, 120, 240];
      h = (base.h + anchors[i % 3]) % 360;
      l = clamp(base.l + (Math.floor(i / 3) * 16 - 8), 20, 84);
    } else if (mode === 'complementary') {
      h = (base.h + (i % 2 === 0 ? 0 : 180)) % 360;
      l = clamp(24 + frac * 54, 16, 88);
    } else if (mode === 'split-complementary') {
      const anchors = [0, 150, 210];
      h = (base.h + anchors[i % 3]) % 360;
      l = clamp(base.l + ((i >= 3 ? 18 : 0) - 6), 18, 85);
    } else {
      h = Math.floor(Math.random() * 360);
      s = Math.floor(45 + Math.random() * 45);
      l = Math.floor(25 + Math.random() * 55);
    }
    out.push(rgbToHex(hslToRgb({ h, s, l })));
  }

  return out;
}

async function extractPaletteFromImageFile(file: File, count: number): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image'));
      el.src = url;
    });

    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    const pixels: [number, number, number][] = [];
    for (let i = 0; i < data.length; i += 8) {
      if (data[i + 3] < 128) continue;
      pixels.push([data[i], data[i + 1], data[i + 2]]);
    }
    if (!pixels.length) return ['#3554F5', '#FA9387', '#C9F07A', '#FADD7C', '#8196F5'].slice(0, count);

    // Deterministic spread initialization
    const centroids: [number, number, number][] = [pixels[0]];
    while (centroids.length < count) {
      let bestIdx = 0;
      let bestMinDist = -1;
      for (let i = 0; i < pixels.length; i += 3) {
        const p = pixels[i];
        let minDist = Infinity;
        for (const c of centroids) {
          const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
          if (d < minDist) minDist = d;
        }
        if (minDist > bestMinDist) {
          bestMinDist = minDist;
          bestIdx = i;
        }
      }
      centroids.push([...pixels[bestIdx]]);
    }

    // 10 iterations of k-means
    for (let iter = 0; iter < 10; iter++) {
      const sums = centroids.map(() => [0, 0, 0, 0]);
      for (const p of pixels) {
        let best = 0;
        let bestD = Infinity;
        for (let k = 0; k < centroids.length; k++) {
          const c = centroids[k];
          const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        }
        sums[best][0] += p[0];
        sums[best][1] += p[1];
        sums[best][2] += p[2];
        sums[best][3] += 1;
      }
      for (let k = 0; k < centroids.length; k++) {
        if (sums[k][3] > 0) {
          centroids[k] = [
            sums[k][0] / sums[k][3],
            sums[k][1] / sums[k][3],
            sums[k][2] / sums[k][3],
          ];
        }
      }
    }

    return centroids.map(([r, g, b]) => rgbToHex({ r, g, b }));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function resolveMode(tool: ToolEngineProps['tool']): ColorMode {
  const m = String(tool.preset?.mode ?? tool.slug ?? 'color-tools');
  if (m === 'palette-generator') return 'palette-generator';
  if (m === 'contrast-checker') return 'contrast-checker';
  return 'color-tools';
}

const ColorSuiteEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const [mode, setMode] = useState<ColorMode>(() => resolveMode(tool));

  useEffect(() => {
    setMode(resolveMode(tool));
  }, [tool.slug, tool.preset]);

  // --- Shared / Color Tools State ---
  const [hsv, setHsv] = useState<HsvColor>({ h: 229, s: 78, v: 96 });
  const [alpha, setAlpha] = useState<number>(100);
  const [manualInput, setManualInput] = useState<string>('#3554F5');
  const svCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggingSvRef = useRef(false);

  // --- Palette Generator State ---
  const [paletteBase, setPaletteBase] = useState<string>('#3554F5');
  const [paletteHarmony, setPaletteHarmony] = useState<PaletteHarmony>('analogous');
  const [paletteCount, setPaletteCount] = useState<number>(5);
  const [swatches, setSwatches] = useState<Swatch[]>(() =>
    generateHarmonyColors('#3554F5', 'analogous', 5).map((hex, idx) => ({
      id: `sw-${idx}`,
      hex,
      locked: false,
    }))
  );
  const [paletteExportFmt, setPaletteExportFmt] = useState<PaletteExportFormat>('css');
  const [extractingImg, setExtractingImg] = useState(false);

  // --- Contrast Checker State ---
  const [fgHex, setFgHex] = useState<string>('#2B2A27');
  const [bgHex, setBgHex] = useState<string>('#F8F5EE');

  // Parse initialText if valid color
  useEffect(() => {
    if (!initialText) return;
    const parsed = parseColorString(initialText);
    if (!parsed) return;
    const nextHsv = rgbToHsv(parsed);
    const hex = rgbToHex(parsed);
    setHsv(nextHsv);
    setAlpha(Math.round(parsed.a * 100));
    setManualInput(rgbaToHex(parsed));
    setPaletteBase(hex);
    setFgHex(hex);
  }, [initialText]);

  const currentRgb = useMemo(() => hsvToRgb(hsv), [hsv]);
  const currentHex = useMemo(() => rgbToHex(currentRgb), [currentRgb]);
  const currentHexAlpha = useMemo(
    () => rgbaToHex({ ...currentRgb, a: alpha / 100 }),
    [currentRgb, alpha]
  );
  const currentHsl = useMemo(() => rgbToHsl(currentRgb), [currentRgb]);
  const currentHwb = useMemo(() => rgbToHwb(currentRgb), [currentRgb]);
  const currentCmyk = useMemo(() => rgbToCmyk(currentRgb), [currentRgb]);
  const currentOklch = useMemo(() => rgbToOklch(currentRgb), [currentRgb]);

  // Keep manual input synced when picker moves
  const applyRgbColor = useCallback((rgb: { r: number; g: number; b: number }, nextAlpha?: number) => {
    const nextHsv = rgbToHsv(rgb);
    setHsv(nextHsv);
    const a = nextAlpha ?? alpha;
    if (nextAlpha !== undefined) setAlpha(a);
    setManualInput(rgbaToHex({ ...rgb, a: a / 100 }));
  }, [alpha]);

  // Draw SV canvas whenever hue changes
  useEffect(() => {
    if (mode !== 'color-tools') return;
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    const pureHue = rgbToHex(hsvToRgb({ h: hsv.h, s: 100, v: 100 }));

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pureHue;
    ctx.fillRect(0, 0, width, height);

    const whiteGrad = ctx.createLinearGradient(0, 0, width, 0);
    whiteGrad.addColorStop(0, '#ffffff');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, width, height);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, height);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, '#000000');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, width, height);
  }, [hsv.h, mode]);

  const updateSvFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = svCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
      const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
      setHsv((prev) => {
        const next = { ...prev, s, v };
        const rgb = hsvToRgb(next);
        setManualInput(rgbaToHex({ ...rgb, a: alpha / 100 }));
        return next;
      });
    },
    [alpha]
  );

  // Tints & shades (10 steps from lightness 95 down to 10)
  const scaleSteps = useMemo(() => {
    const steps = [95, 86, 77, 68, 59, 50, 41, 32, 23, 14];
    return steps.map((l) => {
      const rgb = hslToRgb({ h: currentHsl.h, s: currentHsl.s, l });
      return {
        label: `${l}%`,
        hex: rgbToHex(rgb),
      };
    });
  }, [currentHsl]);

  const harmonies = useMemo(() => {
    const h = currentHsl.h;
    const make = (offsets: number[]) =>
      offsets.map((off) => rgbToHex(hslToRgb({ h: (h + off + 360) % 360, s: currentHsl.s, l: currentHsl.l })));
    return [
      { name: 'Complementary', colors: make([0, 180]) },
      { name: 'Analogous', colors: make([-30, 0, 30]) },
      { name: 'Triadic', colors: make([0, 120, 240]) },
      { name: 'Split-Complementary', colors: make([0, 150, 210]) },
      { name: 'Tetradic', colors: make([0, 90, 180, 270]) },
    ];
  }, [currentHsl]);

  const colorFormats = useMemo(() => {
    const aFrac = +(alpha / 100).toFixed(2);
    const hasAlpha = aFrac < 1;
    const h = Math.round(currentHsl.h);
    const s = Math.round(currentHsl.s);
    const l = Math.round(currentHsl.l);
    return [
      { label: 'HEX', value: currentHexAlpha },
      {
        label: 'RGB',
        value: hasAlpha
          ? `rgba(${currentRgb.r}, ${currentRgb.g}, ${currentRgb.b}, ${aFrac})`
          : `rgb(${currentRgb.r}, ${currentRgb.g}, ${currentRgb.b})`,
      },
      {
        label: 'HSL',
        value: hasAlpha ? `hsla(${h}, ${s}%, ${l}%, ${aFrac})` : `hsl(${h}, ${s}%, ${l}%)`,
      },
      {
        label: 'HSV',
        value: `hsv(${Math.round(hsv.h)}, ${Math.round(hsv.s)}%, ${Math.round(hsv.v)}%)`,
      },
      {
        label: 'HWB',
        value: `hwb(${Math.round(currentHwb.h)} ${Math.round(currentHwb.w)}% ${Math.round(currentHwb.b)}%)`,
      },
      {
        label: 'CMYK',
        value: `cmyk(${currentCmyk.c}%, ${currentCmyk.m}%, ${currentCmyk.y}%, ${currentCmyk.k}%)`,
      },
      {
        label: 'OKLCH',
        value: `oklch(${currentOklch.l.toFixed(1)}% ${currentOklch.c.toFixed(3)} ${Math.round(currentOklch.h)})`,
      },
    ];
  }, [currentHexAlpha, currentRgb, currentHsl, hsv, currentHwb, currentCmyk, currentOklch, alpha]);

  // --- Palette Generator handlers ---
  const regeneratePalette = useCallback(
    (nextBase = paletteBase, nextMode = paletteHarmony, nextCount = paletteCount) => {
      const generated = generateHarmonyColors(nextBase, nextMode, nextCount);
      setSwatches((prev) =>
        generated.map((hex, i) => {
          const existing = prev[i];
          if (existing && existing.locked) return existing;
          return { id: `sw-${i}-${Date.now()}`, hex, locked: false };
        })
      );
    },
    [paletteBase, paletteHarmony, paletteCount]
  );

  const handlePaletteCountChange = (nextCount: number) => {
    setPaletteCount(nextCount);
    const generated = generateHarmonyColors(paletteBase, paletteHarmony, nextCount);
    setSwatches((prev) =>
      generated.map((hex, i) => {
        const existing = prev[i];
        if (existing && existing.locked) return existing;
        return { id: `sw-${i}`, hex, locked: false };
      })
    );
  };

  const handleImageFiles = useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;
      setExtractingImg(true);
      try {
        const colors = await extractPaletteFromImageFile(file, paletteCount);
        setSwatches((prev) =>
          colors.map((hex, i) =>
            prev[i]?.locked ? prev[i] : { id: `img-${i}-${Date.now()}`, hex, locked: false }
          )
        );
        if (colors[0]) setPaletteBase(colors[0]);
        showToast(`Extracted ${colors.length} colors from ${file.name}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to extract image colors');
      } finally {
        setExtractingImg(false);
      }
    },
    [paletteCount, showToast]
  );

  const paletteExportCode = useMemo(() => {
    const hexes = swatches.map((s) => s.hex);
    if (paletteExportFmt === 'css') {
      return `:root {\n${hexes.map((h, i) => `  --palette-${i + 1}: ${h};`).join('\n')}\n}`;
    }
    if (paletteExportFmt === 'tailwind') {
      return `// tailwind.config.js\ncolors: {\n  palette: {\n${hexes
        .map((h, i) => `    ${(i + 1) * 100}: '${h}',`)
        .join('\n')}\n  }\n}`;
    }
    if (paletteExportFmt === 'json') {
      return JSON.stringify(hexes, null, 2);
    }
    const w = hexes.length * 140;
    const rects = hexes
      .map(
        (h, i) =>
          `  <g transform="translate(${i * 140}, 0)">\n    <rect width="140" height="160" fill="${h}"/>\n    <text x="70" y="185" font-family="monospace" font-size="14" font-weight="bold" text-anchor="middle" fill="#2b2a27">${h}</text>\n  </g>`
      )
      .join('\n');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 205" width="${w}" height="205">\n  <rect width="${w}" height="205" fill="#f8f5ee"/>\n${rects}\n</svg>`;
  }, [swatches, paletteExportFmt]);

  const buildPalettePngBlob = useCallback(async (): Promise<Blob | null> => {
    const w = swatches.length * 180;
    const h = 240;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#f8f5ee';
    ctx.fillRect(0, 0, w, h);
    swatches.forEach((sw, i) => {
      const x = i * 180;
      ctx.fillStyle = sw.hex;
      ctx.fillRect(x + 10, 10, 160, 175);
      ctx.strokeStyle = '#2b2a27';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 10, 10, 160, 175);
      ctx.fillStyle = '#2b2a27';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(sw.hex, x + 90, 215);
    });
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }, [swatches]);

  // --- Contrast Checker calculations ---
  const contrastStats = useMemo(() => {
    const fg = parseColorString(fgHex) ?? { r: 43, g: 42, b: 39, a: 1 };
    const bg = parseColorString(bgHex) ?? { r: 248, g: 245, b: 238, a: 1 };
    const ratio = contrastRatio(fg, bg);
    const fgLum = relativeLuminance(fg);
    const bgLum = relativeLuminance(bg);
    return {
      ratio,
      fgLum,
      bgLum,
      aaNormal: ratio >= 4.5,
      aaLarge: ratio >= 3.0,
      aaaNormal: ratio >= 7.0,
      aaaLarge: ratio >= 4.5,
    };
  }, [fgHex, bgHex]);

  // Update status bar meaningfully
  useEffect(() => {
    if (mode === 'color-tools') {
      onStatusChange?.(`${currentHexAlpha} · ${colorFormats[6].value}`);
    } else if (mode === 'palette-generator') {
      onStatusChange?.(`${swatches.length} swatches · ${paletteHarmony}`);
    } else {
      onStatusChange?.(
        `Contrast ${contrastStats.ratio.toFixed(2)}:1 · ${contrastStats.aaNormal ? 'AA Pass' : 'AA Fail'}`
      );
    }
  }, [mode, currentHexAlpha, colorFormats, swatches.length, paletteHarmony, contrastStats, onStatusChange]);

  const copyHexValue = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      showToast(`Copied ${hex}`);
    } catch {
      showToast('Copy failed');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BrutalTabs
          tabs={[
            { id: 'color-tools', label: 'Color Picker & Converter' },
            { id: 'palette-generator', label: 'Palette Generator' },
            { id: 'contrast-checker', label: 'WCAG Contrast Checker' },
          ]}
          active={mode}
          onChange={(id) => setMode(id as ColorMode)}
        />
      </div>

      {mode === 'color-tools' && (
        <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="relative overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]">
              <canvas
                ref={svCanvasRef}
                width={320}
                height={200}
                className="block h-[200px] w-full cursor-crosshair touch-none"
                onPointerDown={(e) => {
                  draggingSvRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  updateSvFromPointer(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (draggingSvRef.current) updateSvFromPointer(e.clientX, e.clientY);
                }}
                onPointerUp={() => {
                  draggingSvRef.current = false;
                }}
              />
              <div
                className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1.5px_#111]"
                style={{
                  left: `${hsv.s}%`,
                  top: `${100 - hsv.v}%`,
                  backgroundColor: currentHex,
                }}
              />
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                  <span>Hue</span>
                  <span className="font-mono text-[var(--ink-2)]">{Math.round(hsv.h)}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={Math.round(hsv.h)}
                  onChange={(e) => {
                    const h = Number(e.target.value);
                    setHsv((prev) => {
                      const next = { ...prev, h };
                      setManualInput(rgbaToHex({ ...hsvToRgb(next), a: alpha / 100 }));
                      return next;
                    });
                  }}
                  className="h-3 w-full cursor-pointer appearance-none rounded-full border-[var(--bw)] border-[var(--ink)]"
                  style={{
                    background:
                      'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
                  }}
                />
              </div>

              <BrutalSlider
                label="Opacity"
                value={alpha}
                min={0}
                max={100}
                defaultValue={100}
                unit="%"
                onChange={(a) => {
                  setAlpha(a);
                  setManualInput(rgbaToHex({ ...currentRgb, a: a / 100 }));
                }}
              />
            </div>

            <div className="flex items-end gap-2">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Picker</span>
                <input
                  type="color"
                  value={currentHex}
                  onChange={(e) => {
                    const parsed = parseColorString(e.target.value);
                    if (parsed) applyRgbColor(parsed);
                  }}
                  className="h-10 w-12 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-0.5"
                />
              </label>
              <div className="flex-1">
                <BrutalInput
                  label="Input (HEX / RGB / HSL)"
                  value={manualInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setManualInput(val);
                    const parsed = parseColorString(val);
                    if (parsed) {
                      setHsv(rgbToHsv(parsed));
                      setAlpha(Math.round(parsed.a * 100));
                    }
                  }}
                  placeholder="#3554F5 or rgb(53,84,245)"
                />
              </div>
            </div>

            <div className="checker-bg overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]">
              <div
                className="flex h-16 items-center justify-between px-4 font-mono text-sm font-bold"
                style={{
                  backgroundColor: `rgba(${currentRgb.r}, ${currentRgb.g}, ${currentRgb.b}, ${alpha / 100})`,
                  color: alpha < 45 ? '#1B1B1A' : bestTextForBg(currentHex),
                }}
              >
                <span>{currentHexAlpha}</span>
                <span>L: {Math.round(currentHsl.l)}%</span>
              </div>
            </div>
          </BrutalCard>

          <div className="space-y-5">
            <BrutalCard className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="mono-label text-[var(--ink-2)]">Live Color Conversions</span>
                <Pipette className="h-4 w-4 text-[var(--ink-3)]" />
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {colorFormats.map((fmt) => (
                  <div
                    key={fmt.label}
                    className="flex items-center justify-between gap-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="mono-label text-[10px] text-[var(--ink-3)]">{fmt.label}</div>
                      <div className="truncate font-mono text-xs font-bold text-[var(--ink)]">
                        {fmt.value}
                      </div>
                    </div>
                    <CopyButton text={fmt.value} label="Copy" />
                  </div>
                ))}
              </div>
            </BrutalCard>

            <BrutalCard className="p-4">
              <div className="mb-3 mono-label text-[var(--ink-2)]">
                10-Step Tint & Shade Scale (click to inspect)
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                {scaleSteps.map((step) => (
                  <button
                    key={step.label}
                    type="button"
                    onClick={() => {
                      const parsed = parseColorString(step.hex);
                      if (parsed) applyRgbColor(parsed, 100);
                      void copyHexValue(step.hex);
                    }}
                    className="group cursor-pointer overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] text-left transition-transform hover:-translate-y-0.5"
                    title={`Inspect & copy ${step.hex}`}
                  >
                    <div className="h-12 w-full" style={{ backgroundColor: step.hex }} />
                    <div className="bg-[var(--surface)] px-1 py-1 text-center font-mono text-[10px] font-bold text-[var(--ink)]">
                      {step.hex}
                    </div>
                  </button>
                ))}
              </div>
            </BrutalCard>

            <BrutalCard className="p-4">
              <div className="mb-3 mono-label text-[var(--ink-2)]">
                Color Harmonies (click swatch to inspect)
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {harmonies.map((group) => (
                  <div
                    key={group.name}
                    className="rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] p-3"
                  >
                    <div className="mb-2 text-xs font-bold text-[var(--ink)]">{group.name}</div>
                    <div className="flex gap-1.5">
                      {group.colors.map((hex, i) => (
                        <button
                          key={`${group.name}-${i}`}
                          type="button"
                          onClick={() => {
                            const parsed = parseColorString(hex);
                            if (parsed) applyRgbColor(parsed, 100);
                          }}
                          className="flex-1 cursor-pointer rounded-[var(--r-sm)] border-[var(--bw)] border-[var(--ink)] py-3 text-center font-mono text-[10px] font-bold transition-transform hover:-translate-y-0.5"
                          style={{ backgroundColor: hex, color: bestTextForBg(hex) }}
                          title={`Inspect ${hex}`}
                        >
                          {hex}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </BrutalCard>
          </div>
        </div>
      )}

      {mode === 'palette-generator' && (
        <div className="space-y-5">
          <BrutalCard className="p-4">
            <div className="grid gap-4 md:grid-cols-4 md:items-end">
              <div className="flex items-end gap-2">
                <label className="block space-y-1">
                  <span className="block text-xs font-bold text-[var(--ink-2)]">Base</span>
                  <input
                    type="color"
                    value={paletteBase}
                    onChange={(e) => {
                      const next = e.target.value.toUpperCase();
                      setPaletteBase(next);
                      regeneratePalette(next, paletteHarmony, paletteCount);
                    }}
                    className="h-10 w-12 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-0.5"
                  />
                </label>
                <div className="flex-1">
                  <BrutalInput
                    label="Base Hex"
                    value={paletteBase}
                    onChange={(e) => {
                      setPaletteBase(e.target.value);
                      const parsed = parseColorString(e.target.value);
                      if (parsed) regeneratePalette(rgbToHex(parsed), paletteHarmony, paletteCount);
                    }}
                  />
                </div>
              </div>

              <BrutalSelect
                label="Harmony Mode"
                value={paletteHarmony}
                onChange={(e) => {
                  const next = e.target.value as PaletteHarmony;
                  setPaletteHarmony(next);
                  regeneratePalette(paletteBase, next, paletteCount);
                }}
              >
                <option value="analogous">Analogous</option>
                <option value="monochromatic">Monochromatic</option>
                <option value="triad">Triad</option>
                <option value="complementary">Complementary</option>
                <option value="split-complementary">Split-Complementary</option>
                <option value="random">Random</option>
              </BrutalSelect>

              <BrutalSlider
                label="Swatches"
                value={paletteCount}
                min={3}
                max={8}
                defaultValue={5}
                onChange={handlePaletteCountChange}
              />

              <BrutalButton
                type="button"
                variant="primary"
                onClick={() => {
                  const nextBase =
                    paletteHarmony === 'random'
                      ? rgbToHex({
                          r: Math.floor(Math.random() * 255),
                          g: Math.floor(Math.random() * 255),
                          b: Math.floor(Math.random() * 255),
                        })
                      : paletteBase;
                  if (paletteHarmony === 'random') setPaletteBase(nextBase);
                  regeneratePalette(nextBase, paletteHarmony, paletteCount);
                }}
              >
                <RefreshCw className="h-4 w-4" />
                <span>Generate Palette</span>
              </BrutalButton>
            </div>
          </BrutalCard>

          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${Math.min(swatches.length, 4)}, minmax(0, 1fr))` }}
          >
            {swatches.map((sw, idx) => (
              <div
                key={sw.id}
                className="brutal-card overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => void copyHexValue(sw.hex)}
                  className="flex h-32 w-full cursor-pointer flex-col justify-between p-3 text-left transition-opacity hover:opacity-95"
                  style={{ backgroundColor: sw.hex, color: bestTextForBg(sw.hex) }}
                  title="Click to copy HEX"
                >
                  <span className="mono-label text-[10px] opacity-80">#{idx + 1}</span>
                  <span className="font-mono text-sm font-black tracking-tight">{sw.hex}</span>
                </button>
                <div className="flex items-center justify-between gap-2 border-t-[var(--bw)] border-[var(--ink)] bg-[var(--surface)] px-2.5 py-2">
                  <input
                    type="color"
                    value={sw.hex}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setSwatches((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, hex: val } : item))
                      );
                    }}
                    className="h-7 w-8 cursor-pointer rounded-[var(--r-sm)] border border-[var(--ink)] bg-transparent p-0"
                    title="Edit color"
                  />
                  <BrutalButton
                    type="button"
                    size="sm"
                    variant={sw.locked ? 'accent' : 'default'}
                    onClick={() =>
                      setSwatches((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, locked: !item.locked } : item))
                      )
                    }
                    title={sw.locked ? 'Unlock swatch' : 'Lock swatch'}
                  >
                    {sw.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                    <span>{sw.locked ? 'Locked' : 'Lock'}</span>
                  </BrutalButton>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <BrutalCard className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4" />
                  <span className="mono-label text-[var(--ink-2)]">Extract Palette from Image</span>
                </div>
                {extractingImg ? (
                  <span className="font-mono text-xs text-[var(--ink-3)]">Sampling...</span>
                ) : null}
              </div>
              <FileDropzone
                compact
                accept="image/*"
                initialFile={initialFile}
                title="Drop image to extract dominant colors"
                subtitle="Runs k-means color clustering locally on canvas"
                onFiles={(files) => void handleImageFiles(files)}
              />
            </BrutalCard>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <BrutalTabs
                  tabs={[
                    { id: 'css', label: 'CSS Vars' },
                    { id: 'tailwind', label: 'Tailwind' },
                    { id: 'json', label: 'JSON' },
                    { id: 'svg', label: 'SVG Card' },
                  ]}
                  active={paletteExportFmt}
                  onChange={(id) => setPaletteExportFmt(id as PaletteExportFormat)}
                />
                <DownloadButton
                  label="PNG Card"
                  variant="accent"
                  filename="palette-card.png"
                  getBlob={buildPalettePngBlob}
                />
              </div>
              <CodeOutput
                title={`Export (${paletteExportFmt.toUpperCase()})`}
                code={paletteExportCode}
                filename={`palette.${paletteExportFmt === 'tailwind' ? 'js' : paletteExportFmt}`}
                maxHeight="210px"
              />
            </div>
          </div>
        </div>
      )}

      {mode === 'contrast-checker' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex items-end gap-2">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Text</span>
                <input
                  type="color"
                  value={parseColorString(fgHex) ? rgbToHex(parseColorString(fgHex)!) : '#2B2A27'}
                  onChange={(e) => setFgHex(e.target.value.toUpperCase())}
                  className="h-10 w-12 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-0.5"
                />
              </label>
              <div className="flex-1">
                <BrutalInput
                  label="Foreground Color"
                  value={fgHex}
                  onChange={(e) => setFgHex(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-center">
              <BrutalButton
                type="button"
                size="sm"
                onClick={() => {
                  const prevFg = fgHex;
                  setFgHex(bgHex);
                  setBgHex(prevFg);
                }}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Swap Colors</span>
              </BrutalButton>
            </div>

            <div className="flex items-end gap-2">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">BG</span>
                <input
                  type="color"
                  value={parseColorString(bgHex) ? rgbToHex(parseColorString(bgHex)!) : '#F8F5EE'}
                  onChange={(e) => setBgHex(e.target.value.toUpperCase())}
                  className="h-10 w-12 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-0.5"
                />
              </label>
              <div className="flex-1">
                <BrutalInput
                  label="Background Color"
                  value={bgHex}
                  onChange={(e) => setBgHex(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <BrutalButton
                type="button"
                variant="primary"
                onClick={() => {
                  const fixed = autoFixForeground(fgHex, bgHex, 4.5);
                  setFgHex(fixed);
                  showToast(`Adjusted foreground to ${fixed} for AA`);
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Auto-fix to AA</span>
              </BrutalButton>
              <BrutalButton
                type="button"
                variant="accent"
                onClick={() => {
                  const fixed = autoFixForeground(fgHex, bgHex, 7.0);
                  setFgHex(fixed);
                  showToast(`Adjusted foreground to ${fixed} for AAA`);
                }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Auto-fix to AAA</span>
              </BrutalButton>
            </div>

            <div className="rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--ink-2)]">
              <div>FG Luminance: {contrastStats.fgLum.toFixed(4)}</div>
              <div>BG Luminance: {contrastStats.bgLum.toFixed(4)}</div>
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="mono-label text-[var(--ink-3)]">WCAG 2.1 Contrast Ratio</div>
                  <div className="mt-1 font-mono text-4xl font-black text-[var(--ink)]">
                    {contrastStats.ratio.toFixed(2)}:1
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'AA Normal', req: '≥ 4.5', pass: contrastStats.aaNormal },
                    { label: 'AA Large', req: '≥ 3.0', pass: contrastStats.aaLarge },
                    { label: 'AAA Normal', req: '≥ 7.0', pass: contrastStats.aaaNormal },
                    { label: 'AAA Large', req: '≥ 4.5', pass: contrastStats.aaaLarge },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] px-3 py-2 text-center"
                      style={{
                        backgroundColor: item.pass ? 'var(--mint)' : 'var(--coral)',
                        color: '#1b1b1a',
                      }}
                    >
                      <div className="text-xs font-extrabold">{item.label}</div>
                      <div className="font-mono text-[11px] font-bold">
                        {item.pass ? 'PASS' : 'FAIL'} ({item.req})
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </BrutalCard>

            <div
              className="brutal-card space-y-4 p-6"
              style={{ backgroundColor: bgHex, color: fgHex }}
            >
              <div className="mono-label text-xs opacity-75">Live UI Preview</div>
              <h3 className="m-0 text-2xl font-black tracking-tight">
                Accessible typography improves readability for everyone.
              </h3>
              <p className="m-0 text-sm leading-relaxed opacity-90">
                Normal body text (14px–16px) requires at least a 4.5:1 contrast ratio for WCAG AA
                compliance and 7.0:1 for AAA. Large headings (18pt / 24px or 14pt bold) require
                3.0:1 for AA.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <span
                  className="inline-flex items-center rounded-[var(--r)] px-4 py-2 text-sm font-bold"
                  style={{
                    backgroundColor: fgHex,
                    color: bgHex,
                  }}
                >
                  Primary Action Button
                </span>
                <span
                  className="inline-flex items-center rounded-[var(--r)] border-2 px-4 py-2 text-sm font-bold"
                  style={{
                    borderColor: fgHex,
                    color: fgHex,
                  }}
                >
                  Outlined Button
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ColorSuiteEngine;
