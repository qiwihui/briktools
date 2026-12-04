import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  CopyButton,
  DownloadButton,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';

type GradMode =
  | 'gradient-generator'
  | 'background-generator'
  | 'mesh-gradient-generator'
  | 'pattern-generator'
  | 'noise-texture-generator'
  | 'css-pattern-generator';

type GradientKind = 'linear' | 'radial' | 'conic';

interface ColorStop {
  id: string;
  color: string;
  pos: number; // 0..100
}

interface GradientPreset {
  name: 'Dusk' | 'Ocean' | 'Ember' | 'Mint' | 'Slate' | 'Aurora';
  kind: GradientKind;
  angle: number;
  stops: { color: string; pos: number }[];
}

const GRADIENT_PRESETS: GradientPreset[] = [
  {
    name: 'Dusk',
    kind: 'linear',
    angle: 135,
    stops: [
      { color: '#2B1B4D', pos: 0 },
      { color: '#B84A62', pos: 52 },
      { color: '#F59F76', pos: 100 },
    ],
  },
  {
    name: 'Ocean',
    kind: 'linear',
    angle: 135,
    stops: [
      { color: '#0F2B46', pos: 0 },
      { color: '#1E6F9F', pos: 50 },
      { color: '#6AD2DF', pos: 100 },
    ],
  },
  {
    name: 'Ember',
    kind: 'linear',
    angle: 120,
    stops: [
      { color: '#38120F', pos: 0 },
      { color: '#D43F24', pos: 50 },
      { color: '#F7C252', pos: 100 },
    ],
  },
  {
    name: 'Mint',
    kind: 'linear',
    angle: 135,
    stops: [
      { color: '#0E4D3D', pos: 0 },
      { color: '#39B58C', pos: 55 },
      { color: '#C9F07A', pos: 100 },
    ],
  },
  {
    name: 'Slate',
    kind: 'linear',
    angle: 150,
    stops: [
      { color: '#1B1D24', pos: 0 },
      { color: '#3E4756', pos: 52 },
      { color: '#9BA6B8', pos: 100 },
    ],
  },
  {
    name: 'Aurora',
    kind: 'linear',
    angle: 130,
    stops: [
      { color: '#1B1F4B', pos: 0 },
      { color: '#3B82F6', pos: 38 },
      { color: '#2DD4BF', pos: 72 },
      { color: '#C084FC', pos: 100 },
    ],
  },
];

interface MeshBlob {
  id: string;
  color: string;
  x: number;
  y: number;
  radius: number;
  opacity: number;
}

const MESH_PRESETS: { name: string; base: string; blobs: Omit<MeshBlob, 'id'>[] }[] = [
  {
    name: 'Candy Pop',
    base: '#1E1B4B',
    blobs: [
      { color: '#EC4899', x: 18, y: 22, radius: 62, opacity: 90 },
      { color: '#6366F1', x: 78, y: 20, radius: 58, opacity: 90 },
      { color: '#22D3EE', x: 72, y: 78, radius: 64, opacity: 85 },
      { color: '#F59E0B', x: 24, y: 80, radius: 54, opacity: 85 },
    ],
  },
  {
    name: 'Warm Cream',
    base: '#F8F5EE',
    blobs: [
      { color: '#FA9387', x: 15, y: 25, radius: 60, opacity: 80 },
      { color: '#FADD7C', x: 82, y: 20, radius: 55, opacity: 85 },
      { color: '#8BE4B6', x: 78, y: 82, radius: 60, opacity: 75 },
      { color: '#8196F5', x: 20, y: 80, radius: 58, opacity: 70 },
    ],
  },
  {
    name: 'Cyber Neon',
    base: '#090D16',
    blobs: [
      { color: '#00F5D4', x: 15, y: 18, radius: 55, opacity: 75 },
      { color: '#7B2CBF', x: 52, y: 48, radius: 65, opacity: 85 },
      { color: '#F72585', x: 85, y: 25, radius: 55, opacity: 80 },
      { color: '#4361EE', x: 75, y: 85, radius: 60, opacity: 80 },
      { color: '#4CC9F0', x: 20, y: 82, radius: 50, opacity: 70 },
    ],
  },
];

type SvgPatternKind =
  | 'dots'
  | 'grid'
  | 'stripes'
  | 'checkerboard'
  | 'triangles'
  | 'hexagons'
  | 'waves';

