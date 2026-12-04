import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import yaml from 'js-yaml';
import { format as formatSql, type SqlLanguage } from 'sql-formatter';
import { diffLines, diffWords } from 'diff';
import { AlertCircle, CheckCircle2, Play, Sparkles } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  DownloadButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type CodeTab = 'format' | 'sqltools' | 'playground' | 'diff' | 'code2img';
type FormatLang = 'sql' | 'html' | 'css' | 'xml' | 'yaml';

const SAMPLES: Record<FormatLang, string> = {
  sql: `SELECT u.id, u.email, COUNT(o.id) AS total_orders, SUM(o.amount) AS revenue FROM users u LEFT JOIN orders o ON o.user_id = u.id WHERE u.active = true AND o.created_at >= '2026-01-01' GROUP BY u.id, u.email ORDER BY revenue DESC LIMIT 20;`,
  html: `<div class="card"><header><h1>Jelly Tools</h1><p>Local tools</p></header><main><button type="button" class="btn">Run</button></main></div>`,
  css: `.card { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 2px solid #2b2a27; border-radius: 6px; background: #f8f5ee; } .card:hover { transform: translate(-2px, -2px); }`,
  xml: `<catalog><book id="bk101"><author>Ada Lovelace</author><title>Notes on the Analytical Engine</title><year>1843</year></book></catalog>`,
  yaml: `service:   jellytools\nversion: 2.0\nfeatures:\n  - json\n  -   csv\n  - sql\nlimits:\n    timeoutMs: 5000\n    retries: 3\n`,
};

function formatHtmlSimple(html: string, indentStr = '  '): string {
  const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const tokens = html
    .replace(/>\s+</g, '><')
    .replace(/</g, '\n<')
    .replace(/>/g, '>\n')
    .split('\n')
    .map((t) => t.trim())
    .filter(Boolean);
  let depth = 0;
  const lines: string[] = [];
  for (const tok of tokens) {
    if (tok.startsWith('</')) {
      depth = Math.max(0, depth - 1);
      lines.push(`${indentStr.repeat(depth)}${tok}`);
    } else if (tok.startsWith('<') && !tok.startsWith('<!') && !tok.startsWith('<?')) {
      const tagMatch = tok.match(/^<([a-zA-Z0-9:-]+)/);
      const tag = tagMatch ? tagMatch[1].toLowerCase() : '';
      const selfClosing = tok.endsWith('/>') || voidTags.has(tag);
      lines.push(`${indentStr.repeat(depth)}${tok}`);
      if (!selfClosing) depth += 1;
    } else {
      lines.push(`${indentStr.repeat(depth)}${tok}`);
    }
  }
  return lines.join('\n');
}

