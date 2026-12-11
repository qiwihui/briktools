import yaml from 'js-yaml';
import { marked } from 'marked';
import Papa from 'papaparse';
import { BRAND } from '../config/brand';
import {
  canvasToBlob,
  clamp,
  extensionForMime,
  formatBytes,
  loadImageFromBlob,
  stripExtension,
} from '../engines/images/imageUtils';
import {
  deepSortValue,
  detectAnimatedImage,
  stripHtmlSafely,
  toRfc4180Csv,
  type ImagePipelineResult,
  type PipelineKpi,
  type PipelinePresetId,
  type PipelineStepTrace,
} from './pipelines';

export type PipelineDomain = 'image' | 'text';

export interface CustomStepBase<TType extends string, TParams> {
  id: string;
  type: TType;
  enabled: boolean;
  params: TParams;
}

export type ImageStep =
  | CustomStepBase<'img-crop-aspect', { ratio: '1:1' | '16:9' | '4:3' | '9:16' }>
  | CustomStepBase<'img-resize', { maxWidth: number }>
  | CustomStepBase<'img-rotate-flip', { rotate: 0 | 90 | 180 | 270; flipH: boolean; flipV: boolean }>
  | CustomStepBase<'img-filter', { preset: 'grayscale' | 'sepia' | 'invert' | 'contrast'; strength: number }>
  | CustomStepBase<'img-watermark', { text: string; opacity: number; position: 'bottom-right' | 'center' | 'tile' }>
  | CustomStepBase<'img-strip-exif', Record<string, never>>
  | CustomStepBase<'img-convert', { format: 'image/webp' | 'image/jpeg' | 'image/png'; quality: number }>;

export type TextStep =
  | CustomStepBase<'txt-strip-html', Record<string, never>>
  | CustomStepBase<'txt-normalize-ws', { removeEmptyLines: boolean }>
  | CustomStepBase<'txt-find-replace', { find: string; replace: string; useRegex: boolean; caseSensitive: boolean }>
  | CustomStepBase<'txt-extract', { target: 'emails' | 'urls' | 'phones' | 'numbers'; uniqueOnly: boolean }>
  | CustomStepBase<'txt-redact', { emails: boolean; phones: boolean; ipv4: boolean; tokens: boolean; mask: string }>
  | CustomStepBase<'txt-case', { mode: 'lower' | 'upper' | 'title' | 'trim' }>
  | CustomStepBase<'txt-dedupe-lines', { caseInsensitive: boolean }>
  | CustomStepBase<'txt-sort-lines', { direction: 'asc' | 'desc' | 'reverse' }>
  | CustomStepBase<'txt-prefix-suffix', { prefix: string; suffix: string }>
  | CustomStepBase<'txt-base64', { mode: 'encode' | 'decode' }>
  | CustomStepBase<'txt-url-encode', { mode: 'encode' | 'decode' }>
  | CustomStepBase<'csv-to-json', { indent: 2 | 4 }>
  | CustomStepBase<'md-to-html', { breaks: boolean }>
  | CustomStepBase<'json-format', { mode: 'pretty' | 'minify'; indent: 2 | 4 }>
  | CustomStepBase<'json-sort-keys', Record<string, never>>
  | CustomStepBase<'json-convert', { target: 'yaml' | 'csv' }>
  | CustomStepBase<'yaml-to-json', { indent: 2 | 4 }>
  | CustomStepBase<'txt-sha256', Record<string, never>>;

export type CustomPipelineStep = ImageStep | TextStep;
export type CustomPipelineStepType = CustomPipelineStep['type'];

export interface CustomPipelineDefinition {
  id: string;
  name: string;
  domain: PipelineDomain;
  steps: CustomPipelineStep[];
  updatedAt: number;
}

export interface CustomTextRunResult {
  outputText: string;
  outputFilename: string;
  outputMime: string;
  kpis: PipelineKpi[];
  traces: PipelineStepTrace[];
}

export interface CustomStepCatalogEntry<TStep extends CustomPipelineStep = CustomPipelineStep> {
  type: TStep['type'];
  domain: PipelineDomain;
  toolSlug: string;
  defaultLabel: string;
  createDefaultStep: () => TStep;
}

export const CUSTOM_PIPELINES_STORAGE_KEY = `${BRAND.storagePrefix}.custom-pipelines.v1`;

let stepCounter = 0;

export function generateStepId(prefix = 'step'): string {
  stepCounter += 1;
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${stepCounter}`;
}

export function generatePipelineId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `cp-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  stepCounter += 1;
  return `cp-${Date.now().toString(36)}-${stepCounter}`;
}