type CssPatternKind =
  | 'polka'
  | 'blueprint'
  | 'stripes'
  | 'gingham'
  | 'isometric'
  | 'zigzag';

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function hexToRgba(hex: string, opacityPct: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = clamp(opacityPct / 100, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(2))})`;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

function resolveMode(tool: ToolEngineProps['tool']): GradMode {
  const m = String(tool.preset?.mode ?? tool.slug ?? 'gradient-generator');
  if (
    m === 'gradient-generator' ||
    m === 'background-generator' ||
    m === 'mesh-gradient-generator' ||
    m === 'pattern-generator' ||
    m === 'noise-texture-generator' ||
    m === 'css-pattern-generator'
  ) {
    return m;
  }
  return 'gradient-generator';
}

function buildSvgPatternTile(
  kind: SvgPatternKind,
  fg: string,
  bg: string,
  scale: number,
  strokeSize: number,
  rotation: number,
  opacityPct: number
): { svg: string; tileW: number; tileH: number } {
  const s = clamp(scale, 12, 200);
  const st = clamp(strokeSize, 1, Math.max(2, s / 2));
  const op = clamp(opacityPct / 100, 0.05, 1);
  let tileW = s;
  let tileH = s;
  let content = '';

  if (kind === 'dots') {
    const r = clamp(st, 1, s * 0.42);
    content = `<circle cx="${s / 2}" cy="${s / 2}" r="${r}" fill="${fg}" fill-opacity="${op}"/>`;
  } else if (kind === 'grid') {
    content = `<path d="M ${s} 0 L 0 0 0 ${s}" fill="none" stroke="${fg}" stroke-width="${st}" stroke-opacity="${op}"/>`;
  } else if (kind === 'stripes') {
    content = `<path d="M 0 ${s} L ${s} 0 M ${-s / 4} ${s / 4} L ${s / 4} ${-s / 4} M ${(3 * s) / 4} ${(5 * s) / 4} L ${(5 * s) / 4} ${(3 * s) / 4}" stroke="${fg}" stroke-width="${st}" stroke-opacity="${op}"/>`;
  } else if (kind === 'checkerboard') {
    const h = s / 2;
    content = `<rect x="0" y="0" width="${h}" height="${h}" fill="${fg}" fill-opacity="${op}"/><rect x="${h}" y="${h}" width="${h}" height="${h}" fill="${fg}" fill-opacity="${op}"/>`;
  } else if (kind === 'triangles') {
    tileH = Math.round(s * 0.866);
    content = `<polygon points="${s / 2},0 ${s},${tileH} 0,${tileH}" fill="none" stroke="${fg}" stroke-width="${st}" stroke-opacity="${op}"/>`;
  } else if (kind === 'hexagons') {
    tileW = s;
    tileH = Math.round(s * 1.732);
    const w2 = tileW / 2;
    const q = tileH / 4;
    content = `<path d="M ${w2} 0 L ${tileW} ${q} L ${tileW} ${3 * q} L ${w2} ${tileH} L 0 ${3 * q} L 0 ${q} Z" fill="none" stroke="${fg}" stroke-width="${st}" stroke-opacity="${op}"/>`;
  } else {
    // waves
    tileH = Math.max(16, Math.round(s * 0.6));
    const mid = tileH / 2;
    content = `<path d="M 0 ${mid} Q ${s / 4} 0, ${s / 2} ${mid} T ${s} ${mid}" fill="none" stroke="${fg}" stroke-width="${st}" stroke-opacity="${op}"/>`;
  }

  const transform =
    rotation !== 0 ? ` patternTransform="rotate(${rotation})"` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="${tileH}" viewBox="0 0 ${tileW} ${tileH}">
  <rect width="100%" height="100%" fill="${bg}"/>
  <defs>
    <pattern id="p" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse"${transform}>
      ${content}
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#p)"/>
</svg>`;
  return { svg, tileW, tileH };
}

