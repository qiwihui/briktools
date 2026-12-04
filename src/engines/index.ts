import type React from 'react';
import type { EngineId, EngineLoaderMap, ToolEngineProps } from '../types/tool';
import { businessEngines } from './business';
import { dataEngines } from './data';
import { designEngines } from './design';
import { developerEngines } from './developer';
import { filesEngines } from './files';
import { imagesEngines } from './images';
import { mediaEngines } from './media';
import { pdfEngines } from './pdf';
import { securityEngines } from './security';
import { socialEngines } from './social';
import { textEngines } from './text';
import { utilitiesEngines } from './utilities';

export const ENGINE_LOADERS: EngineLoaderMap = {
  ...imagesEngines,
  ...socialEngines,
  ...pdfEngines,
  ...businessEngines,
  ...dataEngines,
  ...developerEngines,
  ...textEngines,
  ...designEngines,
  ...filesEngines,
  ...utilitiesEngines,
  ...securityEngines,
  ...mediaEngines,
};

export function loadToolEngine(
  engineId: EngineId
): Promise<{ default: React.ComponentType<ToolEngineProps> }> {
  const loader = ENGINE_LOADERS[engineId];
  if (!loader) {
    return Promise.reject(new Error(`Engine "${engineId}" is not registered.`));
  }
  return loader();
}
