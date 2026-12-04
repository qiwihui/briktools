import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Sparkles } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  CopyButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

export type UnitCategory =
  | 'Length'
  | 'Area'
  | 'Volume'
  | 'Mass'
  | 'Temperature'
  | 'Speed'
  | 'Time'
  | 'Data'
  | 'Pressure'
  | 'Energy'
  | 'Angle';

interface UnitDef {
  id: string;
  name: string;
  symbol: string;
  /** Factor to convert 1 unit -> category base unit (for linear units). */
  toBase?: number;
  /** Custom conversion to base unit (used for Temperature). */
  toBaseFn?: (v: number) => number;
  /** Custom conversion from base unit (used for Temperature). */
  fromBaseFn?: (v: number) => number;
}

const CATEGORIES: UnitCategory[] = [
  'Length',
  'Area',
  'Volume',
  'Mass',
  'Temperature',
  'Speed',
  'Time',
  'Data',
  'Pressure',
  'Energy',
  'Angle',
];

const UNIT_CATALOG: Record<UnitCategory, UnitDef[]> = {
  Length: [
    { id: 'm', name: 'Meter', symbol: 'm', toBase: 1 },
    { id: 'km', name: 'Kilometer', symbol: 'km', toBase: 1000 },
    { id: 'cm', name: 'Centimeter', symbol: 'cm', toBase: 0.01 },
    { id: 'mm', name: 'Millimeter', symbol: 'mm', toBase: 0.001 },
    { id: 'um', name: 'Micrometer', symbol: 'µm', toBase: 1e-6 },
    { id: 'nm', name: 'Nanometer', symbol: 'nm', toBase: 1e-9 },
    { id: 'mi', name: 'Mile', symbol: 'mi', toBase: 1609.344 },
    { id: 'yd', name: 'Yard', symbol: 'yd', toBase: 0.9144 },
    { id: 'ft', name: 'Foot', symbol: 'ft', toBase: 0.3048 },
    { id: 'in', name: 'Inch', symbol: 'in', toBase: 0.0254 },
    { id: 'nmi', name: 'Nautical Mile', symbol: 'nmi', toBase: 1852 },
  ],
  Area: [
    { id: 'm2', name: 'Square Meter', symbol: 'm²', toBase: 1 },
    { id: 'km2', name: 'Square Kilometer', symbol: 'km²', toBase: 1e6 },
    { id: 'cm2', name: 'Square Centimeter', symbol: 'cm²', toBase: 1e-4 },
    { id: 'mm2', name: 'Square Millimeter', symbol: 'mm²', toBase: 1e-6 },
    { id: 'ha', name: 'Hectare', symbol: 'ha', toBase: 10000 },
    { id: 'acre', name: 'Acre', symbol: 'ac', toBase: 4046.8564224 },
    { id: 'mi2', name: 'Square Mile', symbol: 'mi²', toBase: 2589988.110336 },
    { id: 'yd2', name: 'Square Yard', symbol: 'yd²', toBase: 0.83612736 },
    { id: 'ft2', name: 'Square Foot', symbol: 'ft²', toBase: 0.09290304 },
    { id: 'in2', name: 'Square Inch', symbol: 'in²', toBase: 0.00064516 },
  ],
  Volume: [
    { id: 'L', name: 'Liter', symbol: 'L', toBase: 1 },
    { id: 'mL', name: 'Milliliter', symbol: 'mL', toBase: 0.001 },
    { id: 'm3', name: 'Cubic Meter', symbol: 'm³', toBase: 1000 },
    { id: 'cm3', name: 'Cubic Centimeter', symbol: 'cm³', toBase: 0.001 },
    { id: 'gal_us', name: 'US Gallon', symbol: 'gal', toBase: 3.785411784 },
    { id: 'qt_us', name: 'US Quart', symbol: 'qt', toBase: 0.946352946 },
    { id: 'pt_us', name: 'US Pint', symbol: 'pt', toBase: 0.473176473 },
    { id: 'cup_us', name: 'US Cup', symbol: 'cup', toBase: 0.2365882365 },
    { id: 'floz_us', name: 'US Fluid Ounce', symbol: 'fl oz', toBase: 0.0295735295625 },
    { id: 'tbsp', name: 'Tablespoon (US)', symbol: 'tbsp', toBase: 0.01478676478125 },
    { id: 'tsp', name: 'Teaspoon (US)', symbol: 'tsp', toBase: 0.00492892159375 },
    { id: 'gal_imp', name: 'Imperial Gallon', symbol: 'imp gal', toBase: 4.54609 },
    { id: 'ft3', name: 'Cubic Foot', symbol: 'ft³', toBase: 28.316846592 },
    { id: 'in3', name: 'Cubic Inch', symbol: 'in³', toBase: 0.016387064 },
  ],
  Mass: [
    { id: 'kg', name: 'Kilogram', symbol: 'kg', toBase: 1 },
    { id: 'g', name: 'Gram', symbol: 'g', toBase: 0.001 },
    { id: 'mg', name: 'Milligram', symbol: 'mg', toBase: 1e-6 },
    { id: 'ug', name: 'Microgram', symbol: 'µg', toBase: 1e-9 },
    { id: 't', name: 'Metric Tonne', symbol: 't', toBase: 1000 },
    { id: 'lb', name: 'Pound', symbol: 'lb', toBase: 0.45359237 },
    { id: 'oz', name: 'Ounce', symbol: 'oz', toBase: 0.028349523125 },
    { id: 'st', name: 'Stone', symbol: 'st', toBase: 6.35029318 },
    { id: 'ton_us', name: 'Short Ton (US)', symbol: 'ton', toBase: 907.18474 },
  ],
  Temperature: [
    {
      id: 'C',
      name: 'Celsius',
      symbol: '°C',
      toBaseFn: (v) => v,
      fromBaseFn: (c) => c,
    },
    {
      id: 'F',
      name: 'Fahrenheit',
      symbol: '°F',
      toBaseFn: (f) => ((f - 32) * 5) / 9,
      fromBaseFn: (c) => (c * 9) / 5 + 32,
    },
    {
      id: 'K',
      name: 'Kelvin',
      symbol: 'K',
      toBaseFn: (k) => k - 273.15,
      fromBaseFn: (c) => c + 273.15,
    },
    {
      id: 'R',
      name: 'Rankine',
      symbol: '°R',
      toBaseFn: (r) => (r * 5) / 9 - 273.15,
      fromBaseFn: (c) => ((c + 273.15) * 9) / 5,
    },
  ],
  Speed: [
    { id: 'mps', name: 'Meters per Second', symbol: 'm/s', toBase: 1 },
    { id: 'kmh', name: 'Kilometers per Hour', symbol: 'km/h', toBase: 1 / 3.6 },
    { id: 'mph', name: 'Miles per Hour', symbol: 'mph', toBase: 0.44704 },
    { id: 'kn', name: 'Knot', symbol: 'kn', toBase: 1852 / 3600 },
    { id: 'fps', name: 'Feet per Second', symbol: 'ft/s', toBase: 0.3048 },
    { id: 'mach', name: 'Mach (ISA sea level)', symbol: 'Ma', toBase: 340.29 },
  ],
  Time: [
    { id: 's', name: 'Second', symbol: 's', toBase: 1 },
    { id: 'ms', name: 'Millisecond', symbol: 'ms', toBase: 0.001 },
    { id: 'us', name: 'Microsecond', symbol: 'µs', toBase: 1e-6 },
    { id: 'ns', name: 'Nanosecond', symbol: 'ns', toBase: 1e-9 },
    { id: 'min', name: 'Minute', symbol: 'min', toBase: 60 },
    { id: 'h', name: 'Hour', symbol: 'h', toBase: 3600 },
    { id: 'd', name: 'Day', symbol: 'd', toBase: 86400 },
    { id: 'wk', name: 'Week', symbol: 'wk', toBase: 604800 },
    { id: 'mo', name: 'Month (avg 30.4375d)', symbol: 'mo', toBase: 2629800 },
    { id: 'yr', name: 'Year (Julian 365.25d)', symbol: 'yr', toBase: 31557600 },
  ],
  Data: [
    { id: 'b', name: 'Bit', symbol: 'b', toBase: 0.125 },
    { id: 'B', name: 'Byte', symbol: 'B', toBase: 1 },
    { id: 'KB', name: 'Kilobyte (10³)', symbol: 'KB', toBase: 1e3 },
    { id: 'MB', name: 'Megabyte (10⁶)', symbol: 'MB', toBase: 1e6 },
    { id: 'GB', name: 'Gigabyte (10⁹)', symbol: 'GB', toBase: 1e9 },
    { id: 'TB', name: 'Terabyte (10¹²)', symbol: 'TB', toBase: 1e12 },
    { id: 'PB', name: 'Petabyte (10¹⁵)', symbol: 'PB', toBase: 1e15 },
    { id: 'KiB', name: 'Kibibyte (2¹⁰)', symbol: 'KiB', toBase: 1024 },
    { id: 'MiB', name: 'Mebibyte (2²⁰)', symbol: 'MiB', toBase: 1024 ** 2 },
    { id: 'GiB', name: 'Gibibyte (2³⁰)', symbol: 'GiB', toBase: 1024 ** 3 },
    { id: 'TiB', name: 'Tebibyte (2⁴⁰)', symbol: 'TiB', toBase: 1024 ** 4 },
  ],
  Pressure: [
    { id: 'Pa', name: 'Pascal', symbol: 'Pa', toBase: 1 },
    { id: 'kPa', name: 'Kilopascal', symbol: 'kPa', toBase: 1000 },
    { id: 'MPa', name: 'Megapascal', symbol: 'MPa', toBase: 1e6 },
    { id: 'bar', name: 'Bar', symbol: 'bar', toBase: 1e5 },
    { id: 'mbar', name: 'Millibar / hPa', symbol: 'mbar', toBase: 100 },
    { id: 'atm', name: 'Standard Atmosphere', symbol: 'atm', toBase: 101325 },
    { id: 'psi', name: 'Pound per Sq Inch', symbol: 'psi', toBase: 6894.757293168361 },
    { id: 'mmHg', name: 'Millimeter of Mercury', symbol: 'mmHg', toBase: 133.322387415 },
  ],
  Energy: [
    { id: 'J', name: 'Joule', symbol: 'J', toBase: 1 },
    { id: 'kJ', name: 'Kilojoule', symbol: 'kJ', toBase: 1000 },
    { id: 'MJ', name: 'Megajoule', symbol: 'MJ', toBase: 1e6 },
    { id: 'cal', name: 'Calorie (thermochemical)', symbol: 'cal', toBase: 4.184 },
    { id: 'kcal', name: 'Kilocalorie (Food Cal)', symbol: 'kcal', toBase: 4184 },
    { id: 'Wh', name: 'Watt-hour', symbol: 'Wh', toBase: 3600 },
    { id: 'kWh', name: 'Kilowatt-hour', symbol: 'kWh', toBase: 3.6e6 },
    { id: 'eV', name: 'Electronvolt', symbol: 'eV', toBase: 1.602176634e-19 },
    { id: 'BTU', name: 'British Thermal Unit (IT)', symbol: 'BTU', toBase: 1055.05585262 },
    { id: 'ftlbf', name: 'Foot-pound', symbol: 'ft·lbf', toBase: 1.3558179483314 },
  ],
  Angle: [
    { id: 'deg', name: 'Degree', symbol: '°', toBase: 1 },
    { id: 'rad', name: 'Radian', symbol: 'rad', toBase: 180 / Math.PI },
    { id: 'grad', name: 'Gradian', symbol: 'grad', toBase: 0.9 },
    { id: 'turn', name: 'Turn / Revolution', symbol: 'turn', toBase: 360 },
    { id: 'arcmin', name: 'Arcminute', symbol: "'", toBase: 1 / 60 },
    { id: 'arcsec', name: 'Arcsecond', symbol: '"', toBase: 1 / 3600 },
  ],
};

