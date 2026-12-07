import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import yaml from 'js-yaml';
import { diffJson } from 'diff';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileUp,
  Minimize2,
  Sparkles,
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

type JsonViewTab =
  | 'raw'
  | 'tree'
  | 'table'
  | 'schema'
  | 'yaml'
  | 'csv'
  | 'diff'
  | 'jsonpath'
  | 'typescript'
  | 'flatten'
  | 'escape';

type IndentOption = '2' | '4' | 'tab';

const SAMPLE_JSON = JSON.stringify(
  {
    service: 'briktools-api',
    version: '2.4.0',
    active: true,
    limits: {
      requestsPerMinute: 1200,
      maxPayloadMb: 25,
    },
    users: [
      { id: 1, name: 'Ada Lovelace', role: 'admin', tags: ['math', 'compiler'], score: 98.5 },
      { id: 2, name: 'Grace Hopper', role: 'maintainer', tags: ['cobol', 'systems'], score: 96.2 },
      { id: 3, name: 'Alan Turing', role: 'researcher', tags: ['crypto', 'logic'], score: 99.1 },
    ],
  },
  null,
  2
);

const SAMPLE_DIFF_RIGHT = JSON.stringify(
  {
    service: 'briktools-api',
    version: '2.5.0',
    active: true,
    limits: {
      requestsPerMinute: 2400,
      maxPayloadMb: 25,
      burst: 150,
    },
    users: [
      { id: 1, name: 'Ada Lovelace', role: 'owner', tags: ['math', 'compiler'], score: 98.5 },
      { id: 2, name: 'Grace Hopper', role: 'maintainer', tags: ['cobol', 'systems'], score: 96.2 },
      { id: 4, name: 'Margaret Hamilton', role: 'lead', tags: ['flight', 'reliability'], score: 97.8 },
    ],
  },
  null,
  2
);

const SAMPLE_YAML = `service: briktools-api
version: 2.4.0
active: true
limits:
  requestsPerMinute: 1200
  maxPayloadMb: 25
users:
  - id: 1
    name: Ada Lovelace
    role: admin
    tags:
      - math
      - compiler
`;

function modeToInitialTab(mode?: string): JsonViewTab {
  switch (mode) {
    case 'json-viewer':
      return 'tree';
    case 'json-schema':
      return 'schema';
    case 'json-diff':
      return 'diff';
    case 'yaml-json':
      return 'yaml';
    case 'json-path':
      return 'jsonpath';
    case 'json-to-typescript':
      return 'typescript';
    case 'json-flatten':
    case 'json-unflatten':
      return 'flatten';
    case 'json-escape':
    case 'json-unescape':
      return 'escape';
    default:
      return 'raw';
  }
}

function getIndentValue(indent: IndentOption): string | number {
  if (indent === 'tab') return '\t';
  return indent === '4' ? 4 : 2;
}

function sortObjectKeys(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(sortObjectKeys);
  if (val !== null && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(obj).sort((a, b) => a.localeCompare(b))) {
      sorted[k] = sortObjectKeys(obj[k]);
    }
    return sorted;
  }
  return val;
}

function computeJsonStats(val: unknown): { keys: number; depth: number; nodes: number } {
  let keys = 0;
  let nodes = 0;
  function walk(v: unknown, d: number): number {
    nodes += 1;
    if (Array.isArray(v)) {
      let maxD = d;
      for (const item of v) maxD = Math.max(maxD, walk(item, d + 1));
      return maxD;
    }
    if (v !== null && typeof v === 'object') {
      const entries = Object.entries(v as Record<string, unknown>);
      keys += entries.length;
      let maxD = d;
      for (const [, child] of entries) maxD = Math.max(maxD, walk(child, d + 1));
      return maxD;
    }
    return d;
  }
  const depth = walk(val, 1);
  return { keys, depth, nodes };
}

function extractLineColFromError(raw: string, errMsg: string): string {
  const posMatch = errMsg.match(/position\s+(\d+)/i);
  if (posMatch) {
    const pos = Number(posMatch[1]);
    const slice = raw.slice(0, pos);
    const lines = slice.split('\n');
    const line = lines.length;
    const col = lines[lines.length - 1].length + 1;
    return `${errMsg} (Line ${line}, Col ${col})`;
  }
  return errMsg;
}

function flattenJson(
  val: unknown,
  prefix = '',
  out: Record<string, unknown> = {},
  sep = '.'
): Record<string, unknown> {
  if (val === null || typeof val !== 'object') {
    if (prefix) out[prefix] = val;
    return out;
  }
  if (Array.isArray(val)) {
    if (val.length === 0 && prefix) {
      out[prefix] = [];
      return out;
    }
    val.forEach((item, idx) => {
      const nextKey = prefix ? `${prefix}${sep}${idx}` : String(idx);
      flattenJson(item, nextKey, out, sep);
    });
    return out;
  }
  const entries = Object.entries(val as Record<string, unknown>);
  if (entries.length === 0 && prefix) {
    out[prefix] = {};
    return out;
  }
  for (const [k, v] of entries) {
    const nextKey = prefix ? `${prefix}${sep}${k}` : k;
    flattenJson(v, nextKey, out, sep);
  }
  return out;
}

function unflattenJson(flat: Record<string, unknown>, sep = '.'): unknown {
  const root: Record<string, unknown> = {};
  for (const [compound, value] of Object.entries(flat)) {
    const parts = compound.split(sep);
    let curr: Record<string, unknown> | unknown[] = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const nextIsIndex = !isLast && /^\d+$/.test(parts[i + 1]);
      if (Array.isArray(curr)) {
        const idx = Number(part);
        if (isLast) {
          curr[idx] = value;
        } else {
          if (curr[idx] == null || typeof curr[idx] !== 'object') {
            curr[idx] = nextIsIndex ? [] : {};
          }
          curr = curr[idx] as Record<string, unknown> | unknown[];
        }
      } else {
        if (isLast) {
          curr[part] = value;
        } else {
          if (curr[part] == null || typeof curr[part] !== 'object') {
            curr[part] = nextIsIndex ? [] : {};
          }
          curr = curr[part] as Record<string, unknown> | unknown[];
        }
      }
    }
  }
  const topKeys = Object.keys(root);
  if (topKeys.length > 0 && topKeys.every((k) => /^\d+$/.test(k))) {
    const arr: unknown[] = [];
    for (const k of topKeys) arr[Number(k)] = root[k];
    return arr;
  }
  return root;
}