const GradientBackgroundEngine: React.FC<ToolEngineProps> = ({ tool, onStatusChange }) => {
  const { showToast } = useApp();
  const [mode, setMode] = useState<GradMode>(() => resolveMode(tool));

  useEffect(() => {
    setMode(resolveMode(tool));
  }, [tool.slug, tool.preset]);

  // --- 1. Gradient Generator State ---
  const [gradKind, setGradKind] = useState<GradientKind>('linear');
  const [gradAngle, setGradAngle] = useState<number>(135);
  const [gradPosX, setGradPosX] = useState<number>(50);
  const [gradPosY, setGradPosY] = useState<number>(50);
  const [stops, setStops] = useState<ColorStop[]>([
    { id: 'st-1', color: '#2B1B4D', pos: 0 },
    { id: 'st-2', color: '#B84A62', pos: 52 },
    { id: 'st-3', color: '#F59F76', pos: 100 },
  ]);
  const [exportW, setExportW] = useState<number>(1920);
  const [exportH, setExportH] = useState<number>(1080);

  // --- 2. Layered Background Generator State ---
  const [bgAngle, setBgAngle] = useState<number>(135);
  const [bgCol1, setBgCol1] = useState<string>('#111827');
  const [bgCol2, setBgCol2] = useState<string>('#1E293B');
  const [glowColor, setGlowColor] = useState<string>('#3554F5');
  const [glowX, setGlowX] = useState<number>(75);
  const [glowY, setGlowY] = useState<number>(22);
  const [glowRadius, setGlowRadius] = useState<number>(60);
  const [glowOpacity, setGlowOpacity] = useState<number>(55);
  const [bgOverlay, setBgOverlay] = useState<'none' | 'grid' | 'dots' | 'diagonal'>('grid');
  const [bgOverlaySize, setBgOverlaySize] = useState<number>(32);
  const [bgOverlayOpacity, setBgOverlayOpacity] = useState<number>(12);
  const [bgOverlayColor, setBgOverlayColor] = useState<string>('#FFFFFF');

  // --- 3. Mesh Gradient State ---
  const [meshBase, setMeshBase] = useState<string>('#1E1B4B');
  const [meshBlobs, setMeshBlobs] = useState<MeshBlob[]>(() =>
    MESH_PRESETS[0].blobs.map((b, i) => ({ ...b, id: `mb-${i}` }))
  );

  // --- 4. SVG Pattern Generator State ---
  const [patKind, setPatKind] = useState<SvgPatternKind>('dots');
  const [patFg, setPatFg] = useState<string>('#2B2A27');
  const [patBg, setPatBg] = useState<string>('#F8F5EE');
  const [patScale, setPatScale] = useState<number>(32);
  const [patStroke, setPatStroke] = useState<number>(4);
  const [patRotation, setPatRotation] = useState<number>(0);
  const [patOpacity, setPatOpacity] = useState<number>(85);

  // --- 5. Noise Texture State ---
  const [noiseIntensity, setNoiseIntensity] = useState<number>(36);
  const [noiseGrain, setNoiseGrain] = useState<number>(2);
  const [noiseMonochrome, setNoiseMonochrome] = useState<boolean>(true);
  const [noiseOpacity, setNoiseOpacity] = useState<number>(65);
  const [noiseBgColor, setNoiseBgColor] = useState<string>('#3554F5');
  const [noiseSeed, setNoiseSeed] = useState<number>(1);
  const [noiseDataUri, setNoiseDataUri] = useState<string>('');
  const noiseCanvasRef = useRef<HTMLCanvasElement>(null);

  // --- 6. CSS Pattern Generator State ---
  const [cssPatKind, setCssPatKind] = useState<CssPatternKind>('polka');
  const [cssPatC1, setCssPatC1] = useState<string>('#3554F5');
  const [cssPatC2, setCssPatC2] = useState<string>('#F8F5EE');
  const [cssPatSize, setCssPatSize] = useState<number>(28);
  const [cssPatAngle, setCssPatAngle] = useState<number>(45);

  // --- Gradient CSS & Export ---
  const sortedStops = useMemo(() => [...stops].sort((a, b) => a.pos - b.pos), [stops]);
  const gradientCssValue = useMemo(() => {
    const stopStr = sortedStops.map((s) => `${s.color} ${s.pos}%`).join(', ');
    if (gradKind === 'linear') return `linear-gradient(${gradAngle}deg, ${stopStr})`;
    if (gradKind === 'radial') return `radial-gradient(circle at ${gradPosX}% ${gradPosY}%, ${stopStr})`;
    return `conic-gradient(from ${gradAngle}deg at ${gradPosX}% ${gradPosY}%, ${stopStr})`;
  }, [gradKind, gradAngle, gradPosX, gradPosY, sortedStops]);

  const gradientCssSnippet = `background: ${gradientCssValue};`;

  const renderGradientPngBlob = useCallback(async (): Promise<Blob | null> => {
    const w = clamp(Math.round(exportW) || 1920, 16, 8192);
    const h = clamp(Math.round(exportH) || 1080, 16, 8192);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (gradKind === 'linear') {
      const rad = (gradAngle * Math.PI) / 180;
      const dx = Math.sin(rad);
      const dy = -Math.cos(rad);
      const halfLen = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
      const cx = w / 2;
      const cy = h / 2;
      const grad = ctx.createLinearGradient(
        cx - dx * halfLen,
        cy - dy * halfLen,
        cx + dx * halfLen,
        cy + dy * halfLen
      );
      sortedStops.forEach((s) => grad.addColorStop(clamp(s.pos / 100, 0, 1), s.color));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else if (gradKind === 'radial') {
      const cx = (gradPosX / 100) * w;
      const cy = (gradPosY / 100) * h;
      const r = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy));
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
      sortedStops.forEach((s) => grad.addColorStop(clamp(s.pos / 100, 0, 1), s.color));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    } else {
      const cx = (gradPosX / 100) * w;
      const cy = (gradPosY / 100) * h;
      if (typeof ctx.createConicGradient === 'function') {
        const grad = ctx.createConicGradient(((gradAngle - 90) * Math.PI) / 180, cx, cy);
        sortedStops.forEach((s) => grad.addColorStop(clamp(s.pos / 100, 0, 1), s.color));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = sortedStops[0]?.color ?? '#000000';
        ctx.fillRect(0, 0, w, h);
      }
    }

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }, [exportW, exportH, gradKind, gradAngle, gradPosX, gradPosY, sortedStops]);

  // --- Layered Background CSS & PNG ---
  const bgLayers = useMemo(() => {
    const glow = `radial-gradient(circle at ${glowX}% ${glowY}%, ${hexToRgba(
      glowColor,
      glowOpacity
    )} 0%, transparent ${glowRadius}%)`;
    const base = `linear-gradient(${bgAngle}deg, ${bgCol1} 0%, ${bgCol2} 100%)`;
    const ovCol = hexToRgba(bgOverlayColor, bgOverlayOpacity);

    const images: string[] = [];
    const sizes: string[] = [];
    if (bgOverlay === 'grid') {
      images.push(
        `linear-gradient(${ovCol} 1px, transparent 1px)`,
        `linear-gradient(90deg, ${ovCol} 1px, transparent 1px)`
      );
      sizes.push(`${bgOverlaySize}px ${bgOverlaySize}px`, `${bgOverlaySize}px ${bgOverlaySize}px`);
    } else if (bgOverlay === 'dots') {
      images.push(`radial-gradient(${ovCol} 1.5px, transparent 1.5px)`);
      sizes.push(`${bgOverlaySize}px ${bgOverlaySize}px`);
    } else if (bgOverlay === 'diagonal') {
      images.push(
        `repeating-linear-gradient(45deg, ${ovCol} 0, ${ovCol} 1px, transparent 1px, transparent ${bgOverlaySize}px)`
      );
      sizes.push('auto');
    }

    images.push(glow, base);
    sizes.push('100% 100%', '100% 100%');
    return {
      backgroundImage: images.join(', '),
      backgroundSize: sizes.join(', '),
    };
  }, [
    bgAngle,
    bgCol1,
    bgCol2,
    glowColor,
    glowX,
    glowY,
    glowRadius,
    glowOpacity,
    bgOverlay,
    bgOverlaySize,
    bgOverlayOpacity,
    bgOverlayColor,
  ]);

  const bgCssCode = `background-color: ${bgCol1};\nbackground-image: ${bgLayers.backgroundImage};\nbackground-size: ${bgLayers.backgroundSize};`;

  const renderLayeredBgPng = useCallback(async (): Promise<Blob | null> => {
    const w = 1920;
    const h = 1080;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const rad = (bgAngle * Math.PI) / 180;
    const dx = Math.sin(rad);
    const dy = -Math.cos(rad);
    const halfLen = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
    const baseGrad = ctx.createLinearGradient(
      w / 2 - dx * halfLen,
      h / 2 - dy * halfLen,
      w / 2 + dx * halfLen,
      h / 2 + dy * halfLen
    );
    baseGrad.addColorStop(0, bgCol1);
    baseGrad.addColorStop(1, bgCol2);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    const gx = (glowX / 100) * w;
    const gy = (glowY / 100) * h;
    const gr = (glowRadius / 100) * Math.max(w, h);
    const gGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(1, gr));
    gGrad.addColorStop(0, hexToRgba(glowColor, glowOpacity));
    gGrad.addColorStop(1, hexToRgba(glowColor, 0));
    ctx.fillStyle = gGrad;
    ctx.fillRect(0, 0, w, h);

    if (bgOverlay !== 'none') {
      ctx.strokeStyle = hexToRgba(bgOverlayColor, bgOverlayOpacity);
      ctx.fillStyle = hexToRgba(bgOverlayColor, bgOverlayOpacity);
      const step = Math.max(8, bgOverlaySize);
      if (bgOverlay === 'grid') {
        ctx.lineWidth = 1;
        for (let x = 0; x <= w; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 0; y <= h; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
      } else if (bgOverlay === 'dots') {
        for (let x = 0; x <= w; x += step) {
          for (let y = 0; y <= h; y += step) {
            ctx.beginPath();
            ctx.arc(x, y, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (bgOverlay === 'diagonal') {
        ctx.lineWidth = 1;
        for (let x = -h; x <= w + h; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + h, h);
          ctx.stroke();
        }
      }
    }

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }, [
    bgAngle,
    bgCol1,
    bgCol2,
    glowColor,
    glowX,
    glowY,
    glowRadius,
    glowOpacity,
    bgOverlay,
    bgOverlaySize,
    bgOverlayOpacity,
    bgOverlayColor,
  ]);

  // --- Mesh Gradient CSS & PNG ---
  const meshBackgroundImage = useMemo(
    () =>
      meshBlobs
        .map(
          (b) =>
            `radial-gradient(at ${b.x}% ${b.y}%, ${hexToRgba(b.color, b.opacity)} 0px, transparent ${b.radius}%)`
        )
        .join(',\n  '),
    [meshBlobs]
  );
  const meshCssCode = `background-color: ${meshBase};\nbackground-image:\n  ${meshBackgroundImage};`;

  const renderMeshPng = useCallback(async (): Promise<Blob | null> => {
    const w = 1600;
    const h = 1000;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = meshBase;
    ctx.fillRect(0, 0, w, h);

    // Draw back-to-front so CSS first-layer-on-top matches canvas
    for (let i = meshBlobs.length - 1; i >= 0; i--) {
      const b = meshBlobs[i];
      const cx = (b.x / 100) * w;
      const cy = (b.y / 100) * h;
      const r = (b.radius / 100) * Math.max(w, h);
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
      grad.addColorStop(0, hexToRgba(b.color, b.opacity));
      grad.addColorStop(1, hexToRgba(b.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  }, [meshBase, meshBlobs]);

  // --- SVG Pattern ---
  const svgPatternData = useMemo(
    () => buildSvgPatternTile(patKind, patFg, patBg, patScale, patStroke, patRotation, patOpacity),
    [patKind, patFg, patBg, patScale, patStroke, patRotation, patOpacity]
  );
  const svgPatternDataUri = useMemo(
    () => `url("data:image/svg+xml,${encodeURIComponent(svgPatternData.svg.replace(/\n\s+/g, ' '))}")`,
    [svgPatternData.svg]
  );
  const svgPatternCss = `background-color: ${patBg};\nbackground-image: ${svgPatternDataUri};`;

  const renderPatternPng = useCallback(async (): Promise<Blob | null> => {
    const svgBlob = new Blob([svgPatternData.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('SVG tile render failed'));
        el.src = url;
      });
      const size = 1024;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const pattern = ctx.createPattern(img, 'repeat');
      if (pattern) {
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, size, size);
      }
      return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
    } finally {
      URL.revokeObjectURL(url);
    }
  }, [svgPatternData.svg]);

  // --- Noise Texture ---
  useEffect(() => {
    if (mode !== 'noise-texture-generator') return;
    const canvas = noiseCanvasRef.current;
    if (!canvas) return;
    const size = 256;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    let s = (noiseSeed * 1664525 + 1013904223) >>> 0;
    const rand = () => {
      s = (1664525 * s + 1013904223) >>> 0;
      return s / 4294967296;
    };

    const g = clamp(Math.round(noiseGrain), 1, 8);
    const alphaVal = Math.round((noiseOpacity / 100) * 255);
    const spread = (noiseIntensity / 100) * 255;

    for (let y = 0; y < size; y += g) {
      for (let x = 0; x < size; x += g) {
        const baseR = clamp(128 + (rand() - 0.5) * spread * 2, 0, 255);
        const baseG = noiseMonochrome ? baseR : clamp(128 + (rand() - 0.5) * spread * 2, 0, 255);
        const baseB = noiseMonochrome ? baseR : clamp(128 + (rand() - 0.5) * spread * 2, 0, 255);

        for (let dy = 0; dy < g && y + dy < size; dy++) {
          for (let dx = 0; dx < g && x + dx < size; dx++) {
            const idx = ((y + dy) * size + (x + dx)) * 4;
            data[idx] = baseR;
            data[idx + 1] = baseG;
            data[idx + 2] = baseB;
            data[idx + 3] = alphaVal;
          }
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);
    setNoiseDataUri(canvas.toDataURL('image/png'));
  }, [mode, noiseIntensity, noiseGrain, noiseMonochrome, noiseOpacity, noiseSeed]);

  const noiseCssCode = `background-color: ${noiseBgColor};\nbackground-image: url("${noiseDataUri}");\nbackground-repeat: repeat;`;

  // --- CSS Pattern ---
  const cssPatternStyles = useMemo((): React.CSSProperties => {
    const s = cssPatSize;
    const c1 = cssPatC1;
    const c2 = cssPatC2;
    if (cssPatKind === 'polka') {
      return {
        backgroundColor: c2,
        backgroundImage: `radial-gradient(${c1} 22%, transparent 23%), radial-gradient(${c1} 22%, transparent 23%)`,
        backgroundSize: `${s}px ${s}px`,
        backgroundPosition: `0 0, ${s / 2}px ${s / 2}px`,
      };
    }
    if (cssPatKind === 'blueprint') {
      return {
        backgroundColor: c2,
        backgroundImage: `linear-gradient(${c1} 1.5px, transparent 1.5px), linear-gradient(90deg, ${c1} 1.5px, transparent 1.5px), linear-gradient(${hexToRgba(c1, 40)} 1px, transparent 1px), linear-gradient(90deg, ${hexToRgba(c1, 40)} 1px, transparent 1px)`,
        backgroundSize: `${s * 4}px ${s * 4}px, ${s * 4}px ${s * 4}px, ${s}px ${s}px, ${s}px ${s}px`,
      };
    }
    if (cssPatKind === 'stripes') {
      return {
        backgroundColor: c2,
        backgroundImage: `repeating-linear-gradient(${cssPatAngle}deg, ${c1} 0, ${c1} ${Math.max(2, Math.round(s / 4))}px, transparent ${Math.max(2, Math.round(s / 4))}px, transparent ${s}px)`,
      };
    }
    if (cssPatKind === 'gingham') {
      return {
        backgroundColor: c2,
        backgroundImage: `linear-gradient(90deg, ${hexToRgba(c1, 45)} 50%, transparent 50%), linear-gradient(${hexToRgba(c1, 45)} 50%, transparent 50%)`,
        backgroundSize: `${s}px ${s}px`,
      };
    }
    if (cssPatKind === 'isometric') {
      const h = Math.round(s * 1.732);
      return {
        backgroundColor: c2,
        backgroundImage: `linear-gradient(30deg, ${c1} 12%, transparent 12.5%, transparent 87%, ${c1} 87.5%, ${c1}), linear-gradient(150deg, ${c1} 12%, transparent 12.5%, transparent 87%, ${c1} 87.5%, ${c1}), linear-gradient(30deg, ${c1} 12%, transparent 12.5%, transparent 87%, ${c1} 87.5%, ${c1}), linear-gradient(150deg, ${c1} 12%, transparent 12.5%, transparent 87%, ${c1} 87.5%, ${c1}), linear-gradient(60deg, ${hexToRgba(c1, 50)} 25%, transparent 25.5%, transparent 75%, ${hexToRgba(c1, 50)} 75%, ${hexToRgba(c1, 50)}), linear-gradient(60deg, ${hexToRgba(c1, 50)} 25%, transparent 25.5%, transparent 75%, ${hexToRgba(c1, 50)} 75%, ${hexToRgba(c1, 50)})`,
        backgroundSize: `${s}px ${h}px`,
        backgroundPosition: `0 0, 0 0, ${s / 2}px ${h / 2}px, ${s / 2}px ${h / 2}px, 0 0, ${s / 2}px ${h / 2}px`,
      };
    }
    // zigzag
    return {
      backgroundColor: c2,
      backgroundImage: `linear-gradient(135deg, ${c1} 25%, transparent 25%), linear-gradient(225deg, ${c1} 25%, transparent 25%), linear-gradient(45deg, ${c1} 25%, transparent 25%), linear-gradient(315deg, ${c1} 25%, ${c2} 25%)`,
      backgroundPosition: `${s / 2}px 0, ${s / 2}px 0, 0 0, 0 0`,
      backgroundSize: `${s}px ${s}px`,
    };
  }, [cssPatKind, cssPatC1, cssPatC2, cssPatSize, cssPatAngle]);

  const cssPatternCode = useMemo(() => {
    const lines = [`background-color: ${cssPatternStyles.backgroundColor};`];
    if (cssPatternStyles.backgroundImage) {
      lines.push(`background-image: ${cssPatternStyles.backgroundImage};`);
    }
    if (cssPatternStyles.backgroundSize) {
      lines.push(`background-size: ${cssPatternStyles.backgroundSize};`);
    }
    if (cssPatternStyles.backgroundPosition) {
      lines.push(`background-position: ${cssPatternStyles.backgroundPosition};`);
    }
    return lines.join('\n');
  }, [cssPatternStyles]);

  // Status updates
  useEffect(() => {
    if (mode === 'gradient-generator') {
      onStatusChange?.(`${gradKind} · ${stops.length} stops · PNG ${exportW}×${exportH}`);
    } else if (mode === 'mesh-gradient-generator') {
      onStatusChange?.(`${meshBlobs.length} mesh blobs`);
    } else if (mode === 'pattern-generator') {
      onStatusChange?.(`SVG ${patKind} · ${svgPatternData.tileW}×${svgPatternData.tileH}px`);
    } else if (mode === 'noise-texture-generator') {
      onStatusChange?.(`256×256 tileable noise · intensity ${noiseIntensity}%`);
    } else if (mode === 'css-pattern-generator') {
      onStatusChange?.(`CSS ${cssPatKind} · ${cssPatSize}px`);
    } else {
      onStatusChange?.(`Layered background · ${bgOverlay} overlay`);
    }
  }, [
    mode,
    gradKind,
    stops.length,
    exportW,
    exportH,
    meshBlobs.length,
    patKind,
    svgPatternData,
    noiseIntensity,
    cssPatKind,
    cssPatSize,
    bgOverlay,
    onStatusChange,
  ]);

  return (
    <div className="space-y-5">
      <BrutalTabs
        tabs={[
          { id: 'gradient-generator', label: 'Gradient' },
          { id: 'background-generator', label: 'Background' },
          { id: 'mesh-gradient-generator', label: 'Mesh Gradient' },
          { id: 'pattern-generator', label: 'SVG Pattern' },
          { id: 'noise-texture-generator', label: 'Noise Texture' },
          { id: 'css-pattern-generator', label: 'CSS Pattern' },
        ]}
        active={mode}
        onChange={(id) => setMode(id as GradMode)}
      />

      {mode === 'gradient-generator' && (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div>
              <div className="mb-2 mono-label text-[var(--ink-2)]">Presets</div>
              <div className="grid grid-cols-3 gap-2">
                {GRADIENT_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      setGradKind(preset.kind);
                      setGradAngle(preset.angle);
                      setStops(
                        preset.stops.map((s, idx) => ({
                          id: `p-${preset.name}-${idx}`,
                          color: s.color,
                          pos: s.pos,
                        }))
                      );
                    }}
                    className="cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] p-1.5 text-center transition-transform hover:-translate-y-0.5"
                  >
                    <div
                      className="mb-1 h-7 w-full rounded-[var(--r-sm)] border border-[var(--ink)]"
                      style={{
                        background: `linear-gradient(${preset.angle}deg, ${preset.stops
                          .map((s) => `${s.color} ${s.pos}%`)
                          .join(', ')})`,
                      }}
                    />
                    <span className="text-xs font-bold text-[var(--ink)]">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <BrutalSelect
              label="Gradient Type"
              value={gradKind}
              onChange={(e) => setGradKind(e.target.value as GradientKind)}
            >
              <option value="linear">Linear</option>
              <option value="radial">Radial</option>
              <option value="conic">Conic</option>
            </BrutalSelect>

            {(gradKind === 'linear' || gradKind === 'conic') && (
              <BrutalSlider
                label="Angle"
                value={gradAngle}
                min={0}
                max={360}
                defaultValue={135}
                unit="°"
                onChange={setGradAngle}
              />
            )}

            {(gradKind === 'radial' || gradKind === 'conic') && (
              <div className="grid grid-cols-2 gap-3">
                <BrutalSlider
                  label="Center X"
                  value={gradPosX}
                  min={0}
                  max={100}
                  defaultValue={50}
                  unit="%"
                  onChange={setGradPosX}
                />
                <BrutalSlider
                  label="Center Y"
                  value={gradPosY}
                  min={0}
                  max={100}
                  defaultValue={50}
                  unit="%"
                  onChange={setGradPosY}
                />
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[var(--ink-2)]">Color Stops</span>
                <div className="flex gap-1.5">
                  <BrutalButton
                    type="button"
                    size="sm"
                    onClick={() =>
                      setStops((prev) =>
                        prev.map((s, idx) => ({
                          ...s,
                          pos: 100 - prev[prev.length - 1 - idx].pos,
                          color: prev[prev.length - 1 - idx].color,
                        }))
                      )
                    }
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span>Reverse</span>
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    size="sm"
                    variant="accent"
                    onClick={() =>
                      setStops((prev) => [
                        ...prev,
                        { id: `st-${Date.now()}`, color: '#8196F5', pos: 50 },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </BrutalButton>
                </div>
              </div>

              <div className="space-y-2">
                {stops.map((stop, idx) => (
                  <div
                    key={stop.id}
                    className="flex items-center gap-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] p-2"
                  >
                    <input
                      type="color"
                      value={stop.color}
                      onChange={(e) =>
                        setStops((prev) =>
                          prev.map((s) =>
                            s.id === stop.id ? { ...s, color: e.target.value.toUpperCase() } : s
                          )
                        )
                      }
                      className="h-8 w-9 shrink-0 cursor-pointer rounded border border-[var(--ink)] bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={stop.color}
                      onChange={(e) =>
                        setStops((prev) =>
                          prev.map((s) => (s.id === stop.id ? { ...s, color: e.target.value } : s))
                        )
                      }
                      className="brutal-input w-24 font-mono text-xs"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={stop.pos}
                      onChange={(e) =>
                        setStops((prev) =>
                          prev.map((s) =>
                            s.id === stop.id ? { ...s, pos: Number(e.target.value) } : s
                          )
                        )
                      }
                      className="brutal-range flex-1"
                    />
                    <span className="w-9 text-right font-mono text-xs text-[var(--ink-2)]">
                      {stop.pos}%
                    </span>
                    <BrutalButton
                      type="button"
                      size="sm"
                      disabled={stops.length <= 2}
                      onClick={() =>
                        setStops((prev) => prev.filter((_, i) => i !== idx))
                      }
                      title="Remove stop"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </BrutalButton>
                  </div>
                ))}
              </div>
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div className="brutal-card checker-bg overflow-hidden">
              <div className="h-72 w-full" style={{ background: gradientCssValue }} />
            </div>

            <BrutalCard className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="mono-label text-[var(--ink-2)]">PNG Export (up to 8192×8192)</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    [1920, 1080],
                    [3840, 2160],
                    [4096, 4096],
                    [8192, 8192],
                  ].map(([w, h]) => (
                    <BrutalButton
                      key={`${w}x${h}`}
                      type="button"
                      size="sm"
                      variant={exportW === w && exportH === h ? 'primary' : 'default'}
                      onClick={() => {
                        setExportW(w);
                        setExportH(h);
                      }}
                    >
                      {w}×{h}
                    </BrutalButton>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:items-end">
                <BrutalInput
                  label="Width (16–8192)"
                  type="number"
                  min={16}
                  max={8192}
                  value={exportW}
                  onChange={(e) => setExportW(clamp(Number(e.target.value) || 16, 16, 8192))}
                />
                <BrutalInput
                  label="Height (16–8192)"
                  type="number"
                  min={16}
                  max={8192}
                  value={exportH}
                  onChange={(e) => setExportH(clamp(Number(e.target.value) || 16, 16, 8192))}
                />
                <DownloadButton
                  label={`Export PNG (${exportW}×${exportH})`}
                  size="md"
                  variant="primary"
                  filename={`gradient-${exportW}x${exportH}.png`}
                  getBlob={renderGradientPngBlob}
                />
              </div>
            </BrutalCard>

            <CodeOutput title="CSS" code={gradientCssSnippet} filename="gradient.css" />
          </div>
        </div>
      )}

      {mode === 'background-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="mono-label text-[var(--ink-2)]">Base Gradient</div>
            <BrutalSlider
              label="Base Angle"
              value={bgAngle}
              min={0}
              max={360}
              defaultValue={135}
              unit="°"
              onChange={setBgAngle}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Color A</span>
                <input
                  type="color"
                  value={bgCol1}
                  onChange={(e) => setBgCol1(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Color B</span>
                <input
                  type="color"
                  value={bgCol2}
                  onChange={(e) => setBgCol2(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>

            <div className="border-t border-[var(--line-soft)] pt-3 space-y-3">
              <div className="mono-label text-[var(--ink-2)]">Radial Spotlight Glow</div>
              <div className="flex items-end gap-2">
                <input
                  type="color"
                  value={glowColor}
                  onChange={(e) => setGlowColor(e.target.value.toUpperCase())}
                  className="h-9 w-11 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
                <div className="flex-1">
                  <BrutalSlider
                    label="Glow Opacity"
                    value={glowOpacity}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={setGlowOpacity}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <BrutalSlider label="X" value={glowX} min={0} max={100} unit="%" onChange={setGlowX} />
                <BrutalSlider label="Y" value={glowY} min={0} max={100} unit="%" onChange={setGlowY} />
              </div>
              <BrutalSlider
                label="Glow Radius"
                value={glowRadius}
                min={15}
                max={100}
                unit="%"
                onChange={setGlowRadius}
              />
            </div>

            <div className="border-t border-[var(--line-soft)] pt-3 space-y-3">
              <BrutalSelect
                label="Surface Overlay"
                value={bgOverlay}
                onChange={(e) =>
                  setBgOverlay(e.target.value as 'none' | 'grid' | 'dots' | 'diagonal')
                }
              >
                <option value="grid">Grid</option>
                <option value="dots">Dots</option>
                <option value="diagonal">Diagonal Lines</option>
                <option value="none">None</option>
              </BrutalSelect>
              {bgOverlay !== 'none' && (
                <>
                  <div className="flex items-end gap-2">
                    <input
                      type="color"
                      value={bgOverlayColor}
                      onChange={(e) => setBgOverlayColor(e.target.value.toUpperCase())}
                      className="h-9 w-11 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                    />
                    <div className="flex-1">
                      <BrutalSlider
                        label="Overlay Opacity"
                        value={bgOverlayOpacity}
                        min={2}
                        max={60}
                        unit="%"
                        onChange={setBgOverlayOpacity}
                      />
                    </div>
                  </div>
                  <BrutalSlider
                    label="Overlay Size"
                    value={bgOverlaySize}
                    min={12}
                    max={96}
                    unit="px"
                    onChange={setBgOverlaySize}
                  />
                </>
              )}
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card flex h-72 items-end p-6"
              style={{
                backgroundColor: bgCol1,
                backgroundImage: bgLayers.backgroundImage,
                backgroundSize: bgLayers.backgroundSize,
              }}
            >
              <div className="rounded-[var(--r)] border-[var(--bw)] border-white/25 bg-black/30 px-4 py-2 text-white backdrop-blur-sm">
                <div className="text-sm font-extrabold">Hero / Card Surface Preview</div>
                <div className="font-mono text-xs opacity-80">Layered gradient + glow + overlay</div>
              </div>
            </div>

            <div className="flex justify-end">
              <DownloadButton
                label="Download PNG (1920×1080)"
                size="md"
                filename="hero-background-1920x1080.png"
                getBlob={renderLayeredBgPng}
              />
            </div>

            <CodeOutput title="Layered Background CSS" code={bgCssCode} filename="background.css" />
          </div>
        </div>
      )}

      {mode === 'mesh-gradient-generator' && (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap gap-1.5">
              {MESH_PRESETS.map((p) => (
                <BrutalButton
                  key={p.name}
                  type="button"
                  size="sm"
                  onClick={() => {
                    setMeshBase(p.base);
                    setMeshBlobs(p.blobs.map((b, i) => ({ ...b, id: `mb-${p.name}-${i}` })));
                  }}
                >
                  {p.name}
                </BrutalButton>
              ))}
              <BrutalButton
                type="button"
                size="sm"
                variant="accent"
                onClick={() =>
                  setMeshBlobs((prev) =>
                    prev.map((b) => ({
                      ...b,
                      x: Math.round(10 + Math.random() * 80),
                      y: Math.round(10 + Math.random() * 80),
                      radius: Math.round(45 + Math.random() * 35),
                    }))
                  )
                }
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Randomize</span>
              </BrutalButton>
            </div>

            <div className="flex items-end gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Base</span>
                <input
                  type="color"
                  value={meshBase}
                  onChange={(e) => setMeshBase(e.target.value.toUpperCase())}
                  className="h-9 w-12 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <div className="flex-1">
                <BrutalInput
                  label="Base Hex"
                  value={meshBase}
                  onChange={(e) => setMeshBase(e.target.value)}
                />
              </div>
              <BrutalButton
                type="button"
                size="sm"
                disabled={meshBlobs.length >= 6}
                onClick={() =>
                  setMeshBlobs((prev) => [
                    ...prev,
                    {
                      id: `mb-${Date.now()}`,
                      color: '#C9F07A',
                      x: 50,
                      y: 50,
                      radius: 55,
                      opacity: 85,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Blob</span>
              </BrutalButton>
            </div>

            <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
              {meshBlobs.map((blob, idx) => (
                <div
                  key={blob.id}
                  className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={blob.color}
                        onChange={(e) =>
                          setMeshBlobs((prev) =>
                            prev.map((b) =>
                              b.id === blob.id
                                ? { ...b, color: e.target.value.toUpperCase() }
                                : b
                            )
                          )
                        }
                        className="h-7 w-8 cursor-pointer rounded border border-[var(--ink)]"
                      />
                      <span className="font-mono text-xs font-bold">
                        Blob #{idx + 1} · {blob.color}
                      </span>
                    </div>
                    <BrutalButton
                      type="button"
                      size="sm"
                      disabled={meshBlobs.length <= 4}
                      onClick={() =>
                        setMeshBlobs((prev) => prev.filter((b) => b.id !== blob.id))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </BrutalButton>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <BrutalSlider
                      label="X"
                      value={blob.x}
                      min={0}
                      max={100}
                      unit="%"
                      onChange={(x) =>
                        setMeshBlobs((prev) =>
                          prev.map((b) => (b.id === blob.id ? { ...b, x } : b))
                        )
                      }
                    />
                    <BrutalSlider
                      label="Y"
                      value={blob.y}
                      min={0}
                      max={100}
                      unit="%"
                      onChange={(y) =>
                        setMeshBlobs((prev) =>
                          prev.map((b) => (b.id === blob.id ? { ...b, y } : b))
                        )
                      }
                    />
                    <BrutalSlider
                      label="Radius"
                      value={blob.radius}
                      min={20}
                      max={95}
                      unit="%"
                      onChange={(radius) =>
                        setMeshBlobs((prev) =>
                          prev.map((b) => (b.id === blob.id ? { ...b, radius } : b))
                        )
                      }
                    />
                    <BrutalSlider
                      label="Opacity"
                      value={blob.opacity}
                      min={10}
                      max={100}
                      unit="%"
                      onChange={(opacity) =>
                        setMeshBlobs((prev) =>
                          prev.map((b) => (b.id === blob.id ? { ...b, opacity } : b))
                        )
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card h-80 w-full"
              style={{
                backgroundColor: meshBase,
                backgroundImage: meshBackgroundImage,
              }}
            />
            <div className="flex justify-end">
              <DownloadButton
                label="Download PNG (1600×1000)"
                size="md"
                filename="mesh-gradient.png"
                getBlob={renderMeshPng}
              />
            </div>
            <CodeOutput title="Mesh Gradient CSS" code={meshCssCode} filename="mesh-gradient.css" />
          </div>
        </div>
      )}

      {mode === 'pattern-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSelect
              label="Geometric Pattern"
              value={patKind}
              onChange={(e) => setPatKind(e.target.value as SvgPatternKind)}
            >
              <option value="dots">Dots</option>
              <option value="grid">Grid</option>
              <option value="stripes">Diagonal Stripes</option>
              <option value="checkerboard">Checkerboard</option>
              <option value="triangles">Triangles</option>
              <option value="hexagons">Hexagons</option>
              <option value="waves">Waves</option>
            </BrutalSelect>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Foreground</span>
                <input
                  type="color"
                  value={patFg}
                  onChange={(e) => setPatFg(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Background</span>
                <input
                  type="color"
                  value={patBg}
                  onChange={(e) => setPatBg(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>

            <BrutalSlider
              label="Tile Scale"
              value={patScale}
              min={12}
              max={120}
              unit="px"
              onChange={setPatScale}
            />
            <BrutalSlider
              label="Stroke / Dot Size"
              value={patStroke}
              min={1}
              max={24}
              unit="px"
              onChange={setPatStroke}
            />
            <BrutalSlider
              label="Rotation"
              value={patRotation}
              min={0}
              max={180}
              unit="°"
              onChange={setPatRotation}
            />
            <BrutalSlider
              label="Pattern Opacity"
              value={patOpacity}
              min={10}
              max={100}
              unit="%"
              onChange={setPatOpacity}
            />
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card h-72 w-full"
              style={{
                backgroundColor: patBg,
                backgroundImage: svgPatternDataUri,
                backgroundRepeat: 'repeat',
              }}
            />

            <div className="flex flex-wrap justify-end gap-2">
              <DownloadButton
                label="Download SVG"
                variant="default"
                filename={`pattern-${patKind}.svg`}
                getBlob={() => new Blob([svgPatternData.svg], { type: 'image/svg+xml;charset=utf-8' })}
              />
              <DownloadButton
                label="Download PNG (1024×1024)"
                filename={`pattern-${patKind}.png`}
                getBlob={renderPatternPng}
              />
            </div>

            <CodeOutput title="SVG Data-URI CSS" code={svgPatternCss} filename="svg-pattern.css" />
          </div>
        </div>
      )}

      {mode === 'noise-texture-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSlider
              label="Intensity"
              value={noiseIntensity}
              min={1}
              max={100}
              unit="%"
              onChange={setNoiseIntensity}
            />
            <BrutalSlider
              label="Grain Size"
              value={noiseGrain}
              min={1}
              max={8}
              unit="px"
              onChange={setNoiseGrain}
            />
            <BrutalSlider
              label="Opacity"
              value={noiseOpacity}
              min={5}
              max={100}
              unit="%"
              onChange={setNoiseOpacity}
            />
            <BrutalToggle
              label="Monochrome Grain"
              description="Disable for chromatic RGB noise"
              checked={noiseMonochrome}
              onChange={setNoiseMonochrome}
            />
            <div className="flex items-end gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Preview BG</span>
                <input
                  type="color"
                  value={noiseBgColor}
                  onChange={(e) => setNoiseBgColor(e.target.value.toUpperCase())}
                  className="h-9 w-12 cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <BrutalButton
                type="button"
                variant="accent"
                className="flex-1"
                onClick={() => setNoiseSeed((s) => s + 1)}
              >
                <RefreshCw className="h-4 w-4" />
                <span>Regenerate Grain</span>
              </BrutalButton>
            </div>
            <canvas ref={noiseCanvasRef} className="hidden" />
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card h-72 w-full"
              style={{
                backgroundColor: noiseBgColor,
                backgroundImage: noiseDataUri ? `url("${noiseDataUri}")` : undefined,
                backgroundRepeat: 'repeat',
              }}
            />

            <div className="flex flex-wrap justify-end gap-2">
              <CopyButton text={noiseCssCode} label="Copy CSS Data-URI" variant="accent" size="md" />
              <DownloadButton
                label="Download Tileable PNG"
                size="md"
                filename="noise-texture-256.png"
                getBlob={() =>
                  new Promise((resolve) => {
                    const c = noiseCanvasRef.current;
                    if (!c) return resolve(null);
                    c.toBlob((blob) => resolve(blob), 'image/png');
                  })
                }
              />
            </div>

            <CodeOutput title="Noise CSS Data-URI" code={noiseCssCode} filename="noise.css" />
          </div>
        </div>
      )}

      {mode === 'css-pattern-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSelect
              label="CSS Pattern"
              value={cssPatKind}
              onChange={(e) => setCssPatKind(e.target.value as CssPatternKind)}
            >
              <option value="polka">Polka Dots</option>
              <option value="blueprint">Blueprint Grid</option>
              <option value="stripes">Diagonal Stripes</option>
              <option value="gingham">Gingham</option>
              <option value="isometric">Isometric</option>
              <option value="zigzag">Zigzag</option>
            </BrutalSelect>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Pattern Color</span>
                <input
                  type="color"
                  value={cssPatC1}
                  onChange={(e) => setCssPatC1(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Base Color</span>
                <input
                  type="color"
                  value={cssPatC2}
                  onChange={(e) => setCssPatC2(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>

            <BrutalSlider
              label="Pattern Size"
              value={cssPatSize}
              min={12}
              max={96}
              unit="px"
              onChange={setCssPatSize}
            />

            {cssPatKind === 'stripes' && (
              <BrutalSlider
                label="Angle"
                value={cssPatAngle}
                min={0}
                max={180}
                unit="°"
                onChange={setCssPatAngle}
              />
            )}
          </BrutalCard>

          <div className="space-y-4">
            <div className="brutal-card h-72 w-full" style={cssPatternStyles} />
            <CodeOutput title="Pure CSS Pattern" code={cssPatternCode} filename="css-pattern.css" />
          </div>
        </div>
      )}
    </div>
  );
};

export default GradientBackgroundEngine;