const DEFAULT_PAIRS: Record<UnitCategory, [string, string, string]> = {
  Length: ['km', 'mi', '10'],
  Area: ['m2', 'ft2', '100'],
  Volume: ['L', 'gal_us', '5'],
  Mass: ['kg', 'lb', '70'],
  Temperature: ['C', 'F', '25'],
  Speed: ['kmh', 'mph', '100'],
  Time: ['h', 's', '2.5'],
  Data: ['GiB', 'GB', '16'],
  Pressure: ['atm', 'psi', '1'],
  Energy: ['kWh', 'kcal', '1'],
  Angle: ['deg', 'rad', '180'],
};

function convertUnit(value: number, from: UnitDef, to: UnitDef): number {
  if (!Number.isFinite(value)) return Number.NaN;
  if (from.id === to.id) return value;
  const baseValue = from.toBaseFn
    ? from.toBaseFn(value)
    : value * (from.toBase ?? 1);
  return to.fromBaseFn ? to.fromBaseFn(baseValue) : baseValue / (to.toBase ?? 1);
}

function formatNumberHighPrecision(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (Object.is(n, -0) || Math.abs(n) === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-7)) {
    return n.toExponential(8).replace(/\.?0+e/, 'e');
  }
  const rounded = Number(n.toPrecision(12));
  if (Math.abs(rounded) >= 1000) {
    return rounded.toLocaleString('en-US', { maximumFractionDigits: 8 });
  }
  return String(rounded);
}

