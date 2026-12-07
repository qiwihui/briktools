import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Sparkles,
  Trash2,
} from 'lucide-react';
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
import { fmtUi, useEngineUi } from '../../i18n/engineUi';
import type { ToolEngineProps } from '../../types/tool';

type CsvTab =
  | 'grid'
  | 'profiler'
  | 'chart'
  | 'duplicates'
  | 'missing'
  | 'columns'
  | 'sortfilter'
  | 'convert'
  | 'sql';

const SAMPLE_CSV = `id,name,department,salary,active,joined
1,Ada Lovelace,Engineering,142000,true,2022-03-14
2,Grace Hopper,Systems,158000,true,2021-07-01
3,Alan Turing,Research,149000,true,2020-11-19
4,Grace Hopper,Systems,158000,true,2021-07-01
5,Margaret Hamilton,Flight,165000,true,2019-05-22
6,Linus Torvalds,Kernel,,false,2023-01-09
7,Barbara Liskov,Architecture,154000,true,
8,Donald Knuth,Algorithms,161000,true,2018-09-30`;

const SAMPLE_TSV = SAMPLE_CSV.replace(/,/g, '\t');

const SAMPLE_JSON_FOR_CSV = JSON.stringify(
  [
    { id: 1, product: 'Mechanical Keyboard', category: 'Hardware', price: 149.99, stock: 34 },
    { id: 2, product: 'USB-C Hub', category: 'Accessories', price: 49.5, stock: 120 },
    { id: 3, product: '4K Monitor', category: 'Displays', price: 429.0, stock: 12 },
  ],
  null,
  2
);

function modeToTab(mode?: string): CsvTab {
  switch (mode) {
    case 'csv-analyzer':
      return 'profiler';
    case 'csv-chart':
      return 'chart';
    case 'csv-duplicates':
      return 'duplicates';
    case 'csv-missing':
      return 'missing';
    case 'csv-split-column':
    case 'csv-merge-columns':
      return 'columns';
    case 'csv-sort-filter':
      return 'sortfilter';
    case 'csv-to-json':
    case 'json-to-csv':
    case 'tsv-to-csv':
    case 'csv-to-tsv':
    case 'csv-delimiter-converter':
      return 'convert';
    case 'csv-to-sql':
    case 'json-to-sql':
      return 'sql';
    default:
      return 'grid';
  }
}

interface ParsedTable {
  headers: string[];
  rows: string[][];
  errors: Papa.ParseError[];
  detectedDelimiter: string;
}

function parseDelimitedText(
  text: string,
  delimiter: string,
  hasHeader: boolean
): ParsedTable {
  const res = Papa.parse<string[]>(text, {
    delimiter: delimiter === 'auto' ? '' : delimiter === '\\t' ? '\t' : delimiter,
    skipEmptyLines: 'greedy',
  });
  const data = res.data || [];
  if (data.length === 0) {
    return {
      headers: [],
      rows: [],
      errors: res.errors || [],
      detectedDelimiter: res.meta.delimiter || ',',
    };
  }
  const maxCols = Math.max(...data.map((r) => r.length));
  const normalizeRow = (r: string[]) =>
    Array.from({ length: maxCols }, (_, i) => (r[i] ?? '').toString());

  if (hasHeader) {
    const rawHeaders = normalizeRow(data[0]);
    const headers = rawHeaders.map((h, i) => (h.trim() ? h.trim() : `col_${i + 1}`));
    const rows = data.slice(1).map(normalizeRow);
    return {
      headers,
      rows,
      errors: res.errors || [],
      detectedDelimiter: res.meta.delimiter || ',',
    };
  }
  const headers = Array.from({ length: maxCols }, (_, i) => `col_${i + 1}`);
  const rows = data.map(normalizeRow);
  return {
    headers,
    rows,
    errors: res.errors || [],
    detectedDelimiter: res.meta.delimiter || ',',
  };
}

function serializeCsv(headers: string[], rows: string[][], delimiter: string, includeHeader = true): string {
  const delim = delimiter === '\\t' ? '\t' : delimiter;
  const payload = includeHeader ? [headers, ...rows] : rows;
  return Papa.unparse(payload, { delimiter: delim });
}

function inferColumnType(values: string[]): 'number' | 'boolean' | 'date' | 'string' {
  const nonEmpty = values.map((v) => v.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return 'string';
  if (nonEmpty.every((v) => !Number.isNaN(Number(v)))) return 'number';
  if (nonEmpty.every((v) => v === 'true' || v === 'false')) return 'boolean';
  if (nonEmpty.every((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)))) return 'date';
  return 'string';
}

function escapeSqlIdent(name: string, dialect: 'postgres' | 'mysql' | 'sqlite'): string {
  const clean = name.replace(/[^a-zA-Z0-9_]/g, '_') || 'col';
  return dialect === 'mysql' ? `\`${clean}\`` : `"${clean}"`;
}

