import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Play, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  CopyButton,
} from '../../components/ui';
import type { ToolEngineProps } from '../../types/tool';

type NetTab = 'http' | 'reference' | 'url' | 'ip' | 'chmod';

const HTTP_STATUS_CODES: { code: number; text: string; cat: string; desc: string }[] = [
  { code: 100, text: 'Continue', cat: '1xx', desc: 'Initial part of request received; client should continue.' },
  { code: 101, text: 'Switching Protocols', cat: '1xx', desc: 'Server agrees to switch protocols (e.g. WebSocket).' },
  { code: 200, text: 'OK', cat: '2xx', desc: 'Request succeeded.' },
  { code: 201, text: 'Created', cat: '2xx', desc: 'Request succeeded and created a new resource.' },
  { code: 202, text: 'Accepted', cat: '2xx', desc: 'Request accepted for asynchronous processing.' },
  { code: 204, text: 'No Content', cat: '2xx', desc: 'Succeeded with no response body.' },
  { code: 206, text: 'Partial Content', cat: '2xx', desc: 'Range request fulfilled with partial payload.' },
  { code: 301, text: 'Moved Permanently', cat: '3xx', desc: 'Resource permanently moved to Location URI.' },
  { code: 302, text: 'Found', cat: '3xx', desc: 'Temporary redirect to Location URI.' },
  { code: 304, text: 'Not Modified', cat: '3xx', desc: 'Cached version is still valid (ETag/If-Modified-Since).' },
  { code: 307, text: 'Temporary Redirect', cat: '3xx', desc: 'Temporary redirect preserving HTTP method.' },
  { code: 308, text: 'Permanent Redirect', cat: '3xx', desc: 'Permanent redirect preserving HTTP method.' },
  { code: 400, text: 'Bad Request', cat: '4xx', desc: 'Malformed syntax or invalid parameters.' },
  { code: 401, text: 'Unauthorized', cat: '4xx', desc: 'Missing or invalid authentication credentials.' },
  { code: 403, text: 'Forbidden', cat: '4xx', desc: 'Authenticated but lacks permission.' },
  { code: 404, text: 'Not Found', cat: '4xx', desc: 'Requested resource does not exist.' },
  { code: 405, text: 'Method Not Allowed', cat: '4xx', desc: 'HTTP method not supported for this endpoint.' },
  { code: 409, text: 'Conflict', cat: '4xx', desc: 'Request conflicts with current resource state.' },
  { code: 410, text: 'Gone', cat: '4xx', desc: 'Resource permanently deleted.' },
  { code: 413, text: 'Payload Too Large', cat: '4xx', desc: 'Request body exceeds server limits.' },
  { code: 415, text: 'Unsupported Media Type', cat: '4xx', desc: 'Content-Type is not supported.' },
  { code: 422, text: 'Unprocessable Content', cat: '4xx', desc: 'Well-formed syntax but failed semantic validation.' },
  { code: 429, text: 'Too Many Requests', cat: '4xx', desc: 'Rate limit exceeded (check Retry-After).' },
  { code: 500, text: 'Internal Server Error', cat: '5xx', desc: 'Unhandled server-side failure.' },
  { code: 502, text: 'Bad Gateway', cat: '5xx', desc: 'Upstream server returned an invalid response.' },
  { code: 503, text: 'Service Unavailable', cat: '5xx', desc: 'Server overloaded or under maintenance.' },
  { code: 504, text: 'Gateway Timeout', cat: '5xx', desc: 'Upstream server did not respond in time.' },
];

const HTTP_HEADERS_REF: { name: string; kind: 'Request' | 'Response' | 'Both'; desc: string; example: string }[] = [
  { name: 'Authorization', kind: 'Request', desc: 'Credentials for authenticating with server', example: 'Bearer eyJhbGci...' },
  { name: 'Content-Type', kind: 'Both', desc: 'Media type of the resource/payload', example: 'application/json; charset=utf-8' },
  { name: 'Accept', kind: 'Request', desc: 'Media types client can process', example: 'application/json' },
  { name: 'Cache-Control', kind: 'Both', desc: 'Caching directives for browsers and CDNs', example: 'public, max-age=3600' },
  { name: 'ETag', kind: 'Response', desc: 'Version identifier for conditional caching', example: '"33a64df551425fcc55e4d42a"' },
  { name: 'User-Agent', kind: 'Request', desc: 'Client application / OS / browser string', example: 'Mozilla/5.0 ...' },
  { name: 'Access-Control-Allow-Origin', kind: 'Response', desc: 'CORS allowed origin policy', example: 'https://app.example.com' },
  { name: 'Strict-Transport-Security', kind: 'Response', desc: 'Enforces HTTPS connections (HSTS)', example: 'max-age=31536000; includeSubDomains' },
  { name: 'Content-Security-Policy', kind: 'Response', desc: 'Restricts allowed script/style/media sources', example: "default-src 'self'" },
  { name: 'X-RateLimit-Remaining', kind: 'Response', desc: 'Remaining API requests in current window', example: '58' },
  { name: 'Location', kind: 'Response', desc: 'Redirect target or newly created resource URL', example: 'https://api.example.com/items/42' },
  { name: 'Retry-After', kind: 'Response', desc: 'Seconds or HTTP date to wait before retrying', example: '120' },
];

