import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Scissors, Sparkles, Trash2 } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  CopyButton,
  FileDropzone,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';

type SocialTextMode =
  | 'social-character-counter'
  | 'caption-formatter'
  | 'line-break-formatter'
  | 'hashtag-formatter'
  | 'thread-splitter';

const MODES: { id: SocialTextMode; label: string }[] = [
  { id: 'social-character-counter', label: 'Char Counter' },
  { id: 'caption-formatter', label: 'Caption Style' },
  { id: 'line-break-formatter', label: 'Line Breaks' },
  { id: 'hashtag-formatter', label: 'Hashtags' },
  { id: 'thread-splitter', label: 'Thread Splitter' },
];

function resolveMode(raw: unknown): SocialTextMode {
  const s = String(raw ?? '');
  if (
    s === 'social-character-counter' ||
    s === 'caption-formatter' ||
    s === 'line-break-formatter' ||
    s === 'hashtag-formatter' ||
    s === 'thread-splitter'
  ) {
    return s;
  }
  return 'social-character-counter';
}

const DEFAULT_SAMPLE_TEXT = `Shipping Jelly Tools v1.0 today — 100% browser-native image, PDF, social, and dev tools with zero server uploads.

Try dropping a screenshot, resizing for Instagram or X, or splitting a long announcement into a clean thread.

#buildinpublic #webdev #privacy`;

// Unicode style maps for caption-formatter
type UnicodeStyle =
  | 'bold-sans'
  | 'italic-sans'
  | 'bold-italic-sans'
  | 'bold-serif'
  | 'monospace'
  | 'script'
  | 'small-caps'
  | 'circled'
  | 'underline'
  | 'strikethrough';

const SMALL_CAPS_MAP: Record<string, string> = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
  j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
  s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

function mapCharRange(
  ch: string,
  upperStart: number,
  lowerStart: number,
  digitStart?: number
): string {
  const code = ch.charCodeAt(0);
  if (code >= 65 && code <= 90) {
    return String.fromCodePoint(upperStart + (code - 65));
  }
  if (code >= 97 && code <= 122) {
    return String.fromCodePoint(lowerStart + (code - 97));
  }
  if (digitStart !== undefined && code >= 48 && code <= 57) {
    return String.fromCodePoint(digitStart + (code - 48));
  }
  return ch;
}

const SCRIPT_EXCEPTIONS: Record<string, string> = {
  B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ',
  e: 'ℯ', g: 'ℊ', o: 'ℴ',
};

function transformUnicodeStyle(input: string, style: UnicodeStyle): string {
  if (style === 'underline') {
    return Array.from(input)
      .map((ch) => (ch === '\n' || ch === '\r' || ch === ' ' ? ch : `${ch}\u0332`))
      .join('');
  }
  if (style === 'strikethrough') {
    return Array.from(input)
      .map((ch) => (ch === '\n' || ch === '\r' || ch === ' ' ? ch : `${ch}\u0336`))
      .join('');
  }

  return Array.from(input)
    .map((ch) => {
      switch (style) {
        case 'bold-sans':
          return mapCharRange(ch, 0x1d5d4, 0x1d5ee, 0x1d7ec);
        case 'italic-sans':
          return mapCharRange(ch, 0x1d608, 0x1d622);
        case 'bold-italic-sans':
          return mapCharRange(ch, 0x1d63c, 0x1d656);
        case 'bold-serif':
          return mapCharRange(ch, 0x1d400, 0x1d41a, 0x1d7ce);
        case 'monospace':
          return mapCharRange(ch, 0x1d670, 0x1d68a, 0x1d7f6);
        case 'script':
          if (SCRIPT_EXCEPTIONS[ch]) return SCRIPT_EXCEPTIONS[ch];
          return mapCharRange(ch, 0x1d49c, 0x1d4b6);
        case 'small-caps':
          return SMALL_CAPS_MAP[ch.toLowerCase()] ?? ch;
        case 'circled': {
          const code = ch.charCodeAt(0);
          if (code >= 65 && code <= 90) return String.fromCodePoint(0x24b6 + (code - 65));
          if (code >= 97 && code <= 122) return String.fromCodePoint(0x24d0 + (code - 97));
          if (code >= 49 && code <= 57) return String.fromCodePoint(0x2460 + (code - 49));
          if (ch === '0') return '⓪';
          return ch;
        }
      }
    })
    .join('');
}