export const CUSTOM_STEP_CATALOG: readonly CustomStepCatalogEntry[] = [
  // Image steps (7)
  {
    type: 'img-crop-aspect',
    domain: 'image',
    toolSlug: 'image-crop',
    defaultLabel: 'Crop Aspect Ratio',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-crop'),
      type: 'img-crop-aspect',
      enabled: true,
      params: { ratio: '16:9' },
    }),
  },
  {
    type: 'img-resize',
    domain: 'image',
    toolSlug: 'image-resize',
    defaultLabel: 'Resize Max Width',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-resize'),
      type: 'img-resize',
      enabled: true,
      params: { maxWidth: 1600 },
    }),
  },
  {
    type: 'img-rotate-flip',
    domain: 'image',
    toolSlug: 'image-rotate',
    defaultLabel: 'Rotate & Flip',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-rotate'),
      type: 'img-rotate-flip',
      enabled: true,
      params: { rotate: 90, flipH: false, flipV: false },
    }),
  },
  {
    type: 'img-filter',
    domain: 'image',
    toolSlug: 'image-filters',
    defaultLabel: 'Color Filter',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-filter'),
      type: 'img-filter',
      enabled: true,
      params: { preset: 'grayscale', strength: 100 },
    }),
  },
  {
    type: 'img-watermark',
    domain: 'image',
    toolSlug: 'image-watermark',
    defaultLabel: 'Text Watermark',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-wm'),
      type: 'img-watermark',
      enabled: true,
      params: { text: 'BrikTools', opacity: 45, position: 'bottom-right' },
    }),
  },
  {
    type: 'img-strip-exif',
    domain: 'image',
    toolSlug: 'remove-metadata',
    defaultLabel: 'Strip EXIF & GPS Metadata',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-exif'),
      type: 'img-strip-exif',
      enabled: true,
      params: {},
    }),
  },
  {
    type: 'img-convert',
    domain: 'image',
    toolSlug: 'image-compress',
    defaultLabel: 'Convert & Compress Output',
    createDefaultStep: (): ImageStep => ({
      id: generateStepId('img-convert'),
      type: 'img-convert',
      enabled: true,
      params: { format: 'image/webp', quality: 82 },
    }),
  },
  // Text & Data steps (18)
  {
    type: 'txt-strip-html',
    domain: 'text',
    toolSlug: 'text-cleaner',
    defaultLabel: 'Strip HTML Tags & Entities',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-html'),
      type: 'txt-strip-html',
      enabled: true,
      params: {},
    }),
  },
  {
    type: 'txt-normalize-ws',
    domain: 'text',
    toolSlug: 'text-cleaner',
    defaultLabel: 'Normalize Whitespace',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-ws'),
      type: 'txt-normalize-ws',
      enabled: true,
      params: { removeEmptyLines: true },
    }),
  },
  {
    type: 'txt-find-replace',
    domain: 'text',
    toolSlug: 'find-replace',
    defaultLabel: 'Find & Replace',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-find'),
      type: 'txt-find-replace',
      enabled: true,
      params: { find: '', replace: '', useRegex: false, caseSensitive: true },
    }),
  },
  {
    type: 'txt-extract',
    domain: 'text',
    toolSlug: 'extract-emails',
    defaultLabel: 'Extract Emails / URLs / Phones / Numbers',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-extract'),
      type: 'txt-extract',
      enabled: true,
      params: { target: 'emails', uniqueOnly: true },
    }),
  },
  {
    type: 'txt-redact',
    domain: 'text',
    toolSlug: 'text-redactor',
    defaultLabel: 'Redact PII & API Tokens',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-redact'),
      type: 'txt-redact',
      enabled: true,
      params: {
        emails: true,
        phones: true,
        ipv4: true,
        tokens: true,
        mask: '[REDACTED]',
      },
    }),
  },
  {
    type: 'txt-case',
    domain: 'text',
    toolSlug: 'case-converter',
    defaultLabel: 'Case & Trim Transform',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-case'),
      type: 'txt-case',
      enabled: true,
      params: { mode: 'lower' },
    }),
  },
  {
    type: 'txt-dedupe-lines',
    domain: 'text',
    toolSlug: 'remove-duplicate-lines',
    defaultLabel: 'Deduplicate Lines',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-dedupe'),
      type: 'txt-dedupe-lines',
      enabled: true,
      params: { caseInsensitive: false },
    }),
  },
  {
    type: 'txt-sort-lines',
    domain: 'text',
    toolSlug: 'sort-lines',
    defaultLabel: 'Sort / Reverse Lines',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-sort'),
      type: 'txt-sort-lines',
      enabled: true,
      params: { direction: 'asc' },
    }),
  },
  {
    type: 'txt-prefix-suffix',
    domain: 'text',
    toolSlug: 'text-cleaner',
    defaultLabel: 'Add Line Prefix / Suffix',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-affix'),
      type: 'txt-prefix-suffix',
      enabled: true,
      params: { prefix: '- ', suffix: '' },
    }),
  },
  {
    type: 'txt-base64',
    domain: 'text',
    toolSlug: 'base64-decode',
    defaultLabel: 'Base64 Encode / Decode',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-b64'),
      type: 'txt-base64',
      enabled: true,
      params: { mode: 'encode' },
    }),
  },
  {
    type: 'txt-url-encode',
    domain: 'text',
    toolSlug: 'url-encoder',
    defaultLabel: 'URL Encode / Decode',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-url'),
      type: 'txt-url-encode',
      enabled: true,
      params: { mode: 'encode' },
    }),
  },
  {
    type: 'csv-to-json',
    domain: 'text',
    toolSlug: 'csv-to-json',
    defaultLabel: 'Convert CSV to JSON',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('csv-json'),
      type: 'csv-to-json',
      enabled: true,
      params: { indent: 2 },
    }),
  },
  {
    type: 'md-to-html',
    domain: 'text',
    toolSlug: 'markdown-to-html',
    defaultLabel: 'Convert Markdown to HTML',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('md-html'),
      type: 'md-to-html',
      enabled: true,
      params: { breaks: false },
    }),
  },
  {
    type: 'json-format',
    domain: 'text',
    toolSlug: 'json-formatter',
    defaultLabel: 'Format / Minify JSON',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('json-fmt'),
      type: 'json-format',
      enabled: true,
      params: { mode: 'pretty', indent: 2 },
    }),
  },
  {
    type: 'json-sort-keys',
    domain: 'text',
    toolSlug: 'json-formatter',
    defaultLabel: 'Deep Sort JSON Keys',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('json-sort'),
      type: 'json-sort-keys',
      enabled: true,
      params: {},
    }),
  },
  {
    type: 'json-convert',
    domain: 'text',
    toolSlug: 'yaml-json',
    defaultLabel: 'Convert JSON to YAML / CSV',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('json-conv'),
      type: 'json-convert',
      enabled: true,
      params: { target: 'yaml' },
    }),
  },
  {
    type: 'yaml-to-json',
    domain: 'text',
    toolSlug: 'yaml-json',
    defaultLabel: 'Convert YAML to JSON',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('yaml-json'),
      type: 'yaml-to-json',
      enabled: true,
      params: { indent: 2 },
    }),
  },
  {
    type: 'txt-sha256',
    domain: 'text',
    toolSlug: 'hash-generator',
    defaultLabel: 'SHA-256 Digest',
    createDefaultStep: (): TextStep => ({
      id: generateStepId('txt-sha256'),
      type: 'txt-sha256',
      enabled: true,
      params: {},
    }),
  },
];

const CATALOG_BY_TYPE: ReadonlyMap<string, CustomStepCatalogEntry> = new Map(
  CUSTOM_STEP_CATALOG.map((entry) => [entry.type, entry])
);

export function getCatalogEntry(type: CustomPipelineStepType): CustomStepCatalogEntry {
  const entry = CATALOG_BY_TYPE.get(type);
  if (!entry) {
    throw new Error(`Unknown pipeline step type: ${type}`);
  }
  return entry;
}

export function getCatalogForDomain(domain: PipelineDomain): CustomStepCatalogEntry[] {
  return CUSTOM_STEP_CATALOG.filter((entry) => entry.domain === domain);
}