const MIME_TYPES: { ext: string; mime: string; desc: string }[] = [
  { ext: '.json', mime: 'application/json', desc: 'JSON Data' },
  { ext: '.html', mime: 'text/html', desc: 'HTML Document' },
  { ext: '.css', mime: 'text/css', desc: 'Cascading Style Sheet' },
  { ext: '.js', mime: 'text/javascript', desc: 'JavaScript Module/Script' },
  { ext: '.ts', mime: 'application/typescript', desc: 'TypeScript Source' },
  { ext: '.svg', mime: 'image/svg+xml', desc: 'Scalable Vector Graphics' },
  { ext: '.png', mime: 'image/png', desc: 'Portable Network Graphics' },
  { ext: '.jpg', mime: 'image/jpeg', desc: 'JPEG Image' },
  { ext: '.webp', mime: 'image/webp', desc: 'WebP Image' },
  { ext: '.avif', mime: 'image/avif', desc: 'AVIF Image' },
  { ext: '.pdf', mime: 'application/pdf', desc: 'PDF Document' },
  { ext: '.csv', mime: 'text/csv', desc: 'Comma-Separated Values' },
  { ext: '.tsv', mime: 'text/tab-separated-values', desc: 'Tab-Separated Values' },
  { ext: '.xml', mime: 'application/xml', desc: 'XML Document' },
  { ext: '.yaml', mime: 'application/yaml', desc: 'YAML Document' },
  { ext: '.zip', mime: 'application/zip', desc: 'ZIP Archive' },
  { ext: '.gz', mime: 'application/gzip', desc: 'GZIP Archive' },
  { ext: '.wasm', mime: 'application/wasm', desc: 'WebAssembly Binary' },
  { ext: '.woff2', mime: 'font/woff2', desc: 'WOFF2 Web Font' },
  { ext: '.mp3', mime: 'audio/mpeg', desc: 'MP3 Audio' },
  { ext: '.wav', mime: 'audio/wav', desc: 'WAV Audio' },
  { ext: '.mp4', mime: 'video/mp4', desc: 'MP4 Video' },
  { ext: '.webm', mime: 'video/webm', desc: 'WebM Video' },
  { ext: '.txt', mime: 'text/plain', desc: 'Plain Text' },
  { ext: '.md', mime: 'text/markdown', desc: 'Markdown Document' },
];

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'dclid', 'msclkid', 'mc_cid', 'mc_eid', 'yclid', '_hsenc', '_hsmi', 'igshid', 'ref', 'si',
]);

// --- IPv4 / IPv6 pure math helpers ---
function parseIpv4(ip: string): number | null {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num << 8) | n;
  }
  return num >>> 0;
}

function intToIpv4(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function intToBinaryIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
    .map((o) => o.toString(2).padStart(8, '0'))
    .join('.');
}