// JSON Schema generator (Draft 2020-12)
function inferJsonSchema(val: unknown): Record<string, unknown> {
  if (val === null) return { type: 'null' };
  if (typeof val === 'boolean') return { type: 'boolean' };
  if (typeof val === 'number') return { type: Number.isInteger(val) ? 'integer' : 'number' };
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return { type: 'string', format: 'date-time' };
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return { type: 'string', format: 'email' };
    if (/^https?:\/\//.test(val)) return { type: 'string', format: 'uri' };
    return { type: 'string' };
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return { type: 'array', items: {} };
    const itemSchemas = val.map(inferJsonSchema);
    const first = JSON.stringify(itemSchemas[0]);
    const allSame = itemSchemas.every((s) => JSON.stringify(s) === first);
    if (allSame) return { type: 'array', items: itemSchemas[0] };
    // Merge object properties if all items are objects
    if (val.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x))) {
      const mergedProps: Record<string, Record<string, unknown>> = {};
      const counts: Record<string, number> = {};
      for (const obj of val as Record<string, unknown>[]) {
        for (const [k, v] of Object.entries(obj)) {
          counts[k] = (counts[k] || 0) + 1;
          if (!mergedProps[k]) mergedProps[k] = inferJsonSchema(v);
        }
      }
      const required = Object.keys(counts).filter((k) => counts[k] === val.length);
      return {
        type: 'array',
        items: {
          type: 'object',
          properties: mergedProps,
          required,
        },
      };
    }
    return { type: 'array', items: itemSchemas[0] };
  }
  const obj = val as Record<string, unknown>;
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    properties[k] = inferJsonSchema(v);
    required.push(k);
  }
  return { type: 'object', properties, required };
}

