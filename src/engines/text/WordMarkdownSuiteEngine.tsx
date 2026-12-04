import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import TurndownService from 'turndown';
import { diffLines, diffWords } from 'diff';
import { RefreshCw, Sparkles } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  CopyButton,
  DownloadButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type WordMdTab = 'counter' | 'markdown' | 'convert' | 'toclinks' | 'diff' | 'lorem' | 'redactor';

const SAMPLE_MD = `# Jelly Tools Markdown Suite

Write, preview, and convert **Markdown** locally in your browser.

## Features
- Live sanitized HTML preview
- Table of Contents & Link extraction
- Bidirectional HTML ⇄ Markdown conversion

### Example Code
\`\`\`ts
export const greet = (name: string) => \`Hello, \${name}!\`;
\`\`\`

Check [Local Docs](#features) or \`inline code\` — external images stay blocked by default.
`;

const SAMPLE_HTML = `<h1>Hello Jelly Tools</h1>
<p>Convert <strong>HTML</strong> back into clean <em>Markdown</em> locally.</p>
<ul>
  <li>Zero server uploads</li>
  <li>Instant conversion</li>
</ul>`;

const LOREM_WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt in culpa qui officia deserunt mollit anim id est laborum'
).split(' ');

function generateLorem(unit: 'paragraphs' | 'sentences' | 'words', count: number, startWithLorem: boolean): string {
  const n = Math.min(50, Math.max(1, count));
  const sentence = (seedIdx: number, len = 12) => {
    const words = Array.from({ length: len }, (_, i) => LOREM_WORDS[(seedIdx * 7 + i) % LOREM_WORDS.length]);
    words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
    return `${words.join(' ')}.`;
  };
  if (unit === 'words') {
    const out = Array.from({ length: n }, (_, i) => LOREM_WORDS[i % LOREM_WORDS.length]);
    if (startWithLorem && out.length >= 2) {
      out[0] = 'Lorem';
      out[1] = 'ipsum';
    }
    return out.join(' ');
  }
  if (unit === 'sentences') {
    const out = Array.from({ length: n }, (_, i) => sentence(i, 10 + (i % 6)));
    if (startWithLorem && out.length > 0) out[0] = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.';
    return out.join(' ');
  }
  const paras = Array.from({ length: n }, (_, p) =>
    Array.from({ length: 4 }, (_, s) => sentence(p * 4 + s, 10 + ((p + s) % 7))).join(' ')
  );
  if (startWithLorem && paras.length > 0) {
    paras[0] = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. ' + paras[0];
  }
  return paras.join('\n\n');
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function modeToState(mode: string): {
  tab: WordMdTab;
  mdSub?: 'editor' | 'html' | 'format';
  convDir?: 'md-to-html' | 'html-to-md';
} {
  if (['markdown-editor', 'markdown-preview'].includes(mode)) return { tab: 'markdown' };
  if (mode === 'markdown-to-html') return { tab: 'convert', convDir: 'md-to-html' };
  if (mode === 'html-to-markdown') return { tab: 'convert', convDir: 'html-to-md' };
  if (['markdown-toc', 'markdown-link-extractor', 'markdown-formatter'].includes(mode)) return { tab: 'toclinks' };
  if (mode === 'markdown-diff' || mode === 'text-diff') return { tab: 'diff' };
  if (mode === 'lorem-ipsum') return { tab: 'lorem' };
  if (mode === 'text-redactor') return { tab: 'redactor' };
  return { tab: 'counter' };
}

export const WordMarkdownSuiteEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const init = useMemo(() => modeToState(mode), [mode]);

  const [activeTab, setActiveTab] = useState<WordMdTab>(init.tab);
  const [text, setText] = useState<string>(initialText || SAMPLE_MD);
  const [wpm, setWpm] = useState<number>(225);

  // Convert HTML <-> MD
  const [convDir, setConvDir] = useState<'md-to-html' | 'html-to-md'>(init.convDir ?? 'md-to-html');
  const [htmlInput, setHtmlInput] = useState<string>(SAMPLE_HTML);

  // TOC / Links / Formatter sub-tab
  const [tocMode, setTocMode] = useState<'toc' | 'links' | 'format'>(() =>
    mode === 'markdown-link-extractor' ? 'links' : mode === 'markdown-formatter' ? 'format' : 'toc'
  );

  // Diff
  const [diffLeft, setDiffLeft] = useState<string>('# Release v1.0\n- Fast local tools\n- CSV & JSON support');
  const [diffRight, setDiffRight] = useState<string>('# Release v2.0\n- Fast local tools\n- CSV, JSON & Markdown support\n- Dark mode');
  const [diffType, setDiffType] = useState<'lines' | 'words'>('lines');

  // Lorem
  const [loremUnit, setLoremUnit] = useState<'paragraphs' | 'sentences' | 'words'>('paragraphs');
  const [loremCount, setLoremCount] = useState<number>(3);
  const [loremStart, setLoremStart] = useState<boolean>(true);
  const [loremSeed, setLoremSeed] = useState<number>(0);

  // Redactor
  const [redactText, setRedactText] = useState<string>(
    'Contact Ada Lovelace at ada@northstar.dev or +1 (415) 555-0199.\nServer IP: 192.168.10.42 | SSN: 123-45-6789 | Token: https://secret.dev/t/abc123'
  );
  const [redactEmails, setRedactEmails] = useState(true);
  const [redactPhones, setRedactPhones] = useState(true);
  const [redactIps, setRedactIps] = useState(true);
  const [redactSsn, setRedactSsn] = useState(true);
  const [redactUrls, setRedactUrls] = useState(false);
  const [redactCustom, setRedactCustom] = useState('Ada Lovelace');
  const [redactMask, setRedactMask] = useState<'block' | 'label' | 'stars'>('label');

  useEffect(() => {
    if (!initialFile) return;
    void initialFile.text().then((txt) => setText(txt));
  }, [initialFile]);

  // Text Analyzer stats
  const textStats = useMemo(() => {
    const chars = text.length;
    const charsNoSpaces = text.replace(/\s/g, '').length;
    const wordsList = text.trim() ? text.trim().split(/\s+/) : [];
    const words = wordsList.length;
    const lines = text ? text.split(/\r?\n/).length : 0;
    const nonEmptyLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
    const paragraphs = text.trim() ? text.trim().split(/\n\s*\n/).filter(Boolean).length : 0;
    const sentences = text.trim() ? text.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 0).length : 0;
    const readingSec = Math.ceil((words / Math.max(60, wpm)) * 60);
    const speakingSec = Math.ceil((words / 135) * 60);

    // Flesch Reading Ease
    const syllables = wordsList.reduce((acc, w) => acc + countSyllables(w), 0);
    const flesch =
      words > 0 && sentences > 0
        ? Math.max(0, Math.min(100, 206.835 - 1.015 * (words / sentences) - 84.6 * (syllables / words)))
        : 0;

    // Top words
    const freq = new Map<string, number>();
    for (const rawW of wordsList) {
      const clean = rawW.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      if (clean.length > 2) freq.set(clean, (freq.get(clean) || 0) + 1);
    }
    const topWords = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);

    return {
      chars,
      charsNoSpaces,
      words,
      lines,
      nonEmptyLines,
      paragraphs,
      sentences,
      readingTime: readingSec < 60 ? `${readingSec}s` : `${Math.floor(readingSec / 60)}m ${readingSec % 60}s`,
      speakingTime: speakingSec < 60 ? `${speakingSec}s` : `${Math.floor(speakingSec / 60)}m ${speakingSec % 60}s`,
      flesch: flesch.toFixed(1),
      topWords,
    };
  }, [text, wpm]);

  // Rendered HTML from Markdown
  const renderedHtml = useMemo(() => {
    const raw = marked.parse(text, { async: false }) as string;
    return DOMPurify.sanitize(raw);
  }, [text]);

  // HTML -> Markdown
  const convertedHtmlToMd = useMemo(() => {
    const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
    return td.turndown(htmlInput);
  }, [htmlInput]);

  // Markdown TOC / Links / Formatted
  const mdToc = useMemo(() => {
    const lines = text.split(/\r?\n/);
    let inCode = false;
    const headings: { level: number; title: string; slug: string }[] = [];
    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        inCode = !inCode;
        continue;
      }
      if (inCode) continue;
      const m = line.match(/^(#{1,6})\s+(.+)$/);
      if (m) {
        const title = m[2].replace(/\s+#*$/, '').trim();
        headings.push({ level: m[1].length, title, slug: slugifyHeading(title) });
      }
    }
    return headings.map((h) => `${'  '.repeat(h.level - 1)}- [${h.title}](#${h.slug})`).join('\n');
  }, [text]);

  const mdLinks = useMemo(() => {
    const re = /(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    const out: { isImage: boolean; label: string; url: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      out.push({ isImage: m[1] === '!', label: m[2] || '(untitled)', url: m[3] });
    }
    return out;
  }, [text]);

  const formattedMarkdown = useMemo(() => {
    return text
      .split(/\r?\n/)
      .map((l) => l.replace(/[ \t]+$/, ''))
      .join('\n')
      .replace(/^(#{1,6})([^\s#])/gm, '$1 $2')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n';
  }, [text]);

  const loremOutput = useMemo(() => {
    void loremSeed;
    return generateLorem(loremUnit, loremCount, loremStart);
  }, [loremUnit, loremCount, loremStart, loremSeed]);

  const redactedOutput = useMemo(() => {
    const maskFor = (label: string, orig: string) =>
      redactMask === 'block' ? '█'.repeat(Math.min(12, Math.max(4, orig.length))) : redactMask === 'stars' ? '***' : `[REDACTED_${label}]`;
    let out = redactText;
    if (redactEmails) out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, (m) => maskFor('EMAIL', m));
    if (redactPhones) out = out.replace(/(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{4}/g, (m) => maskFor('PHONE', m));
    if (redactIps) out = out.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (m) => maskFor('IP', m));
    if (redactSsn) out = out.replace(/\b\d{3}-\d{2}-\d{4}\b/g, (m) => maskFor('SSN', m));
    if (redactUrls) out = out.replace(/https?:\/\/[^\s]+/g, (m) => maskFor('URL', m));
    if (redactCustom.trim()) {
      for (const term of redactCustom.split(',').map((s) => s.trim()).filter(Boolean)) {
        const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        out = out.replace(re, (m) => maskFor('TERM', m));
      }
    }
    return out;
  }, [redactText, redactEmails, redactPhones, redactIps, redactSsn, redactUrls, redactCustom, redactMask]);

  const diffChanges = useMemo(
    () => (diffType === 'lines' ? diffLines(diffLeft, diffRight) : diffWords(diffLeft, diffRight)),
    [diffLeft, diffRight, diffType]
  );

  useEffect(() => {
    onStatusChange?.(`${textStats.words} words · ${textStats.chars} chars · ${textStats.readingTime} read`);
  }, [textStats.words, textStats.chars, textStats.readingTime, onStatusChange]);

  const handleSample = useCallback(() => setText(SAMPLE_MD), []);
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
      <div className="brutal-card p-3">
        <BrutalTabs
          tabs={[
            { id: 'counter', label: 'Word & Text Analyzer' },
            { id: 'markdown', label: 'Markdown Studio' },
            { id: 'convert', label: 'MD ⇄ HTML' },
            { id: 'toclinks', label: 'TOC / Links / Format' },
            { id: 'diff', label: 'Text / MD Diff' },
            { id: 'lorem', label: 'Lorem Ipsum' },
            { id: 'redactor', label: 'Text Redactor' },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as WordMdTab)}
        />
      </div>

      {activeTab === 'counter' && (
        <div className="space-y-4">
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 lg:grid-cols-5">
            {[
              ['Words', textStats.words],
              ['Characters', textStats.chars],
              ['No Spaces', textStats.charsNoSpaces],
              ['Sentences', textStats.sentences],
              ['Paragraphs', textStats.paragraphs],
              ['Lines', textStats.lines],
              ['Non-Empty Lines', textStats.nonEmptyLines],
              ['Reading Time', textStats.readingTime],
              ['Speaking Time', textStats.speakingTime],
              ['Flesch Ease', textStats.flesch],
            ].map(([k, v]) => (
              <div key={String(k)} className="brutal-card p-3">
                <div className="mono-label text-[var(--ink-3)]">{k}</div>
                <div className="mt-1 font-mono text-lg font-black">{v}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="brutal-card overflow-hidden lg:col-span-8">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Text Input</span>
                <div className="flex items-center gap-2">
                  <span className="mono-label text-[var(--ink-3)]">WPM</span>
                  <input
                    type="number"
                    min={80}
                    max={600}
                    value={wpm}
                    onChange={(e) => setWpm(Number(e.target.value) || 225)}
                    className="brutal-input w-20 py-0.5 font-mono text-xs"
                  />
                </div>
              </div>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs leading-relaxed outline-none"
              />
            </div>

            <div className="brutal-card p-3 space-y-2 lg:col-span-4">
              <div className="mono-label text-[var(--ink-2)]">Top Keywords (&gt;2 chars)</div>
              {textStats.topWords.length === 0 ? (
                <div className="text-xs text-[var(--ink-3)]">Type more text to see keyword frequency.</div>
              ) : (
                <div className="space-y-1.5 font-mono text-xs">
                  {textStats.topWords.map(([word, count]) => (
                    <div key={word} className="flex items-center justify-between rounded border border-[var(--line-soft)] bg-[var(--field)] px-2.5 py-1">
                      <span className="font-bold">{word}</span>
                      <span className="rounded bg-[var(--cat-soft)] px-1.5 py-0.5 font-black">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'markdown' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="brutal-card overflow-hidden">
            <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Markdown Editor</span>
              <div className="flex gap-1.5">
                <CopyButton text={text} label="Copy MD" />
                <DownloadButton
                  filename="document.md"
                  label="Save .md"
                  getBlob={() => new Blob([text], { type: 'text/markdown;charset=utf-8' })}
                />
              </div>
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={18}
              spellCheck={false}
              className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs leading-relaxed outline-none"
            />
          </div>

          <div className="brutal-card overflow-hidden">
            <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Sanitized Preview</span>
              <CopyButton text={renderedHtml} label="Copy HTML" />
            </div>
            <div
              className="prose prose-sm max-h-[430px] max-w-none overflow-auto bg-[var(--surface)] p-4 text-sm leading-relaxed [&_h1]:text-xl [&_h1]:font-black [&_h2]:text-lg [&_h2]:font-bold [&_h3]:font-bold [&_pre]:rounded [&_pre]:border [&_pre]:border-[var(--ink)] [&_pre]:bg-[var(--field)] [&_pre]:p-2.5 [&_code]:font-mono [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          </div>
        </div>
      )}

      {activeTab === 'convert' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'md-to-html', label: 'Markdown → HTML' },
                { id: 'html-to-md', label: 'HTML → Markdown' },
              ]}
              active={convDir}
              onChange={(id) => setConvDir(id as typeof convDir)}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  {convDir === 'md-to-html' ? 'Input Markdown' : 'Input HTML'}
                </span>
              </div>
              <textarea
                value={convDir === 'md-to-html' ? text : htmlInput}
                onChange={(e) => (convDir === 'md-to-html' ? setText(e.target.value) : setHtmlInput(e.target.value))}
                rows={15}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={convDir === 'md-to-html' ? 'HTML Output' : 'Markdown Output'}
              code={convDir === 'md-to-html' ? renderedHtml : convertedHtmlToMd}
              filename={convDir === 'md-to-html' ? 'output.html' : 'output.md'}
              maxHeight="360px"
            />
          </div>
        </div>
      )}

      {activeTab === 'toclinks' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'toc', label: 'Markdown TOC' },
                { id: 'links', label: `Link Extractor (${mdLinks.length})` },
                { id: 'format', label: 'Markdown Formatter' },
              ]}
              active={tocMode}
              onChange={(id) => setTocMode(id as typeof tocMode)}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Markdown Source</span>
              </div>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={14}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            {tocMode === 'links' ? (
              <CodeOutput
                title={`Extracted Links (${mdLinks.length})`}
                code={
                  mdLinks.map((l) => `${l.isImage ? '[IMG] ' : ''}${l.label} -> ${l.url}`).join('\n') ||
                  '// No markdown links found'
                }
                filename="links.txt"
                maxHeight="340px"
              />
            ) : (
              <CodeOutput
                title={tocMode === 'toc' ? 'Generated Table of Contents' : 'Formatted Markdown'}
                code={tocMode === 'toc' ? mdToc || '// No headings found' : formattedMarkdown}
                filename={tocMode === 'toc' ? 'toc.md' : 'formatted.md'}
                maxHeight="340px"
              />
            )}
          </div>
        </div>
      )}

      {activeTab === 'diff' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'lines', label: 'Line Diff' },
                { id: 'words', label: 'Word Diff' },
              ]}
              active={diffType}
              onChange={(id) => setDiffType(id as 'lines' | 'words')}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Original Text</span>
              </div>
              <textarea
                value={diffLeft}
                onChange={(e) => setDiffLeft(e.target.value)}
                rows={10}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Revised Text</span>
              </div>
              <textarea
                value={diffRight}
                onChange={(e) => setDiffRight(e.target.value)}
                rows={10}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
          </div>
          <div className="brutal-card overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Diff Output</span>
            </div>
            <div className="max-h-[300px] overflow-auto bg-[var(--field)] p-3 font-mono text-xs">
              {diffType === 'lines' ? (
                diffChanges.map((part, idx) => (
                  <pre
                    key={idx}
                    className={`m-0 whitespace-pre-wrap px-2 py-0.5 ${
                      part.added
                        ? 'bg-[color-mix(in_srgb,var(--success)_18%,transparent)] text-[var(--success)]'
                        : part.removed
                        ? 'bg-[color-mix(in_srgb,var(--danger)_18%,transparent)] text-[var(--danger)]'
                        : 'text-[var(--ink-2)]'
                    }`}
                  >
                    {part.value
                      .split('\n')
                      .filter((l, li, arr) => li < arr.length - 1 || l !== '')
                      .map((l) => `${part.added ? '+ ' : part.removed ? '- ' : '  '}${l}`)
                      .join('\n')}
                  </pre>
                ))
              ) : (
                <div className="whitespace-pre-wrap">
                  {diffChanges.map((part, idx) => (
                    <span
                      key={idx}
                      className={
                        part.added
                          ? 'bg-[color-mix(in_srgb,var(--success)_24%,transparent)] text-[var(--success)] font-bold'
                          : part.removed
                          ? 'bg-[color-mix(in_srgb,var(--danger)_24%,transparent)] text-[var(--danger)] line-through'
                          : ''
                      }
                    >
                      {part.value}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'lorem' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalSelect label="Unit" value={loremUnit} onChange={(e) => setLoremUnit(e.target.value as typeof loremUnit)}>
                <option value="paragraphs">Paragraphs</option>
                <option value="sentences">Sentences</option>
                <option value="words">Words</option>
              </BrutalSelect>
              <BrutalInput
                label="Count"
                type="number"
                min={1}
                max={50}
                value={loremCount}
                onChange={(e) => setLoremCount(Number(e.target.value) || 3)}
                className="w-24 font-mono"
              />
              <BrutalToggle label='Start with "Lorem ipsum"' checked={loremStart} onChange={setLoremStart} />
            </div>
            <BrutalButton size="sm" variant="accent" onClick={() => setLoremSeed((s) => s + 1)}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </BrutalButton>
          </div>
          <CodeOutput title="Generated Lorem Ipsum" code={loremOutput} filename="lorem.txt" />
        </div>
      )}

      {activeTab === 'redactor' && (
        <div className="space-y-4">
          <div className="brutal-card space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-5">
              <BrutalToggle label="Emails" checked={redactEmails} onChange={setRedactEmails} />
              <BrutalToggle label="Phones" checked={redactPhones} onChange={setRedactPhones} />
              <BrutalToggle label="IPv4" checked={redactIps} onChange={setRedactIps} />
              <BrutalToggle label="SSN" checked={redactSsn} onChange={setRedactSsn} />
              <BrutalToggle label="URLs" checked={redactUrls} onChange={setRedactUrls} />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <BrutalInput
                  label="Custom terms to redact (comma-separated)"
                  value={redactCustom}
                  onChange={(e) => setRedactCustom(e.target.value)}
                />
              </div>
              <BrutalSelect label="Mask style" value={redactMask} onChange={(e) => setRedactMask(e.target.value as typeof redactMask)}>
                <option value="label">[REDACTED_TYPE]</option>
                <option value="block">█████</option>
                <option value="stars">***</option>
              </BrutalSelect>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Input Text</span>
              </div>
              <textarea
                value={redactText}
                onChange={(e) => setRedactText(e.target.value)}
                rows={10}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title="Redacted Output" code={redactedOutput} filename="redacted.txt" maxHeight="320px" />
          </div>
        </div>
      )}
    </div>
  );
};

export default WordMarkdownSuiteEngine;
