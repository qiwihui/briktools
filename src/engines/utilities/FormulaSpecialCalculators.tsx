import React, { useEffect, useMemo, useState } from 'react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  CopyButton,
} from '../../components/ui';

// ============================================================================
// Safe Recursive-Descent Math Expression Parser (no eval / no Function)
// ============================================================================

type Token =
  | { type: 'num'; value: number }
  | { type: 'id'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeMath(input: string): Token[] {
  const s = input.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi');
  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let seenDot = false;
      while (i < s.length && (/[0-9]/.test(s[i]) || (s[i] === '.' && !seenDot))) {
        if (s[i] === '.') seenDot = true;
        numStr += s[i++];
      }
      if (i < s.length && (s[i] === 'e' || s[i] === 'E')) {
        const expMatch = /^[eE][+-]?\d+/.exec(s.slice(i));
        if (expMatch) {
          numStr += expMatch[0];
          i += expMatch[0].length;
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: 'num', value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) id += s[i++];
      tokens.push({ type: 'id', value: id.toLowerCase() });
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if ('+-*/^%!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }
  return tokens;
}

function intFactorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) {
    throw new Error('Factorial requires a non-negative integer');
  }
  if (n > 170) throw new Error('Factorial overflow (> 170!)');
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function evaluateMathExpression(
  expr: string,
  opts: { degMode: boolean; ans: number }
): number {
  const tokens = tokenizeMath(expr);
  if (tokens.length === 0) throw new Error('Empty expression');
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  const toRad = (x: number) => (opts.degMode ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (opts.degMode ? (x * 180) / Math.PI : x);

  const FN_MAP: Record<string, (x: number) => number> = {
    sin: (x) => Math.sin(toRad(x)),
    cos: (x) => Math.cos(toRad(x)),
    tan: (x) => Math.tan(toRad(x)),
    asin: (x) => fromRad(Math.asin(x)),
    acos: (x) => fromRad(Math.acos(x)),
    atan: (x) => fromRad(Math.atan(x)),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    log: Math.log10,
    log10: Math.log10,
    ln: Math.log,
    log2: Math.log2,
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    exp: Math.exp,
  };

  function parseExpr(): number {
    let left = parseTerm();
    while (true) {
      const t = peek();
      if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const right = parseTerm();
        left = t.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function isImplicitMulStart(t: Token | undefined): boolean {
    return t?.type === 'lparen' || t?.type === 'id' || t?.type === 'num';
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (t?.type === 'op' && (t.value === '*' || t.value === '/' || t.value === '%')) {
        consume();
        const right = parseUnary();
        if (t.value === '*') left *= right;
        else if (t.value === '/') {
          if (right === 0) throw new Error('Division by zero');
          left /= right;
        } else {
          if (right === 0) throw new Error('Modulo by zero');
          left %= right;
        }
      } else if (isImplicitMulStart(t)) {
        left *= parseUnary();
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const t = peek();
    if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseUnary();
      return t.value === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    const t = peek();
    if (t?.type === 'op' && t.value === '^') {
      consume();
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '!') {
      consume();
      val = intFactorial(val);
    }
    return val;
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.type === 'num') {
      consume();
      return t.value;
    }
    if (t.type === 'lparen') {
      consume();
      const inner = parseExpr();
      const close = peek();
      if (close?.type !== 'rparen') throw new Error('Missing closing parenthesis ")"');
      consume();
      return inner;
    }
    if (t.type === 'id') {
      consume();
      if (t.value === 'pi') return Math.PI;
      if (t.value === 'e') return Math.E;
      if (t.value === 'ans') return opts.ans;
      const fn = FN_MAP[t.value];
      if (!fn) throw new Error(`Unknown identifier "${t.value}"`);
      if (peek()?.type !== 'lparen') {
        throw new Error(`Function "${t.value}" requires parentheses, e.g. ${t.value}(...)`);
      }
      consume();
      const arg = parseExpr();
      if (peek()?.type !== 'rparen') throw new Error(`Missing ")" after ${t.value}(...)`);
      consume();
      const out = fn(arg);
      if (!Number.isFinite(out)) throw new Error(`Math domain error in ${t.value}()`);
      return out;
    }
    throw new Error('Unexpected token in expression');
  }

  const result = parseExpr();
  if (pos < tokens.length) throw new Error('Unexpected trailing tokens');
  if (!Number.isFinite(result)) throw new Error('Result is undefined or infinite');
  return result;
}

export const ScientificCalculatorUI: React.FC<{ onStatus?: (s: string) => void }> = ({
  onStatus,
}) => {
  const [expr, setExpr] = useState('sin(30) + sqrt(144) * 2');
  const [degMode, setDegMode] = useState(true);
  const [ans, setAns] = useState(0);
  const [memory, setMemory] = useState(0);
  const [history, setHistory] = useState<{ expr: string; result: string }[]>([]);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState('24.5');

  const evaluateNow = (customExpr?: string) => {
    const target = (customExpr ?? expr).trim();
    if (!target) return;
    try {
      const val = evaluateMathExpression(target, { degMode, ans });
      const formatted = String(Number(val.toPrecision(12)));
      setAns(val);
      setLastResult(formatted);
      setError('');
      setHistory((prev) => [{ expr: target, result: formatted }, ...prev.slice(0, 14)]);
      onStatus?.(`${target} = ${formatted}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid expression');
    }
  };

  const appendToken = (tok: string) => {
    setError('');
    setExpr((prev) => prev + tok);
  };

  const keys: { label: string; insert?: string; action?: () => void; accent?: boolean }[] = [
    { label: 'sin', insert: 'sin(' },
    { label: 'cos', insert: 'cos(' },
    { label: 'tan', insert: 'tan(' },
    { label: 'log', insert: 'log(' },
    { label: 'ln', insert: 'ln(' },
    { label: 'asin', insert: 'asin(' },
    { label: 'acos', insert: 'acos(' },
    { label: 'atan', insert: 'atan(' },
    { label: '√', insert: 'sqrt(' },
    { label: 'x²', insert: '^2' },
    { label: '(', insert: '(' },
    { label: ')', insert: ')' },
    { label: '^', insert: '^' },
    { label: 'n!', insert: '!' },
    { label: '%', insert: '%' },
    { label: '7', insert: '7' },
    { label: '8', insert: '8' },
    { label: '9', insert: '9' },
    { label: '÷', insert: '/' },
    { label: 'π', insert: 'pi' },
    { label: '4', insert: '4' },
    { label: '5', insert: '5' },
    { label: '6', insert: '6' },
    { label: '×', insert: '*' },
    { label: 'e', insert: 'e' },
    { label: '1', insert: '1' },
    { label: '2', insert: '2' },
    { label: '3', insert: '3' },
    { label: '−', insert: '-' },
    { label: 'ANS', insert: 'ans' },
    { label: '0', insert: '0' },
    { label: '.', insert: '.' },
    { label: '⌫', action: () => setExpr((p) => p.slice(0, -1)) },
    { label: '+', insert: '+' },
    { label: '=', action: () => evaluateNow(), accent: true },
  ];

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <BrutalButton
              type="button"
              size="sm"
              variant={degMode ? 'primary' : 'default'}
              onClick={() => setDegMode(true)}
            >
              DEG
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              variant={!degMode ? 'primary' : 'default'}
              onClick={() => setDegMode(false)}
            >
              RAD
            </BrutalButton>
            <span className="ml-2 font-mono text-xs text-[var(--ink-3)]">
              MEM: {memory}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <BrutalButton type="button" size="sm" onClick={() => setMemory(0)}>
              MC
            </BrutalButton>
            <BrutalButton type="button" size="sm" onClick={() => appendToken(String(memory))}>
              MR
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              onClick={() => setMemory((m) => m + (Number(lastResult) || 0))}
            >
              M+
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              onClick={() => setMemory((m) => m - (Number(lastResult) || 0))}
            >
              M-
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              onClick={() => {
                setExpr('');
                setError('');
              }}
            >
              Clear
            </BrutalButton>
          </div>
        </div>

        <input
          type="text"
          value={expr}
          onChange={(e) => {
            setExpr(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') evaluateNow();
          }}
          placeholder="Type math expression e.g. 2 * sin(45) + sqrt(9)"
          className="brutal-input w-full font-mono text-lg font-bold"
        />

        {error ? (
          <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] px-3 py-2 font-mono text-xs text-[var(--danger)]">
            {error}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] px-4 py-3">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Result</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">
                {lastResult}
              </div>
            </div>
            <CopyButton text={lastResult} label="Copy" variant="primary" />
          </div>
        )}

        <div className="grid grid-cols-5 gap-2">
          {keys.map((k) => (
            <BrutalButton
              key={k.label}
              type="button"
              variant={k.accent ? 'accent' : 'default'}
              onClick={() => (k.action ? k.action() : appendToken(k.insert ?? ''))}
              className="font-mono text-sm font-bold py-2.5"
            >
              {k.label}
            </BrutalButton>
          ))}
        </div>
      </div>

      {history.length > 0 && (
        <div className="brutal-card p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">History</span>
            <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setHistory([])}>
              Clear
            </BrutalButton>
          </div>
          <div className="space-y-1 max-h-48 overflow-auto">
            {history.map((h, i) => (
              <button
                key={`${h.expr}-${i}`}
                type="button"
                onClick={() => setExpr(h.expr)}
                className="flex w-full cursor-pointer items-center justify-between rounded border border-[var(--line-soft)] bg-[var(--field)] px-3 py-1.5 font-mono text-xs hover:border-[var(--ink)]"
              >
                <span className="truncate text-[var(--ink-2)]">{h.expr}</span>
                <span className="ml-3 shrink-0 font-bold text-[var(--ink)]">= {h.result}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Number Base Converter (BigInt Base 2..36)
// ============================================================================

const RADIX_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

function parseBigIntRadix(raw: string, radix: number): bigint | null {
  const cleaned = raw.trim().toLowerCase().replace(/^0x/, '').replace(/^0b/, '').replace(/^0o/, '').replace(/[\s_]/g, '');
  if (!cleaned) return null;
  let neg = false;
  let body = cleaned;
  if (body.startsWith('-')) {
    neg = true;
    body = body.slice(1);
  } else if (body.startsWith('+')) {
    body = body.slice(1);
  }
  if (!body) return null;
  const rBig = BigInt(radix);
  let acc = 0n;
  for (const ch of body) {
    const idx = RADIX_DIGITS.indexOf(ch);
    if (idx < 0 || idx >= radix) return null;
    acc = acc * rBig + BigInt(idx);
  }
  return neg ? -acc : acc;
}

export const NumberBaseConverterUI: React.FC<{ onStatus?: (s: string) => void }> = ({
  onStatus,
}) => {
  const [value, setValue] = useState('255');
  const [fromBase, setFromBase] = useState(10);
  const [customToBase, setCustomToBase] = useState(36);

  const parsed = useMemo(() => parseBigIntRadix(value, fromBase), [value, fromBase]);

  const outputs = useMemo(() => {
    if (parsed === null) return null;
    const bin = parsed.toString(2);
    const oct = parsed.toString(8);
    const dec = parsed.toString(10);
    const hex = parsed.toString(16).toUpperCase();
    const custom = parsed.toString(customToBase).toUpperCase();
    const absBits = (parsed < 0n ? -parsed : parsed).toString(2).length;
    return { bin, oct, dec, hex, custom, absBits };
  }, [parsed, customToBase]);

  useEffect(() => {
    if (outputs) {
      onStatus?.(`Base ${fromBase} → Dec ${outputs.dec} · Hex 0x${outputs.hex}`);
    }
  }, [outputs, fromBase, onStatus]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <BrutalInput
              label={`Input Number (Base ${fromBase})`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="font-mono text-base font-bold"
              placeholder="Enter integer..."
            />
          </div>
          <div className="sm:col-span-3">
            <BrutalSelect
              label="Source Base"
              value={String(fromBase)}
              onChange={(e) => setFromBase(Number(e.target.value))}
            >
              <option value="2">Binary (2)</option>
              <option value="8">Octal (8)</option>
              <option value="10">Decimal (10)</option>
              <option value="16">Hexadecimal (16)</option>
              {Array.from({ length: 35 }, (_, i) => i + 2)
                .filter((b) => ![2, 8, 10, 16].includes(b))
                .map((b) => (
                  <option key={b} value={String(b)}>
                    Base {b}
                  </option>
                ))}
            </BrutalSelect>
          </div>
          <div className="sm:col-span-3">
            <BrutalSelect
              label="Custom Target Base"
              value={String(customToBase)}
              onChange={(e) => setCustomToBase(Number(e.target.value))}
            >
              {Array.from({ length: 35 }, (_, i) => i + 2).map((b) => (
                <option key={b} value={String(b)}>
                  Base {b}
                </option>
              ))}
            </BrutalSelect>
          </div>
        </div>

        {!outputs ? (
          <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
            Invalid digits for base {fromBase}. Allowed characters: 0–{RADIX_DIGITS[fromBase - 1].toUpperCase()}.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { label: 'Binary (Base 2)', val: outputs.bin, prefix: '0b' },
              { label: 'Octal (Base 8)', val: outputs.oct, prefix: '0o' },
              { label: 'Decimal (Base 10)', val: outputs.dec, prefix: '' },
              { label: 'Hexadecimal (Base 16)', val: outputs.hex, prefix: '0x' },
              { label: `Custom (Base ${customToBase})`, val: outputs.custom, prefix: '' },
              { label: 'Bit Width (unsigned min)', val: `${outputs.absBits} bits (${Math.ceil(outputs.absBits / 8)} bytes)`, prefix: '' },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-3"
              >
                <div className="min-w-0">
                  <div className="mono-label text-[var(--ink-3)]">{item.label}</div>
                  <div className="mt-1 break-all font-mono text-sm font-bold text-[var(--ink)]">
                    {item.prefix}
                    {item.val}
                  </div>
                </div>
                <CopyButton text={item.val} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// Roman Numerals (Bidirectional)
// ============================================================================

const ROMAN_PAIRS: [number, string][] = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

function toRoman(n: number): { roman: string; breakdown: string[] } {
  let rem = n;
  let out = '';
  const breakdown: string[] = [];
  for (const [val, sym] of ROMAN_PAIRS) {
    let count = 0;
    while (rem >= val) {
      out += sym;
      rem -= val;
      count++;
    }
    if (count > 0) breakdown.push(`${sym.repeat(count)} (${val * count})`);
  }
  return { roman: out, breakdown };
}

function fromRoman(str: string): number | null {
  const s = str.trim().toUpperCase();
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) || s.length === 0) {
    return null;
  }
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = map[s[i]];
    const next = map[s[i + 1]] ?? 0;
    total += cur < next ? -cur : cur;
  }
  return total;
}

export const RomanNumeralsUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [arabic, setArabic] = useState('2026');
  const [roman, setRoman] = useState('MMXXVI');
  const [error, setError] = useState('');

  const handleArabicChange = (val: string) => {
    setArabic(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setRoman('');
      setError('');
      return;
    }
    if (!/^\d+$/.test(trimmed)) {
      setError('Enter an integer from 1 to 3999.');
      return;
    }
    const n = Number(trimmed);
    if (n < 1 || n > 3999) {
      setError('Standard Roman numerals support 1 to 3999.');
      return;
    }
    const res = toRoman(n);
    setRoman(res.roman);
    setError('');
    onStatus?.(`${n} = ${res.roman}`);
  };

  const handleRomanChange = (val: string) => {
    const upper = val.toUpperCase();
    setRoman(upper);
    if (!upper.trim()) {
      setArabic('');
      setError('');
      return;
    }
    const parsed = fromRoman(upper);
    if (parsed === null) {
      setError('Invalid canonical Roman numeral (valid symbols: I, V, X, L, C, D, M).');
      return;
    }
    setArabic(String(parsed));
    setError('');
    onStatus?.(`${upper} = ${parsed}`);
  };

  const breakdown = useMemo(() => {
    const n = Number(arabic);
    if (!Number.isInteger(n) || n < 1 || n > 3999) return [];
    return toRoman(n).breakdown;
  }, [arabic]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <BrutalInput
            label="Arabic Integer (1 – 3999)"
            value={arabic}
            onChange={(e) => handleArabicChange(e.target.value)}
            className="font-mono text-xl font-black"
          />
          <CopyButton text={arabic} label="Copy Number" />
        </div>
        <div className="space-y-2">
          <BrutalInput
            label="Roman Numeral"
            value={roman}
            onChange={(e) => handleRomanChange(e.target.value)}
            className="font-mono text-xl font-black uppercase"
          />
          <CopyButton text={roman} label="Copy Roman" variant="primary" />
        </div>
      </div>

      {error ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {error}
        </div>
      ) : breakdown.length > 0 ? (
        <div className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-3">
          <div className="mono-label text-[var(--ink-3)]">Symbol Breakdown</div>
          <div className="mt-1 font-mono text-sm font-bold text-[var(--ink)]">
            {breakdown.join(' + ')} = {arabic}
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ============================================================================
// Number to Words & Amount in Words
// ============================================================================

const ONES = [
  '', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = [
  '', 'thousand', 'million', 'billion', 'trillion', 'quadrillion',
  'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion',
];

function chunkToWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} hundred`);
  if (rem > 0) {
    if (rem < 20) parts.push(ONES[rem]);
    else {
      const t = Math.floor(rem / 10);
      const o = rem % 10;
      parts.push(o > 0 ? `${TENS[t]}-${ONES[o]}` : TENS[t]);
    }
  }
  return parts.join(' ');
}

function intStringToWords(digits: string): string {
  const clean = digits.replace(/^0+/, '') || '0';
  if (clean === '0') return 'zero';
  const chunks: number[] = [];
  for (let i = clean.length; i > 0; i -= 3) {
    chunks.push(Number(clean.slice(Math.max(0, i - 3), i)));
  }
  if (chunks.length > SCALES.length) {
    return 'number too large';
  }
  const parts: string[] = [];
  for (let i = chunks.length - 1; i >= 0; i--) {
    if (chunks[i] === 0) continue;
    const w = chunkToWords(chunks[i]);
    parts.push(SCALES[i] ? `${w} ${SCALES[i]}` : w);
  }
  return parts.join(' ');
}

function toTitleCaseWords(s: string): string {
  return s.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

export const NumberToWordsUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [input, setInput] = useState('1234567.89');
  const [caseMode, setCaseMode] = useState<'lower' | 'title' | 'upper'>('title');

  const result = useMemo(() => {
    const trimmed = input.trim().replace(/,/g, '');
    if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return null;
    const neg = trimmed.startsWith('-');
    const unsigned = trimmed.replace(/^[+-]/, '');
    const [intPart, decPart] = unsigned.split('.');
    let words = intStringToWords(intPart);
    if (decPart) {
      const decWords = decPart
        .split('')
        .map((d) => (d === '0' ? 'zero' : ONES[Number(d)]))
        .join(' ');
      words = `${words} point ${decWords}`;
    }
    if (neg && words !== 'zero') words = `minus ${words}`;
    const formatted =
      caseMode === 'title'
        ? toTitleCaseWords(words)
        : caseMode === 'upper'
        ? words.toUpperCase()
        : words;
    return { formatted, digits: intPart.length };
  }, [input, caseMode]);

  useEffect(() => {
    if (result) onStatus?.(result.formatted);
  }, [result, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-8">
          <BrutalInput
            label="Number (integers or decimals)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="font-mono text-base font-bold"
          />
        </div>
        <div className="sm:col-span-4">
          <BrutalSelect
            label="Letter Case"
            value={caseMode}
            onChange={(e) => setCaseMode(e.target.value as 'lower' | 'title' | 'upper')}
          >
            <option value="title">Title Case</option>
            <option value="lower">lowercase</option>
            <option value="upper">UPPERCASE</option>
          </BrutalSelect>
        </div>
      </div>

      {!result ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          Enter a valid integer or decimal number.
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="mono-label text-[var(--ink-3)]">
              English Words ({result.digits} integer digits)
            </span>
            <CopyButton text={result.formatted} variant="primary" />
          </div>
          <div className="text-lg font-bold leading-relaxed text-[var(--ink)]">
            {result.formatted}
          </div>
        </div>
      )}
    </div>
  );
};

const CURRENCIES: Record<string, { major: [string, string]; minor: [string, string]; decimals: number }> = {
  USD: { major: ['Dollar', 'Dollars'], minor: ['Cent', 'Cents'], decimals: 2 },
  EUR: { major: ['Euro', 'Euros'], minor: ['Cent', 'Cents'], decimals: 2 },
  GBP: { major: ['Pound', 'Pounds'], minor: ['Penny', 'Pence'], decimals: 2 },
  INR: { major: ['Rupee', 'Rupees'], minor: ['Paise', 'Paise'], decimals: 2 },
  CAD: { major: ['Canadian Dollar', 'Canadian Dollars'], minor: ['Cent', 'Cents'], decimals: 2 },
  AUD: { major: ['Australian Dollar', 'Australian Dollars'], minor: ['Cent', 'Cents'], decimals: 2 },
  JPY: { major: ['Yen', 'Yen'], minor: ['Sen', 'Sen'], decimals: 0 },
};

export const AmountInWordsUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [amount, setAmount] = useState('12450.75');
  const [currency, setCurrency] = useState('USD');
  const [chequeStyle, setChequeStyle] = useState<'cheque' | 'standard'>('cheque');

  const result = useMemo(() => {
    const clean = amount.trim().replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(clean)) return null;
    const cfg = CURRENCIES[currency] ?? CURRENCIES.USD;
    const [intRaw, fracRaw = ''] = clean.split('.');
    const majorWords = toTitleCaseWords(intStringToWords(intRaw));
    const majorUnit = intRaw === '1' ? cfg.major[0] : cfg.major[1];

    let text = `${majorWords} ${majorUnit}`;
    if (cfg.decimals > 0) {
      const paddedFrac = (fracRaw + '00').slice(0, cfg.decimals);
      const minorNum = Number(paddedFrac);
      if (minorNum > 0) {
        const minorWords = toTitleCaseWords(intStringToWords(String(minorNum)));
        const minorUnit = minorNum === 1 ? cfg.minor[0] : cfg.minor[1];
        text += ` and ${minorWords} ${minorUnit}`;
      }
    }
    return chequeStyle === 'cheque' ? `${text} Only` : text;
  }, [amount, currency, chequeStyle]);

  useEffect(() => {
    if (result) onStatus?.(result);
  }, [result, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-12">
        <div className="sm:col-span-5">
          <BrutalInput
            label="Monetary Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="font-mono text-base font-bold"
          />
        </div>
        <div className="sm:col-span-4">
          <BrutalSelect
            label="Currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {Object.keys(CURRENCIES).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </BrutalSelect>
        </div>
        <div className="sm:col-span-3">
          <BrutalSelect
            label="Format"
            value={chequeStyle}
            onChange={(e) => setChequeStyle(e.target.value as 'cheque' | 'standard')}
          >
            <option value="cheque">Cheque (... Only)</option>
            <option value="standard">Standard</option>
          </BrutalSelect>
        </div>
      </div>

      {!result ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          Enter a valid non-negative monetary amount.
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="mono-label text-[var(--ink-3)]">Cheque / Legal Amount</span>
            <CopyButton text={result} variant="primary" />
          </div>
          <div className="text-lg font-extrabold leading-relaxed text-[var(--ink)]">
            {result}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Fraction Calculator
// ============================================================================

function gcdNum(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export const FractionCalculatorUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [n1, setN1] = useState('3');
  const [d1, setD1] = useState('4');
  const [op, setOp] = useState<'+' | '-' | '*' | '/'>('+');
  const [n2, setN2] = useState('2');
  const [d2, setD2] = useState('5');

  const computed = useMemo(() => {
    const num1 = Number(n1);
    const den1 = Number(d1);
    const num2 = Number(n2);
    const den2 = Number(d2);
    if (
      ![num1, den1, num2, den2].every(Number.isInteger) ||
      den1 === 0 ||
      den2 === 0
    ) {
      return { error: 'All inputs must be integers and denominators cannot be 0.' };
    }
    if (op === '/' && num2 === 0) {
      return { error: 'Cannot divide by zero fraction.' };
    }
    let rn = 0;
    let rd = 1;
    if (op === '+') {
      rn = num1 * den2 + num2 * den1;
      rd = den1 * den2;
    } else if (op === '-') {
      rn = num1 * den2 - num2 * den1;
      rd = den1 * den2;
    } else if (op === '*') {
      rn = num1 * num2;
      rd = den1 * den2;
    } else {
      rn = num1 * den2;
      rd = den1 * num2;
    }
    if (rd < 0) {
      rn = -rn;
      rd = -rd;
    }
    const g = gcdNum(rn, rd);
    const sn = rn / g;
    const sd = rd / g;
    const decimal = sn / sd;
    const whole = Math.trunc(sn / sd);
    const remN = Math.abs(sn % sd);
    const mixed =
      sd === 1
        ? String(sn)
        : whole !== 0
        ? `${whole} ${remN}/${sd}`
        : `${sn}/${sd}`;
    const simplified = sd === 1 ? String(sn) : `${sn}/${sd}`;
    return {
      simplified,
      mixed,
      decimal,
      pct: decimal * 100,
      sn,
      sd,
      statusText: `${num1}/${den1} ${op} ${num2}/${den2} = ${simplified}`,
    };
  }, [n1, d1, op, n2, d2]);

  useEffect(() => {
    if (!('error' in computed)) onStatus?.(computed.statusText);
  }, [computed, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-11 sm:items-center">
        <div className="sm:col-span-4 space-y-2 rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-3">
          <BrutalInput label="Numerator 1" type="number" value={n1} onChange={(e) => setN1(e.target.value)} className="font-mono" />
          <div className="border-t-2 border-[var(--ink)]" />
          <BrutalInput label="Denominator 1" type="number" value={d1} onChange={(e) => setD1(e.target.value)} className="font-mono" />
        </div>

        <div className="sm:col-span-3">
          <BrutalSelect
            label="Operation"
            value={op}
            onChange={(e) => setOp(e.target.value as '+' | '-' | '*' | '/')}
            className="text-center font-mono text-lg font-bold"
          >
            <option value="+">+ Add</option>
            <option value="-">− Subtract</option>
            <option value="*">× Multiply</option>
            <option value="/">÷ Divide</option>
          </BrutalSelect>
        </div>

        <div className="sm:col-span-4 space-y-2 rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-3">
          <BrutalInput label="Numerator 2" type="number" value={n2} onChange={(e) => setN2(e.target.value)} className="font-mono" />
          <div className="border-t-2 border-[var(--ink)]" />
          <BrutalInput label="Denominator 2" type="number" value={d2} onChange={(e) => setD2(e.target.value)} className="font-mono" />
        </div>
      </div>

      {'error' in computed ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {computed.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Simplified Result</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">
                {computed.simplified}
              </div>
            </div>
            <CopyButton text={computed.simplified} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Mixed Number</div>
              <div className="font-mono text-sm font-bold">{computed.mixed}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Decimal</div>
              <div className="font-mono text-sm font-bold">{Number(computed.decimal.toPrecision(8))}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Percentage</div>
              <div className="font-mono text-sm font-bold">{Number(computed.pct.toPrecision(6))}%</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Quadratic Solver
// ============================================================================

export const QuadraticSolverUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [aStr, setAStr] = useState('1');
  const [bStr, setBStr] = useState('-5');
  const [cStr, setCStr] = useState('6');

  const solved = useMemo(() => {
    const a = Number(aStr);
    const b = Number(bStr);
    const c = Number(cStr);
    if (![a, b, c].every(Number.isFinite)) {
      return { error: 'Enter valid numeric coefficients a, b, and c.' };
    }
    if (a === 0) {
      if (b === 0) return { error: 'Both a and b cannot be 0 (not an equation in x).' };
      const root = -c / b;
      return {
        kind: 'Linear (a = 0)',
        discriminant: 'N/A',
        x1: String(Number(root.toPrecision(8))),
        x2: '—',
        vertex: 'N/A',
        axis: 'N/A',
        statusText: `Linear root: x = ${Number(root.toPrecision(8))}`,
      };
    }
    const disc = b * b - 4 * a * c;
    const h = -b / (2 * a);
    const k = a * h * h + b * h + c;
    let x1 = '';
    let x2 = '';
    let kind = '';

    if (disc > 0) {
      const sq = Math.sqrt(disc);
      x1 = String(Number(((-b + sq) / (2 * a)).toPrecision(8)));
      x2 = String(Number(((-b - sq) / (2 * a)).toPrecision(8)));
      kind = '2 Distinct Real Roots';
    } else if (disc === 0) {
      x1 = String(Number(h.toPrecision(8)));
      x2 = x1;
      kind = '1 Repeated Real Root';
    } else {
      const real = Number(h.toPrecision(6));
      const imag = Number((Math.sqrt(-disc) / Math.abs(2 * a)).toPrecision(6));
      x1 = `${real} + ${imag}i`;
      x2 = `${real} − ${imag}i`;
      kind = '2 Complex Conjugate Roots';
    }
    return {
      kind,
      discriminant: String(Number(disc.toPrecision(8))),
      x1,
      x2,
      vertex: `(${Number(h.toPrecision(6))}, ${Number(k.toPrecision(6))})`,
      axis: `x = ${Number(h.toPrecision(6))}`,
      statusText: `Δ = ${Number(disc.toPrecision(6))} · x₁ = ${x1}, x₂ = ${x2}`,
    };
  }, [aStr, bStr, cStr]);

  useEffect(() => {
    if (!('error' in solved)) onStatus?.(solved.statusText);
  }, [solved, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <BrutalInput label="a (x² coefficient)" type="number" value={aStr} onChange={(e) => setAStr(e.target.value)} className="font-mono" />
        <BrutalInput label="b (x coefficient)" type="number" value={bStr} onChange={(e) => setBStr(e.target.value)} className="font-mono" />
        <BrutalInput label="c (constant)" type="number" value={cStr} onChange={(e) => setCStr(e.target.value)} className="font-mono" />
      </div>

      {'error' in solved ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {solved.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">{solved.kind}</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">
                x₁ = {solved.x1} {solved.x2 !== '—' ? ` · x₂ = ${solved.x2}` : ''}
              </div>
            </div>
            <CopyButton text={`x1 = ${solved.x1}, x2 = ${solved.x2}`} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Discriminant (Δ)</div>
              <div className="font-mono text-sm font-bold">{solved.discriminant}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Vertex (h, k)</div>
              <div className="font-mono text-sm font-bold">{solved.vertex}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Axis of Symmetry</div>
              <div className="font-mono text-sm font-bold">{solved.axis}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Age Calculator
// ============================================================================

function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const AgeCalculatorUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [dob, setDob] = useState('1995-06-15');
  const [target, setTarget] = useState(() => toLocalISODate(new Date()));

  const stats = useMemo(() => {
    const start = new Date(`${dob}T00:00:00`);
    const end = new Date(`${target}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return { error: 'Select valid birth and target dates.' };
    }
    if (start > end) {
      return { error: 'Birth date must be on or before the target date.' };
    }
    let years = end.getFullYear() - start.getFullYear();
    let months = end.getMonth() - start.getMonth();
    let days = end.getDate() - start.getDate();

    if (days < 0) {
      const prevMonthDays = new Date(end.getFullYear(), end.getMonth(), 0).getDate();
      days += prevMonthDays;
      months -= 1;
    }
    if (months < 0) {
      months += 12;
      years -= 1;
    }

    const totalDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    const totalWeeks = Math.floor(totalDays / 7);
    const totalHours = totalDays * 24;

    let nextBday = new Date(end.getFullYear(), start.getMonth(), start.getDate());
    if (nextBday < end) {
      nextBday = new Date(end.getFullYear() + 1, start.getMonth(), start.getDate());
    }
    const daysToNext = Math.round((nextBday.getTime() - end.getTime()) / 86400000);
    const bornWeekday = start.toLocaleDateString('en-US', { weekday: 'long' });

    const summary = `${years} years, ${months} months, ${days} days`;
    return {
      summary,
      years,
      months,
      days,
      totalDays,
      totalWeeks,
      totalHours,
      daysToNext,
      bornWeekday,
    };
  }, [dob, target]);

  useEffect(() => {
    if (!('error' in stats)) onStatus?.(stats.summary);
  }, [stats, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <BrutalInput label="Date of Birth" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        <BrutalInput label="Age at Date" type="date" value={target} onChange={(e) => setTarget(e.target.value)} />
      </div>

      {'error' in stats ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {stats.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Exact Age</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">
                {stats.summary}
              </div>
            </div>
            <CopyButton text={stats.summary} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Days</div>
              <div className="font-mono text-sm font-bold">{stats.totalDays.toLocaleString()}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Weeks</div>
              <div className="font-mono text-sm font-bold">{stats.totalWeeks.toLocaleString()}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Next Birthday</div>
              <div className="font-mono text-sm font-bold">
                {stats.daysToNext === 0 ? 'Today!' : `In ${stats.daysToNext} days`}
              </div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Born On</div>
              <div className="font-mono text-sm font-bold">{stats.bornWeekday}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// BMI & Calorie (TDEE) Calculators
// ============================================================================

export const BmiCalculatorUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [system, setSystem] = useState<'metric' | 'imperial'>('metric');
  const [weightKg, setWeightKg] = useState('70');
  const [heightCm, setHeightCm] = useState('175');
  const [weightLb, setWeightLb] = useState('154');
  const [heightFt, setHeightFt] = useState('5');
  const [heightIn, setHeightIn] = useState('9');

  const res = useMemo(() => {
    const kg = system === 'metric' ? Number(weightKg) : Number(weightLb) * 0.45359237;
    const m =
      system === 'metric'
        ? Number(heightCm) / 100
        : (Number(heightFt) * 12 + Number(heightIn)) * 0.0254;
    if (!Number.isFinite(kg) || !Number.isFinite(m) || kg <= 0 || m <= 0) {
      return { error: 'Enter valid positive weight and height.' };
    }
    const bmi = kg / (m * m);
    let category = 'Normal weight';
    if (bmi < 18.5) category = 'Underweight';
    else if (bmi < 25) category = 'Normal weight';
    else if (bmi < 30) category = 'Overweight';
    else if (bmi < 35) category = 'Obesity Class I';
    else if (bmi < 40) category = 'Obesity Class II';
    else category = 'Obesity Class III';

    const minHealthyKg = 18.5 * m * m;
    const maxHealthyKg = 24.9 * m * m;
    const healthyStr =
      system === 'metric'
        ? `${minHealthyKg.toFixed(1)} – ${maxHealthyKg.toFixed(1)} kg`
        : `${(minHealthyKg / 0.45359237).toFixed(1)} – ${(maxHealthyKg / 0.45359237).toFixed(1)} lb`;

    return { bmi, category, healthyStr };
  }, [system, weightKg, heightCm, weightLb, heightFt, heightIn]);

  useEffect(() => {
    if (!('error' in res)) onStatus?.(`BMI ${res.bmi.toFixed(1)} (${res.category})`);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <BrutalTabs
        tabs={[
          { id: 'metric', label: 'Metric (kg / cm)' },
          { id: 'imperial', label: 'Imperial (lb / ft+in)' },
        ]}
        active={system}
        onChange={(id) => setSystem(id as 'metric' | 'imperial')}
      />

      {system === 'metric' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <BrutalInput label="Weight (kg)" type="number" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
          <BrutalInput label="Height (cm)" type="number" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <BrutalInput label="Weight (lb)" type="number" value={weightLb} onChange={(e) => setWeightLb(e.target.value)} />
          <BrutalInput label="Height (ft)" type="number" value={heightFt} onChange={(e) => setHeightFt(e.target.value)} />
          <BrutalInput label="Height (in)" type="number" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} />
        </div>
      )}

      {'error' in res ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {res.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Body Mass Index (WHO)</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">
                {res.bmi.toFixed(1)}{' '}
                <span className="text-base font-bold text-[var(--ink-2)]">· {res.category}</span>
              </div>
            </div>
            <CopyButton text={res.bmi.toFixed(1)} variant="primary" />
          </div>
          <div className="text-xs font-semibold text-[var(--ink-2)]">
            Healthy weight range for your height: {res.healthyStr}
          </div>
        </div>
      )}
    </div>
  );
};

export const CalorieCalculatorUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [system, setSystem] = useState<'metric' | 'imperial'>('metric');
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [age, setAge] = useState('30');
  const [weight, setWeight] = useState('72');
  const [height, setHeight] = useState('176');
  const [activity, setActivity] = useState('1.55');

  const res = useMemo(() => {
    const a = Number(age);
    const wKg = system === 'metric' ? Number(weight) : Number(weight) * 0.45359237;
    const hCm = system === 'metric' ? Number(height) : Number(height) * 2.54;
    const act = Number(activity);
    if (![a, wKg, hCm, act].every(Number.isFinite) || a <= 0 || wKg <= 0 || hCm <= 0) {
      return { error: 'Enter valid positive age, weight, and height.' };
    }
    const bmr = 10 * wKg + 6.25 * hCm - 5 * a + (sex === 'male' ? 5 : -161);
    const tdee = bmr * act;
    return {
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      mildLoss: Math.round(tdee - 250),
      loss: Math.round(tdee - 500),
      gain: Math.round(tdee + 350),
      proteinG: Math.round((tdee * 0.3) / 4),
      carbsG: Math.round((tdee * 0.4) / 4),
      fatG: Math.round((tdee * 0.3) / 9),
    };
  }, [system, sex, age, weight, height, activity]);

  useEffect(() => {
    if ('tdee' in res) onStatus?.(`TDEE ${res.tdee} kcal/day (BMR ${res.bmr})`);
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BrutalTabs
          tabs={[
            { id: 'metric', label: 'Metric (kg / cm)' },
            { id: 'imperial', label: 'Imperial (lb / in)' },
          ]}
          active={system}
          onChange={(id) => setSystem(id as 'metric' | 'imperial')}
        />
        <BrutalTabs
          tabs={[
            { id: 'male', label: 'Male' },
            { id: 'female', label: 'Female' },
          ]}
          active={sex}
          onChange={(id) => setSex(id as 'male' | 'female')}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <BrutalInput label="Age (years)" type="number" value={age} onChange={(e) => setAge(e.target.value)} />
        <BrutalInput
          label={system === 'metric' ? 'Weight (kg)' : 'Weight (lb)'}
          type="number"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
        />
        <BrutalInput
          label={system === 'metric' ? 'Height (cm)' : 'Height (inches)'}
          type="number"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
        />
        <BrutalSelect label="Activity Level" value={activity} onChange={(e) => setActivity(e.target.value)}>
          <option value="1.2">Sedentary (1.2×)</option>
          <option value="1.375">Light 1–3d/wk (1.375×)</option>
          <option value="1.55">Moderate 3–5d/wk (1.55×)</option>
          <option value="1.725">Active 6–7d/wk (1.725×)</option>
          <option value="1.9">Athlete / Physical job (1.9×)</option>
        </BrutalSelect>
      </div>

      {'error' in res ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {res.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Maintenance Calories (TDEE)</div>
              <div className="font-mono text-3xl font-black text-[var(--ink)]">
                {res.tdee.toLocaleString()} kcal/day
              </div>
            </div>
            <CopyButton text={`${res.tdee} kcal/day`} variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">BMR (Resting)</div>
              <div className="font-mono text-sm font-bold">{res.bmr} kcal</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Mild Fat Loss</div>
              <div className="font-mono text-sm font-bold">{res.mildLoss} kcal</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Weight Loss (-500)</div>
              <div className="font-mono text-sm font-bold">{res.loss} kcal</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Lean Gain (+350)</div>
              <div className="font-mono text-sm font-bold">{res.gain} kcal</div>
            </div>
          </div>
          <div className="text-xs font-medium text-[var(--ink-2)]">
            Balanced 30/40/30 Macros at TDEE: {res.proteinG}g Protein · {res.carbsG}g Carbs · {res.fatG}g Fat
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Prime Checker & Factorizer
// ============================================================================

function isPrimeSafe(n: number): boolean {
  if (n < 2 || !Number.isInteger(n)) return false;
  if (n === 2 || n === 3) return true;
  if (n % 2 === 0 || n % 3 === 0) return false;
  for (let i = 5; i * i <= n; i += 6) {
    if (n % i === 0 || n % (i + 2) === 0) return false;
  }
  return true;
}

function primeFactorize(n: number): { prime: number; exp: number }[] {
  const factors: { prime: number; exp: number }[] = [];
  let rem = n;
  for (const d of [2, 3]) {
    let exp = 0;
    while (rem % d === 0) {
      rem /= d;
      exp++;
    }
    if (exp > 0) factors.push({ prime: d, exp });
  }
  for (let i = 5; i * i <= rem; i += 6) {
    for (const d of [i, i + 2]) {
      let exp = 0;
      while (rem % d === 0) {
        rem /= d;
        exp++;
      }
      if (exp > 0) factors.push({ prime: d, exp });
    }
  }
  if (rem > 1) factors.push({ prime: rem, exp: 1 });
  return factors;
}

export const PrimeCheckerUI: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [raw, setRaw] = useState('360');

  const res = useMemo(() => {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return { error: 'Enter a positive integer.' };
    const n = Number(trimmed);
    if (!Number.isSafeInteger(n) || n > 1e12) {
      return { error: 'Enter an integer ≤ 1,000,000,000,000 for instant factorization.' };
    }
    const prime = isPrimeSafe(n);
    const factors = n >= 2 ? primeFactorize(n) : [];
    const factorization =
      n < 2
        ? 'N/A'
        : factors.map((f) => (f.exp > 1 ? `${f.prime}^${f.exp}` : String(f.prime))).join(' × ');
    const divisorCount =
      n === 0 ? 0 : n === 1 ? 1 : factors.reduce((acc, f) => acc * (f.exp + 1), 1);

    let prev = n > 2 ? n - 1 : null;
    while (prev !== null && prev >= 2 && !isPrimeSafe(prev)) prev--;
    if (prev !== null && prev < 2) prev = null;

    let next = Math.max(2, n + 1);
    while (!isPrimeSafe(next)) next++;

    return { n, prime, factorization, divisorCount, prev, next };
  }, [raw]);

  useEffect(() => {
    if ('n' in res) {
      onStatus?.(`${res.n} is ${res.prime ? 'PRIME' : 'NOT prime'} (${res.factorization})`);
    }
  }, [res, onStatus]);

  return (
    <div className="brutal-card p-4 space-y-4">
      <BrutalInput
        label="Integer to Check (up to 10¹²)"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        className="font-mono text-lg font-bold"
      />

      {'error' in res ? (
        <div className="rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
          {res.error}
        </div>
      ) : (
        <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Primality Result</div>
              <div className="font-mono text-2xl font-black text-[var(--ink)]">
                {res.n.toLocaleString()} is{' '}
                {res.prime ? 'Prime' : res.n < 2 ? 'Neither Prime nor Composite' : 'Composite'}
              </div>
            </div>
            <CopyButton text={res.factorization} label="Copy Factors" variant="primary" />
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Prime Factorization</div>
              <div className="font-mono text-sm font-bold">{res.factorization}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Total Divisors</div>
              <div className="font-mono text-sm font-bold">{res.divisorCount}</div>
            </div>
            <div className="rounded border border-[var(--line-mid)] bg-[var(--surface)] p-2.5">
              <div className="mono-label text-[var(--ink-3)]">Nearest Primes</div>
              <div className="font-mono text-sm font-bold">
                {res.prev ?? '—'} ← · → {res.next}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
