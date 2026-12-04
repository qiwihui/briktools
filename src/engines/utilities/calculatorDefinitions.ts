export type CalcCategory =
  | 'Math & Algebra'
  | 'Finance & Loans'
  | 'Business & Marketing'
  | 'Everyday & Health'
  | 'Display & Media'
  | 'Converters & Words';

export interface CalcSelectOption {
  value: string;
  label: string;
}

export interface CalcField {
  key: string;
  label: string;
  type: 'number' | 'text' | 'textarea' | 'select' | 'date';
  defaultValue: string;
  placeholder?: string;
  unit?: string;
  step?: string;
  min?: string;
  max?: string;
  options?: CalcSelectOption[];
  hint?: string;
}

export interface CalcMetric {
  label: string;
  value: string;
  copyValue?: string;
}

export interface CalcTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface CalcResult {
  primaryLabel: string;
  primaryValue: string;
  copyValue: string;
  subtitle?: string;
  formula: string;
  metrics: CalcMetric[];
  table?: CalcTable;
  error?: string;
}

export interface CalculatorDefinition {
  slug: string;
  title: string;
  category: CalcCategory;
  description: string;
  formulaText: string;
  kind: 'formula' | 'special';
  fields?: CalcField[];
  compute?: (values: Record<string, string>) => CalcResult;
}

