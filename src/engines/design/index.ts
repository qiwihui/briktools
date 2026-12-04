import type { EngineLoaderMap } from '../../types/tool';

export const designEngines: EngineLoaderMap = {
  'color-suite': () => import('./ColorSuiteEngine'),
  'gradient-background': () => import('./GradientBackgroundEngine'),
  'css-effects': () => import('./CssEffectsEngine'),
  'typography-svg-layout': () => import('./TypographySvgLayoutEngine'),
};
