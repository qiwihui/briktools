import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Sparkles, Volume2 } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  FileDropzone,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type CodecId =
  | 'base64'
  | 'url'
  | 'html'
  | 'hex'
  | 'binary'
  | 'ascii'
  | 'octal'
  | 'unicode'
  | 'codepoint'
  | 'base32'
  | 'rot13'
  | 'morse'
  | 'inspector';

const MORSE_MAP: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', '!': '-.-.--', '/': '-..-.',
  '-': '-....-', '(': '-.--.', ')': '-.--.-', '@': '.--.-.', ':': '---...',
  '=': '-...-', '+': '.-.-.',
};
const MORSE_REV: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_MAP).map(([k, v]) => [v, k])
);

const BASE32_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function bytesToBase64(bytes: Uint8Array, urlSafe: boolean): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const b64 = btoa(bin);
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

function base64ToBytes(b64: string): Uint8Array {
  let norm = b64.trim().replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  while (norm.length % 4 !== 0) norm += '=';
  const bin = atob(norm);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHA[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHA[(value << (5 - bits)) & 31];
  while (output.length % 8 !== 0) output += '=';
  return output;
}

function base32ToBytes(str: string): Uint8Array {
  const clean = str.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHA.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid Base32 character "${ch}"`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

const HTML_ENTITY_ENCODE: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function encodeHtmlEntities(str: string, encodeAllNonAscii: boolean): string {
  let res = str.replace(/[&<>"']/g, (ch) => HTML_ENTITY_ENCODE[ch] || ch);
  if (encodeAllNonAscii) {
    res = Array.from(res)
      .map((ch) => {
        const cp = ch.codePointAt(0)!;
        return cp > 127 ? `&#${cp};` : ch;
      })
      .join('');
  }
  return res;
}

function decodeHtmlEntities(str: string): string {
  const doc = new DOMParser().parseFromString(str, 'text/html');
  return doc.documentElement.textContent ?? '';
}

function caesarRotate(str: string, shift: number): string {
  const s = ((shift % 26) + 26) % 26;
  return str.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + s) % 26) + base);
  });
}

function unicodeBlockName(cp: number): string {
  if (cp <= 0x007f) return 'Basic Latin';
  if (cp <= 0x00ff) return 'Latin-1 Supplement';
  if (cp <= 0x024f) return 'Latin Extended';
  if (cp >= 0x0370 && cp <= 0x03ff) return 'Greek and Coptic';
  if (cp >= 0x0400 && cp <= 0x04ff) return 'Cyrillic';
  if (cp >= 0x2000 && cp <= 0x206f) return 'General Punctuation';
  if (cp >= 0x2190 && cp <= 0x21ff) return 'Arrows';
  if (cp >= 0x4e00 && cp <= 0x9fff) return 'CJK Unified Ideographs';
  if (cp >= 0x3040 && cp <= 0x30ff) return 'Hiragana / Katakana';
  if (cp >= 0x1f300 && cp <= 0x1faff) return 'Emoji & Pictographs';
  return 'Other Unicode';
}

function resolveInitialCodec(mode: string): { codec: CodecId; dir: 'encode' | 'decode' } {
  switch (mode) {
    case 'base64':
      return { codec: 'base64', dir: 'encode' };
    case 'base64-decode':
      return { codec: 'base64', dir: 'decode' };
    case 'url-encoder':
      return { codec: 'url', dir: 'encode' };
    case 'url-decoder':
      return { codec: 'url', dir: 'decode' };
    case 'html-entities':
      return { codec: 'html', dir: 'encode' };
    case 'html-decode':
      return { codec: 'html', dir: 'decode' };
    case 'hex-encoder':
      return { codec: 'hex', dir: 'encode' };
    case 'hex-decoder':
      return { codec: 'hex', dir: 'decode' };
    case 'binary-converter':
      return { codec: 'binary', dir: 'encode' };
    case 'ascii-converter':
      return { codec: 'ascii', dir: 'encode' };
    case 'octal-converter':
      return { codec: 'octal', dir: 'encode' };
    case 'unicode-converter':
      return { codec: 'unicode', dir: 'encode' };
    case 'code-point-converter':
      return { codec: 'codepoint', dir: 'encode' };
    case 'base32-encoder':
      return { codec: 'base32', dir: 'encode' };
    case 'rot13':
      return { codec: 'rot13', dir: 'encode' };
    case 'morse-code':
      return { codec: 'morse', dir: 'encode' };
    case 'unicode-inspector':
      return { codec: 'inspector', dir: 'encode' };
    default:
      return { codec: 'base64', dir: 'encode' };
  }
}

