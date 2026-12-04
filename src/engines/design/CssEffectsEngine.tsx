import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, RefreshCw, Trash2 } from 'lucide-react';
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
import type { ToolEngineProps } from '../../types/tool';

type EffectMode =
  | 'css-shadow'
  | 'text-shadow-generator'
  | 'border-radius'
  | 'glassmorphism-generator'
  | 'neumorphism-generator'
  | 'neo-brutalism-generator'
  | 'css-button-generator'
  | 'css-blob-generator'
  | 'css-noise-generator';

interface BoxShadowLayer {
  id: string;
  enabled: boolean;
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  opacity: number;
  inset: boolean;
}

interface TextShadowLayer {
  id: string;
  enabled: boolean;
  x: number;
  y: number;
  blur: number;
  color: string;
  opacity: number;
}

type NeuShape = 'flat' | 'concave' | 'convex' | 'pressed';

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0,
  };
}

function rgbToHex({ r, g, b }: { r: number; g: number; b: number }): string {
  const f = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${f(r)}${f(g)}${f(b)}`.toUpperCase();
}

function hexToRgba(hex: string, opacityPct: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = +(clamp(opacityPct, 0, 100) / 100).toFixed(2);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function adjustBrightness(hex: string, amount: number): string {
  const { r, g, b } = hexToRgb(hex);
  const factor = 1 + amount;
  return rgbToHex({
    r: clamp(r * factor, 0, 255),
    g: clamp(g * factor, 0, 255),
    b: clamp(b * factor, 0, 255),
  });
}

function seededRand(seed: number): () => number {
  let s = (seed * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildBlobGeometry(
  complexity: number,
  randomness: number,
  seed: number,
  size = 320
): { path: string; borderRadius: string } {
  const rand = seededRand(seed);
  const count = clamp(complexity, 4, 12);
  const cx = size / 2;
  const cy = size / 2;
  const baseR = size * 0.36;
  const jitter = (randomness / 100) * 0.42;

  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const r = baseR * (1 - jitter / 2 + rand() * jitter);
    pts.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }

  // Catmull-Rom to smooth closed cubic Bezier path
  let d = '';
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    if (i === 0) d += `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} `;
    d += `C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} `;
  }
  d += 'Z';

  // Approximate 8-value organic border-radius from the same seed
  const pct = () => Math.round(clamp(50 + (rand() - 0.5) * randomness * 0.65, 18, 82));
  const a = pct();
  const b = pct();
  const c = pct();
  const e = pct();
  const borderRadius = `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${e}% ${100 - e}% ${100 - c}%`;
  return { path: d, borderRadius };
}

function resolveMode(tool: ToolEngineProps['tool']): EffectMode {
  const m = String(tool.preset?.mode ?? tool.slug ?? 'css-shadow');
  const valid: EffectMode[] = [
    'css-shadow',
    'text-shadow-generator',
    'border-radius',
    'glassmorphism-generator',
    'neumorphism-generator',
    'neo-brutalism-generator',
    'css-button-generator',
    'css-blob-generator',
    'css-noise-generator',
  ];
  return (valid.includes(m as EffectMode) ? m : 'css-shadow') as EffectMode;
}

const CssEffectsEngine: React.FC<ToolEngineProps> = ({ tool, onStatusChange }) => {
  const [mode, setMode] = useState<EffectMode>(() => resolveMode(tool));

  useEffect(() => {
    setMode(resolveMode(tool));
  }, [tool.slug, tool.preset]);

  // --- 1. Box Shadow ---
  const [boxLayers, setBoxLayers] = useState<BoxShadowLayer[]>([
    { id: 'bs-1', enabled: true, x: 0, y: 12, blur: 28, spread: -4, color: '#1B1B1A', opacity: 18, inset: false },
    { id: 'bs-2', enabled: true, x: 0, y: 4, blur: 10, spread: -2, color: '#1B1B1A', opacity: 10, inset: false },
  ]);
  const [boxCardBg, setBoxCardBg] = useState('#F8F5EE');
  const [boxStageBg, setBoxStageBg] = useState('#E4DDD0');

  // --- 2. Text Shadow ---
  const [textLayers, setTextLayers] = useState<TextShadowLayer[]>([
    { id: 'ts-1', enabled: true, x: 3, y: 3, blur: 0, color: '#3554F5', opacity: 90 },
    { id: 'ts-2', enabled: true, x: 6, y: 6, blur: 14, color: '#000000', opacity: 25 },
  ]);
  const [sampleText, setSampleText] = useState('JELLY TOOLS DESIGN');
  const [textSize, setTextSize] = useState(52);
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [textStageBg, setTextStageBg] = useState('#1E1B4B');

  // --- 3. Border Radius ---
  const [br8Mode, setBr8Mode] = useState(false);
  const [brLinked, setBrLinked] = useState(false);
  const [brUnit, setBrUnit] = useState<'px' | '%'>('px');
  const [brTopLeft, setBrTopLeft] = useState(24);
  const [brTopRight, setBrTopRight] = useState(64);
  const [brBottomRight, setBrBottomRight] = useState(24);
  const [brBottomLeft, setBrBottomLeft] = useState(64);
  const [brTopLeftY, setBrTopLeftY] = useState(48);
  const [brTopRightY, setBrTopRightY] = useState(24);
  const [brBottomRightY, setBrBottomRightY] = useState(56);
  const [brBottomLeftY, setBrBottomLeftY] = useState(32);
  const [brW, setBrW] = useState(220);
  const [brH, setBrH] = useState(220);

  // --- 4. Glassmorphism ---
  const [glassBlur, setGlassBlur] = useState(14);
  const [glassSaturate, setGlassSaturate] = useState(160);
  const [glassTint, setGlassTint] = useState('#FFFFFF');
  const [glassOpacity, setGlassOpacity] = useState(22);
  const [glassBorderOpacity, setGlassBorderOpacity] = useState(38);
  const [glassShadowOpacity, setGlassShadowOpacity] = useState(20);
  const [glassRadius, setGlassRadius] = useState(18);

  // --- 5. Neumorphism ---
  const [neuBase, setNeuBase] = useState('#E0E5EC');
  const [neuDistance, setNeuDistance] = useState(12);
  const [neuBlur, setNeuBlur] = useState(24);
  const [neuIntensity, setNeuIntensity] = useState(16);
  const [neuRadius, setNeuRadius] = useState(24);
  const [neuShape, setNeuShape] = useState<NeuShape>('flat');

  // --- 6. Neo-Brutalism ---
  const [nbFill, setNbFill] = useState('#FADD7C');
  const [nbBorderColor, setNbBorderColor] = useState('#2B2A27');
  const [nbBorderWidth, setNbBorderWidth] = useState(3);
  const [nbOffsetX, setNbOffsetX] = useState(6);
  const [nbOffsetY, setNbOffsetY] = useState(6);
  const [nbShadowColor, setNbShadowColor] = useState('#2B2A27');
  const [nbRadius, setNbRadius] = useState(8);
  const [nbHoverLift, setNbHoverLift] = useState(true);
  const [nbHovered, setNbHovered] = useState(false);

  // --- 7. CSS Button ---
  const [btnLabel, setBtnLabel] = useState('Get Started');
  const [btnPx, setBtnPx] = useState(22);
  const [btnPy, setBtnPy] = useState(12);
  const [btnFontSize, setBtnFontSize] = useState(15);
  const [btnFontWeight, setBtnFontWeight] = useState(700);
  const [btnBg, setBtnBg] = useState('#3554F5');
  const [btnText, setBtnText] = useState('#FFFFFF');
  const [btnHoverBg, setBtnHoverBg] = useState('#213BD4');
  const [btnHoverText, setBtnHoverText] = useState('#FFFFFF');
  const [btnBorderW, setBtnBorderW] = useState(2);
  const [btnBorderCol, setBtnBorderCol] = useState('#111111');
  const [btnRadius, setBtnRadius] = useState(8);
  const [btnShadowY, setBtnShadowY] = useState(4);
  const [btnHovered, setBtnHovered] = useState(false);

  // --- 8. Blob ---
  const [blobComplexity, setBlobComplexity] = useState(7);
  const [blobRandomness, setBlobRandomness] = useState(45);
  const [blobSeed, setBlobSeed] = useState(12);
  const [blobUseGradient, setBlobUseGradient] = useState(true);
  const [blobC1, setBlobC1] = useState('#FA9387');
  const [blobC2, setBlobC2] = useState('#3554F5');

  // --- 9. CSS Noise Overlay ---
  const [noiseType, setNoiseType] = useState<'fractalNoise' | 'turbulence'>('fractalNoise');
  const [noiseFreq, setNoiseFreq] = useState(0.75);
  const [noiseOctaves, setNoiseOctaves] = useState(3);
  const [noiseSeed, setNoiseSeed] = useState(2);
  const [noiseOpacity, setNoiseOpacity] = useState(30);
  const [noiseBlend, setNoiseBlend] = useState<'overlay' | 'soft-light' | 'multiply' | 'screen' | 'normal'>('overlay');
  const [noiseBackdrop, setNoiseBackdrop] = useState('#3554F5');

  // --- Computed Values ---
  const boxShadowValue = useMemo(() => {
    const active = boxLayers.filter((l) => l.enabled);
    if (!active.length) return 'none';
    return active
      .map(
        (l) =>
          `${l.inset ? 'inset ' : ''}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${hexToRgba(
            l.color,
            l.opacity
          )}`
      )
      .join(', ');
  }, [boxLayers]);

  const textShadowValue = useMemo(() => {
    const active = textLayers.filter((l) => l.enabled);
    if (!active.length) return 'none';
    return active
      .map((l) => `${l.x}px ${l.y}px ${l.blur}px ${hexToRgba(l.color, l.opacity)}`)
      .join(', ');
  }, [textLayers]);

  const borderRadiusValue = useMemo(() => {
    const u = brUnit;
    if (!br8Mode) {
      if (brLinked) return `${brTopLeft}${u}`;
      return `${brTopLeft}${u} ${brTopRight}${u} ${brBottomRight}${u} ${brBottomLeft}${u}`;
    }
    return `${brTopLeft}${u} ${brTopRight}${u} ${brBottomRight}${u} ${brBottomLeft}${u} / ${brTopLeftY}${u} ${brTopRightY}${u} ${brBottomRightY}${u} ${brBottomLeftY}${u}`;
  }, [
    br8Mode,
    brLinked,
    brUnit,
    brTopLeft,
    brTopRight,
    brBottomRight,
    brBottomLeft,
    brTopLeftY,
    brTopRightY,
    brBottomRightY,
    brBottomLeftY,
  ]);

  const glassCss = useMemo(() => {
    const bg = hexToRgba(glassTint, glassOpacity);
    const border = hexToRgba('#FFFFFF', glassBorderOpacity);
    const sh = hexToRgba('#000000', glassShadowOpacity);
    return [
      `background: ${bg};`,
      `backdrop-filter: blur(${glassBlur}px) saturate(${glassSaturate}%);`,
      `-webkit-backdrop-filter: blur(${glassBlur}px) saturate(${glassSaturate}%);`,
      `border-radius: ${glassRadius}px;`,
      `border: 1px solid ${border};`,
      `box-shadow: 0 8px 32px ${sh};`,
    ].join('\n');
  }, [glassTint, glassOpacity, glassBlur, glassSaturate, glassRadius, glassBorderOpacity, glassShadowOpacity]);

  const neuValues = useMemo(() => {
    const amt = neuIntensity / 100;
    const dark = adjustBrightness(neuBase, -amt);
    const light = adjustBrightness(neuBase, amt);
    const d = neuDistance;
    const insetPrefix = neuShape === 'pressed' ? 'inset ' : '';
    const boxShadow = `${insetPrefix}${d}px ${d}px ${neuBlur}px ${dark}, ${insetPrefix}-${d}px -${d}px ${neuBlur}px ${light}`;
    let background = neuBase;
    if (neuShape === 'concave') {
      background = `linear-gradient(145deg, ${adjustBrightness(neuBase, -0.06)}, ${adjustBrightness(neuBase, 0.06)})`;
    } else if (neuShape === 'convex') {
      background = `linear-gradient(145deg, ${adjustBrightness(neuBase, 0.06)}, ${adjustBrightness(neuBase, -0.06)})`;
    }
    const css = `border-radius: ${neuRadius}px;\nbackground: ${background};\nbox-shadow: ${boxShadow};`;
    return { boxShadow, background, css };
  }, [neuBase, neuDistance, neuBlur, neuIntensity, neuRadius, neuShape]);

  const nbCss = useMemo(() => {
    const base = [
      `background-color: ${nbFill};`,
      `border: ${nbBorderWidth}px solid ${nbBorderColor};`,
      `border-radius: ${nbRadius}px;`,
      `box-shadow: ${nbOffsetX}px ${nbOffsetY}px 0 ${nbShadowColor};`,
    ];
    if (nbHoverLift) {
      base.push(
        `transition: transform 120ms ease, box-shadow 120ms ease;`,
        `/* :hover -> transform: translate(-2px, -2px); box-shadow: ${nbOffsetX + 2}px ${nbOffsetY + 2}px 0 ${nbShadowColor}; */`
      );
    }
    return base.join('\n');
  }, [nbFill, nbBorderWidth, nbBorderColor, nbRadius, nbOffsetX, nbOffsetY, nbShadowColor, nbHoverLift]);

  const btnCode = useMemo(() => {
    const html = `<button class="jk-btn">${btnLabel}</button>`;
    const css = `.jk-btn {\n  padding: ${btnPy}px ${btnPx}px;\n  font-size: ${btnFontSize}px;\n  font-weight: ${btnFontWeight};\n  color: ${btnText};\n  background-color: ${btnBg};\n  border: ${btnBorderW}px solid ${btnBorderCol};\n  border-radius: ${btnRadius}px;\n  box-shadow: 0 ${btnShadowY}px 0 ${btnBorderCol};\n  cursor: pointer;\n  transition: all 140ms ease;\n}\n.jk-btn:hover {\n  color: ${btnHoverText};\n  background-color: ${btnHoverBg};\n  transform: translateY(-1px);\n}`;
    return `${html}\n\n<style>\n${css}\n</style>`;
  }, [
    btnLabel,
    btnPy,
    btnPx,
    btnFontSize,
    btnFontWeight,
    btnText,
    btnBg,
    btnBorderW,
    btnBorderCol,
    btnRadius,
    btnShadowY,
    btnHoverText,
    btnHoverBg,
  ]);

  const blobData = useMemo(
    () => buildBlobGeometry(blobComplexity, blobRandomness, blobSeed, 320),
    [blobComplexity, blobRandomness, blobSeed]
  );

  const blobSvg = useMemo(() => {
    const defs = blobUseGradient
      ? `  <defs>\n    <linearGradient id="blobGrad" x1="0%" y1="0%" x2="100%" y2="100%">\n      <stop offset="0%" stop-color="${blobC1}"/>\n      <stop offset="100%" stop-color="${blobC2}"/>\n    </linearGradient>\n  </defs>\n`
      : '';
    const fill = blobUseGradient ? 'url(#blobGrad)' : blobC1;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="320" height="320">\n${defs}  <path d="${blobData.path}" fill="${fill}"/>\n</svg>`;
  }, [blobData.path, blobUseGradient, blobC1, blobC2]);

  const blobCss = useMemo(
    () =>
      `border-radius: ${blobData.borderRadius};\nbackground: ${
        blobUseGradient ? `linear-gradient(135deg, ${blobC1}, ${blobC2})` : blobC1
      };`,
    [blobData.borderRadius, blobUseGradient, blobC1, blobC2]
  );

  const noiseSvg = useMemo(
    () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">\n  <filter id="n">\n    <feTurbulence type="${noiseType}" baseFrequency="${noiseFreq}" numOctaves="${noiseOctaves}" seed="${noiseSeed}" stitchTiles="stitch"/>\n  </filter>\n  <rect width="100%" height="100%" filter="url(#n)"/>\n</svg>`,
    [noiseType, noiseFreq, noiseOctaves, noiseSeed]
  );

  const noiseDataUri = useMemo(
    () => `url("data:image/svg+xml,${encodeURIComponent(noiseSvg.replace(/\n\s+/g, ' '))}")`,
    [noiseSvg]
  );

  const noiseCss = useMemo(
    () =>
      `.noise-overlay {\n  position: relative;\n}\n.noise-overlay::after {\n  content: "";\n  position: absolute;\n  inset: 0;\n  pointer-events: none;\n  background-image: ${noiseDataUri};\n  opacity: ${(noiseOpacity / 100).toFixed(2)};\n  mix-blend-mode: ${noiseBlend};\n}`,
    [noiseDataUri, noiseOpacity, noiseBlend]
  );

  useEffect(() => {
    onStatusChange?.(`CSS Effect · ${mode}`);
  }, [mode, onStatusChange]);

  return (
    <div className="space-y-5">
      <BrutalTabs
        tabs={[
          { id: 'css-shadow', label: 'Box Shadow' },
          { id: 'text-shadow-generator', label: 'Text Shadow' },
          { id: 'border-radius', label: 'Border Radius' },
          { id: 'glassmorphism-generator', label: 'Glassmorphism' },
          { id: 'neumorphism-generator', label: 'Neumorphism' },
          { id: 'neo-brutalism-generator', label: 'Neo-Brutalism' },
          { id: 'css-button-generator', label: 'Button' },
          { id: 'css-blob-generator', label: 'Blob' },
          { id: 'css-noise-generator', label: 'SVG Noise' },
        ]}
        active={mode}
        onChange={(id) => setMode(id as EffectMode)}
      />

      {mode === 'css-shadow' && (
        <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  name: 'Soft Elevation',
                  layers: [
                    { id: 'p1', enabled: true, x: 0, y: 12, blur: 28, spread: -4, color: '#1B1B1A', opacity: 18, inset: false },
                    { id: 'p2', enabled: true, x: 0, y: 4, blur: 10, spread: -2, color: '#1B1B1A', opacity: 10, inset: false },
                  ],
                },
                {
                  name: 'Hard Brutal',
                  layers: [
                    { id: 'p3', enabled: true, x: 6, y: 6, blur: 0, spread: 0, color: '#2B2A27', opacity: 100, inset: false },
                  ],
                },
                {
                  name: 'Neon Glow',
                  layers: [
                    { id: 'p4', enabled: true, x: 0, y: 0, blur: 24, spread: 2, color: '#3554F5', opacity: 55, inset: false },
                  ],
                },
                {
                  name: 'Inner Press',
                  layers: [
                    { id: 'p5', enabled: true, x: 0, y: 4, blur: 14, spread: 0, color: '#000000', opacity: 24, inset: true },
                  ],
                },
              ].map((preset) => (
                <BrutalButton
                  key={preset.name}
                  type="button"
                  size="sm"
                  onClick={() => setBoxLayers(preset.layers)}
                >
                  {preset.name}
                </BrutalButton>
              ))}
              <BrutalButton
                type="button"
                size="sm"
                variant="accent"
                onClick={() =>
                  setBoxLayers((prev) => [
                    ...prev,
                    {
                      id: `bs-${Date.now()}`,
                      enabled: true,
                      x: 0,
                      y: 8,
                      blur: 20,
                      spread: 0,
                      color: '#000000',
                      opacity: 20,
                      inset: false,
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Layer</span>
              </BrutalButton>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Card BG</span>
                <input
                  type="color"
                  value={boxCardBg}
                  onChange={(e) => setBoxCardBg(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Stage BG</span>
                <input
                  type="color"
                  value={boxStageBg}
                  onChange={(e) => setBoxStageBg(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>

            <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
              {boxLayers.map((layer, idx) => (
                <div
                  key={layer.id}
                  className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono-label text-[var(--ink-2)]">Layer #{idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <BrutalButton
                        type="button"
                        size="sm"
                        onClick={() =>
                          setBoxLayers((prev) =>
                            prev.map((l) => (l.id === layer.id ? { ...l, enabled: !l.enabled } : l))
                          )
                        }
                      >
                        {layer.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </BrutalButton>
                      <BrutalButton
                        type="button"
                        size="sm"
                        disabled={boxLayers.length <= 1}
                        onClick={() =>
                          setBoxLayers((prev) => prev.filter((l) => l.id !== layer.id))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </BrutalButton>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <BrutalSlider
                      label="X"
                      value={layer.x}
                      min={-60}
                      max={60}
                      unit="px"
                      onChange={(x) =>
                        setBoxLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, x } : l)))
                      }
                    />
                    <BrutalSlider
                      label="Y"
                      value={layer.y}
                      min={-60}
                      max={60}
                      unit="px"
                      onChange={(y) =>
                        setBoxLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, y } : l)))
                      }
                    />
                    <BrutalSlider
                      label="Blur"
                      value={layer.blur}
                      min={0}
                      max={120}
                      unit="px"
                      onChange={(blur) =>
                        setBoxLayers((prev) =>
                          prev.map((l) => (l.id === layer.id ? { ...l, blur } : l))
                        )
                      }
                    />
                    <BrutalSlider
                      label="Spread"
                      value={layer.spread}
                      min={-40}
                      max={60}
                      unit="px"
                      onChange={(spread) =>
                        setBoxLayers((prev) =>
                          prev.map((l) => (l.id === layer.id ? { ...l, spread } : l))
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      type="color"
                      value={layer.color}
                      onChange={(e) =>
                        setBoxLayers((prev) =>
                          prev.map((l) =>
                            l.id === layer.id ? { ...l, color: e.target.value.toUpperCase() } : l
                          )
                        )
                      }
                      className="h-8 w-10 cursor-pointer rounded border border-[var(--ink)]"
                    />
                    <div className="flex-1">
                      <BrutalSlider
                        label="Opacity"
                        value={layer.opacity}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(opacity) =>
                          setBoxLayers((prev) =>
                            prev.map((l) => (l.id === layer.id ? { ...l, opacity } : l))
                          )
                        }
                      />
                    </div>
                  </div>
                  <BrutalToggle
                    label="Inset"
                    checked={layer.inset}
                    onChange={(inset) =>
                      setBoxLayers((prev) =>
                        prev.map((l) => (l.id === layer.id ? { ...l, inset } : l))
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card flex h-72 items-center justify-center p-8"
              style={{ backgroundColor: boxStageBg }}
            >
              <div
                className="flex h-36 w-56 items-center justify-center rounded-xl text-sm font-bold text-[#2b2a27]"
                style={{
                  backgroundColor: boxCardBg,
                  boxShadow: boxShadowValue,
                }}
              >
                Shadow Preview
              </div>
            </div>
            <CodeOutput
              title="CSS box-shadow"
              code={`box-shadow: ${boxShadowValue};`}
              filename="box-shadow.css"
            />
          </div>
        </div>
      )}

      {mode === 'text-shadow-generator' && (
        <div className="grid gap-5 lg:grid-cols-[400px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  name: 'Retro Stack',
                  layers: [
                    { id: 't1', enabled: true, x: 3, y: 3, blur: 0, color: '#3554F5', opacity: 100 },
                    { id: 't2', enabled: true, x: 6, y: 6, blur: 0, color: '#FA9387', opacity: 100 },
                  ],
                },
                {
                  name: 'Neon',
                  layers: [
                    { id: 't3', enabled: true, x: 0, y: 0, blur: 10, color: '#22D3EE', opacity: 90 },
                    { id: 't4', enabled: true, x: 0, y: 0, blur: 28, color: '#3B82F6', opacity: 80 },
                  ],
                },
                {
                  name: 'Soft Lift',
                  layers: [
                    { id: 't5', enabled: true, x: 0, y: 4, blur: 12, color: '#000000', opacity: 45 },
                  ],
                },
              ].map((p) => (
                <BrutalButton key={p.name} type="button" size="sm" onClick={() => setTextLayers(p.layers)}>
                  {p.name}
                </BrutalButton>
              ))}
              <BrutalButton
                type="button"
                size="sm"
                variant="accent"
                onClick={() =>
                  setTextLayers((prev) => [
                    ...prev,
                    { id: `ts-${Date.now()}`, enabled: true, x: 2, y: 2, blur: 6, color: '#000000', opacity: 40 },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Layer</span>
              </BrutalButton>
            </div>

            <BrutalInput
              label="Sample Text"
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
            />
            <BrutalSlider
              label="Font Size"
              value={textSize}
              min={20}
              max={96}
              unit="px"
              onChange={setTextSize}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Text Color</span>
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Stage BG</span>
                <input
                  type="color"
                  value={textStageBg}
                  onChange={(e) => setTextStageBg(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>

            <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
              {textLayers.map((layer, idx) => (
                <div
                  key={layer.id}
                  className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--field)] p-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="mono-label text-[var(--ink-2)]">Layer #{idx + 1}</span>
                    <div className="flex gap-1.5">
                      <BrutalButton
                        type="button"
                        size="sm"
                        onClick={() =>
                          setTextLayers((prev) =>
                            prev.map((l) => (l.id === layer.id ? { ...l, enabled: !l.enabled } : l))
                          )
                        }
                      >
                        {layer.enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </BrutalButton>
                      <BrutalButton
                        type="button"
                        size="sm"
                        disabled={textLayers.length <= 1}
                        onClick={() =>
                          setTextLayers((prev) => prev.filter((l) => l.id !== layer.id))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </BrutalButton>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <BrutalSlider
                      label="X"
                      value={layer.x}
                      min={-40}
                      max={40}
                      unit="px"
                      onChange={(x) =>
                        setTextLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, x } : l)))
                      }
                    />
                    <BrutalSlider
                      label="Y"
                      value={layer.y}
                      min={-40}
                      max={40}
                      unit="px"
                      onChange={(y) =>
                        setTextLayers((prev) => prev.map((l) => (l.id === layer.id ? { ...l, y } : l)))
                      }
                    />
                    <BrutalSlider
                      label="Blur"
                      value={layer.blur}
                      min={0}
                      max={60}
                      unit="px"
                      onChange={(blur) =>
                        setTextLayers((prev) =>
                          prev.map((l) => (l.id === layer.id ? { ...l, blur } : l))
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={layer.color}
                      onChange={(e) =>
                        setTextLayers((prev) =>
                          prev.map((l) =>
                            l.id === layer.id ? { ...l, color: e.target.value.toUpperCase() } : l
                          )
                        )
                      }
                      className="h-8 w-10 cursor-pointer rounded border border-[var(--ink)]"
                    />
                    <div className="flex-1">
                      <BrutalSlider
                        label="Opacity"
                        value={layer.opacity}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(opacity) =>
                          setTextLayers((prev) =>
                            prev.map((l) => (l.id === layer.id ? { ...l, opacity } : l))
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card flex h-72 items-center justify-center overflow-hidden p-6 text-center"
              style={{ backgroundColor: textStageBg }}
            >
              <div
                className="font-black tracking-tight"
                style={{
                  color: textColor,
                  fontSize: `${textSize}px`,
                  textShadow: textShadowValue,
                }}
              >
                {sampleText || 'Preview'}
              </div>
            </div>
            <CodeOutput
              title="CSS text-shadow"
              code={`text-shadow: ${textShadowValue};`}
              filename="text-shadow.css"
            />
          </div>
        </div>
      )}

      {mode === 'border-radius' && (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalToggle
              label="8-Value Organic Radius"
              description="Separate horizontal / vertical radii"
              checked={br8Mode}
              onChange={(v) => {
                setBr8Mode(v);
                if (v) setBrLinked(false);
              }}
            />
            {!br8Mode && (
              <BrutalToggle
                label="Link All Corners"
                checked={brLinked}
                onChange={(v) => {
                  setBrLinked(v);
                  if (v) {
                    setBrTopRight(brTopLeft);
                    setBrBottomRight(brTopLeft);
                    setBrBottomLeft(brTopLeft);
                  }
                }}
              />
            )}
            <BrutalSelect
              label="Unit"
              value={brUnit}
              onChange={(e) => setBrUnit(e.target.value as 'px' | '%')}
            >
              <option value="px">Pixels (px)</option>
              <option value="%">Percent (%)</option>
            </BrutalSelect>

            {(() => {
              const maxVal = brUnit === '%' ? 100 : 160;
              return (
                <div className="space-y-3">
                  <BrutalSlider
                    label={brLinked ? 'All Corners' : 'Top-Left X'}
                    value={brTopLeft}
                    min={0}
                    max={maxVal}
                    unit={brUnit}
                    onChange={(v) => {
                      setBrTopLeft(v);
                      if (brLinked) {
                        setBrTopRight(v);
                        setBrBottomRight(v);
                        setBrBottomLeft(v);
                      }
                    }}
                  />
                  {!brLinked && (
                    <>
                      <BrutalSlider
                        label="Top-Right X"
                        value={brTopRight}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrTopRight}
                      />
                      <BrutalSlider
                        label="Bottom-Right X"
                        value={brBottomRight}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrBottomRight}
                      />
                      <BrutalSlider
                        label="Bottom-Left X"
                        value={brBottomLeft}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrBottomLeft}
                      />
                    </>
                  )}
                  {br8Mode && (
                    <div className="border-t border-[var(--line-soft)] pt-3 space-y-3">
                      <BrutalSlider
                        label="Top-Left Y"
                        value={brTopLeftY}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrTopLeftY}
                      />
                      <BrutalSlider
                        label="Top-Right Y"
                        value={brTopRightY}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrTopRightY}
                      />
                      <BrutalSlider
                        label="Bottom-Right Y"
                        value={brBottomRightY}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrBottomRightY}
                      />
                      <BrutalSlider
                        label="Bottom-Left Y"
                        value={brBottomLeftY}
                        min={0}
                        max={maxVal}
                        unit={brUnit}
                        onChange={setBrBottomLeftY}
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-2 border-t border-[var(--line-soft)] pt-3">
              <BrutalSlider label="Width" value={brW} min={100} max={320} unit="px" onChange={setBrW} />
              <BrutalSlider label="Height" value={brH} min={100} max={280} unit="px" onChange={setBrH} />
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div className="brutal-card flex h-80 items-center justify-center bg-[var(--paper-2)] p-6">
              <div
                className="flex items-center justify-center border-[3px] border-[var(--ink)] font-mono text-xs font-bold text-[#1b1b1a] shadow-[var(--sh)]"
                style={{
                  width: `${brW}px`,
                  height: `${brH}px`,
                  borderRadius: borderRadiusValue,
                  background: 'linear-gradient(135deg, #FA9387, #FADD7C)',
                }}
              >
                {brW}×{brH}
              </div>
            </div>
            <CodeOutput
              title="CSS border-radius"
              code={`border-radius: ${borderRadiusValue};`}
              filename="border-radius.css"
            />
          </div>
        </div>
      )}

      {mode === 'glassmorphism-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSlider
              label="Backdrop Blur"
              value={glassBlur}
              min={0}
              max={40}
              unit="px"
              onChange={setGlassBlur}
            />
            <BrutalSlider
              label="Saturation"
              value={glassSaturate}
              min={100}
              max={240}
              unit="%"
              onChange={setGlassSaturate}
            />
            <div className="flex items-end gap-2">
              <input
                type="color"
                value={glassTint}
                onChange={(e) => setGlassTint(e.target.value.toUpperCase())}
                className="h-9 w-11 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
              />
              <div className="flex-1">
                <BrutalSlider
                  label="Tint Opacity"
                  value={glassOpacity}
                  min={0}
                  max={85}
                  unit="%"
                  onChange={setGlassOpacity}
                />
              </div>
            </div>
            <BrutalSlider
              label="Border Opacity"
              value={glassBorderOpacity}
              min={0}
              max={100}
              unit="%"
              onChange={setGlassBorderOpacity}
            />
            <BrutalSlider
              label="Shadow Opacity"
              value={glassShadowOpacity}
              min={0}
              max={60}
              unit="%"
              onChange={setGlassShadowOpacity}
            />
            <BrutalSlider
              label="Corner Radius"
              value={glassRadius}
              min={0}
              max={40}
              unit="px"
              onChange={setGlassRadius}
            />
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card relative flex h-80 items-center justify-center overflow-hidden p-6"
              style={{
                background: 'linear-gradient(135deg, #2B1B4D 0%, #3554F5 48%, #2DD4BF 100%)',
              }}
            >
              <div
                className="absolute -left-8 -top-8 h-40 w-40 rounded-full"
                style={{ background: '#FA9387' }}
              />
              <div
                className="absolute -bottom-8 right-10 h-44 w-44 rounded-full"
                style={{ background: '#FADD7C' }}
              />
              <div
                className="relative z-10 w-full max-w-sm p-6 text-white"
                style={{
                  background: hexToRgba(glassTint, glassOpacity),
                  backdropFilter: `blur(${glassBlur}px) saturate(${glassSaturate}%)`,
                  WebkitBackdropFilter: `blur(${glassBlur}px) saturate(${glassSaturate}%)`,
                  borderRadius: `${glassRadius}px`,
                  border: `1px solid ${hexToRgba('#FFFFFF', glassBorderOpacity)}`,
                  boxShadow: `0 8px 32px ${hexToRgba('#000000', glassShadowOpacity)}`,
                }}
              >
                <div className="mono-label text-[10px] opacity-80">Frosted Card</div>
                <div className="mt-1 text-xl font-black">Glassmorphism UI</div>
                <p className="mt-1.5 mb-0 text-xs opacity-90">
                  Real-time backdrop-filter blur and saturation over vibrant shapes.
                </p>
              </div>
            </div>
            <CodeOutput title="Glassmorphism CSS" code={glassCss} filename="glassmorphism.css" />
          </div>
        </div>
      )}

      {mode === 'neumorphism-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex items-end gap-2">
              <input
                type="color"
                value={neuBase}
                onChange={(e) => setNeuBase(e.target.value.toUpperCase())}
                className="h-9 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
              />
              <div className="flex-1">
                <BrutalInput
                  label="Base Surface Color"
                  value={neuBase}
                  onChange={(e) => setNeuBase(e.target.value)}
                />
              </div>
            </div>
            <BrutalSelect
              label="Surface Shape"
              value={neuShape}
              onChange={(e) => setNeuShape(e.target.value as NeuShape)}
            >
              <option value="flat">Flat</option>
              <option value="concave">Concave</option>
              <option value="convex">Convex</option>
              <option value="pressed">Pressed (Inset)</option>
            </BrutalSelect>
            <BrutalSlider
              label="Distance"
              value={neuDistance}
              min={2}
              max={36}
              unit="px"
              onChange={(d) => {
                setNeuDistance(d);
                setNeuBlur(d * 2);
              }}
            />
            <BrutalSlider
              label="Blur"
              value={neuBlur}
              min={0}
              max={72}
              unit="px"
              onChange={setNeuBlur}
            />
            <BrutalSlider
              label="Shadow Intensity"
              value={neuIntensity}
              min={4}
              max={35}
              unit="%"
              onChange={setNeuIntensity}
            />
            <BrutalSlider
              label="Border Radius"
              value={neuRadius}
              min={0}
              max={64}
              unit="px"
              onChange={setNeuRadius}
            />
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card flex h-80 items-center justify-center p-8"
              style={{ backgroundColor: neuBase }}
            >
              <div
                className="flex h-44 w-44 items-center justify-center font-mono text-xs font-bold text-[#3a3f4b]"
                style={{
                  borderRadius: `${neuRadius}px`,
                  background: neuValues.background,
                  boxShadow: neuValues.boxShadow,
                }}
              >
                {neuShape.toUpperCase()}
              </div>
            </div>
            <CodeOutput title="Neumorphism CSS" code={neuValues.css} filename="neumorphism.css" />
          </div>
        </div>
      )}

      {mode === 'neo-brutalism-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Fill</span>
                <input
                  type="color"
                  value={nbFill}
                  onChange={(e) => setNbFill(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Border</span>
                <input
                  type="color"
                  value={nbBorderColor}
                  onChange={(e) => setNbBorderColor(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Shadow</span>
                <input
                  type="color"
                  value={nbShadowColor}
                  onChange={(e) => setNbShadowColor(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>
            <BrutalSlider
              label="Border Width"
              value={nbBorderWidth}
              min={1}
              max={8}
              unit="px"
              onChange={setNbBorderWidth}
            />
            <BrutalSlider
              label="Shadow Offset X"
              value={nbOffsetX}
              min={-16}
              max={20}
              unit="px"
              onChange={setNbOffsetX}
            />
            <BrutalSlider
              label="Shadow Offset Y"
              value={nbOffsetY}
              min={-16}
              max={20}
              unit="px"
              onChange={setNbOffsetY}
            />
            <BrutalSlider
              label="Border Radius"
              value={nbRadius}
              min={0}
              max={24}
              unit="px"
              onChange={setNbRadius}
            />
            <BrutalToggle
              label="Hover Lift Effect"
              checked={nbHoverLift}
              onChange={setNbHoverLift}
            />
          </BrutalCard>

          <div className="space-y-4">
            <div className="brutal-card flex h-72 items-center justify-center bg-[var(--paper-2)] p-8">
              <div
                onMouseEnter={() => setNbHovered(true)}
                onMouseLeave={() => setNbHovered(false)}
                className="w-full max-w-xs cursor-pointer p-5 text-[#1b1b1a] transition-all"
                style={{
                  backgroundColor: nbFill,
                  border: `${nbBorderWidth}px solid ${nbBorderColor}`,
                  borderRadius: `${nbRadius}px`,
                  boxShadow:
                    nbHoverLift && nbHovered
                      ? `${nbOffsetX + 2}px ${nbOffsetY + 2}px 0 ${nbShadowColor}`
                      : `${nbOffsetX}px ${nbOffsetY}px 0 ${nbShadowColor}`,
                  transform: nbHoverLift && nbHovered ? 'translate(-2px, -2px)' : 'none',
                }}
              >
                <div className="mono-label text-[10px]">Neo-Brutalist Card</div>
                <div className="mt-1 text-lg font-black">Sharp Edges & Hard Offset</div>
                <p className="mt-1 mb-0 text-xs font-medium opacity-85">
                  Hover this card to test the offset lift interaction.
                </p>
              </div>
            </div>
            <CodeOutput title="Neo-Brutalism CSS" code={nbCss} filename="neo-brutalism.css" />
          </div>
        </div>
      )}

      {mode === 'css-button-generator' && (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <BrutalCard className="space-y-3 p-4">
            <BrutalInput
              label="Button Label"
              value={btnLabel}
              onChange={(e) => setBtnLabel(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <BrutalSlider label="Padding X" value={btnPx} min={6} max={48} unit="px" onChange={setBtnPx} />
              <BrutalSlider label="Padding Y" value={btnPy} min={4} max={28} unit="px" onChange={setBtnPy} />
              <BrutalSlider label="Font Size" value={btnFontSize} min={11} max={28} unit="px" onChange={setBtnFontSize} />
              <BrutalSlider label="Radius" value={btnRadius} min={0} max={32} unit="px" onChange={setBtnRadius} />
            </div>
            <BrutalSelect
              label="Font Weight"
              value={String(btnFontWeight)}
              onChange={(e) => setBtnFontWeight(Number(e.target.value))}
            >
              <option value="500">500 Medium</option>
              <option value="600">600 Semibold</option>
              <option value="700">700 Bold</option>
              <option value="800">800 Extrabold</option>
            </BrutalSelect>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Background</span>
                <input
                  type="color"
                  value={btnBg}
                  onChange={(e) => setBtnBg(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Text</span>
                <input
                  type="color"
                  value={btnText}
                  onChange={(e) => setBtnText(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Hover BG</span>
                <input
                  type="color"
                  value={btnHoverBg}
                  onChange={(e) => setBtnHoverBg(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Hover Text</span>
                <input
                  type="color"
                  value={btnHoverText}
                  onChange={(e) => setBtnHoverText(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Border Col</span>
                <input
                  type="color"
                  value={btnBorderCol}
                  onChange={(e) => setBtnBorderCol(e.target.value.toUpperCase())}
                  className="h-8 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              <BrutalSlider label="Border" value={btnBorderW} min={0} max={6} unit="px" onChange={setBtnBorderW} />
              <BrutalSlider label="Shadow Y" value={btnShadowY} min={0} max={12} unit="px" onChange={setBtnShadowY} />
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <div className="brutal-card flex h-56 flex-col items-center justify-center gap-3 bg-[var(--paper-2)] p-6">
              <button
                type="button"
                onMouseEnter={() => setBtnHovered(true)}
                onMouseLeave={() => setBtnHovered(false)}
                style={{
                  padding: `${btnPy}px ${btnPx}px`,
                  fontSize: `${btnFontSize}px`,
                  fontWeight: btnFontWeight,
                  color: btnHovered ? btnHoverText : btnText,
                  backgroundColor: btnHovered ? btnHoverBg : btnBg,
                  border: `${btnBorderW}px solid ${btnBorderCol}`,
                  borderRadius: `${btnRadius}px`,
                  boxShadow: btnShadowY > 0 ? `0 ${btnShadowY}px 0 ${btnBorderCol}` : 'none',
                  cursor: 'pointer',
                  transition: 'all 140ms ease',
                  transform: btnHovered ? 'translateY(-1px)' : 'none',
                }}
              >
                {btnLabel || 'Button'}
              </button>
              <span className="mono-label text-[10px] text-[var(--ink-3)]">
                Hover button to preview hover state
              </span>
            </div>
            <CodeOutput title="HTML + CSS Button" code={btnCode} filename="button.html" />
          </div>
        </div>
      )}

      {mode === 'css-blob-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSlider
              label="Complexity (Points)"
              value={blobComplexity}
              min={4}
              max={12}
              onChange={setBlobComplexity}
            />
            <BrutalSlider
              label="Randomness"
              value={blobRandomness}
              min={5}
              max={95}
              unit="%"
              onChange={setBlobRandomness}
            />
            <BrutalToggle
              label="Gradient Fill"
              checked={blobUseGradient}
              onChange={setBlobUseGradient}
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-xs font-bold">
                <span className="block text-[var(--ink-2)]">Color 1</span>
                <input
                  type="color"
                  value={blobC1}
                  onChange={(e) => setBlobC1(e.target.value.toUpperCase())}
                  className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                />
              </label>
              {blobUseGradient && (
                <label className="space-y-1 text-xs font-bold">
                  <span className="block text-[var(--ink-2)]">Color 2</span>
                  <input
                    type="color"
                    value={blobC2}
                    onChange={(e) => setBlobC2(e.target.value.toUpperCase())}
                    className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                  />
                </label>
              )}
            </div>
            <BrutalButton
              type="button"
              variant="accent"
              className="w-full"
              onClick={() => setBlobSeed((s) => s + 1)}
            >
              <RefreshCw className="h-4 w-4" />
              <span>Randomize Shape</span>
            </BrutalButton>
          </BrutalCard>

          <div className="space-y-4">
            <div className="brutal-card grid gap-4 bg-[var(--paper-2)] p-6 sm:grid-cols-2">
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="mono-label text-[10px] text-[var(--ink-2)]">SVG Cubic-Bezier</div>
                <svg viewBox="0 0 320 320" className="h-48 w-48">
                  {blobUseGradient && (
                    <defs>
                      <linearGradient id="previewBlobGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor={blobC1} />
                        <stop offset="100%" stopColor={blobC2} />
                      </linearGradient>
                    </defs>
                  )}
                  <path
                    d={blobData.path}
                    fill={blobUseGradient ? 'url(#previewBlobGrad)' : blobC1}
                  />
                </svg>
              </div>
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="mono-label text-[10px] text-[var(--ink-2)]">CSS 8-Value Radius</div>
                <div
                  className="h-44 w-44 border-[var(--bw)] border-[var(--ink)]"
                  style={{
                    borderRadius: blobData.borderRadius,
                    background: blobUseGradient
                      ? `linear-gradient(135deg, ${blobC1}, ${blobC2})`
                      : blobC1,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <CopyButton text={blobCss} label="Copy CSS" variant="default" size="md" />
              <DownloadButton
                label="Download SVG"
                size="md"
                filename="organic-blob.svg"
                getBlob={() => new Blob([blobSvg], { type: 'image/svg+xml;charset=utf-8' })}
              />
            </div>

            <CodeOutput title="CSS 8-Value Border-Radius" code={blobCss} filename="blob.css" maxHeight="140px" />
            <CodeOutput title="SVG Path Markup" code={blobSvg} filename="blob.svg" maxHeight="160px" />
          </div>
        </div>
      )}

      {mode === 'css-noise-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSelect
              label="Turbulence Type"
              value={noiseType}
              onChange={(e) => setNoiseType(e.target.value as 'fractalNoise' | 'turbulence')}
            >
              <option value="fractalNoise">fractalNoise</option>
              <option value="turbulence">turbulence</option>
            </BrutalSelect>
            <BrutalSlider
              label="Base Frequency"
              value={noiseFreq}
              min={0.05}
              max={1.5}
              step={0.05}
              onChange={setNoiseFreq}
            />
            <BrutalSlider
              label="Octaves"
              value={noiseOctaves}
              min={1}
              max={6}
              onChange={setNoiseOctaves}
            />
            <BrutalSlider
              label="Seed"
              value={noiseSeed}
              min={1}
              max={50}
              onChange={setNoiseSeed}
            />
            <BrutalSlider
              label="Overlay Opacity"
              value={noiseOpacity}
              min={5}
              max={100}
              unit="%"
              onChange={setNoiseOpacity}
            />
            <BrutalSelect
              label="Blend Mode"
              value={noiseBlend}
              onChange={(e) =>
                setNoiseBlend(
                  e.target.value as 'overlay' | 'soft-light' | 'multiply' | 'screen' | 'normal'
                )
              }
            >
              <option value="overlay">overlay</option>
              <option value="soft-light">soft-light</option>
              <option value="multiply">multiply</option>
              <option value="screen">screen</option>
              <option value="normal">normal</option>
            </BrutalSelect>
            <label className="block space-y-1 text-xs font-bold">
              <span className="block text-[var(--ink-2)]">Preview Backdrop</span>
              <input
                type="color"
                value={noiseBackdrop}
                onChange={(e) => setNoiseBackdrop(e.target.value.toUpperCase())}
                className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
              />
            </label>
          </BrutalCard>

          <div className="space-y-4">
            <div
              className="brutal-card relative flex h-72 items-end overflow-hidden p-6"
              style={{ backgroundColor: noiseBackdrop }}
            >
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage: noiseDataUri,
                  opacity: noiseOpacity / 100,
                  mixBlendMode: noiseBlend,
                }}
              />
              <div className="relative z-10 rounded-[var(--r)] border-[var(--bw)] border-white/30 bg-black/30 px-3 py-1.5 text-xs font-bold text-white">
                feTurbulence · freq {noiseFreq} · octaves {noiseOctaves} · {noiseBlend}
              </div>
            </div>

            <div className="flex justify-end">
              <DownloadButton
                label="Download Noise SVG"
                size="md"
                filename="fe-turbulence-noise.svg"
                getBlob={() => new Blob([noiseSvg], { type: 'image/svg+xml;charset=utf-8' })}
              />
            </div>

            <CodeOutput title="SVG feTurbulence CSS" code={noiseCss} filename="noise-overlay.css" />
          </div>
        </div>
      )}
    </div>
  );
};

export default CssEffectsEngine;
