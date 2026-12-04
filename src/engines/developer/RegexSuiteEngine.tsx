import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, BookOpen, Sparkles } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type RegexTab = 'tester' | 'library' | 'escape' | 'splitter' | 'extractor';

interface RegexPreset {
  name: string;
  pattern: string;
  flags: string;
  sample: string;
  notes: string;
}

const REGEX_LIBRARY: RegexPreset[] = [
  {
    name: 'Email Address',
    pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}',
    flags: 'g',
    sample: 'Contact ada@northstar.dev or support+billing@acme.co.uk today.',
    notes: 'Matches standard local@domain.tld addresses.',
  },
  {
    name: 'HTTP / HTTPS URL',
    pattern: 'https?:\\/\\/(www\\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\\.[a-zA-Z0-9()]{1,6}\\b([-a-zA-Z0-9()@:%_+.~#?&/=]*)',
    flags: 'g',
    sample: 'Docs: https://jellytools.qiwihui.com/tools/regex-tester?tab=library and http://localhost:3000/api',
    notes: 'Matches HTTP/HTTPS URLs with paths and query parameters.',
  },
  {
    name: 'IPv4 Address',
    pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b',
    flags: 'g',
    sample: 'Gateways: 192.168.1.1, 10.0.0.254, invalid 999.1.1.1',
    notes: 'Validates octets 0-255.',
  },
  {
    name: 'UUID (v1-v5)',
    pattern: '[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}',
    flags: 'gi',
    sample: 'IDs: 550e8400-e29b-41d4-a716-446655440000 and 123e4567-e89b-12d3-a456-426614174000',
    notes: 'RFC 4122 UUID format.',
  },
  {
    name: 'Semantic Version (SemVer)',
    pattern: 'v?(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<prerelease>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?(?:\\+(?<build>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?',
    flags: 'g',
    sample: 'Releases: v1.4.2, 2.0.0-alpha.1+build.42, 0.9.12',
    notes: 'Uses named capture groups for major/minor/patch/prerelease/build.',
  },
  {
    name: 'ISO 8601 Date (YYYY-MM-DD)',
    pattern: '\\b(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])\\b',
    flags: 'g',
    sample: 'Milestones: 2026-01-15, 2026-12-04, invalid 2026-13-40',
    notes: 'Captures year, month, and day groups.',
  },
  {
    name: 'Hex Color (#RGB / #RRGGBB)',
    pattern: '#(?:[0-9a-fA-F]{3}){1,2}\\b',
    flags: 'g',
    sample: 'Palette: #3554f5, #fff, #fa9387, #12804a',
    notes: 'Matches 3- or 6-digit CSS hex colors.',
  },
  {
    name: 'JWT Token',
    pattern: 'eyJ[A-Za-z0-9_-]+\\.eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+',
    flags: 'g',
    sample: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
    notes: 'Matches 3-segment base64url JWT strings.',
  },
];

function modeToTab(mode?: string): RegexTab {
  switch (mode) {
    case 'regex-library':
      return 'library';
    case 'regex-escape':
      return 'escape';
    case 'regex-splitter':
      return 'splitter';
    case 'regex-match-extractor':
      return 'extractor';
    default:
      return 'tester';
  }
}