export const CsvStudioEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const ui = useEngineUi();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<CsvTab>(() => modeToTab(mode));
  const [rawCsv, setRawCsv] = useState<string>(() => {
    if (initialText) return initialText;
    if (mode === 'tsv-to-csv') return SAMPLE_TSV;
    return SAMPLE_CSV;
  });
  const [jsonInput, setJsonInput] = useState<string>(SAMPLE_JSON_FOR_CSV);
  const [inputDelimiter, setInputDelimiter] = useState<string>(mode === 'tsv-to-csv' ? '\\t' : 'auto');
  const [outputDelimiter, setOutputDelimiter] = useState<string>(mode === 'csv-to-tsv' ? '\\t' : ',');
  const [hasHeader, setHasHeader] = useState<boolean>(true);
  const [convertDirection, setConvertDirection] = useState<'csv-to-json' | 'json-to-csv' | 'delimiter'>(
    mode === 'json-to-csv'
      ? 'json-to-csv'
      : mode === 'tsv-to-csv' || mode === 'csv-to-tsv' || mode === 'csv-delimiter-converter'
      ? 'delimiter'
      : 'csv-to-json'
  );

  // Cleaner states
  const [trimCells, setTrimCells] = useState(true);
  const [dropEmptyRows, setDropEmptyRows] = useState(true);

  // Duplicates states
  const [dedupKeyCol, setDedupKeyCol] = useState<string>('__ALL__');
  const [dedupKeep, setDedupKeep] = useState<'first' | 'last'>('first');

  // Missing values states
  const [missingCol, setMissingCol] = useState<string>('__ALL__');
  const [missingStrategy, setMissingStrategy] = useState<'drop' | 'constant' | 'mean' | 'mode' | 'ffill'>('constant');
  const [missingConstant, setMissingConstant] = useState<string>('N/A');

  // Column split/merge states
  const [colOp, setColOp] = useState<'split' | 'merge'>(mode === 'csv-merge-columns' ? 'merge' : 'split');
  const [splitColIdx, setSplitColIdx] = useState<number>(1);
  const [splitSep, setSplitSep] = useState<string>(' ');
  const [mergeCols, setMergeCols] = useState<number[]>([1, 2]);
  const [mergeSep, setMergeSep] = useState<string>(' - ');
  const [mergeNewName, setMergeNewName] = useState<string>('merged');

  // Sort & Filter states
  const [filterColIdx, setFilterColIdx] = useState<number>(0);
  const [filterOp, setFilterOp] = useState<'contains' | 'equals' | 'gt' | 'lt' | 'empty' | 'nonempty'>('contains');
  const [filterVal, setFilterVal] = useState<string>('');
  const [sortColIdx, setSortColIdx] = useState<number>(0);
  const [sortDir, setSortDir] = useState<'none' | 'asc' | 'desc'>('asc');

  // Chart states
  const [chartType, setChartType] = useState<'bar' | 'line'>('bar');
  const [chartXCol, setChartXCol] = useState<number>(1);
  const [chartYCol, setChartYCol] = useState<number>(3);
  const [hoverPointIdx, setHoverPointIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // SQL states
  const [sqlSource, setSqlSource] = useState<'csv' | 'json'>(mode === 'json-to-sql' ? 'json' : 'csv');
  const [sqlDialect, setSqlDialect] = useState<'postgres' | 'mysql' | 'sqlite'>('postgres');
  const [sqlTable, setSqlTable] = useState<string>('employees');
  const [sqlIncludeCreate, setSqlIncludeCreate] = useState<boolean>(true);
  const [sqlBatchSize, setSqlBatchSize] = useState<number>(50);

  // Load initialFile
  useEffect(() => {
    if (!initialFile) return;
    void initialFile.text().then((txt) => {
      if (initialFile.name.endsWith('.json')) {
        setJsonInput(txt);
        setConvertDirection('json-to-csv');
        setSqlSource('json');
      } else {
        setRawCsv(txt);
      }
    });
  }, [initialFile]);

  const parsed = useMemo(
    () => parseDelimitedText(rawCsv, inputDelimiter, hasHeader),
    [rawCsv, inputDelimiter, hasHeader]
  );

  // Validation diagnostics (mismatched row lengths, quote errors)
  const validationIssues = useMemo(() => {
    const issues: string[] = [];
    for (const err of parsed.errors) {
      issues.push(`Row ${err.row ?? '?'}: ${err.message}`);
    }
    const rawLines = rawCsv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (rawLines.length > 1) {
      const check = Papa.parse<string[]>(rawCsv, {
        delimiter: inputDelimiter === 'auto' ? '' : inputDelimiter === '\\t' ? '\t' : inputDelimiter,
        skipEmptyLines: 'greedy',
      });
      const expected = check.data[0]?.length ?? 0;
      check.data.forEach((r, idx) => {
        if (r.length !== expected) {
          issues.push(`Line ${idx + 1}: has ${r.length} columns (expected ${expected})`);
        }
      });
    }
    return issues;
  }, [parsed.errors, rawCsv, inputDelimiter]);

  useEffect(() => {
    onStatusChange?.(
      `${parsed.rows.length} rows × ${parsed.headers.length} cols · delim "${
        parsed.detectedDelimiter === '\t' ? 'TAB' : parsed.detectedDelimiter
      }" · ${validationIssues.length === 0 ? 'Valid' : `${validationIssues.length} issues`}`
    );
  }, [parsed.rows.length, parsed.headers.length, parsed.detectedDelimiter, validationIssues.length, onStatusChange]);

  const handleLoadSample = useCallback(() => {
    if (convertDirection === 'json-to-csv' || sqlSource === 'json') {
      setJsonInput(SAMPLE_JSON_FOR_CSV);
    }
    setRawCsv(mode === 'tsv-to-csv' ? SAMPLE_TSV : SAMPLE_CSV);
  }, [convertDirection, sqlSource, mode]);

  useEffect(() => {
    onRegisterActions?.(
      <div className="flex items-center gap-1.5">
        <BrutalButton size="sm" onClick={() => fileInputRef.current?.click()}>
          <FileUp className="h-3.5 w-3.5" />
          <span>{ui.openFile}</span>
        </BrutalButton>
        <BrutalButton size="sm" onClick={handleLoadSample}>
          <Sparkles className="h-3.5 w-3.5" />
          <span>{ui.loadSample}</span>
        </BrutalButton>
      </div>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleLoadSample, ui.loadSample, ui.openFile]);

  // Column Profiler
  const columnProfiles = useMemo(() => {
    return parsed.headers.map((header, colIdx) => {
      const vals = parsed.rows.map((r) => r[colIdx] ?? '');
      const missing = vals.filter((v) => v.trim() === '').length;
      const nonEmpty = vals.map((v) => v.trim()).filter(Boolean);
      const unique = new Set(nonEmpty).size;
      const type = inferColumnType(vals);
      let numStats: { min: number; max: number; mean: number; median: number } | null = null;
      if (type === 'number' && nonEmpty.length > 0) {
        const nums = nonEmpty.map(Number).sort((a, b) => a - b);
        const sum = nums.reduce((a, b) => a + b, 0);
        const mid = Math.floor(nums.length / 2);
        const median = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
        numStats = { min: nums[0], max: nums[nums.length - 1], mean: sum / nums.length, median };
      }
      const freq = new Map<string, number>();
      for (const v of nonEmpty) freq.set(v, (freq.get(v) || 0) + 1);
      const topValue = Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
      return { header, type, count: vals.length, missing, unique, topValue, numStats };
    });
  }, [parsed]);

  // Apply cleaning to dataset
  const handleCleanApply = () => {
    const nextRows = parsed.rows
      .map((r) => (trimCells ? r.map((c) => c.trim()) : r))
      .filter((r) => !dropEmptyRows || r.some((c) => c.trim() !== ''));
    const nextHeaders = trimCells ? parsed.headers.map((h) => h.trim()) : parsed.headers;
    setRawCsv(serializeCsv(nextHeaders, nextRows, parsed.detectedDelimiter, hasHeader));
  };

  // Duplicates detection
  const duplicateAnalysis = useMemo(() => {
    const seen = new Map<string, number[]>();
    parsed.rows.forEach((row, idx) => {
      const key =
        dedupKeyCol === '__ALL__'
          ? JSON.stringify(row)
          : row[Number(dedupKeyCol)] ?? '';
      const arr = seen.get(key) || [];
      arr.push(idx);
      seen.set(key, arr);
    });
    const dupGroups = Array.from(seen.entries()).filter(([, idxs]) => idxs.length > 1);
    const keepIndices = new Set<number>();
    for (const [, idxs] of seen.entries()) {
      keepIndices.add(dedupKeep === 'first' ? idxs[0] : idxs[idxs.length - 1]);
    }
    const dedupedRows = parsed.rows.filter((_, idx) => keepIndices.has(idx));
    return {
      dupGroupCount: dupGroups.length,
      extraRows: parsed.rows.length - dedupedRows.length,
      dedupedRows,
    };
  }, [parsed.rows, dedupKeyCol, dedupKeep]);

  // Missing values fix
  const missingFixedRows = useMemo(() => {
    const targetCols =
      missingCol === '__ALL__'
        ? parsed.headers.map((_, i) => i)
        : [Number(missingCol)];

    if (missingStrategy === 'drop') {
      return parsed.rows.filter((r) => targetCols.every((c) => (r[c] ?? '').trim() !== ''));
    }

    const colMeans = new Map<number, string>();
    const colModes = new Map<number, string>();
    for (const c of targetCols) {
      const nonEmpty = parsed.rows.map((r) => (r[c] ?? '').trim()).filter(Boolean);
      const nums = nonEmpty.map(Number).filter((n) => !Number.isNaN(n));
      if (nums.length > 0) {
        colMeans.set(c, String(Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2))));
      }
      const counts = new Map<string, number>();
      for (const v of nonEmpty) counts.set(v, (counts.get(v) || 0) + 1);
      const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? missingConstant;
      colModes.set(c, top);
    }

    const lastSeen = new Map<number, string>();
    return parsed.rows.map((row) => {
      const copy = [...row];
      for (const c of targetCols) {
        const val = (copy[c] ?? '').trim();
        if (val !== '') {
          lastSeen.set(c, copy[c]);
        } else {
          if (missingStrategy === 'constant') copy[c] = missingConstant;
          else if (missingStrategy === 'mean') copy[c] = colMeans.get(c) ?? missingConstant;
          else if (missingStrategy === 'mode') copy[c] = colModes.get(c) ?? missingConstant;
          else if (missingStrategy === 'ffill') copy[c] = lastSeen.get(c) ?? missingConstant;
        }
      }
      return copy;
    });
  }, [parsed.rows, parsed.headers, missingCol, missingStrategy, missingConstant]);

  // Split / Merge preview
  const columnTransformed = useMemo(() => {
    if (colOp === 'split') {
      const idx = Math.min(splitColIdx, Math.max(0, parsed.headers.length - 1));
      const baseName = parsed.headers[idx] || 'col';
      const sep = splitSep || ' ';
      const splitParts = parsed.rows.map((r) => (r[idx] ?? '').split(sep));
      const maxParts = Math.max(2, ...splitParts.map((p) => p.length));
      const nextHeaders = [
        ...parsed.headers.slice(0, idx),
        ...Array.from({ length: maxParts }, (_, k) => `${baseName}_${k + 1}`),
        ...parsed.headers.slice(idx + 1),
      ];
      const nextRows = parsed.rows.map((r, rIdx) => {
        const parts = splitParts[rIdx];
        const padded = Array.from({ length: maxParts }, (_, k) => parts[k] ?? '');
        return [...r.slice(0, idx), ...padded, ...r.slice(idx + 1)];
      });
      return { headers: nextHeaders, rows: nextRows };
    } else {
      const cols = mergeCols.filter((c) => c >= 0 && c < parsed.headers.length);
      if (cols.length === 0) return { headers: parsed.headers, rows: parsed.rows };
      const nextHeaders = [...parsed.headers, mergeNewName || 'merged'];
      const nextRows = parsed.rows.map((r) => [
        ...r,
        cols.map((c) => r[c] ?? '').join(mergeSep),
      ]);
      return { headers: nextHeaders, rows: nextRows };
    }
  }, [colOp, splitColIdx, splitSep, mergeCols, mergeSep, mergeNewName, parsed.headers, parsed.rows]);

  // Sort & Filter
  const sortFilteredRows = useMemo(() => {
    let rows = parsed.rows.filter((r) => {
      const cell = (r[filterColIdx] ?? '').trim();
      if (filterOp === 'empty') return cell === '';
      if (filterOp === 'nonempty') return cell !== '';
      if (!filterVal) return true;
      if (filterOp === 'contains') return cell.toLowerCase().includes(filterVal.toLowerCase());
      if (filterOp === 'equals') return cell.toLowerCase() === filterVal.toLowerCase();
      const numCell = Number(cell);
      const numVal = Number(filterVal);
      if (Number.isNaN(numCell) || Number.isNaN(numVal)) return false;
      return filterOp === 'gt' ? numCell > numVal : numCell < numVal;
    });
    if (sortDir !== 'none') {
      rows = [...rows].sort((a, b) => {
        const av = (a[sortColIdx] ?? '').trim();
        const bv = (b[sortColIdx] ?? '').trim();
        const an = Number(av);
        const bn = Number(bv);
        const cmp =
          av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn)
            ? an - bn
            : av.localeCompare(bv);
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [parsed.rows, filterColIdx, filterOp, filterVal, sortColIdx, sortDir]);

  // Chart data
  const chartData = useMemo(() => {
    const xIdx = Math.min(chartXCol, Math.max(0, parsed.headers.length - 1));
    const yIdx = Math.min(chartYCol, Math.max(0, parsed.headers.length - 1));
    return parsed.rows
      .map((r, idx) => ({
        label: (r[xIdx] || `#${idx + 1}`).slice(0, 18),
        value: Number(r[yIdx]),
      }))
      .filter((d) => !Number.isNaN(d.value))
      .slice(0, 40);
  }, [parsed, chartXCol, chartYCol]);

  // Convert output
  const convertOutput = useMemo(() => {
    if (convertDirection === 'csv-to-json') {
      const objects = parsed.rows.map((r) => {
        const obj: Record<string, unknown> = {};
        parsed.headers.forEach((h, i) => {
          const raw = r[i] ?? '';
          if (raw === 'true') obj[h] = true;
          else if (raw === 'false') obj[h] = false;
          else if (raw !== '' && !Number.isNaN(Number(raw))) obj[h] = Number(raw);
          else obj[h] = raw;
        });
        return obj;
      });
      return JSON.stringify(objects, null, 2);
    }
    if (convertDirection === 'json-to-csv') {
      try {
        const data = JSON.parse(jsonInput);
        const arr = Array.isArray(data) ? data : [data];
        return Papa.unparse(arr, { delimiter: outputDelimiter === '\\t' ? '\t' : outputDelimiter });
      } catch (e) {
        return `// Invalid JSON: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    return serializeCsv(parsed.headers, parsed.rows, outputDelimiter, hasHeader);
  }, [convertDirection, parsed, jsonInput, outputDelimiter, hasHeader]);

  // SQL output
  const sqlOutput = useMemo(() => {
    let headers: string[] = [];
    let rows: string[][] = [];
    if (sqlSource === 'csv') {
      headers = parsed.headers;
      rows = parsed.rows;
    } else {
      try {
        const data = JSON.parse(jsonInput);
        const arr = (Array.isArray(data) ? data : [data]) as Record<string, unknown>[];
        headers = Array.from(new Set(arr.flatMap((o) => (o && typeof o === 'object' ? Object.keys(o) : []))));
        rows = arr.map((o) =>
          headers.map((h) => {
            const v = o?.[h];
            return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
          })
        );
      } catch (e) {
        return `-- Invalid JSON: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    if (headers.length === 0) return '-- No columns found';

    const tbl = escapeSqlIdent(sqlTable || 'data_table', sqlDialect);
    const colTypes = headers.map((_, i) => inferColumnType(rows.map((r) => r[i] ?? '')));
    const sqlTypeMap = (t: 'number' | 'boolean' | 'date' | 'string') => {
      if (t === 'number') return sqlDialect === 'postgres' ? 'NUMERIC' : 'DOUBLE';
      if (t === 'boolean') return sqlDialect === 'sqlite' ? 'INTEGER' : 'BOOLEAN';
      if (t === 'date') return sqlDialect === 'sqlite' ? 'TEXT' : 'DATE';
      return sqlDialect === 'postgres' ? 'TEXT' : 'VARCHAR(255)';
    };

    const parts: string[] = [];
    if (sqlIncludeCreate) {
      const defs = headers.map((h, i) => `  ${escapeSqlIdent(h, sqlDialect)} ${sqlTypeMap(colTypes[i])}`);
      parts.push(`CREATE TABLE ${tbl} (\n${defs.join(',\n')}\n);`);
    }

    const colList = headers.map((h) => escapeSqlIdent(h, sqlDialect)).join(', ');
    const batch = Math.max(1, sqlBatchSize);
    for (let i = 0; i < rows.length; i += batch) {
      const chunk = rows.slice(i, i + batch);
      const valuesSql = chunk
        .map((r) => {
          const cells = headers.map((_, cIdx) => {
            const raw = (r[cIdx] ?? '').trim();
            if (raw === '') return 'NULL';
            if (colTypes[cIdx] === 'number' && !Number.isNaN(Number(raw))) return raw;
            if (colTypes[cIdx] === 'boolean' && (raw === 'true' || raw === 'false')) {
              return sqlDialect === 'sqlite' ? (raw === 'true' ? '1' : '0') : raw.toUpperCase();
            }
            return `'${raw.replace(/'/g, "''")}'`;
          });
          return `  (${cells.join(', ')})`;
        })
        .join(',\n');
      parts.push(`INSERT INTO ${tbl} (${colList}) VALUES\n${valuesSql};`);
    }
    return parts.join('\n\n');
  }, [sqlSource, parsed, jsonInput, sqlTable, sqlDialect, sqlIncludeCreate, sqlBatchSize]);

  const tabs: { id: CsvTab; label: string }[] = [
    { id: 'grid', label: ui.csvTabGrid },
    { id: 'profiler', label: ui.csvTabProfiler },
    { id: 'chart', label: ui.csvTabChart },
    { id: 'duplicates', label: fmtUi(ui.csvTabDuplicates, { count: duplicateAnalysis.extraRows }) },
    { id: 'missing', label: ui.csvTabMissing },
    { id: 'columns', label: ui.csvTabColumns },
    { id: 'sortfilter', label: ui.csvTabSortFilter },
    { id: 'convert', label: ui.csvTabConvert },
    { id: 'sql', label: ui.csvTabSql },
  ];

  const downloadSvg = () => {
    if (!svgRef.current) return null;
    const xml = new XMLSerializer().serializeToString(svgRef.current);
    return new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.tsv,.txt,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void f.text().then((txt) => {
              if (f.name.endsWith('.json')) {
                setJsonInput(txt);
                setConvertDirection('json-to-csv');
                setActiveTab('convert');
              } else {
                setRawCsv(txt);
              }
            });
          }
          e.target.value = '';
        }}
      />

      <div className="brutal-card p-3 space-y-3">
        <BrutalTabs tabs={tabs} active={activeTab} onChange={(id) => setActiveTab(id as CsvTab)} />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-soft)] pt-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <BrutalSelect
              value={inputDelimiter}
              onChange={(e) => setInputDelimiter(e.target.value)}
              className="w-auto py-1 text-xs"
            >
              <option value="auto">{ui.csvDelimAuto}</option>
              <option value=",">{ui.csvDelimComma}</option>
              <option value="\t">{ui.csvDelimTab}</option>
              <option value=";">{ui.csvDelimSemi}</option>
              <option value="|">{ui.csvDelimPipe}</option>
            </BrutalSelect>
            <BrutalToggle label={ui.csvHeaderRow} checked={hasHeader} onChange={setHasHeader} />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <CopyButton text={rawCsv} label={ui.csvCopyCsv} />
            <DownloadButton
              filename="dataset.csv"
              label={ui.csvExportCsv}
              disabled={!rawCsv}
              getBlob={() =>
                new Blob([serializeCsv(parsed.headers, parsed.rows, ',', hasHeader)], {
                  type: 'text/csv;charset=utf-8',
                })
              }
            />
          </div>
        </div>

        {/* Validator status bar */}
        <div
          className={`flex items-center justify-between gap-2 rounded-[var(--r-sm)] border px-3 py-1.5 font-mono text-xs ${
            validationIssues.length === 0
              ? 'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] text-[var(--success)]'
              : 'border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_10%,var(--surface))] text-[var(--warning)]'
          }`}
        >
          <div className="flex items-center gap-2">
            {validationIssues.length === 0 ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>
              {validationIssues.length === 0
                ? `Valid delimited dataset · ${parsed.rows.length} rows × ${parsed.headers.length} columns`
                : `${validationIssues.length} validation warning(s): ${validationIssues[0]}`}
            </span>
          </div>
        </div>
      </div>

      {activeTab === 'grid' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="flex flex-wrap items-center gap-4">
              <BrutalToggle label={ui.csvTrimWhitespace} checked={trimCells} onChange={setTrimCells} />
              <BrutalToggle label={ui.csvDropEmptyRows} checked={dropEmptyRows} onChange={setDropEmptyRows} />
            </div>
            <BrutalButton size="sm" variant="accent" onClick={handleCleanApply}>
              {ui.csvCleanFormat}
            </BrutalButton>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="brutal-card overflow-hidden lg:col-span-5">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.csvRawInput}</span>
              </div>
              <textarea
                value={rawCsv}
                onChange={(e) => setRawCsv(e.target.value)}
                spellCheck={false}
                rows={16}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>

            <div className="brutal-card overflow-hidden lg:col-span-7">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  {fmtUi(ui.csvPreviewTable, { count: parsed.rows.length })}
                </span>
              </div>
              <div className="max-h-[400px] overflow-auto">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[var(--surface-2)]">
                    <tr>
                      <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-2.5 py-1.5 text-[var(--ink-3)]">#</th>
                      {parsed.headers.map((h, i) => (
                        <th key={i} className="border-b-[var(--bw)] border-r border-[var(--ink)] px-2.5 py-1.5 font-black">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.rows.slice(0, 300).map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                        <td className="border-r border-[var(--line-soft)] px-2.5 py-1 text-[var(--ink-3)]">{rIdx + 1}</td>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="max-w-[200px] truncate border-r border-[var(--line-soft)] px-2.5 py-1">
                            {cell === '' ? <span className="text-[var(--ink-4)] italic">null</span> : cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'profiler' && (
        <div className="brutal-card overflow-hidden">
          <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">{ui.csvColumnProfiler}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-xs">
              <thead className="bg-[var(--surface-2)]">
                <tr>
                  <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Column</th>
                  <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Type</th>
                  <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Unique</th>
                  <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Missing</th>
                  <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2">Top Value</th>
                  <th className="border-b-[var(--bw)] border-ink px-3 py-2">Numeric Stats (Min / Mean / Med / Max)</th>
                </tr>
              </thead>
              <tbody>
                {columnProfiles.map((p, idx) => (
                  <tr key={idx} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                    <td className="border-r border-[var(--line-soft)] px-3 py-2 font-black">{p.header}</td>
                    <td className="border-r border-[var(--line-soft)] px-3 py-2">
                      <span className="rounded bg-[var(--cat-soft)] px-1.5 py-0.5 font-bold">{p.type}</span>
                    </td>
                    <td className="border-r border-[var(--line-soft)] px-3 py-2">{p.unique}</td>
                    <td className="border-r border-[var(--line-soft)] px-3 py-2">
                      {p.missing} ({p.count ? Math.round((p.missing / p.count) * 100) : 0}%)
                    </td>
                    <td className="border-r border-[var(--line-soft)] px-3 py-2 max-w-[160px] truncate">{p.topValue}</td>
                    <td className="px-3 py-2">
                      {p.numStats
                        ? `${p.numStats.min} / ${p.numStats.mean.toFixed(2)} / ${p.numStats.median} / ${p.numStats.max}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'chart' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalTabs
                tabs={[
                  { id: 'bar', label: 'Bar Chart' },
                  { id: 'line', label: 'Line Chart' },
                ]}
                active={chartType}
                onChange={(id) => setChartType(id as 'bar' | 'line')}
              />
              <BrutalSelect label="X-Axis (Label)" value={chartXCol} onChange={(e) => setChartXCol(Number(e.target.value))}>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={i}>{h}</option>
                ))}
              </BrutalSelect>
              <BrutalSelect label="Y-Axis (Numeric)" value={chartYCol} onChange={(e) => setChartYCol(Number(e.target.value))}>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={i}>{h}</option>
                ))}
              </BrutalSelect>
            </div>
            <DownloadButton filename="chart.svg" label="Save SVG" getBlob={downloadSvg} disabled={chartData.length === 0} />
          </div>

          <div className="brutal-card p-4">
            {chartData.length === 0 ? (
              <div className="py-12 text-center text-sm text-[var(--ink-2)]">
                Select a numeric column for Y-Axis to render the chart.
              </div>
            ) : (
              (() => {
                const W = 760;
                const H = 340;
                const pad = { top: 24, right: 24, bottom: 56, left: 64 };
                const innerW = W - pad.left - pad.right;
                const innerH = H - pad.top - pad.bottom;
                const maxVal = Math.max(...chartData.map((d) => d.value), 1);
                const minVal = Math.min(0, ...chartData.map((d) => d.value));
                const span = maxVal - minVal || 1;
                const yPos = (v: number) => pad.top + innerH - ((v - minVal) / span) * innerH;
                const zeroY = yPos(0);

                return (
                  <div className="overflow-x-auto">
                    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full max-w-4xl font-mono">
                      <rect x="0" y="0" width={W} height={H} fill="var(--surface)" />
                      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                        const val = minVal + span * t;
                        const y = yPos(val);
                        return (
                          <g key={t}>
                            <line x1={pad.left} y1={y} x2={W - pad.right} y2={y} stroke="var(--line-soft)" strokeDasharray="3 3" />
                            <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--ink-3)">
                              {Number.isInteger(val) ? val : val.toFixed(1)}
                            </text>
                          </g>
                        );
                      })}
                      <line x1={pad.left} y1={pad.top} x2={pad.left} y2={pad.top + innerH} stroke="var(--ink)" strokeWidth="2" />
                      <line x1={pad.left} y1={zeroY} x2={W - pad.right} y2={zeroY} stroke="var(--ink)" strokeWidth="2" />

                      {chartType === 'bar' ? (
                        chartData.map((d, i) => {
                          const slotW = innerW / chartData.length;
                          const barW = Math.max(6, slotW * 0.68);
                          const x = pad.left + i * slotW + (slotW - barW) / 2;
                          const y = d.value >= 0 ? yPos(d.value) : zeroY;
                          const h = Math.max(2, Math.abs(yPos(d.value) - zeroY));
                          return (
                            <g
                              key={i}
                              onMouseEnter={() => setHoverPointIdx(i)}
                              onMouseLeave={() => setHoverPointIdx(null)}
                            >
                              <rect
                                x={x}
                                y={y}
                                width={barW}
                                height={h}
                                fill={hoverPointIdx === i ? 'var(--accent)' : 'var(--cat)'}
                                stroke="var(--ink)"
                                strokeWidth="1.5"
                              />
                              <text
                                x={x + barW / 2}
                                y={pad.top + innerH + 14}
                                textAnchor="middle"
                                fontSize="9"
                                fill="var(--ink-2)"
                              >
                                {d.label.slice(0, 9)}
                              </text>
                            </g>
                          );
                        })
                      ) : (
                        <>
                          <polyline
                            fill="none"
                            stroke="var(--ink)"
                            strokeWidth="2.5"
                            points={chartData
                              .map((d, i) => {
                                const x = pad.left + ((i + 0.5) / chartData.length) * innerW;
                                return `${x},${yPos(d.value)}`;
                              })
                              .join(' ')}
                          />
                          {chartData.map((d, i) => {
                            const x = pad.left + ((i + 0.5) / chartData.length) * innerW;
                            const y = yPos(d.value);
                            return (
                              <g
                                key={i}
                                onMouseEnter={() => setHoverPointIdx(i)}
                                onMouseLeave={() => setHoverPointIdx(null)}
                              >
                                <circle
                                  cx={x}
                                  cy={y}
                                  r={hoverPointIdx === i ? 6 : 4}
                                  fill="var(--cat)"
                                  stroke="var(--ink)"
                                  strokeWidth="2"
                                />
                                <text x={x} y={pad.top + innerH + 14} textAnchor="middle" fontSize="9" fill="var(--ink-2)">
                                  {d.label.slice(0, 9)}
                                </text>
                              </g>
                            );
                          })}
                        </>
                      )}

                      {hoverPointIdx !== null && chartData[hoverPointIdx] && (
                        <g>
                          <rect x={W - 190} y={8} width="176" height="24" rx="4" fill="var(--ink)" />
                          <text x={W - 102} y={24} textAnchor="middle" fontSize="11" fill="var(--surface)" fontWeight="bold">
                            {chartData[hoverPointIdx].label}: {chartData[hoverPointIdx].value}
                          </text>
                        </g>
                      )}
                    </svg>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {activeTab === 'duplicates' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalSelect label={ui.csvDedupByCol} value={dedupKeyCol} onChange={(e) => setDedupKeyCol(e.target.value)}>
                <option value="__ALL__">{ui.csvAllCols}</option>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={String(i)}>{h}</option>
                ))}
              </BrutalSelect>
              <BrutalSelect label={ui.csvKeepOccurrence} value={dedupKeep} onChange={(e) => setDedupKeep(e.target.value as 'first' | 'last')}>
                <option value="first">{ui.csvKeepFirst}</option>
                <option value="last">{ui.csvKeepLast}</option>
              </BrutalSelect>
            </div>
            <BrutalButton
              variant="accent"
              size="sm"
              disabled={duplicateAnalysis.extraRows === 0}
              onClick={() =>
                setRawCsv(serializeCsv(parsed.headers, duplicateAnalysis.dedupedRows, parsed.detectedDelimiter, hasHeader))
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{fmtUi(ui.csvRemoveDups, { count: duplicateAnalysis.extraRows })}</span>
            </BrutalButton>
          </div>

          <CodeOutput
            title={`${ui.previewLabel} (${duplicateAnalysis.dedupedRows.length})`}
            code={serializeCsv(parsed.headers, duplicateAnalysis.dedupedRows, ',', hasHeader)}
            filename="deduped.csv"
          />
        </div>
      )}

      {activeTab === 'missing' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalSelect label={ui.csvTargetCol} value={missingCol} onChange={(e) => setMissingCol(e.target.value)}>
                <option value="__ALL__">{ui.csvAllCols}</option>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={String(i)}>{h}</option>
                ))}
              </BrutalSelect>
              <BrutalSelect
                label={ui.csvStrategy}
                value={missingStrategy}
                onChange={(e) => setMissingStrategy(e.target.value as typeof missingStrategy)}
              >
                <option value="constant">Fill with constant</option>
                <option value="mean">Fill with column mean</option>
                <option value="mode">Fill with column mode</option>
                <option value="ffill">Forward fill</option>
                <option value="drop">Drop rows with missing</option>
              </BrutalSelect>
              {missingStrategy === 'constant' && (
                <BrutalInput
                  label={ui.inputLabel}
                  value={missingConstant}
                  onChange={(e) => setMissingConstant(e.target.value)}
                  className="w-28"
                />
              )}
            </div>
            <BrutalButton
              variant="accent"
              size="sm"
              onClick={() =>
                setRawCsv(serializeCsv(parsed.headers, missingFixedRows, parsed.detectedDelimiter, hasHeader))
              }
            >
              {ui.csvApplyDataset}
            </BrutalButton>
          </div>
          <CodeOutput
            title={ui.previewLabel}
            code={serializeCsv(parsed.headers, missingFixedRows, ',', hasHeader)}
            filename="filled.csv"
          />
        </div>
      )}

      {activeTab === 'columns' && (
        <div className="space-y-4">
          <div className="brutal-card space-y-3 p-3">
            <BrutalTabs
              tabs={[
                { id: 'split', label: 'Split Column' },
                { id: 'merge', label: 'Merge Columns' },
              ]}
              active={colOp}
              onChange={(id) => setColOp(id as 'split' | 'merge')}
            />
            {colOp === 'split' ? (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-end gap-3">
                  <BrutalSelect label="Column to split" value={splitColIdx} onChange={(e) => setSplitColIdx(Number(e.target.value))}>
                    {parsed.headers.map((h, i) => (
                      <option key={i} value={i}>{h}</option>
                    ))}
                  </BrutalSelect>
                  <BrutalInput label="Split delimiter" value={splitSep} onChange={(e) => setSplitSep(e.target.value)} className="w-28 font-mono" />
                </div>
                <BrutalButton
                  variant="accent"
                  size="sm"
                  onClick={() =>
                    setRawCsv(serializeCsv(columnTransformed.headers, columnTransformed.rows, parsed.detectedDelimiter, hasHeader))
                  }
                >
                  Apply Split
                </BrutalButton>
              </div>
            ) : (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[var(--ink-2)]">Select columns to merge</div>
                  <div className="flex flex-wrap gap-1.5">
                    {parsed.headers.map((h, i) => {
                      const active = mergeCols.includes(i);
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setMergeCols((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))
                          }
                          className={`rounded border-[1.5px] px-2 py-1 text-xs font-bold cursor-pointer ${
                            active
                              ? 'border-[var(--ink)] bg-[var(--cat)] text-[#1f1e1a]'
                              : 'border-[var(--line-mid)] bg-[var(--field)]'
                          }`}
                        >
                          {h}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <BrutalInput label="Separator" value={mergeSep} onChange={(e) => setMergeSep(e.target.value)} className="w-24 font-mono" />
                  <BrutalInput label="New Column" value={mergeNewName} onChange={(e) => setMergeNewName(e.target.value)} className="w-32 font-mono" />
                  <BrutalButton
                    variant="accent"
                    size="sm"
                    onClick={() =>
                      setRawCsv(serializeCsv(columnTransformed.headers, columnTransformed.rows, parsed.detectedDelimiter, hasHeader))
                    }
                  >
                    Apply Merge
                  </BrutalButton>
                </div>
              </div>
            )}
          </div>
          <CodeOutput
            title="Transformed CSV Preview"
            code={serializeCsv(columnTransformed.headers, columnTransformed.rows, ',', hasHeader)}
            filename="columns-transformed.csv"
          />
        </div>
      )}

      {activeTab === 'sortfilter' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalSelect label="Filter column" value={filterColIdx} onChange={(e) => setFilterColIdx(Number(e.target.value))}>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={i}>{h}</option>
                ))}
              </BrutalSelect>
              <BrutalSelect label="Operator" value={filterOp} onChange={(e) => setFilterOp(e.target.value as typeof filterOp)}>
                <option value="contains">Contains</option>
                <option value="equals">Equals</option>
                <option value="gt">&gt; (Greater than)</option>
                <option value="lt">&lt; (Less than)</option>
                <option value="nonempty">Is not empty</option>
                <option value="empty">Is empty</option>
              </BrutalSelect>
              {filterOp !== 'empty' && filterOp !== 'nonempty' && (
                <BrutalInput label="Value" value={filterVal} onChange={(e) => setFilterVal(e.target.value)} className="w-36" />
              )}
              <BrutalSelect label="Sort by" value={sortColIdx} onChange={(e) => setSortColIdx(Number(e.target.value))}>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={i}>{h}</option>
                ))}
              </BrutalSelect>
              <BrutalSelect label="Order" value={sortDir} onChange={(e) => setSortDir(e.target.value as typeof sortDir)}>
                <option value="none">None</option>
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </BrutalSelect>
            </div>
            <BrutalButton
              variant="accent"
              size="sm"
              onClick={() => setRawCsv(serializeCsv(parsed.headers, sortFilteredRows, parsed.detectedDelimiter, hasHeader))}
            >
              Apply ({sortFilteredRows.length} rows)
            </BrutalButton>
          </div>
          <CodeOutput
            title={`Filtered & Sorted (${sortFilteredRows.length} rows)`}
            code={serializeCsv(parsed.headers, sortFilteredRows, ',', hasHeader)}
            filename="filtered.csv"
          />
        </div>
      )}

      {activeTab === 'convert' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
            <BrutalTabs
              tabs={[
                { id: 'csv-to-json', label: 'CSV → JSON' },
                { id: 'json-to-csv', label: 'JSON → CSV' },
                { id: 'delimiter', label: 'Delimiter / TSV Converter' },
              ]}
              active={convertDirection}
              onChange={(id) => setConvertDirection(id as typeof convertDirection)}
            />
            {convertDirection !== 'csv-to-json' && (
              <BrutalSelect
                value={outputDelimiter}
                onChange={(e) => setOutputDelimiter(e.target.value)}
                className="w-auto py-1 text-xs"
              >
                <option value=",">Output: Comma (,)</option>
                <option value="\t">Output: Tab (TSV)</option>
                <option value=";">Output: Semicolon (;)</option>
                <option value="|">Output: Pipe (|)</option>
              </BrutalSelect>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  {convertDirection === 'json-to-csv' ? 'Input JSON Array' : 'Input Delimited Data'}
                </span>
              </div>
              <textarea
                value={convertDirection === 'json-to-csv' ? jsonInput : rawCsv}
                onChange={(e) =>
                  convertDirection === 'json-to-csv'
                    ? setJsonInput(e.target.value)
                    : setRawCsv(e.target.value)
                }
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={convertDirection === 'csv-to-json' ? 'JSON Output' : outputDelimiter === '\\t' ? 'TSV Output' : 'Converted Output'}
              code={convertOutput}
              filename={
                convertDirection === 'csv-to-json'
                  ? 'converted.json'
                  : outputDelimiter === '\\t'
                  ? 'converted.tsv'
                  : 'converted.csv'
              }
              maxHeight="360px"
            />
          </div>
        </div>
      )}

      {activeTab === 'sql' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalTabs
                tabs={[
                  { id: 'csv', label: 'CSV → SQL' },
                  { id: 'json', label: 'JSON → SQL' },
                ]}
                active={sqlSource}
                onChange={(id) => setSqlSource(id as 'csv' | 'json')}
              />
              <BrutalInput label={ui.csvTableName} value={sqlTable} onChange={(e) => setSqlTable(e.target.value)} className="w-36 font-mono" />
              <BrutalSelect label={ui.csvDialect} value={sqlDialect} onChange={(e) => setSqlDialect(e.target.value as typeof sqlDialect)}>
                <option value="postgres">PostgreSQL</option>
                <option value="mysql">MySQL</option>
                <option value="sqlite">SQLite</option>
              </BrutalSelect>
              <BrutalInput
                label="Batch rows"
                type="number"
                min={1}
                max={500}
                value={sqlBatchSize}
                onChange={(e) => setSqlBatchSize(Number(e.target.value) || 50)}
                className="w-24 font-mono"
              />
            </div>
            <BrutalToggle label={ui.csvIncludeCreate} checked={sqlIncludeCreate} onChange={setSqlIncludeCreate} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  {sqlSource === 'csv' ? 'CSV' : 'JSON'}
                </span>
              </div>
              <textarea
                value={sqlSource === 'csv' ? rawCsv : jsonInput}
                onChange={(e) =>
                  sqlSource === 'csv' ? setRawCsv(e.target.value) : setJsonInput(e.target.value)
                }
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput title={ui.csvGeneratedSql} code={sqlOutput} filename={`${sqlTable || 'data'}.sql`} maxHeight="360px" />
          </div>
        </div>
      )}
    </div>
  );
};

export default CsvStudioEngine;