// ============================================================================
// Boundary Validation
// ============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseStepForDomain(rawStep: unknown, domain: PipelineDomain): CustomPipelineStep | null {
  if (!isPlainObject(rawStep)) return null;
  if (typeof rawStep.id !== 'string' || rawStep.id.trim().length === 0) return null;
  if (typeof rawStep.enabled !== 'boolean') return null;
  if (typeof rawStep.type !== 'string') return null;

  const entry = CATALOG_BY_TYPE.get(rawStep.type);
  if (!entry || entry.domain !== domain) return null;
  if (!isPlainObject(rawStep.params)) return null;

  const id = rawStep.id.trim();
  const enabled = rawStep.enabled;
  const p = rawStep.params;
  const stepType = entry.type;

  switch (stepType) {
    case 'img-crop-aspect': {
      if (p.ratio !== '1:1' && p.ratio !== '16:9' && p.ratio !== '4:3' && p.ratio !== '9:16') {
        return null;
      }
      return {
        id,
        type: 'img-crop-aspect',
        enabled,
        params: { ratio: p.ratio },
      };
    }
    case 'img-resize': {
      if (!isFiniteNumber(p.maxWidth)) return null;
      return {
        id,
        type: 'img-resize',
        enabled,
        params: { maxWidth: clamp(Math.round(p.maxWidth), 64, 8000) },
      };
    }
    case 'img-rotate-flip': {
      if (p.rotate !== 0 && p.rotate !== 90 && p.rotate !== 180 && p.rotate !== 270) return null;
      if (typeof p.flipH !== 'boolean' || typeof p.flipV !== 'boolean') return null;
      return {
        id,
        type: 'img-rotate-flip',
        enabled,
        params: { rotate: p.rotate, flipH: p.flipH, flipV: p.flipV },
      };
    }
    case 'img-filter': {
      if (
        p.preset !== 'grayscale' &&
        p.preset !== 'sepia' &&
        p.preset !== 'invert' &&
        p.preset !== 'contrast'
      ) {
        return null;
      }
      if (!isFiniteNumber(p.strength)) return null;
      return {
        id,
        type: 'img-filter',
        enabled,
        params: {
          preset: p.preset,
          strength: clamp(Math.round(p.strength), 0, 100),
        },
      };
    }
    case 'img-watermark': {
      if (typeof p.text !== 'string') return null;
      if (!isFiniteNumber(p.opacity)) return null;
      if (p.position !== 'bottom-right' && p.position !== 'center' && p.position !== 'tile') {
        return null;
      }
      return {
        id,
        type: 'img-watermark',
        enabled,
        params: {
          text: p.text,
          opacity: clamp(Math.round(p.opacity), 10, 100),
          position: p.position,
        },
      };
    }
    case 'img-strip-exif': {
      return { id, type: 'img-strip-exif', enabled, params: {} };
    }
    case 'img-convert': {
      if (p.format !== 'image/webp' && p.format !== 'image/jpeg' && p.format !== 'image/png') {
        return null;
      }
      if (!isFiniteNumber(p.quality)) return null;
      return {
        id,
        type: 'img-convert',
        enabled,
        params: {
          format: p.format,
          quality: clamp(Math.round(p.quality), 10, 100),
        },
      };
    }
    case 'txt-strip-html': {
      return { id, type: 'txt-strip-html', enabled, params: {} };
    }
    case 'txt-normalize-ws': {
      if (typeof p.removeEmptyLines !== 'boolean') return null;
      return {
        id,
        type: 'txt-normalize-ws',
        enabled,
        params: { removeEmptyLines: p.removeEmptyLines },
      };
    }
    case 'txt-find-replace': {
      if (typeof p.find !== 'string' || typeof p.replace !== 'string') return null;
      if (typeof p.useRegex !== 'boolean' || typeof p.caseSensitive !== 'boolean') return null;
      return {
        id,
        type: 'txt-find-replace',
        enabled,
        params: {
          find: p.find,
          replace: p.replace,
          useRegex: p.useRegex,
          caseSensitive: p.caseSensitive,
        },
      };
    }
    case 'txt-extract': {
      if (
        p.target !== 'emails' &&
        p.target !== 'urls' &&
        p.target !== 'phones' &&
        p.target !== 'numbers'
      ) {
        return null;
      }
      if (typeof p.uniqueOnly !== 'boolean') return null;
      return {
        id,
        type: 'txt-extract',
        enabled,
        params: { target: p.target, uniqueOnly: p.uniqueOnly },
      };
    }
    case 'txt-redact': {
      if (
        typeof p.emails !== 'boolean' ||
        typeof p.phones !== 'boolean' ||
        typeof p.ipv4 !== 'boolean' ||
        typeof p.tokens !== 'boolean' ||
        typeof p.mask !== 'string'
      ) {
        return null;
      }
      return {
        id,
        type: 'txt-redact',
        enabled,
        params: {
          emails: p.emails,
          phones: p.phones,
          ipv4: p.ipv4,
          tokens: p.tokens,
          mask: p.mask,
        },
      };
    }
    case 'txt-case': {
      if (p.mode !== 'lower' && p.mode !== 'upper' && p.mode !== 'title' && p.mode !== 'trim') {
        return null;
      }
      return { id, type: 'txt-case', enabled, params: { mode: p.mode } };
    }
    case 'txt-dedupe-lines': {
      if (typeof p.caseInsensitive !== 'boolean') return null;
      return {
        id,
        type: 'txt-dedupe-lines',
        enabled,
        params: { caseInsensitive: p.caseInsensitive },
      };
    }
    case 'txt-sort-lines': {
      if (p.direction !== 'asc' && p.direction !== 'desc' && p.direction !== 'reverse') {
        return null;
      }
      return { id, type: 'txt-sort-lines', enabled, params: { direction: p.direction } };
    }
    case 'txt-prefix-suffix': {
      if (typeof p.prefix !== 'string' || typeof p.suffix !== 'string') return null;
      return {
        id,
        type: 'txt-prefix-suffix',
        enabled,
        params: { prefix: p.prefix, suffix: p.suffix },
      };
    }
    case 'txt-base64': {
      if (p.mode !== 'encode' && p.mode !== 'decode') return null;
      return { id, type: 'txt-base64', enabled, params: { mode: p.mode } };
    }
    case 'txt-url-encode': {
      if (p.mode !== 'encode' && p.mode !== 'decode') return null;
      return { id, type: 'txt-url-encode', enabled, params: { mode: p.mode } };
    }
    case 'csv-to-json': {
      if (p.indent !== 2 && p.indent !== 4) return null;
      return { id, type: 'csv-to-json', enabled, params: { indent: p.indent } };
    }
    case 'md-to-html': {
      if (typeof p.breaks !== 'boolean') return null;
      return { id, type: 'md-to-html', enabled, params: { breaks: p.breaks } };
    }
    case 'json-format': {
      if (p.mode !== 'pretty' && p.mode !== 'minify') return null;
      if (p.indent !== 2 && p.indent !== 4) return null;
      return {
        id,
        type: 'json-format',
        enabled,
        params: { mode: p.mode, indent: p.indent },
      };
    }
    case 'json-sort-keys': {
      return { id, type: 'json-sort-keys', enabled, params: {} };
    }
    case 'json-convert': {
      if (p.target !== 'yaml' && p.target !== 'csv') return null;
      return { id, type: 'json-convert', enabled, params: { target: p.target } };
    }
    case 'yaml-to-json': {
      if (p.indent !== 2 && p.indent !== 4) return null;
      return { id, type: 'yaml-to-json', enabled, params: { indent: p.indent } };
    }
    case 'txt-sha256': {
      return { id, type: 'txt-sha256', enabled, params: {} };
    }
    default: {
      const _exhaustive: never = stepType;
      return _exhaustive;
    }
  }
}

export function parseCustomPipelineDefinition(raw: unknown): CustomPipelineDefinition | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) return null;
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) return null;
  if (raw.domain !== 'image' && raw.domain !== 'text') return null;
  if (!Array.isArray(raw.steps)) return null;

  let updatedAt: number;
  if (raw.updatedAt === undefined) {
    updatedAt = Date.now();
  } else if (isFiniteNumber(raw.updatedAt)) {
    updatedAt = raw.updatedAt;
  } else {
    return null;
  }

  const parsedSteps: CustomPipelineStep[] = [];
  for (const item of raw.steps) {
    const parsedStep = parseStepForDomain(item, raw.domain);
    if (!parsedStep) return null;
    parsedSteps.push(parsedStep);
  }

  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    domain: raw.domain,
    steps: parsedSteps,
    updatedAt,
  };
}

// ============================================================================
// Pure Text Execution Engine
// ============================================================================

const EMAIL_PATTERN_SOURCE = '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}';
const URL_PATTERN_SOURCE = 'https?:\\/\\/[^\\s<>"{}|\\\\^`[\\]]+';
const PHONE_PATTERN_SOURCE =
  '(?<![\\d.:-])(?:\\+\\d{1,3}[\\s.-]?(?:\\(\\d{2,4}\\)|\\d{2,4})[\\s.-]?\\d{2,4}[\\s.-]?\\d{3,4}(?:[\\s.-]?\\d{2,4})?|\\(\\d{2,4}\\)[\\s.-]?\\d{3,4}[\\s.-]?\\d{3,4}|\\d{3}[\\s.-]\\d{3,4}[\\s.-]\\d{4})(?![\\d.:-])';
const NUMBER_PATTERN_SOURCE = '-?\\d+(?:\\.\\d+)?';
const IPV4_PATTERN_SOURCE =
  '(?<![.\\d])(?:(?:25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d{2}|[1-9]?\\d)(?![.\\d])';
const TOKEN_PATTERN_SOURCE =
  '(?:\\b[Bb]earer\\s+[A-Za-z0-9._~+/=-]{8,}|\\bsk-[A-Za-z0-9_-]{8,}|\\bgh[pousr]_[A-Za-z0-9_]{10,}|\\bAKIA[0-9A-Z]{12,}\\b)';

