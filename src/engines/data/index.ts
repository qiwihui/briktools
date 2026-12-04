import type { EngineLoaderMap } from '../../types/tool';

export const dataEngines: EngineLoaderMap = {
  'json-studio': () => import('./JsonStudioEngine'),
  'csv-studio': () => import('./CsvStudioEngine'),
  'stats-mock-data': () => import('./StatsMockDataEngine'),
};
