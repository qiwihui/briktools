import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Eye, RotateCcw, Upload } from 'lucide-react';
import {
  BrutalButton,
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
  extensionForMime,
  loadImageFromBlob,
  stripExtension,
} from './imageUtils';

export type EffectSlug =
  | 'image-filters'
  | 'image-effects'
  | 'grayscale-image'
  | 'sepia-filter'
  | 'invert-image'
  | 'duotone-generator'
  | 'posterize-image'
  | 'threshold-image'
  | 'emboss-image'
  | 'edge-detection'
  | 'photo-to-sketch'
  | 'halftone-generator'
  | 'pixel-art-maker'
  | 'colorize-image'
  | 'vignette-effect'
  | 'film-grain'
  | 'blur-image'
  | 'sharpen-image'
  | 'gamma-correction'
  | 'hue-shift'
  | 'solarize-image'
  | 'image-color-blindness'
  | 'color-blindness-simulator';

interface EffectMeta {
  id: EffectSlug;
  label: string;
  group: 'Color' | 'Artistic' | 'Detail' | 'Accessibility';
}

const EFFECTS: EffectMeta[] = [
  { id: 'image-filters', label: 'Filter Studio', group: 'Color' },
  { id: 'image-effects', label: 'Effects Lab', group: 'Artistic' },
  { id: 'grayscale-image', label: 'Grayscale', group: 'Color' },
  { id: 'sepia-filter', label: 'Sepia', group: 'Color' },
  { id: 'invert-image', label: 'Invert Colors', group: 'Color' },
  { id: 'duotone-generator', label: 'Duotone', group: 'Color' },
  { id: 'colorize-image', label: 'Colorize Tint', group: 'Color' },
  { id: 'gamma-correction', label: 'Gamma Correction', group: 'Color' },
  { id: 'hue-shift', label: 'Hue Shift', group: 'Color' },
  { id: 'solarize-image', label: 'Solarize', group: 'Artistic' },
  { id: 'posterize-image', label: 'Posterize', group: 'Artistic' },
  { id: 'threshold-image', label: 'Threshold B&W', group: 'Artistic' },
  { id: 'emboss-image', label: 'Emboss', group: 'Artistic' },
  { id: 'edge-detection', label: 'Edge Detection (Sobel)', group: 'Artistic' },
  { id: 'photo-to-sketch', label: 'Photo to Sketch', group: 'Artistic' },
  { id: 'halftone-generator', label: 'Halftone Dots', group: 'Artistic' },
  { id: 'pixel-art-maker', label: 'Pixel Art', group: 'Artistic' },
  { id: 'vignette-effect', label: 'Vignette', group: 'Detail' },
  { id: 'film-grain', label: 'Film Grain', group: 'Detail' },
  { id: 'blur-image', label: 'Gaussian Blur', group: 'Detail' },
  { id: 'sharpen-image', label: 'Sharpen', group: 'Detail' },
  { id: 'image-color-blindness', label: 'Color Blindness Sim', group: 'Accessibility' },
  { id: 'color-blindness-simulator', label: 'CVD Simulator', group: 'Accessibility' },
];

type StudioPreset = 'cinematic' | 'warm' | 'cool' | 'noir' | 'vintage' | 'vivid';
type CvdMode =
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia'
  | 'achromatopsia'
  | 'protanomaly'
  | 'deuteranomaly';

const CVD_MATRICES: Record<CvdMode, number[]> = {
  protanopia: [
    0.567, 0.433, 0,
    0.558, 0.442, 0,
    0, 0.242, 0.758,
  ],
  deuteranopia: [
    0.625, 0.375, 0,
    0.7, 0.3, 0,
    0, 0.3, 0.7,
  ],
  tritanopia: [
    0.95, 0.05, 0,
    0, 0.433, 0.567,
    0, 0.475, 0.525,
  ],
  achromatopsia: [
    0.299, 0.587, 0.114,
    0.299, 0.587, 0.114,
    0.299, 0.587, 0.114,
  ],
  protanomaly: [
    0.817, 0.183, 0,
    0.333, 0.667, 0,
    0, 0.125, 0.875,
  ],
  deuteranomaly: [
    0.8, 0.2, 0,
    0.258, 0.742, 0,
    0, 0.142, 0.858,
  ],
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16) || 0;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(hn + 1 / 3) * 255),
    Math.round(hue2rgb(hn) * 255),
    Math.round(hue2rgb(hn - 1 / 3) * 255),
  ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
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
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return [h, s, l];
}

