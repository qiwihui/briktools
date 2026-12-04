import type { EngineLoaderMap } from '../../types/tool';

export const utilitiesEngines: EngineLoaderMap = {
  'unit-converter': () => import('./UnitConverterEngine'),
  'formula-calculator': () => import('./FormulaCalculatorEngine'),
  'datetime-clock': () => import('./DateTimeClockEngine'),
  'qr-barcode-random': () => import('./QrBarcodeRandomEngine'),
};