const URL_REGEX = /https?:\/\/[^\s]+/gi;

function countWeightedXChars(text: string): number {
  let count = 0;
  let lastIndex = 0;
  for (const match of text.matchAll(URL_REGEX)) {
    const idx = match.index ?? 0;
    count += Array.from(text.slice(lastIndex, idx)).length;
    count += 23; // t.co link weight
    lastIndex = idx + match[0].length;
  }
  count += Array.from(text.slice(lastIndex)).length;
  return count;
}

interface PlatformLimit {
  id: string;
  name: string;
  limit: number;
  foldAt?: number;
  weightedX?: boolean;
  note: string;
}

const PLATFORM_LIMITS: PlatformLimit[] = [
  { id: 'x', name: 'X / Twitter', limit: 280, weightedX: true, note: 'URLs count as 23 chars' },
  { id: 'bluesky', name: 'Bluesky', limit: 300, note: '300 graphemes per post' },
  { id: 'threads', name: 'Threads', limit: 500, note: '500 chars per post' },
  { id: 'ig', name: 'Instagram Caption', limit: 2200, foldAt: 125, note: 'Truncates after ~125 chars; max 30 hashtags' },
  { id: 'linkedin', name: 'LinkedIn Post', limit: 3000, foldAt: 210, note: '"See more" fold around 210 chars' },
  { id: 'tiktok', name: 'TikTok Caption', limit: 2200, foldAt: 100, note: '2,200 chars max' },
  { id: 'yt-title', name: 'YouTube Title', limit: 100, foldAt: 70, note: 'Truncates around 70 chars in search' },
  { id: 'yt-desc', name: 'YouTube Description', limit: 5000, foldAt: 150, note: 'First 150 chars shown above fold' },
];

type LineBreakStrategy = 'ig-braille' | 'ig-dots' | 'clean-double' | 'compact-single';

function formatLineBreaks(input: string, strategy: LineBreakStrategy, trimLines: boolean): string {
  const normalized = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n').map((l) => (trimLines ? l.trimEnd() : l));

  if (strategy === 'compact-single') {
    return lines.filter((l) => l.trim().length > 0).join('\n');
  }

  if (strategy === 'clean-double') {
    const out: string[] = [];
    let blankRun = 0;
    for (const line of lines) {
      if (line.trim() === '') {
        blankRun++;
        if (blankRun <= 1) out.push('');
      } else {
        blankRun = 0;
        out.push(line);
      }
    }
    return out.join('\n').trim();
  }

  const spacer = strategy === 'ig-braille' ? '\u2800' : '.';
  return lines
    .map((line) => (line.trim() === '' ? spacer : line))
    .join('\n')
    .trim();
}

type HashtagCase = 'camel' | 'pascal' | 'lower' | 'upper';
type HashtagLayout = 'spaces' | 'newlines' | 'hidden-dots';

