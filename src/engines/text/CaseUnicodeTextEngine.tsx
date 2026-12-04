import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  BrutalButton,
  BrutalTabs,
  CopyButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type CaseFancyTab = 'case' | 'fancy' | 'plain';

function splitWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
}

function toTitleCase(input: string): string {
  const minor = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'so', 'the', 'to', 'up', 'yet']);
  const words = input.trim().split(/\s+/);
  return words
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (i > 0 && i < words.length - 1 && minor.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function toSentenceCase(input: string): string {
  return input
    .toLowerCase()
    .replace(/(^\s*[a-z]|[.!?]\s+[a-z])/g, (m) => m.toUpperCase());
}

function convertCase(input: string, kind: string): string {
  const words = splitWords(input);
  switch (kind) {
    case 'camel-case':
      return words.map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join('');
    case 'pascal-case':
      return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    case 'snake-case':
      return words.map((w) => w.toLowerCase()).join('_');
    case 'kebab-case':
    case 'slug-generator':
      return input
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    case 'constant-case':
      return words.map((w) => w.toUpperCase()).join('_');
    case 'dot-case':
      return words.map((w) => w.toLowerCase()).join('.');
    case 'path-case':
      return words.map((w) => w.toLowerCase()).join('/');
    case 'lowercase':
      return input.toLowerCase();
    case 'uppercase':
      return input.toUpperCase();
    case 'title-case':
      return toTitleCase(input);
    case 'sentence-case':
      return toSentenceCase(input);
    default:
      return input;
  }
}

// Unicode Mathematical / Stylized character mappers
function mapRanges(
  text: string,
  upperStart: number,
  lowerStart: number,
  digitStart?: number,
  overrides: Record<string, string> = {}
): string {
  return Array.from(text)
    .map((ch) => {
      if (overrides[ch]) return overrides[ch];
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90) return String.fromCodePoint(upperStart + (code - 65));
      if (code >= 97 && code <= 122) return String.fromCodePoint(lowerStart + (code - 97));
      if (digitStart !== undefined && code >= 48 && code <= 57) {
        return String.fromCodePoint(digitStart + (code - 48));
      }
      return ch;
    })
    .join('');
}

const SMALL_CAPS_MAP: Record<string, string> = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
  k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 's', t: 'ᴛ',
  u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

const UPSIDE_DOWN_MAP: Record<string, string> = {
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ',
  k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ',
  u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: 'q', C: 'Ɔ', D: 'p', E: 'Ǝ', F: 'Ⅎ', G: 'פ', H: 'H', I: 'I', J: 'ſ',
  K: 'ʞ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ᴚ', S: 'S', T: '┴',
  U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
  '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ', '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ', '8': '8', '9': '6', '0': '0',
  '.': '˙', ',': "'", '?': '¿', '!': '¡', '(': ')', ')': '(', '[': ']', ']': '[',
};

const SCRIPT_UPPER_OVERRIDES: Record<string, string> = {
  B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ',
  e: 'ℯ', g: 'ℊ', o: 'ℴ',
};

const FANCY_STYLES: { id: string; label: string; transform: (s: string) => string }[] = [
  { id: 'bold', label: 'Bold (Serif)', transform: (s) => mapRanges(s, 0x1d400, 0x1d41a, 0x1d7ce) },
  { id: 'bold-sans', label: 'Bold (Sans)', transform: (s) => mapRanges(s, 0x1d5d4, 0x1d5ee, 0x1d7ec) },
  { id: 'italic', label: 'Italic', transform: (s) => mapRanges(s, 0x1d434, 0x1d44e, undefined, { h: 'ℎ' }) },
  { id: 'bold-italic', label: 'Bold Italic', transform: (s) => mapRanges(s, 0x1d468, 0x1d482) },
  { id: 'cursive', label: 'Cursive / Script', transform: (s) => mapRanges(s, 0x1d49c, 0x1d4b6, undefined, SCRIPT_UPPER_OVERRIDES) },
  { id: 'bold-cursive', label: 'Bold Script', transform: (s) => mapRanges(s, 0x1d4d0, 0x1d4ea) },
  { id: 'fraktur', label: 'Gothic / Fraktur', transform: (s) => mapRanges(s, 0x1d504, 0x1d51e, undefined, { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }) },
  { id: 'monospace', label: 'Monospace', transform: (s) => mapRanges(s, 0x1d670, 0x1d68a, 0x1d7f6) },
  { id: 'bubble', label: 'Bubble / Circled', transform: (s) => mapRanges(s, 0x24b6, 0x24d0, 0x2460, { '0': '⓪' }) },
  { id: 'small-caps', label: 'Small Caps', transform: (s) => Array.from(s.toLowerCase()).map((c) => SMALL_CAPS_MAP[c] || c).join('') },
  { id: 'strikethrough', label: 'Strikethrough', transform: (s) => Array.from(s).map((c) => (c === ' ' ? c : `${c}\u0336`)).join('') },
  { id: 'upside-down', label: 'Upside Down', transform: (s) => Array.from(s).reverse().map((c) => UPSIDE_DOWN_MAP[c] || c).join('') },
];

