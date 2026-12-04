import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import yaml from 'js-yaml';
import Papa from 'papaparse';
import { z } from 'zod';
import { fail, getToolAnnotations, ok } from '../config.js';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
      out[key] = sortKeysDeep(value[key]);
    }
    return out;
  }
  return value;
}

function flattenJson(
  value: unknown,
  prefix = '',
  out: Record<string, unknown> = {}
): Record<string, unknown> {
  if (Array.isArray(value)) {
    if (value.length === 0 && prefix) {
      out[prefix] = [];
      return out;
    }
    value.forEach((item, idx) => {
      const nextKey = prefix ? `${prefix}.${idx}` : String(idx);
      flattenJson(item, nextKey, out);
    });
    return out;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0 && prefix) {
      out[prefix] = {};
      return out;
    }
    for (const key of keys) {
      const nextKey = prefix ? `${prefix}.${key}` : key;
      flattenJson(value[key], nextKey, out);
    }
    return out;
  }
  if (prefix) out[prefix] = value;
  return out;
}

function unflattenJson(flat: Record<string, unknown>): unknown {
  const root: Record<string, unknown> = {};
  for (const [compoundKey, val] of Object.entries(flat)) {
    const parts = compoundKey.split('.');
    let cursor: Record<string, unknown> | unknown[] = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const nextPart = parts[i + 1];
      const nextIsIndex = nextPart !== undefined && /^\d+$/.test(nextPart);
      if (isLast) {
        if (Array.isArray(cursor) && /^\d+$/.test(part)) {
          cursor[Number(part)] = val;
        } else {
          (cursor as Record<string, unknown>)[part] = val;
        }
      } else {
        const currentObj = cursor as Record<string, unknown>;
        if (currentObj[part] === undefined || typeof currentObj[part] !== 'object' || currentObj[part] === null) {
          currentObj[part] = nextIsIndex ? [] : {};
        }
        cursor = currentObj[part] as Record<string, unknown> | unknown[];
      }
    }
  }
  return root;
}

function toPascalIdent(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  if (!cleaned) return 'Root';
  return /^\d/.test(cleaned) ? `T${cleaned}` : cleaned;
}

function jsonToTypeScript(value: unknown, rootName = 'Root'): string {
  const interfaces = new Map<string, string>();
  const usedNames = new Set<string>();

  function reserveName(hint: string): string {
    const base = toPascalIdent(hint);
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let idx = 2;
    while (usedNames.has(`${base}${idx}`)) idx++;
    const name = `${base}${idx}`;
    usedNames.add(name);
    return name;
  }

  function inferType(val: unknown, nameHint: string): string {
    if (val === null) return 'null';
    if (Array.isArray(val)) {
      if (val.length === 0) return 'unknown[]';
      if (val.every(isPlainObject)) {
        const mergedKeys = new Set<string>();
        val.forEach((obj) => Object.keys(obj).forEach((k) => mergedKeys.add(k)));
        const ifaceName = reserveName(nameHint);
        const lines: string[] = [];
        for (const key of mergedKeys) {
          const presentCount = val.filter((o) => key in o).length;
          const optional = presentCount < val.length ? '?' : '';
          const types = Array.from(
            new Set(val.filter((o) => key in o).map((o) => inferType(o[key], key)))
          );
          const propKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
          lines.push(`  ${propKey}${optional}: ${types.join(' | ') || 'unknown'};`);
        }
        interfaces.set(ifaceName, `export interface ${ifaceName} {\n${lines.join('\n')}\n}`);
        return `${ifaceName}[]`;
      }
      const elemTypes = Array.from(new Set(val.map((item) => inferType(item, nameHint))));
      const union = elemTypes.length > 1 ? `(${elemTypes.join(' | ')})` : elemTypes[0];
      return `${union}[]`;
    }
    if (isPlainObject(val)) {
      const ifaceName = reserveName(nameHint);
      const lines = Object.entries(val).map(([key, v]) => {
        const propKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
        return `  ${propKey}: ${inferType(v, key)};`;
      });
      interfaces.set(ifaceName, `export interface ${ifaceName} {\n${lines.join('\n')}\n}`);
      return ifaceName;
    }
    return typeof val;
  }

  const rootType = inferType(value, rootName);
  const blocks = Array.from(interfaces.values());
  if (!interfaces.has(toPascalIdent(rootName))) {
    blocks.push(`export type ${toPascalIdent(rootName)} = ${rootType};`);
  }
  return blocks.join('\n\n');
}

