import type { EngineLoaderMap } from '../../types/tool';

export const pdfEngines: EngineLoaderMap = {
  'pdf-studio': () => import('./PdfStudioEngine'),
  'pdf-assembly': () => import('./PdfAssemblyEngine'),
  'pdf-convert-inspect': () => import('./PdfConvertInspectEngine'),
};
