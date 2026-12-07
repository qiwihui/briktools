import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Shuffle, Sparkles } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
} from '../../components/ui';
import { useEngineUi } from '../../i18n/engineUi';
import type { ToolEngineProps } from '../../types/tool';

type CleanerTab =
  | 'clean'
  | 'lines'
  | 'extract'
  | 'findreplace'
  | 'duplicates'
  | 'whitespace';

type ExtractKind = 'urls' | 'emails' | 'hashtags' | 'mentions' | 'numbers' | 'phones';
type LineOp = 'dedupe' | 'sort' | 'reverse' | 'shuffle' | 'numbers' | 'empty';

const SAMPLE_DIRTY_TEXT = `  Hello   "world" — from   BrikTools!  
Contact ada@northstar.dev or support@acme.io for details.
Visit https://briktools.com/tools and http://example.org/docs?v=2.
  <p>HTML <strong>tags</strong> should be stripped cleanly.</p>  
Call +1 (415) 555-0199 or 800-555-0142. Tags: #devtools #localfirst #devtools
  Duplicate line example
Duplicate line example
Total items: 42, score: 98.5, port: 8080.
\tTabbed line with trailing spaces   

Line after empty line`;

function modeToState(mode: string): {
  tab: CleanerTab;
  extractKind: ExtractKind;
  lineOp: LineOp;
  cleanOpts?: Partial<Record<'trim' | 'extraSpaces' | 'emptyLines' | 'stripHtml' | 'smartQuotesToStraight' | 'straightToSmartQuotes', boolean>>;
} {
  if (mode === 'whitespace-visualizer') return { tab: 'whitespace', extractKind: 'urls', lineOp: 'dedupe' };
  if (mode === 'find-replace') return { tab: 'findreplace', extractKind: 'urls', lineOp: 'dedupe' };
  if (mode === 'duplicate-word-finder' || mode === 'repeated-phrase-finder') {
    return { tab: 'duplicates', extractKind: 'urls', lineOp: 'dedupe' };
  }
  if (mode === 'extract-urls') return { tab: 'extract', extractKind: 'urls', lineOp: 'dedupe' };
  if (mode === 'extract-emails') return { tab: 'extract', extractKind: 'emails', lineOp: 'dedupe' };
  if (mode === 'extract-hashtags') return { tab: 'extract', extractKind: 'hashtags', lineOp: 'dedupe' };
  if (mode === 'extract-mentions') return { tab: 'extract', extractKind: 'mentions', lineOp: 'dedupe' };
  if (mode === 'extract-numbers') return { tab: 'extract', extractKind: 'numbers', lineOp: 'dedupe' };
  if (mode === 'extract-phone-numbers') return { tab: 'extract', extractKind: 'phones', lineOp: 'dedupe' };
  if (mode === 'remove-duplicate-lines') return { tab: 'lines', extractKind: 'urls', lineOp: 'dedupe' };
  if (mode === 'sort-lines') return { tab: 'lines', extractKind: 'urls', lineOp: 'sort' };
  if (mode === 'reverse-lines') return { tab: 'lines', extractKind: 'urls', lineOp: 'reverse' };
  if (mode === 'shuffle-lines') return { tab: 'lines', extractKind: 'urls', lineOp: 'shuffle' };
  if (mode === 'line-numbers') return { tab: 'lines', extractKind: 'urls', lineOp: 'numbers' };
  if (mode === 'remove-empty-lines') return { tab: 'lines', extractKind: 'urls', lineOp: 'empty' };
  if (mode === 'trim-whitespace') {
    return { tab: 'clean', extractKind: 'urls', lineOp: 'dedupe', cleanOpts: { trim: true, extraSpaces: false, emptyLines: false, stripHtml: false } };
  }
  if (mode === 'remove-extra-spaces') {
    return { tab: 'clean', extractKind: 'urls', lineOp: 'dedupe', cleanOpts: { trim: false, extraSpaces: true, emptyLines: false, stripHtml: false } };
  }
  if (mode === 'strip-html-tags') {
    return { tab: 'clean', extractKind: 'urls', lineOp: 'dedupe', cleanOpts: { trim: true, extraSpaces: false, emptyLines: false, stripHtml: true } };
  }
  if (mode === 'smart-quotes') {
    return { tab: 'clean', extractKind: 'urls', lineOp: 'dedupe', cleanOpts: { trim: false, extraSpaces: false, emptyLines: false, stripHtml: false, straightToSmartQuotes: true } };
  }
  return { tab: 'clean', extractKind: 'urls', lineOp: 'dedupe', cleanOpts: { trim: true, extraSpaces: true, emptyLines: true, stripHtml: false } };
}

