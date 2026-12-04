import type { EngineLoaderMap } from '../../types/tool';

export const businessEngines: EngineLoaderMap = {
  'invoice-document': () => import('./InvoiceDocumentEngine'),
};