const EXTRACT_PATTERN_SOURCES: Record<'emails' | 'urls' | 'phones' | 'numbers', { source: string; flags: string }> = {
  emails: { source: EMAIL_PATTERN_SOURCE, flags: 'g' },
  urls: { source: URL_PATTERN_SOURCE, flags: 'gi' },
  phones: { source: PHONE_PATTERN_SOURCE, flags: 'g' },
  numbers: { source: NUMBER_PATTERN_SOURCE, flags: 'g' },
};

const ASPECT_RATIO_VALUES: Record<'1:1' | '16:9' | '4:3' | '9:16', number> = {
  '1:1': 1,
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '9:16': 9 / 16,
};

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const cleaned = b64.trim().replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function toTitleCase(text: string): string {
  return text.replace(/\p{L}[\p{L}\p{N}'’]*/gu, (word) => {
    const first = word.charAt(0).toUpperCase();
    return first + word.slice(1).toLowerCase();
  });
}

function stepError(stepIndex: number, stepLabel: string, message: string): Error {
  return new Error(`Step ${stepIndex} (${stepLabel}): ${message}`);
}

export async function runCustomTextPipeline(
  input: string,
  steps: TextStep[]
): Promise<CustomTextRunResult> {
  const enabledSteps = steps.filter((s) => s.enabled);
  if (enabledSteps.length === 0) {
    throw new Error('At least 1 enabled step is required to run the pipeline.');
  }

  let current = input;
  let outputExt = 'txt';
  let outputMime = 'text/plain;charset=utf-8';
  const traces: PipelineStepTrace[] = [];

  for (let i = 0; i < enabledSteps.length; i++) {
    const step = enabledSteps[i];
    const stepIndex = i + 1;
    const entry = getCatalogEntry(step.type);
    const label = entry.defaultLabel;
    const t0 = performance.now();
    let summary = '';

    switch (step.type) {
      case 'txt-strip-html': {
        const res = stripHtmlSafely(current);
        current = res.text;
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Stripped ${res.strippedCount} HTML tags / comments`;
        break;
      }
      case 'txt-normalize-ws': {
        const normalized = current
          .replace(/[\uFEFF\u200B\u00A0]/g, (ch) => (ch === '\u00A0' ? ' ' : ''))
          .replace(/\r\n?/g, '\n')
          .split('\n')
          .map((line) => line.replace(/[ \t]+/g, ' ').trim());
        const finalLines = step.params.removeEmptyLines
          ? normalized.filter((line) => line.length > 0)
          : normalized;
        current = finalLines.join('\n');
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Normalized to ${finalLines.length} lines`;
        break;
      }
      case 'txt-find-replace': {
        const { find, replace, useRegex, caseSensitive } = step.params;
        if (find.length === 0) {
          summary = 'Skipped empty search pattern';
          break;
        }
        let matches = 0;
        if (useRegex) {
          let re: RegExp;
          try {
            re = new RegExp(find, caseSensitive ? 'g' : 'gi');
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            throw stepError(stepIndex, label, `Invalid regular expression: ${msg}`);
          }
          const matched = current.match(re);
          matches = matched ? matched.length : 0;
          current = current.replace(re, replace);
        } else if (caseSensitive) {
          const parts = current.split(find);
          matches = parts.length - 1;
          current = parts.join(replace);
        } else {
          const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(escaped, 'gi');
          const matched = current.match(re);
          matches = matched ? matched.length : 0;
          current = current.replace(re, () => replace);
        }
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Replaced ${matches} occurrence${matches === 1 ? '' : 's'}`;
        break;
      }
      case 'txt-extract': {
        const spec = EXTRACT_PATTERN_SOURCES[step.params.target];
        const re = new RegExp(spec.source, spec.flags);
        const matches = current.match(re) ?? [];
        const items = step.params.uniqueOnly ? Array.from(new Set(matches)) : matches;
        current = items.join('\n');
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Extracted ${items.length} ${step.params.target}${step.params.uniqueOnly ? ' (unique)' : ''}`;
        break;
      }
      case 'txt-redact': {
        const mask = step.params.mask || '[REDACTED]';
        let redactedCount = 0;
        const applyPattern = (source: string) => {
          const re = new RegExp(source, 'g');
          current = current.replace(re, () => {
            redactedCount += 1;
            return mask;
          });
        };
        if (step.params.tokens) applyPattern(TOKEN_PATTERN_SOURCE);
        if (step.params.emails) applyPattern(EMAIL_PATTERN_SOURCE);
        if (step.params.ipv4) applyPattern(IPV4_PATTERN_SOURCE);
        if (step.params.phones) applyPattern(PHONE_PATTERN_SOURCE);
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Redacted ${redactedCount} sensitive item${redactedCount === 1 ? '' : 's'}`;
        break;
      }
      case 'txt-case': {
        switch (step.params.mode) {
          case 'lower':
            current = current.toLowerCase();
            break;
          case 'upper':
            current = current.toUpperCase();
            break;
          case 'title':
            current = toTitleCase(current);
            break;
          case 'trim':
            current = current
              .split(/\r?\n/)
              .map((line) => line.trim())
              .join('\n')
              .trim();
            break;
        }
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Applied "${step.params.mode}" transform`;
        break;
      }
      case 'txt-dedupe-lines': {
        const lines = current.split(/\r?\n/);
        const seen = new Set<string>();
        const out: string[] = [];
        let removed = 0;
        for (const line of lines) {
          const key = step.params.caseInsensitive ? line.toLowerCase() : line;
          if (seen.has(key)) {
            removed += 1;
          } else {
            seen.add(key);
            out.push(line);
          }
        }
        current = out.join('\n');
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Removed ${removed} duplicate line${removed === 1 ? '' : 's'}`;
        break;
      }
      case 'txt-sort-lines': {
        const lines = current.split(/\r?\n/);
        let sorted: string[];
        if (step.params.direction === 'asc') {
          sorted = [...lines].sort((a, b) => a.localeCompare(b));
        } else if (step.params.direction === 'desc') {
          sorted = [...lines].sort((a, b) => b.localeCompare(a));
        } else {
          sorted = [...lines].reverse();
        }
        current = sorted.join('\n');
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `${sorted.length} lines (${step.params.direction})`;
        break;
      }
      case 'txt-prefix-suffix': {
        const lines = current.split(/\r?\n/);
        current = lines.map((line) => `${step.params.prefix}${line}${step.params.suffix}`).join('\n');
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = `Wrapped ${lines.length} lines`;
        break;
      }
      case 'txt-base64': {
        try {
          if (step.params.mode === 'encode') {
            current = utf8ToBase64(current);
            summary = `Encoded UTF-8 Base64 (${current.length} chars)`;
          } else {
            current = base64ToUtf8(current);
            summary = `Decoded UTF-8 Base64 (${current.length} chars)`;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw stepError(stepIndex, label, `Invalid Base64 input: ${msg}`);
        }
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        break;
      }
      case 'txt-url-encode': {
        try {
          if (step.params.mode === 'encode') {
            current = encodeURIComponent(current);
            summary = `URL-encoded (${current.length} chars)`;
          } else {
            current = decodeURIComponent(current);
            summary = `URL-decoded (${current.length} chars)`;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw stepError(stepIndex, label, `Invalid URL-encoded input: ${msg}`);
        }
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        break;
      }
      case 'csv-to-json': {
        if (current.trim().length === 0) {
          throw stepError(stepIndex, label, 'CSV input is empty.');
        }
        const parsed = Papa.parse<Record<string, unknown>>(current, {
          header: true,
          skipEmptyLines: true,
          dynamicTyping: true,
        });
        const fatalErrors = parsed.errors.filter(
          (err) => err.code !== 'UndetectableDelimiter'
        );
        if (fatalErrors.length > 0) {
          const first = fatalErrors[0];
          const rowLabel = first.row !== undefined ? ` (row ${first.row + 1})` : '';
          throw stepError(stepIndex, label, `CSV parse error${rowLabel}: ${first.message}`);
        }
        if (!Array.isArray(parsed.data) || parsed.data.length === 0) {
          throw stepError(stepIndex, label, 'No CSV data rows found.');
        }
        current = JSON.stringify(parsed.data, null, step.params.indent);
        outputExt = 'json';
        outputMime = 'application/json;charset=utf-8';
        summary = `Converted ${parsed.data.length} CSV row${parsed.data.length === 1 ? '' : 's'} -> JSON (${step.params.indent}-space indent)`;
        break;
      }
      case 'md-to-html': {
        current = String(
          marked.parse(current, {
            gfm: true,
            breaks: step.params.breaks,
            async: false,
          })
        );
        outputExt = 'html';
        outputMime = 'text/html;charset=utf-8';
        summary = `Rendered Markdown -> HTML (GFM${step.params.breaks ? ', breaks' : ''})`;
        break;
      }
      case 'json-format': {
        let parsed: unknown;
        try {
          parsed = JSON.parse(current);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw stepError(stepIndex, label, `Invalid JSON syntax: ${msg}`);
        }
        current =
          step.params.mode === 'minify'
            ? JSON.stringify(parsed)
            : JSON.stringify(parsed, null, step.params.indent);
        outputExt = 'json';
        outputMime = 'application/json;charset=utf-8';
        summary =
          step.params.mode === 'minify'
            ? 'Minified JSON'
            : `Pretty-printed (${step.params.indent}-space indent)`;
        break;
      }
      case 'json-sort-keys': {
        let parsed: unknown;
        try {
          parsed = JSON.parse(current);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw stepError(stepIndex, label, `Invalid JSON syntax: ${msg}`);
        }
        const { sorted, keyCount } = deepSortValue(parsed);
        current = JSON.stringify(sorted, null, 2);
        outputExt = 'json';
        outputMime = 'application/json;charset=utf-8';
        summary = `Deep-sorted ${keyCount} keys`;
        break;
      }
      case 'json-convert': {
        let parsed: unknown;
        try {
          parsed = JSON.parse(current);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw stepError(stepIndex, label, `Invalid JSON syntax: ${msg}`);
        }
        if (step.params.target === 'yaml') {
          current = yaml.dump(parsed, { lineWidth: -1, noRefs: true });
          outputExt = 'yaml';
          outputMime = 'application/yaml';
          summary = 'Converted JSON -> YAML';
        } else {
          current = toRfc4180Csv(parsed);
          outputExt = 'csv';
          outputMime = 'text/csv;charset=utf-8';
          summary = 'Converted JSON -> RFC 4180 CSV';
        }
        break;
      }
      case 'yaml-to-json': {
        let parsed: unknown;
        try {
          parsed = yaml.load(current);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          throw stepError(stepIndex, label, `Invalid YAML syntax: ${msg}`);
        }
        current = JSON.stringify(parsed === undefined ? null : parsed, null, step.params.indent);
        outputExt = 'json';
        outputMime = 'application/json;charset=utf-8';
        summary = `Converted YAML -> JSON (${step.params.indent}-space indent)`;
        break;
      }
      case 'txt-sha256': {
        const subtle = globalThis.crypto?.subtle;
        if (!subtle) {
          throw stepError(stepIndex, label, 'Web Crypto SHA-256 unavailable in this environment');
        }
        const bytes = new TextEncoder().encode(current);
        const digest = await subtle.digest('SHA-256', bytes);
        current = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        outputExt = 'txt';
        outputMime = 'text/plain;charset=utf-8';
        summary = 'Computed 64-char SHA-256 hex digest';
        break;
      }
      default: {
        const _exhaustive: never = step;
        return _exhaustive;
      }
    }

    traces.push({
      index: stepIndex,
      title: label,
      summary,
      durationMs: Number((performance.now() - t0).toFixed(1)),
      toolSlug: entry.toolSlug,
    });
  }

  const encoder = new TextEncoder();
  const inputBytes = encoder.encode(input).length;
  const outputBytes = encoder.encode(current).length;
  const lineCount = current.length === 0 ? 0 : current.split(/\r?\n/).length;

  const kpis: PipelineKpi[] = [
    { label: 'Steps Run', value: String(enabledSteps.length) },
    { label: 'Payload Size', value: `${formatBytes(inputBytes)} -> ${formatBytes(outputBytes)}` },
    { label: 'Output Lines', value: String(lineCount) },
    { label: 'Uploaded', value: '0 bytes', accent: 'success' },
  ];

  return {
    outputText: current,
    outputFilename: `custom-pipeline.${outputExt}`,
    outputMime,
    kpis,
    traces,
  };
}

// ============================================================================
// Pure Image Execution Engine
// ============================================================================

function require2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D Canvas context unavailable in this browser.');
  }
  return ctx;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  return canvas;
}

export async function runCustomImagePipeline(
  file: File,
  steps: ImageStep[],
  opts: { allowAnimatedFirstFrame: boolean }
): Promise<ImagePipelineResult> {
  const enabledSteps = steps.filter((s) => s.enabled);
  if (enabledSteps.length === 0) {
    throw new Error('At least 1 enabled step is required to run the pipeline.');
  }

  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (detectAnimatedImage(bytes, file.type) && !opts.allowAnimatedFirstFrame) {
    throw new Error(
      'Animated image detected. Check "Extract first frame as static image" to flatten and process the first frame.'
    );
  }

  const loaded = await loadImageFromBlob(file, file.name);
  let canvas = createCanvas(loaded.width, loaded.height);
  const initCtx = require2dContext(canvas);
  initCtx.imageSmoothingEnabled = true;
  initCtx.imageSmoothingQuality = 'high';
  initCtx.drawImage(loaded.img, 0, 0, loaded.width, loaded.height);

  let targetFormat: 'image/webp' | 'image/jpeg' | 'image/png' = 'image/webp';
  let targetQuality = 85;
  const traces: PipelineStepTrace[] = [];

  for (let i = 0; i < enabledSteps.length; i++) {
    const step = enabledSteps[i];
    const stepIndex = i + 1;
    const entry = getCatalogEntry(step.type);
    const label = entry.defaultLabel;
    const t0 = performance.now();
    let summary = '';

    switch (step.type) {
      case 'img-crop-aspect': {
        const targetRatio = ASPECT_RATIO_VALUES[step.params.ratio];
        const prevW = canvas.width;
        const prevH = canvas.height;
        const currentRatio = prevW / prevH;
        let cropW = prevW;
        let cropH = prevH;
        if (currentRatio > targetRatio) {
          cropH = prevH;
          cropW = clamp(Math.round(prevH * targetRatio), 1, prevW);
        } else {
          cropW = prevW;
          cropH = clamp(Math.round(prevW / targetRatio), 1, prevH);
        }
        const sx = Math.floor((prevW - cropW) / 2);
        const sy = Math.floor((prevH - cropH) / 2);
        const next = createCanvas(cropW, cropH);
        const ctx = require2dContext(next);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
        canvas = next;
        summary = `Center-cropped ${prevW}×${prevH} -> ${cropW}×${cropH} (${step.params.ratio})`;
        break;
      }
      case 'img-resize': {
        const maxW = clamp(Math.round(step.params.maxWidth), 64, 8000);
        const prevW = canvas.width;
        const prevH = canvas.height;
        const scale = prevW > maxW ? maxW / prevW : 1;
        const nextW = Math.max(1, Math.round(prevW * scale));
        const nextH = Math.max(1, Math.round(prevH * scale));
        if (scale < 1) {
          const next = createCanvas(nextW, nextH);
          const ctx = require2dContext(next);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(canvas, 0, 0, nextW, nextH);
          canvas = next;
          summary = `Resized ${prevW}×${prevH} -> ${nextW}×${nextH}`;
        } else {
          summary = `Kept ${prevW}×${prevH} (within ${maxW}px max)`;
        }
        break;
      }
      case 'img-rotate-flip': {
        const { rotate, flipH, flipV } = step.params;
        const swap = rotate === 90 || rotate === 270;
        const nextW = swap ? canvas.height : canvas.width;
        const nextH = swap ? canvas.width : canvas.height;
        const next = createCanvas(nextW, nextH);
        const ctx = require2dContext(next);
        ctx.save();
        ctx.translate(nextW / 2, nextH / 2);
        ctx.rotate((rotate * Math.PI) / 180);
        ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
        ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
        ctx.restore();
        canvas = next;
        const ops: string[] = [];
        if (rotate !== 0) ops.push(`${rotate}°`);
        if (flipH) ops.push('Flip H');
        if (flipV) ops.push('Flip V');
        summary = ops.length > 0 ? `Applied ${ops.join(' + ')} (${nextW}×${nextH})` : 'No orientation change';
        break;
      }
      case 'img-filter': {
        const strength = clamp(Math.round(step.params.strength), 0, 100);
        const t = strength / 100;
        const ctx = require2dContext(canvas);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = imgData.data;
        const contrastAmt = strength * 1.2;
        const contrastFactor =
          (259 * (contrastAmt + 255)) / (255 * (259 - contrastAmt));

        for (let p = 0; p < d.length; p += 4) {
          const r = d[p];
          const g = d[p + 1];
          const b = d[p + 2];
          if (step.params.preset === 'grayscale') {
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            d[p] = clamp(Math.round(r * (1 - t) + lum * t), 0, 255);
            d[p + 1] = clamp(Math.round(g * (1 - t) + lum * t), 0, 255);
            d[p + 2] = clamp(Math.round(b * (1 - t) + lum * t), 0, 255);
          } else if (step.params.preset === 'sepia') {
            const sr = r * 0.393 + g * 0.769 + b * 0.189;
            const sg = r * 0.349 + g * 0.686 + b * 0.168;
            const sb = r * 0.272 + g * 0.534 + b * 0.131;
            d[p] = clamp(Math.round(r * (1 - t) + sr * t), 0, 255);
            d[p + 1] = clamp(Math.round(g * (1 - t) + sg * t), 0, 255);
            d[p + 2] = clamp(Math.round(b * (1 - t) + sb * t), 0, 255);
          } else if (step.params.preset === 'invert') {
            d[p] = clamp(Math.round(r * (1 - t) + (255 - r) * t), 0, 255);
            d[p + 1] = clamp(Math.round(g * (1 - t) + (255 - g) * t), 0, 255);
            d[p + 2] = clamp(Math.round(b * (1 - t) + (255 - b) * t), 0, 255);
          } else {
            d[p] = clamp(Math.round(contrastFactor * (r - 128) + 128), 0, 255);
            d[p + 1] = clamp(Math.round(contrastFactor * (g - 128) + 128), 0, 255);
            d[p + 2] = clamp(Math.round(contrastFactor * (b - 128) + 128), 0, 255);
          }
        }
        ctx.putImageData(imgData, 0, 0);
        summary = `Applied ${step.params.preset} (${strength}%)`;
        break;
      }
      case 'img-watermark': {
        const text = step.params.text.trim();
        if (!text) {
          summary = 'Skipped empty watermark text';
          break;
        }
        const alpha = clamp(Math.round(step.params.opacity), 10, 100) / 100;
        const ctx = require2dContext(canvas);
        const fontSize = Math.max(16, Math.round(Math.min(canvas.width, canvas.height) * 0.045));
        ctx.save();
        ctx.font = `700 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.strokeStyle = `rgba(15, 23, 42, ${alpha * 0.55})`;
        ctx.lineWidth = Math.max(1.5, fontSize * 0.08);

        if (step.params.position === 'bottom-right') {
          const pad = Math.max(16, Math.round(fontSize * 0.8));
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.strokeText(text, canvas.width - pad, canvas.height - pad);
          ctx.fillText(text, canvas.width - pad, canvas.height - pad);
        } else if (step.params.position === 'center') {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
          ctx.fillText(text, canvas.width / 2, canvas.height / 2);
        } else {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const textWidth = Math.max(fontSize * 4, ctx.measureText(text).width);
          const stepX = textWidth + fontSize * 2.2;
          const stepY = fontSize * 3.4;
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate(-Math.PI / 6);
          const diag = Math.hypot(canvas.width, canvas.height);
          for (let y = -diag; y <= diag; y += stepY) {
            for (let x = -diag; x <= diag; x += stepX) {
              ctx.strokeText(text, x, y);
              ctx.fillText(text, x, y);
            }
          }
        }
        ctx.restore();
        summary = `Stamped "${text}" (${step.params.position}, ${Math.round(alpha * 100)}%)`;
        break;
      }
      case 'img-strip-exif': {
        const clean = createCanvas(canvas.width, canvas.height);
        const srcCtx = require2dContext(canvas);
        const dstCtx = require2dContext(clean);
        const pixelBuffer = srcCtx.getImageData(0, 0, canvas.width, canvas.height);
        dstCtx.putImageData(pixelBuffer, 0, 0);
        canvas = clean;
        summary = 'Re-rendered clean RGBA pixel buffer (0 EXIF/GPS tags retained)';
        break;
      }
      case 'img-convert': {
        targetFormat = step.params.format;
        targetQuality = clamp(Math.round(step.params.quality), 10, 100);
        summary = `Configured output ${targetFormat} (quality ${targetQuality}%)`;
        break;
      }
      default: {
        const _exhaustive: never = step;
        return _exhaustive;
      }
    }

    traces.push({
      index: stepIndex,
      title: label,
      summary,
      durationMs: Number((performance.now() - t0).toFixed(1)),
      toolSlug: entry.toolSlug,
    });
  }

  // Flatten alpha onto white if exporting JPEG
  let exportCanvas = canvas;
  if (targetFormat === 'image/jpeg') {
    const flat = createCanvas(canvas.width, canvas.height);
    const fCtx = require2dContext(flat);
    fCtx.fillStyle = '#ffffff';
    fCtx.fillRect(0, 0, flat.width, flat.height);
    fCtx.drawImage(canvas, 0, 0);
    exportCanvas = flat;
  }

  const qualityDecimal = targetFormat === 'image/png' ? 1 : targetQuality / 100;
  const outputBlob = await canvasToBlob(exportCanvas, targetFormat, qualityDecimal);
  const actualMime = outputBlob.type || targetFormat;
  const ext = extensionForMime(actualMime);
  const outputFilename = `${stripExtension(file.name) || 'image'}-custom.${ext}`;
  const reductionPct =
    file.size > 0 ? Math.round(((outputBlob.size - file.size) / file.size) * 100) : 0;

  const kpis: PipelineKpi[] = [
    {
      label: 'Dimensions',
      value: `${loaded.width}×${loaded.height} -> ${exportCanvas.width}×${exportCanvas.height}`,
    },
    { label: 'Payload Weight', value: `${formatBytes(file.size)} -> ${formatBytes(outputBlob.size)}` },
    { label: 'Size Change', value: `${reductionPct}%`, accent: 'success' },
    { label: 'Uploaded', value: '0 bytes', accent: 'success' },
  ];

  return {
    outputBlob,
    outputFilename,
    outputMime: actualMime,
    originalWidth: loaded.width,
    originalHeight: loaded.height,
    outputWidth: exportCanvas.width,
    outputHeight: exportCanvas.height,
    originalBytes: file.size,
    outputBytes: outputBlob.size,
    reductionPct,
    kpis,
    traces,
  };
}