type PathStep =
  | { kind: 'prop'; name: string }
  | { kind: 'recursive'; name: string }
  | { kind: 'wildcard' }
  | { kind: 'index'; index: number }
  | { kind: 'indices'; indices: number[] }
  | { kind: 'slice'; start?: number; end?: number };

function parseJsonPath(pathExpr: string): PathStep[] {
  const expr = pathExpr.trim();
  if (!expr.startsWith('$')) {
    throw new Error('JSONPath expression must start with "$".');
  }
  const steps: PathStep[] = [];
  let i = 1;
  while (i < expr.length) {
    if (expr.startsWith('..', i)) {
      i += 2;
      if (expr[i] === '*') {
        steps.push({ kind: 'recursive', name: '*' });
        i++;
      } else {
        const match = expr.slice(i).match(/^([a-zA-Z0-9_$-]+)/);
        if (!match) throw new Error(`Invalid recursive property at position ${i}`);
        steps.push({ kind: 'recursive', name: match[1] });
        i += match[1].length;
      }
      continue;
    }
    if (expr[i] === '.') {
      i++;
      if (expr[i] === '*') {
        steps.push({ kind: 'wildcard' });
        i++;
      } else {
        const match = expr.slice(i).match(/^([a-zA-Z0-9_$-]+)/);
        if (!match) throw new Error(`Invalid property name at position ${i}`);
        steps.push({ kind: 'prop', name: match[1] });
        i += match[1].length;
      }
      continue;
    }
    if (expr[i] === '[') {
      const close = expr.indexOf(']', i);
      if (close === -1) throw new Error(`Unclosed "[" at position ${i}`);
      const inner = expr.slice(i + 1, close).trim();
      i = close + 1;
      if (inner === '*') {
        steps.push({ kind: 'wildcard' });
      } else if ((inner.startsWith("'") && inner.endsWith("'")) || (inner.startsWith('"') && inner.endsWith('"'))) {
        steps.push({ kind: 'prop', name: inner.slice(1, -1) });
      } else if (inner.includes(':')) {
        const [s, e] = inner.split(':').map((p) => (p.trim() === '' ? undefined : Number(p.trim())));
        if ((s !== undefined && Number.isNaN(s)) || (e !== undefined && Number.isNaN(e))) {
          throw new Error(`Invalid slice "[${inner}]"`);
        }
        steps.push({ kind: 'slice', start: s, end: e });
      } else if (inner.includes(',')) {
        const indices = inner.split(',').map((p) => Number(p.trim()));
        if (indices.some(Number.isNaN)) throw new Error(`Invalid index list "[${inner}]"`);
        steps.push({ kind: 'indices', indices });
      } else {
        const index = Number(inner);
        if (!Number.isInteger(index)) throw new Error(`Invalid array index "[${inner}]"`);
        steps.push({ kind: 'index', index });
      }
      continue;
    }
    throw new Error(`Unexpected character "${expr[i]}" at position ${i}`);
  }
  return steps;
}

function collectRecursive(node: unknown, targetName: string, acc: unknown[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      if (targetName === '*') acc.push(item);
      collectRecursive(item, targetName, acc);
    }
  } else if (isPlainObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (targetName === '*' || k === targetName) acc.push(v);
      collectRecursive(v, targetName, acc);
    }
  }
}

