import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { format as formatSql, type SqlLanguage } from 'sql-formatter';
import { z } from 'zod';
import { fail, ok } from '../config.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 0x1f];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f];
  }
  while (out.length % 8 !== 0) out += '=';
  return out;
}

function decodeBase32(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/, '');
  if (!cleaned) return new Uint8Array(0);
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character "${cleaned[i]}".`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

const MORSE_ENCODE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
  '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
  ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
  '"': '.-..-.', '$': '...-..-', '@': '.--.-.',
};
const MORSE_DECODE: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_ENCODE).map(([k, v]) => [v, k])
);

function rot13(input: string): string {
  return input.replace(/[a-zA-Z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function htmlEncode(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

function htmlDecode(input: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  };
  return input
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => named[name.toLowerCase()] ?? m);
}

/* ---- IPv4 Subnet Helpers ---- */
function parseIpv4(ip: string): number {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) throw new Error(`Invalid IPv4 address "${ip}".`);
  let num = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) throw new Error(`Invalid IPv4 octet "${part}".`);
    const octet = Number(part);
    if (octet < 0 || octet > 255) throw new Error(`IPv4 octet out of range: ${octet}.`);
    num = (num << 8) | octet;
  }
  return num >>> 0;
}

function formatIpv4(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

function toBinaryIpv4(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255]
    .map((o) => o.toString(2).padStart(8, '0'))
    .join('.');
}

function parseNetmaskPrefix(maskOrPrefix: string): number {
  const trimmed = maskOrPrefix.trim().replace(/^\//, '');
  if (/^\d+$/.test(trimmed)) {
    const prefix = Number(trimmed);
    if (prefix < 0 || prefix > 32) throw new Error(`CIDR prefix must be 0-32, got ${prefix}.`);
    return prefix;
  }
  const maskNum = parseIpv4(trimmed);
  const bin = maskNum.toString(2).padStart(32, '0');
  if (!/^1*0*$/.test(bin)) throw new Error(`Non-contiguous subnet mask "${maskOrPrefix}".`);
  return bin.indexOf('0') === -1 ? 32 : bin.indexOf('0');
}

function classifyIp(ipNum: number): { ipClass: string; isPrivate: boolean; scope: string } {
  const first = (ipNum >>> 24) & 255;
  const second = (ipNum >>> 16) & 255;
  const ipClass = first < 128 ? 'A' : first < 192 ? 'B' : first < 224 ? 'C' : first < 240 ? 'D (Multicast)' : 'E (Reserved)';
  const isPrivate =
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168);
  const isLoopback = first === 127;
  const isLinkLocal = first === 169 && second === 254;
  const isCgnat = first === 100 && second >= 64 && second <= 127;
  const scope = isPrivate
    ? 'Private (RFC 1918)'
    : isLoopback
    ? 'Loopback (RFC 1122)'
    : isLinkLocal
    ? 'Link-Local (RFC 3927)'
    : isCgnat
    ? 'CGNAT Shared (RFC 6598)'
    : 'Public / Global';
  return { ipClass, isPrivate, scope };
}

/* ---- Chmod Helpers ---- */
function chmodTripletFromDigit(d: number): { read: boolean; write: boolean; execute: boolean; symbolic: string; octal: number } {
  const read = (d & 4) !== 0;
  const write = (d & 2) !== 0;
  const execute = (d & 1) !== 0;
  return {
    read,
    write,
    execute,
    octal: d,
    symbolic: `${read ? 'r' : '-'}${write ? 'w' : '-'}${execute ? 'x' : '-'}`,
  };
}

function parseChmod(input: string) {
  const raw = input.trim();
  if (/^[0-7]{3,4}$/.test(raw)) {
    const padded = raw.length === 3 ? `0${raw}` : raw;
    const special = Number(padded[0]);
    const owner = chmodTripletFromDigit(Number(padded[1]));
    const group = chmodTripletFromDigit(Number(padded[2]));
    const pub = chmodTripletFromDigit(Number(padded[3]));

    const symArr = [
      owner.read ? 'r' : '-',
      owner.write ? 'w' : '-',
      (special & 4) !== 0 ? (owner.execute ? 's' : 'S') : owner.execute ? 'x' : '-',
      group.read ? 'r' : '-',
      group.write ? 'w' : '-',
      (special & 2) !== 0 ? (group.execute ? 's' : 'S') : group.execute ? 'x' : '-',
      pub.read ? 'r' : '-',
      pub.write ? 'w' : '-',
      (special & 1) !== 0 ? (pub.execute ? 't' : 'T') : pub.execute ? 'x' : '-',
    ];

    return {
      octal: raw.length === 3 ? raw : padded,
      octal4Digit: padded,
      symbolic: symArr.join(''),
      specialBits: {
        setuid: (special & 4) !== 0,
        setgid: (special & 2) !== 0,
        sticky: (special & 1) !== 0,
        octal: special,
      },
      owner,
      group,
      public: pub,
      commandExample: `chmod ${raw} <file>`,
    };
  }

  // Symbolic mode: accept 9 chars (rwxr-xr-x) or 10 chars with file type (-rwxr-xr-x / drwxr-xr-x)
  const sym = raw.length === 10 && /^[-dlcbps]/.test(raw) ? raw.slice(1) : raw;
  if (!/^[r-][w-][xsStT-][r-][w-][xsStT-][r-][w-][xsStT-]$/.test(sym)) {
    throw new Error(`Invalid chmod input "${input}". Use 3-4 digit octal (e.g. 755) or 9-10 char symbolic (e.g. rwxr-xr-x).`);
  }

  let special = 0;
  const parseGroup = (slice: string, specialFlag: number, allowT = false): number => {
    let val = 0;
    if (slice[0] === 'r') val += 4;
    if (slice[1] === 'w') val += 2;
    const x = slice[2];
    if (x === 'x') val += 1;
    else if (!allowT && x === 's') {
      val += 1;
      special |= specialFlag;
    } else if (!allowT && x === 'S') {
      special |= specialFlag;
    } else if (allowT && x === 't') {
      val += 1;
      special |= specialFlag;
    } else if (allowT && x === 'T') {
      special |= specialFlag;
    }
    return val;
  };

  const u = parseGroup(sym.slice(0, 3), 4, false);
  const g = parseGroup(sym.slice(3, 6), 2, false);
  const o = parseGroup(sym.slice(6, 9), 1, true);
  const octal3 = `${u}${g}${o}`;
  const octal4 = `${special}${octal3}`;
  return {
    octal: special === 0 ? octal3 : octal4,
    octal4Digit: octal4,
    symbolic: sym,
    specialBits: {
      setuid: (special & 4) !== 0,
      setgid: (special & 2) !== 0,
      sticky: (special & 1) !== 0,
      octal: special,
    },
    owner: chmodTripletFromDigit(u),
    group: chmodTripletFromDigit(g),
    public: chmodTripletFromDigit(o),
    commandExample: `chmod ${special === 0 ? octal3 : octal4} <file>`,
  };
}

/* ---- Cron Helpers ---- */
const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const DOW_NAMES: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};
const DOW_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_LABELS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parseCronField(
  expr: string,
  min: number,
  max: number,
  names?: Record<string, number>,
  normalizeSevenToZero = false
): { values: Set<number>; isWildcard: boolean } {
  const trimmed = expr.trim();
  if (trimmed === '*') {
    const values = new Set<number>();
    for (let i = min; i <= max; i++) values.add(i);
    return { values, isWildcard: true };
  }

  const parseAtom = (token: string): number => {
    const low = token.toLowerCase();
    let num: number;
    if (names && low in names) {
      num = names[low];
    } else if (/^\d+$/.test(low)) {
      num = Number(low);
    } else {
      throw new Error(`Invalid cron token "${token}" in field "${expr}".`);
    }
    if (normalizeSevenToZero && num === 7) num = 0;
    if (num < min || num > max) {
      throw new Error(`Cron value ${num} out of range [${min}, ${max}] in "${expr}".`);
    }
    return num;
  };

  const values = new Set<number>();
  for (const part of trimmed.split(',')) {
    const [rangePart, stepPart] = part.split('/');
    if (part.split('/').length > 2) throw new Error(`Invalid step syntax in "${part}".`);
    const step = stepPart !== undefined ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid step "${stepPart}" in "${part}".`);

    let start = min;
    let end = max;
    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-');
        start = parseAtom(a);
        end = parseAtom(b);
        if (start > end) throw new Error(`Invalid cron range "${rangePart}" (start > end).`);
      } else {
        start = parseAtom(rangePart);
        end = stepPart !== undefined ? max : start;
      }
    }
    for (let v = start; v <= end; v += step) {
      values.add(normalizeSevenToZero && v === 7 ? 0 : v);
    }
  }
  return { values, isWildcard: false };
}