// ============================================================================
// Presets & Starter Pipelines
// ============================================================================

export function createStarterCustomPipeline(domain: PipelineDomain): CustomPipelineDefinition {
  if (domain === 'image') {
    return {
      id: generatePipelineId(),
      name: 'Starter Image Pipeline',
      domain: 'image',
      updatedAt: Date.now(),
      steps: [
        {
          id: generateStepId('img-resize'),
          type: 'img-resize',
          enabled: true,
          params: { maxWidth: 1600 },
        },
        {
          id: generateStepId('img-strip-exif'),
          type: 'img-strip-exif',
          enabled: true,
          params: {},
        },
        {
          id: generateStepId('img-convert'),
          type: 'img-convert',
          enabled: true,
          params: { format: 'image/webp', quality: 82 },
        },
      ],
    };
  }

  return {
    id: generatePipelineId(),
    name: 'Starter Text Pipeline',
    domain: 'text',
    updatedAt: Date.now(),
    steps: [
      {
        id: generateStepId('txt-html'),
        type: 'txt-strip-html',
        enabled: true,
        params: {},
      },
      {
        id: generateStepId('txt-ws'),
        type: 'txt-normalize-ws',
        enabled: true,
        params: { removeEmptyLines: true },
      },
      {
        id: generateStepId('txt-dedupe'),
        type: 'txt-dedupe-lines',
        enabled: true,
        params: { caseInsensitive: false },
      },
    ],
  };
}