function evaluateJsonPath(root: unknown, pathExpr: string): unknown[] {
  const steps = parseJsonPath(pathExpr);
  let current: unknown[] = [root];
  for (const step of steps) {
    const next: unknown[] = [];
    for (const item of current) {
      switch (step.kind) {
        case 'prop':
          if (isPlainObject(item) && step.name in item) next.push(item[step.name]);
          break;
        case 'recursive':
          collectRecursive(item, step.name, next);
          break;
        case 'wildcard':
          if (Array.isArray(item)) next.push(...item);
          else if (isPlainObject(item)) next.push(...Object.values(item));
          break;
        case 'index':
          if (Array.isArray(item)) {
            const idx = step.index < 0 ? item.length + step.index : step.index;
            if (idx >= 0 && idx < item.length) next.push(item[idx]);
          }
          break;
        case 'indices':
          if (Array.isArray(item)) {
            for (const rawIdx of step.indices) {
              const idx = rawIdx < 0 ? item.length + rawIdx : rawIdx;
              if (idx >= 0 && idx < item.length) next.push(item[idx]);
            }
          }
          break;
        case 'slice':
          if (Array.isArray(item)) next.push(...item.slice(step.start, step.end));
          break;
      }
    }
    current = next;
  }
  return current;
}

function sqlEscapeLiteral(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'NULL';
  const str = String(value).trim();
  if (/^-?\d+(\.\d+)?$/.test(str)) return str;
  if (str.toLowerCase() === 'true' || str.toLowerCase() === 'false') return str.toUpperCase();
  return `'${String(value).replace(/'/g, "''")}'`;
}

function inferSqlColumnType(values: unknown[]): string {
  const nonEmpty = values.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
  if (nonEmpty.length === 0) return 'TEXT';
  if (nonEmpty.every((v) => /^-?\d+$/.test(String(v).trim()))) return 'INTEGER';
  if (nonEmpty.every((v) => /^-?\d+(\.\d+)?$/.test(String(v).trim()))) return 'REAL';
  if (nonEmpty.every((v) => /^(true|false)$/i.test(String(v).trim()))) return 'BOOLEAN';
  return 'TEXT';
}