function validateAgainstSchema(
  data: unknown,
  schema: Record<string, unknown>,
  path = '$'
): string[] {
  const errors: string[] = [];
  const expectedType = schema.type;
  if (expectedType) {
    const actualType =
      data === null
        ? 'null'
        : Array.isArray(data)
        ? 'array'
        : typeof data === 'number' && Number.isInteger(data)
        ? 'integer'
        : typeof data;
    const allowed = Array.isArray(expectedType) ? expectedType : [expectedType];
    const matches = allowed.some(
      (t) => t === actualType || (t === 'number' && actualType === 'integer')
    );
    if (!matches) {
      errors.push(`${path}: expected ${allowed.join('|')}, got ${actualType}`);
      return errors;
    }
  }
  if (typeof schema.minLength === 'number' && typeof data === 'string' && data.length < schema.minLength) {
    errors.push(`${path}: string length ${data.length} < minLength ${schema.minLength}`);
  }
  if (typeof schema.minimum === 'number' && typeof data === 'number' && data < schema.minimum) {
    errors.push(`${path}: ${data} < minimum ${schema.minimum}`);
  }
  if (typeof schema.maximum === 'number' && typeof data === 'number' && data > schema.maximum) {
    errors.push(`${path}: ${data} > maximum ${schema.maximum}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((v) => JSON.stringify(v) === JSON.stringify(data))) {
    errors.push(`${path}: value not in enum [${schema.enum.join(', ')}]`);
  }
  if (data !== null && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const req of schema.required as string[]) {
        if (!(req in obj)) errors.push(`${path}: missing required property "${req}"`);
      }
    }
    const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [k, propSchema] of Object.entries(props)) {
      if (k in obj) {
        errors.push(...validateAgainstSchema(obj[k], propSchema, `${path}.${k}`));
      }
    }
  }
  if (Array.isArray(data) && schema.items && typeof schema.items === 'object') {
    const itemSchema = schema.items as Record<string, unknown>;
    data.forEach((item, i) => {
      errors.push(...validateAgainstSchema(item, itemSchema, `${path}[${i}]`));
    });
  }
  return errors;
}

// TypeScript interface generator
function pascalCase(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase());
  const first = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return /^[A-Za-z_]/.test(first) ? first : `T${first}`;
}

function generateTypeScript(val: unknown, rootName = 'Root'): string {
  const interfaces = new Map<string, string>();
  const usedNames = new Set<string>();

  function uniqueName(base: string): string {
    let candidate = pascalCase(base || 'Item');
    let i = 2;
    while (usedNames.has(candidate)) {
      candidate = `${pascalCase(base)}${i++}`;
    }
    usedNames.add(candidate);
    return candidate;
  }

  function resolveType(v: unknown, hint: string): string {
    if (v === null) return 'null';
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return typeof v;
    if (Array.isArray(v)) {
      if (v.length === 0) return 'unknown[]';
      if (v.every((item) => item !== null && typeof item === 'object' && !Array.isArray(item))) {
        const merged: Record<string, unknown[]> = {};
        for (const obj of v as Record<string, unknown>[]) {
          for (const [k, child] of Object.entries(obj)) {
            if (!merged[k]) merged[k] = [];
            merged[k].push(child);
          }
        }
        const ifaceName = uniqueName(hint.endsWith('s') ? hint.slice(0, -1) : `${hint}Item`);
        const lines: string[] = [];
        for (const [k, vals] of Object.entries(merged)) {
          const optional = vals.length < v.length ? '?' : '';
          const types = Array.from(new Set(vals.map((item) => resolveType(item, k))));
          const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
          lines.push(`  ${safeKey}${optional}: ${types.join(' | ')};`);
        }
        interfaces.set(ifaceName, `export interface ${ifaceName} {\n${lines.join('\n')}\n}`);
        return `${ifaceName}[]`;
      }
      const elemTypes = Array.from(new Set(v.map((item) => resolveType(item, hint))));
      return elemTypes.length === 1 ? `${elemTypes[0]}[]` : `(${elemTypes.join(' | ')})[]`;
    }
    const obj = v as Record<string, unknown>;
    const ifaceName = uniqueName(hint);
    const lines: string[] = [];
    for (const [k, child] of Object.entries(obj)) {
      const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
      lines.push(`  ${safeKey}: ${resolveType(child, k)};`);
    }
    interfaces.set(ifaceName, `export interface ${ifaceName} {\n${lines.join('\n')}\n}`);
    return ifaceName;
  }

  const rootType = resolveType(val, rootName);
  const blocks = Array.from(interfaces.values());
  if (Array.isArray(val) || typeof val !== 'object' || val === null) {
    blocks.push(`export type ${pascalCase(rootName)} = ${rootType};`);
  }
  return blocks.join('\n\n');
}

// Lightweight JSONPath evaluator supporting $, .prop, [idx], [*], ..prop, [start:end], [?(@.k op v)]
interface JsonPathMatch {
  path: string;
  value: unknown;
}

function evaluateJsonPath(root: unknown, expr: string): JsonPathMatch[] {
  const q = expr.trim();
  if (!q || q[0] !== '$') throw new Error('JSONPath must start with "$"');
  let nodes: JsonPathMatch[] = [{ path: '$', value: root }];
  let i = 1;

  function collectRecursive(node: JsonPathMatch, key: string | null): JsonPathMatch[] {
    const out: JsonPathMatch[] = [];
    function walk(val: unknown, p: string) {
      if (key === null) out.push({ path: p, value: val });
      if (Array.isArray(val)) {
        val.forEach((item, idx) => {
          if (key === null || String(idx) === key) {
            if (key !== null) out.push({ path: `${p}[${idx}]`, value: item });
          }
          walk(item, `${p}[${idx}]`);
        });
      } else if (val !== null && typeof val === 'object') {
        for (const [k, child] of Object.entries(val as Record<string, unknown>)) {
          const nextP = `${p}.${k}`;
          if (key === k) out.push({ path: nextP, value: child });
          walk(child, nextP);
        }
      }
    }
    walk(node.value, node.path);
    return out;
  }

  while (i < q.length) {
    if (q.slice(i, i + 2) === '..') {
      i += 2;
      let key = '';
      while (i < q.length && q[i] !== '.' && q[i] !== '[') key += q[i++];
      const next: JsonPathMatch[] = [];
      for (const n of nodes) next.push(...collectRecursive(n, key === '*' || key === '' ? null : key));
      nodes = next;
    } else if (q[i] === '.') {
      i += 1;
      let key = '';
      while (i < q.length && q[i] !== '.' && q[i] !== '[') key += q[i++];
      const next: JsonPathMatch[] = [];
      for (const n of nodes) {
        if (n.value !== null && typeof n.value === 'object' && !Array.isArray(n.value)) {
          const obj = n.value as Record<string, unknown>;
          if (key === '*') {
            for (const [k, v] of Object.entries(obj)) next.push({ path: `${n.path}.${k}`, value: v });
          } else if (key in obj) {
            next.push({ path: `${n.path}.${key}`, value: obj[key] });
          }
        } else if (Array.isArray(n.value) && key === '*') {
          n.value.forEach((v, idx) => next.push({ path: `${n.path}[${idx}]`, value: v }));
        }
      }
      nodes = next;
    } else if (q[i] === '[') {
      const end = q.indexOf(']', i);
      if (end === -1) throw new Error('Unclosed "[" in JSONPath');
      const inner = q.slice(i + 1, end).trim();
      i = end + 1;
      const next: JsonPathMatch[] = [];

      if (inner === '*') {
        for (const n of nodes) {
          if (Array.isArray(n.value)) {
            n.value.forEach((v, idx) => next.push({ path: `${n.path}[${idx}]`, value: v }));
          } else if (n.value !== null && typeof n.value === 'object') {
            for (const [k, v] of Object.entries(n.value as Record<string, unknown>)) {
              next.push({ path: `${n.path}.${k}`, value: v });
            }
          }
        }
      } else if (inner.startsWith('?(') && inner.endsWith(')')) {
        const cond = inner.slice(2, -1).trim();
        const m = cond.match(/^@\.([A-Za-z0-9_.-]+)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
        if (!m) throw new Error(`Unsupported filter expression: ${cond}`);
        const [, fieldPath, op, rawTarget] = m;
        let target: unknown = rawTarget.trim();
        if ((rawTarget.startsWith('"') && rawTarget.endsWith('"')) || (rawTarget.startsWith("'") && rawTarget.endsWith("'"))) {
          target = rawTarget.slice(1, -1);
        } else if (rawTarget === 'true' || rawTarget === 'false') {
          target = rawTarget === 'true';
        } else if (!Number.isNaN(Number(rawTarget))) {
          target = Number(rawTarget);
        }
        for (const n of nodes) {
          const items = Array.isArray(n.value)
            ? n.value.map((v, idx) => ({ path: `${n.path}[${idx}]`, value: v }))
            : [];
          for (const item of items) {
            let cur: unknown = item.value;
            for (const seg of fieldPath.split('.')) {
              cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[seg] : undefined;
            }
            const ok =
              op === '=='
                ? cur === target
                : op === '!='
                ? cur !== target
                : typeof cur === 'number' && typeof target === 'number'
                ? op === '>'
                  ? cur > target
                  : op === '<'
                  ? cur < target
                  : op === '>='
                  ? cur >= target
                  : cur <= target
                : false;
            if (ok) next.push(item);
          }
        }
      } else if (inner.includes(':')) {
        const [sStr, eStr] = inner.split(':');
        for (const n of nodes) {
          if (Array.isArray(n.value)) {
            const start = sStr ? Number(sStr) : 0;
            const stop = eStr ? Number(eStr) : n.value.length;
            const sliced = n.value.slice(start, stop);
            const baseIdx = start < 0 ? Math.max(0, n.value.length + start) : start;
            sliced.forEach((v, idx) => next.push({ path: `${n.path}[${baseIdx + idx}]`, value: v }));
          }
        }
      } else if ((inner.startsWith("'") && inner.endsWith("'")) || (inner.startsWith('"') && inner.endsWith('"'))) {
        const key = inner.slice(1, -1);
        for (const n of nodes) {
          if (n.value !== null && typeof n.value === 'object' && !Array.isArray(n.value)) {
            const obj = n.value as Record<string, unknown>;
            if (key in obj) next.push({ path: `${n.path}.${key}`, value: obj[key] });
          }
        }
      } else if (/^-?\d+$/.test(inner)) {
        const idx = Number(inner);
        for (const n of nodes) {
          if (Array.isArray(n.value)) {
            const actual = idx < 0 ? n.value.length + idx : idx;
            if (actual >= 0 && actual < n.value.length) {
              next.push({ path: `${n.path}[${actual}]`, value: n.value[actual] });
            }
          }
        }
      } else {
        throw new Error(`Unsupported bracket segment: [${inner}]`);
      }
      nodes = next;
    } else {
      throw new Error(`Unexpected token "${q[i]}" at index ${i}`);
    }
  }
  return nodes;
}

function jsonToCsvString(val: unknown): string {
  const rows: Record<string, unknown>[] = Array.isArray(val)
    ? val.map((item) =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? flattenJson(item)
          : { value: item }
      )
    : val !== null && typeof val === 'object'
    ? [flattenJson(val)]
    : [{ value: val }];
  if (rows.length === 0) return '';
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const esc = (cell: unknown) => {
    const s = cell === undefined || cell === null ? '' : typeof cell === 'object' ? JSON.stringify(cell) : String(cell);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    headers.map(esc).join(','),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(',')),
  ].join('\n');
}

const TreeNode: React.FC<{
  name: string;
  value: unknown;
  path: string;
  depth: number;
  onSelectPath: (path: string, value: unknown) => void;
}> = ({ name, value, path, depth, onSelectPath }) => {
  const [open, setOpen] = useState(depth < 2);
  const isArr = Array.isArray(value);
  const isObj = value !== null && typeof value === 'object';

  if (!isObj) {
    const typeColor =
      value === null
        ? 'text-[var(--ink-3)]'
        : typeof value === 'string'
        ? 'text-[var(--success)]'
        : typeof value === 'number'
        ? 'text-[var(--accent)]'
        : 'text-[var(--warning)]';
    return (
      <div
        onClick={() => onSelectPath(path, value)}
        className="flex cursor-pointer items-baseline gap-2 rounded px-1.5 py-0.5 font-mono text-xs hover:bg-[var(--cat-soft)]"
      >
        <span className="font-bold text-[var(--ink)]">{name}:</span>
        <span className={`break-all ${typeColor}`}>{JSON.stringify(value)}</span>
      </div>
    );
  }

  const entries = isArr
    ? (value as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-left hover:bg-[var(--cat-soft)]"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
        <span className="font-bold text-[var(--ink)]">{name}</span>
        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.2 text-[10px] text-[var(--ink-2)]">
          {isArr ? `Array(${entries.length})` : `Object{${entries.length}}`}
        </span>
      </button>
      {open && (
        <div className="ml-4 border-l border-[var(--line-mid)] pl-2.5">
          {entries.length === 0 ? (
            <div className="px-1.5 py-0.5 text-[var(--ink-3)]">{isArr ? '[]' : '{}'}</div>
          ) : (
            entries.map(([k, v]) => (
              <TreeNode
                key={k}
                name={isArr ? `[${k}]` : k}
                value={v}
                path={isArr ? `${path}[${k}]` : `${path}.${k}`}
                depth={depth + 1}
                onSelectPath={onSelectPath}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
};

export const JsonStudioEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const ui = useEngineUi();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<JsonViewTab>(() => modeToInitialTab(mode));
  const [rawText, setRawText] = useState<string>(() => {
    if (initialText) return initialText;
    if (mode === 'json-escape') return 'Hello "JSON" world\nLine 2\tTabbed';
    if (mode === 'json-unescape') return '"Hello \\"JSON\\" world\\nLine 2\\tTabbed"';
    if (mode === 'json-unflatten') {
      return JSON.stringify({ 'app.name': 'BrikTools', 'app.port': 3000, 'tags.0': 'fast', 'tags.1': 'local' }, null, 2);
    }
    return SAMPLE_JSON;
  });
  const [indent, setIndent] = useState<IndentOption>('2');
  const [sortKeys, setSortKeys] = useState<boolean>(mode === 'json-sort-keys');
  const [jsonLines, setJsonLines] = useState<boolean>(false);

  // Sub-tool states
  const [selectedTreeInfo, setSelectedTreeInfo] = useState<{ path: string; preview: string } | null>(null);
  const [diffRightText, setDiffRightText] = useState<string>(SAMPLE_DIFF_RIGHT);
  const [yamlText, setYamlText] = useState<string>(SAMPLE_YAML);
  const [yamlDirection, setYamlDirection] = useState<'json-to-yaml' | 'yaml-to-json'>(
    mode === 'yaml-json' ? 'yaml-to-json' : 'json-to-yaml'
  );
  const [jsonPathExpr, setJsonPathExpr] = useState<string>('$.users[?(@.score > 97)].name');
  const [tsRootName, setTsRootName] = useState<string>('ApiConfig');
  const [schemaText, setSchemaText] = useState<string>('');
  const [flattenMode, setFlattenMode] = useState<'flatten' | 'unflatten'>(
    mode === 'json-unflatten' ? 'unflatten' : 'flatten'
  );
  const [flattenSep, setFlattenSep] = useState<string>('.');
  const [escapeDirection, setEscapeDirection] = useState<'escape' | 'unescape'>(
    mode === 'json-unescape' ? 'unescape' : 'escape'
  );

  // Consume initialFile
  useEffect(() => {
    if (!initialFile) return;
    void initialFile.text().then((txt) => {
      if (initialFile.name.endsWith('.yaml') || initialFile.name.endsWith('.yml')) {
        setYamlText(txt);
        setYamlDirection('yaml-to-json');
        setActiveTab('yaml');
        try {
          const parsed = yaml.load(txt);
          setRawText(JSON.stringify(parsed, null, 2));
        } catch {
          setRawText(txt);
        }
      } else {
        setRawText(txt);
      }
    });
  }, [initialFile]);

  // Parse JSON (or NDJSON)
  const parsedState = useMemo(() => {
    if (!rawText.trim()) {
      return { valid: false, value: null as unknown, error: 'Input is empty', stats: null };
    }
    try {
      let val: unknown;
      if (jsonLines) {
        const lines = rawText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        val = lines.map((l) => JSON.parse(l));
      } else {
        val = JSON.parse(rawText);
      }
      if (sortKeys) val = sortObjectKeys(val);
      const stats = computeJsonStats(val);
      return { valid: true, value: val, error: null as string | null, stats };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        valid: false,
        value: null as unknown,
        error: extractLineColFromError(rawText, msg),
        stats: null,
      };
    }
  }, [rawText, jsonLines, sortKeys]);

  // Auto-apply minifier on initial load if slug is json-minifier? Keep editable and offer one-click Minify + auto-sync preview
  const formattedJson = useMemo(() => {
    if (!parsedState.valid) return '';
    if (jsonLines && Array.isArray(parsedState.value)) {
      return parsedState.value.map((item) => JSON.stringify(item)).join('\n');
    }
    return JSON.stringify(parsedState.value, null, getIndentValue(indent));
  }, [parsedState, indent, jsonLines]);

  const minifiedJson = useMemo(() => {
    if (!parsedState.valid) return '';
    if (jsonLines && Array.isArray(parsedState.value)) {
      return parsedState.value.map((item) => JSON.stringify(item)).join('\n');
    }
    return JSON.stringify(parsedState.value);
  }, [parsedState, jsonLines]);

  // Update status bar
  useEffect(() => {
    const bytes = new Blob([rawText]).size;
    if (activeTab === 'escape') {
      onStatusChange?.(`${escapeDirection === 'escape' ? 'Escaping' : 'Unescaping'} · ${bytes} B`);
      return;
    }
    if (parsedState.valid && parsedState.stats) {
      onStatusChange?.(
        `${ui.jsonValid} · ${parsedState.stats.keys} · ${parsedState.stats.depth} · ${bytes} B`
      );
    } else {
      onStatusChange?.(`${ui.jsonInvalid} · ${bytes} B`);
    }
  }, [rawText, parsedState, activeTab, escapeDirection, onStatusChange, ui.jsonInvalid, ui.jsonValid]);

  const handleLoadSample = useCallback(() => {
    if (activeTab === 'yaml' && yamlDirection === 'yaml-to-json') {
      setYamlText(SAMPLE_YAML);
      try {
        setRawText(JSON.stringify(yaml.load(SAMPLE_YAML), null, 2));
      } catch {
        // ignore
      }
      return;
    }
    if (activeTab === 'escape') {
      setRawText(
        escapeDirection === 'escape'
          ? 'Hello "JSON" world\nLine 2\tTabbed'
          : '"Hello \\"JSON\\" world\\nLine 2\\tTabbed"'
      );
      return;
    }
    if (activeTab === 'flatten' && flattenMode === 'unflatten') {
      setRawText(
        JSON.stringify(
          { 'app.name': 'BrikTools', 'app.port': 3000, 'tags.0': 'fast', 'tags.1': 'local' },
          null,
          2
        )
      );
      return;
    }
    setRawText(SAMPLE_JSON);
    if (activeTab === 'diff') setDiffRightText(SAMPLE_DIFF_RIGHT);
  }, [activeTab, yamlDirection, escapeDirection, flattenMode]);

  const handleBeautify = useCallback(() => {
    if (!parsedState.valid) return;
    setRawText(formattedJson);
  }, [parsedState.valid, formattedJson]);

  const handleMinify = useCallback(() => {
    if (!parsedState.valid) return;
    setRawText(minifiedJson);
  }, [parsedState.valid, minifiedJson]);

  // Register header actions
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

  // Derived outputs per tab
  const generatedSchema = useMemo(() => {
    if (!parsedState.valid) return '';
    return JSON.stringify(
      { $schema: 'https://json-schema.org/draft/2020-12/schema', ...inferJsonSchema(parsedState.value) },
      null,
      getIndentValue(indent)
    );
  }, [parsedState, indent]);

  const activeSchemaString = schemaText || generatedSchema;

  const schemaValidationErrors = useMemo(() => {
    if (!parsedState.valid || !activeSchemaString.trim()) return [];
    try {
      const schemaObj = JSON.parse(activeSchemaString) as Record<string, unknown>;
      return validateAgainstSchema(parsedState.value, schemaObj);
    } catch (e) {
      return [`Invalid Schema JSON: ${e instanceof Error ? e.message : String(e)}`];
    }
  }, [parsedState, activeSchemaString]);

  const yamlConvertedOutput = useMemo(() => {
    if (yamlDirection === 'json-to-yaml') {
      if (!parsedState.valid) return { ok: false, text: '', error: parsedState.error || 'Invalid JSON' };
      try {
        return { ok: true, text: yaml.dump(parsedState.value, { indent: indent === '4' ? 4 : 2, sortKeys }), error: null };
      } catch (e) {
        return { ok: false, text: '', error: e instanceof Error ? e.message : String(e) };
      }
    } else {
      try {
        const loaded = yaml.load(yamlText);
        const finalVal = sortKeys ? sortObjectKeys(loaded) : loaded;
        return { ok: true, text: JSON.stringify(finalVal, null, getIndentValue(indent)), error: null };
      } catch (e) {
        return { ok: false, text: '', error: e instanceof Error ? e.message : String(e) };
      }
    }
  }, [yamlDirection, parsedState, yamlText, indent, sortKeys]);

  const csvOutput = useMemo(() => {
    if (!parsedState.valid) return '';
    return jsonToCsvString(parsedState.value);
  }, [parsedState]);

  const diffResult = useMemo(() => {
    try {
      const leftObj = JSON.parse(rawText);
      const rightObj = JSON.parse(diffRightText);
      const l = sortKeys ? sortObjectKeys(leftObj) : leftObj;
      const r = sortKeys ? sortObjectKeys(rightObj) : rightObj;
      return { ok: true, changes: diffJson(l as object, r as object), error: null };
    } catch (e) {
      return { ok: false, changes: [], error: e instanceof Error ? e.message : String(e) };
    }
  }, [rawText, diffRightText, sortKeys]);

  const jsonPathResult = useMemo(() => {
    if (!parsedState.valid) return { ok: false, matches: [] as JsonPathMatch[], error: parsedState.error };
    try {
      const matches = evaluateJsonPath(parsedState.value, jsonPathExpr);
      return { ok: true, matches, error: null };
    } catch (e) {
      return { ok: false, matches: [] as JsonPathMatch[], error: e instanceof Error ? e.message : String(e) };
    }
  }, [parsedState, jsonPathExpr]);

  const tsOutput = useMemo(() => {
    if (!parsedState.valid) return '';
    return generateTypeScript(parsedState.value, tsRootName || 'Root');
  }, [parsedState, tsRootName]);

  const flattenOutput = useMemo(() => {
    if (!parsedState.valid) return '';
    if (flattenMode === 'flatten') {
      return JSON.stringify(flattenJson(parsedState.value, '', {}, flattenSep || '.'), null, getIndentValue(indent));
    }
    if (parsedState.value !== null && typeof parsedState.value === 'object' && !Array.isArray(parsedState.value)) {
      return JSON.stringify(unflattenJson(parsedState.value as Record<string, unknown>, flattenSep || '.'), null, getIndentValue(indent));
    }
    return '// Input must be a flat JSON object to unflatten';
  }, [parsedState, flattenMode, flattenSep, indent]);

  const escapeOutput = useMemo(() => {
    if (escapeDirection === 'escape') {
      return JSON.stringify(rawText);
    }
    try {
      const trimmed = rawText.trim();
      const target = trimmed.startsWith('"') && trimmed.endsWith('"') ? trimmed : `"${rawText}"`;
      const unescaped = JSON.parse(target);
      return typeof unescaped === 'string' ? unescaped : JSON.stringify(unescaped, null, 2);
    } catch (e) {
      return `// Unescape error: ${e instanceof Error ? e.message : String(e)}`;
    }
  }, [rawText, escapeDirection]);

  // Table rows when valid array or object
  const tableData = useMemo((): { cols: string[]; rows: Record<string, unknown>[] } | null => {
    if (!parsedState.valid) return null;
    const v = parsedState.value;
    if (Array.isArray(v) && v.length > 0 && v.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x))) {
      const cols = Array.from(new Set(v.flatMap((row) => Object.keys(row as Record<string, unknown>))));
      return { cols, rows: v as Record<string, unknown>[] };
    }
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      const rows: Record<string, unknown>[] = Object.entries(v as Record<string, unknown>).map(([key, value]) => ({
        key,
        value,
      }));
      return { cols: ['key', 'value'], rows };
    }
    return null;
  }, [parsedState]);

  const tabs: { id: JsonViewTab; label: string }[] = [
    { id: 'raw', label: mode === 'json-minifier' ? ui.jsonTabMinifyFormat : ui.jsonTabRaw },
    { id: 'tree', label: ui.jsonTabTree },
    { id: 'table', label: ui.jsonTabTable },
    { id: 'schema', label: ui.jsonTabSchema },
    { id: 'yaml', label: ui.jsonTabYaml },
    { id: 'csv', label: ui.jsonTabCsv },
    { id: 'diff', label: ui.jsonTabDiff },
    { id: 'jsonpath', label: ui.jsonTabJsonPath },
    { id: 'typescript', label: ui.jsonTabTs },
    { id: 'flatten', label: ui.jsonTabFlatten },
    { id: 'escape', label: ui.jsonTabEscape },
  ];

  // Primary export payload for raw tab
  const primaryOutputText = mode === 'json-minifier' ? minifiedJson || rawText : formattedJson || rawText;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.jsonl,.ndjson,.yaml,.yml,.txt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void f.text().then((txt) => {
              if (f.name.endsWith('.yaml') || f.name.endsWith('.yml')) {
                setYamlText(txt);
                setYamlDirection('yaml-to-json');
                setActiveTab('yaml');
              } else {
                setRawText(txt);
              }
            });
          }
          e.target.value = '';
        }}
      />

      {/* Top View Tabs + Toolbar */}
      <div className="brutal-card p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BrutalTabs tabs={tabs} active={activeTab} onChange={(id) => setActiveTab(id as JsonViewTab)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-soft)] pt-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="mono-label text-[var(--ink-3)]">{ui.jsonIndent}</span>
              <select
                aria-label={ui.jsonIndent}
                value={indent}
                onChange={(e) => setIndent(e.target.value as IndentOption)}
                className="brutal-select py-1 text-xs"
              >
                <option value="2">{ui.jsonSpaces2}</option>
                <option value="4">{ui.jsonSpaces4}</option>
                <option value="tab">{ui.jsonTabIndent}</option>
              </select>
            </div>
            <BrutalToggle label={ui.jsonSortKeys} checked={sortKeys} onChange={setSortKeys} />
            <BrutalToggle label={ui.jsonLines} checked={jsonLines} onChange={setJsonLines} />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <BrutalButton size="sm" variant="accent" onClick={handleBeautify} disabled={!parsedState.valid}>
              {ui.jsonBeautify}
            </BrutalButton>
            <BrutalButton size="sm" onClick={handleMinify} disabled={!parsedState.valid}>
              <Minimize2 className="h-3.5 w-3.5" />
              <span>{ui.jsonMinify}</span>
            </BrutalButton>
            <CopyButton text={primaryOutputText} label={ui.copy} />
            <DownloadButton
              filename="data.json"
              label={ui.exportResult}
              disabled={!rawText}
              getBlob={() => new Blob([primaryOutputText], { type: 'application/json;charset=utf-8' })}
            />
          </div>
        </div>

        {/* Live Validation Banner */}
        {activeTab !== 'escape' && !(activeTab === 'yaml' && yamlDirection === 'yaml-to-json') && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-sm)] border px-3 py-1.5 font-mono text-xs ${
              parsedState.valid
                ? 'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_10%,var(--surface))] text-[var(--success)]'
                : 'border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,var(--surface))] text-[var(--danger)]'
            }`}
          >
            <div className="flex items-center gap-2">
              {parsedState.valid ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span className="font-bold">
                {parsedState.valid ? ui.jsonValid : parsedState.error}
              </span>
            </div>
            {parsedState.valid && parsedState.stats && (
              <div className="flex items-center gap-3 text-[var(--ink-2)]">
                <span>Keys: {parsedState.stats.keys}</span>
                <span>Depth: {parsedState.stats.depth}</span>
                <span>Nodes: {parsedState.stats.nodes}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Content Area by Active Tab */}
      {activeTab === 'raw' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="brutal-card overflow-hidden">
            <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">{ui.jsonInput}</span>
              <span className="font-mono text-[11px] text-[var(--ink-3)]">{rawText.split('\n').length}</span>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              rows={18}
              className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs leading-relaxed outline-none"
              placeholder={ui.jsonPlaceholder}
            />
          </div>
          <CodeOutput
            title={mode === 'json-minifier' ? ui.jsonMinifiedOutput : ui.jsonFormattedOutput}
            code={
              parsedState.valid
                ? mode === 'json-minifier'
                  ? minifiedJson
                  : formattedJson
                : `// ${parsedState.error ?? ui.jsonInvalid}`
            }
            filename={mode === 'json-minifier' ? 'minified.json' : 'formatted.json'}
            maxHeight="420px"
          />
        </div>
      )}

      {activeTab === 'tree' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="brutal-card overflow-hidden lg:col-span-5">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">{ui.jsonInput}</span>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              rows={18}
              className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs leading-relaxed outline-none"
            />
          </div>
          <div className="brutal-card flex flex-col overflow-hidden lg:col-span-7">
            <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">{ui.jsonInteractiveTree}</span>
              {selectedTreeInfo && (
                <div className="flex items-center gap-2">
                  <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px]">{selectedTreeInfo.path}</code>
                  <CopyButton text={selectedTreeInfo.path} label={ui.jsonCopyPath} />
                </div>
              )}
            </div>
            <div className="max-h-[430px] overflow-auto bg-[var(--field)] p-3">
              {parsedState.valid ? (
                <TreeNode
                  name="$"
                  value={parsedState.value}
                  path="$"
                  depth={0}
                  onSelectPath={(p, v) => setSelectedTreeInfo({ path: p, preview: JSON.stringify(v) })}
                />
              ) : (
                <div className="font-mono text-xs text-[var(--danger)]">{parsedState.error}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'table' && (
        <div className="brutal-card overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">{ui.jsonTableView}</span>
            {csvOutput && (
              <DownloadButton
                filename="table.csv"
                label={ui.jsonExportCsv}
                getBlob={() => new Blob([csvOutput], { type: 'text/csv;charset=utf-8' })}
              />
            )}
          </div>
          {tableData ? (
            <div className="max-h-[460px] overflow-auto">
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead className="sticky top-0 bg-[var(--surface-2)]">
                  <tr>
                    <th className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2 text-[var(--ink-3)]">#</th>
                    {tableData.cols.map((col) => (
                      <th key={col} className="border-b-[var(--bw)] border-r border-[var(--ink)] px-3 py-2 font-black">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableData.rows.slice(0, 500).map((row, idx) => (
                    <tr key={idx} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                      <td className="border-r border-[var(--line-soft)] px-3 py-1.5 text-[var(--ink-3)]">{idx + 1}</td>
                      {tableData.cols.map((col) => {
                        const cell = row[col];
                        const display =
                          cell === undefined
                            ? ''
                            : typeof cell === 'object' && cell !== null
                            ? JSON.stringify(cell)
                            : String(cell);
                        return (
                          <td key={col} className="max-w-[260px] truncate border-r border-[var(--line-soft)] px-3 py-1.5" title={display}>
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-6 text-sm text-[var(--ink-2)]">
              Provide a valid JSON object or array of objects to view as a table.
            </div>
          )}
        </div>
      )}

      {activeTab === 'schema' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">JSON Data</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.jsonSchemaEditable}</span>
                <div className="flex items-center gap-2">
                  <BrutalButton size="sm" onClick={() => setSchemaText(generatedSchema)}>
                    {ui.regenerate}
                  </BrutalButton>
                  <CopyButton text={activeSchemaString} label={ui.copy} />
                </div>
              </div>
              <textarea
                value={activeSchemaString}
                onChange={(e) => setSchemaText(e.target.value)}
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
          </div>
          <div className="brutal-card p-3">
            <div className="mono-label text-[var(--ink-2)]">{ui.jsonSchemaResult}</div>
            {schemaValidationErrors.length === 0 ? (
              <div className="mt-2 flex items-center gap-2 text-xs font-bold text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4" />
                <span>{ui.jsonSchemaValid}</span>
              </div>
            ) : (
              <ul className="mt-2 space-y-1 font-mono text-xs text-[var(--danger)]">
                {schemaValidationErrors.map((err, i) => (
                  <li key={i}>• {err}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {activeTab === 'yaml' && (
        <div className="space-y-3">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-2 p-3">
            <BrutalTabs
              tabs={[
                { id: 'json-to-yaml', label: 'JSON → YAML' },
                { id: 'yaml-to-json', label: 'YAML → JSON' },
              ]}
              active={yamlDirection}
              onChange={(id) => setYamlDirection(id as 'json-to-yaml' | 'yaml-to-json')}
            />
            {yamlConvertedOutput.error && (
              <span className="font-mono text-xs text-[var(--danger)]">{yamlConvertedOutput.error}</span>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  {yamlDirection === 'json-to-yaml' ? 'Input JSON' : 'Input YAML'}
                </span>
              </div>
              <textarea
                value={yamlDirection === 'json-to-yaml' ? rawText : yamlText}
                onChange={(e) =>
                  yamlDirection === 'json-to-yaml'
                    ? setRawText(e.target.value)
                    : setYamlText(e.target.value)
                }
                spellCheck={false}
                rows={16}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={yamlDirection === 'json-to-yaml' ? 'YAML Output' : 'JSON Output'}
              code={yamlConvertedOutput.ok ? yamlConvertedOutput.text : `// ${yamlConvertedOutput.error}`}
              filename={yamlDirection === 'json-to-yaml' ? 'output.yaml' : 'output.json'}
              maxHeight="380px"
            />
          </div>
        </div>
      )}

      {activeTab === 'csv' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="brutal-card overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Input JSON</span>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              spellCheck={false}
              rows={16}
              className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
            />
          </div>
          <CodeOutput
            title="CSV Output"
            code={parsedState.valid ? csvOutput : `// ${parsedState.error}`}
            filename="export.csv"
            maxHeight="380px"
          />
        </div>
      )}

      {activeTab === 'diff' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Left JSON (Original)</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Right JSON (Modified)</span>
              </div>
              <textarea
                value={diffRightText}
                onChange={(e) => setDiffRightText(e.target.value)}
                spellCheck={false}
                rows={12}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
          </div>
          <div className="brutal-card overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Structural JSON Diff</span>
            </div>
            <div className="max-h-[340px] overflow-auto bg-[var(--field)] p-3 font-mono text-xs">
              {diffResult.ok ? (
                diffResult.changes.map((part, idx) => (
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
                      .filter((line, li, arr) => li < arr.length - 1 || line !== '')
                      .map((line) => `${part.added ? '+ ' : part.removed ? '- ' : '  '}${line}`)
                      .join('\n')}
                  </pre>
                ))
              ) : (
                <div className="text-[var(--danger)]">{diffResult.error}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'jsonpath' && (
        <div className="space-y-4">
          <div className="brutal-card p-3 space-y-2">
            <BrutalInput
              label={ui.jsonPathLabel}
              value={jsonPathExpr}
              onChange={(e) => setJsonPathExpr(e.target.value)}
              className="font-mono"
            />
            <div className="flex flex-wrap gap-1.5 text-xs">
              {['$.users[*].name', '$.users[?(@.score > 97)]', '$..tags[*]', '$.limits.*'].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setJsonPathExpr(ex)}
                  className="rounded border border-[var(--line-mid)] bg-[var(--field)] px-2 py-0.5 font-mono text-[11px] hover:border-[var(--ink)] cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.jsonInput}</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={fmtUi(ui.jsonPathMatches, { count: jsonPathResult.matches.length })}
              code={
                jsonPathResult.ok
                  ? JSON.stringify(
                      jsonPathResult.matches.map((m) => ({ path: m.path, value: m.value })),
                      null,
                      getIndentValue(indent)
                    )
                  : `// ${jsonPathResult.error}`
              }
              filename="jsonpath-matches.json"
              maxHeight="360px"
            />
          </div>
        </div>
      )}

      {activeTab === 'typescript' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalInput
              label={ui.jsonTsRootName}
              value={tsRootName}
              onChange={(e) => setTsRootName(e.target.value)}
              className="max-w-xs font-mono"
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.jsonInput}</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                rows={16}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={ui.jsonTsInterfaces}
              code={parsedState.valid ? tsOutput : `// ${parsedState.error}`}
              filename="types.ts"
              maxHeight="380px"
            />
          </div>
        </div>
      )}

      {activeTab === 'flatten' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end gap-4 p-3">
            <BrutalTabs
              tabs={[
                { id: 'flatten', label: ui.jsonFlatten },
                { id: 'unflatten', label: ui.jsonUnflatten },
              ]}
              active={flattenMode}
              onChange={(id) => setFlattenMode(id as 'flatten' | 'unflatten')}
            />
            <BrutalInput
              label={ui.jsonSeparator}
              value={flattenSep}
              onChange={(e) => setFlattenSep(e.target.value)}
              className="w-24 font-mono"
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.jsonInput}</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                rows={15}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={flattenMode === 'flatten' ? ui.jsonFlatten : ui.jsonUnflatten}
              code={parsedState.valid ? flattenOutput : `// ${parsedState.error}`}
              filename={`${flattenMode}.json`}
              maxHeight="360px"
            />
          </div>
        </div>
      )}

      {activeTab === 'escape' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'escape', label: ui.jsonEscapeStr },
                { id: 'unescape', label: ui.jsonUnescapeStr },
              ]}
              active={escapeDirection}
              onChange={(id) => setEscapeDirection(id as 'escape' | 'unescape')}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="brutal-card overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">{ui.inputLabel}</span>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                spellCheck={false}
                rows={14}
                className="w-full resize-y bg-[var(--field)] p-3 font-mono text-xs outline-none"
              />
            </div>
            <CodeOutput
              title={escapeDirection === 'escape' ? ui.jsonEscapeStr : ui.jsonUnescapeStr}
              code={escapeOutput}
              filename="string.txt"
              maxHeight="340px"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default JsonStudioEngine;
