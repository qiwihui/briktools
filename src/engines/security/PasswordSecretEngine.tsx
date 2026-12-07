import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  CopyButton,
  DownloadButton,
} from '../../components/ui';
import { fmtUi, useEngineUi } from '../../i18n/engineUi';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';

type PasswordMode =
  | 'password-generator'
  | 'passphrase-generator'
  | 'random-string'
  | 'secret-generator'
  | 'random-hex'
  | 'random-base64'
  | 'pin-generator';

const VALID_MODES: PasswordMode[] = [
  'password-generator',
  'passphrase-generator',
  'random-string',
  'secret-generator',
  'random-hex',
  'random-base64',
  'pin-generator',
];

const MODE_TABS: { id: PasswordMode; label: string }[] = [
  { id: 'password-generator', label: 'Password' },
  { id: 'passphrase-generator', label: 'Passphrase' },
  { id: 'random-string', label: 'Random String' },
  { id: 'secret-generator', label: 'Secret / API Key' },
  { id: 'random-hex', label: 'Hex' },
  { id: 'random-base64', label: 'Base64' },
  { id: 'pin-generator', label: 'PIN' },
];

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const DEFAULT_SYMBOLS = '!@#$%^&*()-_=+[]{};:,.<>?/';
const AMBIGUOUS = new Set(['0', 'O', '1', 'l', 'I']);