function formatHashtags(
  raw: string,
  caseStyle: HashtagCase,
  layout: HashtagLayout,
  dedupe: boolean,
  maxCount: number
): { tags: string[]; output: string } {
  // Split by commas, newlines, or existing # tokens; treat multi-word comma/line phrases as single camel tags if separated by commas/newlines, otherwise split words
  const hasStructuredSeparators = /[\n,;]+/.test(raw);
  const chunks = hasStructuredSeparators
    ? raw.split(/[\n,;]+/)
    : raw.split(/\s+/);

  const built: string[] = [];
  const seen = new Set<string>();

  for (const chunk of chunks) {
    const cleaned = chunk.replace(/^#+/, '').replace(/[^\p{L}\p{N}\s_-]+/gu, ' ').trim();
    if (!cleaned) continue;
    const words = cleaned.split(/[\s_-]+/).filter(Boolean);
    if (!words.length) continue;

    let body = '';
    if (caseStyle === 'lower') {
      body = words.map((w) => w.toLowerCase()).join('');
    } else if (caseStyle === 'upper') {
      body = words.map((w) => w.toUpperCase()).join('');
    } else if (caseStyle === 'pascal') {
      body = words
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join('');
    } else {
      body = words
        .map((w, i) =>
          i === 0
            ? w.toLowerCase()
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
        )
        .join('');
    }

    const tag = `#${body}`;
    const key = tag.toLowerCase();
    if (dedupe && seen.has(key)) continue;
    seen.add(key);
    built.push(tag);
    if (maxCount > 0 && built.length >= maxCount) break;
  }

  let output = '';
  if (layout === 'spaces') output = built.join(' ');
  else if (layout === 'newlines') output = built.join('\n');
  else output = built.length ? `.\n.\n.\n.\n.\n${built.join(' ')}` : '';

  return { tags: built, output };
}

type NumberingStyle = 'suffix' | 'prefix' | 'paren-suffix' | 'none';

function splitIntoThread(
  raw: string,
  maxChars: number,
  numbering: NumberingStyle,
  weightedX: boolean
): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const measure = (s: string) =>
    weightedX ? countWeightedXChars(s) : Array.from(s).length;

  // Allow explicit manual split marker "---"
  const manualSections = trimmed
    .split(/\n\s*---\s*\n/g)
    .map((s) => s.trim())
    .filter(Boolean);

  // Reserve room for numbering label like " 10/10" (up to 7 chars)
  const reserve = numbering === 'none' ? 0 : 7;
  const effectiveMax = Math.max(40, maxChars - reserve);

  const rawChunks: string[] = [];

  for (const section of manualSections) {
    if (measure(section) <= effectiveMax) {
      rawChunks.push(section);
      continue;
    }

    const paragraphs = section.split(/\n{2,}/);
    let current = '';

    const pushCurrent = () => {
      if (current.trim()) {
        rawChunks.push(current.trim());
        current = '';
      }
    };

    for (const para of paragraphs) {
      const candidate = current ? `${current}\n\n${para}` : para;
      if (measure(candidate) <= effectiveMax) {
        current = candidate;
        continue;
      }

      if (current) pushCurrent();

      if (measure(para) <= effectiveMax) {
        current = para;
        continue;
      }

      // Split paragraph by words
      const words = para.split(/\s+/);
      let line = '';
      for (const word of words) {
        const nextLine = line ? `${line} ${word}` : word;
        if (measure(nextLine) <= effectiveMax) {
          line = nextLine;
        } else {
          if (line) rawChunks.push(line);
          // Hard split overly long single token
          if (measure(word) > effectiveMax) {
            const chars = Array.from(word);
            let i = 0;
            while (i < chars.length) {
              rawChunks.push(chars.slice(i, i + effectiveMax).join(''));
              i += effectiveMax;
            }
            line = '';
          } else {
            line = word;
          }
        }
      }
      if (line) current = line;
    }
    pushCurrent();
  }

  const total = rawChunks.length;
  if (total === 0) return [];
  if (numbering === 'none' || total === 1) return rawChunks;

  return rawChunks.map((chunk, idx) => {
    const label = `${idx + 1}/${total}`;
    if (numbering === 'prefix') return `${label} ${chunk}`;
    if (numbering === 'paren-suffix') return `${chunk} (${label})`;
    return `${chunk} ${label}`;
  });
}

const SocialTextToolsEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const [mode, setMode] = useState<SocialTextMode>(() => resolveMode(tool.preset?.mode));
  const [text, setText] = useState<string>(() =>
    initialText && initialText.trim().length > 0 ? initialText : DEFAULT_SAMPLE_TEXT
  );

  // Caption formatter state
  const [captionStyle, setCaptionStyle] = useState<UnicodeStyle>('bold-sans');

  // Line break formatter state
  const [lbStrategy, setLbStrategy] = useState<LineBreakStrategy>('ig-braille');
  const [lbTrimLines, setLbTrimLines] = useState(true);

  // Hashtag formatter state
  const [hashtagInput, setHashtagInput] = useState<string>(
    initialText && initialText.trim().length > 0
      ? initialText
      : 'build in public, web dev, local first, browser tools, open source'
  );
  const [hashtagCase, setHashtagCase] = useState<HashtagCase>('camel');
  const [hashtagLayout, setHashtagLayout] = useState<HashtagLayout>('spaces');
  const [hashtagDedupe, setHashtagDedupe] = useState(true);
  const [hashtagMax, setHashtagMax] = useState(30);

  // Thread splitter state
  const [threadLimit, setThreadLimit] = useState(280);
  const [threadNumbering, setThreadNumbering] = useState<NumberingStyle>('suffix');
  const [threadWeightedX, setThreadWeightedX] = useState(true);
  const [copiedThreadIdx, setCopiedThreadIdx] = useState<number | null>(null);

  useEffect(() => {
    setMode(resolveMode(tool.preset?.mode));
  }, [tool.preset?.mode]);

  useEffect(() => {
    if (initialText !== null && initialText !== undefined && initialText.length > 0) {
      setText(initialText);
      setHashtagInput(initialText);
    }
  }, [initialText]);

  useEffect(() => {
    if (!initialFile) return;
    let cancelled = false;
    initialFile.text().then((content) => {
      if (cancelled || !content) return;
      setText(content);
      setHashtagInput(content);
      showToast(`Loaded ${initialFile.name}`);
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialFile, showToast]);

  const stats = useMemo(() => {
    const chars = Array.from(text).length;
    const charsNoSpaces = Array.from(text.replace(/\s+/g, '')).length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const lines = text ? text.split(/\r\n|\r|\n/).length : 0;
    const hashtags = (text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
    const mentions = (text.match(/@[\p{L}\p{N}_.]+/gu) ?? []).length;
    const urls = (text.match(URL_REGEX) ?? []).length;
    const xChars = countWeightedXChars(text);
    return { chars, charsNoSpaces, words, lines, hashtags, mentions, urls, xChars };
  }, [text]);

  const styledCaption = useMemo(
    () => transformUnicodeStyle(text, captionStyle),
    [text, captionStyle]
  );

  const formattedLineBreaks = useMemo(
    () => formatLineBreaks(text, lbStrategy, lbTrimLines),
    [text, lbStrategy, lbTrimLines]
  );

  const hashtagResult = useMemo(
    () => formatHashtags(hashtagInput, hashtagCase, hashtagLayout, hashtagDedupe, hashtagMax),
    [hashtagInput, hashtagCase, hashtagLayout, hashtagDedupe, hashtagMax]
  );

  const threadPosts = useMemo(
    () => splitIntoThread(text, threadLimit, threadNumbering, threadWeightedX),
    [text, threadLimit, threadNumbering, threadWeightedX]
  );

  useEffect(() => {
    if (mode === 'hashtag-formatter') {
      onStatusChange?.(`${hashtagResult.tags.length} hashtags formatted`);
    } else if (mode === 'thread-splitter') {
      onStatusChange?.(`${threadPosts.length} thread post${threadPosts.length === 1 ? '' : 's'} · limit ${threadLimit}`);
    } else {
      onStatusChange?.(`${stats.chars} chars · ${stats.words} words · ${stats.hashtags} tags`);
    }
  }, [mode, stats, hashtagResult.tags.length, threadPosts.length, threadLimit, onStatusChange]);

  const handleFileLoad = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const content = await f.text();
    if (mode === 'hashtag-formatter') setHashtagInput(content);
    else setText(content);
    showToast(`Imported ${f.name}`);
  };

  const copySinglePost = async (post: string, index: number) => {
    try {
      await navigator.clipboard.writeText(post);
      setCopiedThreadIdx(index);
      showToast(`Copied post ${index + 1}/${threadPosts.length}`);
      window.setTimeout(() => setCopiedThreadIdx(null), 1500);
    } catch {
      showToast('Copy failed');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BrutalTabs
          tabs={MODES}
          active={mode}
          onChange={(id) => setMode(id as SocialTextMode)}
        />
        <div className="flex items-center gap-2">
          <BrutalButton
            size="sm"
            variant="ghost"
            onClick={() => {
              if (mode === 'hashtag-formatter') setHashtagInput('');
              else setText('');
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </BrutalButton>
        </div>
      </div>

      {mode === 'hashtag-formatter' ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-6">
            <div className="brutal-card p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[var(--ink-2)]">Keywords or Draft Tags</span>
                <span className="font-mono text-xs text-[var(--ink-3)]">
                  Separate by comma, space, or line
                </span>
              </div>
              <textarea
                className="brutal-textarea min-h-[180px] w-full font-mono text-sm leading-relaxed"
                value={hashtagInput}
                onChange={(e) => setHashtagInput(e.target.value)}
                placeholder="design systems, react, web performance..."
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <BrutalSelect
                  label="Case style"
                  value={hashtagCase}
                  onChange={(e) => setHashtagCase(e.target.value as HashtagCase)}
                >
                  <option value="camel">#camelCase (Accessible)</option>
                  <option value="pascal">#PascalCase (Readable)</option>
                  <option value="lower">#lowercase</option>
                  <option value="upper">#UPPERCASE</option>
                </BrutalSelect>
                <BrutalSelect
                  label="Output layout"
                  value={hashtagLayout}
                  onChange={(e) => setHashtagLayout(e.target.value as HashtagLayout)}
                >
                  <option value="spaces">Inline spaces</option>
                  <option value="newlines">One per line</option>
                  <option value="hidden-dots">Hidden below 5 dots</option>
                </BrutalSelect>
              </div>
              <BrutalSlider
                label="Max hashtags"
                value={hashtagMax}
                min={3}
                max={30}
                defaultValue={30}
                onChange={setHashtagMax}
              />
              <BrutalToggle
                label="Remove duplicates"
                checked={hashtagDedupe}
                onChange={setHashtagDedupe}
              />
            </div>
          </div>

          <div className="space-y-3 lg:col-span-6">
            <CodeOutput
              title={`Formatted Hashtags (${hashtagResult.tags.length})`}
              code={hashtagResult.output}
              filename="hashtags.txt"
              maxHeight="260px"
            />
            {hashtagResult.tags.length > 0 && (
              <div className="brutal-card p-3.5 space-y-2">
                <div className="mono-label text-[var(--ink-2)]">Tag Chips (click to copy one)</div>
                <div className="flex flex-wrap gap-1.5">
                  {hashtagResult.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(tag);
                        showToast(`Copied ${tag}`);
                      }}
                      className="cursor-pointer rounded-[var(--r-sm)] border-[1.5px] border-[var(--ink)] bg-[var(--cat-soft)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--ink)] hover:bg-[var(--cat)]"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left Editor */}
          <div className="space-y-3 lg:col-span-6">
            <div className="brutal-card p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="mono-label text-[var(--ink-2)]">Source Copy</span>
                <div className="flex flex-wrap gap-2 font-mono text-xs text-[var(--ink-2)]">
                  <span>{stats.chars} chars</span>
                  <span>·</span>
                  <span>{stats.words} words</span>
                  <span>·</span>
                  <span>{stats.lines} lines</span>
                </div>
              </div>
              <textarea
                className="brutal-textarea min-h-[240px] w-full text-sm leading-relaxed"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Write or paste your post, caption, or thread..."
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <CopyButton text={text} label="Copy input" />
                  <BrutalButton
                    size="sm"
                    onClick={() => setText(DEFAULT_SAMPLE_TEXT)}
                  >
                    Sample text
                  </BrutalButton>
                </div>
                <span className="font-mono text-[11px] text-[var(--ink-3)]">
                  {stats.hashtags} tags · {stats.mentions} mentions · {stats.urls} URLs
                </span>
              </div>
            </div>

            <FileDropzone
              compact
              accept=".txt,.md,text/plain,text/markdown"
              title="Import .txt or .md file"
              subtitle="Optional: load draft copy from a local text file"
              onFiles={handleFileLoad}
            />
          </div>

          {/* Right Mode Panel */}
          <div className="space-y-3 lg:col-span-6">
            {mode === 'social-character-counter' && (
              <div className="brutal-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">Platform Limits & Fold Checks</span>
                  <span className="font-mono text-xs text-[var(--ink-3)]">
                    No spaces: {stats.charsNoSpaces}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {PLATFORM_LIMITS.map((p) => {
                    const count = p.weightedX ? stats.xChars : stats.chars;
                    const pct = Math.min(100, Math.round((count / p.limit) * 100));
                    const over = count > p.limit;
                    const folded = p.foldAt !== undefined && count > p.foldAt;
                    return (
                      <div
                        key={p.id}
                        className="rounded-[var(--r)] border-[1.5px] border-[var(--line-mid)] bg-[var(--field)] p-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-black text-[var(--ink)]">{p.name}</span>
                          <span
                            className={`font-mono font-bold ${
                              over
                                ? 'text-[var(--danger)]'
                                : folded
                                ? 'text-[var(--warning)]'
                                : 'text-[var(--ink-2)]'
                            }`}
                          >
                            {count} / {p.limit} ({p.limit - count >= 0 ? `${p.limit - count} left` : `${count - p.limit} over`})
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full border border-[var(--ink)] bg-[var(--surface-2)]">
                          <div
                            className="h-full transition-all"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: over
                                ? 'var(--danger)'
                                : folded
                                ? 'var(--warning)'
                                : 'var(--cat)',
                            }}
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--ink-3)]">
                          <span>{p.note}</span>
                          {folded && !over && (
                            <span className="font-bold text-[var(--warning)]">
                              Folds at {p.foldAt}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {mode === 'caption-formatter' && (
              <div className="space-y-3">
                <div className="brutal-card p-3.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4" />
                    <span className="mono-label text-[var(--ink-2)]">Unicode Text Style</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {(
                      [
                        ['bold-sans', '𝗕𝗼𝗹𝗱 𝗦𝗮𝗻𝘀'],
                        ['italic-sans', '𝘐𝘵𝘢𝘭𝘪𝘤'],
                        ['bold-italic-sans', '𝘽𝙤𝙡𝙙 𝙄𝙩𝙖𝙡𝙞𝙘'],
                        ['bold-serif', '𝐁𝐨𝐥𝐝 𝐒𝐞𝐫𝐢𝐟'],
                        ['monospace', '𝙼𝚘𝚗𝚘𝚜𝚙𝚊𝚌𝚎'],
                        ['script', '𝒮𝒸𝓇𝒾𝓅𝓉'],
                        ['small-caps', 'ꜱᴍᴀʟʟ ᴄᴀᴘꜱ'],
                        ['circled', 'Ⓒⓘⓡⓒⓛⓔⓓ'],
                        ['underline', 'U̲n̲d̲e̲r̲l̲i̲n̲e̲'],
                        ['strikethrough', 'S̶t̶r̶i̶k̶e̶'],
                      ] as [UnicodeStyle, string][]
                    ).map(([id, preview]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setCaptionStyle(id)}
                        className={`cursor-pointer rounded-[var(--r)] border-[var(--bw)] px-2.5 py-2 text-left text-xs font-bold transition-all ${
                          captionStyle === id
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-[var(--sh-sm)]'
                            : 'border-[var(--line-mid)] bg-[var(--field)] hover:border-[var(--ink)]'
                        }`}
                      >
                        {preview}
                      </button>
                    ))}
                  </div>
                </div>
                <CodeOutput
                  title="Styled Caption Preview"
                  code={styledCaption}
                  filename="styled-caption.txt"
                  maxHeight="260px"
                />
              </div>
            )}

            {mode === 'line-break-formatter' && (
              <div className="space-y-3">
                <div className="brutal-card p-3.5 space-y-3">
                  <BrutalSelect
                    label="Line-break preservation strategy"
                    value={lbStrategy}
                    onChange={(e) => setLbStrategy(e.target.value as LineBreakStrategy)}
                  >
                    <option value="ig-braille">Instagram / Threads Invisible Spacer (⠀)</option>
                    <option value="ig-dots">Dot Separator (.)</option>
                    <option value="clean-double">Standard Double-Newline Cleanup</option>
                    <option value="compact-single">Compact (Strip Blank Lines)</option>
                  </BrutalSelect>
                  <BrutalToggle
                    label="Trim trailing spaces on every line"
                    description="Instagram collapses paragraphs when lines end with spaces"
                    checked={lbTrimLines}
                    onChange={setLbTrimLines}
                  />
                </div>
                <CodeOutput
                  title="Formatted Output"
                  code={formattedLineBreaks}
                  filename="formatted-caption.txt"
                  maxHeight="280px"
                />
              </div>
            )}

            {mode === 'thread-splitter' && (
              <div className="space-y-3">
                <div className="brutal-card p-3.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Scissors className="h-4 w-4" />
                    <span className="mono-label text-[var(--ink-2)]">Thread Settings</span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <BrutalSelect
                      label="Platform preset"
                      value={String(threadLimit)}
                      onChange={(e) => setThreadLimit(Number(e.target.value))}
                    >
                      <option value="280">X / Twitter (280)</option>
                      <option value="300">Bluesky (300)</option>
                      <option value="500">Threads / Mastodon (500)</option>
                      <option value="1000">Long Post (1,000)</option>
                    </BrutalSelect>
                    <BrutalSelect
                      label="Numbering style"
                      value={threadNumbering}
                      onChange={(e) => setThreadNumbering(e.target.value as NumberingStyle)}
                    >
                      <option value="suffix">Suffix (1/N)</option>
                      <option value="prefix">Prefix (1/N ...)</option>
                      <option value="paren-suffix">Parentheses ((1/N))</option>
                      <option value="none">No numbering</option>
                    </BrutalSelect>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <BrutalInput
                      label="Custom max chars"
                      type="number"
                      min={40}
                      max={5000}
                      value={threadLimit}
                      onChange={(e) =>
                        setThreadLimit(Math.max(40, Math.min(5000, Number(e.target.value) || 280)))
                      }
                    />
                    <div className="flex items-end pb-1">
                      <BrutalToggle
                        label="X URL weighting (23 chars)"
                        checked={threadWeightedX}
                        onChange={setThreadWeightedX}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--line-soft)] pt-2 text-xs text-[var(--ink-3)]">
                    <span>Tip: Put <code className="font-mono">---</code> on its own line for a manual break.</span>
                    <CopyButton
                      text={threadPosts.join('\n\n---\n\n')}
                      label={`Copy all (${threadPosts.length})`}
                    />
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {threadPosts.map((post, idx) => {
                    const count = threadWeightedX
                      ? countWeightedXChars(post)
                      : Array.from(post).length;
                    return (
                      <div key={idx} className="brutal-card p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="mono-label text-[var(--ink-2)]">
                            Post {idx + 1} / {threadPosts.length}
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono text-xs font-bold ${
                                count > threadLimit ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'
                              }`}
                            >
                              {count}/{threadLimit}
                            </span>
                            <BrutalButton
                              size="sm"
                              onClick={() => void copySinglePost(post, idx)}
                            >
                              {copiedThreadIdx === idx ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              {copiedThreadIdx === idx ? 'Copied' : 'Copy'}
                            </BrutalButton>
                          </div>
                        </div>
                        <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)]">
                          {post}
                        </p>
                      </div>
                    );
                  })}
                  {threadPosts.length === 0 && (
                    <div className="brutal-card p-6 text-center text-xs text-[var(--ink-3)]">
                      Enter text on the left to split into a thread.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SocialTextToolsEngine;