function cidrMask(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

function rangeToCidrs(startIp: number, endIp: number): string[] {
  const res: string[] = [];
  let start = startIp >>> 0;
  const end = endIp >>> 0;
  while (start <= end) {
    let maxSize = 32;
    while (maxSize > 0) {
      const mask = cidrMask(maxSize - 1);
      if ((start & mask) !== start) break;
      const blockEnd = (start | (~mask >>> 0)) >>> 0;
      if (blockEnd > end) break;
      maxSize -= 1;
    }
    res.push(`${intToIpv4(start)}/${maxSize}`);
    const mask = cidrMask(maxSize);
    const blockEnd = (start | (~mask >>> 0)) >>> 0;
    if (blockEnd === 0xffffffff) break;
    start = (blockEnd + 1) >>> 0;
  }
  return res;
}

function expandIpv6(ip: string): string | null {
  const clean = ip.trim().split('%')[0].toLowerCase();
  if (!clean) return null;
  const halves = clean.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves[1] ? halves[1].split(':').filter(Boolean) : [];
  if (halves.length === 1 && left.length !== 8) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;
  const full = [...left, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...right];
  if (full.length !== 8) return null;
  if (!full.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return full.map((g) => g.padStart(4, '0')).join(':');
}

function ipv6ToBigInt(expanded: string): bigint {
  return BigInt(`0x${expanded.replace(/:/g, '')}`);
}

function bigIntToExpandedIpv6(n: bigint): string {
  const hex = n.toString(16).padStart(32, '0');
  return Array.from({ length: 8 }, (_, i) => hex.slice(i * 4, i * 4 + 4)).join(':');
}

function compressIpv6(expanded: string): string {
  const groups = expanded.split(':').map((g) => g.replace(/^0+/, '') || '0');
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  groups.forEach((g, i) => {
    if (g === '0') {
      if (curStart === -1) curStart = i;
      curLen += 1;
      if (curLen > bestLen) {
        bestLen = curLen;
        bestStart = curStart;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  });
  if (bestLen < 2) return groups.join(':');
  const before = groups.slice(0, bestStart).join(':');
  const after = groups.slice(bestStart + bestLen).join(':');
  return `${before}::${after}`;
}

// Parse basic cURL command
function parseCurlCommand(cmd: string): {
  method: string;
  url: string;
  headers: { key: string; value: string }[];
  body: string;
} {
  const tokens: string[] = [];
  const re = /'([^']*)'|"((?:\\.|[^"\\])*)"|(\S+)/g;
  const normalized = cmd.replace(/\\\r?\n/g, ' ');
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    tokens.push(m[1] ?? (m[2] ? m[2].replace(/\\"/g, '"') : m[3]));
  }
  let method = '';
  let url = '';
  const headers: { key: string; value: string }[] = [];
  let body = '';

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'curl') continue;
    if ((t === '-X' || t === '--request') && tokens[i + 1]) {
      method = tokens[++i].toUpperCase();
    } else if ((t === '-H' || t === '--header') && tokens[i + 1]) {
      const h = tokens[++i];
      const sep = h.indexOf(':');
      if (sep > -1) headers.push({ key: h.slice(0, sep).trim(), value: h.slice(sep + 1).trim() });
    } else if ((t === '-d' || t === '--data' || t === '--data-raw' || t === '--data-binary') && tokens[i + 1]) {
      body = tokens[++i];
      if (!method) method = 'POST';
    } else if ((t === '-u' || t === '--user') && tokens[i + 1]) {
      headers.push({ key: 'Authorization', value: `Basic ${btoa(tokens[++i])}` });
    } else if (!t.startsWith('-') && !url) {
      url = t;
    }
  }
  return { method: method || 'GET', url: url || 'https://httpbin.org/get', headers, body };
}

function modeToTab(mode: string): NetTab {
  if (['http-status', 'http-headers-reference', 'mime-lookup'].includes(mode)) return 'reference';
  if (['url-parser', 'url-cleaner', 'utm-cleaner', 'query-string-builder', 'query-string-parser', 'utm-builder'].includes(mode)) return 'url';
  if (['subnet-calculator', 'cidr-splitter', 'ip-range-to-cidr', 'ipv6-calculator', 'ip-converter'].includes(mode)) return 'ip';
  if (mode === 'chmod-calculator') return 'chmod';
  return 'http';
}

export const HttpUrlNetworkEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const [activeTab, setActiveTab] = useState<NetTab>(() => modeToTab(mode));

  // HTTP Client & Codegen
  const [httpMethod, setHttpMethod] = useState<string>('POST');
  const [httpUrl, setHttpUrl] = useState<string>('https://httpbin.org/post');
  const [httpHeaders, setHttpHeaders] = useState<{ key: string; value: string }[]>([
    { key: 'Content-Type', value: 'application/json' },
    { key: 'Accept', value: 'application/json' },
  ]);
  const [httpBody, setHttpBody] = useState<string>('{\n  "tool": "jellytools",\n  "local": true\n}');
  const [curlText, setCurlText] = useState<string>(
    `curl -X POST 'https://httpbin.org/post' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"tool":"jellytools","local":true}'`
  );
  const [codegenLang, setCodegenLang] = useState<'curl' | 'fetch' | 'axios' | 'httpie'>(() => {
    if (mode === 'fetch-generator') return 'fetch';
    if (mode === 'axios-generator') return 'axios';
    if (mode === 'httpie-generator') return 'httpie';
    return 'curl';
  });
  const [httpLoading, setHttpLoading] = useState(false);
  const [httpResponse, setHttpResponse] = useState<{
    status: string;
    durationMs: number;
    headers: string;
    body: string;
  } | null>(null);

  // Reference tab
  const [refSub, setRefSub] = useState<'status' | 'headers' | 'mime'>(() =>
    mode === 'http-headers-reference' ? 'headers' : mode === 'mime-lookup' ? 'mime' : 'status'
  );
  const [refQuery, setRefQuery] = useState('');

  // URL & UTM tab
  const [rawUrl, setRawUrl] = useState<string>(
    initialText ||
      'https://jellytools.qiwihui.com/tools/url-parser?q=developer+tools&utm_source=newsletter&utm_medium=email&utm_campaign=launch&fbclid=IwAR123'
  );
  const [utmSource, setUtmSource] = useState('newsletter');
  const [utmMedium, setUtmMedium] = useState('email');
  const [utmCampaign, setUtmCampaign] = useState('spring_launch');
  const [utmTerm, setUtmTerm] = useState('');
  const [utmContent, setUtmContent] = useState('');

  // IP & Subnet tab
  const [ipSub, setIpSub] = useState<'subnet' | 'splitter' | 'range' | 'ipv6' | 'converter'>(() => {
    if (mode === 'cidr-splitter') return 'splitter';
    if (mode === 'ip-range-to-cidr') return 'range';
    if (mode === 'ipv6-calculator') return 'ipv6';
    if (mode === 'ip-converter') return 'converter';
    return 'subnet';
  });
  const [cidrInput, setCidrInput] = useState('192.168.10.42/24');
  const [splitTargetPrefix, setSplitTargetPrefix] = useState(26);
  const [rangeStart, setRangeStart] = useState('10.0.0.0');
  const [rangeEnd, setRangeEnd] = useState('10.0.3.255');
  const [ipv6Input, setIpv6Input] = useState('2001:0db8:0000:0000:0000:ff00:0042:8329/64');
  const [ipConvInput, setIpConvInput] = useState('192.168.1.1');

  // Chmod tab (Owner, Group, Public: [r, w, x], plus special [suid, sgid, sticky])
  const [perms, setPerms] = useState<boolean[]>([true, true, true, true, false, true, true, false, true]);
  const [specialPerms, setSpecialPerms] = useState<[boolean, boolean, boolean]>([false, false, false]);

  // Codegen string
  const generatedCode = useMemo(() => {
    const hValid = httpHeaders.filter((h) => h.key.trim());
    const hasBody = !['GET', 'HEAD'].includes(httpMethod) && httpBody.trim().length > 0;
    if (codegenLang === 'curl') {
      const parts = [`curl -X ${httpMethod} '${httpUrl}'`];
      hValid.forEach((h) => parts.push(`  -H '${h.key}: ${h.value}'`));
      if (hasBody) parts.push(`  -d '${httpBody.replace(/'/g, "'\\''")}'`);
      return parts.join(' \\\n');
    }
    if (codegenLang === 'fetch') {
      const hdrObj = Object.fromEntries(hValid.map((h) => [h.key, h.value]));
      const opts: Record<string, unknown> = { method: httpMethod };
      if (hValid.length) opts.headers = hdrObj;
      if (hasBody) opts.body = httpBody;
      return `const response = await fetch(${JSON.stringify(httpUrl)}, ${JSON.stringify(opts, null, 2)});\nconst data = await response.json();`;
    }
    if (codegenLang === 'axios') {
      const hdrObj = Object.fromEntries(hValid.map((h) => [h.key, h.value]));
      let dataExpr: unknown = httpBody;
      try {
        dataExpr = JSON.parse(httpBody);
      } catch {
        // keep string
      }
      const cfg: Record<string, unknown> = { method: httpMethod.toLowerCase(), url: httpUrl };
      if (hValid.length) cfg.headers = hdrObj;
      if (hasBody) cfg.data = dataExpr;
      return `import axios from 'axios';\n\nconst { data } = await axios(${JSON.stringify(cfg, null, 2)});`;
    }
    // httpie
    const parts = [`http ${httpMethod} '${httpUrl}'`];
    hValid.forEach((h) => parts.push(`  '${h.key}:${h.value}'`));
    if (hasBody) parts.push(`  <<< '${httpBody.replace(/'/g, "'\\''")}'`);
    return parts.join(' \\\n');
  }, [httpMethod, httpUrl, httpHeaders, httpBody, codegenLang]);

  const sendLiveRequest = async () => {
    setHttpLoading(true);
    const t0 = performance.now();
    try {
      const hdrs: Record<string, string> = {};
      httpHeaders.forEach((h) => {
        if (h.key.trim()) hdrs[h.key.trim()] = h.value;
      });
      const res = await fetch(httpUrl, {
        method: httpMethod,
        headers: hdrs,
        body: !['GET', 'HEAD'].includes(httpMethod) ? httpBody : undefined,
      });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // keep text
      }
      const respHeaders: string[] = [];
      res.headers.forEach((v, k) => respHeaders.push(`${k}: ${v}`));
      setHttpResponse({
        status: `${res.status} ${res.statusText}`,
        durationMs: Math.round(performance.now() - t0),
        headers: respHeaders.join('\n'),
        body: pretty,
      });
    } catch (e) {
      setHttpResponse({
        status: 'Network / CORS Error',
        durationMs: Math.round(performance.now() - t0),
        headers: '',
        body: `${e instanceof Error ? e.message : String(e)}\n\nNote: Browser requests require the target server to allow CORS.`,
      });
    } finally {
      setHttpLoading(false);
    }
  };

  // URL Parsed
  const parsedUrl = useMemo(() => {
    try {
      const u = new URL(rawUrl.trim());
      const params = Array.from(u.searchParams.entries());
      const cleaned = new URL(u.toString());
      for (const k of Array.from(cleaned.searchParams.keys())) {
        if (TRACKING_PARAMS.has(k.toLowerCase())) cleaned.searchParams.delete(k);
      }
      const withUtm = new URL(u.toString());
      if (utmSource) withUtm.searchParams.set('utm_source', utmSource);
      if (utmMedium) withUtm.searchParams.set('utm_medium', utmMedium);
      if (utmCampaign) withUtm.searchParams.set('utm_campaign', utmCampaign);
      if (utmTerm) withUtm.searchParams.set('utm_term', utmTerm);
      if (utmContent) withUtm.searchParams.set('utm_content', utmContent);
      return {
        ok: true,
        u,
        params,
        cleanedUrl: cleaned.toString(),
        utmUrl: withUtm.toString(),
        error: null,
      };
    } catch (e) {
      return {
        ok: false,
        u: null,
        params: [] as [string, string][],
        cleanedUrl: '',
        utmUrl: '',
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }, [rawUrl, utmSource, utmMedium, utmCampaign, utmTerm, utmContent]);

  // Subnet math
  const subnetInfo = useMemo(() => {
    const [ipPart, prefPart] = cidrInput.trim().split('/');
    const ipInt = parseIpv4(ipPart || '');
    const prefix = prefPart === undefined ? 24 : Number(prefPart);
    if (ipInt === null || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return null;
    }
    const mask = cidrMask(prefix);
    const wildcard = (~mask) >>> 0;
    const network = (ipInt & mask) >>> 0;
    const broadcast = (network | wildcard) >>> 0;
    const totalHosts = 2 ** (32 - prefix);
    const usableHosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : totalHosts - 2;
    const firstHost = prefix >= 31 ? network : (network + 1) >>> 0;
    const lastHost = prefix >= 31 ? broadcast : (broadcast - 1) >>> 0;

    // Splitter
    const splits: string[] = [];
    if (splitTargetPrefix >= prefix && splitTargetPrefix <= 32) {
      const count = Math.min(256, 2 ** (splitTargetPrefix - prefix));
      const step = 2 ** (32 - splitTargetPrefix);
      for (let i = 0; i < count; i++) {
        splits.push(`${intToIpv4((network + i * step) >>> 0)}/${splitTargetPrefix}`);
      }
    }

    return {
      ip: intToIpv4(ipInt),
      prefix,
      mask: intToIpv4(mask),
      wildcard: intToIpv4(wildcard),
      network: intToIpv4(network),
      broadcast: intToIpv4(broadcast),
      firstHost: intToIpv4(firstHost),
      lastHost: intToIpv4(lastHost),
      totalHosts,
      usableHosts,
      binaryIp: intToBinaryIp(ipInt),
      binaryMask: intToBinaryIp(mask),
      splits,
    };
  }, [cidrInput, splitTargetPrefix]);

  const ipRangeCidrs = useMemo(() => {
    const s = parseIpv4(rangeStart);
    const e = parseIpv4(rangeEnd);
    if (s === null || e === null || s > e) return [];
    return rangeToCidrs(s, e);
  }, [rangeStart, rangeEnd]);

  const ipv6Info = useMemo(() => {
    const [addrPart, prefStr] = ipv6Input.trim().split('/');
    const expanded = expandIpv6(addrPart || '');
    const prefix = prefStr === undefined ? 64 : Number(prefStr);
    if (!expanded || !Number.isInteger(prefix) || prefix < 0 || prefix > 128) return null;
    const val = ipv6ToBigInt(expanded);
    const allOnes = (1n << 128n) - 1n;
    const hostBits = BigInt(128 - prefix);
    const mask = prefix === 0 ? 0n : (allOnes << hostBits) & allOnes;
    const net = val & mask;
    const end = net | (allOnes >> BigInt(prefix));
    return {
      compressed: compressIpv6(expanded),
      expanded,
      prefix,
      network: compressIpv6(bigIntToExpandedIpv6(net)),
      end: compressIpv6(bigIntToExpandedIpv6(end)),
      hexInt: `0x${val.toString(16)}`,
    };
  }, [ipv6Input]);

  const ipConverted = useMemo(() => {
    const raw = ipConvInput.trim();
    let num = parseIpv4(raw);
    if (num === null && /^\d+$/.test(raw)) {
      const n = Number(raw);
      if (n >= 0 && n <= 0xffffffff) num = n >>> 0;
    }
    if (num === null && /^0x[0-9a-f]+$/i.test(raw)) {
      const n = parseInt(raw, 16);
      if (n >= 0 && n <= 0xffffffff) num = n >>> 0;
    }
    if (num === null) return null;
    const hexStr = `0x${num.toString(16).toUpperCase().padStart(8, '0')}`;
    const v6Mapped = `::ffff:${((num >>> 16) & 0xffff).toString(16)}:${(num & 0xffff).toString(16)}`;
    return {
      dotted: intToIpv4(num),
      decimal: String(num),
      hex: hexStr,
      binary: intToBinaryIp(num),
      ipv6Mapped: v6Mapped,
    };
  }, [ipConvInput]);

  // Chmod math
  const chmodSummary = useMemo(() => {
    const digit = (r: boolean, w: boolean, x: boolean) => (r ? 4 : 0) + (w ? 2 : 0) + (x ? 1 : 0);
    const s = digit(specialPerms[0], specialPerms[1], specialPerms[2]);
    const o = digit(perms[0], perms[1], perms[2]);
    const g = digit(perms[3], perms[4], perms[5]);
    const p = digit(perms[6], perms[7], perms[8]);
    const octal3 = `${o}${g}${p}`;
    const octal4 = s > 0 ? `${s}${octal3}` : octal3;
    const sym = [
      perms[0] ? 'r' : '-',
      perms[1] ? 'w' : '-',
      specialPerms[0] ? (perms[2] ? 's' : 'S') : perms[2] ? 'x' : '-',
      perms[3] ? 'r' : '-',
      perms[4] ? 'w' : '-',
      specialPerms[1] ? (perms[5] ? 's' : 'S') : perms[5] ? 'x' : '-',
      perms[6] ? 'r' : '-',
      perms[7] ? 'w' : '-',
      specialPerms[2] ? (perms[8] ? 't' : 'T') : perms[8] ? 'x' : '-',
    ].join('');
    return { octal3, octal4, sym };
  }, [perms, specialPerms]);

  useEffect(() => {
    if (activeTab === 'chmod') {
      onStatusChange?.(`chmod ${chmodSummary.octal4} (${chmodSummary.sym})`);
    } else if (activeTab === 'ip') {
      onStatusChange?.(subnetInfo ? `${subnetInfo.network}/${subnetInfo.prefix} · ${subnetInfo.usableHosts} usable hosts` : 'IP / Subnet tools');
    } else if (activeTab === 'url') {
      onStatusChange?.(parsedUrl.ok ? `${parsedUrl.params.length} query param(s)` : 'Invalid URL');
    } else {
      onStatusChange?.(`${httpMethod} ${httpUrl}`);
    }
  }, [activeTab, chmodSummary, subnetInfo, parsedUrl, httpMethod, httpUrl, onStatusChange]);

  const handleSample = useCallback(() => {
    setActiveTab(modeToTab(mode));
  }, [mode]);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleSample}>
        <Sparkles className="h-3.5 w-3.5" />
        <span>Reset View</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleSample]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3">
        <BrutalTabs
          tabs={[
            { id: 'http', label: 'HTTP & cURL' },
            { id: 'url', label: 'URL & UTM' },
            { id: 'ip', label: 'IP & Subnets' },
            { id: 'reference', label: 'HTTP / MIME Ref' },
            { id: 'chmod', label: 'chmod' },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as NetTab)}
        />
      </div>

      {activeTab === 'http' && (
        <div className="space-y-4">
          {/* cURL Importer */}
          <div className="brutal-card p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="mono-label text-[var(--ink-2)]">Import from cURL</span>
              <BrutalButton
                size="sm"
                variant="accent"
                onClick={() => {
                  const p = parseCurlCommand(curlText);
                  setHttpMethod(p.method);
                  setHttpUrl(p.url);
                  setHttpHeaders(p.headers.length ? p.headers : [{ key: 'Accept', value: 'application/json' }]);
                  setHttpBody(p.body);
                }}
              >
                Parse cURL → Builder
              </BrutalButton>
            </div>
            <textarea
              value={curlText}
              onChange={(e) => setCurlText(e.target.value)}
              rows={3}
              spellCheck={false}
              className="brutal-textarea w-full font-mono text-xs"
            />
          </div>

          {/* Request Builder */}
          <div className="brutal-card p-3 space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <BrutalSelect
                label="Method"
                value={httpMethod}
                onChange={(e) => setHttpMethod(e.target.value)}
                className="w-28 font-mono font-bold"
              >
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </BrutalSelect>
              <div className="flex-1 min-w-[220px]">
                <BrutalInput
                  label="Request URL"
                  value={httpUrl}
                  onChange={(e) => setHttpUrl(e.target.value)}
                  className="font-mono"
                />
              </div>
              <BrutalButton variant="primary" onClick={sendLiveRequest} disabled={httpLoading}>
                <Play className="h-3.5 w-3.5" />
                <span>{httpLoading ? 'Sending…' : 'Send Request'}</span>
              </BrutalButton>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">Headers</span>
                  <BrutalButton
                    size="sm"
                    onClick={() => setHttpHeaders((prev) => [...prev, { key: '', value: '' }])}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </BrutalButton>
                </div>
                {httpHeaders.map((h, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      value={h.key}
                      onChange={(e) =>
                        setHttpHeaders((prev) =>
                          prev.map((item, idx) => (idx === i ? { ...item, key: e.target.value } : item))
                        )
                      }
                      placeholder="Header"
                      className="brutal-input w-40 py-1 font-mono text-xs"
                    />
                    <input
                      value={h.value}
                      onChange={(e) =>
                        setHttpHeaders((prev) =>
                          prev.map((item, idx) => (idx === i ? { ...item, value: e.target.value } : item))
                        )
                      }
                      placeholder="Value"
                      className="brutal-input flex-1 py-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setHttpHeaders((prev) => prev.filter((_, idx) => idx !== i))}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[var(--line-mid)] hover:border-[var(--danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <span className="mono-label text-[var(--ink-2)]">Request Body</span>
                <textarea
                  value={httpBody}
                  onChange={(e) => setHttpBody(e.target.value)}
                  rows={5}
                  spellCheck={false}
                  className="brutal-textarea w-full font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {httpResponse && (
            <div className="space-y-3">
              <div className="brutal-card flex items-center justify-between px-3 py-2 font-mono text-xs">
                <span className="font-black">Status: {httpResponse.status}</span>
                <span>{httpResponse.durationMs} ms</span>
              </div>
              <CodeOutput title="Response Body" code={httpResponse.body} filename="response.txt" maxHeight="260px" />
            </div>
          )}

          {/* Code Generator */}
          <div className="space-y-2">
            <BrutalTabs
              tabs={[
                { id: 'curl', label: 'cURL' },
                { id: 'fetch', label: 'Fetch API' },
                { id: 'axios', label: 'Axios' },
                { id: 'httpie', label: 'HTTPie' },
              ]}
              active={codegenLang}
              onChange={(id) => setCodegenLang(id as typeof codegenLang)}
            />
            <CodeOutput title={`Generated ${codegenLang.toUpperCase()} Snippet`} code={generatedCode} filename={`request.${codegenLang === 'fetch' || codegenLang === 'axios' ? 'js' : 'sh'}`} />
          </div>
        </div>
      )}

      {activeTab === 'url' && (
        <div className="space-y-4">
          <div className="brutal-card p-3 space-y-3">
            <BrutalInput
              label="URL"
              value={rawUrl}
              onChange={(e) => setRawUrl(e.target.value)}
              className="font-mono"
            />
            {parsedUrl.ok && (
              <div className="flex flex-wrap items-center gap-2">
                <BrutalButton size="sm" variant="accent" onClick={() => setRawUrl(parsedUrl.cleanedUrl)}>
                  Strip Tracking & UTM Params
                </BrutalButton>
                <CopyButton text={parsedUrl.cleanedUrl} label="Copy Clean URL" />
              </div>
            )}
          </div>

          {parsedUrl.ok && parsedUrl.u ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="brutal-card p-3 space-y-2">
                <div className="mono-label text-[var(--ink-2)]">Parsed Components</div>
                <div className="space-y-1.5 font-mono text-xs">
                  {[
                    ['Protocol', parsedUrl.u.protocol],
                    ['Host', parsedUrl.u.host],
                    ['Pathname', parsedUrl.u.pathname],
                    ['Hash', parsedUrl.u.hash || '—'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between rounded border border-[var(--line-soft)] bg-[var(--field)] px-2.5 py-1.5">
                      <span className="text-[var(--ink-3)]">{k}</span>
                      <span className="font-bold break-all">{v}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex items-center justify-between">
                  <span className="mono-label text-[var(--ink-2)]">Query Parameters ({parsedUrl.params.length})</span>
                  <BrutalButton
                    size="sm"
                    onClick={() => {
                      const u = new URL(parsedUrl.u!.toString());
                      u.searchParams.append('param', 'value');
                      setRawUrl(u.toString());
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Param</span>
                  </BrutalButton>
                </div>
                <div className="space-y-1.5">
                  {parsedUrl.params.map(([k, v], i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <input
                        value={k}
                        onChange={(e) => {
                          const entries = [...parsedUrl.params];
                          entries[i] = [e.target.value, v];
                          const u = new URL(parsedUrl.u!.origin + parsedUrl.u!.pathname + parsedUrl.u!.hash);
                          entries.forEach(([ek, ev]) => { if (ek) u.searchParams.append(ek, ev); });
                          setRawUrl(u.toString());
                        }}
                        className="brutal-input w-36 py-1 font-mono text-xs"
                      />
                      <input
                        value={v}
                        onChange={(e) => {
                          const entries = [...parsedUrl.params];
                          entries[i] = [k, e.target.value];
                          const u = new URL(parsedUrl.u!.origin + parsedUrl.u!.pathname + parsedUrl.u!.hash);
                          entries.forEach(([ek, ev]) => { if (ek) u.searchParams.append(ek, ev); });
                          setRawUrl(u.toString());
                        }}
                        className="brutal-input flex-1 py-1 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const entries = parsedUrl.params.filter((_, idx) => idx !== i);
                          const u = new URL(parsedUrl.u!.origin + parsedUrl.u!.pathname + parsedUrl.u!.hash);
                          entries.forEach(([ek, ev]) => { if (ek) u.searchParams.append(ek, ev); });
                          setRawUrl(u.toString());
                        }}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-[var(--line-mid)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="brutal-card p-3 space-y-3">
                <div className="mono-label text-[var(--ink-2)]">UTM Campaign Builder</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <BrutalInput label="utm_source" value={utmSource} onChange={(e) => setUtmSource(e.target.value)} className="font-mono text-xs" />
                  <BrutalInput label="utm_medium" value={utmMedium} onChange={(e) => setUtmMedium(e.target.value)} className="font-mono text-xs" />
                  <BrutalInput label="utm_campaign" value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} className="font-mono text-xs" />
                  <BrutalInput label="utm_term" value={utmTerm} onChange={(e) => setUtmTerm(e.target.value)} className="font-mono text-xs" />
                  <BrutalInput label="utm_content" value={utmContent} onChange={(e) => setUtmContent(e.target.value)} className="font-mono text-xs sm:col-span-2" />
                </div>
                <CodeOutput title="Built UTM URL" code={parsedUrl.utmUrl} maxHeight="140px" />
              </div>
            </div>
          ) : (
            <div className="brutal-card p-4 font-mono text-xs text-[var(--danger)]">
              Invalid URL: {parsedUrl.error}
            </div>
          )}
        </div>
      )}

      {activeTab === 'ip' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'subnet', label: 'Subnet Calculator' },
                { id: 'splitter', label: 'CIDR Splitter' },
                { id: 'range', label: 'IP Range → CIDR' },
                { id: 'ipv6', label: 'IPv6 Calculator' },
                { id: 'converter', label: 'IP Converter' },
              ]}
              active={ipSub}
              onChange={(id) => setIpSub(id as typeof ipSub)}
            />
          </div>

          {(ipSub === 'subnet' || ipSub === 'splitter') && (
            <div className="space-y-4">
              <div className="brutal-card flex flex-wrap items-end gap-3 p-3">
                <BrutalInput
                  label="IPv4 / CIDR"
                  value={cidrInput}
                  onChange={(e) => setCidrInput(e.target.value)}
                  className="w-56 font-mono"
                />
                {ipSub === 'splitter' && (
                  <BrutalInput
                    label="Split into prefix (/n)"
                    type="number"
                    min={subnetInfo?.prefix ?? 0}
                    max={32}
                    value={splitTargetPrefix}
                    onChange={(e) => setSplitTargetPrefix(Number(e.target.value) || 26)}
                    className="w-36 font-mono"
                  />
                )}
              </div>

              {subnetInfo ? (
                ipSub === 'subnet' ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[
                      ['Network Address', `${subnetInfo.network}/${subnetInfo.prefix}`],
                      ['Broadcast Address', subnetInfo.broadcast],
                      ['Subnet Mask', subnetInfo.mask],
                      ['Wildcard Mask', subnetInfo.wildcard],
                      ['Usable Host Range', `${subnetInfo.firstHost} – ${subnetInfo.lastHost}`],
                      ['Usable / Total IPs', `${subnetInfo.usableHosts.toLocaleString()} / ${subnetInfo.totalHosts.toLocaleString()}`],
                      ['Binary IP', subnetInfo.binaryIp],
                      ['Binary Mask', subnetInfo.binaryMask],
                    ].map(([k, v]) => (
                      <div key={k} className="brutal-card p-3">
                        <div className="mono-label text-[var(--ink-3)]">{k}</div>
                        <div className="mt-1 font-mono text-xs font-black break-all">{v}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <CodeOutput
                    title={`Subnets (${subnetInfo.splits.length} shown)`}
                    code={subnetInfo.splits.join('\n') || '// Target prefix must be >= input prefix'}
                    filename="subnets.txt"
                  />
                )
              ) : (
                <div className="brutal-card p-4 font-mono text-xs text-[var(--danger)]">
                  Enter a valid IPv4 CIDR (e.g. 192.168.1.0/24).
                </div>
              )}
            </div>
          )}

          {ipSub === 'range' && (
            <div className="space-y-4">
              <div className="brutal-card flex flex-wrap items-end gap-3 p-3">
                <BrutalInput label="Start IP" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} className="w-48 font-mono" />
                <BrutalInput label="End IP" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} className="w-48 font-mono" />
              </div>
              <CodeOutput
                title={`CIDR Blocks (${ipRangeCidrs.length})`}
                code={ipRangeCidrs.join('\n') || '// Enter a valid range where Start <= End'}
                filename="cidr-blocks.txt"
              />
            </div>
          )}

          {ipSub === 'ipv6' && (
            <div className="space-y-4">
              <div className="brutal-card p-3">
                <BrutalInput
                  label="IPv6 Address / Prefix"
                  value={ipv6Input}
                  onChange={(e) => setIpv6Input(e.target.value)}
                  className="max-w-lg font-mono"
                />
              </div>
              {ipv6Info ? (
                <div className="grid gap-3 md:grid-cols-2">
                  {[
                    ['Compressed (RFC 5952)', ipv6Info.compressed],
                    ['Expanded Full', ipv6Info.expanded],
                    ['Network Prefix Start', `${ipv6Info.network}/${ipv6Info.prefix}`],
                    ['Network Prefix End', ipv6Info.end],
                    ['128-bit Hex Integer', ipv6Info.hexInt],
                  ].map(([k, v]) => (
                    <div key={k} className="brutal-card p-3">
                      <div className="mono-label text-[var(--ink-3)]">{k}</div>
                      <div className="mt-1 font-mono text-xs font-black break-all">{v}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="brutal-card p-4 font-mono text-xs text-[var(--danger)]">Invalid IPv6 CIDR.</div>
              )}
            </div>
          )}

          {ipSub === 'converter' && (
            <div className="space-y-4">
              <div className="brutal-card p-3">
                <BrutalInput
                  label="IPv4 Dotted, Decimal Integer, or Hex (0x...)"
                  value={ipConvInput}
                  onChange={(e) => setIpConvInput(e.target.value)}
                  className="max-w-md font-mono"
                />
              </div>
              {ipConverted ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ['Dotted IPv4', ipConverted.dotted],
                    ['Decimal 32-bit Integer', ipConverted.decimal],
                    ['Hexadecimal', ipConverted.hex],
                    ['Binary', ipConverted.binary],
                    ['IPv6 Mapped', ipConverted.ipv6Mapped],
                  ].map(([k, v]) => (
                    <div key={k} className="brutal-card p-3">
                      <div className="mono-label text-[var(--ink-3)]">{k}</div>
                      <div className="mt-1 font-mono text-sm font-black">{v}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="brutal-card p-4 font-mono text-xs text-[var(--danger)]">Invalid IPv4 / integer / hex input.</div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'reference' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-3">
            <BrutalTabs
              tabs={[
                { id: 'status', label: 'HTTP Status Codes' },
                { id: 'headers', label: 'HTTP Headers' },
                { id: 'mime', label: 'MIME Lookup' },
              ]}
              active={refSub}
              onChange={(id) => setRefSub(id as typeof refSub)}
            />
            <BrutalInput
              value={refQuery}
              onChange={(e) => setRefQuery(e.target.value)}
              placeholder="Filter codes, headers, or .ext..."
              className="w-64"
            />
          </div>

          <div className="brutal-card overflow-hidden">
            <div className="max-h-[440px] overflow-auto">
              {refSub === 'status' && (
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[var(--surface-2)]">
                    <tr>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">Code</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">Name</th>
                      <th className="border-b border-[var(--ink)] px-3 py-2">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {HTTP_STATUS_CODES.filter(
                      (s) =>
                        !refQuery ||
                        String(s.code).includes(refQuery) ||
                        s.text.toLowerCase().includes(refQuery.toLowerCase()) ||
                        s.desc.toLowerCase().includes(refQuery.toLowerCase())
                    ).map((s) => (
                      <tr key={s.code} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                        <td className="border-r border-[var(--line-soft)] px-3 py-2 font-black">{s.code}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-2 font-bold">{s.text}</td>
                        <td className="px-3 py-2">{s.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {refSub === 'headers' && (
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[var(--surface-2)]">
                    <tr>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">Header</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">Kind</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">Description</th>
                      <th className="border-b border-[var(--ink)] px-3 py-2">Example</th>
                    </tr>
                  </thead>
                  <tbody>
                    {HTTP_HEADERS_REF.filter(
                      (h) =>
                        !refQuery ||
                        h.name.toLowerCase().includes(refQuery.toLowerCase()) ||
                        h.desc.toLowerCase().includes(refQuery.toLowerCase())
                    ).map((h) => (
                      <tr key={h.name} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                        <td className="border-r border-[var(--line-soft)] px-3 py-2 font-black">{h.name}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-2">{h.kind}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-2">{h.desc}</td>
                        <td className="px-3 py-2 text-[var(--ink-2)]">{h.example}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {refSub === 'mime' && (
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[var(--surface-2)]">
                    <tr>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">Extension</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-2">MIME Type</th>
                      <th className="border-b border-[var(--ink)] px-3 py-2">Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MIME_TYPES.filter(
                      (m) =>
                        !refQuery ||
                        m.ext.toLowerCase().includes(refQuery.toLowerCase()) ||
                        m.mime.toLowerCase().includes(refQuery.toLowerCase()) ||
                        m.desc.toLowerCase().includes(refQuery.toLowerCase())
                    ).map((m) => (
                      <tr key={m.ext} className="border-b border-[var(--line-soft)] hover:bg-[var(--cat-tint)]">
                        <td className="border-r border-[var(--line-soft)] px-3 py-2 font-black">{m.ext}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-2 font-bold">{m.mime}</td>
                        <td className="px-3 py-2">{m.desc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'chmod' && (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            {['Owner', 'Group', 'Public'].map((role, rIdx) => (
              <div key={role} className="brutal-card p-4 space-y-3">
                <div className="mono-label text-[var(--ink-2)]">{role}</div>
                {['Read (4)', 'Write (2)', 'Execute (1)'].map((permLabel, pIdx) => {
                  const idx = rIdx * 3 + pIdx;
                  return (
                    <BrutalToggle
                      key={permLabel}
                      label={permLabel}
                      checked={perms[idx]}
                      onChange={(checked) =>
                        setPerms((prev) => prev.map((v, i) => (i === idx ? checked : v)))
                      }
                    />
                  );
                })}
              </div>
            ))}
          </div>

          <div className="brutal-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex flex-wrap gap-5">
              {(['SetUID (4)', 'SetGID (2)', 'Sticky (1)'] as const).map((lbl, idx) => (
                <BrutalToggle
                  key={lbl}
                  label={lbl}
                  checked={specialPerms[idx]}
                  onChange={(c) =>
                    setSpecialPerms((prev) => {
                      const next: [boolean, boolean, boolean] = [...prev];
                      next[idx] = c;
                      return next;
                    })
                  }
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono">
              <div className="rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] px-3 py-1.5 text-lg font-black">
                {chmodSummary.octal4}
              </div>
              <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] px-3 py-1.5 text-sm font-bold">
                {chmodSummary.sym}
              </div>
              <CopyButton text={`chmod ${chmodSummary.octal4} file`} label={`Copy chmod ${chmodSummary.octal4}`} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HttpUrlNetworkEngine;