// 576 distinct common English words (Diceware-style embedded local wordlist, zero network)
const RAW_WORDLIST = [
  'acid', 'acorn', 'acre', 'actor', 'adapt', 'adobe', 'agent', 'agile', 'aging', 'agony',
  'ahead', 'aisle', 'alarm', 'album', 'alert', 'algae', 'alias', 'alibi', 'alien', 'align',
  'alley', 'alloy', 'almond', 'alpha', 'alpine', 'amber', 'amend', 'amino', 'ample', 'angel',
  'anger', 'angle', 'ankle', 'annex', 'anvil', 'apart', 'apple', 'apron', 'arbor', 'arena',
  'argue', 'arise', 'armor', 'aroma', 'array', 'arrow', 'arson', 'atlas', 'attic', 'audio',
  'audit', 'auger', 'aunt', 'aura', 'avoid', 'awake', 'award', 'aware', 'awful', 'axiom',
  'axis', 'bacon', 'badge', 'badger', 'bagel', 'baker', 'balm', 'bamboo', 'banjo', 'barge',
  'bark', 'baron', 'basal', 'basic', 'basil', 'basin', 'basis', 'batch', 'baton', 'beach',
  'beacon', 'beak', 'beard', 'beast', 'beech', 'beef', 'begin', 'being', 'belay', 'belly',
  'below', 'bench', 'berry', 'bevel', 'bible', 'bicep', 'birch', 'bird', 'birth', 'bison',
  'blade', 'blame', 'bland', 'blank', 'blast', 'blaze', 'bleak', 'blend', 'bless', 'blimp',
  'blind', 'blink', 'bliss', 'block', 'blond', 'bloom', 'blown', 'bluff', 'blunt', 'blurb',
  'blurt', 'blush', 'board', 'boast', 'boat', 'bogey', 'boil', 'bolt', 'bonus', 'booth',
  'boots', 'borax', 'botch', 'bound', 'bowel', 'boxer', 'brace', 'braid', 'brain', 'brake',
  'brand', 'brass', 'brave', 'bravo', 'brawl', 'bread', 'break', 'breed', 'briar', 'bribe',
  'brick', 'bride', 'brief', 'brine', 'bring', 'brink', 'brisk', 'broad', 'broil', 'broke',
  'brood', 'brook', 'broom', 'broth', 'brown', 'brush', 'brute', 'buddy', 'budge', 'buggy',
  'bugle', 'build', 'built', 'bulge', 'bulky', 'bully', 'bunch', 'bunny', 'buoy', 'burly',
  'burn', 'burst', 'buyer', 'cabin', 'cable', 'cache', 'cadet', 'cage', 'cake', 'calico',
  'calm', 'camel', 'cameo', 'camp', 'canal', 'candy', 'canoe', 'canon', 'canyon', 'cape',
  'caper', 'carat', 'cargo', 'carol', 'carry', 'carve', 'cast', 'catch', 'cater', 'caulk',
  'cause', 'cave', 'cease', 'cedar', 'cello', 'chafe', 'chain', 'chair', 'chalk', 'champ',
  'chant', 'chaos', 'charm', 'chart', 'chase', 'cheap', 'cheat', 'check', 'cheek', 'cheer',
  'chess', 'chest', 'chick', 'chief', 'child', 'chili', 'chill', 'chime', 'chimp', 'china',
  'chirp', 'chive', 'choir', 'choke', 'chord', 'chore', 'chose', 'chuck', 'chump', 'chunk',
  'churn', 'chute', 'cider', 'cigar', 'cinch', 'circa', 'civic', 'civil', 'claim', 'clamp',
  'clang', 'clank', 'clash', 'clasp', 'class', 'clean', 'clear', 'cleat', 'cleft', 'clerk',
  'click', 'cliff', 'climb', 'cling', 'clink', 'cloak', 'clock', 'clone', 'close', 'cloth',
  'cloud', 'clout', 'clove', 'clown', 'clubs', 'cluck', 'clump', 'clung', 'coach', 'coast',
  'cobra', 'cocoa', 'codec', 'coil', 'coin', 'coke', 'colon', 'color', 'comet', 'comic',
  'comma', 'conch', 'condo', 'cone', 'coral', 'cord', 'cork', 'corn', 'corps', 'couch',
  'cough', 'could', 'count', 'coupe', 'court', 'cover', 'covet', 'cower', 'coyly', 'crack',
  'craft', 'cramp', 'crane', 'crank', 'crash', 'crass', 'crate', 'crave', 'crawl', 'craze',
  'crazy', 'creak', 'cream', 'credo', 'creed', 'creek', 'creep', 'creme', 'crepe', 'crest',
  'crick', 'cried', 'crime', 'crimp', 'crisp', 'croak', 'crock', 'croft', 'crone', 'crony',
  'crook', 'cross', 'croup', 'crowd', 'crown', 'crude', 'cruel', 'crumb', 'crush', 'crust',
  'crypt', 'cubic', 'cumin', 'cupid', 'curio', 'curly', 'curry', 'curse', 'curve', 'curvy',
  'cycle', 'cynic', 'daddy', 'daily', 'dairy', 'daisy', 'dance', 'dandy', 'darts', 'datum',
  'daunt', 'dealt', 'death', 'debar', 'debit', 'debug', 'debut', 'decaf', 'decal', 'decay',
  'decor', 'decoy', 'decry', 'defer', 'deign', 'deity', 'delay', 'delta', 'delve', 'demon',
  'demur', 'denim', 'dense', 'depot', 'depth', 'derby', 'desk', 'deter', 'detox', 'deuce',
  'devil', 'diary', 'dicey', 'digit', 'dilly', 'dimly', 'diner', 'dingo', 'dingy', 'diode',
  'dirge', 'dirty', 'disco', 'ditch', 'ditto', 'ditty', 'diver', 'dizzy', 'dodge', 'dodgy',
  'dogma', 'doing', 'dolly', 'donor', 'donut', 'dopey', 'doubt', 'dough', 'douse', 'dowdy',
  'dowel', 'downy', 'dowry', 'dozen', 'draft', 'drain', 'drake', 'drama', 'drank', 'drape',
  'drawl', 'drawn', 'dread', 'dream', 'dress', 'dried', 'drier', 'drift', 'drill', 'drink',
  'drive', 'droit', 'droll', 'drone', 'drool', 'droop', 'dross', 'drove', 'drown', 'druid',
  'drunk', 'dryer', 'dryly', 'duchy', 'ducky', 'dummy', 'dumpy', 'dunce', 'dusky', 'dusty',
  'dutch', 'duvet', 'dwarf', 'dwell', 'dwelt', 'dying', 'eager', 'eagle', 'early', 'earth',
  'easel', 'eaten', 'eater', 'ebony', 'eclat', 'edict', 'edify', 'eerie', 'egret', 'eight',
  'eject', 'eking', 'elate', 'elbow', 'elder', 'elect', 'elegy', 'elfin', 'elide', 'elite',
  'elope', 'elude', 'email', 'embed', 'ember', 'emcee', 'empty', 'enact', 'endow', 'enema',
  'enemy', 'enjoy', 'ennui', 'ensue', 'enter', 'entry', 'envoy', 'epoch', 'epoxy', 'equal',
  'equip', 'erase', 'erect', 'erode', 'error', 'erupt', 'essay', 'ester', 'ether', 'ethic',
  'ethos', 'etude', 'evade', 'event', 'every', 'evict', 'evoke', 'exact', 'exalt', 'excel',
  'exert', 'exile', 'exist', 'expel', 'extol', 'extra', 'exult', 'eying', 'fable', 'facet',
  'faint', 'fairy', 'faith', 'false', 'fancy', 'fanny', 'farce', 'fatal', 'fatty', 'fault',
  'fauna', 'favor', 'feast', 'fecal', 'feign', 'fella', 'felon', 'femme', 'femur', 'fence',
  'feral', 'ferry', 'fetal', 'fetch', 'fetid', 'fetus', 'fever', 'fewer', 'fiber', 'ficus',
  'field', 'fiend', 'fiery', 'fifth', 'fifty', 'fight', 'filer', 'filet', 'filly', 'filmy',
  'filth', 'final', 'finch', 'finer', 'first', 'fishy', 'fixer', 'fizzy', 'fjord', 'flack',
];