export const RegexSuiteEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const [activeTab, setActiveTab] = useState<RegexTab>(() => modeToTab(mode));

  const [pattern, setPattern] = useState<string>('(?<user>[a-zA-Z0-9._%+-]+)@(?<domain>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})');
  const [flags, setFlags] = useState<Record<'g' | 'i' | 'm' | 's' | 'u', boolean>>({
    g: true,
    i: false,
    m: true,
    s: false,
    u: false,
  });
  const [testText, setTestText] = useState<string>(
    initialText ||
      'Send reports to ada@northstar.dev, grace@systems.org, and alan.turing@bletchley.ac.uk.\nIgnore invalid@localhost.'
  );
  const [replaceTpl, setReplaceTpl] = useState<string>('$<user> [at] $<domain>');
  const [showReplace, setShowReplace] = useState(false);

  // Escape state
  const [escapeInput, setEscapeInput] = useState('https://api.example.com/v1/users?role=admin&active=true (prod)');

  // Splitter state
  const [splitPattern, setSplitPattern] = useState('[,;|\\s]+');
  const [splitInput, setSplitInput] = useState('alpha, beta; gamma | delta\nepsilon');
  const [splitFormat, setSplitFormat] = useState<'lines' | 'json'>('lines');

  // Extractor state
  const [extractGroup, setExtractGroup] = useState<string>('0');
  const [extractUnique, setExtractUnique] = useState<boolean>(true);
  const [extractFormat, setExtractFormat] = useState<'lines' | 'json' | 'csv'>('lines');

  const flagString = useMemo(
    () => (['g', 'i', 'm', 's', 'u'] as const).filter((f) => flags[f]).join(''),
    [flags]
  );

  const regexCompile = useMemo(() => {
    if (!pattern) return { regex: null as RegExp | null, error: null as string | null };
    try {
      return { regex: new RegExp(pattern, flagString), error: null };
    } catch (e) {
      return { regex: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [pattern, flagString]);

  const matches = useMemo(() => {
    if (!regexCompile.regex) return [];
    const out: {
      index: number;
      end: number;
      text: string;
      groups: string[];
      named: Record<string, string>;
    }[] = [];
    const re = new RegExp(
      regexCompile.regex.source,
      regexCompile.regex.flags.includes('g') ? regexCompile.regex.flags : `${regexCompile.regex.flags}g`
    );
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = re.exec(testText)) !== null && guard < 2000) {
      guard += 1;
      out.push({
        index: m.index,
        end: m.index + m[0].length,
        text: m[0],
        groups: m.slice(1),
        named: m.groups ? { ...m.groups } : {},
      });
      if (m[0].length === 0) re.lastIndex += 1;
      if (!flags.g) break;
    }
    return out;
  }, [regexCompile.regex, testText, flags.g]);

  const highlightedSegments = useMemo(() => {
    if (matches.length === 0) return [{ text: testText, matchIdx: -1 }];
    const segs: { text: string; matchIdx: number }[] = [];
    let cursor = 0;
    matches.forEach((m, idx) => {
      if (m.index > cursor) segs.push({ text: testText.slice(cursor, m.index), matchIdx: -1 });
      if (m.end > m.index) segs.push({ text: testText.slice(m.index, m.end), matchIdx: idx });
      cursor = Math.max(cursor, m.end);
    });
    if (cursor < testText.length) segs.push({ text: testText.slice(cursor), matchIdx: -1 });
    return segs;
  }, [matches, testText]);

  const replacedOutput = useMemo(() => {
    if (!regexCompile.regex) return '';
    try {
      return testText.replace(regexCompile.regex, replaceTpl);
    } catch {
      return '';
    }
  }, [regexCompile.regex, testText, replaceTpl]);

  const escapedString = useMemo(
    () => escapeInput.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    [escapeInput]
  );

  const splitOutput = useMemo(() => {
    try {
      const re = new RegExp(splitPattern, flags.i ? 'i' : '');
      const parts = splitInput.split(re);
      return splitFormat === 'json' ? JSON.stringify(parts, null, 2) : parts.join('\n');
    } catch (e) {
      return `// Invalid split regex: ${e instanceof Error ? e.message : String(e)}`;
    }
  }, [splitPattern, splitInput, splitFormat, flags.i]);

  const extractedOutput = useMemo(() => {
    const gIdx = Number(extractGroup);
    let values = matches.map((m) => (gIdx === 0 ? m.text : m.groups[gIdx - 1] ?? ''));
    if (extractUnique) values = Array.from(new Set(values));
    if (extractFormat === 'json') return JSON.stringify(values, null, 2);
    if (extractFormat === 'csv') return values.map((v) => `"${v.replace(/"/g, '""')}"`).join(',');
    return values.join('\n');
  }, [matches, extractGroup, extractUnique, extractFormat]);

  useEffect(() => {
    if (regexCompile.error) {
      onStatusChange?.(`Regex error: ${regexCompile.error}`);
    } else {
      onStatusChange?.(`${matches.length} match(es) · /${pattern}/${flagString}`);
    }
  }, [regexCompile.error, matches.length, pattern, flagString, onStatusChange]);

  const loadPreset = useCallback((p: RegexPreset) => {
    setPattern(p.pattern);
    setFlags({
      g: p.flags.includes('g'),
      i: p.flags.includes('i'),
      m: p.flags.includes('m'),
      s: p.flags.includes('s'),
      u: p.flags.includes('u'),
    });
    setTestText(p.sample);
    setActiveTab('tester');
  }, []);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={() => loadPreset(REGEX_LIBRARY[0])}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>Sample</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, loadPreset]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3 space-y-3">
        <BrutalTabs
          tabs={[
            { id: 'tester', label: 'Regex Tester' },
            { id: 'library', label: 'Pattern Library' },
            { id: 'extractor', label: 'Match Extractor' },
            { id: 'splitter', label: 'Regex Splitter' },
            { id: 'escape', label: 'Regex Escape' },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as RegexTab)}
        />

        {(activeTab === 'tester' || activeTab === 'extractor') && (
          <div className="space-y-2 border-t border-[var(--line-soft)] pt-2.5">
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[240px]">
                <BrutalInput
                  label="Regular Expression Pattern"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  className="font-mono"
                  placeholder="Enter regex pattern..."
                />
              </div>
              <div className="flex items-center gap-1 pb-0.5">
                {(['g', 'i', 'm', 's', 'u'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFlags((prev) => ({ ...prev, [f]: !prev[f] }))}
                    title={`Flag /${f}`}
                    className={`h-9 w-9 cursor-pointer rounded-[var(--r-sm)] border-[var(--bw)] font-mono text-xs font-black ${
                      flags[f]
                        ? 'border-[var(--ink)] bg-[var(--cat)] text-[#1f1e1a]'
                        : 'border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink-3)]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            {regexCompile.error && (
              <div className="flex items-center gap-2 rounded border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] px-3 py-1.5 font-mono text-xs text-[var(--danger)]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{regexCompile.error}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {activeTab === 'tester' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Test String</span>
                <BrutalToggle label="Replace" checked={showReplace} onChange={setShowReplace} />
              </div>
              <textarea
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                rows={9}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs leading-relaxed outline-none"
              />
            </div>

            <div className="brutal-card overflow-hidden">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  Highlighted Matches ({matches.length})
                </span>
              </div>
              <div className="min-h-[190px] max-h-[280px] overflow-auto whitespace-pre-wrap break-words bg-[var(--field)] p-3 font-mono text-xs leading-relaxed">
                {highlightedSegments.map((seg, i) =>
                  seg.matchIdx === -1 ? (
                    <span key={i}>{seg.text}</span>
                  ) : (
                    <mark
                      key={i}
                      className="rounded-sm border border-[var(--ink)] bg-[var(--cat)] px-0.5 text-[#1f1e1a] font-bold"
                      title={`Match #${seg.matchIdx + 1}`}
                    >
                      {seg.text}
                    </mark>
                  )
                )}
              </div>
            </div>
          </div>

          {showReplace && (
            <div className="space-y-3">
              <div className="brutal-card p-3">
                <BrutalInput
                  label="Replacement Template (supports $1, $&, $<groupName>)"
                  value={replaceTpl}
                  onChange={(e) => setReplaceTpl(e.target.value)}
                  className="font-mono"
                />
              </div>
              <CodeOutput title="Replaced Output" code={replacedOutput} filename="replaced.txt" />
            </div>
          )}

          <div className="brutal-card overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Match Details & Capture Groups</span>
            </div>
            <div className="max-h-[260px] overflow-auto">
              {matches.length === 0 ? (
                <div className="p-4 text-xs text-[var(--ink-3)]">No matches found.</div>
              ) : (
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="bg-[var(--surface-2)]">
                    <tr>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">#</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">Span</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">Full Match</th>
                      <th className="border-b border-[var(--ink)] px-3 py-1.5">Groups</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches.map((m, i) => (
                      <tr key={i} className="border-b border-[var(--line-soft)]">
                        <td className="border-r border-[var(--line-soft)] px-3 py-1.5">{i + 1}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-1.5 text-[var(--ink-3)]">
                          {m.index}..{m.end}
                        </td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-1.5 font-bold">{m.text}</td>
                        <td className="px-3 py-1.5">
                          {Object.keys(m.named).length > 0
                            ? JSON.stringify(m.named)
                            : m.groups.length > 0
                            ? m.groups.map((g, gi) => `$${gi + 1}=${g}`).join(', ')
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'library' && (
        <div className="grid gap-3 md:grid-cols-2">
          {REGEX_LIBRARY.map((item) => (
            <div key={item.name} className="brutal-card p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-black text-sm">
                  <BookOpen className="h-4 w-4" />
                  <span>{item.name}</span>
                </div>
                <BrutalButton size="sm" variant="accent" onClick={() => loadPreset(item)}>
                  Use in Tester
                </BrutalButton>
              </div>
              <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2 font-mono text-xs break-all">
                /{item.pattern}/{item.flags}
              </div>
              <div className="text-xs text-[var(--ink-2)]">{item.notes}</div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'extractor' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalInput
                label="Capture Group (0 = full match)"
                type="number"
                min={0}
                max={20}
                value={extractGroup}
                onChange={(e) => setExtractGroup(e.target.value)}
                className="w-36 font-mono"
              />
              <BrutalSelect
                label="Output Format"
                value={extractFormat}
                onChange={(e) => setExtractFormat(e.target.value as typeof extractFormat)}
              >
                <option value="lines">One per line</option>
                <option value="json">JSON Array</option>
                <option value="csv">CSV Line</option>
              </BrutalSelect>
            </div>
            <BrutalToggle label="Deduplicate matches" checked={extractUnique} onChange={setExtractUnique} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Source Text</span>
              </div>
              <textarea
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={`Extracted Matches (${matches.length})`}
              code={extractedOutput}
              filename={extractFormat === 'json' ? 'matches.json' : 'matches.txt'}
            />
          </div>
        </div>
      )}

      {activeTab === 'splitter' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end gap-3 p-3">
            <div className="flex-1 min-w-[200px]">
              <BrutalInput
                label="Split Delimiter Regex"
                value={splitPattern}
                onChange={(e) => setSplitPattern(e.target.value)}
                className="font-mono"
              />
            </div>
            <BrutalSelect
              label="Format"
              value={splitFormat}
              onChange={(e) => setSplitFormat(e.target.value as 'lines' | 'json')}
            >
              <option value="lines">Lines</option>
              <option value="json">JSON Array</option>
            </BrutalSelect>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Input Text</span>
              </div>
              <textarea
                value={splitInput}
                onChange={(e) => setSplitInput(e.target.value)}
                rows={10}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title="Split Parts" code={splitOutput} filename="split.txt" />
          </div>
        </div>
      )}

      {activeTab === 'escape' && (
        <div className="space-y-4">
          <div className="brutal-card p-3 space-y-2">
            <div className="mono-label text-[var(--ink-2)]">Literal Text to Escape for Regex</div>
            <textarea
              value={escapeInput}
              onChange={(e) => setEscapeInput(e.target.value)}
              rows={5}
              className="brutal-textarea w-full font-mono text-xs"
            />
          </div>
          <CodeOutput title="Escaped Regex Pattern" code={escapedString} filename="escaped-regex.txt" />
        </div>
      )}
    </div>
  );
};

export default RegexSuiteEngine;