const num = (v: string | undefined, fallback = 0): number => {
  if (v === undefined || v.trim() === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : Number.NaN;
};

const fmtNum = (n: number, maxFrac = 4): string => {
  if (!Number.isFinite(n)) return '—';
  if (Object.is(n, -0) || Math.abs(n) === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-6)) {
    return n.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return n.toLocaleString('en-US', { maximumFractionDigits: maxFrac });
};

const fmtMoney = (n: number, symbol = '$'): string => {
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  return `${sign}${symbol}${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const fmtPct = (n: number, frac = 2): string =>
  Number.isFinite(n) ? `${fmtNum(n, frac)}%` : '—';

const errResult = (formula: string, error: string): CalcResult => ({
  primaryLabel: 'Error',
  primaryValue: '—',
  copyValue: '',
  formula,
  metrics: [],
  error,
});

function gcdBig(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function lcmBig(a: bigint, b: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  const g = gcdBig(a, b);
  const absA = a < 0n ? -a : a;
  const absB = b < 0n ? -b : b;
  return (absA / g) * absB;
}

function parseNumberList(raw: string): number[] {
  return raw
    .split(/[\s,;|\t\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n));
}

function buildAmortization(
  principal: number,
  annualRatePct: number,
  totalMonths: number
): {
  monthlyPayment: number;
  totalPayment: number;
  totalInterest: number;
  yearlyRows: string[][];
} {
  const r = annualRatePct / 100 / 12;
  const monthlyPayment =
    r === 0
      ? principal / totalMonths
      : (principal * (r * Math.pow(1 + r, totalMonths))) /
        (Math.pow(1 + r, totalMonths) - 1);
  const totalPayment = monthlyPayment * totalMonths;
  const totalInterest = totalPayment - principal;

  let balance = principal;
  let yearPrincipal = 0;
  let yearInterest = 0;
  const yearlyRows: string[][] = [];

  for (let m = 1; m <= totalMonths; m++) {
    const interest = balance * r;
    const principalPaid = Math.min(balance, monthlyPayment - interest);
    balance = Math.max(0, balance - principalPaid);
    yearPrincipal += principalPaid;
    yearInterest += interest;

    if (m % 12 === 0 || m === totalMonths) {
      const yr = Math.ceil(m / 12);
      yearlyRows.push([
        `Year ${yr}`,
        fmtMoney(yearPrincipal),
        fmtMoney(yearInterest),
        fmtMoney(balance),
      ]);
      yearPrincipal = 0;
      yearInterest = 0;
    }
  }

  return { monthlyPayment, totalPayment, totalInterest, yearlyRows };
}

function formatPace(secondsPerUnit: number): string {
  if (!Number.isFinite(secondsPerUnit) || secondsPerUnit < 0) return '—';
  const totalSec = Math.round(secondsPerUnit);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatHMS(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
  const s = Math.round(totalSeconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

const DEF_LIST: CalculatorDefinition[] = [
  // ======================== MATH & ALGEBRA ========================
  {
    slug: 'percentage-calculator',
    title: 'Percentage Calculator',
    category: 'Math & Algebra',
    description: 'Compute X% of Y, what percentage X is of Y, or find the whole from a percentage.',
    formulaText: 'Result = (X / 100) × Y',
    kind: 'formula',
    fields: [
      {
        key: 'mode',
        label: 'Calculation Mode',
        type: 'select',
        defaultValue: 'percentOf',
        options: [
          { value: 'percentOf', label: 'What is X% of Y?' },
          { value: 'isWhatPercent', label: 'X is what % of Y?' },
          { value: 'isPercentOfWhat', label: 'X is Y% of what number?' },
        ],
      },
      { key: 'x', label: 'Value X', type: 'number', defaultValue: '15' },
      { key: 'y', label: 'Value Y', type: 'number', defaultValue: '240' },
    ],
    compute: (v) => {
      const mode = v.mode || 'percentOf';
      const x = num(v.x);
      const y = num(v.y);
      if (Number.isNaN(x) || Number.isNaN(y)) {
        return errResult('Result = (X / 100) × Y', 'Enter valid numbers for X and Y.');
      }
      if (mode === 'isWhatPercent') {
        if (y === 0) return errResult('Percentage = (X / Y) × 100', 'Divisor Y cannot be 0.');
        const pct = (x / y) * 100;
        return {
          primaryLabel: `${fmtNum(x)} is what % of ${fmtNum(y)}`,
          primaryValue: fmtPct(pct, 4),
          copyValue: fmtNum(pct, 6),
          formula: `(${fmtNum(x)} ÷ ${fmtNum(y)}) × 100 = ${fmtNum(pct, 4)}%`,
          metrics: [
            { label: 'Decimal Ratio', value: fmtNum(x / y, 6) },
            { label: 'Complement to 100%', value: fmtPct(100 - pct, 4) },
          ],
        };
      }
      if (mode === 'isPercentOfWhat') {
        if (y === 0) return errResult('Whole = X / (Y / 100)', 'Percentage Y cannot be 0.');
        const whole = x / (y / 100);
        return {
          primaryLabel: `${fmtNum(x)} is ${fmtNum(y)}% of`,
          primaryValue: fmtNum(whole, 4),
          copyValue: fmtNum(whole, 6),
          formula: `${fmtNum(x)} ÷ (${fmtNum(y)} / 100) = ${fmtNum(whole, 4)}`,
          metrics: [
            { label: 'Remaining (100% − Y%)', value: fmtNum(whole - x, 4) },
            { label: '1% Value', value: fmtNum(whole / 100, 4) },
          ],
        };
      }
      const res = (x / 100) * y;
      return {
        primaryLabel: `${fmtNum(x)}% of ${fmtNum(y)}`,
        primaryValue: fmtNum(res, 4),
        copyValue: fmtNum(res, 6),
        formula: `(${fmtNum(x)} / 100) × ${fmtNum(y)} = ${fmtNum(res, 4)}`,
        metrics: [
          { label: `${fmtNum(y)} + ${fmtNum(x)}%`, value: fmtNum(y + res, 4) },
          { label: `${fmtNum(y)} − ${fmtNum(x)}%`, value: fmtNum(y - res, 4) },
          { label: 'Decimal Factor', value: fmtNum(x / 100, 6) },
        ],
      };
    },
  },
  {
    slug: 'percentage-change',
    title: 'Percentage Change',
    category: 'Math & Algebra',
    description: 'Calculate percentage increase or decrease between an initial and final value.',
    formulaText: '% Change = ((New − Old) / |Old|) × 100',
    kind: 'formula',
    fields: [
      { key: 'oldVal', label: 'Initial Value', type: 'number', defaultValue: '120' },
      { key: 'newVal', label: 'New Value', type: 'number', defaultValue: '156' },
    ],
    compute: (v) => {
      const oldVal = num(v.oldVal);
      const newVal = num(v.newVal);
      if (Number.isNaN(oldVal) || Number.isNaN(newVal)) {
        return errResult('((New − Old) / |Old|) × 100', 'Enter valid numeric values.');
      }
      if (oldVal === 0) {
        return errResult('((New − Old) / |Old|) × 100', 'Initial value cannot be 0.');
      }
      const diff = newVal - oldVal;
      const pct = (diff / Math.abs(oldVal)) * 100;
      const sign = pct > 0 ? '+' : '';
      const dir = diff > 0 ? 'Increase' : diff < 0 ? 'Decrease' : 'No Change';
      return {
        primaryLabel: `Percentage ${dir}`,
        primaryValue: `${sign}${fmtPct(pct, 4)}`,
        copyValue: fmtNum(pct, 6),
        formula: `((${fmtNum(newVal)} − ${fmtNum(oldVal)}) / |${fmtNum(oldVal)}|) × 100`,
        metrics: [
          { label: 'Absolute Difference', value: `${diff > 0 ? '+' : ''}${fmtNum(diff, 4)}` },
          { label: 'Multiplier', value: `${fmtNum(newVal / oldVal, 4)}×` },
          { label: 'Percentage Difference (symmetric)', value: fmtPct((Math.abs(diff) / ((Math.abs(oldVal) + Math.abs(newVal)) / 2 || 1)) * 100, 4) },
        ],
      };
    },
  },
  {
    slug: 'ratio-calculator',
    title: 'Ratio Calculator',
    category: 'Math & Algebra',
    description: 'Simplify A : B and scale it to a target numerator or denominator.',
    formulaText: 'A : B = (A / gcd) : (B / gcd)',
    kind: 'formula',
    fields: [
      { key: 'a', label: 'Value A', type: 'number', defaultValue: '1920' },
      { key: 'b', label: 'Value B', type: 'number', defaultValue: '1080' },
      { key: 'scale', label: 'Scale Factor', type: 'number', defaultValue: '1', step: '0.1' },
    ],
    compute: (v) => {
      const a = num(v.a);
      const b = num(v.b);
      const scale = num(v.scale, 1);
      if (Number.isNaN(a) || Number.isNaN(b) || b === 0) {
        return errResult('A : B', 'Enter valid numbers (B cannot be 0).');
      }
      let simplified = `${fmtNum(a / b, 4)} : 1`;
      if (Number.isInteger(a) && Number.isInteger(b) && a !== 0) {
        const g = Number(gcdBig(BigInt(Math.round(a)), BigInt(Math.round(b))));
        simplified = `${a / g} : ${b / g}`;
      }
      return {
        primaryLabel: 'Simplified Ratio',
        primaryValue: simplified,
        copyValue: simplified,
        formula: `${fmtNum(a)} : ${fmtNum(b)} = ${simplified}`,
        metrics: [
          { label: 'Decimal (A / B)', value: fmtNum(a / b, 6) },
          { label: 'Scaled A', value: fmtNum(a * scale, 4) },
          { label: 'Scaled B', value: fmtNum(b * scale, 4) },
          { label: 'A Share of (A+B)', value: fmtPct((a / (a + b)) * 100, 2) },
        ],
      };
    },
  },
  {
    slug: 'proportion-calculator',
    title: 'Proportion Calculator',
    category: 'Math & Algebra',
    description: 'Solve A / B = C / X for the missing fourth term X.',
    formulaText: 'X = (B × C) / A',
    kind: 'formula',
    fields: [
      { key: 'a', label: 'A (left numerator)', type: 'number', defaultValue: '4' },
      { key: 'b', label: 'B (left denominator)', type: 'number', defaultValue: '10' },
      { key: 'c', label: 'C (right numerator)', type: 'number', defaultValue: '14' },
    ],
    compute: (v) => {
      const a = num(v.a);
      const b = num(v.b);
      const c = num(v.c);
      if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || a === 0 || b === 0) {
        return errResult('X = (B × C) / A', 'Enter valid numbers (A and B must be non-zero).');
      }
      const x = (b * c) / a;
      return {
        primaryLabel: 'Solved X (in A/B = C/X)',
        primaryValue: fmtNum(x, 6),
        copyValue: fmtNum(x, 6),
        formula: `X = (${fmtNum(b)} × ${fmtNum(c)}) / ${fmtNum(a)} = ${fmtNum(x, 6)}`,
        metrics: [
          { label: 'Ratio (A / B)', value: fmtNum(a / b, 6) },
          { label: 'Scale Factor (C / A)', value: fmtNum(c / a, 6) },
          { label: 'Cross Product (A × X)', value: fmtNum(a * x, 4) },
        ],
      };
    },
  },
  {
    slug: 'average-calculator',
    title: 'Average Calculator',
    category: 'Math & Algebra',
    description: 'Calculate arithmetic mean, median, mode, geometric mean, and standard deviation.',
    formulaText: 'Mean = (x₁ + x₂ + ... + xₙ) / n',
    kind: 'formula',
    fields: [
      {
        key: 'numbers',
        label: 'Numbers (comma, space, or newline separated)',
        type: 'textarea',
        defaultValue: '12, 18, 24, 24, 30, 36, 42',
      },
    ],
    compute: (v) => {
      const nums = parseNumberList(v.numbers || '');
      if (nums.length === 0) {
        return errResult('Mean = Σx / n', 'Enter at least one valid number.');
      }
      const sorted = [...nums].sort((a, b) => a - b);
      const n = sorted.length;
      const sum = sorted.reduce((acc, x) => acc + x, 0);
      const mean = sum / n;
      const median =
        n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;

      const freq = new Map<number, number>();
      let maxFreq = 0;
      for (const x of sorted) {
        const f = (freq.get(x) ?? 0) + 1;
        freq.set(x, f);
        if (f > maxFreq) maxFreq = f;
      }
      const modes =
        maxFreq > 1
          ? [...freq.entries()]
              .filter(([, f]) => f === maxFreq)
              .map(([k]) => fmtNum(k))
              .join(', ')
          : 'None (all unique)';

      const variance = sorted.reduce((acc, x) => acc + (x - mean) ** 2, 0) / n;
      const popStd = Math.sqrt(variance);
      const allPos = sorted.every((x) => x > 0);
      const geomMean = allPos
        ? Math.exp(sorted.reduce((acc, x) => acc + Math.log(x), 0) / n)
        : Number.NaN;

      return {
        primaryLabel: `Arithmetic Mean (${n} values)`,
        primaryValue: fmtNum(mean, 6),
        copyValue: fmtNum(mean, 8),
        formula: `${fmtNum(sum)} ÷ ${n} = ${fmtNum(mean, 6)}`,
        metrics: [
          { label: 'Median', value: fmtNum(median, 6) },
          { label: 'Mode', value: modes },
          { label: 'Sum', value: fmtNum(sum, 4) },
          { label: 'Count', value: String(n) },
          { label: 'Min / Max', value: `${fmtNum(sorted[0])} / ${fmtNum(sorted[n - 1])}` },
          { label: 'Range', value: fmtNum(sorted[n - 1] - sorted[0], 4) },
          { label: 'Std Dev (Pop)', value: fmtNum(popStd, 4) },
          { label: 'Geometric Mean', value: allPos ? fmtNum(geomMean, 4) : 'N/A (needs > 0)' },
        ],
      };
    },
  },
  {
    slug: 'weighted-average',
    title: 'Weighted Average',
    category: 'Math & Algebra',
    description: 'Compute a weighted mean from "value:weight" or "value, weight" pairs per line.',
    formulaText: 'Weighted Mean = Σ(wᵢ × xᵢ) / Σwᵢ',
    kind: 'formula',
    fields: [
      {
        key: 'pairs',
        label: 'Value, Weight (one pair per line)',
        type: 'textarea',
        defaultValue: '92, 30\n85, 25\n78, 15\n95, 30',
        hint: 'Format each line as "value, weight" or "value:weight"',
      },
    ],
    compute: (v) => {
      const lines = (v.pairs || '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const parsed: { val: number; wt: number }[] = [];
      for (const line of lines) {
        const parts = line.split(/[,:\t; ]+/).filter(Boolean);
        if (parts.length >= 2) {
          const val = Number(parts[0]);
          const wt = Number(parts[1]);
          if (Number.isFinite(val) && Number.isFinite(wt)) {
            parsed.push({ val, wt });
          }
        }
      }
      if (parsed.length === 0) {
        return errResult('Σ(wᵢ × xᵢ) / Σwᵢ', 'Enter at least one valid "value, weight" line.');
      }
      const sumW = parsed.reduce((acc, p) => acc + p.wt, 0);
      if (sumW === 0) {
        return errResult('Σ(wᵢ × xᵢ) / Σwᵢ', 'Total weight cannot be 0.');
      }
      const sumWX = parsed.reduce((acc, p) => acc + p.val * p.wt, 0);
      const weightedMean = sumWX / sumW;
      const simpleMean = parsed.reduce((acc, p) => acc + p.val, 0) / parsed.length;
      return {
        primaryLabel: 'Weighted Average',
        primaryValue: fmtNum(weightedMean, 6),
        copyValue: fmtNum(weightedMean, 8),
        formula: `${fmtNum(sumWX, 4)} ÷ ${fmtNum(sumW, 4)} = ${fmtNum(weightedMean, 6)}`,
        metrics: [
          { label: 'Total Weight (Σw)', value: fmtNum(sumW, 4) },
          { label: 'Weighted Sum (Σwx)', value: fmtNum(sumWX, 4) },
          { label: 'Unweighted Mean', value: fmtNum(simpleMean, 4) },
          { label: 'Items Count', value: String(parsed.length) },
        ],
      };
    },
  },
  {
    slug: 'gcd-lcm',
    title: 'GCD & LCM Calculator',
    category: 'Math & Algebra',
    description: 'Find the Greatest Common Divisor and Least Common Multiple for two or more integers.',
    formulaText: 'LCM(a, b) = |a × b| / GCD(a, b)',
    kind: 'formula',
    fields: [
      {
        key: 'integers',
        label: 'Integers (comma or space separated)',
        type: 'text',
        defaultValue: '48, 180, 72',
      },
    ],
    compute: (v) => {
      const tokens = (v.integers || '')
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const bigs: bigint[] = [];
      for (const t of tokens) {
        if (!/^-?\d+$/.test(t)) {
          return errResult('LCM(a, b) = |a × b| / GCD(a, b)', `"${t}" is not a valid integer.`);
        }
        bigs.push(BigInt(t));
      }
      if (bigs.length < 2) {
        return errResult('LCM(a, b) = |a × b| / GCD(a, b)', 'Enter at least 2 integers.');
      }
      const g = bigs.reduce((acc, cur) => gcdBig(acc, cur));
      const l = bigs.reduce((acc, cur) => lcmBig(acc, cur));
      return {
        primaryLabel: 'Greatest Common Divisor (GCD)',
        primaryValue: g.toString(),
        copyValue: g.toString(),
        formula: `GCD = ${g.toString()} · LCM = ${l.toString()}`,
        metrics: [
          { label: 'Least Common Multiple (LCM)', value: l.toString(), copyValue: l.toString() },
          { label: 'Coprime?', value: g === 1n ? 'Yes (GCD = 1)' : 'No' },
          { label: 'Input Count', value: String(bigs.length) },
        ],
      };
    },
  },
  {
    slug: 'factorial-calculator',
    title: 'Factorial Calculator',
    category: 'Math & Algebra',
    description: 'Compute exact BigInt factorials n! and double factorials n!!.',
    formulaText: 'n! = n × (n − 1) × ... × 2 × 1',
    kind: 'formula',
    fields: [
      { key: 'n', label: 'Non-negative Integer (0 – 2000)', type: 'number', defaultValue: '20', min: '0', max: '2000', step: '1' },
    ],
    compute: (v) => {
      const raw = (v.n || '').trim();
      if (!/^\d+$/.test(raw)) {
        return errResult('n! = ∏ k', 'Enter a non-negative integer.');
      }
      const n = Number(raw);
      if (n > 2000) {
        return errResult('n! = ∏ k', 'Please enter n ≤ 2000 for instant exact computation.');
      }
      let fact = 1n;
      for (let i = 2n; i <= BigInt(n); i++) fact *= i;
      let dbl = 1n;
      for (let i = BigInt(n); i >= 2n; i -= 2n) dbl *= i;
      const str = fact.toString();
      const approx = str.length > 18 ? `${str[0]}.${str.slice(1, 7)} × 10^${str.length - 1}` : str;
      let trailingZeros = 0;
      for (let p = 5; p <= n; p *= 5) trailingZeros += Math.floor(n / p);

      return {
        primaryLabel: `${n}! (Exact)`,
        primaryValue: str.length > 36 ? `${str.slice(0, 28)}... (${str.length} digits)` : str,
        copyValue: str,
        subtitle: str.length > 36 ? `Full ${str.length}-digit value ready to copy` : undefined,
        formula: `${n}! ≈ ${approx}`,
        metrics: [
          { label: 'Total Digits', value: String(str.length) },
          { label: 'Trailing Zeros', value: String(trailingZeros) },
          { label: 'Scientific Approx', value: approx },
          { label: `${n}!! (Double Factorial)`, value: dbl.toString().length > 24 ? `${dbl.toString().slice(0, 20)}...` : dbl.toString(), copyValue: dbl.toString() },
        ],
      };
    },
  },
  {
    slug: 'exponent-calculator',
    title: 'Exponent Calculator',
    category: 'Math & Algebra',
    description: 'Raise any base x to exponent y with reciprocal and root insights.',
    formulaText: 'Result = xʸ',
    kind: 'formula',
    fields: [
      { key: 'base', label: 'Base (x)', type: 'number', defaultValue: '2' },
      { key: 'exp', label: 'Exponent (y)', type: 'number', defaultValue: '16' },
    ],
    compute: (v) => {
      const base = num(v.base);
      const exp = num(v.exp);
      if (Number.isNaN(base) || Number.isNaN(exp)) {
        return errResult('xʸ', 'Enter valid numbers for base and exponent.');
      }
      const res = Math.pow(base, exp);
      if (Number.isNaN(res)) {
        return errResult('xʸ', 'Result is complex or undefined for real numbers.');
      }
      return {
        primaryLabel: `${fmtNum(base)}^(${fmtNum(exp)})`,
        primaryValue: fmtNum(res, 8),
        copyValue: String(res),
        formula: `${fmtNum(base)} ^ ${fmtNum(exp)} = ${fmtNum(res, 8)}`,
        metrics: [
          { label: 'Reciprocal (x⁻ʸ)', value: res !== 0 ? fmtNum(1 / res, 8) : 'Undefined' },
          { label: 'log₁₀(|xʸ|)', value: res !== 0 && Number.isFinite(res) ? fmtNum(Math.log10(Math.abs(res)), 6) : '—' },
          { label: 'ln(|xʸ|)', value: res !== 0 && Number.isFinite(res) ? fmtNum(Math.log(Math.abs(res)), 6) : '—' },
        ],
      };
    },
  },
  {
    slug: 'logarithm-calculator',
    title: 'Logarithm Calculator',
    category: 'Math & Algebra',
    description: 'Compute log_b(x) for any positive base b alongside ln, log₁₀, and log₂.',
    formulaText: 'log_b(x) = ln(x) / ln(b)',
    kind: 'formula',
    fields: [
      { key: 'x', label: 'Value (x > 0)', type: 'number', defaultValue: '1024' },
      { key: 'base', label: 'Base (b > 0, b ≠ 1)', type: 'number', defaultValue: '2' },
    ],
    compute: (v) => {
      const x = num(v.x);
      const b = num(v.base);
      if (Number.isNaN(x) || Number.isNaN(b) || x <= 0 || b <= 0 || b === 1) {
        return errResult('log_b(x) = ln(x) / ln(b)', 'Requires x > 0, b > 0, and b ≠ 1.');
      }
      const res = Math.log(x) / Math.log(b);
      return {
        primaryLabel: `log_${fmtNum(b)}(${fmtNum(x)})`,
        primaryValue: fmtNum(res, 8),
        copyValue: fmtNum(res, 10),
        formula: `ln(${fmtNum(x)}) / ln(${fmtNum(b)}) = ${fmtNum(res, 8)}`,
        metrics: [
          { label: 'Natural Log ln(x)', value: fmtNum(Math.log(x), 8) },
          { label: 'Common Log log₁₀(x)', value: fmtNum(Math.log10(x), 8) },
          { label: 'Binary Log log₂(x)', value: fmtNum(Math.log2(x), 8) },
          { label: 'Check (b^result)', value: fmtNum(Math.pow(b, res), 6) },
        ],
      };
    },
  },
  {
    slug: 'modulo-calculator',
    title: 'Modulo Calculator',
    category: 'Math & Algebra',
    description: 'Compute Euclidean modulo, JS remainder, and integer quotient for a ÷ b.',
    formulaText: 'a = q × b + r  (0 ≤ r < |b|)',
    kind: 'formula',
    fields: [
      { key: 'a', label: 'Dividend (a)', type: 'number', defaultValue: '47' },
      { key: 'b', label: 'Divisor (b)', type: 'number', defaultValue: '7' },
    ],
    compute: (v) => {
      const a = num(v.a);
      const b = num(v.b);
      if (Number.isNaN(a) || Number.isNaN(b) || b === 0) {
        return errResult('a mod b', 'Enter valid numbers (divisor b cannot be 0).');
      }
      const jsRem = a % b;
      const eucMod = ((a % b) + Math.abs(b)) % Math.abs(b);
      const truncQuot = Math.trunc(a / b);
      return {
        primaryLabel: `${fmtNum(a)} mod ${fmtNum(b)}`,
        primaryValue: fmtNum(eucMod, 6),
        copyValue: fmtNum(eucMod, 8),
        formula: `${fmtNum(a)} = ${truncQuot} × ${fmtNum(b)} + ${fmtNum(jsRem)}`,
        metrics: [
          { label: 'Euclidean Modulo (non-negative)', value: fmtNum(eucMod, 6) },
          { label: 'Truncated Remainder (a % b)', value: fmtNum(jsRem, 6) },
          { label: 'Integer Quotient', value: String(truncQuot) },
          { label: 'Divisible?', value: Math.abs(jsRem) < 1e-12 ? 'Yes (exact)' : 'No' },
        ],
      };
    },
  },

  // ======================== FINANCE & LOANS ========================
  {
    slug: 'compound-interest',
    title: 'Compound Interest',
    category: 'Finance & Loans',
    description: 'Project investment growth with customizable compounding frequency and monthly additions.',
    formulaText: 'A = P(1 + r/n)^(nt) + additions',
    kind: 'formula',
    fields: [
      { key: 'principal', label: 'Initial Principal ($)', type: 'number', defaultValue: '10000' },
      { key: 'rate', label: 'Annual Interest Rate (%)', type: 'number', defaultValue: '7.5', step: '0.1' },
      { key: 'years', label: 'Duration (Years)', type: 'number', defaultValue: '10', min: '1', max: '100' },
      { key: 'monthlyAdd', label: 'Monthly Contribution ($)', type: 'number', defaultValue: '250' },
      {
        key: 'freq',
        label: 'Compounding Frequency',
        type: 'select',
        defaultValue: '12',
        options: [
          { value: '1', label: 'Annually (1×/yr)' },
          { value: '4', label: 'Quarterly (4×/yr)' },
          { value: '12', label: 'Monthly (12×/yr)' },
          { value: '365', label: 'Daily (365×/yr)' },
        ],
      },
    ],
    compute: (v) => {
      const P = num(v.principal);
      const rPct = num(v.rate);
      const years = Math.min(100, Math.max(0, num(v.years)));
      const pmt = num(v.monthlyAdd, 0);
      const n = Math.max(1, num(v.freq, 12));
      if ([P, rPct, years, pmt].some(Number.isNaN) || P < 0 || years <= 0) {
        return errResult('A = P(1 + r/n)^(nt)', 'Enter valid positive principal and duration.');
      }
      const r = rPct / 100;
      const effectiveAnnual = Math.pow(1 + r / n, n) - 1;
      const monthlyEffRate = Math.pow(1 + effectiveAnnual, 1 / 12) - 1;

      let balance = P;
      let totalContrib = P;
      const rows: string[][] = [];
      const wholeYears = Math.ceil(years);
      for (let y = 1; y <= wholeYears; y++) {
        const monthsInYear = y === wholeYears && years % 1 !== 0 ? Math.round((years % 1) * 12) : 12;
        for (let m = 0; m < monthsInYear; m++) {
          balance = balance * (1 + monthlyEffRate) + pmt;
          totalContrib += pmt;
        }
        rows.push([
          `Year ${y}`,
          fmtMoney(totalContrib),
          fmtMoney(balance - totalContrib),
          fmtMoney(balance),
        ]);
      }
      const totalInterest = balance - totalContrib;
      return {
        primaryLabel: 'Future Value',
        primaryValue: fmtMoney(balance),
        copyValue: balance.toFixed(2),
        formula: `APY ${fmtPct(effectiveAnnual * 100, 3)} over ${years} yrs`,
        metrics: [
          { label: 'Total Contributions', value: fmtMoney(totalContrib) },
          { label: 'Total Interest Earned', value: fmtMoney(totalInterest) },
          { label: 'Effective APY', value: fmtPct(effectiveAnnual * 100, 3) },
          { label: 'Growth Multiple', value: totalContrib > 0 ? `${fmtNum(balance / totalContrib, 2)}×` : '—' },
        ],
        table: {
          title: 'Year-by-Year Growth Schedule',
          headers: ['Year', 'Total Contributed', 'Interest Earned', 'Ending Balance'],
          rows,
        },
      };
    },
  },
  {
    slug: 'simple-interest',
    title: 'Simple Interest',
    category: 'Finance & Loans',
    description: 'Compute flat simple interest I = P × r × t and final maturity value.',
    formulaText: 'I = P × r × t',
    kind: 'formula',
    fields: [
      { key: 'principal', label: 'Principal ($)', type: 'number', defaultValue: '5000' },
      { key: 'rate', label: 'Annual Rate (%)', type: 'number', defaultValue: '6', step: '0.1' },
      { key: 'years', label: 'Time (Years)', type: 'number', defaultValue: '3', step: '0.25' },
    ],
    compute: (v) => {
      const P = num(v.principal);
      const rPct = num(v.rate);
      const t = num(v.years);
      if ([P, rPct, t].some(Number.isNaN) || P < 0 || t < 0) {
        return errResult('I = P × r × t', 'Enter valid non-negative numbers.');
      }
      const interest = P * (rPct / 100) * t;
      const total = P + interest;
      return {
        primaryLabel: 'Total Interest',
        primaryValue: fmtMoney(interest),
        copyValue: interest.toFixed(2),
        formula: `${fmtMoney(P)} × ${rPct}% × ${t} = ${fmtMoney(interest)}`,
        metrics: [
          { label: 'Final Amount (P + I)', value: fmtMoney(total) },
          { label: 'Annual Interest', value: fmtMoney(P * (rPct / 100)) },
          { label: 'Monthly Interest', value: fmtMoney((P * (rPct / 100)) / 12) },
        ],
      };
    },
  },
  {
    slug: 'cagr-calculator',
    title: 'CAGR Calculator',
    category: 'Finance & Loans',
    description: 'Calculate Compound Annual Growth Rate between beginning and ending values.',
    formulaText: 'CAGR = (Ending / Beginning)^(1 / Years) − 1',
    kind: 'formula',
    fields: [
      { key: 'start', label: 'Beginning Value ($)', type: 'number', defaultValue: '10000' },
      { key: 'end', label: 'Ending Value ($)', type: 'number', defaultValue: '24500' },
      { key: 'years', label: 'Number of Years', type: 'number', defaultValue: '5', step: '0.5' },
    ],
    compute: (v) => {
      const s = num(v.start);
      const e = num(v.end);
      const y = num(v.years);
      if ([s, e, y].some(Number.isNaN) || s <= 0 || e <= 0 || y <= 0) {
        return errResult('(End / Start)^(1 / n) − 1', 'All values must be strictly positive.');
      }
      const cagr = (Math.pow(e / s, 1 / y) - 1) * 100;
      const totalReturn = ((e - s) / s) * 100;
      return {
        primaryLabel: 'Compound Annual Growth Rate (CAGR)',
        primaryValue: fmtPct(cagr, 2),
        copyValue: cagr.toFixed(4),
        formula: `(${fmtMoney(e)} / ${fmtMoney(s)})^(1/${y}) − 1 = ${fmtPct(cagr, 2)}`,
        metrics: [
          { label: 'Total Cumulative Return', value: fmtPct(totalReturn, 2) },
          { label: 'Absolute Gain', value: fmtMoney(e - s) },
          { label: 'Growth Multiple', value: `${fmtNum(e / s, 3)}×` },
        ],
      };
    },
  },
  {
    slug: 'loan-calculator',
    title: 'Loan Calculator',
    category: 'Finance & Loans',
    description: 'Monthly payment, total interest, and yearly amortization schedule.',
    formulaText: 'M = P × [r(1+r)ⁿ] / [(1+r)ⁿ − 1]',
    kind: 'formula',
    fields: [
      { key: 'amount', label: 'Loan Amount ($)', type: 'number', defaultValue: '25000' },
      { key: 'rate', label: 'Annual Interest Rate (%)', type: 'number', defaultValue: '6.5', step: '0.05' },
      { key: 'years', label: 'Loan Term (Years)', type: 'number', defaultValue: '5', min: '1', max: '50' },
    ],
    compute: (v) => {
      const P = num(v.amount);
      const rate = num(v.rate);
      const years = Math.min(50, Math.max(1, Math.round(num(v.years))));
      if ([P, rate, years].some(Number.isNaN) || P <= 0 || rate < 0) {
        return errResult('M = P·r(1+r)ⁿ / ((1+r)ⁿ−1)', 'Enter valid positive loan amount and non-negative rate.');
      }
      const months = years * 12;
      const { monthlyPayment, totalPayment, totalInterest, yearlyRows } = buildAmortization(P, rate, months);
      return {
        primaryLabel: 'Monthly Payment',
        primaryValue: fmtMoney(monthlyPayment),
        copyValue: monthlyPayment.toFixed(2),
        formula: `${months} monthly payments at ${rate}% APR`,
        metrics: [
          { label: 'Total Repayment', value: fmtMoney(totalPayment) },
          { label: 'Total Interest', value: fmtMoney(totalInterest) },
          { label: 'Interest Share', value: fmtPct((totalInterest / totalPayment) * 100, 1) },
        ],
        table: {
          title: 'Yearly Amortization Schedule',
          headers: ['Period', 'Principal Paid', 'Interest Paid', 'Ending Balance'],
          rows: yearlyRows,
        },
      };
    },
  },
  {
    slug: 'emi-calculator',
    title: 'EMI Calculator',
    category: 'Finance & Loans',
    description: 'Equated Monthly Installment calculator by tenure in months with yearly breakdown.',
    formulaText: 'EMI = P × r × (1+r)ⁿ / ((1+r)ⁿ − 1)',
    kind: 'formula',
    fields: [
      { key: 'principal', label: 'Loan Principal ($)', type: 'number', defaultValue: '50000' },
      { key: 'rate', label: 'Annual Interest Rate (%)', type: 'number', defaultValue: '8.5', step: '0.1' },
      { key: 'months', label: 'Tenure (Months)', type: 'number', defaultValue: '60', min: '1', max: '480' },
    ],
    compute: (v) => {
      const P = num(v.principal);
      const rate = num(v.rate);
      const months = Math.min(480, Math.max(1, Math.round(num(v.months))));
      if ([P, rate, months].some(Number.isNaN) || P <= 0 || rate < 0) {
        return errResult('EMI = P·r(1+r)ⁿ / ((1+r)ⁿ−1)', 'Enter valid loan principal, rate, and months.');
      }
      const { monthlyPayment, totalPayment, totalInterest, yearlyRows } = buildAmortization(P, rate, months);
      return {
        primaryLabel: 'Monthly EMI',
        primaryValue: fmtMoney(monthlyPayment),
        copyValue: monthlyPayment.toFixed(2),
        formula: `${months} months (${fmtNum(months / 12, 1)} yrs) @ ${rate}% p.a.`,
        metrics: [
          { label: 'Total Interest Payable', value: fmtMoney(totalInterest) },
          { label: 'Total Payment', value: fmtMoney(totalPayment) },
          { label: 'Principal vs Interest', value: `${fmtPct((P / totalPayment) * 100, 1)} / ${fmtPct((totalInterest / totalPayment) * 100, 1)}` },
        ],
        table: {
          title: 'Annual Amortization Preview',
          headers: ['Year', 'Principal Paid', 'Interest Paid', 'Remaining Balance'],
          rows: yearlyRows,
        },
      };
    },
  },
  {
    slug: 'mortgage-calculator',
    title: 'Mortgage Calculator',
    category: 'Finance & Loans',
    description: 'Estimate monthly P&I, property tax, home insurance (PITI), and amortization.',
    formulaText: 'Monthly PITI = P&I + (Tax + Insurance) / 12',
    kind: 'formula',
    fields: [
      { key: 'homePrice', label: 'Home Price ($)', type: 'number', defaultValue: '450000' },
      { key: 'downPayment', label: 'Down Payment ($)', type: 'number', defaultValue: '90000' },
      { key: 'rate', label: 'Interest Rate (%)', type: 'number', defaultValue: '6.25', step: '0.05' },
      { key: 'years', label: 'Term (Years)', type: 'number', defaultValue: '30', min: '1', max: '40' },
      { key: 'taxYear', label: 'Annual Property Tax ($)', type: 'number', defaultValue: '4800' },
      { key: 'insYear', label: 'Annual Home Insurance ($)', type: 'number', defaultValue: '1500' },
    ],
    compute: (v) => {
      const price = num(v.homePrice);
      const down = num(v.downPayment);
      const rate = num(v.rate);
      const years = Math.min(40, Math.max(1, Math.round(num(v.years))));
      const taxYr = num(v.taxYear, 0);
      const insYr = num(v.insYear, 0);
      const loan = price - down;
      if ([price, down, rate, years, taxYr, insYr].some(Number.isNaN) || loan <= 0 || rate < 0) {
        return errResult('PITI = P&I + Escrow', 'Home price must exceed down payment and rate must be ≥ 0.');
      }
      const { monthlyPayment, totalPayment, totalInterest, yearlyRows } = buildAmortization(
        loan,
        rate,
        years * 12
      );
      const monthlyEscrow = (taxYr + insYr) / 12;
      const totalMonthly = monthlyPayment + monthlyEscrow;
      return {
        primaryLabel: 'Total Monthly Payment (PITI)',
        primaryValue: fmtMoney(totalMonthly),
        copyValue: totalMonthly.toFixed(2),
        formula: `P&I ${fmtMoney(monthlyPayment)} + Tax/Ins ${fmtMoney(monthlyEscrow)}`,
        metrics: [
          { label: 'Principal & Interest (P&I)', value: fmtMoney(monthlyPayment) },
          { label: 'Loan Amount', value: fmtMoney(loan) },
          { label: 'Down Payment %', value: fmtPct((down / price) * 100, 1) },
          { label: 'Total Lifetime Interest', value: fmtMoney(totalInterest) },
          { label: 'Total P&I Paid', value: fmtMoney(totalPayment) },
        ],
        table: {
          title: 'Mortgage Amortization Preview',
          headers: ['Year', 'Principal Paid', 'Interest Paid', 'Ending Balance'],
          rows: yearlyRows,
        },
      };
    },
  },
  {
    slug: 'sip-calculator',
    title: 'SIP Calculator',
    category: 'Finance & Loans',
    description: 'Systematic Investment Plan future value for recurring monthly deposits.',
    formulaText: 'FV = P × [((1+i)ⁿ − 1) / i] × (1+i)',
    kind: 'formula',
    fields: [
      { key: 'monthly', label: 'Monthly Investment ($)', type: 'number', defaultValue: '500' },
      { key: 'rate', label: 'Expected Annual Return (%)', type: 'number', defaultValue: '12', step: '0.1' },
      { key: 'years', label: 'Investment Horizon (Years)', type: 'number', defaultValue: '15', min: '1', max: '60' },
    ],
    compute: (v) => {
      const P = num(v.monthly);
      const rPct = num(v.rate);
      const years = Math.min(60, Math.max(1, Math.round(num(v.years))));
      if ([P, rPct, years].some(Number.isNaN) || P <= 0) {
        return errResult('FV = P × [((1+i)ⁿ − 1)/i] × (1+i)', 'Enter positive monthly investment.');
      }
      const n = years * 12;
      const i = rPct / 100 / 12;
      const fv = i === 0 ? P * n : P * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
      const invested = P * n;
      const gain = fv - invested;
      const rows: string[][] = [];
      for (let y = 1; y <= years; y++) {
        const m = y * 12;
        const val = i === 0 ? P * m : P * ((Math.pow(1 + i, m) - 1) / i) * (1 + i);
        const inv = P * m;
        rows.push([`Year ${y}`, fmtMoney(inv), fmtMoney(val - inv), fmtMoney(val)]);
      }
      return {
        primaryLabel: 'Estimated Corpus',
        primaryValue: fmtMoney(fv),
        copyValue: fv.toFixed(2),
        formula: `${n} monthly deposits of ${fmtMoney(P)} at ${rPct}% p.a.`,
        metrics: [
          { label: 'Total Invested', value: fmtMoney(invested) },
          { label: 'Estimated Wealth Gain', value: fmtMoney(gain) },
          { label: 'Return on Invested', value: fmtPct((gain / invested) * 100, 1) },
        ],
        table: {
          title: 'Yearly SIP Projection',
          headers: ['Year', 'Invested', 'Est. Returns', 'Total Value'],
          rows,
        },
      };
    },
  },
  {
    slug: 'inflation-calculator',
    title: 'Inflation Calculator',
    category: 'Finance & Loans',
    description: 'Estimate future cost and purchasing power erosion over time.',
    formulaText: 'Future Cost = Amount × (1 + r)ᵗ',
    kind: 'formula',
    fields: [
      { key: 'amount', label: "Today's Amount ($)", type: 'number', defaultValue: '1000' },
      { key: 'rate', label: 'Annual Inflation Rate (%)', type: 'number', defaultValue: '3.2', step: '0.1' },
      { key: 'years', label: 'Years', type: 'number', defaultValue: '10', min: '0', max: '100' },
    ],
    compute: (v) => {
      const a = num(v.amount);
      const rPct = num(v.rate);
      const t = num(v.years);
      if ([a, rPct, t].some(Number.isNaN) || a < 0 || t < 0) {
        return errResult('FV = A(1 + r)ᵗ', 'Enter valid non-negative inputs.');
      }
      const factor = Math.pow(1 + rPct / 100, t);
      const futureCost = a * factor;
      const purchasingPower = a / factor;
      return {
        primaryLabel: `Equivalent Cost in ${t} Years`,
        primaryValue: fmtMoney(futureCost),
        copyValue: futureCost.toFixed(2),
        formula: `${fmtMoney(a)} × (1 + ${rPct / 100})^${t} = ${fmtMoney(futureCost)}`,
        metrics: [
          { label: `Purchasing Power of ${fmtMoney(a)}`, value: fmtMoney(purchasingPower) },
          { label: 'Cumulative Inflation', value: fmtPct((factor - 1) * 100, 2) },
          { label: 'Purchasing Power Loss', value: fmtPct((1 - 1 / factor) * 100, 2) },
        ],
      };
    },
  },
  {
    slug: 'savings-goal',
    title: 'Savings Goal Calculator',
    category: 'Finance & Loans',
    description: 'Calculate the monthly deposit required to reach a target savings amount.',
    formulaText: 'PMT = (Goal − PV(1+i)ⁿ) × i / ((1+i)ⁿ − 1)',
    kind: 'formula',
    fields: [
      { key: 'goal', label: 'Target Goal ($)', type: 'number', defaultValue: '50000' },
      { key: 'current', label: 'Current Savings ($)', type: 'number', defaultValue: '5000' },
      { key: 'rate', label: 'Annual Yield APY (%)', type: 'number', defaultValue: '4.5', step: '0.1' },
      { key: 'years', label: 'Timeframe (Years)', type: 'number', defaultValue: '5', min: '0.5', max: '60', step: '0.5' },
    ],
    compute: (v) => {
      const goal = num(v.goal);
      const pv = num(v.current, 0);
      const rPct = num(v.rate, 0);
      const years = num(v.years);
      if ([goal, pv, rPct, years].some(Number.isNaN) || goal <= 0 || years <= 0) {
        return errResult('PMT = (Goal − PV(1+i)ⁿ) × i / ((1+i)ⁿ − 1)', 'Goal and years must be positive.');
      }
      const n = Math.max(1, Math.round(years * 12));
      const i = rPct / 100 / 12;
      const pvFuture = pv * Math.pow(1 + i, n);
      const remaining = Math.max(0, goal - pvFuture);
      const monthlyDeposit = i === 0 ? remaining / n : (remaining * i) / (Math.pow(1 + i, n) - 1);
      const totalContributed = pv + monthlyDeposit * n;
      const interestEarned = Math.max(0, goal - totalContributed);
      return {
        primaryLabel: 'Required Monthly Deposit',
        primaryValue: fmtMoney(monthlyDeposit),
        copyValue: monthlyDeposit.toFixed(2),
        formula: `${n} months at ${rPct}% APY to reach ${fmtMoney(goal)}`,
        metrics: [
          { label: 'Total Principal Contributed', value: fmtMoney(totalContributed) },
          { label: 'Interest Earned', value: fmtMoney(interestEarned) },
          { label: 'Weekly Equivalent', value: fmtMoney((monthlyDeposit * 12) / 52) },
        ],
      };
    },
  },
  {
    slug: 'rule-of-72',
    title: 'Rule of 72',
    category: 'Finance & Loans',
    description: 'Estimate doubling time using Rule of 72 alongside exact logarithmic doubling time.',
    formulaText: 'Years ≈ 72 / Rate(%) · Exact = ln(2) / ln(1 + r)',
    kind: 'formula',
    fields: [
      { key: 'rate', label: 'Annual Growth / Return Rate (%)', type: 'number', defaultValue: '8', step: '0.25' },
    ],
    compute: (v) => {
      const r = num(v.rate);
      if (Number.isNaN(r) || r <= 0) {
        return errResult('Years ≈ 72 / r', 'Enter a positive annual rate > 0.');
      }
      const approx = 72 / r;
      const exactDouble = Math.log(2) / Math.log(1 + r / 100);
      const exactTriple = Math.log(3) / Math.log(1 + r / 100);
      return {
        primaryLabel: 'Rule of 72 Doubling Time',
        primaryValue: `${fmtNum(approx, 2)} years`,
        copyValue: fmtNum(approx, 4),
        formula: `72 ÷ ${fmtNum(r)} = ${fmtNum(approx, 2)} yrs (Exact: ${fmtNum(exactDouble, 2)} yrs)`,
        metrics: [
          { label: 'Exact Doubling Time (2×)', value: `${fmtNum(exactDouble, 2)} years` },
          { label: 'Exact Tripling Time (3×)', value: `${fmtNum(exactTriple, 2)} years` },
          { label: 'Rule of 72 Error', value: `${fmtNum(approx - exactDouble, 2)} years` },
        ],
      };
    },
  },

  // ======================== EVERYDAY & HEALTH ========================
  {
    slug: 'discount-calculator',
    title: 'Discount Calculator',
    category: 'Everyday & Health',
    description: 'Calculate savings, sale price, and optional sales tax after discount.',
    formulaText: 'Sale Price = Original × (1 − Discount%)',
    kind: 'formula',
    fields: [
      { key: 'price', label: 'Original Price ($)', type: 'number', defaultValue: '129.99' },
      { key: 'discount', label: 'Discount (%)', type: 'number', defaultValue: '25', step: '1' },
      { key: 'tax', label: 'Sales Tax (%)', type: 'number', defaultValue: '8.25', step: '0.25' },
    ],
    compute: (v) => {
      const p = num(v.price);
      const d = num(v.discount);
      const t = num(v.tax, 0);
      if ([p, d, t].some(Number.isNaN) || p < 0 || d < 0 || d > 100) {
        return errResult('Sale = Price × (1 − d/100)', 'Enter valid price and 0–100% discount.');
      }
      const saved = p * (d / 100);
      const sale = p - saved;
      const taxAmt = sale * (t / 100);
      const finalPrice = sale + taxAmt;
      return {
        primaryLabel: 'Final Price (with Tax)',
        primaryValue: fmtMoney(finalPrice),
        copyValue: finalPrice.toFixed(2),
        formula: `${fmtMoney(p)} − ${d}% (${fmtMoney(saved)}) + ${t}% tax`,
        metrics: [
          { label: 'Sale Price (Before Tax)', value: fmtMoney(sale) },
          { label: 'You Save', value: fmtMoney(saved) },
          { label: 'Tax Amount', value: fmtMoney(taxAmt) },
        ],
      };
    },
  },
  {
    slug: 'tip-calculator',
    title: 'Tip Calculator',
    category: 'Everyday & Health',
    description: 'Compute tip amount, total bill, and per-person split.',
    formulaText: 'Total = Bill × (1 + Tip%)',
    kind: 'formula',
    fields: [
      { key: 'bill', label: 'Bill Amount ($)', type: 'number', defaultValue: '84.50' },
      { key: 'tip', label: 'Tip Percentage (%)', type: 'number', defaultValue: '18', step: '1' },
      { key: 'people', label: 'Number of People', type: 'number', defaultValue: '2', min: '1', step: '1' },
    ],
    compute: (v) => {
      const bill = num(v.bill);
      const tipPct = num(v.tip);
      const people = Math.max(1, Math.round(num(v.people, 1)));
      if ([bill, tipPct].some(Number.isNaN) || bill < 0 || tipPct < 0) {
        return errResult('Total = Bill × (1 + Tip%)', 'Enter valid non-negative numbers.');
      }
      const tipAmt = bill * (tipPct / 100);
      const total = bill + tipAmt;
      return {
        primaryLabel: 'Total Bill (with Tip)',
        primaryValue: fmtMoney(total),
        copyValue: total.toFixed(2),
        formula: `${fmtMoney(bill)} + ${tipPct}% tip (${fmtMoney(tipAmt)})`,
        metrics: [
          { label: 'Tip Amount', value: fmtMoney(tipAmt) },
          { label: 'Total per Person', value: fmtMoney(total / people) },
          { label: 'Tip per Person', value: fmtMoney(tipAmt / people) },
        ],
      };
    },
  },
  {
    slug: 'split-bill',
    title: 'Split Bill Calculator',
    category: 'Everyday & Health',
    description: 'Split subtotal, tax, and tip evenly across any number of people.',
    formulaText: 'Per Person = (Subtotal × (1 + Tax% + Tip%)) / People',
    kind: 'formula',
    fields: [
      { key: 'subtotal', label: 'Subtotal ($)', type: 'number', defaultValue: '142.00' },
      { key: 'tax', label: 'Tax (%)', type: 'number', defaultValue: '8.5', step: '0.25' },
      { key: 'tip', label: 'Tip on Subtotal (%)', type: 'number', defaultValue: '18', step: '1' },
      { key: 'people', label: 'Split Between (People)', type: 'number', defaultValue: '4', min: '1', step: '1' },
    ],
    compute: (v) => {
      const sub = num(v.subtotal);
      const taxPct = num(v.tax, 0);
      const tipPct = num(v.tip, 0);
      const people = Math.max(1, Math.round(num(v.people, 1)));
      if ([sub, taxPct, tipPct].some(Number.isNaN) || sub < 0) {
        return errResult('(Subtotal + Tax + Tip) / People', 'Enter valid bill amounts.');
      }
      const taxAmt = sub * (taxPct / 100);
      const tipAmt = sub * (tipPct / 100);
      const total = sub + taxAmt + tipAmt;
      const perPerson = total / people;
      return {
        primaryLabel: `Amount per Person (${people} people)`,
        primaryValue: fmtMoney(perPerson),
        copyValue: perPerson.toFixed(2),
        formula: `(${fmtMoney(sub)} + ${fmtMoney(taxAmt)} tax + ${fmtMoney(tipAmt)} tip) ÷ ${people}`,
        metrics: [
          { label: 'Grand Total', value: fmtMoney(total) },
          { label: 'Tax Amount', value: fmtMoney(taxAmt) },
          { label: 'Tip Amount', value: fmtMoney(tipAmt) },
        ],
      };
    },
  },
  {
    slug: 'unit-price',
    title: 'Unit Price Comparator',
    category: 'Everyday & Health',
    description: 'Compare two package sizes and prices to find the better value per unit.',
    formulaText: 'Unit Price = Price / Quantity',
    kind: 'formula',
    fields: [
      { key: 'priceA', label: 'Option A Price ($)', type: 'number', defaultValue: '4.99' },
      { key: 'qtyA', label: 'Option A Quantity', type: 'number', defaultValue: '500' },
      { key: 'priceB', label: 'Option B Price ($)', type: 'number', defaultValue: '8.49' },
      { key: 'qtyB', label: 'Option B Quantity', type: 'number', defaultValue: '1000' },
    ],
    compute: (v) => {
      const pA = num(v.priceA);
      const qA = num(v.qtyA);
      const pB = num(v.priceB);
      const qB = num(v.qtyB);
      if ([pA, qA, pB, qB].some(Number.isNaN) || qA <= 0 || qB <= 0 || pA < 0 || pB < 0) {
        return errResult('Unit Price = Price / Quantity', 'Enter valid positive quantities.');
      }
      const uA = pA / qA;
      const uB = pB / qB;
      const winner =
        Math.abs(uA - uB) < 1e-9
          ? 'Same Unit Price'
          : uA < uB
          ? 'Option A is cheaper'
          : 'Option B is cheaper';
      const cheaper = Math.min(uA, uB);
      const pricier = Math.max(uA, uB);
      const savePct = pricier > 0 ? ((pricier - cheaper) / pricier) * 100 : 0;
      return {
        primaryLabel: 'Best Value',
        primaryValue: winner,
        copyValue: `A: ${uA.toFixed(4)}/unit, B: ${uB.toFixed(4)}/unit (${winner})`,
        formula: `Option A = ${fmtNum(uA, 4)}/unit · Option B = ${fmtNum(uB, 4)}/unit`,
        metrics: [
          { label: 'Option A Unit Price', value: `$${fmtNum(uA, 5)}` },
          { label: 'Option B Unit Price', value: `$${fmtNum(uB, 5)}` },
          { label: 'Unit Savings', value: fmtPct(savePct, 2) },
        ],
      };
    },
  },
  {
    slug: 'vat-calculator',
    title: 'VAT / GST Calculator',
    category: 'Everyday & Health',
    description: 'Add VAT to a net price or extract VAT from a gross tax-inclusive price.',
    formulaText: 'Gross = Net × (1 + r) · Net = Gross / (1 + r)',
    kind: 'formula',
    fields: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'select',
        defaultValue: 'add',
        options: [
          { value: 'add', label: 'Add VAT (Net → Gross)' },
          { value: 'remove', label: 'Extract VAT (Gross → Net)' },
        ],
      },
      { key: 'amount', label: 'Amount ($)', type: 'number', defaultValue: '200' },
      { key: 'rate', label: 'VAT / Tax Rate (%)', type: 'number', defaultValue: '20', step: '0.5' },
    ],
    compute: (v) => {
      const mode = v.mode || 'add';
      const amt = num(v.amount);
      const rate = num(v.rate);
      if (Number.isNaN(amt) || Number.isNaN(rate) || amt < 0 || rate < 0) {
        return errResult('Gross = Net × (1 + r)', 'Enter valid non-negative numbers.');
      }
      const factor = 1 + rate / 100;
      const net = mode === 'add' ? amt : amt / factor;
      const gross = mode === 'add' ? amt * factor : amt;
      const vat = gross - net;
      return {
        primaryLabel: mode === 'add' ? 'Gross Price (incl. VAT)' : 'Net Price (excl. VAT)',
        primaryValue: fmtMoney(mode === 'add' ? gross : net),
        copyValue: (mode === 'add' ? gross : net).toFixed(2),
        formula: `Net ${fmtMoney(net)} + ${rate}% VAT (${fmtMoney(vat)}) = ${fmtMoney(gross)}`,
        metrics: [
          { label: 'Net Price', value: fmtMoney(net) },
          { label: 'VAT Amount', value: fmtMoney(vat) },
          { label: 'Gross Price', value: fmtMoney(gross) },
        ],
      };
    },
  },
  {
    slug: 'fuel-cost-calculator',
    title: 'Fuel Cost Calculator',
    category: 'Everyday & Health',
    description: 'Estimate trip fuel consumption and total cost in L/100km, km/L, or MPG.',
    formulaText: 'Fuel = Distance × Consumption · Cost = Fuel × Price',
    kind: 'formula',
    fields: [
      {
        key: 'unitMode',
        label: 'System',
        type: 'select',
        defaultValue: 'l100km',
        options: [
          { value: 'l100km', label: 'Metric (km, L/100km, $/L)' },
          { value: 'kml', label: 'Metric (km, km/L, $/L)' },
          { value: 'mpg', label: 'Imperial (miles, MPG, $/gal)' },
        ],
      },
      { key: 'distance', label: 'Trip Distance', type: 'number', defaultValue: '350' },
      { key: 'efficiency', label: 'Fuel Efficiency', type: 'number', defaultValue: '7.2', step: '0.1' },
      { key: 'price', label: 'Fuel Price per Liter / Gallon ($)', type: 'number', defaultValue: '1.65', step: '0.05' },
    ],
    compute: (v) => {
      const mode = v.unitMode || 'l100km';
      const dist = num(v.distance);
      const eff = num(v.efficiency);
      const price = num(v.price);
      if ([dist, eff, price].some(Number.isNaN) || dist < 0 || eff <= 0 || price < 0) {
        return errResult('Cost = Fuel × Price', 'Enter valid distance and positive efficiency.');
      }
      const fuelNeeded =
        mode === 'l100km'
          ? (dist / 100) * eff
          : dist / eff;
      const totalCost = fuelNeeded * price;
      const volUnit = mode === 'mpg' ? 'gal' : 'L';
      const distUnit = mode === 'mpg' ? 'mi' : 'km';
      return {
        primaryLabel: 'Total Trip Fuel Cost',
        primaryValue: fmtMoney(totalCost),
        copyValue: totalCost.toFixed(2),
        formula: `${fmtNum(fuelNeeded, 2)} ${volUnit} × ${fmtMoney(price)}/${volUnit}`,
        metrics: [
          { label: 'Fuel Required', value: `${fmtNum(fuelNeeded, 2)} ${volUnit}` },
          { label: `Cost per ${distUnit}`, value: dist > 0 ? `$${fmtNum(totalCost / dist, 4)}` : '—' },
          { label: `Cost per 100 ${distUnit}`, value: dist > 0 ? fmtMoney((totalCost / dist) * 100) : '—' },
        ],
      };
    },
  },
  {
    slug: 'electricity-cost-calculator',
    title: 'Electricity Cost Calculator',
    category: 'Everyday & Health',
    description: 'Compute appliance kWh energy usage and daily, monthly, and yearly electricity cost.',
    formulaText: 'kWh = (Watts × Hours) / 1000 · Cost = kWh × Rate',
    kind: 'formula',
    fields: [
      { key: 'watts', label: 'Power Draw (Watts)', type: 'number', defaultValue: '1500' },
      { key: 'hoursPerDay', label: 'Hours Used per Day', type: 'number', defaultValue: '4', step: '0.5', max: '24' },
      { key: 'days', label: 'Number of Days', type: 'number', defaultValue: '30', min: '1' },
      { key: 'rate', label: 'Electricity Rate ($ per kWh)', type: 'number', defaultValue: '0.16', step: '0.01' },
    ],
    compute: (v) => {
      const watts = num(v.watts);
      const hrs = num(v.hoursPerDay);
      const days = num(v.days);
      const rate = num(v.rate);
      if ([watts, hrs, days, rate].some(Number.isNaN) || watts < 0 || hrs < 0 || days < 0 || rate < 0) {
        return errResult('Cost = (W × h / 1000) × Rate', 'Enter valid non-negative values.');
      }
      const dailyKwh = (watts * hrs) / 1000;
      const periodKwh = dailyKwh * days;
      const periodCost = periodKwh * rate;
      return {
        primaryLabel: `Cost for ${days} Days`,
        primaryValue: fmtMoney(periodCost),
        copyValue: periodCost.toFixed(2),
        formula: `${fmtNum(periodKwh, 2)} kWh × $${rate}/kWh = ${fmtMoney(periodCost)}`,
        metrics: [
          { label: 'Energy Consumed', value: `${fmtNum(periodKwh, 2)} kWh` },
          { label: 'Daily Cost', value: fmtMoney(dailyKwh * rate) },
          { label: 'Monthly Cost (30d)', value: fmtMoney(dailyKwh * 30 * rate) },
          { label: 'Annual Cost (365d)', value: fmtMoney(dailyKwh * 365 * rate) },
        ],
      };
    },
  },
  {
    slug: 'pace-calculator',
    title: 'Pace Calculator',
    category: 'Everyday & Health',
    description: 'Compute running/cycling pace per km & mile, speed, and standard race split times.',
    formulaText: 'Pace = Time / Distance',
    kind: 'formula',
    fields: [
      { key: 'distance', label: 'Distance', type: 'number', defaultValue: '10', step: '0.1' },
      {
        key: 'unit',
        label: 'Distance Unit',
        type: 'select',
        defaultValue: 'km',
        options: [
          { value: 'km', label: 'Kilometers (km)' },
          { value: 'mi', label: 'Miles (mi)' },
        ],
      },
      { key: 'hours', label: 'Hours', type: 'number', defaultValue: '0', min: '0' },
      { key: 'minutes', label: 'Minutes', type: 'number', defaultValue: '48', min: '0' },
      { key: 'seconds', label: 'Seconds', type: 'number', defaultValue: '30', min: '0' },
    ],
    compute: (v) => {
      const dist = num(v.distance);
      const unit = v.unit || 'km';
      const totalSec = num(v.hours, 0) * 3600 + num(v.minutes, 0) * 60 + num(v.seconds, 0);
      if (Number.isNaN(dist) || dist <= 0 || Number.isNaN(totalSec) || totalSec <= 0) {
        return errResult('Pace = Time / Distance', 'Distance and total time must be positive.');
      }
      const distKm = unit === 'mi' ? dist * 1.609344 : dist;
      const distMi = distKm / 1.609344;
      const secPerKm = totalSec / distKm;
      const secPerMi = totalSec / distMi;
      const kmh = distKm / (totalSec / 3600);
      const mph = distMi / (totalSec / 3600);
      return {
        primaryLabel: 'Pace (per km)',
        primaryValue: `${formatPace(secPerKm)} /km`,
        copyValue: `${formatPace(secPerKm)} /km (${formatPace(secPerMi)} /mi)`,
        formula: `${formatHMS(totalSec)} over ${fmtNum(distKm, 2)} km (${fmtNum(distMi, 2)} mi)`,
        metrics: [
          { label: 'Pace per Mile', value: `${formatPace(secPerMi)} /mi` },
          { label: 'Speed', value: `${fmtNum(kmh, 2)} km/h (${fmtNum(mph, 2)} mph)` },
          { label: '5K Est.', value: formatHMS(secPerKm * 5) },
          { label: '10K Est.', value: formatHMS(secPerKm * 10) },
          { label: 'Half Marathon', value: formatHMS(secPerKm * 21.0975) },
          { label: 'Marathon', value: formatHMS(secPerKm * 42.195) },
        ],
      };
    },
  },

  // ======================== BUSINESS & MARKETING ========================
  {
    slug: 'profit-margin',
    title: 'Profit Margin Calculator',
    category: 'Business & Marketing',
    description: 'Calculate gross profit, profit margin %, and equivalent markup % from cost and revenue.',
    formulaText: 'Margin = ((Revenue − Cost) / Revenue) × 100',
    kind: 'formula',
    fields: [
      { key: 'cost', label: 'Cost ($)', type: 'number', defaultValue: '65' },
      { key: 'revenue', label: 'Selling Price / Revenue ($)', type: 'number', defaultValue: '100' },
    ],
    compute: (v) => {
      const cost = num(v.cost);
      const rev = num(v.revenue);
      if ([cost, rev].some(Number.isNaN) || rev <= 0 || cost < 0) {
        return errResult('Margin = (Rev − Cost) / Rev', 'Revenue must be > 0 and cost ≥ 0.');
      }
      const profit = rev - cost;
      const margin = (profit / rev) * 100;
      const markup = cost > 0 ? (profit / cost) * 100 : Number.POSITIVE_INFINITY;
      return {
        primaryLabel: 'Gross Profit Margin',
        primaryValue: fmtPct(margin, 2),
        copyValue: margin.toFixed(2),
        formula: `(${fmtMoney(rev)} − ${fmtMoney(cost)}) ÷ ${fmtMoney(rev)} = ${fmtPct(margin, 2)}`,
        metrics: [
          { label: 'Gross Profit', value: fmtMoney(profit) },
          { label: 'Markup %', value: Number.isFinite(markup) ? fmtPct(markup, 2) : '∞' },
          { label: 'Cost Ratio', value: fmtPct((cost / rev) * 100, 2) },
        ],
      };
    },
  },
  {
    slug: 'markup-calculator',
    title: 'Markup Calculator',
    category: 'Business & Marketing',
    description: 'Determine selling price, gross profit, and margin from cost and markup percentage.',
    formulaText: 'Price = Cost × (1 + Markup%)',
    kind: 'formula',
    fields: [
      { key: 'cost', label: 'Unit Cost ($)', type: 'number', defaultValue: '40' },
      { key: 'markup', label: 'Markup (%)', type: 'number', defaultValue: '50', step: '1' },
    ],
    compute: (v) => {
      const cost = num(v.cost);
      const markup = num(v.markup);
      if ([cost, markup].some(Number.isNaN) || cost < 0) {
        return errResult('Price = Cost × (1 + Markup%)', 'Enter valid non-negative cost.');
      }
      const profit = cost * (markup / 100);
      const price = cost + profit;
      const margin = price > 0 ? (profit / price) * 100 : 0;
      return {
        primaryLabel: 'Selling Price',
        primaryValue: fmtMoney(price),
        copyValue: price.toFixed(2),
        formula: `${fmtMoney(cost)} × (1 + ${markup}%) = ${fmtMoney(price)}`,
        metrics: [
          { label: 'Gross Profit', value: fmtMoney(profit) },
          { label: 'Gross Margin %', value: fmtPct(margin, 2) },
          { label: 'Price / Cost Multiplier', value: `${fmtNum(1 + markup / 100, 3)}×` },
        ],
      };
    },
  },
  {
    slug: 'break-even-calculator',
    title: 'Break-Even Calculator',
    category: 'Business & Marketing',
    description: 'Find how many units and revenue are needed to cover fixed and variable costs.',
    formulaText: 'Break-Even Units = Fixed Costs / (Price − Variable Cost)',
    kind: 'formula',
    fields: [
      { key: 'fixed', label: 'Total Fixed Costs ($)', type: 'number', defaultValue: '15000' },
      { key: 'variable', label: 'Variable Cost per Unit ($)', type: 'number', defaultValue: '18' },
      { key: 'price', label: 'Selling Price per Unit ($)', type: 'number', defaultValue: '45' },
    ],
    compute: (v) => {
      const fixed = num(v.fixed);
      const variable = num(v.variable);
      const price = num(v.price);
      if ([fixed, variable, price].some(Number.isNaN) || fixed < 0 || variable < 0 || price <= variable) {
        return errResult('BEP = Fixed / (Price − Variable)', 'Selling price must exceed variable cost.');
      }
      const contribMargin = price - variable;
      const bepUnits = fixed / contribMargin;
      const bepRevenue = bepUnits * price;
      return {
        primaryLabel: 'Break-Even Units',
        primaryValue: `${fmtNum(Math.ceil(bepUnits), 0)} units`,
        copyValue: String(Math.ceil(bepUnits)),
        subtitle: `Exact: ${fmtNum(bepUnits, 2)} units`,
        formula: `${fmtMoney(fixed)} ÷ (${fmtMoney(price)} − ${fmtMoney(variable)})`,
        metrics: [
          { label: 'Break-Even Revenue', value: fmtMoney(bepRevenue) },
          { label: 'Contribution Margin / Unit', value: fmtMoney(contribMargin) },
          { label: 'Contribution Margin Ratio', value: fmtPct((contribMargin / price) * 100, 2) },
        ],
      };
    },
  },
  {
    slug: 'revenue-calculator',
    title: 'Revenue Calculator',
    category: 'Business & Marketing',
    description: 'Compute gross and net revenue from unit price, volume, and average discount.',
    formulaText: 'Net Revenue = Price × Units × (1 − Discount%)',
    kind: 'formula',
    fields: [
      { key: 'price', label: 'Unit Price ($)', type: 'number', defaultValue: '49' },
      { key: 'units', label: 'Units Sold', type: 'number', defaultValue: '1250' },
      { key: 'discount', label: 'Average Discount (%)', type: 'number', defaultValue: '5', min: '0', max: '100' },
    ],
    compute: (v) => {
      const price = num(v.price);
      const units = num(v.units);
      const disc = num(v.discount, 0);
      if ([price, units, disc].some(Number.isNaN) || price < 0 || units < 0 || disc < 0 || disc > 100) {
        return errResult('Revenue = Price × Units × (1 − d)', 'Enter valid non-negative price and units.');
      }
      const gross = price * units;
      const discAmt = gross * (disc / 100);
      const net = gross - discAmt;
      return {
        primaryLabel: 'Net Revenue',
        primaryValue: fmtMoney(net),
        copyValue: net.toFixed(2),
        formula: `${fmtMoney(price)} × ${fmtNum(units, 0)} × (1 − ${disc}%)`,
        metrics: [
          { label: 'Gross Revenue', value: fmtMoney(gross) },
          { label: 'Discount Given', value: fmtMoney(discAmt) },
          { label: 'Net Price / Unit', value: fmtMoney(units > 0 ? net / units : 0) },
        ],
      };
    },
  },
  {
    slug: 'commission-calculator',
    title: 'Commission Calculator',
    category: 'Business & Marketing',
    description: 'Compute sales commission and total compensation with base salary.',
    formulaText: 'Total Comp = Base + (Sales × Commission%)',
    kind: 'formula',
    fields: [
      { key: 'sales', label: 'Total Sales ($)', type: 'number', defaultValue: '42000' },
      { key: 'rate', label: 'Commission Rate (%)', type: 'number', defaultValue: '8', step: '0.25' },
      { key: 'base', label: 'Base Salary ($)', type: 'number', defaultValue: '3000' },
    ],
    compute: (v) => {
      const sales = num(v.sales);
      const rate = num(v.rate);
      const base = num(v.base, 0);
      if ([sales, rate, base].some(Number.isNaN) || sales < 0 || rate < 0 || base < 0) {
        return errResult('Commission = Sales × Rate%', 'Enter valid non-negative numbers.');
      }
      const comm = sales * (rate / 100);
      const total = base + comm;
      return {
        primaryLabel: 'Commission Earned',
        primaryValue: fmtMoney(comm),
        copyValue: comm.toFixed(2),
        formula: `${fmtMoney(sales)} × ${rate}% = ${fmtMoney(comm)}`,
        metrics: [
          { label: 'Total Compensation', value: fmtMoney(total) },
          { label: 'Base Salary', value: fmtMoney(base) },
          { label: 'Effective Rate (Comp / Sales)', value: sales > 0 ? fmtPct((total / sales) * 100, 2) : '—' },
        ],
      };
    },
  },
  {
    slug: 'salary-calculator',
    title: 'Salary Converter',
    category: 'Business & Marketing',
    description: 'Convert between hourly, daily, weekly, bi-weekly, monthly, and annual pay.',
    formulaText: 'Annual = Hourly × Hours/Week × Weeks/Year',
    kind: 'formula',
    fields: [
      { key: 'amount', label: 'Pay Amount ($)', type: 'number', defaultValue: '95000' },
      {
        key: 'period',
        label: 'Pay Period',
        type: 'select',
        defaultValue: 'annual',
        options: [
          { value: 'hourly', label: 'Hourly' },
          { value: 'daily', label: 'Daily' },
          { value: 'weekly', label: 'Weekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'annual', label: 'Annual' },
        ],
      },
      { key: 'hoursWeek', label: 'Hours per Week', type: 'number', defaultValue: '40', min: '1', max: '168' },
      { key: 'weeksYear', label: 'Working Weeks per Year', type: 'number', defaultValue: '52', min: '1', max: '52' },
    ],
    compute: (v) => {
      const amt = num(v.amount);
      const period = v.period || 'annual';
      const hpw = Math.max(1, num(v.hoursWeek, 40));
      const wpy = Math.max(1, num(v.weeksYear, 52));
      if (Number.isNaN(amt) || amt < 0) {
        return errResult('Annual = Hourly × Hours/Week × Weeks/Year', 'Enter a valid non-negative pay amount.');
      }
      let annual = amt;
      if (period === 'hourly') annual = amt * hpw * wpy;
      else if (period === 'daily') annual = amt * 5 * wpy;
      else if (period === 'weekly') annual = amt * wpy;
      else if (period === 'monthly') annual = amt * 12;

      const hourly = annual / (hpw * wpy);
      const daily = annual / (5 * wpy);
      const weekly = annual / wpy;
      const biweekly = weekly * 2;
      const monthly = annual / 12;

      return {
        primaryLabel: 'Annual Equivalent',
        primaryValue: fmtMoney(annual),
        copyValue: annual.toFixed(2),
        formula: `Based on ${hpw} hrs/wk × ${wpy} wks/yr`,
        metrics: [
          { label: 'Monthly', value: fmtMoney(monthly) },
          { label: 'Bi-Weekly', value: fmtMoney(biweekly) },
          { label: 'Weekly', value: fmtMoney(weekly) },
          { label: 'Daily (5d/wk)', value: fmtMoney(daily) },
          { label: 'Hourly', value: fmtMoney(hourly) },
        ],
      };
    },
  },
  {
    slug: 'freelance-rate-calculator',
    title: 'Freelance Rate Calculator',
    category: 'Business & Marketing',
    description: 'Determine your minimum hourly and day rate after overhead, taxes, and PTO.',
    formulaText: 'Hourly Rate = (Target Net / (1 − Tax%) + Expenses) / Billable Hours',
    kind: 'formula',
    fields: [
      { key: 'targetNet', label: 'Desired Annual Take-Home ($)', type: 'number', defaultValue: '100000' },
      { key: 'expenses', label: 'Annual Business Expenses ($)', type: 'number', defaultValue: '8000' },
      { key: 'taxRate', label: 'Effective Tax Rate (%)', type: 'number', defaultValue: '25', min: '0', max: '80' },
      { key: 'billableHrs', label: 'Billable Hours / Week', type: 'number', defaultValue: '30', min: '1', max: '80' },
      { key: 'weeks', label: 'Working Weeks / Year', type: 'number', defaultValue: '46', min: '1', max: '52' },
    ],
    compute: (v) => {
      const targetNet = num(v.targetNet);
      const exp = num(v.expenses, 0);
      const tax = num(v.taxRate, 0);
      const hrs = num(v.billableHrs, 30);
      const wks = num(v.weeks, 46);
      if ([targetNet, exp, tax, hrs, wks].some(Number.isNaN) || targetNet <= 0 || hrs <= 0 || wks <= 0 || tax >= 95) {
        return errResult('Hourly = Gross Needed / Billable Hours', 'Enter valid positive target income and hours.');
      }
      const preTaxIncome = targetNet / (1 - tax / 100);
      const grossRevenueNeeded = preTaxIncome + exp;
      const totalHours = hrs * wks;
      const hourly = grossRevenueNeeded / totalHours;
      const dayRate = hourly * (hrs / 5);
      return {
        primaryLabel: 'Minimum Hourly Rate',
        primaryValue: `${fmtMoney(hourly)}/hr`,
        copyValue: hourly.toFixed(2),
        formula: `${fmtMoney(grossRevenueNeeded)} gross ÷ ${totalHours} billable hrs/yr`,
        metrics: [
          { label: 'Day Rate', value: fmtMoney(dayRate) },
          { label: 'Weekly Billing Target', value: fmtMoney(hourly * hrs) },
          { label: 'Monthly Billing Target', value: fmtMoney(grossRevenueNeeded / 12) },
          { label: 'Annual Gross Revenue Needed', value: fmtMoney(grossRevenueNeeded) },
        ],
      };
    },
  },
  {
    slug: 'roi-calculator',
    title: 'ROI Calculator',
    category: 'Business & Marketing',
    description: 'Return on Investment and annualized ROI across any holding period.',
    formulaText: 'ROI = ((Final − Cost) / Cost) × 100',
    kind: 'formula',
    fields: [
      { key: 'cost', label: 'Initial Investment ($)', type: 'number', defaultValue: '12000' },
      { key: 'returned', label: 'Final Value ($)', type: 'number', defaultValue: '16800' },
      { key: 'years', label: 'Holding Period (Years)', type: 'number', defaultValue: '2', step: '0.25' },
    ],
    compute: (v) => {
      const cost = num(v.cost);
      const ret = num(v.returned);
      const years = num(v.years, 1);
      if ([cost, ret, years].some(Number.isNaN) || cost <= 0 || years <= 0) {
        return errResult('ROI = (Gain / Cost) × 100', 'Investment and holding years must be > 0.');
      }
      const gain = ret - cost;
      const roi = (gain / cost) * 100;
      const annualized = ret > 0 ? (Math.pow(ret / cost, 1 / years) - 1) * 100 : Number.NaN;
      return {
        primaryLabel: 'Return on Investment (ROI)',
        primaryValue: fmtPct(roi, 2),
        copyValue: roi.toFixed(2),
        formula: `(${fmtMoney(ret)} − ${fmtMoney(cost)}) ÷ ${fmtMoney(cost)} = ${fmtPct(roi, 2)}`,
        metrics: [
          { label: 'Net Profit / Loss', value: fmtMoney(gain) },
          { label: 'Annualized ROI', value: Number.isFinite(annualized) ? fmtPct(annualized, 2) : '—' },
          { label: 'Investment Multiple', value: `${fmtNum(ret / cost, 2)}×` },
        ],
      };
    },
  },
  {
    slug: 'roas-calculator',
    title: 'ROAS Calculator',
    category: 'Business & Marketing',
    description: 'Measure Return on Ad Spend multiplier, percentage, and net ad profit.',
    formulaText: 'ROAS = Ad Revenue / Ad Spend',
    kind: 'formula',
    fields: [
      { key: 'revenue', label: 'Ad-Attributed Revenue ($)', type: 'number', defaultValue: '18500' },
      { key: 'spend', label: 'Ad Spend ($)', type: 'number', defaultValue: '4200' },
    ],
    compute: (v) => {
      const rev = num(v.revenue);
      const spend = num(v.spend);
      if ([rev, spend].some(Number.isNaN) || spend <= 0 || rev < 0) {
        return errResult('ROAS = Revenue / Ad Spend', 'Ad spend must be > 0.');
      }
      const roas = rev / spend;
      const roasPct = roas * 100;
      const acos = rev > 0 ? (spend / rev) * 100 : Number.POSITIVE_INFINITY;
      return {
        primaryLabel: 'ROAS Multiplier',
        primaryValue: `${fmtNum(roas, 2)}×`,
        copyValue: roas.toFixed(2),
        formula: `${fmtMoney(rev)} ÷ ${fmtMoney(spend)} = ${fmtNum(roas, 2)}× (${fmtPct(roasPct, 0)})`,
        metrics: [
          { label: 'ROAS Percentage', value: fmtPct(roasPct, 1) },
          { label: 'ACOS (Spend / Revenue)', value: Number.isFinite(acos) ? fmtPct(acos, 2) : '—' },
          { label: 'Net Ad Profit (Rev − Spend)', value: fmtMoney(rev - spend) },
        ],
      };
    },
  },
  {
    slug: 'conversion-rate',
    title: 'Conversion Rate Calculator',
    category: 'Business & Marketing',
    description: 'Compute conversion percentage and visitors required per conversion.',
    formulaText: 'CVR = (Conversions / Visitors) × 100',
    kind: 'formula',
    fields: [
      { key: 'conversions', label: 'Conversions', type: 'number', defaultValue: '184' },
      { key: 'visitors', label: 'Total Visitors / Sessions', type: 'number', defaultValue: '5400' },
    ],
    compute: (v) => {
      const conv = num(v.conversions);
      const vis = num(v.visitors);
      if ([conv, vis].some(Number.isNaN) || vis <= 0 || conv < 0) {
        return errResult('CVR = (Conversions / Visitors) × 100', 'Visitors must be > 0.');
      }
      const cvr = (conv / vis) * 100;
      return {
        primaryLabel: 'Conversion Rate (CVR)',
        primaryValue: fmtPct(cvr, 2),
        copyValue: cvr.toFixed(3),
        formula: `(${fmtNum(conv, 0)} ÷ ${fmtNum(vis, 0)}) × 100 = ${fmtPct(cvr, 2)}`,
        metrics: [
          { label: 'Visitors per Conversion', value: conv > 0 ? fmtNum(vis / conv, 1) : '∞' },
          { label: 'Non-Converting Visits', value: fmtNum(Math.max(0, vis - conv), 0) },
          { label: 'Conversions per 1,000 Visits', value: fmtNum((conv / vis) * 1000, 1) },
        ],
      };
    },
  },
  {
    slug: 'ctr-calculator',
    title: 'CTR Calculator',
    category: 'Business & Marketing',
    description: 'Click-Through Rate from ad clicks and total impressions.',
    formulaText: 'CTR = (Clicks / Impressions) × 100',
    kind: 'formula',
    fields: [
      { key: 'clicks', label: 'Clicks', type: 'number', defaultValue: '740' },
      { key: 'impressions', label: 'Impressions', type: 'number', defaultValue: '28500' },
    ],
    compute: (v) => {
      const clicks = num(v.clicks);
      const imp = num(v.impressions);
      if ([clicks, imp].some(Number.isNaN) || imp <= 0 || clicks < 0) {
        return errResult('CTR = (Clicks / Impressions) × 100', 'Impressions must be > 0.');
      }
      const ctr = (clicks / imp) * 100;
      return {
        primaryLabel: 'Click-Through Rate (CTR)',
        primaryValue: fmtPct(ctr, 2),
        copyValue: ctr.toFixed(3),
        formula: `(${fmtNum(clicks, 0)} ÷ ${fmtNum(imp, 0)}) × 100 = ${fmtPct(ctr, 2)}`,
        metrics: [
          { label: 'Impressions per Click', value: clicks > 0 ? fmtNum(imp / clicks, 1) : '∞' },
          { label: 'Clicks per 1,000 Impr.', value: fmtNum((clicks / imp) * 1000, 2) },
        ],
      };
    },
  },
  {
    slug: 'cpm-calculator',
    title: 'CPM Calculator',
    category: 'Business & Marketing',
    description: 'Cost Per Mille (per 1,000 ad impressions).',
    formulaText: 'CPM = (Total Cost / Impressions) × 1000',
    kind: 'formula',
    fields: [
      { key: 'cost', label: 'Total Campaign Cost ($)', type: 'number', defaultValue: '1250' },
      { key: 'impressions', label: 'Total Impressions', type: 'number', defaultValue: '250000' },
    ],
    compute: (v) => {
      const cost = num(v.cost);
      const imp = num(v.impressions);
      if ([cost, imp].some(Number.isNaN) || imp <= 0 || cost < 0) {
        return errResult('CPM = (Cost / Impressions) × 1000', 'Impressions must be > 0.');
      }
      const cpm = (cost / imp) * 1000;
      return {
        primaryLabel: 'Cost per 1,000 Impressions (CPM)',
        primaryValue: fmtMoney(cpm),
        copyValue: cpm.toFixed(2),
        formula: `(${fmtMoney(cost)} ÷ ${fmtNum(imp, 0)}) × 1000 = ${fmtMoney(cpm)}`,
        metrics: [
          { label: 'Cost per Single Impression', value: `$${fmtNum(cost / imp, 6)}` },
          { label: 'Impressions per $1', value: cost > 0 ? fmtNum(imp / cost, 1) : '∞' },
        ],
      };
    },
  },
  {
    slug: 'cpc-calculator',
    title: 'CPC Calculator',
    category: 'Business & Marketing',
    description: 'Cost Per Click from total ad spend and total clicks.',
    formulaText: 'CPC = Total Cost / Total Clicks',
    kind: 'formula',
    fields: [
      { key: 'cost', label: 'Total Ad Cost ($)', type: 'number', defaultValue: '640' },
      { key: 'clicks', label: 'Total Clicks', type: 'number', defaultValue: '800' },
    ],
    compute: (v) => {
      const cost = num(v.cost);
      const clicks = num(v.clicks);
      if ([cost, clicks].some(Number.isNaN) || clicks <= 0 || cost < 0) {
        return errResult('CPC = Cost / Clicks', 'Clicks must be > 0.');
      }
      const cpc = cost / clicks;
      return {
        primaryLabel: 'Cost Per Click (CPC)',
        primaryValue: fmtMoney(cpc),
        copyValue: cpc.toFixed(2),
        formula: `${fmtMoney(cost)} ÷ ${fmtNum(clicks, 0)} = ${fmtMoney(cpc)}`,
        metrics: [
          { label: 'Clicks per $100 Spend', value: cpc > 0 ? fmtNum(100 / cpc, 1) : '∞' },
          { label: 'Spend for 1,000 Clicks', value: fmtMoney(cpc * 1000) },
        ],
      };
    },
  },

  // ======================== DISPLAY & MEDIA ========================
  {
    slug: 'aspect-ratio',
    title: 'Aspect Ratio Calculator',
    category: 'Display & Media',
    description: 'Simplify width × height aspect ratio and compute scaled target dimensions.',
    formulaText: 'Ratio = (W / gcd) : (H / gcd)',
    kind: 'formula',
    fields: [
      { key: 'width', label: 'Width (px)', type: 'number', defaultValue: '1920', min: '1' },
      { key: 'height', label: 'Height (px)', type: 'number', defaultValue: '1080', min: '1' },
      { key: 'targetWidth', label: 'Target Width (optional scale)', type: 'number', defaultValue: '1280', min: '1' },
    ],
    compute: (v) => {
      const w = num(v.width);
      const h = num(v.height);
      const tw = num(v.targetWidth, w);
      if ([w, h].some(Number.isNaN) || w <= 0 || h <= 0) {
        return errResult('W : H', 'Width and height must be positive numbers.');
      }
      const g = Number(gcdBig(BigInt(Math.round(w)), BigInt(Math.round(h))));
      const rw = Math.round(w) / g;
      const rh = Math.round(h) / g;
      const scaledH = (tw * h) / w;
      return {
        primaryLabel: 'Simplified Aspect Ratio',
        primaryValue: `${rw}:${rh}`,
        copyValue: `${rw}:${rh}`,
        formula: `${w} × ${h} → ${rw}:${rh} (decimal ${fmtNum(w / h, 4)}:1)`,
        metrics: [
          { label: 'Decimal Ratio (W / H)', value: fmtNum(w / h, 4) },
          { label: 'Orientation', value: w > h ? 'Landscape' : w < h ? 'Portrait' : 'Square' },
          { label: `Height at ${fmtNum(tw, 0)}px width`, value: `${fmtNum(scaledH, 1)} px` },
          { label: 'Total Megapixels', value: `${fmtNum((w * h) / 1e6, 2)} MP` },
        ],
      };
    },
  },
  {
    slug: 'dpi-calculator',
    title: 'DPI / PPI Calculator',
    category: 'Display & Media',
    description: 'Compute display pixel density (PPI), pixel pitch in mm, and total megapixels.',
    formulaText: 'PPI = √(W² + H²) / Diagonal',
    kind: 'formula',
    fields: [
      { key: 'width', label: 'Horizontal Resolution (px)', type: 'number', defaultValue: '2560', min: '1' },
      { key: 'height', label: 'Vertical Resolution (px)', type: 'number', defaultValue: '1440', min: '1' },
      { key: 'diag', label: 'Screen Diagonal (inches)', type: 'number', defaultValue: '27', step: '0.1', min: '0.1' },
    ],
    compute: (v) => {
      const w = num(v.width);
      const h = num(v.height);
      const d = num(v.diag);
      if ([w, h, d].some(Number.isNaN) || w <= 0 || h <= 0 || d <= 0) {
        return errResult('PPI = √(W² + H²) / d', 'All inputs must be positive.');
      }
      const diagPx = Math.hypot(w, h);
      const ppi = diagPx / d;
      const pitchMm = 25.4 / ppi;
      const aspect = w / h;
      const heightIn = d / Math.sqrt(aspect * aspect + 1);
      const widthIn = heightIn * aspect;
      return {
        primaryLabel: 'Pixel Density',
        primaryValue: `${fmtNum(ppi, 2)} PPI`,
        copyValue: ppi.toFixed(2),
        formula: `√(${w}² + ${h}²) ÷ ${d}" = ${fmtNum(ppi, 2)} PPI`,
        metrics: [
          { label: 'Pixel Pitch', value: `${fmtNum(pitchMm, 4)} mm` },
          { label: 'Physical Size', value: `${fmtNum(widthIn, 2)}" × ${fmtNum(heightIn, 2)}"` },
          { label: 'Total Pixels', value: `${fmtNum(w * h, 0)} (${fmtNum((w * h) / 1e6, 2)} MP)` },
          { label: 'Retina Viewing Distance (~)', value: `${fmtNum(3438 / ppi, 1)} inches` },
        ],
      };
    },
  },
  {
    slug: 'resolution-calculator',
    title: 'Resolution Calculator',
    category: 'Display & Media',
    description: 'Scale display or canvas dimensions by percentage and inspect total pixel count.',
    formulaText: 'Scaled = (W × Scale%) × (H × Scale%)',
    kind: 'formula',
    fields: [
      { key: 'width', label: 'Base Width (px)', type: 'number', defaultValue: '1920', min: '1' },
      { key: 'height', label: 'Base Height (px)', type: 'number', defaultValue: '1080', min: '1' },
      { key: 'scale', label: 'Scale Factor (%)', type: 'number', defaultValue: '200', min: '1', step: '5' },
    ],
    compute: (v) => {
      const w = num(v.width);
      const h = num(v.height);
      const s = num(v.scale);
      if ([w, h, s].some(Number.isNaN) || w <= 0 || h <= 0 || s <= 0) {
        return errResult('Scaled = (W × s) × (H × s)', 'Width, height, and scale must be > 0.');
      }
      const sw = Math.round((w * s) / 100);
      const sh = Math.round((h * s) / 100);
      const px = sw * sh;
      const g = Number(gcdBig(BigInt(sw), BigInt(sh)));
      return {
        primaryLabel: 'Scaled Resolution',
        primaryValue: `${sw} × ${sh}`,
        copyValue: `${sw}x${sh}`,
        formula: `${w}×${h} at ${s}% → ${sw}×${sh} (${fmtNum(px / 1e6, 2)} MP)`,
        metrics: [
          { label: 'Total Pixels', value: fmtNum(px, 0) },
          { label: 'Megapixels', value: `${fmtNum(px / 1e6, 2)} MP` },
          { label: 'Aspect Ratio', value: `${sw / g}:${sh / g}` },
          { label: 'Uncompressed RGBA Memory', value: `${fmtNum((px * 4) / (1024 * 1024), 2)} MiB` },
        ],
      };
    },
  },

  // ======================== SPECIAL INTERACTIVE CALCULATORS ========================
  {
    slug: 'scientific-calculator',
    title: 'Scientific Calculator',
    category: 'Math & Algebra',
    description: 'Safe expression evaluator with trig, logarithms, factorials, Deg/Rad, and memory.',
    formulaText: 'Supports + - * / ^ % !, sin cos tan log ln sqrt cbrt abs pi e ans',
    kind: 'special',
  },
  {
    slug: 'number-base-converter',
    title: 'Number Base Converter',
    category: 'Converters & Words',
    description: 'Convert arbitrary-size integers across Binary, Octal, Decimal, Hex, and Base 2–36.',
    formulaText: 'BigInt positional radix conversion (Base 2 – 36)',
    kind: 'special',
  },
  {
    slug: 'roman-numerals',
    title: 'Roman Numerals Converter',
    category: 'Converters & Words',
    description: 'Bidirectional conversion between Arabic integers (1–3999) and Roman numerals.',
    formulaText: 'I=1, V=5, X=10, L=50, C=100, D=500, M=1000',
    kind: 'special',
  },
  {
    slug: 'number-to-words',
    title: 'Number to Words',
    category: 'Converters & Words',
    description: 'Spell out integers and decimals in English cardinal and ordinal words.',
    formulaText: 'Short-scale English number naming (up to decillions)',
    kind: 'special',
  },
  {
    slug: 'amount-in-words',
    title: 'Amount in Words (Cheque Writer)',
    category: 'Converters & Words',
    description: 'Format monetary amounts in formal cheque wording across major currencies.',
    formulaText: 'Formal currency + fractional subunit phrasing',
    kind: 'special',
  },
  {
    slug: 'fraction-calculator',
    title: 'Fraction Calculator',
    category: 'Math & Algebra',
    description: 'Add, subtract, multiply, and divide two fractions with reduced and mixed output.',
    formulaText: 'Reduced using GCD(numerator, denominator)',
    kind: 'special',
  },
  {
    slug: 'quadratic-solver',
    title: 'Quadratic Equation Solver',
    category: 'Math & Algebra',
    description: 'Solve ax² + bx + c = 0 for real or complex roots, discriminant, and vertex.',
    formulaText: 'x = (-b ± √(b² − 4ac)) / 2a',
    kind: 'special',
  },
  {
    slug: 'age-calculator',
    title: 'Age Calculator',
    category: 'Everyday & Health',
    description: 'Exact chronological age in years, months, and days plus next birthday countdown.',
    formulaText: 'Calendar-accurate Y/M/D difference',
    kind: 'special',
  },
  {
    slug: 'bmi-calculator',
    title: 'BMI Calculator',
    category: 'Everyday & Health',
    description: 'Body Mass Index in Metric or Imperial units with WHO classification and healthy range.',
    formulaText: 'BMI = weight(kg) / height(m)²',
    kind: 'special',
  },
  {
    slug: 'calorie-calculator',
    title: 'Calorie Calculator (TDEE)',
    category: 'Everyday & Health',
    description: 'Mifflin-St Jeor BMR, Total Daily Energy Expenditure, and goal calorie targets.',
    formulaText: 'BMR = 10×kg + 6.25×cm − 5×age + s (s = +5 male, −161 female)',
    kind: 'special',
  },
  {
    slug: 'prime-checker',
    title: 'Prime Checker & Factorizer',
    category: 'Math & Algebra',
    description: 'Test primality, compute prime factorization, divisor count, and nearest primes.',
    formulaText: 'Trial division up to √n',
    kind: 'special',
  },
];

export const CALCULATOR_DEFINITIONS: Record<string, CalculatorDefinition> = Object.fromEntries(
  DEF_LIST.map((def) => [def.slug, def])
);

export const CALCULATOR_LIST: CalculatorDefinition[] = DEF_LIST;
