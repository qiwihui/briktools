import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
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

type DevRefTab = 'ids' | 'jwt' | 'time' | 'cron' | 'browser' | 'git' | 'semver';

const GITIGNORE_TEMPLATES: Record<string, string> = {
  Node: `node_modules/\ndist/\nbuild/\n.env\n.env.local\nnpm-debug.log*\n.DS_Store`,
  Python: `__pycache__/\n*.py[cod]\n.venv/\nvenv/\n.pytest_cache/\ndist/\n*.egg-info/\n.env`,
  Go: `bin/\n*.exe\n*.test\n*.out\nvendor/\n.env`,
  Rust: `target/\nCargo.lock\n**/*.rs.bk`,
  macOS: `.DS_Store\n.AppleDouble\n.LSOverride\n._*`,
  VSCode: `.vscode/*\n!.vscode/settings.json\n!.vscode/tasks.json\n!.vscode/extensions.json`,
  JetBrains: `.idea/\n*.iml\nout/`,
  Docker: `.dockerignore\n*.log`,
};

const GIT_COMMANDS: { cmd: string; desc: string; cat: string }[] = [
  { cat: 'Branching', cmd: 'git switch -c feat/my-feature', desc: 'Create and switch to a new branch' },
  { cat: 'Branching', cmd: 'git branch -d feat/done', desc: 'Delete a merged local branch' },
  { cat: 'History', cmd: 'git log --oneline --graph --decorate -n 20', desc: 'Compact visual commit graph' },
  { cat: 'Undo', cmd: 'git reset --soft HEAD~1', desc: 'Undo last commit, keep changes staged' },
  { cat: 'Undo', cmd: 'git restore --staged <file>', desc: 'Unstage a file without losing edits' },
  { cat: 'Stash', cmd: 'git stash push -m "wip"', desc: 'Save uncommitted changes with label' },
  { cat: 'Stash', cmd: 'git stash pop', desc: 'Re-apply latest stash and drop it' },
  { cat: 'Sync', cmd: 'git fetch --prune origin', desc: 'Fetch remote updates and remove deleted branches' },
  { cat: 'Sync', cmd: 'git rebase origin/main', desc: 'Replay local commits onto latest main' },
  { cat: 'Inspect', cmd: 'git diff --staged', desc: 'Show changes staged for next commit' },
  { cat: 'Tags', cmd: 'git tag -a v1.2.0 -m "Release 1.2.0"', desc: 'Create annotated release tag' },
  { cat: 'Clean', cmd: 'git clean -fd', desc: 'Remove untracked files and directories' },
];

const ASCII_CONTROL_NAMES = [
  'NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI',
  'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US',
];

function base64UrlDecode(str: string): string {
  let norm = str.replace(/-/g, '+').replace(/_/g, '/');
  while (norm.length % 4 !== 0) norm += '=';
  const bin = atob(norm);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlEncodeStr(str: string): string {
  return base64UrlEncodeBytes(new TextEncoder().encode(str));
}

async function signJwtHs(headerJson: string, payloadJson: string, secret: string, alg: 'HS256' | 'HS384' | 'HS512'): Promise<string> {
  const hashName = alg === 'HS256' ? 'SHA-256' : alg === 'HS384' ? 'SHA-384' : 'SHA-512';
  const signingInput = `${base64UrlEncodeStr(headerJson)}.${base64UrlEncodeStr(payloadJson)}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: hashName },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64UrlEncodeBytes(new Uint8Array(sig))}`;
}

async function verifyJwtHs(token: string, secret: string): Promise<boolean | null> {
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;
  try {
    const hdr = JSON.parse(base64UrlDecode(parts[0])) as { alg?: string };
    const hashName =
      hdr.alg === 'HS256' ? 'SHA-256' : hdr.alg === 'HS384' ? 'SHA-384' : hdr.alg === 'HS512' ? 'SHA-512' : null;
    if (!hashName) return null;
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: hashName },
      false,
      ['verify']
    );
    let sigNorm = parts[2].replace(/-/g, '+').replace(/_/g, '/');
    while (sigNorm.length % 4 !== 0) sigNorm += '=';
    const sigBin = atob(sigNorm);
    const sigBytes = new Uint8Array(sigBin.length);
    for (let i = 0; i < sigBin.length; i++) sigBytes[i] = sigBin.charCodeAt(i);
    return await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  } catch {
    return false;
  }
}

function generateNanoId(len: number, alphabet: string): string {
  const chars = alphabet || '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-';
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

// Cron helper: parse 5-field cron & compute next N runs
function parseCronField(expr: string, min: number, max: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of expr.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) return null;
    const [rangePart, stepStr] = trimmed.split('/');
    const step = stepStr ? Number(stepStr) : 1;
    if (!Number.isInteger(step) || step < 1) return null;

    let start = min;
    let end = max;
    if (rangePart !== '*') {
      if (rangePart.includes('-')) {
        const [a, b] = rangePart.split('-').map(Number);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) return null;
        start = a;
        end = b;
      } else {
        const val = Number(rangePart);
        if (!Number.isInteger(val) || val < min || val > max) return null;
        start = val;
        end = stepStr ? max : val;
      }
    }
    for (let v = start; v <= end; v += step) out.add(v);
  }
  return out.size > 0 ? out : null;
}

