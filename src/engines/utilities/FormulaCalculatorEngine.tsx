import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  CopyButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';
import {
  CALCULATOR_DEFINITIONS,
  CALCULATOR_LIST,
  type CalcField,
  type CalculatorDefinition,
} from './calculatorDefinitions';
import {
  AgeCalculatorUI,
  AmountInWordsUI,
  BmiCalculatorUI,
  CalorieCalculatorUI,
  FractionCalculatorUI,
  NumberBaseConverterUI,
  NumberToWordsUI,
  PrimeCheckerUI,
  QuadraticSolverUI,
  RomanNumeralsUI,
  ScientificCalculatorUI,
} from './FormulaSpecialCalculators';

export { CALCULATOR_DEFINITIONS };

function buildDefaults(def: CalculatorDefinition): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of def.fields ?? []) {
    out[f.key] = f.defaultValue;
  }
  return out;
}

const SpecialCalculatorRenderer: React.FC<{
  slug: string;
  onStatus?: (s: string) => void;
}> = ({ slug, onStatus }) => {
  switch (slug) {
    case 'scientific-calculator':
      return <ScientificCalculatorUI onStatus={onStatus} />;
    case 'number-base-converter':
      return <NumberBaseConverterUI onStatus={onStatus} />;
    case 'roman-numerals':
      return <RomanNumeralsUI onStatus={onStatus} />;
    case 'number-to-words':
      return <NumberToWordsUI onStatus={onStatus} />;
    case 'amount-in-words':
      return <AmountInWordsUI onStatus={onStatus} />;
    case 'fraction-calculator':
      return <FractionCalculatorUI onStatus={onStatus} />;
    case 'quadratic-solver':
      return <QuadraticSolverUI onStatus={onStatus} />;
    case 'age-calculator':
      return <AgeCalculatorUI onStatus={onStatus} />;
    case 'bmi-calculator':
      return <BmiCalculatorUI onStatus={onStatus} />;
    case 'calorie-calculator':
      return <CalorieCalculatorUI onStatus={onStatus} />;
    case 'prime-checker':
      return <PrimeCheckerUI onStatus={onStatus} />;
    default:
      return null;
  }
};

const FormulaCalculatorEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
}) => {
  const resolvedSlug =
    (typeof tool.preset?.calcId === 'string' && tool.preset.calcId) || tool.slug;
  const initialCalcId = CALCULATOR_DEFINITIONS[resolvedSlug]
    ? resolvedSlug
    : 'percentage-calculator';

  const [activeId, setActiveId] = useState<string>(initialCalcId);
  const activeDef = CALCULATOR_DEFINITIONS[activeId] ?? CALCULATOR_LIST[0];

  const [values, setValues] = useState<Record<string, string>>(() =>
    buildDefaults(activeDef)
  );

  useEffect(() => {
    const nextId = CALCULATOR_DEFINITIONS[resolvedSlug]
      ? resolvedSlug
      : 'percentage-calculator';
    setActiveId(nextId);
    const def = CALCULATOR_DEFINITIONS[nextId];
    const defaults = buildDefaults(def);
    if (initialText && def.fields && def.fields.length > 0) {
      defaults[def.fields[0].key] = initialText.trim();
    }
    setValues(defaults);
  }, [resolvedSlug, initialText]);

  const handleSelectCalculator = (nextId: string) => {
    const def = CALCULATOR_DEFINITIONS[nextId];
    if (!def) return;
    setActiveId(nextId);
    setValues(buildDefaults(def));
  };

  const handleFieldChange = (key: string, val: string) => {
    setValues((prev) => ({ ...prev, [key]: val }));
  };

  const formulaResult = useMemo(() => {
    if (activeDef.kind !== 'formula' || !activeDef.compute) return null;
    return activeDef.compute(values);
  }, [activeDef, values]);

  useEffect(() => {
    if (formulaResult && !formulaResult.error) {
      onStatusChange?.(`${formulaResult.primaryLabel}: ${formulaResult.primaryValue}`);
    }
  }, [formulaResult, onStatusChange]);

  const groupedCalculators = useMemo(() => {
    const map = new Map<string, CalculatorDefinition[]>();
    for (const item of CALCULATOR_LIST) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return [...map.entries()];
  }, []);

  const renderField = (field: CalcField) => {
    const val = values[field.key] ?? field.defaultValue;
    if (field.type === 'select') {
      return (
        <BrutalSelect
          key={field.key}
          label={field.label}
          value={val}
          onChange={(e) => handleFieldChange(field.key, e.target.value)}
        >
          {(field.options ?? []).map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </BrutalSelect>
      );
    }
    if (field.type === 'textarea') {
      return (
        <label key={field.key} className="block space-y-1 sm:col-span-2">
          <span className="block text-xs font-bold text-[var(--ink-2)]">{field.label}</span>
          <textarea
            rows={4}
            value={val}
            onChange={(e) => handleFieldChange(field.key, e.target.value)}
            placeholder={field.placeholder}
            className="brutal-textarea w-full font-mono text-sm"
          />
          {field.hint ? (
            <span className="block text-[11px] text-[var(--ink-3)]">{field.hint}</span>
          ) : null}
        </label>
      );
    }
    return (
      <BrutalInput
        key={field.key}
        label={field.label}
        type={field.type}
        value={val}
        step={field.step}
        min={field.min}
        max={field.max}
        placeholder={field.placeholder}
        onChange={(e) => handleFieldChange(field.key, e.target.value)}
        className="font-mono font-semibold"
      />
    );
  };

  return (
    <div className="space-y-4">
      <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="min-w-0 flex-1">
          <div className="mono-label text-[var(--ink-3)]">{activeDef.category}</div>
          <div className="text-sm font-bold text-[var(--ink)]">{activeDef.description}</div>
          <div className="mt-1 font-mono text-xs text-[var(--ink-2)]">
            Formula: {activeDef.formulaText}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Switch calculator"
            value={activeDef.slug}
            onChange={(e) => handleSelectCalculator(e.target.value)}
            className="brutal-select text-xs font-semibold"
          >
            {groupedCalculators.map(([cat, items]) => (
              <optgroup key={cat} label={cat}>
                {items.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {activeDef.kind === 'formula' && (
            <BrutalButton
              type="button"
              size="sm"
              onClick={() => setValues(buildDefaults(activeDef))}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </BrutalButton>
          )}
        </div>
      </div>

      {activeDef.kind === 'special' ? (
        <SpecialCalculatorRenderer slug={activeDef.slug} onStatus={onStatusChange} />
      ) : (
        <div className="space-y-4">
          <div className="brutal-card p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {(activeDef.fields ?? []).map(renderField)}
            </div>
          </div>

          {formulaResult ? (
            formulaResult.error ? (
              <div className="brutal-card border-[var(--danger)] p-4 font-mono text-xs text-[var(--danger)]">
                {formulaResult.error}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="brutal-card space-y-3 bg-[var(--cat-tint)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mono-label text-[var(--ink-3)]">
                        {formulaResult.primaryLabel}
                      </div>
                      <div className="mt-1 break-words font-mono text-3xl font-black text-[var(--ink)]">
                        {formulaResult.primaryValue}
                      </div>
                      {formulaResult.subtitle ? (
                        <div className="mt-0.5 text-xs text-[var(--ink-2)]">
                          {formulaResult.subtitle}
                        </div>
                      ) : null}
                      <div className="mt-1 font-mono text-xs text-[var(--ink-2)]">
                        {formulaResult.formula}
                      </div>
                    </div>
                    <CopyButton
                      text={formulaResult.copyValue}
                      label="Copy Result"
                      variant="primary"
                    />
                  </div>

                  {formulaResult.metrics.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {formulaResult.metrics.map((m) => (
                        <div
                          key={m.label}
                          className="flex items-center justify-between gap-2 rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--surface)] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="mono-label text-[10px] text-[var(--ink-3)]">
                              {m.label}
                            </div>
                            <div className="truncate font-mono text-sm font-bold text-[var(--ink)]">
                              {m.value}
                            </div>
                          </div>
                          {m.copyValue ? <CopyButton text={m.copyValue} /> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {formulaResult.table && formulaResult.table.rows.length > 0 && (
                  <div className="brutal-card overflow-hidden">
                    <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-4 py-2">
                      <span className="mono-label text-[var(--ink-2)]">
                        {formulaResult.table.title}
                      </span>
                      <CopyButton
                        text={[
                          formulaResult.table.headers.join('\t'),
                          ...formulaResult.table.rows.map((r) => r.join('\t')),
                        ].join('\n')}
                        label="Copy Schedule"
                      />
                    </div>
                    <div className="max-h-72 overflow-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-[var(--field)]">
                          <tr className="border-b border-[var(--line-mid)] font-mono uppercase text-[var(--ink-3)]">
                            {formulaResult.table.headers.map((h) => (
                              <th key={h} className="px-3 py-2">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {formulaResult.table.rows.map((row, idx) => (
                            <tr
                              key={idx}
                              className="border-b border-[var(--line-soft)] font-mono hover:bg-[var(--field)]"
                            >
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`px-3 py-1.5 ${
                                    cIdx === 0 ? 'font-bold text-[var(--ink)]' : 'text-[var(--ink-2)]'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : null}
        </div>
      )}
    </div>
  );
};

export default FormulaCalculatorEngine;