export function createCustomFromPreset(presetId: PipelinePresetId): CustomPipelineDefinition {
  switch (presetId) {
    case 'web-ready-image-pack':
      return {
        ...createStarterCustomPipeline('image'),
        name: 'Web-Ready Image Pack (Custom)',
      };
    case 'clean-text-pipeline':
      return {
        ...createStarterCustomPipeline('text'),
        name: 'Clean Text Pipeline (Custom)',
      };
    case 'dev-json-pipeline':
      return {
        id: generatePipelineId(),
        name: 'Dev JSON Pipeline (Custom)',
        domain: 'text',
        updatedAt: Date.now(),
        steps: [
          {
            id: generateStepId('json-fmt'),
            type: 'json-format',
            enabled: true,
            params: { mode: 'pretty', indent: 2 },
          },
          {
            id: generateStepId('json-sort'),
            type: 'json-sort-keys',
            enabled: true,
            params: {},
          },
          {
            id: generateStepId('json-conv'),
            type: 'json-convert',
            enabled: true,
            params: { target: 'yaml' },
          },
        ],
      };
    default: {
      const _exhaustive: never = presetId;
      return _exhaustive;
    }
  }
}

// ============================================================================
// Curated Ready-to-Run Workflow Templates
// ============================================================================

export type WorkflowTemplateCategory = 'images' | 'text' | 'data' | 'security';