function detectQuartzCron(expr: string): {
  isQuartz: boolean;
  fieldsCount: number;
  secondsField?: string;
  yearField?: string;
  unixFiveField?: string;
} {
  const fields = expr.trim().split(/\s+/).filter(Boolean);
  if (fields.length === 6 || fields.length === 7) {
    const unixFields = fields.slice(1, 6).map((f) => (f === '?' ? '*' : f));
    return {
      isQuartz: true,
      fieldsCount: fields.length,
      secondsField: fields[0],
      yearField: fields.length === 7 ? fields[6] : undefined,
      unixFiveField: unixFields.join(' '),
    };
  }
  return { isQuartz: false, fieldsCount: fields.length };
}

function computeNextCronRuns(expr: string, count = 8): { ok: boolean; desc: string; runs: string[] } {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return { ok: false, desc: 'Cron requires 5 fields: min hour dom month dow', runs: [] };
  const [fMin, fHour, fDom, fMonth, fDow] = fields;
  const mins = parseCronField(fMin, 0, 59);
  const hours = parseCronField(fHour, 0, 23);
  const doms = parseCronField(fDom, 1, 31);
  const months = parseCronField(fMonth, 1, 12);
  const dows = parseCronField(fDow, 0, 6);
  if (!mins || !hours || !doms || !months || !dows) {
    return { ok: false, desc: 'Invalid cron field syntax', runs: [] };
  }

  const runs: string[] = [];
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  let checked = 0;
  while (runs.length < count && checked < 60 * 24 * 366) {
    checked += 1;
    if (
      months.has(d.getMonth() + 1) &&
      doms.has(d.getDate()) &&
      dows.has(d.getDay()) &&
      hours.has(d.getHours()) &&
      mins.has(d.getMinutes())
    ) {
      runs.push(d.toISOString().replace('T', ' ').slice(0, 16) + ' UTC');
    }
    d.setMinutes(d.getMinutes() + 1);
  }
  const desc = `Minute(${fMin}) · Hour(${fHour}) · Day(${fDom}) · Month(${fMonth}) · Weekday(${fDow})`;
  return { ok: true, desc, runs };
}

// SemVer helper
interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  build: string[];
}

function parseSemver(v: string): ParsedSemver | null {
  const m = v
    .trim()
    .match(/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : [],
    build: m[5] ? m[5].split('.') : [],
  };
}

function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const len = Math.max(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i++) {
    const x = a.prerelease[i];
    const y = b.prerelease[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xn = /^\d+$/.test(x) ? Number(x) : null;
    const yn = /^\d+$/.test(y) ? Number(y) : null;
    if (xn !== null && yn !== null && xn !== yn) return xn - yn;
    if (xn !== null && yn === null) return -1;
    if (xn === null && yn !== null) return 1;
    if (x !== y) return x.localeCompare(y);
  }
  return 0;
}

function parseUserAgentString(ua: string) {
  const browser =
    /Edg\/([\d.]+)/.exec(ua)?.[0] ||
    /Chrome\/([\d.]+)/.exec(ua)?.[0] ||
    /Firefox\/([\d.]+)/.exec(ua)?.[0] ||
    /Version\/([\d.]+).*Safari/.exec(ua)?.[0] ||
    'Unknown';
  const os = /Windows NT [\d.]+/.test(ua)
    ? 'Windows'
    : /Mac OS X [\d_]+/.test(ua)
    ? 'macOS'
    : /Android [\d.]+/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Linux/.test(ua)
    ? 'Linux'
    : 'Unknown';
  const device = /Mobile|iPhone|Android/.test(ua) ? 'Mobile' : /iPad|Tablet/.test(ua) ? 'Tablet' : 'Desktop';
  const engine = /Gecko\//.test(ua) && /Firefox/.test(ua) ? 'Gecko' : /AppleWebKit/.test(ua) ? 'Blink / WebKit' : 'Other';
  return { browser, os, device, engine };
}

function modeToTab(mode: string): DevRefTab {
  if (['jwt-decoder', 'jwt-inspect', 'jwt-generator'].includes(mode)) return 'jwt';
  if (['timestamp-converter', 'unix-timestamp'].includes(mode)) return 'time';
  if (mode === 'cron-helper') return 'cron';
  if (['user-agent', 'browser-info', 'keyboard-tester', 'ascii-table'].includes(mode)) return 'browser';
  if (['git-commands', 'gitignore-generator', 'conventional-commit', 'git-branch-name'].includes(mode)) return 'git';
  if (['semver-calculator', 'semver-parser', 'github-url-parser'].includes(mode)) return 'semver';
  return 'ids';
}