const SAMPLE_BY_CODEC: Record<CodecId, { encode: string; decode: string }> = {
  base64: { encode: 'Hello Jelly Tools! 🚀 Local UTF-8 encoding.', decode: 'SGVsbG8gSmVsbHkgVG9vbHMhIPCfmoAgTG9jYWwgVVRGLTggZW5jb2Rpbmcu' },
  url: { encode: 'https://jellytools.qiwihui.com/search?q=json & csv&lang=zh', decode: 'https%3A%2F%2Fjellytools.qiwihui.com%2Fsearch%3Fq%3Djson%20%26%20csv' },
  html: { encode: '<div class="card">5 > 3 & "OK" ©</div>', decode: '&lt;div class=&quot;card&quot;&gt;5 &gt; 3 &amp; &quot;OK&quot; &#169;&lt;/div&gt;' },
  hex: { encode: 'JellyTools', decode: '4a 65 6c 6c 79 54 6f 6f 6c 73' },
  binary: { encode: 'ABC', decode: '01000001 01000010 01000011' },
  ascii: { encode: 'Hello!', decode: '72 101 108 108 111 33' },
  octal: { encode: 'Hello!', decode: '110 145 154 154 157 041' },
  unicode: { encode: 'Café ☕ 🚀', decode: 'Caf\\u00e9 \\u2615 \\u{1f680}' },
  codepoint: { encode: 'Hi 👋 世界', decode: 'U+0048 U+0069 U+0020 U+1F44B U+0020 U+4E16 U+754C' },
  base32: { encode: 'JellyTools', decode: 'JJSWY3DZKRXW63DT' },
  rot13: { encode: 'The quick brown fox jumps over 13 lazy dogs.', decode: 'Gur dhvpx oebja sbk whzcf bire 13 ynml qbtf.' },
  morse: { encode: 'SOS JELLY 2026', decode: '... --- ... / .--- . .-.. .-.. -.-- / ..--- ----- ..--- -....' },
  inspector: { encode: 'Aé中🚀\u200D💻', decode: 'Aé中🚀\u200D💻' },
};