export function registerDataTools(server: McpServer): void {
  server.registerTool(
    'json_transform',
    {
      title: 'JSON & YAML Transform',
      description:
        'Format, minify, validate, sort keys, flatten/unflatten, convert to TypeScript interfaces or YAML, convert YAML to JSON, or query with JSONPath.',
      inputSchema: {
        input: z.string().describe('JSON input string (or YAML input when operation is "from_yaml").'),
        operation: z
          .enum([
            'format',
            'minify',
            'validate',
            'sort_keys',
            'flatten',
            'unflatten',
            'to_typescript',
            'to_yaml',
            'from_yaml',
            'jsonpath',
          ])
          .describe('Transformation operation to run.'),
        indent: z.number().int().min(0).max(8).default(2).describe('Indentation spaces for format/sort_keys/flatten/unflatten (default 2).'),
        path: z.string().optional().describe('JSONPath expression (required for "jsonpath", e.g. "$.users[*].email").'),
        rootName: z.string().default('Root').describe('Root interface/type name for "to_typescript" (default "Root").'),
      },
      annotations: getToolAnnotations('json_transform'),
    },
    async ({ input, operation, indent, path, rootName }) => {
      if (operation === 'validate') {
        try {
          const parsed = JSON.parse(input) as JsonValue;
          const type = Array.isArray(parsed) ? 'array' : parsed === null ? 'null' : typeof parsed;
          return ok({
            valid: true,
            type,
            sizeBytes: Buffer.byteLength(input, 'utf8'),
            ...(Array.isArray(parsed)
              ? { length: parsed.length }
              : isPlainObject(parsed)
              ? { keyCount: Object.keys(parsed).length }
              : {}),
          });
        } catch (err) {
          return ok({
            valid: false,
            error: err instanceof Error ? err.message : 'Invalid JSON',
          });
        }
      }

      if (operation === 'from_yaml') {
        try {
          const parsed = yaml.load(input);
          return ok({ result: JSON.stringify(parsed, null, indent), data: parsed });
        } catch (err) {
          return fail(err instanceof Error ? err.message : 'Failed to parse YAML');
        }
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(input);
      } catch (err) {
        return fail(`Invalid JSON input: ${err instanceof Error ? err.message : String(err)}`);
      }

      switch (operation) {
        case 'format':
          return ok({ result: JSON.stringify(parsed, null, indent) });
        case 'minify':
          return ok({ result: JSON.stringify(parsed) });
        case 'sort_keys':
          return ok({ result: JSON.stringify(sortKeysDeep(parsed), null, indent) });
        case 'flatten': {
          if (!isPlainObject(parsed) && !Array.isArray(parsed)) {
            return fail('flatten requires a JSON object or array.');
          }
          const flat = flattenJson(parsed);
          return ok({ result: JSON.stringify(flat, null, indent), data: flat });
        }
        case 'unflatten': {
          if (!isPlainObject(parsed)) {
            return fail('unflatten requires a flat JSON object.');
          }
          const nested = unflattenJson(parsed);
          return ok({ result: JSON.stringify(nested, null, indent), data: nested });
        }
        case 'to_typescript':
          return ok({ result: jsonToTypeScript(parsed, rootName) });
        case 'to_yaml':
          return ok({ result: yaml.dump(parsed, { indent: Math.max(1, indent), noRefs: true }) });
        case 'jsonpath': {
          if (!path) return fail('Parameter "path" is required for jsonpath operation.');
          try {
            const matches = evaluateJsonPath(parsed, path);
            return ok({ path, matchCount: matches.length, matches });
          } catch (err) {
            return fail(err instanceof Error ? err.message : 'Invalid JSONPath expression');
          }
        }
      }
    }
  );

  server.registerTool(
    'csv_transform',
    {
      title: 'CSV & TSV Transform',
      description:
        'Convert CSV to JSON/TSV/SQL, JSON or TSV to CSV, deduplicate rows, or compute column statistics.',
      inputSchema: {
        input: z.string().describe('CSV, TSV, or JSON array input string.'),
        operation: z
          .enum(['to_json', 'from_json', 'to_tsv', 'from_tsv', 'deduplicate', 'stats', 'to_sql'])
          .describe('CSV transformation operation.'),
        delimiter: z.string().optional().describe('Optional explicit delimiter (auto-detected by default).'),
        hasHeader: z.boolean().default(true).describe('Whether the first row contains column headers (default true).'),
        keyColumn: z.string().optional().describe('Column name to deduplicate by (defaults to full-row deduplication).'),
        tableName: z.string().default('imported_data').describe('SQL table name for "to_sql" (default "imported_data").'),
      },
      annotations: getToolAnnotations('csv_transform'),
    },
    async ({ input, operation, delimiter, hasHeader, keyColumn, tableName }) => {
      if (operation === 'from_json') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(input);
        } catch (err) {
          return fail(`Invalid JSON input: ${err instanceof Error ? err.message : String(err)}`);
        }
        if (!Array.isArray(parsed)) return fail('from_json expects a JSON array of objects or arrays.');
        const csv = Papa.unparse(parsed, { delimiter: delimiter || ',' });
        return ok({ rowCount: parsed.length, result: csv });
      }

      const effectiveDelimiter = operation === 'from_tsv' ? '\t' : delimiter;
      const parsed = Papa.parse<Record<string, unknown>>(input.trim(), {
        header: hasHeader,
        delimiter: effectiveDelimiter || '',
        skipEmptyLines: true,
        dynamicTyping: operation === 'to_json',
      });

      if (parsed.errors.length > 0 && parsed.data.length === 0) {
        return fail('Failed to parse delimited input', parsed.errors);
      }

      switch (operation) {
        case 'to_json':
          return ok({
            rowCount: parsed.data.length,
            fields: parsed.meta.fields ?? [],
            data: parsed.data,
          });
        case 'to_tsv': {
          const tsv = Papa.unparse(parsed.data, { delimiter: '\t', header: hasHeader });
          return ok({ rowCount: parsed.data.length, result: tsv });
        }
        case 'from_tsv': {
          const csv = Papa.unparse(parsed.data, { delimiter: ',', header: hasHeader });
          return ok({ rowCount: parsed.data.length, result: csv });
        }
        case 'deduplicate': {
          const seen = new Set<string>();
          const kept: unknown[] = [];
          for (const row of parsed.data) {
            const key =
              keyColumn && isPlainObject(row)
                ? JSON.stringify(row[keyColumn] ?? '')
                : JSON.stringify(row);
            if (!seen.has(key)) {
              seen.add(key);
              kept.push(row);
            }
          }
          const csv = Papa.unparse(kept as Record<string, unknown>[], {
            delimiter: delimiter || ',',
            header: hasHeader,
          });
          return ok({
            originalRows: parsed.data.length,
            uniqueRows: kept.length,
            removedRows: parsed.data.length - kept.length,
            result: csv,
          });
        }
        case 'stats': {
          if (!hasHeader) {
            return ok({ rowCount: parsed.data.length, columns: [] });
          }
          const fields = parsed.meta.fields ?? [];
          const columns = fields.map((col) => {
            const rawVals = parsed.data.map((r) => r[col]);
            const nonEmpty = rawVals.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
            const uniqueCount = new Set(nonEmpty.map((v) => String(v))).size;
            const nums = nonEmpty
              .map((v) => Number(String(v).trim()))
              .filter((n) => Number.isFinite(n));
            const isNumeric = nums.length > 0 && nums.length === nonEmpty.length;
            return {
              column: col,
              totalRows: rawVals.length,
              nonEmpty: nonEmpty.length,
              empty: rawVals.length - nonEmpty.length,
              unique: uniqueCount,
              ...(isNumeric
                ? {
                    type: 'numeric',
                    min: Math.min(...nums),
                    max: Math.max(...nums),
                    sum: nums.reduce((a, b) => a + b, 0),
                    mean: nums.reduce((a, b) => a + b, 0) / nums.length,
                  }
                : { type: 'text' }),
            };
          });
          return ok({ rowCount: parsed.data.length, columnCount: fields.length, columns });
        }
        case 'to_sql': {
          if (!hasHeader || !parsed.meta.fields?.length) {
            return fail('to_sql requires header=true with at least one column.');
          }
          const safeTable = tableName.replace(/[^a-zA-Z0-9_]/g, '_') || 'imported_data';
          const fields = parsed.meta.fields;
          const colDefs = fields.map((f) => {
            const safeCol = f.replace(/[^a-zA-Z0-9_]/g, '_') || 'col';
            const colType = inferSqlColumnType(parsed.data.map((r) => r[f]));
            return `  ${safeCol} ${colType}`;
          });
          const createSql = `CREATE TABLE ${safeTable} (\n${colDefs.join(',\n')}\n);`;
          const colNames = fields.map((f) => f.replace(/[^a-zA-Z0-9_]/g, '_') || 'col').join(', ');
          const inserts = parsed.data.map((row) => {
            const vals = fields.map((f) => sqlEscapeLiteral(row[f])).join(', ');
            return `INSERT INTO ${safeTable} (${colNames}) VALUES (${vals});`;
          });
          return ok({
            tableName: safeTable,
            rowCount: parsed.data.length,
            result: [createSql, ...inserts].join('\n'),
          });
        }
      }
    }
  );
}