function convolve3x3(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  kernel: number[],
  bias = 0,
  blend = 1
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let ky = -1; ky <= 1; ky++) {
        const sy = clamp(y + ky, 0, h - 1);
        for (let kx = -1; kx <= 1; kx++) {
          const sx = clamp(x + kx, 0, w - 1);
          const wt = kernel[(ky + 1) * 3 + (kx + 1)];
          const idx = (sy * w + sx) * 4;
          r += src[idx] * wt;
          g += src[idx + 1] * wt;
          b += src[idx + 2] * wt;
        }
      }
      const o = (y * w + x) * 4;
      const cr = clamp(r + bias, 0, 255);
      const cg = clamp(g + bias, 0, 255);
      const cb = clamp(b + bias, 0, 255);
      out[o] = clamp(Math.round(src[o] * (1 - blend) + cr * blend), 0, 255);
      out[o + 1] = clamp(Math.round(src[o + 1] * (1 - blend) + cg * blend), 0, 255);
      out[o + 2] = clamp(Math.round(src[o + 2] * (1 - blend) + cb * blend), 0, 255);
      out[o + 3] = src[o + 3];
    }
  }
  return out;
}

function resolveEffect(raw: unknown): EffectSlug {
  const s = String(raw ?? '');
  if (EFFECTS.some((e) => e.id === s)) return s as EffectSlug;
  return 'image-filters';
}

interface EffectParams {
  intensity: number;
  studioPreset: StudioPreset;
  duotoneDark: string;
  duotoneLight: string;
  levels: number;
  threshold: number;
  invertThreshold: boolean;
  blockSize: number;
  hueDegrees: number;
  gamma: number;
  radius: number;
  cvdMode: CvdMode;
  colorizeHex: string;
}

