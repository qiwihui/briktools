import type { EngineLoaderMap } from '../../types/tool';

export const imagesEngines: EngineLoaderMap = {
  'photo-editor': () => import('./PhotoEditorEngine'),
  'screenshot-studio': () => import('./ScreenshotStudioEngine'),
  'image-effects': () => import('./ImageEffectsEngine'),
  'image-convert-compress': () => import('./ImageConvertCompressEngine'),
  'image-geometry': () => import('./ImageGeometryEngine'),
  'image-annotate-bg': () => import('./ImageAnnotateBgEngine'),
  'image-inspect-assets': () => import('./ImageInspectAssetsEngine'),
};
