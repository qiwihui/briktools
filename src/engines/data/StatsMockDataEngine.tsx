import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Papa from 'papaparse';
import { Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  CodeOutput,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type DomainMode = 'stats' | 'mock';

type MockFieldKind =
  | 'id'
  | 'uuid'
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'username'
  | 'phone'
  | 'company'
  | 'jobTitle'
  | 'city'
  | 'country'
  | 'ipv4'
  | 'url'
  | 'dateISO'
  | 'integer'
  | 'float'
  | 'boolean'
  | 'price'
  | 'colorHex'
  | 'enum';

interface MockFieldSpec {
  id: string;
  name: string;
  kind: MockFieldKind;
  options?: string;
}

const SAMPLE_NUMBERS = '12, 15, 18, 22, 22, 24, 27, 29, 31, 35, 38, 42, 44, 49, 78';

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = ['Ada', 'Grace', 'Alan', 'Margaret', 'Linus', 'Barbara', 'Donald', 'Ken', 'Edsger', 'Sophie', 'Radia', 'Hedy', 'Tim', 'Frances'];
const LAST_NAMES = ['Lovelace', 'Hopper', 'Turing', 'Hamilton', 'Torvalds', 'Liskov', 'Knuth', 'Thompson', 'Dijkstra', 'Wilson', 'Perlman', 'Lamarr', 'Berners-Lee', 'Allen'];
const COMPANIES = ['Northstar Labs', 'Vektor Systems', 'Keystone Cloud', 'Cobalt Analytics', 'Signal Foundry', 'Meridian Data', 'Boreal Robotics', 'Prism Networks'];
const JOBS = ['Staff Engineer', 'Data Architect', 'Product Lead', 'SRE Manager', 'ML Researcher', 'Security Analyst', 'Design Engineer', 'Platform Lead'];
const CITIES = ['San Francisco', 'New York', 'London', 'Tokyo', 'Berlin', 'Toronto', 'Singapore', 'Zurich', 'Austin', 'Seattle'];
const COUNTRIES = ['United States', 'United Kingdom', 'Japan', 'Germany', 'Canada', 'Singapore', 'Switzerland', 'Netherlands'];

function generateFieldValue(
  spec: MockFieldSpec,
  rowIndex: number,
  rand: () => number,
  firstName: string,
  lastName: string
): unknown {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  switch (spec.kind) {
    case 'id':
      return rowIndex + 1;
    case 'uuid': {
      const hex = () => Math.floor(rand() * 0x10000).toString(16).padStart(4, '0');
      return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-${((8 + Math.floor(rand() * 4)).toString(16))}${hex().slice(1)}-${hex()}${hex()}${hex()}`;
    }
    case 'firstName':
      return firstName;
    case 'lastName':
      return lastName;
    case 'fullName':
      return `${firstName} ${lastName}`;
    case 'username':
      return `${firstName.toLowerCase()}.${lastName.toLowerCase().replace(/[^a-z]/g, '')}${Math.floor(rand() * 90 + 10)}`;
    case 'email':
      return `${firstName.toLowerCase()}.${lastName.toLowerCase().replace(/[^a-z]/g, '')}@${pick(['example.com', 'acme.dev', 'northstar.io', 'mail.org'])}`;
    case 'phone':
      return `+1-${Math.floor(rand() * 800 + 200)}-${Math.floor(rand() * 900 + 100)}-${Math.floor(rand() * 9000 + 1000)}`;
    case 'company':
      return pick(COMPANIES);
    case 'jobTitle':
      return pick(JOBS);
    case 'city':
      return pick(CITIES);
    case 'country':
      return pick(COUNTRIES);
    case 'ipv4':
      return `${Math.floor(rand() * 223 + 1)}.${Math.floor(rand() * 255)}.${Math.floor(rand() * 255)}.${Math.floor(rand() * 254 + 1)}`;
    case 'url':
      return `https://${pick(['api', 'app', 'cdn', 'docs'])}.${pick(['northstar', 'vektor', 'cobalt', 'meridian'])}.dev/${rowIndex + 1}`;
    case 'dateISO': {
      const base = Date.UTC(2020, 0, 1);
      const offset = Math.floor(rand() * 1800 * 86400 * 1000);
      return new Date(base + offset).toISOString().slice(0, 10);
    }
    case 'integer':
      return Math.floor(rand() * 1000);
    case 'float':
      return Number((rand() * 100).toFixed(2));
    case 'price':
      return Number((rand() * 490 + 10).toFixed(2));
    case 'boolean':
      return rand() >= 0.5;
    case 'colorHex':
      return `#${Math.floor(rand() * 0xffffff).toString(16).padStart(6, '0')}`;
    case 'enum': {
      const choices = (spec.options || 'pending,active,archived')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return choices.length ? pick(choices) : 'active';
    }
  }
}

function calcPercentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const weight = rank - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

export const StatsMockDataEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const isMockDefault = mode.startsWith('mock');

  const [domainTab, setDomainTab] = useState<DomainMode>(isMockDefault ? 'mock' : 'stats');

  // Statistics state
  const [numbersText, setNumbersText] = useState<string>(initialText || SAMPLE_NUMBERS);
  const [customPercentile, setCustomPercentile] = useState<number>(mode === 'percentile-calculator' ? 95 : 50);

  // Mock data state
  const [mockFormat, setMockFormat] = useState<'json' | 'csv' | 'tsv' | 'sql'>(
    mode === 'mock-csv' ? 'csv' : 'json'
  );
  const [rowCount, setRowCount] = useState<number>(25);
  const [seed, setSeed] = useState<number>(42);
  const [sqlTable, setSqlTable] = useState<string>('mock_users');
  const [fields, setFields] = useState<MockFieldSpec[]>([
    { id: 'f1', name: 'id', kind: 'id' },
    { id: 'f2', name: 'name', kind: 'fullName' },
    { id: 'f3', name: 'email', kind: 'email' },
    { id: 'f4', name: 'company', kind: 'company' },
    { id: 'f5', name: 'role', kind: 'enum', options: 'admin,editor,viewer' },
    { id: 'f6', name: 'score', kind: 'float' },
    { id: 'f7', name: 'joined_at', kind: 'dateISO' },
  ]);

  const parsedNumbers = useMemo(() => {
    const tokens = numbersText
      .split(/[\s,;|\t\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nums = tokens.map(Number).filter((n) => Number.isFinite(n));
    return { nums, invalidCount: tokens.length - nums.length };
  }, [numbersText]);

  const stats = useMemo(() => {
    const nums = parsedNumbers.nums;
    const n = nums.length;
    if (n === 0) return null;
    const sorted = [...nums].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    const mean = sum / n;
    const median = calcPercentile(sorted, 50);
    const min = sorted[0];
    const max = sorted[n - 1];
    const range = max - min;

    const sqDiffs = sorted.map((x) => (x - mean) ** 2);
    const sumSq = sqDiffs.reduce((a, b) => a + b, 0);
    const popVar = sumSq / n;
    const sampleVar = n > 1 ? sumSq / (n - 1) : 0;
    const popStd = Math.sqrt(popVar);
    const sampleStd = Math.sqrt(sampleVar);
    const sem = n > 0 ? sampleStd / Math.sqrt(n) : 0;
    const cv = mean !== 0 ? (sampleStd / Math.abs(mean)) * 100 : 0;

    // Mode(s)
    const freq = new Map<number, number>();
    for (const x of sorted) freq.set(x, (freq.get(x) || 0) + 1);
    const maxFreq = Math.max(...freq.values());
    const modes =
      maxFreq > 1
        ? Array.from(freq.entries())
            .filter(([, c]) => c === maxFreq)
            .map(([v]) => v)
        : [];

    const q1 = calcPercentile(sorted, 25);
    const q3 = calcPercentile(sorted, 75);
    const iqr = q3 - q1;
    const lowerFence = q1 - 1.5 * iqr;
    const upperFence = q3 + 1.5 * iqr;
    const outliers = sorted.filter((x) => x < lowerFence || x > upperFence);

    // Skewness & Excess Kurtosis
    const m3 = popStd > 0 ? sorted.reduce((acc, x) => acc + ((x - mean) / popStd) ** 3, 0) / n : 0;
    const m4 = popStd > 0 ? sorted.reduce((acc, x) => acc + ((x - mean) / popStd) ** 4, 0) / n - 3 : 0;
    const ci95Margin = 1.96 * sem;

    return {
      n,
      sorted,
      sum,
      mean,
      median,
      modes,
      min,
      max,
      range,
      popVar,
      sampleVar,
      popStd,
      sampleStd,
      sem,
      cv,
      q1,
      q3,
      iqr,
      outliers,
      skewness: m3,
      kurtosis: m4,
      ci95Low: mean - ci95Margin,
      ci95High: mean + ci95Margin,
      customP: calcPercentile(sorted, customPercentile),
    };
  }, [parsedNumbers.nums, customPercentile]);

  const mockRows = useMemo(() => {
    const rand = createRng(seed);
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < rowCount; i++) {
      const fn = FIRST_NAMES[Math.floor(rand() * FIRST_NAMES.length)];
      const ln = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
      const row: Record<string, unknown> = {};
      for (const f of fields) {
        const key = f.name.trim() || f.id;
        row[key] = generateFieldValue(f, i, rand, fn, ln);
      }
      rows.push(row);
    }
    return rows;
  }, [fields, rowCount, seed]);

  const mockOutput = useMemo(() => {
    if (mockFormat === 'json') return JSON.stringify(mockRows, null, 2);
    if (mockFormat === 'csv') return Papa.unparse(mockRows);
    if (mockFormat === 'tsv') return Papa.unparse(mockRows, { delimiter: '\t' });
    // SQL
    if (mockRows.length === 0) return '-- Add at least one field';
    const cols = Object.keys(mockRows[0]);
    const colSql = cols.map((c) => `"${c.replace(/"/g, '')}"`).join(', ');
    const valsSql = mockRows
      .map((r) => {
        const vals = cols.map((c) => {
          const v = r[c];
          if (typeof v === 'number') return String(v);
          if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
          return `'${String(v).replace(/'/g, "''")}'`;
        });
        return `  (${vals.join(', ')})`;
      })
      .join(',\n');
    return `INSERT INTO "${sqlTable || 'mock_data'}" (${colSql}) VALUES\n${valsSql};`;
  }, [mockRows, mockFormat, sqlTable]);

  useEffect(() => {
    if (domainTab === 'stats') {
      onStatusChange?.(
        stats
          ? `n = ${stats.n} · mean = ${stats.mean.toFixed(3)} · σ = ${stats.popStd.toFixed(3)}`
          : 'Enter numeric values'
      );
    } else {
      onStatusChange?.(`${rowCount} mock rows · ${fields.length} fields · seed ${seed}`);
    }
  }, [domainTab, stats, rowCount, fields.length, seed, onStatusChange]);

  const handleLoadSample = useCallback(() => {
    if (domainTab === 'stats') {
      setNumbersText(SAMPLE_NUMBERS);
    } else {
      setSeed((s) => s + 1);
    }
  }, [domainTab]);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleLoadSample}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>{domainTab === 'stats' ? 'Sample' : 'Reseed'}</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleLoadSample, domainTab]);

  const addField = () => {
    setFields((prev) => [
      ...prev,
      { id: `f-${Date.now()}`, name: `field_${prev.length + 1}`, kind: 'integer' },
    ]);
  };

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3">
        <BrutalTabs
          tabs={[
            { id: 'stats', label: 'Statistics & Percentiles' },
            { id: 'mock', label: 'Mock Data Generator' },
          ]}
          active={domainTab}
          onChange={(id) => setDomainTab(id as DomainMode)}
        />
      </div>

      {domainTab === 'stats' && (
        <div className="space-y-4">
          <div className="brutal-card p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="mono-label text-[var(--ink-2)]">
                Numeric Dataset (comma, space, or newline separated)
              </span>
              {parsedNumbers.invalidCount > 0 && (
                <span className="font-mono text-xs text-[var(--warning)]">
                  Ignored {parsedNumbers.invalidCount} non-numeric token(s)
                </span>
              )}
            </div>
            <textarea
              value={numbersText}
              onChange={(e) => setNumbersText(e.target.value)}
              rows={4}
              spellCheck={false}
              className="brutal-textarea w-full font-mono text-xs"
              placeholder="e.g. 12, 15, 18, 22, 24, 29..."
            />
          </div>

          {stats ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                {[
                  ['Count (n)', String(stats.n)],
                  ['Sum', stats.sum.toFixed(4).replace(/\.?0+$/, '')],
                  ['Mean (μ)', stats.mean.toFixed(4)],
                  ['Median (Q2)', stats.median.toFixed(4)],
                  ['Sample Std Dev (s)', stats.sampleStd.toFixed(4)],
                  ['Pop Std Dev (σ)', stats.popStd.toFixed(4)],
                  ['Sample Variance (s²)', stats.sampleVar.toFixed(4)],
                  ['Pop Variance (σ²)', stats.popVar.toFixed(4)],
                  ['Min / Max', `${stats.min} / ${stats.max}`],
                  ['Range', stats.range.toFixed(4).replace(/\.?0+$/, '')],
                  ['IQR (Q3 - Q1)', stats.iqr.toFixed(4)],
                  ['95% CI of Mean', `[${stats.ci95Low.toFixed(2)}, ${stats.ci95High.toFixed(2)}]`],
                  ['Std Error (SEM)', stats.sem.toFixed(4)],
                  ['Coeff. of Var (CV)', `${stats.cv.toFixed(2)}%`],
                  ['Skewness / Kurtosis', `${stats.skewness.toFixed(3)} / ${stats.kurtosis.toFixed(3)}`],
                  ['Mode(s)', stats.modes.length ? stats.modes.join(', ') : 'None (all unique)'],
                ].map(([label, val]) => (
                  <div key={label} className="brutal-card p-3">
                    <div className="mono-label text-[var(--ink-3)]">{label}</div>
                    <div className="mt-1 font-mono text-base font-black text-[var(--ink)]">{val}</div>
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="brutal-card p-4 space-y-3">
                  <div className="mono-label text-[var(--ink-2)]">Percentile Calculator</div>
                  <BrutalSlider
                    label={`P${customPercentile} (Linear Interpolation)`}
                    value={customPercentile}
                    min={0}
                    max={100}
                    step={1}
                    unit="%"
                    onChange={setCustomPercentile}
                  />
                  <div className="rounded-[var(--r-sm)] border border-[var(--ink)] bg-[var(--cat-tint)] p-3 font-mono text-sm font-black">
                    P{customPercentile} = {stats.customP.toFixed(4)}
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-xs">
                    {[1, 5, 10, 25, 50, 75, 90, 95, 99].map((p) => (
                      <div key={p} className="rounded border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-1.5">
                        <span className="text-[var(--ink-3)]">P{p}: </span>
                        <span className="font-bold">{calcPercentile(stats.sorted, p).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="brutal-card p-4 space-y-3">
                  <div className="mono-label text-[var(--ink-2)]">Outliers & Sorted Values</div>
                  <div className="text-xs text-[var(--ink-2)]">
                    Outliers (1.5 × IQR rule):{' '}
                    <span className="font-mono font-bold text-[var(--ink)]">
                      {stats.outliers.length ? stats.outliers.join(', ') : 'None detected'}
                    </span>
                  </div>
                  <div className="max-h-[160px] overflow-auto rounded border border-[var(--line-mid)] bg-[var(--field)] p-2.5 font-mono text-xs">
                    {stats.sorted.join(', ')}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="brutal-card p-6 text-sm text-[var(--ink-2)]">
              Enter at least one valid number to compute statistics.
            </div>
          )}
        </div>
      )}

      {domainTab === 'mock' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalInput
                label="Rows"
                type="number"
                min={1}
                max={1000}
                value={rowCount}
                onChange={(e) => setRowCount(Math.min(1000, Math.max(1, Number(e.target.value) || 10)))}
                className="w-24 font-mono"
              />
              <BrutalInput
                label="Seed"
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 0)}
                className="w-24 font-mono"
              />
              <BrutalSelect
                label="Output format"
                value={mockFormat}
                onChange={(e) => setMockFormat(e.target.value as typeof mockFormat)}
                className="w-32"
              >
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
                <option value="tsv">TSV</option>
                <option value="sql">SQL INSERT</option>
              </BrutalSelect>
              {mockFormat === 'sql' && (
                <BrutalInput
                  label="SQL Table"
                  value={sqlTable}
                  onChange={(e) => setSqlTable(e.target.value)}
                  className="w-36 font-mono"
                />
              )}
            </div>
            <div className="flex items-center gap-2">
              <BrutalButton size="sm" onClick={() => setSeed((s) => s + 1)}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </BrutalButton>
              <BrutalButton size="sm" variant="accent" onClick={addField}>
                <Plus className="h-3.5 w-3.5" />
                <span>Add Field</span>
              </BrutalButton>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="brutal-card p-3 space-y-2 lg:col-span-5">
              <div className="mono-label text-[var(--ink-2)]">Schema Fields</div>
              <div className="space-y-2 max-h-[380px] overflow-auto pr-1">
                {fields.map((f, idx) => (
                  <div key={f.id} className="flex flex-wrap items-center gap-1.5 rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">
                    <input
                      value={f.name}
                      onChange={(e) =>
                        setFields((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      className="brutal-input w-28 py-1 font-mono text-xs"
                      placeholder="field_name"
                    />
                    <select
                      value={f.kind}
                      onChange={(e) =>
                        setFields((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, kind: e.target.value as MockFieldKind } : item
                          )
                        )
                      }
                      className="brutal-select flex-1 py-1 text-xs"
                    >
                      <option value="id">Auto Increment ID</option>
                      <option value="uuid">UUID v4</option>
                      <option value="fullName">Full Name</option>
                      <option value="firstName">First Name</option>
                      <option value="lastName">Last Name</option>
                      <option value="email">Email</option>
                      <option value="username">Username</option>
                      <option value="phone">Phone</option>
                      <option value="company">Company</option>
                      <option value="jobTitle">Job Title</option>
                      <option value="city">City</option>
                      <option value="country">Country</option>
                      <option value="ipv4">IPv4 Address</option>
                      <option value="url">URL</option>
                      <option value="dateISO">ISO Date</option>
                      <option value="integer">Integer (0-999)</option>
                      <option value="float">Float (0-100)</option>
                      <option value="price">Price</option>
                      <option value="boolean">Boolean</option>
                      <option value="colorHex">Hex Color</option>
                      <option value="enum">Custom Enum</option>
                    </select>
                    {f.kind === 'enum' && (
                      <input
                        value={f.options ?? ''}
                        onChange={(e) =>
                          setFields((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, options: e.target.value } : item))
                          )
                        }
                        className="brutal-input w-full py-1 font-mono text-xs"
                        placeholder="comma-separated choices"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove field"
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[var(--line-mid)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <CodeOutput
                title={`Generated ${mockFormat.toUpperCase()} (${rowCount} rows)`}
                code={mockOutput}
                filename={`mock-data.${mockFormat}`}
                maxHeight="420px"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StatsMockDataEngine;