function processEffectToCanvas(
  img: HTMLImageElement,
  targetCanvas: HTMLCanvasElement,
  effect: EffectSlug,
  params: EffectParams,
  maxDim?: number
): void {
  let w = img.naturalWidth || img.width;
  let h = img.naturalHeight || img.height;
  if (maxDim && Math.max(w, h) > maxDim) {
    const s = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * s));
    h = Math.max(1, Math.round(h * s));
  }

  targetCanvas.width = w;
  targetCanvas.height = h;
  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const strength = params.intensity / 100;

  if (effect === 'blur-image') {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.filter = `blur(${params.radius}px)`;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();
    return;
  }

  if (effect === 'pixel-art-maker') {
    const px = Math.max(2, Math.round((params.blockSize / 100) * Math.min(w, h) * 0.12 + 2));
    const sw = Math.max(1, Math.round(w / px));
    const sh = Math.max(1, Math.round(h / px));
    const small = document.createElement('canvas');
    small.width = sw;
    small.height = sh;
    const sCtx = small.getContext('2d');
    if (!sCtx) return;
    sCtx.drawImage(img, 0, 0, sw, sh);
    if (params.levels < 32) {
      const id = sCtx.getImageData(0, 0, sw, sh);
      const step = 255 / Math.max(1, params.levels - 1);
      for (let i = 0; i < id.data.length; i += 4) {
        id.data[i] = Math.round(Math.round(id.data[i] / step) * step);
        id.data[i + 1] = Math.round(Math.round(id.data[i + 1] / step) * step);
        id.data[i + 2] = Math.round(Math.round(id.data[i + 2] / step) * step);
      }
      sCtx.putImageData(id, 0, 0);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, sw, sh, 0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    return;
  }

  if (effect === 'halftone-generator') {
    ctx.drawImage(img, 0, 0, w, h);
    const id = ctx.getImageData(0, 0, w, h);
    const data = id.data;
    const cell = Math.max(4, params.blockSize);
    ctx.fillStyle = '#f8f5ee';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f1e1a';
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const cx = Math.min(w - 1, Math.floor(x + cell / 2));
        const cy = Math.min(h - 1, Math.floor(y + cell / 2));
        const o = (cy * w + cx) * 4;
        const lum = (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) / 255;
        const r = (1 - lum) * (cell * 0.52) * strength;
        if (r > 0.35) {
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return;
  }

  if (effect === 'photo-to-sketch') {
    // Grayscale + inverted Gaussian blur color-dodge blend
    ctx.drawImage(img, 0, 0, w, h);
    const base = ctx.getImageData(0, 0, w, h);
    const bd = base.data;

    const invCanvas = document.createElement('canvas');
    invCanvas.width = w;
    invCanvas.height = h;
    const iCtx = invCanvas.getContext('2d');
    if (!iCtx) return;
    iCtx.filter = `grayscale(1) invert(1) blur(${Math.max(2, params.radius)}px)`;
    iCtx.drawImage(img, 0, 0, w, h);
    const inv = iCtx.getImageData(0, 0, w, h).data;

    for (let i = 0; i < bd.length; i += 4) {
      const g = 0.299 * bd[i] + 0.587 * bd[i + 1] + 0.114 * bd[i + 2];
      const dodge = inv[i] >= 255 ? 255 : Math.min(255, (g * 255) / Math.max(1, 255 - inv[i]));
      const mixed = g * (1 - strength) + dodge * strength;
      bd[i] = bd[i + 1] = bd[i + 2] = clamp(Math.round(mixed), 0, 255);
    }
    ctx.putImageData(base, 0, 0);
    return;
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  if (effect === 'emboss-image') {
    const out = convolve3x3(d, w, h, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 128, strength);
    imageData.data.set(out);
    ctx.putImageData(imageData, 0, 0);
    return;
  }

  if (effect === 'sharpen-image') {
    const amt = strength * 1.4;
    const out = convolve3x3(
      d,
      w,
      h,
      [0, -amt, 0, -amt, 1 + 4 * amt, -amt, 0, -amt, 0],
      0,
      1
    );
    imageData.data.set(out);
    ctx.putImageData(imageData, 0, 0);
    return;
  }

  if (effect === 'edge-detection') {
    // Sobel edge detection
    const gxK = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
    const gyK = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
    const out = new Uint8ClampedArray(d.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let gx = 0;
        let gy = 0;
        for (let ky = -1; ky <= 1; ky++) {
          const sy = clamp(y + ky, 0, h - 1);
          for (let kx = -1; kx <= 1; kx++) {
            const sx = clamp(x + kx, 0, w - 1);
            const idx = (sy * w + sx) * 4;
            const lum = 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
            const kIdx = (ky + 1) * 3 + (kx + 1);
            gx += lum * gxK[kIdx];
            gy += lum * gyK[kIdx];
          }
        }
        const mag = clamp(Math.round(Math.hypot(gx, gy) * (0.5 + strength)), 0, 255);
        const val = params.invertThreshold ? 255 - mag : mag;
        const o = (y * w + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = val;
        out[o + 3] = d[o + 3];
      }
    }
    imageData.data.set(out);
    ctx.putImageData(imageData, 0, 0);
    return;
  }

  const [darkR, darkG, darkB] = hexToRgb(params.duotoneDark);
  const [lightR, lightG, lightB] = hexToRgb(params.duotoneLight);
  const [tintR, tintG, tintB] = hexToRgb(params.colorizeHex);
  const cvd = CVD_MATRICES[params.cvdMode];

  // Precompute gamma LUT
  const gammaLut = new Uint8Array(256);
  const invGamma = 1 / Math.max(0.1, params.gamma);
  for (let i = 0; i < 256; i++) {
    gammaLut[i] = clamp(Math.round(Math.pow(i / 255, invGamma) * 255), 0, 255);
  }

  const cx = w / 2;
  const cy = h / 2;
  const maxDist = Math.hypot(cx, cy) || 1;

  for (let i = 0; i < d.length; i += 4) {
    const r0 = d[i];
    const g0 = d[i + 1];
    const b0 = d[i + 2];
    const lum = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    let nr = r0;
    let ng = g0;
    let nb = b0;

    switch (effect) {
      case 'grayscale-image': {
        nr = r0 + (lum - r0) * strength;
        ng = g0 + (lum - g0) * strength;
        nb = b0 + (lum - b0) * strength;
        break;
      }
      case 'sepia-filter': {
        const sr = 0.393 * r0 + 0.769 * g0 + 0.189 * b0;
        const sg = 0.349 * r0 + 0.686 * g0 + 0.168 * b0;
        const sb = 0.272 * r0 + 0.534 * g0 + 0.131 * b0;
        nr = r0 + (sr - r0) * strength;
        ng = g0 + (sg - g0) * strength;
        nb = b0 + (sb - b0) * strength;
        break;
      }
      case 'invert-image': {
        nr = r0 + (255 - r0 - r0) * strength;
        ng = g0 + (255 - g0 - g0) * strength;
        nb = b0 + (255 - b0 - b0) * strength;
        break;
      }
      case 'duotone-generator': {
        const t = lum / 255;
        const dr = darkR + (lightR - darkR) * t;
        const dg = darkG + (lightG - darkG) * t;
        const db = darkB + (lightB - darkB) * t;
        nr = r0 + (dr - r0) * strength;
        ng = g0 + (dg - g0) * strength;
        nb = b0 + (db - b0) * strength;
        break;
      }
      case 'posterize-image': {
        const step = 255 / Math.max(1, params.levels - 1);
        const pr = Math.round(r0 / step) * step;
        const pg = Math.round(g0 / step) * step;
        const pb = Math.round(b0 / step) * step;
        nr = r0 + (pr - r0) * strength;
        ng = g0 + (pg - g0) * strength;
        nb = b0 + (pb - b0) * strength;
        break;
      }
      case 'threshold-image': {
        const above = lum >= params.threshold;
        const v = params.invertThreshold ? (above ? 0 : 255) : above ? 255 : 0;
        nr = ng = nb = v;
        break;
      }
      case 'colorize-image': {
        const t = lum / 255;
        const cr = t * tintR * 1.35;
        const cg = t * tintG * 1.35;
        const cb = t * tintB * 1.35;
        nr = r0 + (cr - r0) * strength;
        ng = g0 + (cg - g0) * strength;
        nb = b0 + (cb - b0) * strength;
        break;
      }
      case 'gamma-correction': {
        nr = gammaLut[r0];
        ng = gammaLut[g0];
        nb = gammaLut[b0];
        break;
      }
      case 'hue-shift': {
        const [hh, ss, ll] = rgbToHsl(r0, g0, b0);
        const [hr, hg, hb] = hslToRgb(hh + params.hueDegrees, ss, ll);
        nr = r0 + (hr - r0) * strength;
        ng = g0 + (hg - g0) * strength;
        nb = b0 + (hb - b0) * strength;
        break;
      }
      case 'solarize-image': {
        const sr = r0 > params.threshold ? 255 - r0 : r0;
        const sg = g0 > params.threshold ? 255 - g0 : g0;
        const sb = b0 > params.threshold ? 255 - b0 : b0;
        nr = r0 + (sr - r0) * strength;
        ng = g0 + (sg - g0) * strength;
        nb = b0 + (sb - b0) * strength;
        break;
      }
      case 'vignette-effect': {
        const px = (i / 4) % w;
        const py = Math.floor(i / 4 / w);
        const dist = Math.hypot(px - cx, py - cy) / maxDist;
        const vig = clamp(1 - Math.pow(Math.max(0, dist - 0.25) / 0.75, 1.8) * strength * 0.9, 0.08, 1);
        nr = r0 * vig;
        ng = g0 * vig;
        nb = b0 * vig;
        break;
      }
      case 'film-grain': {
        const px = (i / 4) % w;
        const py = Math.floor(i / 4 / w);
        const seed = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
        const noise = ((seed - Math.floor(seed)) - 0.5) * 90 * strength;
        nr = r0 + noise;
        ng = g0 + noise;
        nb = b0 + noise;
        break;
      }
      case 'image-color-blindness':
      case 'color-blindness-simulator': {
        const cr = r0 * cvd[0] + g0 * cvd[1] + b0 * cvd[2];
        const cg = r0 * cvd[3] + g0 * cvd[4] + b0 * cvd[5];
        const cb = r0 * cvd[6] + g0 * cvd[7] + b0 * cvd[8];
        nr = r0 + (cr - r0) * strength;
        ng = g0 + (cg - g0) * strength;
        nb = b0 + (cb - b0) * strength;
        break;
      }
      case 'image-filters':
      case 'image-effects': {
        let fr = r0;
        let fg = g0;
        let fb = b0;
        if (params.studioPreset === 'cinematic') {
          fr = r0 * 0.95 + 8;
          fg = g0 * 1.02;
          fb = b0 * 1.08 + 10;
        } else if (params.studioPreset === 'warm') {
          fr = r0 * 1.1 + 10;
          fg = g0 * 1.02;
          fb = b0 * 0.88;
        } else if (params.studioPreset === 'cool') {
          fr = r0 * 0.9;
          fg = g0 * 1.02;
          fb = b0 * 1.14 + 8;
        } else if (params.studioPreset === 'noir') {
          const c = (lum - 128) * 1.25 + 128;
          fr = fg = fb = c;
        } else if (params.studioPreset === 'vintage') {
          fr = 0.393 * r0 + 0.769 * g0 + 0.189 * b0 + 10;
          fg = 0.349 * r0 + 0.686 * g0 + 0.168 * b0 + 6;
          fb = 0.272 * r0 + 0.534 * g0 + 0.131 * b0 + 18;
        } else {
          // vivid
          fr = (r0 - lum) * 1.45 + lum;
          fg = (g0 - lum) * 1.45 + lum;
          fb = (b0 - lum) * 1.45 + lum;
        }
        nr = r0 + (fr - r0) * strength;
        ng = g0 + (fg - g0) * strength;
        nb = b0 + (fb - b0) * strength;
        break;
      }
    }

    d[i] = clamp(Math.round(nr), 0, 255);
    d[i + 1] = clamp(Math.round(ng), 0, 255);
    d[i + 2] = clamp(Math.round(nb), 0, 255);
  }

  ctx.putImageData(imageData, 0, 0);
}

const ImageEffectsEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const initialEffect = useMemo(
    () => resolveEffect(tool.preset?.effect ?? tool.slug),
    [tool.preset?.effect, tool.slug]
  );

  const [effect, setEffect] = useState<EffectSlug>(initialEffect);
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState<string>('image');
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [exportMime, setExportMime] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');

  const [intensity, setIntensity] = useState(100);
  const [studioPreset, setStudioPreset] = useState<StudioPreset>('cinematic');
  const [duotoneDark, setDuotoneDark] = useState('#1d2b64');
  const [duotoneLight, setDuotoneLight] = useState('#f8cdda');
  const [levels, setLevels] = useState(5);
  const [threshold, setThreshold] = useState(128);
  const [invertThreshold, setInvertThreshold] = useState(false);
  const [blockSize, setBlockSize] = useState(10);
  const [hueDegrees, setHueDegrees] = useState(90);
  const [gamma, setGamma] = useState(1.4);
  const [radius, setRadius] = useState(6);
  const [cvdMode, setCvdMode] = useState<CvdMode>('deuteranopia');
  const [colorizeHex, setColorizeHex] = useState('#3554f5');

  const [showOriginal, setShowOriginal] = useState(false);
  const [splitCompare, setSplitCompare] = useState(false);
  const [splitPos, setSplitPos] = useState(50);

  const origCanvasRef = useRef<HTMLCanvasElement>(null);
  const procCanvasRef = useRef<HTMLCanvasElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setEffect(initialEffect);
  }, [initialEffect]);

  const loadFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      try {
        const loaded = await loadImageFromBlob(f, f.name);
        setSourceImg(loaded.img);
        setFileName(stripExtension(f.name));
        setDims({ w: loaded.width, h: loaded.height });
        showToast(`Loaded ${f.name}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to decode image');
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile) void loadFiles([initialFile]);
  }, [initialFile, loadFiles]);

  const params: EffectParams = useMemo(
    () => ({
      intensity,
      studioPreset,
      duotoneDark,
      duotoneLight,
      levels,
      threshold,
      invertThreshold,
      blockSize,
      hueDegrees,
      gamma,
      radius,
      cvdMode,
      colorizeHex,
    }),
    [
      intensity,
      studioPreset,
      duotoneDark,
      duotoneLight,
      levels,
      threshold,
      invertThreshold,
      blockSize,
      hueDegrees,
      gamma,
      radius,
      cvdMode,
      colorizeHex,
    ]
  );

  // Render preview canvases
  useEffect(() => {
    if (!sourceImg) return;
    const orig = origCanvasRef.current;
    const proc = procCanvasRef.current;
    const disp = displayCanvasRef.current;
    if (!orig || !proc || !disp) return;

    const maxPreview = 1200;
    let pw = dims.w;
    let ph = dims.h;
    if (Math.max(pw, ph) > maxPreview) {
      const s = maxPreview / Math.max(pw, ph);
      pw = Math.round(pw * s);
      ph = Math.round(ph * s);
    }

    orig.width = pw;
    orig.height = ph;
    const oCtx = orig.getContext('2d');
    oCtx?.drawImage(sourceImg, 0, 0, pw, ph);

    processEffectToCanvas(sourceImg, proc, effect, params, maxPreview);

    disp.width = pw;
    disp.height = ph;
    const dCtx = disp.getContext('2d');
    if (!dCtx) return;

    if (showOriginal) {
      dCtx.drawImage(orig, 0, 0);
    } else if (splitCompare) {
      dCtx.drawImage(proc, 0, 0);
      const cutX = Math.round((splitPos / 100) * pw);
      dCtx.save();
      dCtx.beginPath();
      dCtx.rect(0, 0, cutX, ph);
      dCtx.clip();
      dCtx.drawImage(orig, 0, 0);
      dCtx.restore();
      dCtx.strokeStyle = '#ffffff';
      dCtx.lineWidth = 3;
      dCtx.beginPath();
      dCtx.moveTo(cutX, 0);
      dCtx.lineTo(cutX, ph);
      dCtx.stroke();
    } else {
      dCtx.drawImage(proc, 0, 0);
    }
  }, [sourceImg, dims, effect, params, showOriginal, splitCompare, splitPos]);

  useEffect(() => {
    const meta = EFFECTS.find((e) => e.id === effect);
    onStatusChange?.(
      sourceImg
        ? `${meta?.label ?? effect} · ${dims.w}×${dims.h}px`
        : `${meta?.label ?? effect} · Waiting for image`
    );
  }, [effect, sourceImg, dims, onStatusChange]);

  const buildFullResCanvas = () => {
    const c = document.createElement('canvas');
    if (sourceImg) processEffectToCanvas(sourceImg, c, effect, params);
    return c;
  };

  const handleDownload = async () => {
    if (!sourceImg) return;
    const full = buildFullResCanvas();
    const blob = await canvasToBlob(full, exportMime, 0.92);
    const ext = extensionForMime(exportMime);
    triggerBlobDownload(blob, `${fileName}-${effect}.${ext}`);
    showToast(`Downloaded ${fileName}-${effect}.${ext}`);
  };

  const handleCopy = async () => {
    if (!sourceImg) return;
    const ok = await copyCanvasToClipboard(buildFullResCanvas());
    showToast(ok ? 'Copied image to clipboard' : 'Clipboard copy unavailable');
  };

  if (!sourceImg) {
    return (
      <div className="space-y-4">
        <div className="brutal-card p-3.5 flex flex-wrap items-center justify-between gap-2">
          <BrutalSelect
            label="Active Effect"
            value={effect}
            onChange={(e) => setEffect(e.target.value as EffectSlug)}
            className="min-w-[220px]"
          >
            {EFFECTS.map((ef) => (
              <option key={ef.id} value={ef.id}>
                {ef.group}: {ef.label}
              </option>
            ))}
          </BrutalSelect>
        </div>
        <FileDropzone
          accept="image/*"
          initialFile={initialFile}
          title="Drop an image to apply real-time pixel effects"
          subtitle="Processed locally on Canvas 2D · PNG, JPEG, WebP, GIF, AVIF"
          onFiles={loadFiles}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <canvas ref={origCanvasRef} className="hidden" />
      <canvas ref={procCanvasRef} className="hidden" />

      {/* Controls */}
      <div className="space-y-3 lg:col-span-4">
        <div className="brutal-card p-3.5 space-y-3">
          <BrutalSelect
            label="Effect Mode (23)"
            value={effect}
            onChange={(e) => setEffect(e.target.value as EffectSlug)}
          >
            {EFFECTS.map((ef) => (
              <option key={ef.id} value={ef.id}>
                {ef.group}: {ef.label}
              </option>
            ))}
          </BrutalSelect>

          {(effect === 'image-filters' || effect === 'image-effects') && (
            <BrutalSelect
              label="Filter preset"
              value={studioPreset}
              onChange={(e) => setStudioPreset(e.target.value as StudioPreset)}
            >
              <option value="cinematic">Cinematic Cool</option>
              <option value="warm">Golden Warm</option>
              <option value="cool">Nordic Cool</option>
              <option value="noir">High-Contrast Noir</option>
              <option value="vintage">Vintage Fade</option>
              <option value="vivid">Vivid Boost</option>
            </BrutalSelect>
          )}

          {(effect === 'image-color-blindness' || effect === 'color-blindness-simulator') && (
            <BrutalSelect
              label="Color vision deficiency"
              value={cvdMode}
              onChange={(e) => setCvdMode(e.target.value as CvdMode)}
            >
              <option value="deuteranopia">Deuteranopia (Red-Green, no M-cone)</option>
              <option value="protanopia">Protanopia (Red-Green, no L-cone)</option>
              <option value="tritanopia">Tritanopia (Blue-Yellow, no S-cone)</option>
              <option value="achromatopsia">Achromatopsia (Monochromacy)</option>
              <option value="deuteranomaly">Deuteranomaly (Mild Green)</option>
              <option value="protanomaly">Protanomaly (Mild Red)</option>
            </BrutalSelect>
          )}

          {effect !== 'threshold-image' &&
            effect !== 'gamma-correction' &&
            effect !== 'blur-image' &&
            effect !== 'pixel-art-maker' && (
              <BrutalSlider
                label="Intensity"
                value={intensity}
                min={0}
                max={100}
                defaultValue={100}
                unit="%"
                onChange={setIntensity}
              />
            )}

          {effect === 'duotone-generator' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Shadows</span>
                <input
                  type="color"
                  value={duotoneDark}
                  onChange={(e) => setDuotoneDark(e.target.value)}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] p-1"
                />
              </label>
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Highlights</span>
                <input
                  type="color"
                  value={duotoneLight}
                  onChange={(e) => setDuotoneLight(e.target.value)}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] p-1"
                />
              </label>
            </div>
          )}

          {effect === 'colorize-image' && (
            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[var(--ink-2)]">Tint Color</span>
              <input
                type="color"
                value={colorizeHex}
                onChange={(e) => setColorizeHex(e.target.value)}
                className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] p-1"
              />
            </label>
          )}

          {(effect === 'posterize-image' || effect === 'pixel-art-maker') && (
            <BrutalSlider
              label="Color levels"
              value={levels}
              min={2}
              max={32}
              defaultValue={5}
              onChange={setLevels}
            />
          )}

          {(effect === 'threshold-image' || effect === 'solarize-image') && (
            <BrutalSlider
              label="Threshold"
              value={threshold}
              min={10}
              max={245}
              defaultValue={128}
              onChange={setThreshold}
            />
          )}

          {(effect === 'threshold-image' || effect === 'edge-detection') && (
            <BrutalToggle
              label="Invert output"
              checked={invertThreshold}
              onChange={setInvertThreshold}
            />
          )}

          {(effect === 'halftone-generator' || effect === 'pixel-art-maker') && (
            <BrutalSlider
              label={effect === 'halftone-generator' ? 'Dot spacing' : 'Pixel size'}
              value={blockSize}
              min={4}
              max={48}
              defaultValue={10}
              unit="px"
              onChange={setBlockSize}
            />
          )}

          {effect === 'hue-shift' && (
            <BrutalSlider
              label="Hue angle"
              value={hueDegrees}
              min={-180}
              max={180}
              defaultValue={90}
              unit="°"
              onChange={setHueDegrees}
            />
          )}

          {effect === 'gamma-correction' && (
            <BrutalSlider
              label="Gamma"
              value={gamma}
              min={0.2}
              max={3.0}
              step={0.05}
              defaultValue={1.4}
              onChange={setGamma}
            />
          )}

          {(effect === 'blur-image' || effect === 'photo-to-sketch') && (
            <BrutalSlider
              label="Blur radius"
              value={radius}
              min={1}
              max={30}
              defaultValue={6}
              unit="px"
              onChange={setRadius}
            />
          )}
        </div>

        <div className="brutal-card p-3.5 space-y-3">
          <BrutalToggle
            label="Split Before / After"
            checked={splitCompare}
            onChange={(v) => {
              setSplitCompare(v);
              if (v) setShowOriginal(false);
            }}
          />
          {splitCompare && (
            <BrutalSlider
              label="Split position"
              value={splitPos}
              min={0}
              max={100}
              defaultValue={50}
              unit="%"
              onChange={setSplitPos}
            />
          )}

          <BrutalSelect
            label="Export format"
            value={exportMime}
            onChange={(e) =>
              setExportMime(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')
            }
          >
            <option value="image/png">PNG (Lossless)</option>
            <option value="image/jpeg">JPEG</option>
            <option value="image/webp">WebP</option>
          </BrutalSelect>

          <div className="flex flex-wrap gap-2">
            <BrutalButton size="sm" variant="primary" onClick={() => void handleDownload()}>
              <Download className="h-3.5 w-3.5" />
              Download
            </BrutalButton>
            <BrutalButton size="sm" onClick={() => void handleCopy()}>
              <Copy className="h-3.5 w-3.5" />
              Copy
            </BrutalButton>
          </div>
        </div>
      </div>

      {/* Preview */}
      <div className="space-y-3 lg:col-span-8">
        <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="font-mono text-xs font-bold text-[var(--ink-2)]">
            {fileName} · {dims.w} × {dims.h}px
          </span>
          <div className="flex flex-wrap gap-2">
            <BrutalButton
              size="sm"
              variant={showOriginal ? 'accent' : 'default'}
              onMouseDown={() => setShowOriginal(true)}
              onMouseUp={() => setShowOriginal(false)}
              onMouseLeave={() => setShowOriginal(false)}
              onClick={() => setShowOriginal((v) => !v)}
            >
              <Eye className="h-3.5 w-3.5" />
              {showOriginal ? 'Viewing Original' : 'Before / After'}
            </BrutalButton>
            <BrutalButton
              size="sm"
              onClick={() => {
                setIntensity(100);
                setThreshold(128);
                setGamma(1.4);
                setHueDegrees(90);
                setRadius(6);
                setLevels(5);
                setBlockSize(10);
                setInvertThreshold(false);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </BrutalButton>
            <label className="brutal-btn px-2.5 py-1 text-xs cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              New image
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
        </div>

        <div className="brutal-card checker-bg flex min-h-[420px] items-center justify-center overflow-hidden p-4">
          <canvas
            ref={displayCanvasRef}
            className="max-h-[600px] max-w-full rounded-[var(--r)] shadow-[var(--sh)]"
            style={{ width: 'auto', height: 'auto', objectFit: 'contain' }}
          />
        </div>
      </div>
    </div>
  );
};

export default ImageEffectsEngine;
