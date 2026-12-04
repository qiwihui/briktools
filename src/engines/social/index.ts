import type { EngineLoaderMap } from '../../types/tool';

export const socialEngines: EngineLoaderMap = {
  'social-image-maker': () => import('./SocialImageMakerEngine'),
  'social-text-tools': () => import('./SocialTextToolsEngine'),
};