export type WorkflowTemplateId =
  | 'social-cover-16x9'
  | 'square-avatar-pack'
  | 'watermarked-preview-jpg'
  | 'extract-contacts-urls'
  | 'markdown-to-clean-html'
  | 'csv-clean-to-json'
  | 'yaml-to-minified-json'
  | 'redact-logs-pii'
  | 'canonical-json-sha256';

export interface WorkflowTemplate {
  id: WorkflowTemplateId;
  category: WorkflowTemplateCategory;
  domain: PipelineDomain;
  title: string;
  subtitle: string;
  sampleInput?: string;
  steps: CustomPipelineStep[];
}

export const WORKFLOW_TEMPLATES: readonly WorkflowTemplate[] = [
  {
    id: 'social-cover-16x9',
    category: 'images',
    domain: 'image',
    title: 'Social Cover 16:9 WebP',
    subtitle: 'Crop 16:9 -> Resize 1600px -> Strip EXIF -> Convert WebP',
    steps: [
      { id: 'tpl-sc-1', type: 'img-crop-aspect', enabled: true, params: { ratio: '16:9' } },
      { id: 'tpl-sc-2', type: 'img-resize', enabled: true, params: { maxWidth: 1600 } },
      { id: 'tpl-sc-3', type: 'img-strip-exif', enabled: true, params: {} },
      { id: 'tpl-sc-4', type: 'img-convert', enabled: true, params: { format: 'image/webp', quality: 84 } },
    ],
  },
  {
    id: 'square-avatar-pack',
    category: 'images',
    domain: 'image',
    title: 'Square Avatar 512px',
    subtitle: 'Crop 1:1 -> Resize 512px -> Strip EXIF -> Convert WebP',
    steps: [
      { id: 'tpl-sa-1', type: 'img-crop-aspect', enabled: true, params: { ratio: '1:1' } },
      { id: 'tpl-sa-2', type: 'img-resize', enabled: true, params: { maxWidth: 512 } },
      { id: 'tpl-sa-3', type: 'img-strip-exif', enabled: true, params: {} },
      { id: 'tpl-sa-4', type: 'img-convert', enabled: true, params: { format: 'image/webp', quality: 85 } },
    ],
  },
  {
    id: 'watermarked-preview-jpg',
    category: 'images',
    domain: 'image',
    title: 'Watermarked Client Proof JPG',
    subtitle: 'Resize 1400px -> Tiled Watermark -> Strip EXIF -> Convert JPEG',
    steps: [
      { id: 'tpl-wp-1', type: 'img-resize', enabled: true, params: { maxWidth: 1400 } },
      {
        id: 'tpl-wp-2',
        type: 'img-watermark',
        enabled: true,
        params: { text: '© BrikTools', opacity: 35, position: 'tile' },
      },
      { id: 'tpl-wp-3', type: 'img-strip-exif', enabled: true, params: {} },
      { id: 'tpl-wp-4', type: 'img-convert', enabled: true, params: { format: 'image/jpeg', quality: 82 } },
    ],
  },
  {
    id: 'extract-contacts-urls',
    category: 'text',
    domain: 'text',
    title: 'Extract Unique Contacts',
    subtitle: 'Strip HTML -> Extract Emails -> Lowercase -> Sort A-Z',
    sampleInput: `<section class="directory">
  <p>Support: <a href="mailto:Support@BrikTools.com">Support@BrikTools.com</a></p>
  <p>Sales: <a href="mailto:SALES@briktools.com">SALES@briktools.com</a> | https://briktools.com/pipelines/</p>
  <p>Security: security@briktools.com (repeat: Support@BrikTools.com)</p>
  <p>Press: Alice@Example.org · Phone: +1-415-555-0199</p>
</section>`,
    steps: [
      { id: 'tpl-ec-1', type: 'txt-strip-html', enabled: true, params: {} },
      { id: 'tpl-ec-2', type: 'txt-extract', enabled: true, params: { target: 'emails', uniqueOnly: true } },
      { id: 'tpl-ec-3', type: 'txt-case', enabled: true, params: { mode: 'lower' } },
      { id: 'tpl-ec-4', type: 'txt-sort-lines', enabled: true, params: { direction: 'asc' } },
    ],
  },
  {
    id: 'markdown-to-clean-html',
    category: 'text',
    domain: 'text',
    title: 'Markdown to Clean HTML',
    subtitle: 'Normalize Whitespace -> Render GFM HTML',
    sampleInput: `# Release Notes v2.4   \r\n\r\nAll **BrikTools** workflows run locally with zero uploads.   \r\n\r\n- Added 5 composable pipeline steps\r\n- Added 9 ready-to-run workflow templates\r\n\r\n| Step | Domain | Status |\r\n| --- | --- | --- |\r\n| \`md-to-html\` | Text | Ready |\r\n`,
    steps: [
      { id: 'tpl-md-1', type: 'txt-normalize-ws', enabled: true, params: { removeEmptyLines: false } },
      { id: 'tpl-md-2', type: 'md-to-html', enabled: true, params: { breaks: false } },
    ],
  },
  {
    id: 'csv-clean-to-json',
    category: 'data',
    domain: 'text',
    title: 'CSV Clean to Sorted JSON',
    subtitle: 'Normalize -> Deduplicate Rows -> CSV to JSON -> Sort Keys',
    sampleInput: `role,name,active,id
admin,Ada Lovelace,true,101
editor,Grace Hopper,true,102
admin,Ada Lovelace,true,101
viewer,Linus Torvalds,false,103`,
    steps: [
      { id: 'tpl-csv-1', type: 'txt-normalize-ws', enabled: true, params: { removeEmptyLines: true } },
      { id: 'tpl-csv-2', type: 'txt-dedupe-lines', enabled: true, params: { caseInsensitive: false } },
      { id: 'tpl-csv-3', type: 'csv-to-json', enabled: true, params: { indent: 2 } },
      { id: 'tpl-csv-4', type: 'json-sort-keys', enabled: true, params: {} },
    ],
  },
  {
    id: 'yaml-to-minified-json',
    category: 'data',
    domain: 'text',
    title: 'YAML to Canonical JSON',
    subtitle: 'YAML to JSON -> Deep Sort Keys -> Format JSON',
    sampleInput: `service: briktools-edge
version: 2
features:
  offline: true
  maxUploadBytes: 0
routes:
  - /pipelines/
  - /tools/`,
    steps: [
      { id: 'tpl-yaml-1', type: 'yaml-to-json', enabled: true, params: { indent: 2 } },
      { id: 'tpl-yaml-2', type: 'json-sort-keys', enabled: true, params: {} },
      { id: 'tpl-yaml-3', type: 'json-format', enabled: true, params: { mode: 'pretty', indent: 2 } },
    ],
  },
  {
    id: 'redact-logs-pii',
    category: 'security',
    domain: 'text',
    title: 'Redact Server Logs PII',
    subtitle: 'Normalize -> Redact Emails/Phones/IPv4/Tokens -> Dedupe',
    sampleInput: `[2026-12-11T10:00:00Z] INFO auth user=alice@example.com ip=203.0.113.42 phone=+1-415-555-0199
[2026-12-11T10:01:15Z] WARN api auth="Bearer sk-live-9876543210abcdef" ip=198.51.100.7
[2026-12-11T10:01:15Z] WARN api auth="Bearer sk-live-9876543210abcdef" ip=198.51.100.7
[2026-12-11T10:02:30Z] ERROR deploy token=ghp_abc1234567890xyz aws=AKIAIOSFODNN7EXAMPLE contact=(415) 555-0144`,
    steps: [
      { id: 'tpl-log-1', type: 'txt-normalize-ws', enabled: true, params: { removeEmptyLines: true } },
      {
        id: 'tpl-log-2',
        type: 'txt-redact',
        enabled: true,
        params: {
          emails: true,
          phones: true,
          ipv4: true,
          tokens: true,
          mask: '[REDACTED]',
        },
      },
      { id: 'tpl-log-3', type: 'txt-dedupe-lines', enabled: true, params: { caseInsensitive: false } },
    ],
  },
  {
    id: 'canonical-json-sha256',
    category: 'security',
    domain: 'text',
    title: 'Canonical JSON SHA-256',
    subtitle: 'Sort Keys -> Minify JSON -> Compute SHA-256 Digest',
    sampleInput: `{
  "timestamp": "2026-12-11T10:00:00Z",
  "actor": {
    "role": "admin",
    "id": "usr_42"
  },
  "action": "export.bundle"
}`,
    steps: [
      { id: 'tpl-sha-1', type: 'json-sort-keys', enabled: true, params: {} },
      { id: 'tpl-sha-2', type: 'json-format', enabled: true, params: { mode: 'minify', indent: 2 } },
      { id: 'tpl-sha-3', type: 'txt-sha256', enabled: true, params: {} },
    ],
  },
];