export const DevRefGeneratorsEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset?.mode ?? tool.slug);
  const [activeTab, setActiveTab] = useState<DevRefTab>(() => modeToTab(mode));

  // IDs (UUID + NanoID)
  const [idType, setIdType] = useState<'uuid' | 'nanoid'>(mode === 'nanoid-generator' ? 'nanoid' : 'uuid');
  const [idCount, setIdCount] = useState(10);
  const [uuidUpper, setUuidUpper] = useState(false);
  const [uuidNoHyphens, setUuidNoHyphens] = useState(false);
  const [nanoLen, setNanoLen] = useState(21);
  const [nanoAlphabet, setNanoAlphabet] = useState('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-');
  const [idSeedTick, setIdSeedTick] = useState(0);

  const generatedIds = useMemo(() => {
    void idSeedTick;
    const count = Math.min(200, Math.max(1, idCount));
    if (idType === 'uuid') {
      return Array.from({ length: count }, () => {
        let u: string = crypto.randomUUID();
        if (uuidNoHyphens) u = u.replace(/-/g, '');
        return uuidUpper ? u.toUpperCase() : u;
      }).join('\n');
    }
    return Array.from({ length: count }, () => generateNanoId(Math.min(128, Math.max(4, nanoLen)), nanoAlphabet)).join('\n');
  }, [idType, idCount, uuidUpper, uuidNoHyphens, nanoLen, nanoAlphabet, idSeedTick]);

  // JWT
  const [jwtToken, setJwtToken] = useState<string>(
    initialText ||
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzQyIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsInJvbGUiOiJhZG1pbiIsImlhdCI6MTc3MDAwMDAwMCwiZXhwIjoxOTAwMDAwMDAwfQ.dummy'
  );
  const [jwtSecret, setJwtSecret] = useState<string>('briktools-local-secret');
  const [jwtVerified, setJwtVerified] = useState<boolean | null>(null);
  const [jwtGenAlg, setJwtGenAlg] = useState<'HS256' | 'HS384' | 'HS512'>('HS256');
  const [jwtGenPayload, setJwtGenPayload] = useState<string>(
    JSON.stringify({ sub: 'user_42', name: 'Ada Lovelace', role: 'admin', iat: Math.floor(Date.now() / 1000) }, null, 2)
  );
  const [jwtGenOutput, setJwtGenOutput] = useState<string>('');

  const decodedJwt = useMemo(() => {
    const parts = jwtToken.trim().split('.');
    if (parts.length !== 3) return { ok: false, error: 'JWT must have 3 dot-separated parts' };
    try {
      const header = JSON.parse(base64UrlDecode(parts[0])) as Record<string, unknown>;
      const payload = JSON.parse(base64UrlDecode(parts[1])) as Record<string, unknown>;
      const exp = typeof payload.exp === 'number' ? payload.exp : null;
      const expired = exp !== null ? exp * 1000 < Date.now() : false;
      return { ok: true, header, payload, signature: parts[2], exp, expired, error: null };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }, [jwtToken]);

  useEffect(() => {
    let active = true;
    void verifyJwtHs(jwtToken, jwtSecret).then((res) => {
      if (active) setJwtVerified(res);
    });
    return () => {
      active = false;
    };
  }, [jwtToken, jwtSecret]);

  useEffect(() => {
    if (activeTab !== 'jwt') return;
    let active = true;
    const hdr = JSON.stringify({ alg: jwtGenAlg, typ: 'JWT' });
    try {
      JSON.parse(jwtGenPayload);
      void signJwtHs(hdr, jwtGenPayload, jwtSecret, jwtGenAlg).then((tok) => {
        if (active) setJwtGenOutput(tok);
      });
    } catch {
      setJwtGenOutput('// Invalid JSON payload');
    }
    return () => {
      active = false;
    };
  }, [activeTab, jwtGenAlg, jwtGenPayload, jwtSecret]);

  // Timestamp
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  const parsedTimestamp = useMemo(() => {
    const raw = tsInput.trim();
    if (!raw) return null;
    let d: Date;
    if (/^-?\d+$/.test(raw)) {
      const num = Number(raw);
      // Heuristic: >= 1e12 is milliseconds
      d = new Date(Math.abs(num) >= 1e12 ? num : num * 1000);
    } else {
      d = new Date(raw);
    }
    if (Number.isNaN(d.getTime())) return null;
    return {
      seconds: Math.floor(d.getTime() / 1000),
      millis: d.getTime(),
      iso: d.toISOString(),
      utc: d.toUTCString(),
      local: d.toLocaleString(),
    };
  }, [tsInput]);

  // Cron
  const [cronExpr, setCronExpr] = useState('*/15 9-17 * * 1-5');
  const cronResult = useMemo(() => computeNextCronRuns(cronExpr, 8), [cronExpr]);

  // Browser / UA / Keyboard / ASCII
  const [browserSub, setBrowserSub] = useState<'ua' | 'browser' | 'keyboard' | 'ascii'>(() => {
    if (mode === 'browser-info') return 'browser';
    if (mode === 'keyboard-tester') return 'keyboard';
    if (mode === 'ascii-table') return 'ascii';
    return 'ua';
  });
  const [uaInput, setUaInput] = useState(() => navigator.userAgent);
  const parsedUa = useMemo(() => parseUserAgentString(uaInput), [uaInput]);
  const [lastKey, setLastKey] = useState<{ key: string; code: string; which: number; mods: string } | null>(null);
  const [keyHistory, setKeyHistory] = useState<string[]>([]);

  useEffect(() => {
    if (activeTab !== 'browser' || browserSub !== 'keyboard') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      e.preventDefault();
      const mods = [e.ctrlKey && 'Ctrl', e.metaKey && 'Meta', e.altKey && 'Alt', e.shiftKey && 'Shift']
        .filter(Boolean)
        .join('+') || 'None';
      setLastKey({ key: e.key === ' ' ? 'Space' : e.key, code: e.code, which: e.keyCode, mods });
      setKeyHistory((prev) => [e.code, ...prev].slice(0, 16));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, browserSub]);

  // Git tools
  const [gitSub, setGitSub] = useState<'commands' | 'gitignore' | 'commit' | 'branch'>(() => {
    if (mode === 'gitignore-generator') return 'gitignore';
    if (mode === 'conventional-commit') return 'commit';
    if (mode === 'git-branch-name') return 'branch';
    return 'commands';
  });
  const [gitQuery, setGitQuery] = useState('');
  const [selectedIg, setSelectedIg] = useState<string[]>(['Node', 'macOS', 'VSCode']);
  const [commitType, setCommitType] = useState('feat');
  const [commitScope, setCommitScope] = useState('data');
  const [commitDesc, setCommitDesc] = useState('add CSV SQL export');
  const [commitBreaking, setCommitBreaking] = useState(false);
  const [branchPrefix, setBranchPrefix] = useState('feat');
  const [branchTicket, setBranchTicket] = useState('BRIK-42');
  const [branchTitle, setBranchTitle] = useState('Add JSON Path Filter Support');

  const generatedGitignore = useMemo(
    () => selectedIg.map((name) => `# === ${name} ===\n${GITIGNORE_TEMPLATES[name]}`).join('\n\n'),
    [selectedIg]
  );

  const generatedCommit = `${commitType}${commitScope ? `(${commitScope})` : ''}${commitBreaking ? '!' : ''}: ${commitDesc}`;
  const generatedBranch = `${branchPrefix}/${branchTicket ? `${branchTicket.toLowerCase()}-` : ''}${branchTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')}`;

  // SemVer & GitHub URL
  const [semA, setSemA] = useState('1.4.2-beta.1');
  const [semB, setSemB] = useState('1.4.2');
  const [ghUrl, setGhUrl] = useState('https://github.com/facebook/react/blob/main/packages/react/index.js');

  const semverInfo = useMemo(() => {
    const a = parseSemver(semA);
    const b = parseSemver(semB);
    return {
      a,
      b,
      cmp: a && b ? compareSemver(a, b) : null,
      nextPatch: a ? `${a.major}.${a.minor}.${a.patch + 1}` : null,
      nextMinor: a ? `${a.major}.${a.minor + 1}.0` : null,
      nextMajor: a ? `${a.major + 1}.0.0` : null,
    };
  }, [semA, semB]);

  const parsedGhUrl = useMemo(() => {
    try {
      const u = new URL(ghUrl.trim());
      if (!u.hostname.includes('github.com')) return null;
      const segs = u.pathname.split('/').filter(Boolean);
      if (segs.length < 2) return null;
      const [owner, rawRepo, kind, ref, ...rest] = segs;
      const repo = rawRepo.replace(/\.git$/, '');
      const filePath = rest.join('/');
      return {
        owner,
        repo,
        kind: kind || 'repo',
        ref: ref || 'main',
        filePath,
        httpsClone: `https://github.com/${owner}/${repo}.git`,
        sshClone: `git@github.com:${owner}/${repo}.git`,
        rawUrl: filePath ? `https://raw.githubusercontent.com/${owner}/${repo}/${ref || 'main'}/${filePath}` : '',
      };
    } catch {
      return null;
    }
  }, [ghUrl]);

  useEffect(() => {
    onStatusChange?.(`Dev Utilities · ${activeTab.toUpperCase()}`);
  }, [activeTab, onStatusChange]);

  const handleRegen = useCallback(() => setIdSeedTick((t) => t + 1), []);

  useEffect(() => {
    onRegisterActions?.(
      <BrutalButton size="sm" onClick={handleRegen}>
        <RefreshCw className="h-3.5 w-3.5" />
        <span>Regenerate IDs</span>
      </BrutalButton>
    );
    return () => onRegisterActions?.(null);
  }, [onRegisterActions, handleRegen]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-3">
        <BrutalTabs
          tabs={[
            { id: 'ids', label: 'UUID & NanoID' },
            { id: 'jwt', label: 'JWT Lab' },
            { id: 'time', label: 'Timestamps' },
            { id: 'cron', label: 'Cron Generator' },
            { id: 'browser', label: 'UA / Keys / ASCII' },
            { id: 'git', label: 'Git Suite' },
            { id: 'semver', label: 'SemVer & GitHub' },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as DevRefTab)}
        />
      </div>

      {activeTab === 'ids' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-3">
            <div className="flex flex-wrap items-end gap-3">
              <BrutalTabs
                tabs={[
                  { id: 'uuid', label: 'UUID v4' },
                  { id: 'nanoid', label: 'NanoID' },
                ]}
                active={idType}
                onChange={(id) => setIdType(id as 'uuid' | 'nanoid')}
              />
              <BrutalInput label="Count" type="number" min={1} max={200} value={idCount} onChange={(e) => setIdCount(Number(e.target.value) || 1)} className="w-24 font-mono" />
              {idType === 'uuid' ? (
                <>
                  <BrutalToggle label="UPPERCASE" checked={uuidUpper} onChange={setUuidUpper} />
                  <BrutalToggle label="No hyphens" checked={uuidNoHyphens} onChange={setUuidNoHyphens} />
                </>
              ) : (
                <>
                  <BrutalInput label="Length" type="number" min={4} max={128} value={nanoLen} onChange={(e) => setNanoLen(Number(e.target.value) || 21)} className="w-24 font-mono" />
                  <BrutalInput label="Alphabet" value={nanoAlphabet} onChange={(e) => setNanoAlphabet(e.target.value)} className="w-64 font-mono text-xs" />
                </>
              )}
            </div>
            <BrutalButton size="sm" variant="accent" onClick={handleRegen}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Generate</span>
            </BrutalButton>
          </div>
          <CodeOutput title={`Generated ${idType.toUpperCase()}s`} code={generatedIds} filename={`${idType}s.txt`} />
        </div>
      )}

      {activeTab === 'jwt' && (
        <div className="space-y-4">
          <div className="brutal-card p-3 space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[260px]">
                <BrutalInput label="JWT Token (Header.Payload.Signature)" value={jwtToken} onChange={(e) => setJwtToken(e.target.value)} className="font-mono text-xs" />
              </div>
              <BrutalInput label="HMAC Secret (for HS256/384/512 verify & sign)" value={jwtSecret} onChange={(e) => setJwtSecret(e.target.value)} className="w-64 font-mono text-xs" />
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
              {decodedJwt.ok ? (
                <>
                  <span className={`inline-flex items-center gap-1.5 font-bold ${jwtVerified ? 'text-[var(--success)]' : 'text-[var(--warning)]'}`}>
                    {jwtVerified ? <CheckCircle2 className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                    {jwtVerified === true ? 'Signature Verified' : jwtVerified === false ? 'Signature Mismatch' : 'Algorithm not HMAC or unverifiable'}
                  </span>
                  {typeof decodedJwt.exp === 'number' && (
                    <span className={decodedJwt.expired ? 'text-[var(--danger)] font-bold' : 'text-[var(--success)]'}>
                      {decodedJwt.expired ? 'EXPIRED' : 'ACTIVE'} (exp: {new Date(decodedJwt.exp * 1000).toISOString()})
                    </span>
                  )}
                </>
              ) : (
                <span className="text-[var(--danger)]">{decodedJwt.error}</span>
              )}
            </div>
          </div>

          {decodedJwt.ok && (
            <div className="grid gap-4 lg:grid-cols-2">
              <CodeOutput title="Decoded Header" code={JSON.stringify(decodedJwt.header, null, 2)} />
              <CodeOutput title="Decoded Payload" code={JSON.stringify(decodedJwt.payload, null, 2)} />
            </div>
          )}

          <div className="brutal-card p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-black text-sm">
                <KeyRound className="h-4 w-4" />
                <span>Sign New JWT (Web Crypto HMAC)</span>
              </div>
              <BrutalSelect value={jwtGenAlg} onChange={(e) => setJwtGenAlg(e.target.value as typeof jwtGenAlg)} className="w-28 py-1 text-xs">
                <option value="HS256">HS256</option>
                <option value="HS384">HS384</option>
                <option value="HS512">HS512</option>
              </BrutalSelect>
            </div>
            <textarea
              value={jwtGenPayload}
              onChange={(e) => setJwtGenPayload(e.target.value)}
              rows={5}
              spellCheck={false}
              className="brutal-textarea w-full font-mono text-xs"
            />
            <CodeOutput title="Signed JWT" code={jwtGenOutput} maxHeight="130px" />
          </div>
        </div>
      )}

      {activeTab === 'time' && (
        <div className="space-y-4">
          <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <div className="mono-label text-[var(--ink-3)]">Current Unix Timestamp (Seconds)</div>
              <div className="font-mono text-2xl font-black">{nowSec}</div>
            </div>
            <div className="flex gap-2">
              <CopyButton text={String(nowSec)} label="Copy Seconds" />
              <BrutalButton size="sm" variant="accent" onClick={() => setTsInput(String(nowSec))}>
                Use Now
              </BrutalButton>
            </div>
          </div>

          <div className="brutal-card p-3">
            <BrutalInput
              label="Unix Timestamp (s or ms) or Date String (ISO / RFC2822)"
              value={tsInput}
              onChange={(e) => setTsInput(e.target.value)}
              className="font-mono"
            />
          </div>

          {parsedTimestamp ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['Unix Seconds', String(parsedTimestamp.seconds)],
                ['Unix Milliseconds', String(parsedTimestamp.millis)],
                ['ISO 8601 (UTC)', parsedTimestamp.iso],
                ['UTC String', parsedTimestamp.utc],
                ['Local Time', parsedTimestamp.local],
              ].map(([k, v]) => (
                <div key={k} className="brutal-card flex items-center justify-between p-3">
                  <div>
                    <div className="mono-label text-[var(--ink-3)]">{k}</div>
                    <div className="mt-1 font-mono text-xs font-black">{v}</div>
                  </div>
                  <CopyButton text={v} />
                </div>
              ))}
            </div>
          ) : (
            <div className="brutal-card p-4 font-mono text-xs text-[var(--danger)]">Unrecognized timestamp or date format.</div>
          )}
        </div>
      )}

      {activeTab === 'cron' && (() => {
        const quartzInfo = detectQuartzCron(cronExpr);
        return (
          <div className="space-y-4">
            <div className="brutal-card p-3 space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[260px] flex-1">
                  <BrutalInput
                    label="5-Field Unix Cron Expression (min hour day month weekday)"
                    value={cronExpr}
                    onChange={(e) => setCronExpr(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <CopyButton text={cronExpr.trim()} label="Copy Cron" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['Every 5 min', '*/5 * * * *'],
                  ['Hourly', '0 * * * *'],
                  ['Daily 9:00', '0 9 * * *'],
                  ['Weekdays 9:00', '0 9 * * 1-5'],
                  ['1st of Month', '0 0 1 * *'],
                  ['Sunday 2:00', '0 2 * * 0'],
                ].map(([lbl, exp]) => (
                  <BrutalButton key={lbl} size="sm" onClick={() => setCronExpr(exp)}>
                    {lbl} ({exp})
                  </BrutalButton>
                ))}
              </div>
              {quartzInfo.isQuartz && quartzInfo.unixFiveField && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[color-mix(in_srgb,var(--accent)_35%,var(--line-mid))] bg-[var(--accent-soft)] px-3 py-2 text-xs">
                  <div className="text-[var(--ink)]">
                    <span className="font-bold">Quartz {quartzInfo.fieldsCount}-field syntax detected</span>{' '}
                    (leading seconds <code className="font-mono">{quartzInfo.secondsField}</code>
                    {quartzInfo.yearField ? `, trailing year ${quartzInfo.yearField}` : ''}). Standard Unix/Linux cron uses 5 fields without seconds.
                  </div>
                  <BrutalButton
                    size="sm"
                    variant="primary"
                    onClick={() => setCronExpr(quartzInfo.unixFiveField!)}
                  >
                    Convert to 5-field Unix cron
                  </BrutalButton>
                </div>
              )}
              <div className="font-mono text-xs text-[var(--ink-2)]">{cronResult.desc}</div>
            </div>
            <CodeOutput
              title="Next 8 Scheduled Runs (UTC)"
              code={cronResult.ok ? cronResult.runs.join('\n') : `// ${cronResult.desc}`}
              filename="cron-next-runs.txt"
            />
          </div>
        );
      })()}

      {activeTab === 'browser' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'ua', label: 'User-Agent Parser' },
                { id: 'browser', label: 'Browser Info' },
                { id: 'keyboard', label: 'Keyboard Tester' },
                { id: 'ascii', label: 'ASCII Table (0-127)' },
              ]}
              active={browserSub}
              onChange={(id) => setBrowserSub(id as typeof browserSub)}
            />
          </div>

          {browserSub === 'ua' && (
            <div className="space-y-4">
              <div className="brutal-card p-3">
                <BrutalInput label="User-Agent String" value={uaInput} onChange={(e) => setUaInput(e.target.value)} className="font-mono text-xs" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
                {[
                  ['Browser', parsedUa.browser],
                  ['OS', parsedUa.os],
                  ['Device', parsedUa.device],
                  ['Engine', parsedUa.engine],
                ].map(([k, v]) => (
                  <div key={k} className="brutal-card p-3">
                    <div className="mono-label text-[var(--ink-3)]">{k}</div>
                    <div className="mt-1 font-mono text-sm font-black">{v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {browserSub === 'browser' && (
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {[
                ['Language', navigator.language],
                ['Platform', navigator.platform || '—'],
                ['CPU Cores', String(navigator.hardwareConcurrency || '—')],
                ['Viewport', `${window.innerWidth} × ${window.innerHeight}`],
                ['Screen', `${window.screen.width} × ${window.screen.height} (${window.devicePixelRatio}x)`],
                ['Online', String(navigator.onLine)],
                ['Timezone', Intl.DateTimeFormat().resolvedOptions().timeZone],
                ['Cookies Enabled', String(navigator.cookieEnabled)],
              ].map(([k, v]) => (
                <div key={k} className="brutal-card p-3">
                  <div className="mono-label text-[var(--ink-3)]">{k}</div>
                  <div className="mt-1 font-mono text-sm font-black">{v}</div>
                </div>
              ))}
            </div>
          )}

          {browserSub === 'keyboard' && (
            <div className="brutal-card p-6 space-y-4 text-center">
              <div className="text-xs font-bold text-[var(--ink-2)]">Press any key on your keyboard to inspect event properties</div>
              <div className="mx-auto max-w-md rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-6">
                <div className="font-mono text-3xl font-black">{lastKey ? lastKey.key : '—'}</div>
                <div className="mt-2 font-mono text-xs text-[var(--ink-2)]">
                  code: {lastKey?.code ?? '—'} · which: {lastKey?.which ?? '—'} · mods: {lastKey?.mods ?? '—'}
                </div>
              </div>
              {keyHistory.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {keyHistory.map((k, i) => (
                    <span key={i} className="brutal-kbd">{k}</span>
                  ))}
                </div>
              )}
            </div>
          )}

          {browserSub === 'ascii' && (
            <div className="brutal-card overflow-hidden">
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-[var(--surface-2)]">
                    <tr>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">Dec</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">Hex</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">Oct</th>
                      <th className="border-b border-r border-[var(--ink)] px-3 py-1.5">Bin</th>
                      <th className="border-b border-[var(--ink)] px-3 py-1.5">Char</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 128 }, (_, i) => (
                      <tr key={i} className="border-b border-[var(--line-soft)]">
                        <td className="border-r border-[var(--line-soft)] px-3 py-1">{i}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-1">0x{i.toString(16).toUpperCase().padStart(2, '0')}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-1">{i.toString(8).padStart(3, '0')}</td>
                        <td className="border-r border-[var(--line-soft)] px-3 py-1">{i.toString(2).padStart(7, '0')}</td>
                        <td className="px-3 py-1 font-bold">
                          {i < 32 ? ASCII_CONTROL_NAMES[i] : i === 32 ? 'SPACE' : i === 127 ? 'DEL' : String.fromCharCode(i)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'git' && (
        <div className="space-y-4">
          <div className="brutal-card p-3">
            <BrutalTabs
              tabs={[
                { id: 'commands', label: 'Git Commands' },
                { id: 'gitignore', label: '.gitignore Generator' },
                { id: 'commit', label: 'Conventional Commit' },
                { id: 'branch', label: 'Branch Name' },
              ]}
              active={gitSub}
              onChange={(id) => setGitSub(id as typeof gitSub)}
            />
          </div>

          {gitSub === 'commands' && (
            <div className="space-y-3">
              <BrutalInput value={gitQuery} onChange={(e) => setGitQuery(e.target.value)} placeholder="Search git commands..." />
              <div className="grid gap-2.5 md:grid-cols-2">
                {GIT_COMMANDS.filter(
                  (c) =>
                    !gitQuery ||
                    c.cmd.toLowerCase().includes(gitQuery.toLowerCase()) ||
                    c.desc.toLowerCase().includes(gitQuery.toLowerCase())
                ).map((c) => (
                  <div key={c.cmd} className="brutal-card p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono-label text-[var(--ink-3)]">{c.cat}</span>
                      <CopyButton text={c.cmd} />
                    </div>
                    <div className="font-mono text-xs font-black">{c.cmd}</div>
                    <div className="text-xs text-[var(--ink-2)]">{c.desc}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {gitSub === 'gitignore' && (
            <div className="space-y-4">
              <div className="brutal-card flex flex-wrap gap-2 p-3">
                {Object.keys(GITIGNORE_TEMPLATES).map((name) => {
                  const active = selectedIg.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        setSelectedIg((prev) =>
                          prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
                        )
                      }
                      className={`rounded border-[var(--bw)] px-2.5 py-1 text-xs font-bold cursor-pointer ${
                        active ? 'border-[var(--ink)] bg-[var(--cat)] text-[#1f1e1a]' : 'border-[var(--line-mid)] bg-[var(--field)]'
                      }`}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
              <CodeOutput title=".gitignore" code={generatedGitignore} filename=".gitignore" />
            </div>
          )}

          {gitSub === 'commit' && (
            <div className="space-y-4">
              <div className="brutal-card grid gap-3 p-3 sm:grid-cols-4">
                <BrutalSelect label="Type" value={commitType} onChange={(e) => setCommitType(e.target.value)}>
                  {['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'chore', 'ci', 'build'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </BrutalSelect>
                <BrutalInput label="Scope (optional)" value={commitScope} onChange={(e) => setCommitScope(e.target.value)} className="font-mono" />
                <div className="sm:col-span-2">
                  <BrutalInput label="Description" value={commitDesc} onChange={(e) => setCommitDesc(e.target.value)} />
                </div>
                <div className="sm:col-span-4">
                  <BrutalToggle label="Breaking change (!)" checked={commitBreaking} onChange={setCommitBreaking} />
                </div>
              </div>
              <CodeOutput title="Commit Message" code={`git commit -m ${JSON.stringify(generatedCommit)}`} />
            </div>
          )}

          {gitSub === 'branch' && (
            <div className="space-y-4">
              <div className="brutal-card grid gap-3 p-3 sm:grid-cols-3">
                <BrutalSelect label="Prefix" value={branchPrefix} onChange={(e) => setBranchPrefix(e.target.value)}>
                  {['feat', 'fix', 'hotfix', 'chore', 'docs', 'refactor'].map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </BrutalSelect>
                <BrutalInput label="Ticket ID" value={branchTicket} onChange={(e) => setBranchTicket(e.target.value)} className="font-mono" />
                <BrutalInput label="Task Title" value={branchTitle} onChange={(e) => setBranchTitle(e.target.value)} />
              </div>
              <CodeOutput title="Branch Name" code={`git checkout -b ${generatedBranch}`} />
            </div>
          )}
        </div>
      )}

      {activeTab === 'semver' && (
        <div className="space-y-4">
          <div className="brutal-card p-3 space-y-3">
            <div className="mono-label text-[var(--ink-2)]">SemVer Parser & Comparator</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <BrutalInput label="Version A" value={semA} onChange={(e) => setSemA(e.target.value)} className="font-mono" />
              <BrutalInput label="Version B" value={semB} onChange={(e) => setSemB(e.target.value)} className="font-mono" />
            </div>
            {semverInfo.a && (
              <div className="grid gap-2 sm:grid-cols-4 font-mono text-xs">
                <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">
                  Parsed A: {semverInfo.a.major}.{semverInfo.a.minor}.{semverInfo.a.patch}
                  {semverInfo.a.prerelease.length ? `-${semverInfo.a.prerelease.join('.')}` : ''}
                </div>
                <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">Next Patch: {semverInfo.nextPatch}</div>
                <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">Next Minor: {semverInfo.nextMinor}</div>
                <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-2">Next Major: {semverInfo.nextMajor}</div>
              </div>
            )}
            {semverInfo.cmp !== null && (
              <div className="rounded border border-[var(--ink)] bg-[var(--cat-tint)] px-3 py-2 font-mono text-xs font-black">
                Comparison: {semA} {semverInfo.cmp === 0 ? '==' : semverInfo.cmp > 0 ? '>' : '<'} {semB}
              </div>
            )}
          </div>

          <div className="brutal-card p-3 space-y-3">
            <div className="mono-label text-[var(--ink-2)]">GitHub URL Parser</div>
            <BrutalInput value={ghUrl} onChange={(e) => setGhUrl(e.target.value)} className="font-mono text-xs" />
            {parsedGhUrl ? (
              <div className="grid gap-2 sm:grid-cols-2 font-mono text-xs">
                {[
                  ['Owner / Repo', `${parsedGhUrl.owner}/${parsedGhUrl.repo}`],
                  ['Branch / Ref', parsedGhUrl.ref],
                  ['File Path', parsedGhUrl.filePath || '—'],
                  ['HTTPS Clone', parsedGhUrl.httpsClone],
                  ['SSH Clone', parsedGhUrl.sshClone],
                  ['Raw URL', parsedGhUrl.rawUrl || '—'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 rounded border border-[var(--line-soft)] bg-[var(--field)] p-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-[var(--ink-3)]">{k}</div>
                      <div className="truncate font-bold">{v}</div>
                    </div>
                    {v !== '—' && <CopyButton text={v} />}
                  </div>
                ))}
              </div>
            ) : (
              <div className="font-mono text-xs text-[var(--danger)]">Enter a valid github.com repository or file URL.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DevRefGeneratorsEngine;