function toSmartQuotes(text: string): string {
  return text
    .replace(/(^|[-\u2014\s(\["])'/g, '$1\u2018')
    .replace(/'/g, '\u2019')
    .replace(/(^|[-\u2014\s(\["])"/g, '$1\u201c')
    .replace(/"/g, '\u201d');
}

function toStraightQuotes(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
}

export const TextCleanerExtractorEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const ui = useEngineUi();
  const init = useMemo(() => modeToState(mode), [mode]);

  const [activeTab, setActiveTab] = useState<CleanerTab>(init.tab);
  const [input, setInput] = useState<string>(initialText || SAMPLE_DIRTY_TEXT);

  // Clean options
  const [optTrim, setOptTrim] = useState<boolean>(init.cleanOpts?.trim ?? true);
  const [optExtraSpaces, setOptExtraSpaces] = useState<boolean>(init.cleanOpts?.extraSpaces ?? true);
  const [optEmptyLines, setOptEmptyLines] = useState<boolean>(init.cleanOpts?.emptyLines ?? true);
  const [optStripHtml, setOptStripHtml] = useState<boolean>(init.cleanOpts?.stripHtml ?? false);
  const [quoteMode, setQuoteMode] = useState<'none' | 'smart' | 'straight'>(
    init.cleanOpts?.straightToSmartQuotes ? 'smart' : 'none'
  );

  // Line operations
  const [lineOp, setLineOp] = useState<LineOp>(init.lineOp);
  const [sortMode, setSortMode] = useState<'alpha' | 'alpha-desc' | 'numeric' | 'length'>('alpha');
  const [caseSensitive, setCaseSensitive] = useState<boolean>(false);
  const [lineStart, setLineStart] = useState<number>(1);
  const [lineSep, setLineSep] = useState<string>('. ');
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);

  // Extractors
  const [extractKind, setExtractKind] = useState<ExtractKind>(init.extractKind);
  const [extractUnique, setExtractUnique] = useState<boolean>(true);
  const [extractFormat, setExtractFormat] = useState<'lines' | 'json' | 'csv'>('lines');

  // Find & Replace
  const [findQuery, setFindQuery] = useState<string>('BrikTools');
  const [replaceQuery, setReplaceQuery] = useState<string>('BrikTools Pro');
  const [findRegex, setFindRegex] = useState<boolean>(false);
  const [findCase, setFindCase] = useState<boolean>(false);

  // Duplicate word / phrase finder
  const [ngramSize, setNgramSize] = useState<number>(mode === 'repeated-phrase-finder' ? 2 : 1);
  const [minRepeatCount, setMinRepeatCount] = useState<number>(2);

  // Computed outputs
  const cleanedOutput = useMemo(() => {
    let out = input;
    if (optStripHtml) {
      const doc = new DOMParser().parseFromString(out, 'text/html');
      out = doc.body.textContent ?? out.replace(/<[^>]*>/g, '');
    }
    if (quoteMode === 'smart') out = toSmartQuotes(out);
    if (quoteMode === 'straight') out = toStraightQuotes(out);
    let lines = out.split(/\r?\n/);
    if (optTrim) lines = lines.map((l) => l.trim());
    if (optExtraSpaces) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, ' '));
    if (optEmptyLines) lines = lines.filter((l) => l.trim().length > 0);
    return lines.join('\n');
  }, [input, optStripHtml, quoteMode, optTrim, optExtraSpaces, optEmptyLines]);

  const linesOutput = useMemo(() => {
    const lines = input.split(/\r?\n/);
    if (lineOp === 'dedupe') {
      const seen = new Set<string>();
      return lines
        .filter((l) => {
          const key = caseSensitive ? l : l.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .join('\n');
    }
    if (lineOp === 'empty') {
      return lines.filter((l) => l.trim().length > 0).join('\n');
    }
    if (lineOp === 'reverse') {
      return [...lines].reverse().join('\n');
    }
    if (lineOp === 'shuffle') {
      void shuffleSeed;
      const arr = [...lines];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr.join('\n');
    }
    if (lineOp === 'numbers') {
      return lines.map((l, i) => `${i + lineStart}${lineSep}${l}`).join('\n');
    }
    // sort
    const sorted = [...lines].sort((a, b) => {
      if (sortMode === 'length') return a.length - b.length;
      if (sortMode === 'numeric') {
        const na = parseFloat(a);
        const nb = parseFloat(b);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      }
      const aa = caseSensitive ? a : a.toLowerCase();
      const bb = caseSensitive ? b : b.toLowerCase();
      const cmp = aa.localeCompare(bb);
      return sortMode === 'alpha-desc' ? -cmp : cmp;
    });
    return sorted.join('\n');
  }, [input, lineOp, caseSensitive, sortMode, lineStart, lineSep, shuffleSeed]);

  const extractedItems = useMemo(() => {
    const patterns: Record<ExtractKind, RegExp> = {
      urls: /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi,
      emails: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      hashtags: /#[a-zA-Z0-9_]+/g,
      mentions: /@[a-zA-Z0-9_.]+/g,
      numbers: /-?\d+(?:\.\d+)?/g,
      phones: /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{4}/g,
    };
    const found = input.match(patterns[extractKind]) ?? [];
    return extractUnique ? Array.from(new Set(found)) : found;
  }, [input, extractKind, extractUnique]);

  const extractedOutput = useMemo(() => {
    if (extractFormat === 'json') return JSON.stringify(extractedItems, null, 2);
    if (extractFormat === 'csv') return extractedItems.map((x) => `"${x.replace(/"/g, '""')}"`).join(',');
    return extractedItems.join('\n');
  }, [extractedItems, extractFormat]);

  const findReplaceResult = useMemo(() => {
    if (!findQuery) return { ok: true, output: input, count: 0, error: null };
    try {
      const flags = `g${findCase ? '' : 'i'}`;
      const re = findRegex
        ? new RegExp(findQuery, flags)
        : new RegExp(findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
      const count = (input.match(re) ?? []).length;
      return { ok: true, output: input.replace(re, replaceQuery), count, error: null };
    } catch (e) {
      return { ok: false, output: '', count: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }, [input, findQuery, replaceQuery, findRegex, findCase]);

  const repeatedNgrams = useMemo(() => {
    const words = input.toLowerCase().match(/[\p{L}\p{N}_'-]+/gu) ?? [];
    const n = Math.max(1, ngramSize);
    const counts = new Map<string, number>();
    for (let i = 0; i <= words.length - n; i++) {
      const gram = words.slice(i, i + n).join(' ');
      counts.set(gram, (counts.get(gram) || 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([, c]) => c >= minRepeatCount)
      .sort((a, b) => b[1] - a[1]);
  }, [input, ngramSize, minRepeatCount]);

  const whitespaceStats = useMemo(() => {
    const spaces = (input.match(/ /g) ?? []).length;
    const tabs = (input.match(/\t/g) ?? []).length;
    const newlines = (input.match(/\n/g) ?? []).length;
    const cr = (input.match(/\r/g) ?? []).length;
    const trailingLines = input.split('\n').filter((l) => /[ \t]+$/.test(l)).length;
    return { spaces, tabs, newlines, cr, trailingLines };
  }, [input]);

  const visualizedWhitespace = useMemo(() => {
    return input
      .replace(/\r/g, '␍')
      .replace(/\t/g, '→   ')
      .replace(/ /g, '·')
      .replace(/\n/g, '↵\n');
  }, [input]);

  useEffect(() => {
    const lineCount = input ? input.split(/\r?\n/).length : 0;
    onStatusChange?.(`${input.length} chars · ${lineCount} lines · mode: ${activeTab}`);
  }, [input, activeTab, onStatusChange]);

  const handleSample = useCallback(() => setInput(SAMPLE_DIRTY_TEXT), []);
  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleSample}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>{ui.loadSample}</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleSample, ui.loadSample]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3">
        <BrutalTabs
          tabs={[
            { id: 'clean', label: ui.txtTabClean },
            { id: 'lines', label: ui.txtTabLines },
            { id: 'extract', label: ui.txtTabExtract },
            { id: 'findreplace', label: ui.txtTabFindReplace },
            { id: 'duplicates', label: ui.txtTabDuplicates },
            { id: 'whitespace', label: ui.txtTabWhitespace },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as CleanerTab)}
        />
      </div>

      {activeTab === 'clean' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center gap-5 p-3">
            <BrutalToggle label={ui.txtTrimLines} checked={optTrim} onChange={setOptTrim} />
            <BrutalToggle label={ui.txtCollapseSpaces} checked={optExtraSpaces} onChange={setOptExtraSpaces} />
            <BrutalToggle label={ui.txtRemoveEmptyLines} checked={optEmptyLines} onChange={setOptEmptyLines} />
            <BrutalToggle label={ui.txtStripHtml} checked={optStripHtml} onChange={setOptStripHtml} />
            <BrutalSelect
              value={quoteMode}
              onChange={(e) => setQuoteMode(e.target.value as typeof quoteMode)}
              className="w-44 py-1 text-xs"
            >
              <option value="none">{ui.txtQuotesKeep}</option>
              <option value="smart">{ui.txtQuotesSmart}</option>
              <option value="straight">{ui.txtQuotesStraight}</option>
            </BrutalSelect>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtInputText}</span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={13}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title={ui.txtCleanedOutput} code={cleanedOutput} filename="cleaned.txt" maxHeight="340px" />
          </div>
        </div>
      )}

      {activeTab === 'lines' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <BrutalTabs
              tabs={[
                { id: 'dedupe', label: ui.txtOpDedupe },
                { id: 'sort', label: ui.txtOpSort },
                { id: 'reverse', label: ui.txtOpReverse },
                { id: 'shuffle', label: ui.txtOpShuffle },
                { id: 'numbers', label: ui.txtOpNumbers },
                { id: 'empty', label: ui.txtOpDropEmpty },
              ]}
              active={lineOp}
              onChange={(id) => setLineOp(id as LineOp)}
            />
            <div className="flex flex-wrap items-center gap-3">
              {lineOp === 'sort' && (
                <BrutalSelect value={sortMode} onChange={(e) => setSortMode(e.target.value as typeof sortMode)} className="w-36 py-1 text-xs">
                  <option value="alpha">A → Z</option>
                  <option value="alpha-desc">Z → A</option>
                  <option value="numeric">Numeric</option>
                  <option value="length">Length</option>
                </BrutalSelect>
              )}
              {(lineOp === 'dedupe' || lineOp === 'sort') && (
                <BrutalToggle label={ui.txtCaseSensitive} checked={caseSensitive} onChange={setCaseSensitive} />
              )}
              {lineOp === 'numbers' && (
                <>
                  <BrutalInput label="Start" type="number" value={lineStart} onChange={(e) => setLineStart(Number(e.target.value) || 1)} className="w-20 font-mono" />
                  <BrutalInput label="Sep" value={lineSep} onChange={(e) => setLineSep(e.target.value)} className="w-20 font-mono" />
                </>
              )}
              {lineOp === 'shuffle' && (
                <BrutalButton size="sm" variant="accent" onClick={() => setShuffleSeed((s) => s + 1)}>
                  <Shuffle className="h-3.5 w-3.5" />
                  <span>{ui.txtReshuffle}</span>
                </BrutalButton>
              )}
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtInputText}</span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={13}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title={ui.txtResultLines} code={linesOutput} filename="lines.txt" maxHeight="340px" />
          </div>
        </div>
      )}

      {activeTab === 'extract' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
            <BrutalTabs
              tabs={[
                { id: 'urls', label: ui.txtExtUrls },
                { id: 'emails', label: ui.txtExtEmails },
                { id: 'hashtags', label: ui.txtExtHashtags },
                { id: 'mentions', label: ui.txtExtMentions },
                { id: 'numbers', label: ui.txtExtNumbers },
                { id: 'phones', label: ui.txtExtPhones },
              ]}
              active={extractKind}
              onChange={(id) => setExtractKind(id as ExtractKind)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <BrutalToggle label={ui.txtUniqueOnly} checked={extractUnique} onChange={setExtractUnique} />
              <BrutalSelect value={extractFormat} onChange={(e) => setExtractFormat(e.target.value as typeof extractFormat)} className="w-28 py-1 text-xs">
                <option value="lines">Lines</option>
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
              </BrutalSelect>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtInputText}</span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={13}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={`${ui.resultLabel} (${extractedItems.length})`}
              code={extractedOutput}
              filename={`extracted-${extractKind}.${extractFormat === 'json' ? 'json' : 'txt'}`}
              maxHeight="340px"
            />
          </div>
        </div>
      )}

      {activeTab === 'findreplace' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3 flex-1">
              <BrutalInput label={ui.txtFind} value={findQuery} onChange={(e) => setFindQuery(e.target.value)} className="w-56 font-mono" />
              <BrutalInput label={ui.txtReplaceWith} value={replaceQuery} onChange={(e) => setReplaceQuery(e.target.value)} className="w-56 font-mono" />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <BrutalToggle label={ui.txtRegex} checked={findRegex} onChange={setFindRegex} />
              <BrutalToggle label={ui.txtCaseSensitive} checked={findCase} onChange={setFindCase} />
              <span className="font-mono text-xs font-bold">{findReplaceResult.count}</span>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtInputText}</span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={ui.txtReplacedText}
              code={findReplaceResult.ok ? findReplaceResult.output : `// ${findReplaceResult.error}`}
              filename="replaced.txt"
              maxHeight="340px"
            />
          </div>
        </div>
      )}

      {activeTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end gap-4 p-3">
            <BrutalSelect label={ui.txtPhraseLength} value={ngramSize} onChange={(e) => setNgramSize(Number(e.target.value))}>
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
            </BrutalSelect>
            <BrutalInput
              label={ui.txtMinOccurrences}
              type="number"
              min={2}
              max={50}
              value={minRepeatCount}
              onChange={(e) => setMinRepeatCount(Math.max(2, Number(e.target.value) || 2))}
              className="w-28 font-mono"
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtInputText}</span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtTabDuplicates} ({repeatedNgrams.length})</span>
              </div>
              <div className="max-h-[320px] overflow-auto p-3 space-y-1.5 font-mono text-xs">
                {repeatedNgrams.length === 0 ? (
                  <div className="text-[var(--ink-3)]">No repeated words or phrases found at threshold &ge; {minRepeatCount}.</div>
                ) : (
                  repeatedNgrams.map(([phrase, count]) => (
                    <div key={phrase} className="flex items-center justify-between rounded border border-[var(--line-soft)] bg-[var(--field)] px-2.5 py-1.5">
                      <span className="font-bold">{phrase}</span>
                      <span className="rounded bg-[var(--cat-soft)] px-2 py-0.5 font-black">{count}×</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'whitespace' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-5">
            {[
              ['Spaces (·)', whitespaceStats.spaces],
              ['Tabs (→)', whitespaceStats.tabs],
              ['Newlines (↵)', whitespaceStats.newlines],
              ['CR (␍)', whitespaceStats.cr],
              ['Trailing WS Lines', whitespaceStats.trailingLines],
            ].map(([lbl, val]) => (
              <div key={String(lbl)} className="brutal-card p-3">
                <div className="mono-label text-[var(--ink-3)]">{lbl}</div>
                <div className="mt-1 font-mono text-lg font-black">{val}</div>
              </div>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.txtInputText}</span>
              </div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title={ui.txtVisualizedWs} code={visualizedWhitespace} maxHeight="320px" />
          </div>
        </div>
      )}
    </div>
  );
};

export default TextCleanerExtractorEngine;