export const EncodingBytesEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const init = useMemo(() => resolveInitialCodec(mode), [mode]);

  const [codec, setCodec] = useState<CodecId>(init.codec);
  const [direction, setDirection] = useState<'encode' | 'decode'>(init.dir);
  const [input, setInput] = useState<string>(() => {
    if (initialText) return initialText;
    if (init.codec === 'base64' && init.dir === 'decode') return 'SGVsbG8gUWl3aWh1aSBUb29scyEg8J+agA==';
    return SAMPLE_BY_CODEC[init.codec][init.dir];
  });

  // Options
  const [urlSafeB64, setUrlSafeB64] = useState(false);
  const [urlFullUri, setUrlFullUri] = useState(false);
  const [htmlAllNonAscii, setHtmlAllNonAscii] = useState(false);
  const [hexSpaces, setHexSpaces] = useState(true);
  const [rotShift, setRotShift] = useState(13);

  const encoder = useMemo(() => new TextEncoder(), []);
  const decoder = useMemo(() => new TextDecoder('utf-8', { fatal: true }), []);

  const handleFiles = useCallback(
    (files: File[]) => {
      const f = files[0];
      if (!f) return;
      void f.arrayBuffer().then((buf) => {
        const bytes = new Uint8Array(buf);
        if (codec === 'base64' && direction === 'encode') {
          setInput(`[File: ${f.name}, ${bytes.length} bytes]`);
          setFileBase64Override(bytesToBase64(bytes, urlSafeB64));
        } else {
          setFileBase64Override(null);
          setInput(new TextDecoder('utf-8', { fatal: false }).decode(bytes));
        }
      });
    },
    [codec, direction, urlSafeB64]
  );

  const [fileBase64Override, setFileBase64Override] = useState<string | null>(null);

  const result = useMemo(() => {
    if (codec === 'base64' && direction === 'encode' && fileBase64Override !== null) {
      return { ok: true, output: fileBase64Override, error: null };
    }
    try {
      let out = '';
      if (codec === 'base64') {
        if (direction === 'encode') {
          out = bytesToBase64(encoder.encode(input), urlSafeB64);
        } else {
          out = decoder.decode(base64ToBytes(input));
        }
      } else if (codec === 'url') {
        out =
          direction === 'encode'
            ? urlFullUri
              ? encodeURI(input)
              : encodeURIComponent(input)
            : decodeURIComponent(input);
      } else if (codec === 'html') {
        out =
          direction === 'encode'
            ? encodeHtmlEntities(input, htmlAllNonAscii)
            : decodeHtmlEntities(input);
      } else if (codec === 'hex') {
        if (direction === 'encode') {
          const bytes = encoder.encode(input);
          out = Array.from(bytes)
            .map((b) => b.toString(16).padStart(2, '0'))
            .join(hexSpaces ? ' ' : '');
        } else {
          const clean = input.replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
          if (clean.length % 2 !== 0) throw new Error('Hex input must have an even number of digits');
          const bytes = new Uint8Array(clean.length / 2);
          for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
          out = decoder.decode(bytes);
        }
      } else if (codec === 'binary') {
        if (direction === 'encode') {
          out = Array.from(encoder.encode(input))
            .map((b) => b.toString(2).padStart(8, '0'))
            .join(' ');
        } else {
          const tokens = input.trim().split(/\s+/).filter(Boolean);
          const bytes = new Uint8Array(
            tokens.map((t) => {
              if (!/^[01]{1,8}$/.test(t)) throw new Error(`Invalid binary byte "${t}"`);
              return parseInt(t, 2);
            })
          );
          out = decoder.decode(bytes);
        }
      } else if (codec === 'ascii') {
        if (direction === 'encode') {
          out = Array.from(encoder.encode(input))
            .map((b) => String(b))
            .join(' ');
        } else {
          const tokens = input.trim().split(/[\s,]+/).filter(Boolean);
          const bytes = new Uint8Array(
            tokens.map((t) => {
              const n = Number(t);
              if (!Number.isInteger(n) || n < 0 || n > 255) throw new Error(`Invalid byte "${t}"`);
              return n;
            })
          );
          out = decoder.decode(bytes);
        }
      } else if (codec === 'octal') {
        if (direction === 'encode') {
          out = Array.from(encoder.encode(input))
            .map((b) => b.toString(8).padStart(3, '0'))
            .join(' ');
        } else {
          const tokens = input.trim().split(/[\s,]+/).filter(Boolean);
          const bytes = new Uint8Array(
            tokens.map((t) => {
              if (!/^[0-7]{1,3}$/.test(t) || parseInt(t, 8) > 255) throw new Error(`Invalid octal byte "${t}"`);
              return parseInt(t, 8);
            })
          );
          out = decoder.decode(bytes);
        }
      } else if (codec === 'unicode') {
        if (direction === 'encode') {
          out = Array.from(input)
            .map((ch) => {
              const cp = ch.codePointAt(0)!;
              return cp > 0xffff
                ? `\\u{${cp.toString(16)}}`
                : `\\u${cp.toString(16).padStart(4, '0')}`;
            })
            .join('');
        } else {
          out = input
            .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
            .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
        }
      } else if (codec === 'codepoint') {
        if (direction === 'encode') {
          out = Array.from(input)
            .map((ch) => `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`)
            .join(' ');
        } else {
          const tokens = input.trim().split(/[\s,]+/).filter(Boolean);
          out = tokens
            .map((t) => {
              const hex = t.replace(/^U\+/i, '').replace(/^0x/i, '');
              const cp = parseInt(hex, 16);
              if (Number.isNaN(cp) || cp < 0 || cp > 0x10ffff) throw new Error(`Invalid code point "${t}"`);
              return String.fromCodePoint(cp);
            })
            .join('');
        }
      } else if (codec === 'base32') {
        out =
          direction === 'encode'
            ? bytesToBase32(encoder.encode(input))
            : decoder.decode(base32ToBytes(input));
      } else if (codec === 'rot13') {
        out = caesarRotate(input, direction === 'encode' ? rotShift : -rotShift);
      } else if (codec === 'morse') {
        if (direction === 'encode') {
          out = input
            .toUpperCase()
            .split(/\s+/)
            .map((word) =>
              Array.from(word)
                .map((ch) => MORSE_MAP[ch] ?? '?')
                .join(' ')
            )
            .join(' / ');
        } else {
          out = input
            .trim()
            .split(/\s*\/\s*/)
            .map((word) =>
              word
                .trim()
                .split(/\s+/)
                .filter(Boolean)
                .map((code) => MORSE_REV[code] ?? '?')
                .join('')
            )
            .join(' ');
        }
      } else {
        out = input;
      }
      return { ok: true, output: out, error: null };
    } catch (e) {
      return { ok: false, output: '', error: e instanceof Error ? e.message : String(e) };
    }
  }, [
    codec,
    direction,
    input,
    fileBase64Override,
    encoder,
    decoder,
    urlSafeB64,
    urlFullUri,
    htmlAllNonAscii,
    hexSpaces,
    rotShift,
  ]);

  // Unicode inspector breakdown
  const inspectedChars = useMemo(() => {
    if (codec !== 'inspector') return [];
    return Array.from(input).map((ch, idx) => {
      const cp = ch.codePointAt(0)!;
      const utf8 = Array.from(encoder.encode(ch))
        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
        .join(' ');
      const utf16 = Array.from({ length: ch.length }, (_, i) =>
        ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')
      ).join(' ');
      return {
        idx,
        char: ch === ' ' ? '␣' : ch === '\n' ? '↵' : ch === '\t' ? '⇥' : ch,
        codePoint: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
        decimal: cp,
        utf8,
        utf16,
        entity: `&#${cp};`,
        block: unicodeBlockName(cp),
      };
    });
  }, [codec, input, encoder]);

  useEffect(() => {
    const inBytes = encoder.encode(input).length;
    const outBytes = encoder.encode(result.output).length;
    onStatusChange?.(
      codec === 'inspector'
        ? `${inspectedChars.length} code points · ${inBytes} UTF-8 bytes`
        : `${codec.toUpperCase()} (${direction}) · ${inBytes} B → ${outBytes} B`
    );
  }, [codec, direction, input, result.output, inspectedChars.length, encoder, onStatusChange]);

  const handleSwap = () => {
    if (!result.ok || codec === 'inspector') return;
    setFileBase64Override(null);
    const nextDir = direction === 'encode' ? 'decode' : 'encode';
    setDirection(nextDir);
    setInput(result.output);
  };

  const handleSample = useCallback(() => {
    setFileBase64Override(null);
    setInput(SAMPLE_BY_CODEC[codec][direction]);
  }, [codec, direction]);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleSample}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>Sample</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleSample]);

  const playMorseAudio = () => {
    const morse = direction === 'encode' ? result.output : input;
    if (!morse.trim()) return;
    const ctx = new AudioContext();
    let time = ctx.currentTime + 0.05;
    const unit = 0.065;
    for (const ch of morse) {
      if (ch === '.' || ch === '-') {
        const dur = ch === '.' ? unit : unit * 3;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = 650;
        gain.gain.setValueAtTime(0.15, time);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(time);
        osc.stop(time + dur);
        time += dur + unit;
      } else if (ch === ' ') {
        time += unit * 2;
      } else if (ch === '/') {
        time += unit * 4;
      }
    }
  };

  const codecTabs: { id: CodecId; label: string }[] = [
    { id: 'base64', label: 'Base64' },
    { id: 'url', label: 'URL' },
    { id: 'html', label: 'HTML' },
    { id: 'hex', label: 'Hex' },
    { id: 'binary', label: 'Binary' },
    { id: 'ascii', label: 'ASCII' },
    { id: 'octal', label: 'Octal' },
    { id: 'unicode', label: 'Unicode' },
    { id: 'codepoint', label: 'Code Points' },
    { id: 'base32', label: 'Base32' },
    { id: 'rot13', label: 'ROT13' },
    { id: 'morse', label: 'Morse' },
    { id: 'inspector', label: 'Inspector' },
  ];

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3 space-y-3">
        <BrutalTabs
          tabs={codecTabs}
          active={codec}
          onChange={(id) => {
            setFileBase64Override(null);
            setCodec(id as CodecId);
          }}
        />

        {codec !== 'inspector' && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-soft)] pt-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <BrutalTabs
                tabs={[
                  { id: 'encode', label: 'Encode' },
                  { id: 'decode', label: 'Decode' },
                ]}
                active={direction}
                onChange={(id) => {
                  setFileBase64Override(null);
                  setDirection(id as 'encode' | 'decode');
                }}
              />
              <BrutalButton size="sm" onClick={handleSwap} disabled={!result.ok}>
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Swap</span>
              </BrutalButton>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {codec === 'base64' && direction === 'encode' && (
                <BrutalToggle label="URL-safe (-_)" checked={urlSafeB64} onChange={setUrlSafeB64} />
              )}
              {codec === 'url' && direction === 'encode' && (
                <BrutalToggle label="Full URI (preserve /:?&=)" checked={urlFullUri} onChange={setUrlFullUri} />
              )}
              {codec === 'html' && direction === 'encode' && (
                <BrutalToggle label="Encode non-ASCII" checked={htmlAllNonAscii} onChange={setHtmlAllNonAscii} />
              )}
              {codec === 'hex' && direction === 'encode' && (
                <BrutalToggle label="Space separated" checked={hexSpaces} onChange={setHexSpaces} />
              )}
              {codec === 'rot13' && (
                <BrutalInput
                  label="Shift"
                  type="number"
                  min={1}
                  max={25}
                  value={rotShift}
                  onChange={(e) => setRotShift(Number(e.target.value) || 13)}
                  className="w-20 font-mono"
                />
              )}
              {codec === 'morse' && (
                <BrutalButton size="sm" variant="accent" onClick={playMorseAudio}>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Play Audio</span>
                </BrutalButton>
              )}
            </div>
          </div>
        )}
      </div>

      {codec === 'base64' && direction === 'encode' && (
        <FileDropzone
          compact
          initialFile={initialFile}
          onFiles={handleFiles}
          title="Optional: Drop any file to Base64 encode locally"
          subtitle="Text or binary files supported"
        />
      )}

      {codec === 'inspector' ? (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalInput
              label="Text to inspect (supports emoji, CJK, combining characters)"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="font-mono"
            />
          </div>
          <div className="brutal-card overflow-hidden">
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead className="sticky top-0 bg-[var(--surface-2)]">
                  <tr>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">#</th>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Char</th>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Code Point</th>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Decimal</th>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">UTF-8 Hex</th>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">UTF-16</th>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">HTML</th>
                    <th className="border-b-[var(--bw)] border-[var(--ink)] px-3 py-2">Block</th>
                  </tr>
                </thead>
                <tbody>
                  {inspectedChars.map((c) => (
                    <tr key={c.idx} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5 text-[var(--ink-3)]">{c.idx}</td>
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5 text-base font-bold">{c.char}</td>
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5 font-bold">{c.codePoint}</td>
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5">{c.decimal}</td>
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5">{c.utf8}</td>
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5">{c.utf16}</td>
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5">{c.entity}</td>
                      <td className="px-3 py-1.5">{c.block}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="brutal-card overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">
                {direction === 'encode' ? 'Plain Input' : 'Encoded Input'}
              </span>
            </div>
            <textarea
              value={input}
              onChange={(e) => {
                setFileBase64Override(null);
                setInput(e.target.value);
              }}
              rows={12}
              spellCheck={false}
              className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs leading-relaxed outline-none"
            />
          </div>
          <CodeOutput
            title={result.ok ? `${codec.toUpperCase()} Output` : 'Decode Error'}
            code={result.ok ? result.output : `// ${result.error}`}
            filename={`${codec}-${direction}.txt`}
            maxHeight="340px"
          />
        </div>
      )}
    </div>
  );
};

export default EncodingBytesEngine;