function formatRawHighPrecision(n: number): string {
  if (!Number.isFinite(n)) return '';
  if (Object.is(n, -0) || Math.abs(n) === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-7)) {
    return n.toExponential(10).replace(/\.?0+e/, 'e');
  }
  return String(Number(n.toPrecision(12)));
}

function resolveInitialCategory(raw?: unknown): UnitCategory {
  if (typeof raw === 'string' && CATEGORIES.includes(raw as UnitCategory)) {
    return raw as UnitCategory;
  }
  return 'Length';
}

const UnitConverterEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
}) => {
  const initialCategory = resolveInitialCategory(tool.preset?.category);
  const [category, setCategory] = useState<UnitCategory>(initialCategory);
  const [fromId, setFromId] = useState<string>(DEFAULT_PAIRS[initialCategory][0]);
  const [toId, setToId] = useState<string>(DEFAULT_PAIRS[initialCategory][1]);
  const [inputValue, setInputValue] = useState<string>(() => {
    if (initialText && Number.isFinite(Number(initialText.trim()))) {
      return initialText.trim();
    }
    return DEFAULT_PAIRS[initialCategory][2];
  });

  useEffect(() => {
    const nextCat = resolveInitialCategory(tool.preset?.category);
    setCategory(nextCat);
    setFromId(DEFAULT_PAIRS[nextCat][0]);
    setToId(DEFAULT_PAIRS[nextCat][1]);
    if (!initialText) {
      setInputValue(DEFAULT_PAIRS[nextCat][2]);
    }
  }, [tool.slug, tool.preset?.category, initialText]);

  const handleCategoryChange = (nextCatStr: string) => {
    const nextCat = resolveInitialCategory(nextCatStr);
    setCategory(nextCat);
    setFromId(DEFAULT_PAIRS[nextCat][0]);
    setToId(DEFAULT_PAIRS[nextCat][1]);
    setInputValue(DEFAULT_PAIRS[nextCat][2]);
  };

  const units = UNIT_CATALOG[category];
  const fromUnit = useMemo(
    () => units.find((u) => u.id === fromId) ?? units[0],
    [units, fromId]
  );
  const toUnit = useMemo(
    () => units.find((u) => u.id === toId) ?? units[1] ?? units[0],
    [units, toId]
  );

  const parsedValue = useMemo(() => {
    const trimmed = inputValue.trim();
    if (!trimmed) return Number.NaN;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : Number.NaN;
  }, [inputValue]);

  const convertedValue = useMemo(
    () => convertUnit(parsedValue, fromUnit, toUnit),
    [parsedValue, fromUnit, toUnit]
  );

  const formattedResult = useMemo(
    () => formatNumberHighPrecision(convertedValue),
    [convertedValue]
  );
  const rawCopyResult = useMemo(
    () => formatRawHighPrecision(convertedValue),
    [convertedValue]
  );

  const allConversions = useMemo(
    () =>
      units.map((unit) => {
        const val = convertUnit(parsedValue, fromUnit, unit);
        return {
          unit,
          value: val,
          formatted: formatNumberHighPrecision(val),
          raw: formatRawHighPrecision(val),
        };
      }),
    [units, parsedValue, fromUnit]
  );

  const tableTsv = useMemo(() => {
    if (!Number.isFinite(parsedValue)) return '';
    const header = `Unit\tSymbol\tValue`;
    const rows = allConversions.map(
      (r) => `${r.unit.name}\t${r.unit.symbol}\t${r.raw}`
    );
    return [header, ...rows].join('\n');
  }, [allConversions, parsedValue]);

  const formulaNote = useMemo(() => {
    if (category === 'Temperature') {
      const c = fromUnit.toBaseFn ? fromUnit.toBaseFn(parsedValue) : parsedValue;
      return Number.isFinite(c)
        ? `Reference: ${formatNumberHighPrecision(c)} °C = ${formatNumberHighPrecision(c + 273.15)} K`
        : 'Enter a valid temperature value';
    }
    const unitRatio = convertUnit(1, fromUnit, toUnit);
    return `1 ${fromUnit.symbol} = ${formatNumberHighPrecision(unitRatio)} ${toUnit.symbol}`;
  }, [category, fromUnit, toUnit, parsedValue]);

  useEffect(() => {
    if (Number.isFinite(parsedValue) && Number.isFinite(convertedValue)) {
      onStatusChange?.(
        `${inputValue.trim()} ${fromUnit.symbol} = ${formattedResult} ${toUnit.symbol}`
      );
    } else {
      onStatusChange?.(`${category} · Enter a numeric value`);
    }
  }, [
    category,
    parsedValue,
    convertedValue,
    inputValue,
    fromUnit.symbol,
    toUnit.symbol,
    formattedResult,
    onStatusChange,
  ]);

  const handleSwap = () => {
    setFromId(toUnit.id);
    setToId(fromUnit.id);
  };

  return (
    <div className="space-y-4">
      <BrutalTabs
        tabs={CATEGORIES.map((c) => ({ id: c, label: c }))}
        active={category}
        onChange={handleCategoryChange}
      />

      <div className="brutal-card p-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <BrutalInput
              label={`Value (${fromUnit.symbol})`}
              type="text"
              inputMode="decimal"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Enter value..."
              className="font-mono text-base font-bold"
            />
          </div>

          <div className="md:col-span-4">
            <BrutalSelect
              label="From"
              value={fromUnit.id}
              onChange={(e) => setFromId(e.target.value)}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.symbol})
                </option>
              ))}
            </BrutalSelect>
          </div>

          <div className="flex justify-center md:col-span-1">
            <BrutalButton
              type="button"
              variant="accent"
              onClick={handleSwap}
              title="Swap From and To units"
              aria-label="Swap units"
              className="w-full md:w-auto"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </BrutalButton>
          </div>

          <div className="md:col-span-4">
            <BrutalSelect
              label="To"
              value={toUnit.id}
              onChange={(e) => setToId(e.target.value)}
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.symbol})
                </option>
              ))}
            </BrutalSelect>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="min-w-0 space-y-1">
            <div className="mono-label text-[var(--ink-3)]">
              Converted Result · {category}
            </div>
            <div className="break-all font-mono text-2xl font-black text-[var(--ink)] sm:text-3xl">
              {formattedResult}{' '}
              <span className="text-lg font-bold text-[var(--ink-2)]">
                {toUnit.symbol}
              </span>
            </div>
            <div className="text-xs font-medium text-[var(--ink-2)]">{formulaNote}</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CopyButton
              text={rawCopyResult ? `${rawCopyResult} ${toUnit.symbol}` : ''}
              label="Copy with unit"
            />
            <CopyButton text={rawCopyResult} label="Copy value" variant="primary" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mono-label text-[var(--ink-3)]">Quick Values:</span>
          {['0', '1', '10', '100', '1000'].map((preset) => (
            <BrutalButton
              key={preset}
              type="button"
              size="sm"
              onClick={() => setInputValue(preset)}
            >
              {preset}
            </BrutalButton>
          ))}
          <BrutalButton
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setInputValue(DEFAULT_PAIRS[category][2])}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Reset Sample</span>
          </BrutalButton>
        </div>
      </div>

      <div className="brutal-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-4 py-2.5">
          <div>
            <span className="mono-label text-[var(--ink-2)]">
              All {category} Units ({units.length})
            </span>
          </div>
          <CopyButton text={tableTsv} label="Copy Table" variant="default" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line-mid)] bg-[var(--field)] text-xs uppercase text-[var(--ink-3)]">
                <th className="px-4 py-2 font-mono">Unit</th>
                <th className="px-4 py-2 font-mono">Symbol</th>
                <th className="px-4 py-2 text-right font-mono">Converted Value</th>
                <th className="px-4 py-2 text-right font-mono">Action</th>
              </tr>
            </thead>
            <tbody>
              {allConversions.map(({ unit, formatted, raw }) => {
                const isTarget = unit.id === toUnit.id;
                const isSource = unit.id === fromUnit.id;
                return (
                  <tr
                    key={unit.id}
                    className={`border-b border-[var(--line-soft)] transition-colors ${
                      isTarget
                        ? 'bg-[var(--cat-tint)] font-semibold'
                        : 'hover:bg-[var(--field)]'
                    }`}
                  >
                    <td className="px-4 py-2 text-[var(--ink)]">
                      <button
                        type="button"
                        onClick={() => setToId(unit.id)}
                        className="cursor-pointer text-left hover:underline"
                        title="Click to select as target unit"
                      >
                        {unit.name}
                      </button>
                      {isSource ? (
                        <span className="ml-2 rounded border border-[var(--ink)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                          FROM
                        </span>
                      ) : null}
                      {isTarget ? (
                        <span className="ml-2 rounded border border-[var(--ink)] bg-[var(--cat)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1c1b18]">
                          TO
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-[var(--ink-2)]">
                      {unit.symbol}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-sm font-bold text-[var(--ink)]">
                      {formatted}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <CopyButton text={raw} label="Copy" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default UnitConverterEngine;
