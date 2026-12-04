import type { EngineLoaderMap } from '../../types/tool';

export const filesEngines: EngineLoaderMap = {
  'zip-file-tools': () => import('./ZipFileToolsEngine'),
};
