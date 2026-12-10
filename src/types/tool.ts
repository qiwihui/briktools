import type React from 'react';

export type CategoryId =
  | 'images'
  | 'pdf'
  | 'data'
  | 'developer'
  | 'text'
  | 'design'
  | 'files'
  | 'utilities'
  | 'business'
  | 'social'
  | 'security'
  | 'media';

export type InputKind =
  | 'image'
  | 'pdf'
  | 'csv'
  | 'json'
  | 'zip'
  | 'text'
  | 'audio'
  | 'video'
  | 'svg'
  | 'font'
  | 'file';

export type LocaleCode = 'en' | 'zh' | 'ja' | 'es' | 'fr' | 'de' | 'hi' | 'ar' | 'he' | 'tr' | 'pt' | 'ko';

export type EngineId =
  // Images (7)
  | 'photo-editor'
  | 'screenshot-studio'
  | 'image-effects'
  | 'image-convert-compress'
  | 'image-geometry'
  | 'image-annotate-bg'
  | 'image-inspect-assets'
  // Social (2)
  | 'social-image-maker'
  | 'social-text-tools'
  // PDF (3)
  | 'pdf-studio'
  | 'pdf-assembly'
  | 'pdf-convert-inspect'
  // Business (1)
  | 'invoice-document'
  // Data (3)
  | 'json-studio'
  | 'csv-studio'
  | 'stats-mock-data'
  // Developer (5)
  | 'encoding-bytes'
  | 'regex-suite'
  | 'http-url-network'
  | 'code-format-playground'
  | 'dev-ref-generators'
  // Text (3)
  | 'text-cleaner-extractor'
  | 'case-unicode-text'
  | 'word-markdown-suite'
  // Design (4)
  | 'color-suite'
  | 'gradient-background'
  | 'css-effects'
  | 'typography-svg-layout'
  // Files (1)
  | 'zip-file-tools'
  // Utilities (4)
  | 'unit-converter'
  | 'formula-calculator'
  | 'datetime-clock'
  | 'qr-barcode-random'
  // Security (2)
  | 'password-secret'
  | 'crypto-hash-auth'
  // Media (4)
  | 'webaudio-synth'
  | 'audio-processor'
  | 'video-suite'
  | 'media-recorder';

export interface CategoryMeta {
  id: CategoryId;
  index: string; // "01".."12"
  name: string;
  description: string;
  colorVar: string;
  featuredSlugs: string[];
}

export interface ToolReferenceRow {
  cells: string[];
  copyValue?: string;
}

export interface ToolReferenceSection {
  heading: string;
  intro?: string;
  columns: string[];
  rows: ToolReferenceRow[];
}

export interface ToolDefinition {
  slug: string;
  title: string;
  description: string;
  seoTitle?: string;
  seoDescription?: string;
  canonicalSlug?: string;
  answerSummary?: string;
  supportedFormats?: string[];
  mcpTool?: string;
  primaryCategory: CategoryId;
  categories: CategoryId[];
  inputTypes: InputKind[];
  popularRank: number;
  recommendedRank: number;
  relatedSlugs: string[];
  engineId: EngineId;
  preset: Record<string, unknown>;
  howToSteps: [string, string, string];
  faqs: { q: string; a: string }[];
  referenceSections?: ToolReferenceSection[];
}

export interface ToolEngineProps {
  tool: ToolDefinition;
  initialFile?: File | null;
  initialText?: string | null;
  onStatusChange?: (status: string) => void;
  onRegisterActions?: (actions: React.ReactNode) => void;
}

export type EngineLoaderMap = Record<
  string,
  () => Promise<{ default: React.ComponentType<ToolEngineProps> }>
>;
