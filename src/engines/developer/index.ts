import type { EngineLoaderMap } from '../../types/tool';

export const developerEngines: EngineLoaderMap = {
  'encoding-bytes': () => import('./EncodingBytesEngine'),
  'regex-suite': () => import('./RegexSuiteEngine'),
  'http-url-network': () => import('./HttpUrlNetworkEngine'),
  'code-format-playground': () => import('./CodeFormatPlaygroundEngine'),
  'dev-ref-generators': () => import('./DevRefGeneratorsEngine'),
};
