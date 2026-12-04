import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as opentype from 'opentype.js';
import { AlertTriangle, CheckCircle2, FileCode2, RefreshCw, Search, Type } from 'lucide-react';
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
  FileDropzone,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';

type TypoSvgMode =
  | 'svg-tools'
  | 'svg-optimizer'
  | 'svg-to-png'
  | 'svg-inspector'
  | 'type-scale'
  | 'font-pairing'
  | 'font-inspector'
  | 'spacing-calculator'
  | 'clamp-generator'
  | 'responsive-font-calculator'
  | 'px-to-rem'
  | 'viewport-calculator'
  | 'grid-calculator'
  | 'golden-ratio';

const SAMPLE_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Created with Vector Studio -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="240" height="240" viewBox="0 0 240 240">
  <metadata>Sample metadata</metadata>
  <defs>
    <linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3554F5"/>
      <stop offset="100%" stop-color="#FA9387"/>
    </linearGradient>
  </defs>
  <g inkscape:label="Layer 1">
    <rect x="20.0000" y="20.0000" width="200.0000" height="200.0000" rx="28.5000" fill="url(#g1)" stroke="#2B2A27" stroke-width="6"/>
    <circle cx="120" cy="120" r="52.2500" fill="#FADD7C" stroke="#2B2A27" stroke-width="6"/>
    <path d="M 94.0000 120.0000 L 114.0000 140.0000 L 150.0000 102.0000" fill="none" stroke="#2B2A27" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <g></g>