function describeField(raw: string, values: Set<number>, labelFn?: (n: number) => string): string {
  if (raw === '*') return 'every';
  if (raw.startsWith('*/')) return `every ${raw.slice(2)}`;
  const sorted = Array.from(values).sort((a, b) => a - b);
  return sorted.map((v) => (labelFn ? labelFn(v) : String(v))).join(', ');
}

function summarizeCron(
  minRaw: string,
  hourRaw: string,
  domRaw: string,
  monthRaw: string,
  dowRaw: string,
  parsed: {
    minute: Set<number>;
    hour: Set<number>;
    dom: Set<number>;
    month: Set<number>;
    dow: Set<number>;
  }
): string {
  const parts: string[] = [];
  if (minRaw === '*' && hourRaw === '*') parts.push('Every minute');
  else if (minRaw.startsWith('*/') && hourRaw === '*') parts.push(`Every ${minRaw.slice(2)} minutes`);
  else if (hourRaw === '*') parts.push(`At minute ${describeField(minRaw, parsed.minute)} of every hour`);
  else if (hourRaw.startsWith('*/')) parts.push(`At minute ${describeField(minRaw, parsed.minute)} past every ${hourRaw.slice(2)} hours`);
  else {
    const mins = Array.from(parsed.minute).sort((a, b) => a - b);
    const hrs = Array.from(parsed.hour).sort((a, b) => a - b);
    if (mins.length <= 3 && hrs.length <= 3) {
      const times = hrs.flatMap((h) => mins.map((m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} UTC`));
      parts.push(`At ${times.join(', ')}`);
    } else {
      parts.push(`At minute ${describeField(minRaw, parsed.minute)} past hour ${describeField(hourRaw, parsed.hour)} UTC`);
    }
  }

  if (domRaw !== '*') parts.push(`on day-of-month ${describeField(domRaw, parsed.dom)}`);
  if (monthRaw !== '*') parts.push(`in ${describeField(monthRaw, parsed.month, (n) => MONTH_LABELS[n] || String(n))}`);
  if (dowRaw !== '*') {
    const connector = domRaw !== '*' ? 'or on' : 'on';
    parts.push(`${connector} ${describeField(dowRaw, parsed.dow, (n) => DOW_LABELS[n] || String(n))}`);
  }
  return parts.join(' ');
}

/* ---- SemVer Helpers ---- */
interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: Array<string | number>;
  build: string[];
  raw: string;
}

function parseSemver(version: string): ParsedSemver {
  const cleaned = version.trim().replace(/^v/i, '');
  const match = cleaned.match(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
  );
  if (!match) throw new Error(`Invalid SemVer string "${version}".`);
  const prerelease = match[4]
    ? match[4].split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id))
    : [];
  const build = match[5] ? match[5].split('.') : [];
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease,
    build,
    raw: version,
  };
}

function compareSemver(a: ParsedSemver, b: ParsedSemver): -1 | 0 | 1 {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (a[key] > b[key]) return 1;
    if (a[key] < b[key]) return -1;
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const len = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i++) {
    const left = a.prerelease[i];
    const right = b.prerelease[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    if (left === right) continue;
    const lNum = typeof left === 'number';
    const rNum = typeof right === 'number';
    if (lNum && !rNum) return -1;
    if (!lNum && rNum) return 1;
    if (lNum && rNum) return left > right ? 1 : -1;
    return String(left) > String(right) ? 1 : -1;
  }
  return 0;
}

function formatSemver(v: ParsedSemver): string {
  const pre = v.prerelease.length ? `-${v.prerelease.join('.')}` : '';
  const build = v.build.length ? `+${v.build.join('.')}` : '';
  return `${v.major}.${v.minor}.${v.patch}${pre}${build}`;
}

export function registerDeveloperTools(server: McpServer): void {
  server.registerTool(
    'encoding_convert',
    {
      title: 'Encoding Converter',
      description: 'Encode or decode text using Base64, URL percent-encoding, HTML entities, Hex, Binary, Base32, ROT13, or Morse code.',
      inputSchema: {
        input: z.string().describe('Text or encoded string to convert.'),
        format: z
          .enum(['base64', 'url', 'html', 'hex', 'binary', 'base32', 'rot13', 'morse'])
          .describe('Encoding format.'),
        direction: z.enum(['encode', 'decode']).default('encode').describe('Conversion direction (default "encode").'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ input, format, direction }) => {
      try {
        let result: string;
        switch (format) {
          case 'base64':
            result =
              direction === 'encode'
                ? Buffer.from(input, 'utf8').toString('base64')
                : Buffer.from(input.trim(), 'base64').toString('utf8');
            break;
          case 'url':
            result = direction === 'encode' ? encodeURIComponent(input) : decodeURIComponent(input);
            break;
          case 'html':
            result = direction === 'encode' ? htmlEncode(input) : htmlDecode(input);
            break;
          case 'hex':
            if (direction === 'encode') {
              result = Buffer.from(input, 'utf8').toString('hex');
            } else {
              const cleaned = input.replace(/[\s:0x]+/gi, '');
              if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(cleaned)) {
                return fail('Invalid hex string.');
              }
              result = Buffer.from(cleaned, 'hex').toString('utf8');
            }
            break;
          case 'binary':
            if (direction === 'encode') {
              result = Array.from(Buffer.from(input, 'utf8'))
                .map((b) => b.toString(2).padStart(8, '0'))
                .join(' ');
            } else {
              const tokens = input.trim().split(/\s+/).filter(Boolean);
              const bytes = tokens.map((t) => {
                if (!/^[01]{1,8}$/.test(t)) throw new Error(`Invalid binary byte "${t}".`);
                return parseInt(t, 2);
              });
              result = Buffer.from(bytes).toString('utf8');
            }
            break;
          case 'base32':
            result =
              direction === 'encode'
                ? encodeBase32(Buffer.from(input, 'utf8'))
                : Buffer.from(decodeBase32(input)).toString('utf8');
            break;
          case 'rot13':
            result = rot13(input);
            break;
          case 'morse':
            if (direction === 'encode') {
              result = input
                .toUpperCase()
                .trim()
                .split(/\s+/)
                .map((word) =>
                  Array.from(word)
                    .map((ch) => MORSE_ENCODE[ch] ?? ch)
                    .join(' ')
                )
                .join(' / ');
            } else {
              result = input
                .trim()
                .split(/\s*\/\s*/)
                .map((word) =>
                  word
                    .trim()
                    .split(/\s+/)
                    .map((code) => MORSE_DECODE[code] ?? code)
                    .join('')
                )
                .join(' ');
            }
            break;
        }
        return ok({ format, direction, result });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Encoding conversion failed.');
      }
    }
  );

  server.registerTool(
    'regex_test',
    {
      title: 'Regular Expression Tester',
      description: 'Test a regular expression against text, returning matches, capture groups, named groups, and optional replacement output.',
      inputSchema: {
        pattern: z.string().describe('Regular expression pattern (without surrounding slashes).'),
        flags: z.string().default('g').describe('Regex flags (e.g. "g", "gi", "gm"). Default "g".'),
        text: z.string().describe('Test input text.'),
        replacement: z.string().optional().describe('Optional replacement string (supports $1, $<name>, etc.).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ pattern, flags, text, replacement }) => {
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, flags);
      } catch (err) {
        return fail(`Invalid regex: ${err instanceof Error ? err.message : String(err)}`);
      }

      const matches: Array<{
        match: string;
        index: number;
        groups: Array<string | null>;
        namedGroups: Record<string, string> | null;
      }> = [];

      if (regex.global || regex.sticky) {
        let m: RegExpExecArray | null;
        let safety = 0;
        while ((m = regex.exec(text)) !== null && safety < 10_000) {
          safety++;
          matches.push({
            match: m[0],
            index: m.index,
            groups: m.slice(1).map((g) => g ?? null),
            namedGroups: m.groups ? { ...m.groups } : null,
          });
          if (m[0] === '') regex.lastIndex++;
        }
      } else {
        const m = regex.exec(text);
        if (m) {
          matches.push({
            match: m[0],
            index: m.index,
            groups: m.slice(1).map((g) => g ?? null),
            namedGroups: m.groups ? { ...m.groups } : null,
          });
        }
      }

      const replaced = replacement !== undefined ? text.replace(new RegExp(pattern, flags), replacement) : undefined;
      return ok({
        isValid: true,
        pattern,
        flags,
        matched: matches.length > 0,
        matchCount: matches.length,
        matches,
        ...(replaced !== undefined ? { replaced } : {}),
      });
    }
  );

  server.registerTool(
    'subnet_calculate',
    {
      title: 'IPv4 Subnet Calculator',
      description:
        'Calculate IPv4 CIDR subnet details: network, broadcast, subnet mask, wildcard mask, host range, usable hosts, IP class/scope, and binary representation.',
      inputSchema: {
        cidr: z.string().describe('IPv4 CIDR (e.g. "192.168.1.42/24") or bare IPv4 address when mask is given.'),
        mask: z.string().optional().describe('Optional netmask or prefix (e.g. "255.255.255.0" or "24") if cidr omits "/prefix".'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ cidr, mask }) => {
      try {
        const [ipPart, prefixPart] = cidr.trim().split('/');
        const ipNum = parseIpv4(ipPart);
        const prefix = prefixPart !== undefined ? parseNetmaskPrefix(prefixPart) : mask ? parseNetmaskPrefix(mask) : 24;

        const maskNum = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
        const wildcardNum = (~maskNum) >>> 0;
        const networkNum = (ipNum & maskNum) >>> 0;
        const broadcastNum = (networkNum | wildcardNum) >>> 0;
        const totalAddresses = 2 ** (32 - prefix);

        let usableHosts: number;
        let firstHostNum: number;
        let lastHostNum: number;
        if (prefix === 32) {
          usableHosts = 1;
          firstHostNum = networkNum;
          lastHostNum = networkNum;
        } else if (prefix === 31) {
          usableHosts = 2; // RFC 3021 point-to-point
          firstHostNum = networkNum;
          lastHostNum = broadcastNum;
        } else {
          usableHosts = Math.max(0, totalAddresses - 2);
          firstHostNum = (networkNum + 1) >>> 0;
          lastHostNum = (broadcastNum - 1) >>> 0;
        }

        const { ipClass, isPrivate, scope } = classifyIp(ipNum);

        return ok({
          inputIp: formatIpv4(ipNum),
          cidr: `${formatIpv4(networkNum)}/${prefix}`,
          cidrPrefix: prefix,
          network: formatIpv4(networkNum),
          broadcast: formatIpv4(broadcastNum),
          mask: formatIpv4(maskNum),
          wildcard: formatIpv4(wildcardNum),
          firstHost: formatIpv4(firstHostNum),
          lastHost: formatIpv4(lastHostNum),
          hostRange: `${formatIpv4(firstHostNum)} - ${formatIpv4(lastHostNum)}`,
          totalAddresses,
          usableHosts,
          ipClass,
          isPrivate,
          scope,
          binary: {
            ip: toBinaryIpv4(ipNum),
            mask: toBinaryIpv4(maskNum),
            network: toBinaryIpv4(networkNum),
            broadcast: toBinaryIpv4(broadcastNum),
          },
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Invalid IPv4/CIDR input.');
      }
    }
  );

  server.registerTool(
    'chmod_calculate',
    {
      title: 'Unix Chmod Calculator',
      description: 'Convert Unix permissions between octal (e.g. "755", "4755") and symbolic ("rwxr-xr-x") with owner/group/public breakdown.',
      inputSchema: {
        input: z.string().describe('Octal (e.g. "755", "0644", "4755") or symbolic (e.g. "rwxr-xr-x", "-rw-r--r--") permission string.'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ input }) => {
      try {
        return ok(parseChmod(input));
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Invalid chmod permission string.');
      }
    }
  );

  server.registerTool(
    'cron_explain',
    {
      title: 'Cron Expression Explainer',
      description: 'Explain a standard 5-field cron expression in plain English and calculate the next N UTC execution timestamps.',
      inputSchema: {
        expression: z.string().describe('5-field cron expression: "<minute> <hour> <day-of-month> <month> <day-of-week>".'),
        count: z.number().int().min(1).max(25).default(5).describe('Number of upcoming ISO timestamps to compute (1-25, default 5).'),
        from: z.string().optional().describe('Optional ISO 8601 start timestamp (defaults to current time).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ expression, count, from }) => {
      const parts = expression.trim().split(/\s+/);
      if (parts.length !== 5) {
        return fail(`Expected 5 cron fields (min hour dom month dow), got ${parts.length}.`);
      }

      try {
        const [minRaw, hourRaw, domRaw, monthRaw, dowRaw] = parts;
        const minute = parseCronField(minRaw, 0, 59);
        const hour = parseCronField(hourRaw, 0, 23);
        const dom = parseCronField(domRaw, 1, 31);
        const month = parseCronField(monthRaw, 1, 12, MONTH_NAMES);
        const dow = parseCronField(dowRaw, 0, 7, DOW_NAMES, true);

        const startDate = from ? new Date(from) : new Date();
        if (Number.isNaN(startDate.getTime())) {
          return fail(`Invalid "from" timestamp "${from}".`);
        }

        // Start searching at the next whole minute strictly after startDate
        const cursor = new Date(startDate.getTime());
        cursor.setUTCSeconds(0, 0);
        cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);

        const nextRuns: string[] = [];
        const maxDate = new Date(cursor.getTime());
        maxDate.setUTCFullYear(maxDate.getUTCFullYear() + 8);

        while (nextRuns.length < count && cursor <= maxDate) {
          const m = cursor.getUTCMonth() + 1;
          if (!month.values.has(m)) {
            cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
            cursor.setUTCHours(0, 0, 0, 0);
            continue;
          }
          const d = cursor.getUTCDate();
          const w = cursor.getUTCDay();
          const dayMatches =
            dom.isWildcard && dow.isWildcard
              ? true
              : dom.isWildcard
              ? dow.values.has(w)
              : dow.isWildcard
              ? dom.values.has(d)
              : dom.values.has(d) || dow.values.has(w);

          if (!dayMatches) {
            cursor.setUTCDate(cursor.getUTCDate() + 1);
            cursor.setUTCHours(0, 0, 0, 0);
            continue;
          }

          const h = cursor.getUTCHours();
          if (!hour.values.has(h)) {
            cursor.setUTCHours(h + 1, 0, 0, 0);
            continue;
          }

          const min = cursor.getUTCMinutes();
          if (!minute.values.has(min)) {
            cursor.setUTCMinutes(min + 1, 0, 0);
            continue;
          }

          nextRuns.push(cursor.toISOString());
          cursor.setUTCMinutes(min + 1, 0, 0);
        }

        const summary = summarizeCron(minRaw, hourRaw, domRaw, monthRaw, dowRaw, {
          minute: minute.values,
          hour: hour.values,
          dom: dom.values,
          month: month.values,
          dow: dow.values,
        });

        return ok({
          expression: parts.join(' '),
          summary,
          fields: {
            minute: minRaw,
            hour: hourRaw,
            dayOfMonth: domRaw,
            month: monthRaw,
            dayOfWeek: dowRaw,
          },
          nextRuns,
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to parse cron expression.');
      }
    }
  );

  server.registerTool(
    'semver_compare',
    {
      title: 'SemVer Parser, Comparator & Bumper',
      description: 'Parse a SemVer 2.0.0 string, compare two versions, or bump major/minor/patch/prerelease.',
      inputSchema: {
        operation: z.enum(['parse', 'compare', 'bump']).describe('SemVer operation.'),
        version: z.string().describe('Primary SemVer string (e.g. "1.2.3-beta.1").'),
        compareTo: z.string().optional().describe('Second SemVer string (required for "compare").'),
        release: z
          .enum(['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease'])
          .optional()
          .describe('Bump type (required for "bump").'),
        preid: z.string().default('alpha').describe('Prerelease identifier for pre* bumps (default "alpha").'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ operation, version, compareTo, release, preid }) => {
      try {
        const parsed = parseSemver(version);
        if (operation === 'parse') {
          return ok({
            normalized: formatSemver(parsed),
            major: parsed.major,
            minor: parsed.minor,
            patch: parsed.patch,
            prerelease: parsed.prerelease,
            build: parsed.build,
          });
        }

        if (operation === 'compare') {
          if (!compareTo) return fail('Parameter "compareTo" is required for compare.');
          const other = parseSemver(compareTo);
          const cmp = compareSemver(parsed, other);
          return ok({
            versionA: formatSemver(parsed),
            versionB: formatSemver(other),
            comparison: cmp,
            relation: cmp === 0 ? 'equal' : cmp > 0 ? 'greater' : 'less',
            symbol: cmp === 0 ? '=' : cmp > 0 ? '>' : '<',
          });
        }

        if (!release) return fail('Parameter "release" is required for bump.');
        const next: ParsedSemver = { ...parsed, prerelease: [...parsed.prerelease], build: [] };
        switch (release) {
          case 'major':
            next.major = parsed.prerelease.length > 0 && parsed.minor === 0 && parsed.patch === 0 ? parsed.major : parsed.major + 1;
            next.minor = 0;
            next.patch = 0;
            next.prerelease = [];
            break;
          case 'minor':
            next.minor = parsed.prerelease.length > 0 && parsed.patch === 0 ? parsed.minor : parsed.minor + 1;
            next.patch = 0;
            next.prerelease = [];
            break;
          case 'patch':
            next.patch = parsed.prerelease.length > 0 ? parsed.patch : parsed.patch + 1;
            next.prerelease = [];
            break;
          case 'premajor':
            next.major += 1;
            next.minor = 0;
            next.patch = 0;
            next.prerelease = [preid, 0];
            break;
          case 'preminor':
            next.minor += 1;
            next.patch = 0;
            next.prerelease = [preid, 0];
            break;
          case 'prepatch':
            next.patch += 1;
            next.prerelease = [preid, 0];
            break;
          case 'prerelease':
            if (next.prerelease.length === 0) {
              next.patch += 1;
              next.prerelease = [preid, 0];
            } else {
              const lastIdx = next.prerelease.length - 1;
              if (typeof next.prerelease[lastIdx] === 'number') {
                next.prerelease[lastIdx] = (next.prerelease[lastIdx] as number) + 1;
              } else {
                next.prerelease.push(0);
              }
            }
            break;
        }
        return ok({
          previous: formatSemver(parsed),
          release,
          next: formatSemver(next),
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'SemVer operation failed.');
      }
    }
  );

  server.registerTool(
    'sql_format',
    {
      title: 'SQL Formatter & Minifier',
      description: 'Format or minify SQL queries across standard SQL, PostgreSQL, MySQL, SQLite, T-SQL, and BigQuery dialects.',
      inputSchema: {
        sql: z.string().describe('SQL query or script to format or minify.'),
        operation: z.enum(['format', 'minify']).default('format').describe('Whether to pretty-format or minify (default "format").'),
        language: z
          .enum(['sql', 'postgresql', 'mysql', 'sqlite', 'tsql', 'bigquery', 'mariadb'])
          .default('sql')
          .describe('SQL dialect (default "sql").'),
        tabWidth: z.number().int().min(1).max(8).default(2).describe('Spaces per indentation level (default 2).'),
        keywordCase: z.enum(['upper', 'lower', 'preserve']).default('upper').describe('Keyword casing (default "upper").'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ sql, operation, language, tabWidth, keywordCase }) => {
      try {
        if (operation === 'minify') {
          const minified = sql
            .replace(/--[^\r\n]*/g, ' ')
            .replace(/\/\*[\s\S]*?\*\//g, ' ')
            .replace(/\s+/g, ' ')
            .replace(/\s*([(),;])\s*/g, '$1')
            .trim();
          return ok({ operation, language, result: minified });
        }

        const formatted = formatSql(sql, {
          language: language as SqlLanguage,
          tabWidth,
          keywordCase,
        });
        return ok({ operation, language, result: formatted });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to format SQL.');
      }
    }
  );
}