const TEMPLATE_BY_ID: ReadonlyMap<string, WorkflowTemplate> = new Map(
  WORKFLOW_TEMPLATES.map((tpl) => [tpl.id, tpl])
);

export function isValidTemplateId(value: string | null | undefined): value is WorkflowTemplateId {
  return typeof value === 'string' && TEMPLATE_BY_ID.has(value);
}

export function getWorkflowTemplate(id: WorkflowTemplateId): WorkflowTemplate {
  const tpl = TEMPLATE_BY_ID.get(id);
  if (!tpl) {
    throw new Error(`Unknown workflow template: ${id}`);
  }
  return tpl;
}

export function createCustomFromTemplate(
  templateId: WorkflowTemplateId,
  localizedTitle?: string
): CustomPipelineDefinition {
  const tpl = getWorkflowTemplate(templateId);
  return {
    id: generatePipelineId(),
    name: localizedTitle?.trim() || tpl.title,
    domain: tpl.domain,
    updatedAt: Date.now(),
    steps: tpl.steps.map((step) => ({
      ...step,
      id: generateStepId(step.type),
      params: { ...step.params },
    })) as CustomPipelineStep[],
  };
}

// ============================================================================
// localStorage Persistence & Portability
// ============================================================================

function getLocalStorage(): Storage | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function writeSavedCustomPipelines(list: CustomPipelineDefinition[]): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(CUSTOM_PIPELINES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota or privacy-mode storage errors
  }
}

export function loadSavedCustomPipelines(): CustomPipelineDefinition[] {
  const storage = getLocalStorage();
  if (!storage) return [];
  try {
    const rawText = storage.getItem(CUSTOM_PIPELINES_STORAGE_KEY);
    if (!rawText) return [];
    const parsed: unknown = JSON.parse(rawText);
    if (!Array.isArray(parsed)) return [];
    const valid: CustomPipelineDefinition[] = [];
    for (const item of parsed) {
      const def = parseCustomPipelineDefinition(item);
      if (def) valid.push(def);
    }
    return valid.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveCustomPipeline(def: CustomPipelineDefinition): CustomPipelineDefinition[] {
  const validated = parseCustomPipelineDefinition({
    ...def,
    updatedAt: Date.now(),
  });
  if (!validated) {
    throw new Error('Cannot save invalid custom pipeline definition.');
  }
  const existing = loadSavedCustomPipelines().filter((item) => item.id !== validated.id);
  const next = [validated, ...existing].sort((a, b) => b.updatedAt - a.updatedAt);
  writeSavedCustomPipelines(next);
  return next;
}

export function deleteCustomPipeline(id: string): CustomPipelineDefinition[] {
  const next = loadSavedCustomPipelines().filter((item) => item.id !== id);
  writeSavedCustomPipelines(next);
  return next;
}

export function serializeCustomPipeline(def: CustomPipelineDefinition): string {
  return JSON.stringify(def, null, 2);
}

export function importCustomPipelineJson(jsonText: string): CustomPipelineDefinition | null {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return parseCustomPipelineDefinition(parsed);
  } catch {
    return null;
  }
}