function minifyHtmlSimple(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function formatCssSimple(css: string, indentStr = '  '): string {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim();
  let depth = 0;
  let out = '';
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '{') {
      depth += 1;
      out = out.trimEnd() + ' {\n' + indentStr.repeat(depth);
    } else if (ch === '}') {
      depth = Math.max(0, depth - 1);
      out = out.trimEnd() + '\n' + indentStr.repeat(depth) + '}\n' + (depth === 0 ? '\n' : indentStr.repeat(depth));
    } else if (ch === ';') {
      out = out.trimEnd() + ';\n' + indentStr.repeat(depth);
    } else {
      out += ch;
    }
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

function minifyCssSimple(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function validateAndFormatXml(xmlText: string, minify: boolean): { ok: boolean; output: string; error: string | null } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const errNode = doc.querySelector('parsererror');
  if (errNode) {
    return { ok: false, output: '', error: errNode.textContent?.trim() || 'XML syntax error' };
  }
  if (minify) {
    return {
      ok: true,
      output: xmlText.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim(),
      error: null,
    };
  }
  return { ok: true, output: formatHtmlSimple(xmlText, '  '), error: null };
}

function modeToState(mode: string): {
  tab: CodeTab;
  lang: FormatLang;
  action: 'format' | 'minify';
  pgLang: 'html' | 'css' | 'js';
  sqlTool: 'insert' | 'in-clause';
} {
  if (mode === 'diff-checker') return { tab: 'diff', lang: 'sql', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'code-to-image') return { tab: 'code2img', lang: 'sql', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'html-playground') return { tab: 'playground', lang: 'html', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'css-playground') return { tab: 'playground', lang: 'css', action: 'format', pgLang: 'css', sqlTool: 'insert' };
  if (mode === 'javascript-playground') return { tab: 'playground', lang: 'html', action: 'format', pgLang: 'js', sqlTool: 'insert' };
  if (mode === 'sql-insert-generator') return { tab: 'sqltools', lang: 'sql', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'sql-in-clause') return { tab: 'sqltools', lang: 'sql', action: 'format', pgLang: 'html', sqlTool: 'in-clause' };
  if (mode === 'html-minifier') return { tab: 'format', lang: 'html', action: 'minify', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'html-formatter') return { tab: 'format', lang: 'html', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'css-minifier') return { tab: 'format', lang: 'css', action: 'minify', pgLang: 'css', sqlTool: 'insert' };
  if (mode === 'css-formatter') return { tab: 'format', lang: 'css', action: 'format', pgLang: 'css', sqlTool: 'insert' };
  if (mode === 'sql-minifier') return { tab: 'format', lang: 'sql', action: 'minify', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'yaml-formatter') return { tab: 'format', lang: 'yaml', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  if (mode === 'xml-formatter' || mode === 'xml-validator') return { tab: 'format', lang: 'xml', action: 'format', pgLang: 'html', sqlTool: 'insert' };
  return { tab: 'format', lang: 'sql', action: 'format', pgLang: 'html', sqlTool: 'insert' };
}

export const CodeFormatPlaygroundEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const init = useMemo(() => modeToState(mode), [mode]);

  const [activeTab, setActiveTab] = useState<CodeTab>(init.tab);
  const [formatLang, setFormatLang] = useState<FormatLang>(init.lang);
  const [formatAction, setFormatAction] = useState<'format' | 'minify'>(init.action);
  const [sqlDialect, setSqlDialect] = useState<SqlLanguage>('postgresql');
  const [formatInput, setFormatInput] = useState<string>(initialText || SAMPLES[init.lang]);

  // SQL Tools
  const [sqlToolMode, setSqlToolMode] = useState<'insert' | 'in-clause'>(init.sqlTool);
  const [inListText, setInListText] = useState('user_101\nuser_102\nuser_103\nuser_102');
  const [inColName, setInColName] = useState('user_id');
  const [inQuoteStrings, setInQuoteStrings] = useState(true);
  const [insertTable, setInsertTable] = useState('products');
  const [insertJson, setInsertJson] = useState(
    JSON.stringify(
      [
        { id: 1, sku: 'KB-01', price: 129.99, active: true },
        { id: 2, sku: 'MS-04', price: 59.5, active: false },
      ],
      null,
      2
    )
  );

  // Playground
  const [pgHtml, setPgHtml] = useState('<div class="box">\n  <h2>Hello Jelly Tools</h2>\n  <button id="btn">Click me</button>\n</div>');
  const [pgCss, setPgCss] = useState('.box {\n  font-family: system-ui;\n  padding: 20px;\n  border: 2px solid #2b2a27;\n  border-radius: 8px;\n  background: #fadd7c;\n}\nbutton {\n  margin-top: 8px;\n  padding: 6px 12px;\n  font-weight: 700;\n  cursor: pointer;\n}');
  const [pgJs, setPgJs] = useState("const btn = document.getElementById('btn');\nconsole.log('Playground initialized');\nif (btn) {\n  btn.addEventListener('click', () => console.log('Button clicked at', new Date().toLocaleTimeString()));\n}");
  const [pgLogs, setPgLogs] = useState<string[]>([]);
  const [pgRunKey, setPgRunKey] = useState(0);

  // Diff Checker
  const [diffLeft, setDiffLeft] = useState('function greet(name) {\n  console.log("Hi " + name);\n  return true;\n}');
  const [diffRight, setDiffRight] = useState('function greet(name, excited = true) {\n  const mark = excited ? "!" : ".";\n  console.log(`Hello ${name}${mark}`);\n  return true;\n}');
  const [diffGranularity, setDiffGranularity] = useState<'lines' | 'words'>('lines');

  // Code to Image
  const [c2iCode, setC2iCode] = useState('const sum = (arr: number[]) =>\n  arr.reduce((acc, n) => acc + n, 0);\n\nconsole.log(sum([1, 2, 3, 4]));');
  const [c2iTitle, setC2iTitle] = useState('sum.ts');
  const [c2iTheme, setC2iTheme] = useState<'dark' | 'light' | 'brutal'>('dark');
  const [c2iPadding, setC2iPadding] = useState(36);
  const [c2iFontSize, setC2iFontSize] = useState(14);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Format output calculation
  const formatResult = useMemo(() => {
    try {
      if (formatLang === 'sql') {
        if (formatAction === 'minify') {
          return {
            ok: true,
            output: formatInput.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim(),
            error: null,
          };
        }
        return {
          ok: true,
          output: formatSql(formatInput, { language: sqlDialect, tabWidth: 2, keywordCase: 'upper' }),
          error: null,
        };
      }
      if (formatLang === 'html') {
        return {
          ok: true,
          output: formatAction === 'minify' ? minifyHtmlSimple(formatInput) : formatHtmlSimple(formatInput),
          error: null,
        };
      }
      if (formatLang === 'css') {
        return {
          ok: true,
          output: formatAction === 'minify' ? minifyCssSimple(formatInput) : formatCssSimple(formatInput),
          error: null,
        };
      }
      if (formatLang === 'xml') {
        return validateAndFormatXml(formatInput, formatAction === 'minify');
      }
      // yaml
      const loaded = yaml.load(formatInput);
      return {
        ok: true,
        output: yaml.dump(loaded, { indent: 2, lineWidth: 100 }),
        error: null,
      };
    } catch (e) {
      return { ok: false, output: '', error: e instanceof Error ? e.message : String(e) };
    }
  }, [formatLang, formatAction, formatInput, sqlDialect]);

  // SQL Tools output
  const sqlToolsOutput = useMemo(() => {
    if (sqlToolMode === 'in-clause') {
      const items = Array.from(
        new Set(
          inListText
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      if (items.length === 0) return '-- Enter values above';
      const formatted = items.map((item) =>
        inQuoteStrings || Number.isNaN(Number(item)) ? `'${item.replace(/'/g, "''")}'` : item
      );
      return `${inColName || 'id'} IN (\n  ${formatted.join(',\n  ')}\n)`;
    }
    try {
      const parsed = JSON.parse(insertJson);
      const arr = (Array.isArray(parsed) ? parsed : [parsed]) as Record<string, unknown>[];
      if (!arr.length || typeof arr[0] !== 'object' || arr[0] === null) return '-- Provide a JSON array of objects';
      const cols = Array.from(new Set(arr.flatMap((r) => Object.keys(r))));
      const values = arr
        .map((r) => {
          const cells = cols.map((c) => {
            const v = r[c];
            if (v === null || v === undefined) return 'NULL';
            if (typeof v === 'number') return String(v);
            if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
            return `'${String(v).replace(/'/g, "''")}'`;
          });
          return `  (${cells.join(', ')})`;
        })
        .join(',\n');
      return `INSERT INTO ${insertTable || 'my_table'} (${cols.join(', ')}) VALUES\n${values};`;
    } catch (e) {
      return `-- Invalid JSON: ${e instanceof Error ? e.message : String(e)}`;
    }
  }, [sqlToolMode, inListText, inColName, inQuoteStrings, insertTable, insertJson]);

  // Playground iframe srcDoc & message listener
  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      if (ev.data && ev.data.__qiwihuiLog) {
        setPgLogs((prev) => [...prev.slice(-80), String(ev.data.__qiwihuiLog)]);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  const playgroundSrcDoc = useMemo(() => {
    return `<!doctype html><html><head><style>${pgCss}</style></head><body>${pgHtml}<script>
(function(){
  const send = (lvl, args) => {
    const msg = Array.from(args).map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
    window.parent.postMessage({ __qiwihuiLog: '[' + lvl + '] ' + msg }, '*');
  };
  console.log = function(){ send('log', arguments); };
  console.warn = function(){ send('warn', arguments); };
  console.error = function(){ send('error', arguments); };
  window.onerror = function(m){ send('error', [m]); };
  try { ${pgJs} } catch (e) { send('error', [e && e.message ? e.message : String(e)]); }
})();
</script></body></html>`;
  }, [pgHtml, pgCss, pgJs, pgRunKey]);

  // Diff computation
  const diffChanges = useMemo(() => {
    return diffGranularity === 'lines' ? diffLines(diffLeft, diffRight) : diffWords(diffLeft, diffRight);
  }, [diffLeft, diffRight, diffGranularity]);

  // Code to Image Canvas rendering
  useEffect(() => {
    if (activeTab !== 'code2img') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const lines = c2iCode.split('\n');
    const lineHeight = Math.round(c2iFontSize * 1.55);
    const font = `500 ${c2iFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.font = font;
    const maxLineW = Math.max(240, ...lines.map((l) => ctx.measureText(l).width));
    const cardW = Math.ceil(maxLineW + 48);
    const headerH = 38;
    const cardH = headerH + lines.length * lineHeight + 24;
    const W = cardW + c2iPadding * 2;
    const H = cardH + c2iPadding * 2;

    const dpr = 2;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.scale(dpr, dpr);

    // Outer background
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (c2iTheme === 'dark') {
      grad.addColorStop(0, '#8196f5');
      grad.addColorStop(1, '#c9bcf5');
    } else if (c2iTheme === 'light') {
      grad.addColorStop(0, '#fadd7c');
      grad.addColorStop(1, '#8be4b6');
    } else {
      grad.addColorStop(0, '#eee9df');
      grad.addColorStop(1, '#e4ddd0');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Card shadow + box
    ctx.fillStyle = '#2b2a27';
    ctx.fillRect(c2iPadding + 6, c2iPadding + 6, cardW, cardH);

    ctx.fillStyle = c2iTheme === 'dark' ? '#1c1c1a' : '#f8f5ee';
    ctx.strokeStyle = '#2b2a27';
    ctx.lineWidth = 2;
    ctx.fillRect(c2iPadding, c2iPadding, cardW, cardH);
    ctx.strokeRect(c2iPadding, c2iPadding, cardW, cardH);

    // Window dots + title
    const dots = ['#fa9387', '#fadd7c', '#8be4b6'];
    dots.forEach((col, i) => {
      ctx.beginPath();
      ctx.arc(c2iPadding + 18 + i * 16, c2iPadding + 19, 5, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.stroke();
    });

    ctx.fillStyle = c2iTheme === 'dark' ? '#99938a' : '#6b665c';
    ctx.font = `700 12px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillText(c2iTitle, c2iPadding + 72, c2iPadding + 23);

    // Code lines
    ctx.font = font;
    ctx.fillStyle = c2iTheme === 'dark' ? '#f8f5ee' : '#2b2a27';
    lines.forEach((line, i) => {
      ctx.fillText(line, c2iPadding + 24, c2iPadding + headerH + 20 + i * lineHeight);
    });
  }, [activeTab, c2iCode, c2iTitle, c2iTheme, c2iPadding, c2iFontSize]);

  useEffect(() => {
    if (activeTab === 'format') {
      onStatusChange?.(
        formatResult.ok
          ? `${formatLang.toUpperCase()} ${formatAction} · ${formatResult.output.split('\n').length} lines`
          : `${formatLang.toUpperCase()} error`
      );
    } else if (activeTab === 'diff') {
      const added = diffChanges.filter((c) => c.added).length;
      const removed = diffChanges.filter((c) => c.removed).length;
      onStatusChange?.(`Diff: +${added} added, -${removed} removed chunks`);
    } else {
      onStatusChange?.(`Active: ${activeTab}`);
    }
  }, [activeTab, formatLang, formatAction, formatResult, diffChanges, onStatusChange]);

  const handleLoadSample = useCallback(() => {
    if (activeTab === 'format') setFormatInput(SAMPLES[formatLang]);
  }, [activeTab, formatLang]);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleLoadSample}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>Sample</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleLoadSample]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3">
        <BrutalTabs
          tabs={[
            { id: 'format', label: 'Formatter / Validator' },
            { id: 'sqltools', label: 'SQL INSERT & IN()' },
            { id: 'playground', label: 'HTML / CSS / JS Playground' },
            { id: 'diff', label: 'Diff Checker' },
            { id: 'code2img', label: 'Code to Image' },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as CodeTab)}
        />
      </div>

      {activeTab === 'format' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <BrutalTabs
                tabs={[
                  { id: 'sql', label: 'SQL' },
                  { id: 'html', label: 'HTML' },
                  { id: 'css', label: 'CSS' },
                  { id: 'xml', label: 'XML' },
                  { id: 'yaml', label: 'YAML' },
                ]}
                active={formatLang}
                onChange={(id) => {
                  const l = id as FormatLang;
                  setFormatLang(l);
                  setFormatInput(SAMPLES[l]);
                }}
              />
              {formatLang === 'sql' && (
                <BrutalSelect
                  value={sqlDialect}
                  onChange={(e) => setSqlDialect(e.target.value as SqlLanguage)}
                  className="w-36 py-1 text-xs"
                >
                  <option value="postgresql">PostgreSQL</option>
                  <option value="mysql">MySQL</option>
                  <option value="sqlite">SQLite</option>
                  <option value="sql">Standard SQL</option>
                </BrutalSelect>
              )}
            </div>
            {formatLang !== 'yaml' && (
              <BrutalTabs
                tabs={[
                  { id: 'format', label: 'Format / Validate' },
                  { id: 'minify', label: 'Minify' },
                ]}
                active={formatAction}
                onChange={(id) => setFormatAction(id as 'format' | 'minify')}
              />
            )}
          </div>

          {!formatResult.ok && (
            <div className="brutal-card flex items-center gap-2 border-[var(--danger)] p-3 font-mono text-xs text-[var(--danger)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formatResult.error}</span>
            </div>
          )}
          {formatResult.ok && (formatLang === 'xml' || formatLang === 'yaml') && (
            <div className="brutal-card flex items-center gap-2 border-[var(--success)] px-3 py-2 font-mono text-xs text-[var(--success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Valid {formatLang.toUpperCase()}</span>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Input {formatLang.toUpperCase()}</span>
              </div>
              <textarea
                value={formatInput}
                onChange={(e) => setFormatInput(e.target.value)}
                rows={15}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={formatResult.ok ? `${formatLang.toUpperCase()} Output` : 'Validation Error'}
              code={formatResult.ok ? formatResult.output : `// ${formatResult.error}`}
              filename={`output.${formatLang}`}
              maxHeight="360px"
            />
          </div>
        </div>
      )}

      {activeTab === 'sqltools' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <BrutalTabs
              tabs={[
                { id: 'insert', label: 'SQL INSERT Generator' },
                { id: 'in-clause', label: 'SQL IN (...) Clause' },
              ]}
              active={sqlToolMode}
              onChange={(id) => setSqlToolMode(id as 'insert' | 'in-clause')}
            />
            {sqlToolMode === 'insert' ? (
              <BrutalInput label="Table Name" value={insertTable} onChange={(e) => setInsertTable(e.target.value)} className="w-40 font-mono" />
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <BrutalInput label="Column Name" value={inColName} onChange={(e) => setInColName(e.target.value)} className="w-36 font-mono" />
                <BrutalToggle label="Always quote strings" checked={inQuoteStrings} onChange={setInQuoteStrings} />
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  {sqlToolMode === 'insert' ? 'JSON Array Input' : 'Values (one per line or comma-separated)'}
                </span>
              </div>
              <textarea
                value={sqlToolMode === 'insert' ? insertJson : inListText}
                onChange={(e) =>
                  sqlToolMode === 'insert' ? setInsertJson(e.target.value) : setInListText(e.target.value)
                }
                rows={12}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title="Generated SQL" code={sqlToolsOutput} filename="query.sql" maxHeight="340px" />
          </div>
        </div>
      )}

      {activeTab === 'playground' && (
        <div className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-1.5">
                <span className="mono-label text-[var(--ink-2)]">HTML</span>
              </div>
              <textarea
                value={pgHtml}
                onChange={(e) => setPgHtml(e.target.value)}
                rows={8}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-2.5 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-1.5">
                <span className="mono-label text-[var(--ink-2)]">CSS</span>
              </div>
              <textarea
                value={pgCss}
                onChange={(e) => setPgCss(e.target.value)}
                rows={8}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-2.5 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-1.5">
                <span className="mono-label text-[var(--ink-2)]">JavaScript</span>
                <BrutalButton
                  size="sm"
                  variant="accent"
                  onClick={() => {
                    setPgLogs([]);
                    setPgRunKey((k) => k + 1);
                  }}
                >
                  <Play className="h-3 w-3" />
                  <span>Run</span>
                </BrutalButton>
              </div>
              <textarea
                value={pgJs}
                onChange={(e) => setPgJs(e.target.value)}
                rows={8}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-2.5 font-mono text-xs outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="brutal-card overflow-hidden lg:col-span-7">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Live Sandboxed Preview</span>
              </div>
              <iframe
                key={pgRunKey}
                title="Playground Preview"
                sandbox="allow-scripts"
                srcDoc={playgroundSrcDoc}
                className="h-[260px] w-full bg-white"
              />
            </div>
            <div className="brutal-card overflow-hidden lg:col-span-5">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Console Output</span>
                <BrutalButton size="sm" onClick={() => setPgLogs([])}>Clear</BrutalButton>
              </div>
              <pre className="m-0 h-[260px] overflow-auto bg-[var(--field)] p-3 font-mono text-xs">
                {pgLogs.length ? pgLogs.join('\n') : '// Console logs appear here'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'diff' && (
        <div className="space-y-4">
          <div className="brutal-card flex items-center justify-between p-3">
            <BrutalTabs
              tabs={[
                { id: 'lines', label: 'Line Diff' },
                { id: 'words', label: 'Word Diff' },
              ]}
              active={diffGranularity}
              onChange={(id) => setDiffGranularity(id as 'lines' | 'words')}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Original</span>
              </div>
              <textarea
                value={diffLeft}
                onChange={(e) => setDiffLeft(e.target.value)}
                rows={10}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Modified</span>
              </div>
              <textarea
                value={diffRight}
                onChange={(e) => setDiffRight(e.target.value)}
                rows={10}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
          </div>
          <div className="brutal-card overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Diff Result</span>
            </div>
            <div className="max-h-[300px] overflow-auto bg-[var(--field)] p-3 font-mono text-xs">
              {diffGranularity === 'lines' ? (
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

      {activeTab === 'code2img' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-4 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalInput label="Window Title" value={c2iTitle} onChange={(e) => setC2iTitle(e.target.value)} className="w-36 font-mono" />
              <BrutalSelect label="Theme" value={c2iTheme} onChange={(e) => setC2iTheme(e.target.value as typeof c2iTheme)}>
                <option value="dark">Dark Card</option>
                <option value="light">Light Card</option>
                <option value="brutal">Warm Paper</option>
              </BrutalSelect>
              <div className="w-36">
                <BrutalSlider label="Padding" value={c2iPadding} min={16} max={72} unit="px" onChange={setC2iPadding} />
              </div>
              <div className="w-36">
                <BrutalSlider label="Font Size" value={c2iFontSize} min={11} max={22} unit="px" onChange={setC2iFontSize} />
              </div>
            </div>
            <DownloadButton
              filename={`${c2iTitle || 'code'}.png`}
              label="Download PNG"
              getBlob={() =>
                new Promise((resolve) => {
                  canvasRef.current?.toBlob((b) => resolve(b), 'image/png');
                })
              }
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="brutal-card overflow-hidden lg:col-span-5">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Code Snippet</span>
              </div>
              <textarea
                value={c2iCode}
                onChange={(e) => setC2iCode(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card flex items-center justify-center overflow-auto p-4 lg:col-span-7">
              <canvas ref={canvasRef} className="max-w-full rounded border border-[var(--ink)]" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CodeFormatPlaygroundEngine;