</svg>`;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveMode(tool: ToolEngineProps['tool']): TypoSvgMode {
  const m = String(tool.preset?.mode ?? tool.slug ?? 'svg-tools');
  const valid: TypoSvgMode[] = [
    'svg-tools',
    'svg-optimizer',
    'svg-to-png',
    'svg-inspector',
    'type-scale',
    'font-pairing',
    'font-inspector',
    'spacing-calculator',
    'clamp-generator',
    'responsive-font-calculator',
    'px-to-rem',
    'viewport-calculator',
    'grid-calculator',
    'golden-ratio',
  ];
  return (valid.includes(m as TypoSvgMode) ? m : 'svg-tools') as TypoSvgMode;
}

// --- SVG Optimization & Inspection Helpers ---
interface SvgOptimizeOptions {
  stripXmlDecl: boolean;
  removeComments: boolean;
  stripMetadata: boolean;
  removeEmptyGroups: boolean;
  roundPrecision: number;
  collapseWhitespace: boolean;
  removeDimensions: boolean;
}

function optimizeSvgString(raw: string, opts: SvgOptimizeOptions): string {
  let out = raw;
  if (opts.stripXmlDecl) {
    out = out.replace(/<\?xml[\s\S]*?\?>\s*/gi, '').replace(/<!DOCTYPE[\s\S]*?>\s*/gi, '');
  }
  if (opts.removeComments) {
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(out, 'image/svg+xml');
    const parseErr = doc.querySelector('parsererror');
    const svg = doc.documentElement;
    if (!parseErr && svg && svg.tagName.toLowerCase() === 'svg') {
      if (opts.stripMetadata) {
        doc.querySelectorAll('metadata, title, desc').forEach((el) => {
          if (el.tagName.toLowerCase() === 'metadata') el.remove();
        });
        const editorPrefixes = ['inkscape:', 'sodipodi:', 'sketch:', 'xmlns:inkscape', 'xmlns:sodipodi', 'xmlns:sketch', 'xmlns:dc', 'xmlns:cc', 'xmlns:rdf'];
        const walkRemove = (el: Element) => {
          Array.from(el.attributes).forEach((attr) => {
            if (editorPrefixes.some((p) => attr.name.startsWith(p))) {
              el.removeAttribute(attr.name);
            }
          });
          if (el.tagName.includes(':')) {
            el.remove();
            return;
          }
          Array.from(el.children).forEach(walkRemove);
        };
        walkRemove(svg);
      }

      if (opts.removeEmptyGroups) {
        let removed = true;
        while (removed) {
          removed = false;
          doc.querySelectorAll('g, defs').forEach((el) => {
            if (el.children.length === 0 && !el.textContent?.trim()) {
              el.remove();
              removed = true;
            }
          });
        }
      }

      if (opts.removeDimensions && svg.getAttribute('viewBox')) {
        svg.removeAttribute('width');
        svg.removeAttribute('height');
      }

      const factor = Math.pow(10, clamp(opts.roundPrecision, 0, 5));
      const roundAttrNums = (val: string) =>
        val.replace(/-?\d+\.\d+/g, (m) => {
          const n = Math.round(parseFloat(m) * factor) / factor;
          return Number.isInteger(n) ? String(n) : String(n);
        });

      const walkRound = (el: Element) => {
        Array.from(el.attributes).forEach((attr) => {
          if (
            ['d', 'points', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'viewBox', 'transform'].includes(
              attr.name
            )
          ) {
            el.setAttribute(attr.name, roundAttrNums(attr.value));
          }
        });
        Array.from(el.children).forEach(walkRound);
      };
      walkRound(svg);

      out = new XMLSerializer().serializeToString(svg);
    }
  } catch {
    // Fallback to regex cleanup if malformed XML
  }

  if (opts.collapseWhitespace) {
    out = out
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  return out;
}

interface SvgNodeSummary {
  tag: string;
  id?: string;
  childrenCount: number;
  depth: number;
}

interface SvgInspection {
  valid: boolean;
  error?: string;
  width: number;
  height: number;
  viewBox: string;
  totalElements: number;
  tagCounts: [string, number][];
  colors: string[];
  gradients: string[];
  a11y: { hasTitle: boolean; hasAriaOrRole: boolean };
  nodes: SvgNodeSummary[];
}

function parseSvgIntrinsicSize(svgEl: Element): { width: number; height: number; viewBox: string } {
  const vb = svgEl.getAttribute('viewBox') || '';
  const vbParts = vb
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const vbW = vbParts.length === 4 && vbParts[2] > 0 ? vbParts[2] : 0;
  const vbH = vbParts.length === 4 && vbParts[3] > 0 ? vbParts[3] : 0;

  const parseLen = (raw: string | null) => {
    if (!raw) return 0;
    const n = parseFloat(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const w = parseLen(svgEl.getAttribute('width')) || vbW || 512;
  const h = parseLen(svgEl.getAttribute('height')) || vbH || 512;
  return { width: w, height: h, viewBox: vb || `0 0 ${w} ${h}` };
}

function inspectSvgString(raw: string): SvgInspection {
  if (!raw.trim()) {
    return {
      valid: false,
      error: 'Empty SVG input',
      width: 0,
      height: 0,
      viewBox: '',
      totalElements: 0,
      tagCounts: [],
      colors: [],
      gradients: [],
      a11y: { hasTitle: false, hasAriaOrRole: false },
      nodes: [],
    };
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, 'image/svg+xml');
  const err = doc.querySelector('parsererror');
  const root = doc.documentElement;
  if (err || !root || root.tagName.toLowerCase() !== 'svg') {
    return {
      valid: false,
      error: err?.textContent?.slice(0, 140) || 'Invalid SVG XML document',
      width: 0,
      height: 0,
      viewBox: '',
      totalElements: 0,
      tagCounts: [],
      colors: [],
      gradients: [],
      a11y: { hasTitle: false, hasAriaOrRole: false },
      nodes: [],
    };
  }

  const { width, height, viewBox } = parseSvgIntrinsicSize(root);
  const tagMap = new Map<string, number>();
  const colorSet = new Set<string>();
  const gradients: string[] = [];
  const nodes: SvgNodeSummary[] = [];
  let total = 0;

  const walk = (el: Element, depth: number) => {
    total++;
    const tag = el.tagName;
    tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    if (nodes.length < 80) {
      nodes.push({
        tag,
        id: el.getAttribute('id') || undefined,
        childrenCount: el.children.length,
        depth,
      });
    }
    if (tag === 'linearGradient' || tag === 'radialGradient') {
      gradients.push(`${tag}${el.getAttribute('id') ? ` #${el.getAttribute('id')}` : ''}`);
    }
    ['fill', 'stroke', 'stop-color'].forEach((attr) => {
      const val = el.getAttribute(attr)?.trim();
      if (val && val !== 'none' && val !== 'transparent' && !val.startsWith('url(')) {
        colorSet.add(val);
      }
    });
    Array.from(el.children).forEach((child) => walk(child, depth + 1));
  };

  walk(root, 0);

  return {
    valid: true,
    width,
    height,
    viewBox,
    totalElements: total,
    tagCounts: Array.from(tagMap.entries()).sort((a, b) => b[1] - a[1]),
    colors: Array.from(colorSet),
    gradients,
    a11y: {
      hasTitle: Boolean(root.querySelector('title')),
      hasAriaOrRole: Boolean(
        root.getAttribute('role') === 'img' ||
          root.getAttribute('aria-label') ||
          root.getAttribute('aria-labelledby')
      ),
    },
    nodes,
  };
}

// --- Typography / Font Pairing Data ---
const FONT_PAIRINGS = [
  {
    id: 'editorial-contrast',
    name: 'Editorial Contrast',
    heading: 'Georgia, "Times New Roman", serif',
    body: '"Inter", system-ui, -apple-system, sans-serif',
    note: 'Classic high-contrast serif headings paired with clean neo-grotesque body.',
  },
  {
    id: 'brutalist-mono',
    name: 'Technical Brutalist',
    heading: 'ui-monospace, "SF Mono", Menlo, monospace',
    body: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    note: 'Crisp monospaced display headers paired with neutral UI body copy.',
  },
  {
    id: 'swiss-grotesk',
    name: 'Swiss Grotesk',
    heading: '"Helvetica Neue", Arial, system-ui, sans-serif',
    body: '"Helvetica Neue", Arial, system-ui, sans-serif',
    note: 'Tightly tracked heavy sans display with open, readable body rhythm.',
  },
  {
    id: 'literary-serif',
    name: 'Literary Double Serif',
    heading: 'Palatino, "Book Antiqua", Georgia, serif',
    body: 'Georgia, Cambria, "Times New Roman", serif',
    note: 'Warm long-form publishing feel suited for essays and magazines.',
  },
  {
    id: 'geometric-modern',
    name: 'Geometric Modern',
    heading: '"Trebuchet MS", "Avenir Next", system-ui, sans-serif',
    body: '"Verdana", "Segoe UI", system-ui, sans-serif',
    note: 'Friendly geometric forms with wide counters for product marketing.',
  },
  {
    id: 'code-docs',
    name: 'Developer Docs',
    heading: '"Inter", -apple-system, BlinkMacSystemFont, sans-serif',
    body: 'ui-monospace, "JetBrains Mono", Menlo, monospace',
    note: 'Clean documentation headings with precision monospaced technical prose.',
  },
];

const TYPE_RATIOS = [
  { label: '1.067 — Minor Second', value: 1.067 },
  { label: '1.125 — Major Second', value: 1.125 },
  { label: '1.200 — Minor Third', value: 1.2 },
  { label: '1.250 — Major Third', value: 1.25 },
  { label: '1.333 — Perfect Fourth', value: 1.333 },
  { label: '1.414 — Augmented Fourth', value: 1.414 },
  { label: '1.500 — Perfect Fifth', value: 1.5 },
  { label: '1.618 — Golden Ratio', value: 1.618 },
];

const PHI = 1.618033988749895;

function getEnglishFontName(loc?: opentype.LocalizedName): string {
  if (!loc) return '—';
  if (loc.en) return loc.en;
  const vals = Object.values(loc);
  return vals[0] || '—';
}

const TypographySvgLayoutEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const [mode, setMode] = useState<TypoSvgMode>(() => resolveMode(tool));

  useEffect(() => {
    setMode(resolveMode(tool));
  }, [tool.slug, tool.preset]);

  // --- Shared SVG Studio State ---
  const [svgCode, setSvgCode] = useState<string>(SAMPLE_SVG);
  const [svgStudioTab, setSvgStudioTab] = useState<'optimize' | 'export' | 'inspect'>('optimize');
  const [svgOpts, setSvgOpts] = useState<SvgOptimizeOptions>({
    stripXmlDecl: true,
    removeComments: true,
    stripMetadata: true,
    removeEmptyGroups: true,
    roundPrecision: 2,
    collapseWhitespace: true,
    removeDimensions: false,
  });

  // --- SVG to PNG State ---
  const [svgScalePreset, setSvgScalePreset] = useState<'1x' | '2x' | '4x' | 'custom'>('2x');
  const [svgOutW, setSvgOutW] = useState<number>(480);
  const [svgOutH, setSvgOutH] = useState<number>(480);
  const [svgOutFmt, setSvgOutFmt] = useState<'image/png' | 'image/webp' | 'image/jpeg'>('image/png');
  const [svgTransparent, setSvgTransparent] = useState<boolean>(true);
  const [svgBgColor, setSvgBgColor] = useState<string>('#FFFFFF');

  // --- Type Scale State ---
  const [tsBase, setTsBase] = useState<number>(16);
  const [tsRatio, setTsRatio] = useState<number>(1.25);
  const [tsStepsUp, setTsStepsUp] = useState<number>(6);
  const [tsStepsDown, setTsStepsDown] = useState<number>(2);
  const [tsUnit, setTsUnit] = useState<'rem' | 'px'>('rem');
  const [tsPreviewText, setTsPreviewText] = useState<string>('The quick brown fox jumps over the lazy dog');
  const [tsExportFmt, setTsExportFmt] = useState<'css' | 'tailwind' | 'scss'>('css');

  // --- Font Pairing State ---
  const [fpId, setFpId] = useState<string>(FONT_PAIRINGS[0].id);
  const [fpHeadline, setFpHeadline] = useState<string>('Design Systems Built on Clear Hierarchy');
  const [fpBody, setFpBody] = useState<string>(
    'Good typography creates effortless visual rhythm. Adjusting scale, line height, and tracking lets readers scan headings quickly and stay comfortable through long paragraphs.'
  );
  const [fpHeadSize, setFpHeadSize] = useState<number>(38);
  const [fpHeadWeight, setFpHeadWeight] = useState<number>(800);
  const [fpHeadLineHeight, setFpHeadLineHeight] = useState<number>(1.15);
  const [fpBodySize, setFpBodySize] = useState<number>(16);
  const [fpBodyLineHeight, setFpBodyLineHeight] = useState<number>(1.65);
  const [fpTracking, setFpTracking] = useState<number>(-0.02);

  // --- Font Inspector (opentype.js) State ---
  const [loadedFont, setLoadedFont] = useState<opentype.Font | null>(null);
  const [fontFileName, setFontFileName] = useState<string>('');
  const [fontError, setFontError] = useState<string>('');
  const [fontPreviewText, setFontPreviewText] = useState<string>('Hamburgefontsiv 0123456789');
  const [fontPreviewSize, setFontPreviewSize] = useState<number>(56);
  const [fontShowMetrics, setFontShowMetrics] = useState<boolean>(true);
  const [glyphSearch, setGlyphSearch] = useState<string>('');
  const [glyphPage, setGlyphPage] = useState<number>(0);
  const [selectedGlyphIdx, setSelectedGlyphIdx] = useState<number | null>(null);
  const fontCanvasRef = useRef<HTMLCanvasElement>(null);

  // --- Spacing Calculator State ---
  const [spBase, setSpBase] = useState<number>(4);
  const [spMode, setSpMode] = useState<'linear' | 'geometric' | 'tailwind' | 'fibonacci'>('tailwind');
  const [spSteps, setSpSteps] = useState<number>(10);
  const [spRoot, setSpRoot] = useState<number>(16);
  const [spExportFmt, setSpExportFmt] = useState<'css' | 'tailwind' | 'json'>('css');

  // --- Clamp Generator State ---
  const [clProp, setClProp] = useState<string>('font-size');
  const [clMinVal, setClMinVal] = useState<number>(18);
  const [clMaxVal, setClMaxVal] = useState<number>(48);
  const [clMinVw, setClMinVw] = useState<number>(375);
  const [clMaxVw, setClMaxVw] = useState<number>(1440);
  const [clRoot, setClRoot] = useState<number>(16);
  const [clSimVw, setClSimVw] = useState<number>(900);

  // --- Responsive Font Calculator State ---
  const [rfMinBase, setRfMinBase] = useState<number>(15);
  const [rfMaxBase, setRfMaxBase] = useState<number>(18);
  const [rfMinRatio, setRfMinRatio] = useState<number>(1.15);
  const [rfMaxRatio, setRfMaxRatio] = useState<number>(1.333);
  const [rfMinVw, setRfMinVw] = useState<number>(375);
  const [rfMaxVw, setRfMaxVw] = useState<number>(1440);
  const [rfSimVw, setRfSimVw] = useState<number>(1024);

  // --- PX to REM State ---
  const [pxRoot, setPxRoot] = useState<number>(16);
  const [pxParentEm, setPxParentEm] = useState<number>(16);
  const [pxValue, setPxValue] = useState<number>(24);
  const [batchCssIn, setBatchCssIn] = useState<string>(
    `.card {\n  padding: 24px 32px;\n  font-size: 16px;\n  border-radius: 8px;\n  gap: 12px;\n}`
  );
  const [batchDir, setBatchDir] = useState<'px-to-rem' | 'rem-to-px'>('px-to-rem');

  // --- Viewport Calculator State ---
  const [vpW, setVpW] = useState<number>(1440);
  const [vpH, setVpH] = useState<number>(900);
  const [vpPx, setVpPx] = useState<number>(72);

  // --- Grid Calculator State ---
  const [grCols, setGrCols] = useState<number>(12);
  const [grWidth, setGrWidth] = useState<number>(1200);
  const [grGutter, setGrGutter] = useState<number>(24);
  const [grMargin, setGrMargin] = useState<number>(32);
  const [grRowGap, setGrRowGap] = useState<number>(24);

  // --- Golden Ratio State ---
  const [goldA, setGoldA] = useState<number>(1000);
  const [goldFibCount, setGoldFibCount] = useState<number>(10);

  // Load initialText if SVG
  useEffect(() => {
    if (initialText && initialText.includes('<svg')) {
      setSvgCode(initialText);
    }
  }, [initialText]);

  // Handle dropped SVG file
  const handleSvgFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      const text = await f.text();
      setSvgCode(text);
      showToast(`Loaded ${f.name}`);
    },
    [showToast]
  );

  // Handle dropped Font file
  const handleFontFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      setFontError('');
      setFontFileName(f.name);
      if (f.name.toLowerCase().endsWith('.woff2')) {
        setLoadedFont(null);
        setFontError('WOFF2 compression is not decoded by opentype.js in-browser. Please drop a .ttf, .otf, or .woff file.');
        return;
      }
      try {
        const buffer = await f.arrayBuffer();
        const font = opentype.parse(buffer);
        setLoadedFont(font);
        setGlyphPage(0);
        setSelectedGlyphIdx(font.numGlyphs > 0 ? 0 : null);
        showToast(`Parsed ${getEnglishFontName(font.names.fullName)} (${font.numGlyphs} glyphs)`);
      } catch (err) {
        setLoadedFont(null);
        setFontError(err instanceof Error ? err.message : 'Failed to parse font binary');
      }
    },
    [showToast]
  );

  // --- SVG Computed ---
  const optimizedSvg = useMemo(() => optimizeSvgString(svgCode, svgOpts), [svgCode, svgOpts]);
  const svgInspection = useMemo(() => inspectSvgString(svgCode), [svgCode]);

  const svgBytesOrig = useMemo(() => new Blob([svgCode]).size, [svgCode]);
  const svgBytesOpt = useMemo(() => new Blob([optimizedSvg]).size, [optimizedSvg]);
  const svgSavedPct = svgBytesOrig > 0 ? (((svgBytesOrig - svgBytesOpt) / svgBytesOrig) * 100).toFixed(1) : '0.0';

  const svgPreviewSrc = useMemo(() => {
    if (!svgInspection.valid) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      mode === 'svg-optimizer' || (mode === 'svg-tools' && svgStudioTab === 'optimize')
        ? optimizedSvg
        : svgCode
    )}`;
  }, [svgInspection.valid, mode, svgStudioTab, optimizedSvg, svgCode]);

  // Sync SVG export dimensions when intrinsic size or scale preset changes
  useEffect(() => {
    if (!svgInspection.valid || svgScalePreset === 'custom') return;
    const mult = svgScalePreset === '1x' ? 1 : svgScalePreset === '2x' ? 2 : 4;
    setSvgOutW(Math.max(16, Math.round(svgInspection.width * mult)));
    setSvgOutH(Math.max(16, Math.round(svgInspection.height * mult)));
  }, [svgInspection.valid, svgInspection.width, svgInspection.height, svgScalePreset]);

  const exportSvgToRasterBlob = useCallback(async (): Promise<Blob | null> => {
    if (!svgInspection.valid) return null;
    const w = clamp(Math.round(svgOutW) || 512, 16, 8192);
    const h = clamp(Math.round(svgOutH) || 512, 16, 8192);

    // Ensure explicit width/height on cloned SVG for clean browser rasterization
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgCode, 'image/svg+xml');
    const svgEl = doc.documentElement;
    svgEl.setAttribute('width', String(w));
    svgEl.setAttribute('height', String(h));
    if (!svgEl.getAttribute('viewBox')) {
      svgEl.setAttribute('viewBox', `0 0 ${svgInspection.width} ${svgInspection.height}`);
    }
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('SVG rasterization failed'));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      if (!svgTransparent || svgOutFmt === 'image/jpeg') {
        ctx.fillStyle = svgBgColor;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      return await new Promise((resolve) =>
        canvas.toBlob((out) => resolve(out), svgOutFmt, 0.94)
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }, [svgCode, svgInspection, svgOutW, svgOutH, svgTransparent, svgOutFmt, svgBgColor]);

  // --- Type Scale Computed ---
  const typeScaleRows = useMemo(() => {
    const names = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl'];
    const rows: { token: string; step: number; px: number; rem: number }[] = [];
    for (let i = tsStepsUp; i >= -tsStepsDown; i--) {
      const px = tsBase * Math.pow(tsRatio, i);
      const rem = px / 16;
      const nameIdx = i + 2;
      const token = names[nameIdx] ?? (i > 0 ? `step-${i}` : `sub-${Math.abs(i)}`);
      rows.push({ token, step: i, px, rem });
    }
    return rows;
  }, [tsBase, tsRatio, tsStepsUp, tsStepsDown]);

  const typeScaleCode = useMemo(() => {
    const fmt = (r: { px: number; rem: number }) =>
      tsUnit === 'rem' ? `${Number(r.rem.toFixed(3))}rem` : `${Number(r.px.toFixed(2))}px`;
    if (tsExportFmt === 'css') {
      return `:root {\n${typeScaleRows.map((r) => `  --text-${r.token}: ${fmt(r)};`).join('\n')}\n}`;
    }
    if (tsExportFmt === 'tailwind') {
      return `fontSize: {\n${typeScaleRows.map((r) => `  '${r.token}': '${fmt(r)}',`).join('\n')}\n}`;
    }
    return typeScaleRows.map((r) => `$text-${r.token}: ${fmt(r)};`).join('\n');
  }, [typeScaleRows, tsUnit, tsExportFmt]);

  // --- Font Pairing Computed ---
  const activePairing = useMemo(
    () => FONT_PAIRINGS.find((p) => p.id === fpId) ?? FONT_PAIRINGS[0],
    [fpId]
  );
  const pairingCss = useMemo(
    () =>
      `h1, h2, h3 {\n  font-family: ${activePairing.heading};\n  font-size: ${fpHeadSize}px;\n  font-weight: ${fpHeadWeight};\n  line-height: ${fpHeadLineHeight};\n  letter-spacing: ${fpTracking}em;\n}\n\nbody, p {\n  font-family: ${activePairing.body};\n  font-size: ${fpBodySize}px;\n  line-height: ${fpBodyLineHeight};\n}`,
    [activePairing, fpHeadSize, fpHeadWeight, fpHeadLineHeight, fpTracking, fpBodySize, fpBodyLineHeight]
  );

  // --- Font Inspector Canvas & Glyphs ---
  useEffect(() => {
    if (mode !== 'font-inspector' || !loadedFont) return;
    const canvas = fontCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 720;
    const cssH = 160;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    ctx.fillStyle = '#F8F5EE';
    ctx.fillRect(0, 0, cssW, cssH);

    const baselineY = Math.round(cssH * 0.7);
    if (fontShowMetrics) {
      loadedFont.drawMetrics(ctx, fontPreviewText || 'Sample', 20, baselineY, fontPreviewSize);
    }
    loadedFont.draw(ctx, fontPreviewText || 'Sample', 20, baselineY, fontPreviewSize);
  }, [mode, loadedFont, fontPreviewText, fontPreviewSize, fontShowMetrics]);

  const filteredGlyphs = useMemo(() => {
    if (!loadedFont) return [];
    const total = loadedFont.numGlyphs;
    const q = glyphSearch.trim().toLowerCase();
    const list: { index: number; name: string; unicode?: number; char: string; advanceWidth: number }[] = [];
    for (let i = 0; i < total; i++) {
      const g = loadedFont.glyphs.get(i);
      const name = g.name || `glyph-${i}`;
      const uni = g.unicode;
      const uniHex = uni !== undefined ? `u+${uni.toString(16).toLowerCase().padStart(4, '0')}` : '';
      const char = uni !== undefined && uni >= 32 ? String.fromCodePoint(uni) : '';
      if (q) {
        if (!name.toLowerCase().includes(q) && !uniHex.includes(q) && char.toLowerCase() !== q) {
          continue;
        }
      }
      list.push({
        index: i,
        name,
        unicode: uni,
        char,
        advanceWidth: g.advanceWidth ?? 0,
      });
      if (!q && list.length >= 4000) break;
    }
    return list;
  }, [loadedFont, glyphSearch]);

  const GLYPHS_PER_PAGE = 60;
  const totalGlyphPages = Math.max(1, Math.ceil(filteredGlyphs.length / GLYPHS_PER_PAGE));
  const pagedGlyphs = useMemo(
    () => filteredGlyphs.slice(glyphPage * GLYPHS_PER_PAGE, (glyphPage + 1) * GLYPHS_PER_PAGE),
    [filteredGlyphs, glyphPage]
  );

  const selectedGlyphDetails = useMemo(() => {
    if (!loadedFont || selectedGlyphIdx === null) return null;
    const g = loadedFont.glyphs.get(selectedGlyphIdx);
    const path = g.getPath(12, 84, 72);
    const pathData = path.toPathData(2);
    const bbox = g.getBoundingBox();
    return {
      index: selectedGlyphIdx,
      name: g.name || `glyph-${selectedGlyphIdx}`,
      unicode: g.unicode,
      unicodeHex:
        g.unicode !== undefined
          ? `U+${g.unicode.toString(16).toUpperCase().padStart(4, '0')}`
          : 'None',
      advanceWidth: g.advanceWidth ?? 0,
      leftSideBearing: g.leftSideBearing ?? 0,
      bbox: `${Math.round(bbox.x1)}, ${Math.round(bbox.y1)} → ${Math.round(bbox.x2)}, ${Math.round(bbox.y2)}`,
      pathData,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 110" width="110" height="110">\n  <path d="${pathData}" fill="#2B2A27"/>\n</svg>`,
    };
  }, [loadedFont, selectedGlyphIdx]);

  // --- Spacing Scale Computed ---
  const spacingRows = useMemo(() => {
    const mults: number[] = [];
    if (spMode === 'linear') {
      for (let i = 1; i <= spSteps; i++) mults.push(i);
    } else if (spMode === 'geometric') {
      for (let i = 0; i < spSteps; i++) mults.push(Math.pow(2, i * 0.5));
    } else if (spMode === 'fibonacci') {
      let a = 1;
      let b = 1;
      for (let i = 0; i < spSteps; i++) {
        mults.push(a);
        [a, b] = [b, a + b];
      }
    } else {
      const tw = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40];
      for (let i = 0; i < Math.min(spSteps, tw.length); i++) mults.push(tw[i]);
    }
    return mults.map((m, idx) => {
      const px = Math.round(spBase * m * 100) / 100;
      const rem = +(px / spRoot).toFixed(4);
      const token = spMode === 'tailwind' ? String(m).replace('.', '_') : String(idx + 1);
      return { token, px, rem };
    });
  }, [spBase, spMode, spSteps, spRoot]);

  const spacingCode = useMemo(() => {
    if (spExportFmt === 'css') {
      return `:root {\n${spacingRows.map((r) => `  --space-${r.token}: ${r.rem}rem; /* ${r.px}px */`).join('\n')}\n}`;
    }
    if (spExportFmt === 'tailwind') {
      return `spacing: {\n${spacingRows.map((r) => `  '${r.token}': '${r.rem}rem',`).join('\n')}\n}`;
    }
    return JSON.stringify(
      Object.fromEntries(spacingRows.map((r) => [r.token, { px: r.px, rem: `${r.rem}rem` }])),
      null,
      2
    );
  }, [spacingRows, spExportFmt]);

  // --- Clamp Calculator ---
  const buildClampFormula = useCallback(
    (minPx: number, maxPx: number, minVw: number, maxVw: number, rootPx: number) => {
      const vwSpan = Math.max(1, maxVw - minVw);
      const slope = (maxPx - minPx) / vwSpan;
      const yAxisIntersection = -minVw * slope + minPx;
      const minRem = +(minPx / rootPx).toFixed(4);
      const maxRem = +(maxPx / rootPx).toFixed(4);
      const intRem = +(yAxisIntersection / rootPx).toFixed(4);
      const slopeVw = +(slope * 100).toFixed(4);
      const preferred = `${intRem}rem + ${slopeVw}vw`;
      const lo = Math.min(minRem, maxRem);
      const hi = Math.max(minRem, maxRem);
      return `clamp(${lo}rem, ${preferred}, ${hi}rem)`;
    },
    []
  );

  const clampExpr = useMemo(
    () => buildClampFormula(clMinVal, clMaxVal, clMinVw, clMaxVw, clRoot),
    [buildClampFormula, clMinVal, clMaxVal, clMinVw, clMaxVw, clRoot]
  );

  const clampSimPx = useMemo(() => {
    if (clSimVw <= clMinVw) return clMinVal;
    if (clSimVw >= clMaxVw) return clMaxVal;
    const t = (clSimVw - clMinVw) / Math.max(1, clMaxVw - clMinVw);
    return clMinVal + t * (clMaxVal - clMinVal);
  }, [clSimVw, clMinVw, clMaxVw, clMinVal, clMaxVal]);

  // --- Responsive Font Scale ---
  const respFontRows = useMemo(() => {
    const levels = [
      { tag: 'h1', pow: 5 },
      { tag: 'h2', pow: 4 },
      { tag: 'h3', pow: 3 },
      { tag: 'h4', pow: 2 },
      { tag: 'h5', pow: 1 },
      { tag: 'h6', pow: 0.5 },
      { tag: 'body', pow: 0 },
      { tag: 'small', pow: -1 },
    ];
    return levels.map(({ tag, pow }) => {
      const minPx = +(rfMinBase * Math.pow(rfMinRatio, pow)).toFixed(2);
      const maxPx = +(rfMaxBase * Math.pow(rfMaxRatio, pow)).toFixed(2);
      const clampVal = buildClampFormula(minPx, maxPx, rfMinVw, rfMaxVw, 16);
      const t = clamp((rfSimVw - rfMinVw) / Math.max(1, rfMaxVw - rfMinVw), 0, 1);
      const currentPx = minPx + t * (maxPx - minPx);
      return { tag, minPx, maxPx, currentPx, clampVal };
    });
  }, [rfMinBase, rfMaxBase, rfMinRatio, rfMaxRatio, rfMinVw, rfMaxVw, rfSimVw, buildClampFormula]);

  const respFontCss = useMemo(
    () => respFontRows.map((r) => `${r.tag} {\n  font-size: ${r.clampVal};\n}`).join('\n\n'),
    [respFontRows]
  );

  // --- Batch PX <-> REM ---
  const batchCssOut = useMemo(() => {
    const root = Math.max(1, pxRoot);
    if (batchDir === 'px-to-rem') {
      return batchCssIn.replace(/(-?\d*\.?\d+)px\b/g, (_, num) => {
        const rem = +(parseFloat(num) / root).toFixed(4);
        return `${rem}rem`;
      });
    }
    return batchCssIn.replace(/(-?\d*\.?\d+)rem\b/g, (_, num) => {
      const px = +(parseFloat(num) * root).toFixed(2);
      return `${px}px`;
    });
  }, [batchCssIn, batchDir, pxRoot]);

  // --- Grid Calculator ---
  const gridMetrics = useMemo(() => {
    const usable = Math.max(0, grWidth - grMargin * 2 - grGutter * Math.max(0, grCols - 1));
    const colWidth = grCols > 0 ? usable / grCols : 0;
    const spans = Array.from({ length: Math.min(grCols, 12) }, (_, i) => {
      const span = i + 1;
      const w = colWidth * span + grGutter * (span - 1);
      return { span, width: +w.toFixed(2) };
    });
    const css = `.grid-container {\n  max-width: ${grWidth}px;\n  margin-inline: auto;\n  padding-inline: ${grMargin}px;\n  display: grid;\n  grid-template-columns: repeat(${grCols}, minmax(0, 1fr));\n  column-gap: ${grGutter}px;\n  row-gap: ${grRowGap}px;\n}`;
    return { colWidth, spans, css };
  }, [grCols, grWidth, grGutter, grMargin, grRowGap]);

  // --- Golden Ratio ---
  const goldenMetrics = useMemo(() => {
    const b = goldA / PHI;
    const total = goldA + b;
    const scale = [-2, -1, 0, 1, 2, 3].map((p) => ({
      step: p,
      value: +(goldA * Math.pow(PHI, p)).toFixed(2),
    }));
    const fib: number[] = [];
    let x = 1;
    let y = 1;
    for (let i = 0; i < goldFibCount; i++) {
      fib.push(x);
      [x, y] = [y, x + y];
    }
    return { b, total, scale, fib };
  }, [goldA, goldFibCount]);

  // Status updates
  useEffect(() => {
    if (mode === 'svg-optimizer') {
      onStatusChange?.(`${formatBytes(svgBytesOrig)} → ${formatBytes(svgBytesOpt)} (${svgSavedPct}% saved)`);
    } else if (mode === 'svg-to-png') {
      onStatusChange?.(`Export ${svgOutW}×${svgOutH}px (${svgOutFmt.replace('image/', '').toUpperCase()})`);
    } else if (mode === 'svg-inspector') {
      onStatusChange?.(svgInspection.valid ? `${svgInspection.totalElements} nodes · viewBox ${svgInspection.viewBox}` : 'Invalid SVG');
    } else if (mode === 'font-inspector') {
      onStatusChange?.(loadedFont ? `${getEnglishFontName(loadedFont.names.fullName)} · ${loadedFont.numGlyphs} glyphs` : 'Drop a TTF/OTF/WOFF font');
    } else if (mode === 'clamp-generator') {
      onStatusChange?.(clampExpr);
    } else {
      onStatusChange?.(`Design tool · ${mode}`);
    }
  }, [
    mode,
    svgBytesOrig,
    svgBytesOpt,
    svgSavedPct,
    svgOutW,
    svgOutH,
    svgOutFmt,
    svgInspection,
    loadedFont,
    clampExpr,
    onStatusChange,
  ]);

  const isSvgMode =
    mode === 'svg-tools' || mode === 'svg-optimizer' || mode === 'svg-to-png' || mode === 'svg-inspector';

  const activeSvgSubView =
    mode === 'svg-optimizer'
      ? 'optimize'
      : mode === 'svg-to-png'
      ? 'export'
      : mode === 'svg-inspector'
      ? 'inspect'
      : svgStudioTab;

  return (
    <div className="space-y-5">
      {isSvgMode && (
        <div className="space-y-5">
          {mode === 'svg-tools' && (
            <BrutalTabs
              tabs={[
                { id: 'optimize', label: 'Optimize SVG' },
                { id: 'export', label: 'Export PNG / WebP' },
                { id: 'inspect', label: 'Inspect DOM & Colors' },
              ]}
              active={svgStudioTab}
              onChange={(id) => setSvgStudioTab(id as 'optimize' | 'export' | 'inspect')}
            />
          )}

          <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
            <BrutalCard className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCode2 className="h-4 w-4" />
                  <span className="mono-label text-[var(--ink-2)]">SVG Source</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-[var(--ink-3)]">
                    {formatBytes(svgBytesOrig)}
                  </span>
                  <BrutalButton
                    type="button"
                    size="sm"
                    onClick={() => setSvgCode(SAMPLE_SVG)}
                  >
                    Sample
                  </BrutalButton>
                </div>
              </div>
              <FileDropzone
                compact
                accept=".svg,image/svg+xml"
                initialFile={initialFile}
                title="Drop .svg file here"
                subtitle="Or paste SVG markup below"
                onFiles={(files) => void handleSvgFiles(files)}
              />
              <textarea
                value={svgCode}
                onChange={(e) => setSvgCode(e.target.value)}
                rows={10}
                spellCheck={false}
                className="brutal-textarea w-full font-mono text-xs leading-relaxed"
                placeholder="<svg ...>...</svg>"
              />
            </BrutalCard>

            <div className="space-y-4">
              <BrutalCard className="space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">Live Preview</span>
                  <span className="font-mono text-xs text-[var(--ink-3)]">
                    {svgInspection.valid
                      ? `${svgInspection.width}×${svgInspection.height} · ${svgInspection.viewBox}`
                      : 'Invalid SVG'}
                  </span>
                </div>
                <div className="checker-bg flex h-56 items-center justify-center overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] p-4">
                  {svgPreviewSrc ? (
                    <img
                      src={svgPreviewSrc}
                      alt="SVG preview"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="font-mono text-xs text-[var(--danger)]">
                      {svgInspection.error || 'Invalid SVG'}
                    </span>
                  )}
                </div>
              </BrutalCard>

              {activeSvgSubView === 'optimize' && (
                <BrutalCard className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="mono-label text-[var(--ink-2)]">Optimizer Options</span>
                    <span className="rounded-[var(--r-sm)] border border-[var(--ink)] bg-[var(--mint)] px-2 py-0.5 font-mono text-xs font-bold text-[#1b1b1a]">
                      {formatBytes(svgBytesOrig)} → {formatBytes(svgBytesOpt)} ({svgSavedPct}% saved)
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <BrutalToggle
                      label="Strip XML / DOCTYPE"
                      checked={svgOpts.stripXmlDecl}
                      onChange={(stripXmlDecl) => setSvgOpts((o) => ({ ...o, stripXmlDecl }))}
                    />
                    <BrutalToggle
                      label="Remove Comments"
                      checked={svgOpts.removeComments}
                      onChange={(removeComments) => setSvgOpts((o) => ({ ...o, removeComments }))}
                    />
                    <BrutalToggle
                      label="Strip Metadata / Editor NS"
                      checked={svgOpts.stripMetadata}
                      onChange={(stripMetadata) => setSvgOpts((o) => ({ ...o, stripMetadata }))}
                    />
                    <BrutalToggle
                      label="Remove Empty Groups"
                      checked={svgOpts.removeEmptyGroups}
                      onChange={(removeEmptyGroups) =>
                        setSvgOpts((o) => ({ ...o, removeEmptyGroups }))
                      }
                    />
                    <BrutalToggle
                      label="Collapse Whitespace"
                      checked={svgOpts.collapseWhitespace}
                      onChange={(collapseWhitespace) =>
                        setSvgOpts((o) => ({ ...o, collapseWhitespace }))
                      }
                    />
                    <BrutalToggle
                      label="Remove Width / Height"
                      checked={svgOpts.removeDimensions}
                      onChange={(removeDimensions) =>
                        setSvgOpts((o) => ({ ...o, removeDimensions }))
                      }
                    />
                  </div>
                  <BrutalSlider
                    label="Numeric Precision"
                    value={svgOpts.roundPrecision}
                    min={0}
                    max={5}
                    unit=" dec"
                    onChange={(roundPrecision) => setSvgOpts((o) => ({ ...o, roundPrecision }))}
                  />
                </BrutalCard>
              )}

              {activeSvgSubView === 'export' && (
                <BrutalCard className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="mono-label text-[var(--ink-2)]">Raster Export</span>
                    <div className="flex gap-1.5">
                      {(['1x', '2x', '4x', 'custom'] as const).map((sc) => (
                        <BrutalButton
                          key={sc}
                          type="button"
                          size="sm"
                          variant={svgScalePreset === sc ? 'primary' : 'default'}
                          onClick={() => setSvgScalePreset(sc)}
                        >
                          {sc}
                        </BrutalButton>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <BrutalInput
                      label="Width (px)"
                      type="number"
                      min={16}
                      max={8192}
                      value={svgOutW}
                      onChange={(e) => {
                        setSvgScalePreset('custom');
                        setSvgOutW(clamp(Number(e.target.value) || 16, 16, 8192));
                      }}
                    />
                    <BrutalInput
                      label="Height (px)"
                      type="number"
                      min={16}
                      max={8192}
                      value={svgOutH}
                      onChange={(e) => {
                        setSvgScalePreset('custom');
                        setSvgOutH(clamp(Number(e.target.value) || 16, 16, 8192));
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3 items-end">
                    <BrutalSelect
                      label="Format"
                      value={svgOutFmt}
                      onChange={(e) =>
                        setSvgOutFmt(e.target.value as 'image/png' | 'image/webp' | 'image/jpeg')
                      }
                    >
                      <option value="image/png">PNG (Lossless)</option>
                      <option value="image/webp">WebP</option>
                      <option value="image/jpeg">JPEG</option>
                    </BrutalSelect>
                    <DownloadButton
                      label={`Download ${svgOutFmt.replace('image/', '').toUpperCase()}`}
                      size="md"
                      filename={`export-${svgOutW}x${svgOutH}.${
                        svgOutFmt === 'image/jpeg' ? 'jpg' : svgOutFmt === 'image/webp' ? 'webp' : 'png'
                      }`}
                      disabled={!svgInspection.valid}
                      getBlob={exportSvgToRasterBlob}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <BrutalToggle
                      label="Transparent Background"
                      checked={svgTransparent && svgOutFmt !== 'image/jpeg'}
                      onChange={setSvgTransparent}
                    />
                    {(!svgTransparent || svgOutFmt === 'image/jpeg') && (
                      <input
                        type="color"
                        value={svgBgColor}
                        onChange={(e) => setSvgBgColor(e.target.value.toUpperCase())}
                        className="h-9 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                      />
                    )}
                  </div>
                </BrutalCard>
              )}

              {activeSvgSubView === 'inspect' && (
                <BrutalCard className="space-y-3 p-4">
                  <div className="mono-label text-[var(--ink-2)]">SVG Inspector</div>
                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">
                      <div className="text-[10px] text-[var(--ink-3)]">DIMENSIONS</div>
                      <div className="font-bold">
                        {svgInspection.width}×{svgInspection.height}
                      </div>
                    </div>
                    <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">
                      <div className="text-[10px] text-[var(--ink-3)]">VIEWBOX</div>
                      <div className="truncate font-bold">{svgInspection.viewBox}</div>
                    </div>
                    <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">
                      <div className="text-[10px] text-[var(--ink-3)]">ELEMENTS</div>
                      <div className="font-bold">{svgInspection.totalElements}</div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-bold text-[var(--ink-2)]">Element Tags</div>
                    <div className="flex flex-wrap gap-1.5">
                      {svgInspection.tagCounts.map(([tag, count]) => (
                        <span
                          key={tag}
                          className="rounded border border-[var(--ink)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-xs font-bold"
                        >
                          &lt;{tag}&gt; ×{count}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-bold text-[var(--ink-2)]">
                      Extracted Colors ({svgInspection.colors.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {svgInspection.colors.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(c);
                            showToast(`Copied ${c}`);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--ink)] bg-[var(--field)] px-2 py-1 font-mono text-xs font-bold"
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-[var(--ink)]"
                            style={{ backgroundColor: c }}
                          />
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {svgInspection.a11y.hasTitle ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-[var(--warning)]" />
                      )}
                      &lt;title&gt; element
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {svgInspection.a11y.hasAriaOrRole ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-[var(--warning)]" />
                      )}
                      role=&quot;img&quot; / aria-label
                    </span>
                    {svgInspection.gradients.length > 0 && (
                      <span className="font-mono text-[var(--ink-2)]">
                        Gradients: {svgInspection.gradients.join(', ')}
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="mb-1 text-xs font-bold text-[var(--ink-2)]">Node Tree</div>
                    <div className="max-h-40 overflow-auto rounded border border-[var(--line-mid)] bg-[var(--field)] p-2 font-mono text-[11px]">
                      {svgInspection.nodes.map((n, idx) => (
                        <div key={idx} style={{ paddingLeft: `${n.depth * 14}px` }}>
                          &lt;{n.tag}
                          {n.id ? ` #${n.id}` : ''}&gt;
                        </div>
                      ))}
                    </div>
                  </div>
                </BrutalCard>
              )}
            </div>
          </div>

          {activeSvgSubView === 'optimize' && (
            <CodeOutput title="Optimized SVG" code={optimizedSvg} filename="optimized.svg" maxHeight="220px" />
          )}
        </div>
      )}

      {mode === 'type-scale' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSlider
              label="Base Size"
              value={tsBase}
              min={12}
              max={28}
              unit="px"
              onChange={setTsBase}
            />
            <BrutalSelect
              label="Ratio Preset"
              value={String(tsRatio)}
              onChange={(e) => setTsRatio(Number(e.target.value))}
            >
              {TYPE_RATIOS.map((r) => (
                <option key={r.value} value={String(r.value)}>
                  {r.label}
                </option>
              ))}
            </BrutalSelect>
            <BrutalInput
              label="Custom Ratio"
              type="number"
              step="0.01"
              min={1.01}
              max={2.5}
              value={tsRatio}
              onChange={(e) => setTsRatio(clamp(Number(e.target.value) || 1.25, 1.01, 2.5))}
            />
            <div className="grid grid-cols-2 gap-2">
              <BrutalSlider
                label="Steps Above"
                value={tsStepsUp}
                min={2}
                max={8}
                onChange={setTsStepsUp}
              />
              <BrutalSlider
                label="Steps Below"
                value={tsStepsDown}
                min={0}
                max={3}
                onChange={setTsStepsDown}
              />
            </div>
            <BrutalSelect
              label="Export Unit"
              value={tsUnit}
              onChange={(e) => setTsUnit(e.target.value as 'rem' | 'px')}
            >
              <option value="rem">rem</option>
              <option value="px">px</option>
            </BrutalSelect>
            <BrutalInput
              label="Preview Copy"
              value={tsPreviewText}
              onChange={(e) => setTsPreviewText(e.target.value)}
            />
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="divide-y divide-[var(--line-soft)] overflow-hidden p-4">
              {typeScaleRows.map((row) => (
                <div key={row.token} className="flex items-baseline gap-4 py-2.5">
                  <div className="w-28 shrink-0 font-mono text-xs text-[var(--ink-3)]">
                    <span className="font-bold text-[var(--ink)]">{row.token}</span> ·{' '}
                    {row.px.toFixed(1)}px
                  </div>
                  <div
                    className="truncate font-bold text-[var(--ink)]"
                    style={{ fontSize: `${clamp(row.px, 10, 84)}px`, lineHeight: 1.15 }}
                  >
                    {tsPreviewText || 'Sample Type'}
                  </div>
                </div>
              ))}
            </BrutalCard>

            <BrutalTabs
              tabs={[
                { id: 'css', label: 'CSS Variables' },
                { id: 'tailwind', label: 'Tailwind' },
                { id: 'scss', label: 'SCSS' },
              ]}
              active={tsExportFmt}
              onChange={(id) => setTsExportFmt(id as 'css' | 'tailwind' | 'scss')}
            />
            <CodeOutput
              title={`Type Scale (${tsExportFmt.toUpperCase()})`}
              code={typeScaleCode}
              filename={`type-scale.${tsExportFmt === 'tailwind' ? 'js' : tsExportFmt}`}
            />
          </div>
        </div>
      )}

      {mode === 'font-pairing' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-3 p-4">
            <BrutalSelect
              label="Curated Pairing"
              value={fpId}
              onChange={(e) => setFpId(e.target.value)}
            >
              {FONT_PAIRINGS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </BrutalSelect>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2.5 text-xs text-[var(--ink-2)]">
              {activePairing.note}
            </div>
            <BrutalInput
              label="Headline Text"
              value={fpHeadline}
              onChange={(e) => setFpHeadline(e.target.value)}
            />
            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[var(--ink-2)]">Body Copy</span>
              <textarea
                rows={3}
                value={fpBody}
                onChange={(e) => setFpBody(e.target.value)}
                className="brutal-textarea w-full text-xs"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <BrutalSlider
                label="Heading Size"
                value={fpHeadSize}
                min={20}
                max={68}
                unit="px"
                onChange={setFpHeadSize}
              />
              <BrutalSlider
                label="Heading Weight"
                value={fpHeadWeight}
                min={400}
                max={900}
                step={100}
                onChange={setFpHeadWeight}
              />
              <BrutalSlider
                label="Heading LH"
                value={fpHeadLineHeight}
                min={0.95}
                max={1.6}
                step={0.05}
                onChange={setFpHeadLineHeight}
              />
              <BrutalSlider
                label="Tracking"
                value={fpTracking}
                min={-0.06}
                max={0.12}
                step={0.01}
                unit="em"
                onChange={setFpTracking}
              />
              <BrutalSlider
                label="Body Size"
                value={fpBodySize}
                min={12}
                max={24}
                unit="px"
                onChange={setFpBodySize}
              />
              <BrutalSlider
                label="Body LH"
                value={fpBodyLineHeight}
                min={1.2}
                max={2.1}
                step={0.05}
                onChange={setFpBodyLineHeight}
              />
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="space-y-4 p-6">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">
                {activePairing.name}
              </div>
              <h2
                className="m-0 text-[var(--ink)]"
                style={{
                  fontFamily: activePairing.heading,
                  fontSize: `${fpHeadSize}px`,
                  fontWeight: fpHeadWeight,
                  lineHeight: fpHeadLineHeight,
                  letterSpacing: `${fpTracking}em`,
                }}
              >
                {fpHeadline}
              </h2>
              <p
                className="m-0 text-[var(--ink-2)]"
                style={{
                  fontFamily: activePairing.body,
                  fontSize: `${fpBodySize}px`,
                  lineHeight: fpBodyLineHeight,
                }}
              >
                {fpBody}
              </p>
            </BrutalCard>
            <CodeOutput title="Pairing CSS" code={pairingCss} filename="font-pairing.css" />
          </div>
        </div>
      )}

      {mode === 'font-inspector' && (
        <div className="space-y-5">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Type className="h-4 w-4" />
                <span className="mono-label text-[var(--ink-2)]">
                  OpenType / TrueType Font Inspector (opentype.js)
                </span>
              </div>
              {fontFileName && (
                <span className="font-mono text-xs font-bold text-[var(--ink)]">
                  {fontFileName}
                </span>
              )}
            </div>
            <FileDropzone
              compact
              accept=".ttf,.otf,.woff,font/ttf,font/otf,font/woff"
              initialFile={initialFile}
              title="Drop a .ttf, .otf, or .woff font file"
              subtitle="Parsed locally in your browser with opentype.js"
              onFiles={(files) => void handleFontFiles(files)}
            />
            {fontError && (
              <div className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--coral)] px-3 py-2 text-xs font-bold text-[#1b1b1a]">
                {fontError}
              </div>
            )}
          </BrutalCard>

          {loadedFont && (
            <>
              <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
                <BrutalCard className="space-y-3 p-4">
                  <div className="mono-label text-[var(--ink-2)]">Font Metadata & Metrics</div>
                  <div className="space-y-1.5 text-xs">
                    {[
                      ['Family', getEnglishFontName(loadedFont.names.fontFamily)],
                      ['Subfamily', getEnglishFontName(loadedFont.names.fontSubfamily)],
                      ['Full Name', getEnglishFontName(loadedFont.names.fullName)],
                      ['Version', getEnglishFontName(loadedFont.names.version)],
                      ['Designer', getEnglishFontName(loadedFont.names.designer)],
                      ['License', getEnglishFontName(loadedFont.names.license)],
                      ['Units / Em', String(loadedFont.unitsPerEm)],
                      ['Ascender / Descender', `${loadedFont.ascender} / ${loadedFont.descender}`],
                      ['Num Glyphs', String(loadedFont.numGlyphs)],
                      ['Outlines Format', loadedFont.outlinesFormat || 'truetype'],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-start justify-between gap-2 border-b border-[var(--line-soft)] pb-1"
                      >
                        <span className="font-bold text-[var(--ink-2)]">{k}</span>
                        <span className="max-w-[210px] truncate text-right font-mono text-[var(--ink)]" title={v}>
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-bold text-[var(--ink-2)]">
                      SFNT Tables ({Object.keys(loadedFont.tables ?? {}).length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {Object.keys(loadedFont.tables ?? {}).map((tbl) => (
                        <span
                          key={tbl}
                          className="rounded border border-[var(--line-mid)] bg-[var(--field)] px-1.5 py-0.5 font-mono text-[10px] font-bold"
                        >
                          {tbl}
                        </span>
                      ))}
                    </div>
                  </div>
                </BrutalCard>

                <BrutalCard className="space-y-3 p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <BrutalInput
                        label="Live Canvas Preview Text"
                        value={fontPreviewText}
                        onChange={(e) => setFontPreviewText(e.target.value)}
                      />
                    </div>
                    <div className="w-40">
                      <BrutalSlider
                        label="Size"
                        value={fontPreviewSize}
                        min={18}
                        max={110}
                        unit="px"
                        onChange={setFontPreviewSize}
                      />
                    </div>
                    <BrutalToggle
                      label="Metrics"
                      checked={fontShowMetrics}
                      onChange={setFontShowMetrics}
                    />
                  </div>
                  <div className="overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[#F8F5EE]">
                    <canvas ref={fontCanvasRef} className="block h-40 w-full" />
                  </div>
                </BrutalCard>
              </div>

              <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
                <BrutalCard className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="mono-label text-[var(--ink-2)]">
                      Glyph Browser ({filteredGlyphs.length} matching)
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--ink-3)]" />
                        <input
                          type="text"
                          value={glyphSearch}
                          onChange={(e) => {
                            setGlyphSearch(e.target.value);
                            setGlyphPage(0);
                          }}
                          placeholder="Search name, char, u+0041"
                          className="brutal-input pl-8 text-xs"
                        />
                      </div>
                      <BrutalButton
                        type="button"
                        size="sm"
                        disabled={glyphPage <= 0}
                        onClick={() => setGlyphPage((p) => Math.max(0, p - 1))}
                      >
                        Prev
                      </BrutalButton>
                      <span className="font-mono text-xs">
                        {glyphPage + 1}/{totalGlyphPages}
                      </span>
                      <BrutalButton
                        type="button"
                        size="sm"
                        disabled={glyphPage >= totalGlyphPages - 1}
                        onClick={() => setGlyphPage((p) => Math.min(totalGlyphPages - 1, p + 1))}
                      >
                        Next
                      </BrutalButton>
                    </div>
                  </div>

                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10 md:grid-cols-12">
                    {pagedGlyphs.map((g) => {
                      const active = selectedGlyphIdx === g.index;
                      return (
                        <button
                          key={g.index}
                          type="button"
                          onClick={() => setSelectedGlyphIdx(g.index)}
                          className={`flex cursor-pointer flex-col items-center justify-center rounded-[var(--r-sm)] border-[var(--bw)] p-1.5 text-center transition-colors ${
                            active
                              ? 'border-[var(--ink)] bg-[var(--cat)] text-[#1b1b1a]'
                              : 'border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink)] hover:border-[var(--ink)]'
                          }`}
                          title={`#${g.index} ${g.name}`}
                        >
                          <span className="text-base font-bold leading-none">
                            {g.char || '·'}
                          </span>
                          <span className="mt-1 w-full truncate font-mono text-[9px] opacity-75">
                            {g.unicode !== undefined
                              ? g.unicode.toString(16).toUpperCase().padStart(4, '0')
                              : `#${g.index}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </BrutalCard>

                <BrutalCard className="space-y-3 p-4">
                  <div className="mono-label text-[var(--ink-2)]">Selected Glyph</div>
                  {selectedGlyphDetails ? (
                    <>
                      <div className="flex items-center justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[#F8F5EE] p-4">
                        <svg viewBox="0 0 110 110" className="h-28 w-28">
                          <path d={selectedGlyphDetails.pathData} fill="#2B2A27" />
                        </svg>
                      </div>
                      <div className="space-y-1 font-mono text-xs">
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-3)]">Name:</span>
                          <span className="font-bold">{selectedGlyphDetails.name}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-3)]">Index:</span>
                          <span className="font-bold">#{selectedGlyphDetails.index}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-3)]">Unicode:</span>
                          <span className="font-bold">{selectedGlyphDetails.unicodeHex}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-3)]">Advance Width:</span>
                          <span className="font-bold">{selectedGlyphDetails.advanceWidth}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--ink-3)]">BBox:</span>
                          <span className="font-bold">{selectedGlyphDetails.bbox}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <CopyButton
                          text={selectedGlyphDetails.pathData}
                          label="Copy Path d"
                          variant="primary"
                        />
                        <CopyButton text={selectedGlyphDetails.svg} label="Copy SVG" />
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-[var(--ink-3)]">Click a glyph to inspect its SVG path.</div>
                  )}
                </BrutalCard>
              </div>
            </>
          )}
        </div>
      )}

      {mode === 'spacing-calculator' && (
        <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <BrutalSlider
              label="Base Unit"
              value={spBase}
              min={2}
              max={16}
              unit="px"
              onChange={setSpBase}
            />
            <BrutalSelect
              label="Progression"
              value={spMode}
              onChange={(e) =>
                setSpMode(e.target.value as 'linear' | 'geometric' | 'tailwind' | 'fibonacci')
              }
            >
              <option value="tailwind">Tailwind Scale (0.5x..40x)</option>
              <option value="linear">Linear (1x, 2x, 3x...)</option>
              <option value="geometric">Geometric (√2 steps)</option>
              <option value="fibonacci">Fibonacci</option>
            </BrutalSelect>
            <BrutalSlider
              label="Steps"
              value={spSteps}
              min={6}
              max={16}
              onChange={setSpSteps}
            />
            <BrutalInput
              label="Root Font Size (px)"
              type="number"
              min={8}
              max={32}
              value={spRoot}
              onChange={(e) => setSpRoot(clamp(Number(e.target.value) || 16, 8, 32))}
            />
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="overflow-hidden p-4">
              <div className="space-y-2">
                {spacingRows.map((r) => (
                  <div key={r.token} className="flex items-center gap-3 text-xs">
                    <span className="w-16 font-mono font-bold">space-{r.token}</span>
                    <span className="w-16 font-mono text-[var(--ink-2)]">{r.px}px</span>
                    <span className="w-20 font-mono text-[var(--ink-3)]">{r.rem}rem</span>
                    <div className="flex-1">
                      <div
                        className="h-4 rounded-[var(--r-sm)] border border-[var(--ink)] bg-[var(--cat)]"
                        style={{ width: `${Math.min(100, Math.max(2, (r.px / 160) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </BrutalCard>

            <BrutalTabs
              tabs={[
                { id: 'css', label: 'CSS Vars' },
                { id: 'tailwind', label: 'Tailwind' },
                { id: 'json', label: 'JSON' },
              ]}
              active={spExportFmt}
              onChange={(id) => setSpExportFmt(id as 'css' | 'tailwind' | 'json')}
            />
            <CodeOutput
              title="Spacing Tokens"
              code={spacingCode}
              filename={`spacing.${spExportFmt === 'tailwind' ? 'js' : spExportFmt}`}
            />
          </div>
        </div>
      )}

      {mode === 'clamp-generator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-3 p-4">
            <BrutalSelect
              label="CSS Property"
              value={clProp}
              onChange={(e) => setClProp(e.target.value)}
            >
              <option value="font-size">font-size</option>
              <option value="padding">padding</option>
              <option value="gap">gap</option>
              <option value="width">width</option>
              <option value="margin-block">margin-block</option>
            </BrutalSelect>
            <div className="grid grid-cols-2 gap-3">
              <BrutalInput
                label="Min Value (px)"
                type="number"
                value={clMinVal}
                onChange={(e) => setClMinVal(Number(e.target.value) || 0)}
              />
              <BrutalInput
                label="Max Value (px)"
                type="number"
                value={clMaxVal}
                onChange={(e) => setClMaxVal(Number(e.target.value) || 0)}
              />
              <BrutalInput
                label="Min Viewport (px)"
                type="number"
                value={clMinVw}
                onChange={(e) => setClMinVw(clamp(Number(e.target.value) || 320, 200, 3840))}
              />
              <BrutalInput
                label="Max Viewport (px)"
                type="number"
                value={clMaxVw}
                onChange={(e) => setClMaxVw(clamp(Number(e.target.value) || 1440, 200, 3840))}
              />
            </div>
            <BrutalInput
              label="Root rem (px)"
              type="number"
              min={8}
              max={32}
              value={clRoot}
              onChange={(e) => setClRoot(clamp(Number(e.target.value) || 16, 8, 32))}
            />
            <div className="border-t border-[var(--line-soft)] pt-3">
              <BrutalSlider
                label="Simulate Viewport Width"
                value={clSimVw}
                min={280}
                max={1920}
                unit="px"
                onChange={setClSimVw}
              />
              <div className="mt-2 font-mono text-xs font-bold text-[var(--ink)]">
                Computed at {clSimVw}px: {clampSimPx.toFixed(2)}px (
                {(clampSimPx / clRoot).toFixed(3)}rem)
              </div>
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="flex min-h-[200px] items-center justify-center p-6 text-center">
              <div
                className="font-black text-[var(--ink)]"
                style={{
                  fontSize: clProp === 'font-size' ? `${clampSimPx}px` : '24px',
                  padding: clProp === 'padding' ? `${clampSimPx}px` : undefined,
                }}
              >
                Fluid {clProp}: {clampSimPx.toFixed(1)}px @ {clSimVw}px
              </div>
            </BrutalCard>
            <CodeOutput
              title="Fluid CSS clamp()"
              code={`${clProp}: ${clampExpr};`}
              filename="clamp.css"
            />
          </div>
        </div>
      )}

      {mode === 'responsive-font-calculator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <BrutalInput
                label="Min Base (px)"
                type="number"
                value={rfMinBase}
                onChange={(e) => setRfMinBase(clamp(Number(e.target.value) || 14, 10, 28))}
              />
              <BrutalInput
                label="Max Base (px)"
                type="number"
                value={rfMaxBase}
                onChange={(e) => setRfMaxBase(clamp(Number(e.target.value) || 18, 10, 32))}
              />
              <BrutalInput
                label="Min Ratio"
                type="number"
                step="0.02"
                value={rfMinRatio}
                onChange={(e) => setRfMinRatio(clamp(Number(e.target.value) || 1.15, 1.05, 1.6))}
              />
              <BrutalInput
                label="Max Ratio"
                type="number"
                step="0.02"
                value={rfMaxRatio}
                onChange={(e) => setRfMaxRatio(clamp(Number(e.target.value) || 1.33, 1.05, 1.8))}
              />
              <BrutalInput
                label="Min Viewport (px)"
                type="number"
                value={rfMinVw}
                onChange={(e) => setRfMinVw(clamp(Number(e.target.value) || 375, 240, 2000))}
              />
              <BrutalInput
                label="Max Viewport (px)"
                type="number"
                value={rfMaxVw}
                onChange={(e) => setRfMaxVw(clamp(Number(e.target.value) || 1440, 320, 3840))}
              />
            </div>
            <BrutalSlider
              label="Preview Viewport Width"
              value={rfSimVw}
              min={320}
              max={1920}
              unit="px"
              onChange={setRfSimVw}
            />
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="divide-y divide-[var(--line-soft)] p-4">
              {respFontRows.map((r) => (
                <div key={r.tag} className="flex flex-wrap items-baseline justify-between gap-3 py-2">
                  <div className="flex items-baseline gap-3">
                    <span className="w-12 font-mono text-xs font-bold uppercase text-[var(--ink-2)]">
                      {r.tag}
                    </span>
                    <span
                      className="font-bold text-[var(--ink)]"
                      style={{ fontSize: `${clamp(r.currentPx, 11, 64)}px`, lineHeight: 1.15 }}
                    >
                      Fluid Heading / Copy
                    </span>
                  </div>
                  <span className="font-mono text-xs text-[var(--ink-3)]">
                    {r.currentPx.toFixed(1)}px ({r.minPx}→{r.maxPx}px)
                  </span>
                </div>
              ))}
            </BrutalCard>
            <CodeOutput title="Responsive Fluid Typography CSS" code={respFontCss} filename="fluid-type.css" />
          </div>
        </div>
      )}

      {mode === 'px-to-rem' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <BrutalCard className="space-y-4 p-4">
            <div className="grid grid-cols-2 gap-3">
              <BrutalInput
                label="Root Font Size (px)"
                type="number"
                min={1}
                value={pxRoot}
                onChange={(e) => setPxRoot(clamp(Number(e.target.value) || 16, 1, 64))}
              />
              <BrutalInput
                label="Parent em Base (px)"
                type="number"
                min={1}
                value={pxParentEm}
                onChange={(e) => setPxParentEm(clamp(Number(e.target.value) || 16, 1, 64))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <BrutalInput
                label="Pixels (px)"
                type="number"
                value={+pxValue.toFixed(4)}
                onChange={(e) => setPxValue(Number(e.target.value) || 0)}
              />
              <BrutalInput
                label="REM (rem)"
                type="number"
                step="0.0625"
                value={+(pxValue / pxRoot).toFixed(4)}
                onChange={(e) => setPxValue((Number(e.target.value) || 0) * pxRoot)}
              />
              <BrutalInput
                label="EM (em)"
                type="number"
                step="0.0625"
                value={+(pxValue / pxParentEm).toFixed(4)}
                onChange={(e) => setPxValue((Number(e.target.value) || 0) * pxParentEm)}
              />
              <BrutalInput
                label="Points (pt)"
                type="number"
                step="0.5"
                value={+(pxValue * 0.75).toFixed(4)}
                onChange={(e) => setPxValue((Number(e.target.value) || 0) / 0.75)}
              />
            </div>

            <div>
              <div className="mb-2 mono-label text-[var(--ink-2)]">Quick Reference Table</div>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-xs">
                {[4, 8, 12, 14, 16, 18, 20, 24, 32, 40, 48, 64].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPxValue(p)}
                    className="cursor-pointer rounded border border-[var(--line-mid)] bg-[var(--field)] px-2 py-1 text-left hover:border-[var(--ink)]"
                  >
                    <span className="font-bold">{p}px</span> = {(p / pxRoot).toFixed(3)}rem
                  </button>
                ))}
              </div>
            </div>
          </BrutalCard>

          <BrutalCard className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="mono-label text-[var(--ink-2)]">Batch CSS Converter</span>
              <BrutalButton
                type="button"
                size="sm"
                variant="accent"
                onClick={() =>
                  setBatchDir((d) => (d === 'px-to-rem' ? 'rem-to-px' : 'px-to-rem'))
                }
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{batchDir === 'px-to-rem' ? 'px → rem' : 'rem → px'}</span>
              </BrutalButton>
            </div>
            <textarea
              rows={6}
              value={batchCssIn}
              onChange={(e) => setBatchCssIn(e.target.value)}
              className="brutal-textarea w-full font-mono text-xs"
            />
            <CodeOutput title="Converted CSS" code={batchCssOut} filename="converted.css" maxHeight="190px" />
          </BrutalCard>
        </div>
      )}

      {mode === 'viewport-calculator' && (
        <div className="grid gap-5 lg:grid-cols-[380px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap gap-1.5">
              {[
                { name: 'Mobile', w: 390, h: 844 },
                { name: 'Tablet', w: 768, h: 1024 },
                { name: 'Laptop', w: 1440, h: 900 },
                { name: 'Desktop', w: 1920, h: 1080 },
                { name: '4K', w: 3840, h: 2160 },
              ].map((d) => (
                <BrutalButton
                  key={d.name}
                  type="button"
                  size="sm"
                  variant={vpW === d.w && vpH === d.h ? 'primary' : 'default'}
                  onClick={() => {
                    setVpW(d.w);
                    setVpH(d.h);
                  }}
                >
                  {d.name} ({d.w}×{d.h})
                </BrutalButton>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <BrutalInput
                label="Viewport Width (px)"
                type="number"
                min={100}
                value={vpW}
                onChange={(e) => setVpW(clamp(Number(e.target.value) || 1440, 100, 7680))}
              />
              <BrutalInput
                label="Viewport Height (px)"
                type="number"
                min={100}
                value={vpH}
                onChange={(e) => setVpH(clamp(Number(e.target.value) || 900, 100, 4320))}
              />
            </div>
            <BrutalInput
              label="Target Pixels (px)"
              type="number"
              value={+vpPx.toFixed(4)}
              onChange={(e) => setVpPx(Number(e.target.value) || 0)}
            />
          </BrutalCard>

          <BrutalCard className="space-y-3 p-4">
            <div className="mono-label text-[var(--ink-2)]">Bidirectional Viewport Units</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  unit: 'vw',
                  val: +((vpPx / vpW) * 100).toFixed(4),
                  set: (v: number) => setVpPx((v / 100) * vpW),
                },
                {
                  unit: 'vh',
                  val: +((vpPx / vpH) * 100).toFixed(4),
                  set: (v: number) => setVpPx((v / 100) * vpH),
                },
                {
                  unit: 'vmin',
                  val: +((vpPx / Math.min(vpW, vpH)) * 100).toFixed(4),
                  set: (v: number) => setVpPx((v / 100) * Math.min(vpW, vpH)),
                },
                {
                  unit: 'vmax',
                  val: +((vpPx / Math.max(vpW, vpH)) * 100).toFixed(4),
                  set: (v: number) => setVpPx((v / 100) * Math.max(vpW, vpH)),
                },
              ].map((item) => (
                <div
                  key={item.unit}
                  className="flex items-end gap-2 rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3"
                >
                  <div className="flex-1">
                    <BrutalInput
                      label={`${item.unit.toUpperCase()} (${item.val}${item.unit})`}
                      type="number"
                      step="0.1"
                      value={item.val}
                      onChange={(e) => item.set(Number(e.target.value) || 0)}
                    />
                  </div>
                  <CopyButton text={`${item.val}${item.unit}`} />
                </div>
              ))}
            </div>
          </BrutalCard>
        </div>
      )}

      {mode === 'grid-calculator' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-3 p-4">
            <BrutalSlider
              label="Columns"
              value={grCols}
              min={1}
              max={24}
              onChange={setGrCols}
            />
            <BrutalInput
              label="Container Max Width (px)"
              type="number"
              min={240}
              max={3840}
              value={grWidth}
              onChange={(e) => setGrWidth(clamp(Number(e.target.value) || 1200, 240, 3840))}
            />
            <BrutalSlider
              label="Column Gutter"
              value={grGutter}
              min={0}
              max={64}
              unit="px"
              onChange={setGrGutter}
            />
            <BrutalSlider
              label="Outer Margin"
              value={grMargin}
              min={0}
              max={120}
              unit="px"
              onChange={setGrMargin}
            />
            <BrutalSlider
              label="Row Gap"
              value={grRowGap}
              min={0}
              max={64}
              unit="px"
              onChange={setGrRowGap}
            />
            <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs">
              <div>Single column: {gridMetrics.colWidth.toFixed(2)}px</div>
              <div>Usable track area: {(grWidth - grMargin * 2).toFixed(0)}px</div>
            </div>
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="p-4">
              <div className="mb-2 mono-label text-[var(--ink-2)]">Live Visual Column Overlay</div>
              <div
                className="rounded-[var(--r)] border border-[var(--ink)] bg-[var(--paper-2)] py-4"
                style={{
                  paddingInline: `${Math.min(48, Math.round((grMargin / grWidth) * 400))}px`,
                }}
              >
                <div
                  className="grid h-36"
                  style={{
                    gridTemplateColumns: `repeat(${grCols}, minmax(0, 1fr))`,
                    gap: `${Math.min(18, Math.round((grGutter / grWidth) * 400))}px`,
                  }}
                >
                  {Array.from({ length: grCols }, (_, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-center rounded-[var(--r-sm)] border border-[var(--ink)] bg-[var(--cat-soft)] font-mono text-[10px] font-bold"
                    >
                      {i + 1}
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px]">
                {gridMetrics.spans.map((s) => (
                  <span
                    key={s.span}
                    className="rounded border border-[var(--line-mid)] bg-[var(--field)] px-2 py-0.5"
                  >
                    {s.span}c: {s.width}px
                  </span>
                ))}
              </div>
            </BrutalCard>
            <CodeOutput title="CSS Grid Snippet" code={gridMetrics.css} filename="grid.css" />
          </div>
        </div>
      )}

      {mode === 'golden-ratio' && (
        <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
          <BrutalCard className="space-y-4 p-4">
            <div className="rounded border border-[var(--ink)] bg-[var(--cat-soft)] p-3 font-mono text-xs font-bold">
              φ = {PHI.toFixed(6)}
            </div>
            <BrutalInput
              label="Major Segment (A)"
              type="number"
              value={+goldA.toFixed(2)}
              onChange={(e) => setGoldA(Math.max(1, Number(e.target.value) || 1))}
            />
            <BrutalInput
              label="Minor Segment (B = A / φ)"
              type="number"
              value={+goldenMetrics.b.toFixed(2)}
              onChange={(e) => setGoldA(Math.max(1, (Number(e.target.value) || 1) * PHI))}
            />
            <BrutalInput
              label="Total (A + B)"
              type="number"
              value={+goldenMetrics.total.toFixed(2)}
              onChange={(e) => setGoldA(Math.max(1, (Number(e.target.value) || 1) / (1 + 1 / PHI)))}
            />
            <BrutalSlider
              label="Fibonacci Terms"
              value={goldFibCount}
              min={5}
              max={16}
              onChange={setGoldFibCount}
            />
          </BrutalCard>

          <div className="space-y-4">
            <BrutalCard className="space-y-4 p-4">
              <div className="mono-label text-[var(--ink-2)]">Golden Proportion Preview (A : B)</div>
              <div className="flex h-28 w-full overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]">
                <div
                  className="flex items-center justify-center bg-[var(--cat)] font-mono text-xs font-bold text-[#1b1b1a]"
                  style={{ width: `${(1 / (1 + 1 / PHI)) * 100}%` }}
                >
                  A = {goldA.toFixed(1)} (61.8%)
                </div>
                <div
                  className="flex flex-1 items-center justify-center border-l-[var(--bw)] border-[var(--ink)] bg-[var(--yellow)] font-mono text-xs font-bold text-[#1b1b1a]"
                >
                  B = {goldenMetrics.b.toFixed(1)} (38.2%)
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-bold text-[var(--ink-2)]">Golden Scale</div>
                <div className="flex flex-wrap gap-2 font-mono text-xs">
                  {goldenMetrics.scale.map((s) => (
                    <span
                      key={s.step}
                      className="rounded border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-1"
                    >
                      φ^{s.step}: <strong>{s.value}</strong>
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-bold text-[var(--ink-2)]">
                  Fibonacci Sequence
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono text-xs">
                  {goldenMetrics.fib.map((n, idx) => (
                    <span
                      key={idx}
                      className="rounded border border-[var(--ink)] bg-[var(--surface-2)] px-2 py-0.5 font-bold"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            </BrutalCard>
          </div>
        </div>
      )}
    </div>
  );
};

export default TypographySvgLayoutEngine;