const WORDLIST: readonly string[] = Array.from(new Set(RAW_WORDLIST));

/**
 * Cryptographically uniform integer in [0, maxExclusive) using rejection sampling.
 */
function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error('maxExclusive must be a positive integer');
  }
  if (maxExclusive === 1) return 0;
  const range = 0x100000000; // 2^32
  const limit = range - (range % maxExclusive);
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % maxExclusive;
    }
  }
}

function secureRandomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  return buf;
}

function shuffleSecure<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function pickRandomChar(charset: string): string {
  return charset[secureRandomInt(charset.length)];
}

function bytesToHex(bytes: Uint8Array, uppercase = false, colonSeparated = false): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const h = bytes[i].toString(16).padStart(2, '0');
    parts.push(uppercase ? h.toUpperCase() : h);
  }
  return parts.join(colonSeparated ? ':' : '');
}

function bytesToBase64(bytes: Uint8Array, urlSafe = false, unpadded = false): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  let b64 = btoa(binary);
  if (urlSafe) {
    b64 = b64.replace(/\+/g, '-').replace(/\//g, '_');
  }
  if (unpadded || urlSafe) {
    b64 = b64.replace(/=+$/, '');
  }
  return b64;
}

function generateUuidV4(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = secureRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function resolveMode(tool: ToolEngineProps['tool']): PasswordMode {
  const raw = (tool.preset?.mode as string | undefined) ?? tool.slug;
  if (VALID_MODES.includes(raw as PasswordMode)) {
    return raw as PasswordMode;
  }
  return 'password-generator';
}

interface StrengthInfo {
  label: string;
  percent: number;
  barColor: string;
  badgeCls: string;
}

function assessEntropy(bits: number, ui: ReturnType<typeof useEngineUi>): StrengthInfo {
  if (bits < 36) {
    return {
      label: ui.pwStrengthWeak,
      percent: Math.max(12, Math.round((bits / 128) * 100)),
      barColor: 'bg-[var(--danger)]',
      badgeCls: 'bg-[var(--danger)] text-white',
    };
  }
  if (bits < 60) {
    return {
      label: ui.pwStrengthFair,
      percent: Math.round((bits / 128) * 100),
      barColor: 'bg-[var(--warning)]',
      badgeCls: 'bg-[var(--yellow)] text-[#1c1b18]',
    };
  }
  if (bits < 80) {
    return {
      label: ui.pwStrengthStrong,
      percent: Math.round((bits / 128) * 100),
      barColor: 'bg-[var(--success)]',
      badgeCls: 'bg-[var(--mint)] text-[#15241c]',
    };
  }
  return {
    label: ui.pwStrengthVeryStrong,
    percent: Math.min(100, Math.round((bits / 128) * 100)),
    barColor: 'bg-[var(--success)]',
    badgeCls: 'bg-[var(--acid)] text-[#1c1b18]',
  };
}

function dedupeChars(str: string): string {
  return Array.from(new Set(Array.from(str))).join('');
}

const PasswordSecretEngine: React.FC<ToolEngineProps> = ({
  tool,
  onStatusChange,
  onRegisterActions,
}) => {
  const { showToast } = useApp();
  const ui = useEngineUi();
  const initialMode = useMemo(() => resolveMode(tool), [tool]);
  const [mode, setMode] = useState<PasswordMode>(initialMode);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  useEffect(() => {
    setMode(resolveMode(tool));
  }, [tool]);

  // Password Generator state
  const [pwLength, setPwLength] = useState(16);
  const [pwUpper, setPwUpper] = useState(true);
  const [pwLower, setPwLower] = useState(true);
  const [pwDigits, setPwDigits] = useState(true);
  const [pwSymbols, setPwSymbols] = useState(true);
  const [pwExcludeAmbiguous, setPwExcludeAmbiguous] = useState(false);
  const [pwCustomSymbols, setPwCustomSymbols] = useState(DEFAULT_SYMBOLS);
  const [pwCount, setPwCount] = useState(5);

  // Passphrase Generator state
  const [ppWordCount, setPpWordCount] = useState(5);
  const [ppSeparator, setPpSeparator] = useState<string>('-');
  const [ppCapitalize, setPpCapitalize] = useState(true);
  const [ppAppendNumber, setPpAppendNumber] = useState(true);
  const [ppCount, setPpCount] = useState(5);

  // Random String state
  const [rsPreset, setRsPreset] = useState<'alphanumeric' | 'alpha' | 'lower' | 'upper' | 'urlsafe' | 'custom'>('alphanumeric');
  const [rsCustomCharset, setRsCustomCharset] = useState('ABCDEF0123456789');
  const [rsLength, setRsLength] = useState(24);
  const [rsCount, setRsCount] = useState(5);

  // Secret Generator state
  const [secBits, setSecBits] = useState<128 | 256 | 512>(256);
  const [secFormat, setSecFormat] = useState<'hex' | 'base64' | 'base64url' | 'uuid'>('base64url');
  const [secPrefix, setSecPrefix] = useState('sk_live_');
  const [secCount, setSecCount] = useState(3);

  // Random Hex state
  const [hexBytes, setHexBytes] = useState(32);
  const [hexUppercase, setHexUppercase] = useState(false);
  const [hexPrefix, setHexPrefix] = useState(false);
  const [hexColon, setHexColon] = useState(false);
  const [hexCount, setHexCount] = useState(5);

  // Random Base64 state
  const [b64Bytes, setB64Bytes] = useState(32);
  const [b64UrlSafe, setB64UrlSafe] = useState(false);
  const [b64Count, setB64Count] = useState(5);

  // PIN Generator state
  const [pinLength, setPinLength] = useState(6);
  const [pinAvoidSeqRepeat, setPinAvoidSeqRepeat] = useState(true);
  const [pinCount, setPinCount] = useState(6);

  const [results, setResults] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);

  const pwPools = useMemo(() => {
    const filter = (chars: string) =>
      pwExcludeAmbiguous
        ? Array.from(chars).filter((c) => !AMBIGUOUS.has(c)).join('')
        : chars;

    const pools: string[] = [];
    if (pwUpper) {
      const s = filter(UPPER);
      if (s.length) pools.push(s);
    }
    if (pwLower) {
      const s = filter(LOWER);
      if (s.length) pools.push(s);
    }
    if (pwDigits) {
      const s = filter(DIGITS);
      if (s.length) pools.push(s);
    }
    if (pwSymbols) {
      const s = dedupeChars(filter(pwCustomSymbols));
      if (s.length) pools.push(s);
    }
    const combined = dedupeChars(pools.join(''));
    return { pools, combined };
  }, [pwUpper, pwLower, pwDigits, pwSymbols, pwExcludeAmbiguous, pwCustomSymbols]);

  const rsCharset = useMemo(() => {
    switch (rsPreset) {
      case 'alphanumeric':
        return UPPER + LOWER + DIGITS;
      case 'alpha':
        return UPPER + LOWER;
      case 'lower':
        return LOWER;
      case 'upper':
        return UPPER;
      case 'urlsafe':
        return UPPER + LOWER + DIGITS + '-_';
      case 'custom':
        return dedupeChars(rsCustomCharset);
    }
  }, [rsPreset, rsCustomCharset]);

  const entropyBits = useMemo(() => {
    switch (mode) {
      case 'password-generator':
        return pwPools.combined.length > 0 ? pwLength * Math.log2(pwPools.combined.length) : 0;
      case 'passphrase-generator':
        return ppWordCount * Math.log2(WORDLIST.length) + (ppAppendNumber ? Math.log2(100) : 0);
      case 'random-string':
        return rsCharset.length > 0 ? rsLength * Math.log2(rsCharset.length) : 0;
      case 'secret-generator':
        return secFormat === 'uuid' ? 122 : secBits;
      case 'random-hex':
        return hexBytes * 8;
      case 'random-base64':
        return b64Bytes * 8;
      case 'pin-generator': {
        if (!pinAvoidSeqRepeat) return pinLength * Math.log2(10);
        // First digit: 10 choices; each subsequent digit avoids prev and +/-1 (~7.2 choices on average)
        return Math.log2(10) + Math.max(0, pinLength - 1) * Math.log2(7.2);
      }
    }
  }, [
    mode,
    pwPools.combined.length,
    pwLength,
    ppWordCount,
    ppAppendNumber,
    rsCharset.length,
    rsLength,
    secFormat,
    secBits,
    hexBytes,
    b64Bytes,
    pinAvoidSeqRepeat,
    pinLength,
  ]);

  const generate = useCallback(() => {
    setValidationError(null);
    setCopiedIndex(null);

    if (mode === 'password-generator') {
      if (pwPools.combined.length === 0) {
        setResults([]);
        setValidationError(ui.pwCharsetError);
        return;
      }
      const list: string[] = [];
      for (let c = 0; c < pwCount; c++) {
        const chars: string[] = [];
        if (pwLength >= pwPools.pools.length) {
          for (const pool of pwPools.pools) {
            chars.push(pickRandomChar(pool));
          }
        }
        while (chars.length < pwLength) {
          chars.push(pickRandomChar(pwPools.combined));
        }
        list.push(shuffleSecure(chars).join(''));
      }
      setResults(list);
      return;
    }

    if (mode === 'passphrase-generator') {
      const list: string[] = [];
      for (let c = 0; c < ppCount; c++) {
        const words: string[] = [];
        for (let i = 0; i < ppWordCount; i++) {
          let w = WORDLIST[secureRandomInt(WORDLIST.length)];
          if (ppCapitalize) {
            w = w.charAt(0).toUpperCase() + w.slice(1);
          }
          words.push(w);
        }
        let phrase = words.join(ppSeparator);
        if (ppAppendNumber) {
          const num = secureRandomInt(100).toString().padStart(2, '0');
          phrase += ppSeparator + num;
        }
        list.push(phrase);
      }
      setResults(list);
      return;
    }

    if (mode === 'random-string') {
      if (rsCharset.length === 0) {
        setResults([]);
        setValidationError('Custom character set cannot be empty.');
        return;
      }
      const list: string[] = [];
      for (let c = 0; c < rsCount; c++) {
        let out = '';
        for (let i = 0; i < rsLength; i++) {
          out += pickRandomChar(rsCharset);
        }
        list.push(out);
      }
      setResults(list);
      return;
    }

    if (mode === 'secret-generator') {
      const byteLen = secBits / 8;
      const list: string[] = [];
      for (let c = 0; c < secCount; c++) {
        let body = '';
        if (secFormat === 'uuid') {
          body = generateUuidV4();
        } else {
          const bytes = secureRandomBytes(byteLen);
          if (secFormat === 'hex') body = bytesToHex(bytes);
          else if (secFormat === 'base64') body = bytesToBase64(bytes, false, false);
          else body = bytesToBase64(bytes, true, true);
        }
        list.push(`${secPrefix}${body}`);
      }
      setResults(list);
      return;
    }

    if (mode === 'random-hex') {
      const list: string[] = [];
      for (let c = 0; c < hexCount; c++) {
        const bytes = secureRandomBytes(hexBytes);
        const body = bytesToHex(bytes, hexUppercase, hexColon);
        list.push(hexPrefix ? `0x${body}` : body);
      }
      setResults(list);
      return;
    }

    if (mode === 'random-base64') {
      const list: string[] = [];
      for (let c = 0; c < b64Count; c++) {
        const bytes = secureRandomBytes(b64Bytes);
        list.push(bytesToBase64(bytes, b64UrlSafe, b64UrlSafe));
      }
      setResults(list);
      return;
    }

    if (mode === 'pin-generator') {
      const list: string[] = [];
      for (let c = 0; c < pinCount; c++) {
        const digits: number[] = [];
        for (let i = 0; i < pinLength; i++) {
          if (!pinAvoidSeqRepeat || i === 0) {
            digits.push(secureRandomInt(10));
          } else {
            const prev = digits[i - 1];
            const allowed: number[] = [];
            for (let d = 0; d < 10; d++) {
              if (d !== prev && Math.abs(d - prev) !== 1) {
                allowed.push(d);
              }
            }
            digits.push(allowed[secureRandomInt(allowed.length)]);
          }
        }
        list.push(digits.join(''));
      }
      setResults(list);
    }
  }, [
    mode,
    pwPools,
    pwCount,
    pwLength,
    ppCount,
    ppWordCount,
    ppCapitalize,
    ppSeparator,
    ppAppendNumber,
    rsCharset,
    rsCount,
    rsLength,
    secBits,
    secCount,
    secFormat,
    secPrefix,
    hexCount,
    hexBytes,
    hexUppercase,
    hexColon,
    hexPrefix,
    b64Count,
    b64Bytes,
    b64UrlSafe,
    pinCount,
    pinLength,
    pinAvoidSeqRepeat,
    ui.pwCharsetError,
  ]);

  useEffect(() => {
    generate();
  }, [generate]);

  const strength = useMemo(() => assessEntropy(entropyBits, ui), [entropyBits, ui]);

  useEffect(() => {
    const bitsRounded = Math.round(entropyBits * 10) / 10;
    onStatusChange?.(`${results.length} · ${bitsRounded} bits (${strength.label}) · CSPRNG`);
  }, [results.length, entropyBits, strength.label, onStatusChange]);

  useEffect(() => {
    if (!onRegisterActions) return;
    onRegisterActions(
      <BrutalButton type="button" size="sm" variant="accent" onClick={generate}>
        <RefreshCw className="h-3.5 w-3.5" />
        <span>{ui.regenerate}</span>
      </BrutalButton>
    );
    return () => onRegisterActions(null);
  }, [onRegisterActions, generate, ui.regenerate]);

  const copySingle = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(idx);
      showToast('Copied to clipboard');
      window.setTimeout(() => {
        setCopiedIndex((cur) => (cur === idx ? null : cur));
      }, 1400);
    } catch {
      showToast('Copy failed');
    }
  };

  const allText = results.join('\n');
  const localizedTabs: { id: PasswordMode; label: string }[] = [
    { id: 'password-generator', label: ui.pwTabPassword },
    { id: 'passphrase-generator', label: ui.pwTabPassphrase },
    { id: 'random-string', label: ui.pwTabRandomString },
    { id: 'secret-generator', label: ui.pwTabSecret },
    { id: 'random-hex', label: ui.pwTabHex },
    { id: 'random-base64', label: ui.pwTabBase64 },
    { id: 'pin-generator', label: ui.pwTabPin },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BrutalTabs
          tabs={localizedTabs.length ? localizedTabs : MODE_TABS}
          active={mode}
          onChange={(id) => setMode(id as PasswordMode)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Controls Panel */}
        <BrutalCard className="space-y-4 p-4 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-[var(--line-soft)] pb-2.5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--ink)]" />
              <span className="mono-label text-[var(--ink)]">{ui.pwSettings}</span>
            </div>
            <span className="rounded border border-[var(--ink)] bg-[var(--cat-tint)] px-2 py-0.5 font-mono text-[10px] font-bold">
              crypto.getRandomValues
            </span>
          </div>

          {mode === 'password-generator' && (
            <div className="space-y-4">
              <BrutalSlider
                label={ui.pwLength}
                value={pwLength}
                min={4}
                max={128}
                defaultValue={16}
                unit=" chars"
                onChange={setPwLength}
              />
              <div className="flex flex-wrap gap-1.5">
                {[12, 16, 24, 32, 64].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPwLength(preset)}
                    className={`rounded border-[1.5px] px-2 py-0.5 font-mono text-xs font-bold cursor-pointer ${
                      pwLength === preset
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)]'
                        : 'border-[var(--line-mid)] bg-[var(--field)] hover:border-[var(--ink)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-3">
                <BrutalToggle label={ui.pwUppercase} checked={pwUpper} onChange={setPwUpper} />
                <BrutalToggle label={ui.pwLowercase} checked={pwLower} onChange={setPwLower} />
                <BrutalToggle label={ui.pwDigits} checked={pwDigits} onChange={setPwDigits} />
                <BrutalToggle label={ui.pwSymbols} checked={pwSymbols} onChange={setPwSymbols} />
                <BrutalToggle
                  label={ui.pwExcludeAmbiguous}
                  description={ui.pwExcludeAmbiguousDesc}
                  checked={pwExcludeAmbiguous}
                  onChange={setPwExcludeAmbiguous}
                />
              </div>

              {pwSymbols && (
                <BrutalInput
                  label={ui.pwSymbolSet}
                  value={pwCustomSymbols}
                  onChange={(e) => setPwCustomSymbols(e.target.value)}
                  className="font-mono text-xs"
                />
              )}

              <BrutalSlider
                label={ui.pwBatchCount}
                value={pwCount}
                min={1}
                max={20}
                defaultValue={5}
                onChange={setPwCount}
              />
            </div>
          )}

          {mode === 'passphrase-generator' && (
            <div className="space-y-4">
              <BrutalSlider
                label={ui.pwWordCount}
                value={ppWordCount}
                min={3}
                max={12}
                defaultValue={5}
                unit=" words"
                onChange={setPpWordCount}
              />
              <BrutalSelect
                label={ui.pwWordSeparator}
                value={ppSeparator}
                onChange={(e) => setPpSeparator(e.target.value)}
              >
                <option value="-">Hyphen (-)</option>
                <option value="_">Underscore (_)</option>
                <option value=".">Dot (.)</option>
                <option value=" ">Space ( )</option>
                <option value="">None</option>
              </BrutalSelect>
              <BrutalToggle
                label={ui.pwCapitalize}
                checked={ppCapitalize}
                onChange={setPpCapitalize}
              />
              <BrutalToggle
                label={ui.pwAppendNumber}
                description="+6.6 bits"
                checked={ppAppendNumber}
                onChange={setPpAppendNumber}
              />
              <BrutalSlider
                label={ui.pwBatchCount}
                value={ppCount}
                min={1}
                max={20}
                defaultValue={5}
                onChange={setPpCount}
              />
              <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] px-3 py-2 text-xs text-[var(--ink-2)]">
                Wordlist: <span className="font-mono font-bold text-[var(--ink)]">{WORDLIST.length}</span>
              </div>
            </div>
          )}

          {mode === 'random-string' && (
            <div className="space-y-4">
              <BrutalSelect
                label={ui.pwCharsetPreset}
                value={rsPreset}
                onChange={(e) => setRsPreset(e.target.value as typeof rsPreset)}
              >
                <option value="alphanumeric">Alphanumeric (A-Z, a-z, 0-9)</option>
                <option value="alpha">Alphabetic (A-Z, a-z)</option>
                <option value="lower">Lowercase (a-z)</option>
                <option value="upper">Uppercase (A-Z)</option>
                <option value="urlsafe">URL-Safe (A-Z, a-z, 0-9, -_)</option>
                <option value="custom">Custom</option>
              </BrutalSelect>

              {rsPreset === 'custom' && (
                <BrutalInput
                  label={ui.pwCharsetPreset}
                  value={rsCustomCharset}
                  onChange={(e) => setRsCustomCharset(e.target.value)}
                  placeholder="Enter allowed characters"
                  className="font-mono text-xs"
                />
              )}

              <BrutalSlider
                label={ui.pwLength}
                value={rsLength}
                min={1}
                max={256}
                defaultValue={24}
                unit=" chars"
                onChange={setRsLength}
              />
              <BrutalSlider
                label={ui.pwBatchCount}
                value={rsCount}
                min={1}
                max={25}
                defaultValue={5}
                onChange={setRsCount}
              />
            </div>
          )}

          {mode === 'secret-generator' && (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 text-xs font-bold text-[var(--ink-2)]">{ui.pwBitStrength}</div>
                <div className="grid grid-cols-3 gap-2">
                  {([128, 256, 512] as const).map((bits) => (
                    <button
                      key={bits}
                      type="button"
                      disabled={secFormat === 'uuid'}
                      onClick={() => setSecBits(bits)}
                      className={`rounded-[var(--r)] border-[var(--bw)] py-1.5 font-mono text-xs font-bold cursor-pointer disabled:opacity-40 ${
                        secBits === bits && secFormat !== 'uuid'
                          ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] shadow-[var(--sh-sm)]'
                          : 'border-[var(--line-mid)] bg-[var(--field)] hover:border-[var(--ink)]'
                      }`}
                    >
                      {bits}-bit
                    </button>
                  ))}
                </div>
              </div>

              <BrutalSelect
                label={ui.pwEncodingFormat}
                value={secFormat}
                onChange={(e) => setSecFormat(e.target.value as typeof secFormat)}
              >
                <option value="base64url">Base64URL (unpadded, URL/JWT safe)</option>
                <option value="base64">Base64 (standard)</option>
                <option value="hex">Hexadecimal</option>
                <option value="uuid">UUID v4 (122-bit random)</option>
              </BrutalSelect>

              <div className="space-y-2">
                <BrutalInput
                  label={ui.pwOptionalPrefix}
                  value={secPrefix}
                  onChange={(e) => setSecPrefix(e.target.value)}
                  placeholder="e.g. sk_live_, whsec_"
                  className="font-mono text-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  {['', 'sk_live_', 'sk_test_', 'whsec_', 'jwt_', 'api_'].map((p) => (
                    <button
                      key={p || 'none'}
                      type="button"
                      onClick={() => setSecPrefix(p)}
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold cursor-pointer ${
                        secPrefix === p
                          ? 'border-[var(--ink)] bg-[var(--cat)] text-[#1c1b18]'
                          : 'border-[var(--line-mid)] bg-[var(--field)] hover:border-[var(--ink)]'
                      }`}
                    >
                      {p || '—'}
                    </button>
                  ))}
                </div>
              </div>

              <BrutalSlider
                label={ui.pwBatchCount}
                value={secCount}
                min={1}
                max={20}
                defaultValue={3}
                onChange={setSecCount}
              />
            </div>
          )}

          {mode === 'random-hex' && (
            <div className="space-y-4">
              <BrutalSlider
                label={ui.pwLength}
                value={hexBytes}
                min={4}
                max={128}
                defaultValue={32}
                unit=" bytes"
                onChange={setHexBytes}
              />
              <BrutalToggle label={ui.pwUppercase} checked={hexUppercase} onChange={setHexUppercase} />
              <BrutalToggle label="0x Prefix" checked={hexPrefix} onChange={setHexPrefix} />
              <BrutalToggle label="Colon-separated (aa:bb:cc)" checked={hexColon} onChange={setHexColon} />
              <BrutalSlider
                label={ui.pwBatchCount}
                value={hexCount}
                min={1}
                max={20}
                defaultValue={5}
                onChange={setHexCount}
              />
            </div>
          )}

          {mode === 'random-base64' && (
            <div className="space-y-4">
              <BrutalSlider
                label={ui.pwLength}
                value={b64Bytes}
                min={4}
                max={128}
                defaultValue={32}
                unit=" bytes"
                onChange={setB64Bytes}
              />
              <BrutalToggle
                label="Base64URL (URL-safe, unpadded)"
                description="+/ → -_"
                checked={b64UrlSafe}
                onChange={setB64UrlSafe}
              />
              <BrutalSlider
                label={ui.pwBatchCount}
                value={b64Count}
                min={1}
                max={20}
                defaultValue={5}
                onChange={setB64Count}
              />
            </div>
          )}

          {mode === 'pin-generator' && (
            <div className="space-y-4">
              <BrutalSlider
                label={ui.pwLength}
                value={pinLength}
                min={4}
                max={12}
                defaultValue={6}
                unit=" digits"
                onChange={setPinLength}
              />
              <BrutalToggle
                label="Avoid repeating & sequential digits"
                description="11 / 12 / 43"
                checked={pinAvoidSeqRepeat}
                onChange={setPinAvoidSeqRepeat}
              />
              <BrutalSlider
                label={ui.pwBatchCount}
                value={pinCount}
                min={1}
                max={20}
                defaultValue={6}
                onChange={setPinCount}
              />
            </div>
          )}

          <BrutalButton type="button" variant="primary" className="w-full" onClick={generate}>
            <Sparkles className="h-4 w-4" />
            <span>{ui.pwGenerateNew}</span>
          </BrutalButton>
        </BrutalCard>

        {/* Results Panel */}
        <div className="space-y-4 lg:col-span-7">
          {/* Entropy Meter Card */}
          <BrutalCard className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--ink)]" />
                <span className="mono-label text-[var(--ink-2)]">{ui.pwEntropyStrength}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-black text-[var(--ink)]">
                  {entropyBits.toFixed(1)} bits
                </span>
                <span
                  className={`rounded border border-[var(--ink)] px-2 py-0.5 font-mono text-[11px] font-bold ${strength.badgeCls}`}
                >
                  {strength.label}
                </span>
              </div>
            </div>
            <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--surface-2)]">
              <div
                className={`h-full transition-all duration-200 ${strength.barColor}`}
                style={{ width: `${strength.percent}%` }}
              />
            </div>
          </BrutalCard>

          {/* Generated List Card */}
          <BrutalCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-4 py-2.5">
              <span className="mono-label text-[var(--ink-2)]">
                {fmtUi(ui.pwGeneratedOutput, { count: results.length })}
              </span>
              <div className="flex items-center gap-2">
                <CopyButton text={allText} label={ui.copyAll} />
                <DownloadButton
                  filename={`${mode}.txt`}
                  label={ui.pwSaveTxt}
                  variant="default"
                  disabled={!results.length}
                  getBlob={() => new Blob([allText], { type: 'text/plain;charset=utf-8' })}
                />
              </div>
            </div>

            {validationError ? (
              <div className="p-6 text-center text-sm font-bold text-[var(--danger)]">
                {validationError}
              </div>
            ) : (
              <div className="divide-y divide-[var(--line-soft)]">
                {results.map((item, idx) => (
                  <div
                    key={`${idx}-${item}`}
                    className="flex items-center justify-between gap-3 bg-[var(--field)] px-4 py-2.5 transition-colors hover:bg-[var(--surface)]"
                  >
                    <button
                      type="button"
                      onClick={() => void copySingle(item, idx)}
                      title={ui.copy}
                      className="min-w-0 flex-1 text-left font-mono text-sm font-semibold break-all text-[var(--ink)] cursor-pointer"
                    >
                      {item}
                    </button>
                    <BrutalButton
                      type="button"
                      size="sm"
                      onClick={() => void copySingle(item, idx)}
                      className="shrink-0"
                    >
                      {copiedIndex === idx ? (
                        <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedIndex === idx ? ui.copied : ui.copy}</span>
                    </BrutalButton>
                  </div>
                ))}
              </div>
            )}
          </BrutalCard>
        </div>
      </div>
    </div>
  );
};

export default PasswordSecretEngine;