// Build reverse map for fancy-to-plain-text
const REVERSE_FANCY_MAP: Map<string, string> = (() => {
  const m = new Map<string, string>();
  const sample = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (const style of FANCY_STYLES) {
    if (style.id === 'strikethrough' || style.id === 'upside-down') continue;
    const out = Array.from(style.transform(sample));
    Array.from(sample).forEach((ch, idx) => {
      if (out[idx] && out[idx] !== ch) m.set(out[idx], ch);
    });
  }
  return m;
})();

function fancyToPlain(text: string): string {
  // Strip combining marks (strikethrough/diacritics), map mathematical blocks back via NFKD + custom reverse map
  const stripped = text.replace(/[\u0300-\u036f]/g, '');
  return Array.from(stripped)
    .map((ch) => REVERSE_FANCY_MAP.get(ch) ?? ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''))
    .join('');
}

const CASE_FORMATS = [
  { id: 'camel-case', label: 'camelCase' },
  { id: 'pascal-case', label: 'PascalCase' },
  { id: 'snake-case', label: 'snake_case' },
  { id: 'kebab-case', label: 'kebab-case' },
  { id: 'constant-case', label: 'CONSTANT_CASE' },
  { id: 'dot-case', label: 'dot.case' },
  { id: 'path-case', label: 'path/case' },
  { id: 'slug-generator', label: 'url-slug' },
  { id: 'title-case', label: 'Title Case' },
  { id: 'sentence-case', label: 'Sentence case' },
  { id: 'uppercase', label: 'UPPERCASE' },
  { id: 'lowercase', label: 'lowercase' },
];

const FANCY_SLUGS = new Set([
  'fancy-text-generator',
  'bold-text-generator',
  'italic-text-generator',
  'cursive-text-generator',
  'strikethrough-text',
  'upside-down-text',
  'small-caps-text',
  'bubble-text',
]);

export const CaseUnicodeTextEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const initialTab: CaseFancyTab =
    mode === 'fancy-to-plain-text' ? 'plain' : FANCY_SLUGS.has(mode) ? 'fancy' : 'case';

  const [activeTab, setActiveTab] = useState<CaseFancyTab>(initialTab);
  const [input, setInput] = useState<string>(() => {
    if (initialText) return initialText;
    if (mode === 'fancy-to-plain-text') return '𝐇𝐞𝐥𝐥𝐨 𝓠𝓲𝔀𝓲𝓱𝓾𝓲! Ⓑⓤⓑⓑⓛⓔ';
    return 'Jelly Tools local developer tools';
  });

  const caseOutputs = useMemo(
    () => CASE_FORMATS.map((f) => ({ ...f, value: convertCase(input, f.id) })),
    [input]
  );

  const fancyOutputs = useMemo(
    () => FANCY_STYLES.map((s) => ({ ...s, value: s.transform(input) })),
    [input]
  );

  const plainOutput = useMemo(() => fancyToPlain(input), [input]);

  useEffect(() => {
    onStatusChange?.(`${input.length} chars · mode: ${mode}`);
  }, [input.length, mode, onStatusChange]);

  const handleSample = useCallback(() => {
    setInput(
      activeTab === 'plain' ? '𝐇𝐞𝐥𝐥𝐨 𝓙𝓮𝓵𝓵𝔂 𝓣𝓸𝓸𝓵𝓼! Ⓑⓤⓑⓑⓛⓔ' : 'Jelly Tools local developer tools'
    );
  }, [activeTab]);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleSample}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>Sample</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleSample]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3 space-y-3">
        <BrutalTabs
          tabs={[
            { id: 'case', label: 'Case Converters (12)' },
            { id: 'fancy', label: 'Unicode Fancy Text (12)' },
            { id: 'plain', label: 'Fancy → Plain Text' },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as CaseFancyTab)}
        />
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={3}
          className="brutal-textarea w-full font-mono text-sm"
          placeholder="Type or paste text to convert..."
        />
      </div>

      {activeTab === 'case' && (
        <div className="grid gap-3 md:grid-cols-2">
          {caseOutputs.map((item) => {
            const highlighted = item.id === mode;
            return (
              <div
                key={item.id}
                className={`brutal-card p-3 space-y-2 ${highlighted ? 'bg-[var(--cat-tint)]' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">{item.label}</span>
                  <CopyButton text={item.value} />
                </div>
                <div className="rounded border border-[var(--line-soft)] bg-[var(--field)] p-2.5 font-mono text-xs break-all">
                  {item.value || '—'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'fancy' && (
        <div className="grid gap-3 md:grid-cols-2">
          {fancyOutputs.map((item) => {
            const highlighted = mode.startsWith(item.id);
            return (
              <div
                key={item.id}
                className={`brutal-card p-3 space-y-2 ${highlighted ? 'bg-[var(--cat-tint)]' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">{item.label}</span>
                  <CopyButton text={item.value} />
                </div>
                <div className="rounded border border-[var(--line-soft)] bg-[var(--field)] p-2.5 text-base break-all">
                  {item.value || '—'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'plain' && (
        <div className="brutal-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">Normalized Plain Text</span>
            <CopyButton text={plainOutput} />
          </div>
          <div className="rounded border border-[var(--ink)] bg-[var(--field)] p-3 font-mono text-sm break-all">
            {plainOutput || '—'}
          </div>
        </div>
      )}
    </div>
  );
};

export default CaseUnicodeTextEngine;
