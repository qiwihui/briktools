import type { EngineLoaderMap } from '../../types/tool';

export const textEngines: EngineLoaderMap = {
  'text-cleaner-extractor': () => import('./TextCleanerExtractorEngine'),
  'case-unicode-text': () => import('./CaseUnicodeTextEngine'),
  'word-markdown-suite': () => import('./WordMarkdownSuiteEngine'),
};
