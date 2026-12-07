import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  FileKey2,
  Fingerprint,
  Hash,
  Key,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  CopyButton,
  DownloadButton,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { fmtUi, useEngineUi } from '../../i18n/engineUi';
import { formatBytes } from '../../store/fileDetector';
import type { ToolEngineProps } from '../../types/tool';

type CryptoMode =
  | 'hash-generator'
  | 'file-hash'
  | 'encrypt-text'
  | 'decrypt-text'
  | 'encrypt-file'
  | 'decrypt-file'
  | 'totp-generator'
  | 'key-pair-generator'
  | 'ssh-key-generator'
  | 'rsa-key-generator';

const VALID_MODES: CryptoMode[] = [
  'hash-generator',
  'file-hash',
  'encrypt-text',
  'decrypt-text',
  'encrypt-file',
  'decrypt-file',
  'totp-generator',
  'key-pair-generator',
  'ssh-key-generator',
  'rsa-key-generator',
];

const MODE_TABS: { id: CryptoMode; label: string }[] = [
  { id: 'hash-generator', label: 'Text Hash' },
  { id: 'file-hash', label: 'File Hash' },
  { id: 'encrypt-text', label: 'Encrypt Text' },
  { id: 'decrypt-text', label: 'Decrypt Text' },
  { id: 'encrypt-file', label: 'Encrypt File' },
  { id: 'decrypt-file', label: 'Decrypt File' },
  { id: 'totp-generator', label: 'TOTP 2FA' },
  { id: 'key-pair-generator', label: 'Key Pair' },
  { id: 'ssh-key-generator', label: 'SSH Key' },
  { id: 'rsa-key-generator', label: 'RSA Key' },
];

function resolveMode(tool: ToolEngineProps['tool']): CryptoMode {
  const raw = (tool.preset?.mode as string | undefined) ?? tool.slug;
  if (VALID_MODES.includes(raw as CryptoMode)) {
    return raw as CryptoMode;
  }
  return 'hash-generator';
}

/* -------------------------------------------------------------------------- */
/*  Byte / Encoding Helpers                                                   */
/* -------------------------------------------------------------------------- */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

function toAB(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function bytesToHex(bytes: Uint8Array, upper = false): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const h = bytes[i].toString(16).padStart(2, '0');
    out += upper ? h.toUpperCase() : h;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function bytesToBase64Unpadded(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/=+$/, '');
}

function base64ToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function formatDigest(bytes: Uint8Array, encoding: 'hex-lower' | 'hex-upper' | 'base64'): string {
  if (encoding === 'base64') return bytesToBase64(bytes);
  return bytesToHex(bytes, encoding === 'hex-upper');
}

function wrapLines(str: string, width: number): string {
  const lines: string[] = [];
  for (let i = 0; i < str.length; i += width) {
    lines.push(str.slice(i, i + width));
  }
  return lines.join('\n');
}

function derToPem(der: ArrayBuffer, label: 'PUBLIC KEY' | 'PRIVATE KEY'): string {
  const b64 = bytesToBase64(new Uint8Array(der));
  return `-----BEGIN ${label}-----\n${wrapLines(b64, 64)}\n-----END ${label}-----`;
}

/* -------------------------------------------------------------------------- */
/*  Pure TypeScript RFC 1321 MD5 + HMAC-MD5                                   */
/* -------------------------------------------------------------------------- */

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

function md5Bytes(input: Uint8Array): Uint8Array {
  const origLen = input.length;
  const rem = (origLen + 9) % 64;
  const padLen = rem === 0 ? 0 : 64 - rem;
  const padded = new Uint8Array(origLen + 9 + padLen);
  padded.set(input, 0);
  padded[origLen] = 0x80;

  const bitLenLo = (origLen * 8) >>> 0;
  const bitLenHi = Math.floor(origLen / 0x20000000) >>> 0;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLenLo, true);
  view.setUint32(padded.length - 4, bitLenHi, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const tmp = D;
      D = C;
      C = B;
      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      const s = MD5_S[i];
      const rotated = ((sum << s) | (sum >>> (32 - s))) >>> 0;
      B = (B + rotated) >>> 0;
      A = tmp;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function hmacMd5Bytes(keyInput: Uint8Array, msg: Uint8Array): Uint8Array {
  const blockSize = 64;
  const key = keyInput.length > blockSize ? md5Bytes(keyInput) : keyInput;
  const paddedKey = new Uint8Array(blockSize);
  paddedKey.set(key, 0);

  const ipad = new Uint8Array(blockSize);
  const opad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    ipad[i] = paddedKey[i] ^ 0x36;
    opad[i] = paddedKey[i] ^ 0x5c;
  }

  const inner = md5Bytes(concatBytes(ipad, msg));
  return md5Bytes(concatBytes(opad, inner));
}

/* -------------------------------------------------------------------------- */
/*  AES-256-GCM + PBKDF2-SHA256 Helpers                                       */
/* -------------------------------------------------------------------------- */

const PBKDF2_ITERATIONS = 100_000;
const TEXT_MAGIC = new Uint8Array([0x42, 0x4b, 0x54, 0x31]); // BKT1
const FILE_MAGIC = new Uint8Array([0x42, 0x4b, 0x54, 0x46, 0x31]); // BKTF1

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    toAB(textEncoder.encode(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toAB(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

/* -------------------------------------------------------------------------- */
/*  RFC 4648 Base32 & RFC 6238 TOTP Helpers                                   */
/* -------------------------------------------------------------------------- */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/, '');
  if (!cleaned.length) {
    throw new Error('Secret cannot be empty.');
  }
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character "${cleaned[i]}". Use A–Z and 2–7.`);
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
  return out;
}

function generateRandomBase32Secret(byteLen = 20): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return encodeBase32(bytes);
}

async function computeTotpAtCounter(
  secretBytes: Uint8Array,
  counter: number,
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512',
  digits: 6 | 8
): Promise<string> {
  const counterBuf = new Uint8Array(8);
  const view = new DataView(counterBuf.buffer);
  const hi = Math.floor(counter / 0x100000000);
  const lo = counter >>> 0;
  view.setUint32(0, hi, false);
  view.setUint32(4, lo, false);

  const key = await crypto.subtle.importKey(
    'raw',
    toAB(secretBytes),
    { name: 'HMAC', hash: algorithm },
    false,
    ['sign']
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, toAB(counterBuf)));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return (binary % mod).toString().padStart(digits, '0');
}

/* -------------------------------------------------------------------------- */
/*  OpenSSH Wire Encoding Helpers                                             */
/* -------------------------------------------------------------------------- */

function sshUint32(n: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n >>> 0, false);
  return out;
}

function sshString(data: Uint8Array | string): Uint8Array {
  const bytes = typeof data === 'string' ? textEncoder.encode(data) : data;
  return concatBytes(sshUint32(bytes.length), bytes);
}

function sshMpint(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.length && raw[start] === 0) start++;
  const trimmed = raw.subarray(start);
  if (trimmed.length === 0) return sshUint32(0);
  if ((trimmed[0] & 0x80) !== 0) {
    return sshString(concatBytes(new Uint8Array([0]), trimmed));
  }
  return sshString(trimmed);
}

function buildOpenSshPrivateKeyPem(
  keyType: 'ssh-ed25519' | 'ssh-rsa',
  pubBlob: Uint8Array,
  privPayload: Uint8Array,
  comment: string
): string {
  const checkBytes = new Uint8Array(4);
  crypto.getRandomValues(checkBytes);
  const checkInt = new DataView(checkBytes.buffer).getUint32(0, false);

  const privHeader = concatBytes(
    sshUint32(checkInt),
    sshUint32(checkInt),
    sshString(keyType),
    privPayload,
    sshString(comment)
  );

  // Pad private section with 1, 2, 3... to 8-byte block alignment
  const blockSize = 8;
  const rem = privHeader.length % blockSize;
  const padLen = rem === 0 ? 0 : blockSize - rem;
  const pad = new Uint8Array(padLen);
  for (let i = 0; i < padLen; i++) pad[i] = i + 1;
  const privSection = concatBytes(privHeader, pad);

  const magic = textEncoder.encode('openssh-key-v1\0');
  const full = concatBytes(
    magic,
    sshString('none'),
    sshString('none'),
    sshString(''),
    sshUint32(1),
    sshString(pubBlob),
    sshString(privSection)
  );

  const b64 = bytesToBase64(full);
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrapLines(b64, 70)}\n-----END OPENSSH PRIVATE KEY-----`;
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

const HASH_ALGS: { id: 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'; webCrypto?: AlgorithmIdentifier }[] = [
  { id: 'MD5' },
  { id: 'SHA-1', webCrypto: 'SHA-1' },
  { id: 'SHA-256', webCrypto: 'SHA-256' },
  { id: 'SHA-384', webCrypto: 'SHA-384' },
  { id: 'SHA-512', webCrypto: 'SHA-512' },
];

type HashResultMap = Record<'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512', string>;

async function computeAllHashes(
  data: Uint8Array,
  encoding: 'hex-lower' | 'hex-upper' | 'base64',
  hmacSecret?: string
): Promise<HashResultMap> {
  const useHmac = hmacSecret !== undefined;
  const keyBytes = useHmac ? textEncoder.encode(hmacSecret) : null;

  const entries = await Promise.all(
    HASH_ALGS.map(async (alg) => {
      if (alg.id === 'MD5') {
        const digest = keyBytes ? hmacMd5Bytes(keyBytes, data) : md5Bytes(data);
        return [alg.id, formatDigest(digest, encoding)] as const;
      }
      if (keyBytes) {
        const key = await crypto.subtle.importKey(
          'raw',
          toAB(keyBytes),
          { name: 'HMAC', hash: alg.webCrypto! },
          false,
          ['sign']
        );
        const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, toAB(data)));
        return [alg.id, formatDigest(sig, encoding)] as const;
      }
      const digest = new Uint8Array(await crypto.subtle.digest(alg.webCrypto!, toAB(data)));
      return [alg.id, formatDigest(digest, encoding)] as const;
    })
  );

  return Object.fromEntries(entries) as HashResultMap;
}

const CryptoHashAuthEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const ui = useEngineUi();
  const initialMode = useMemo(() => resolveMode(tool), [tool]);
  const [mode, setMode] = useState<CryptoMode>(initialMode);

  useEffect(() => {
    setMode(resolveMode(tool));
  }, [tool]);

  /* ---- 1. Text Hash ---- */
  const [hashText, setHashText] = useState(initialText ?? 'Hello, BrikTools!');
  const [hashEncoding, setHashEncoding] = useState<'hex-lower' | 'hex-upper' | 'base64'>('hex-lower');
  const [hmacEnabled, setHmacEnabled] = useState(false);
  const [hmacKey, setHmacKey] = useState('my-secret-key');
  const [hashVerifyInput, setHashVerifyInput] = useState('');
  const [textHashes, setTextHashes] = useState<HashResultMap | null>(null);

  useEffect(() => {
    if (initialText != null) {
      if (mode === 'hash-generator') setHashText(initialText);
      if (mode === 'encrypt-text') setEncTextInput(initialText);
      if (mode === 'decrypt-text') setDecTextInput(initialText);
    }
  }, [initialText, mode]);

  useEffect(() => {
    if (mode !== 'hash-generator') return;
    let cancelled = false;
    const bytes = textEncoder.encode(hashText);
    void computeAllHashes(bytes, hashEncoding, hmacEnabled ? hmacKey : undefined).then((res) => {
      if (!cancelled) setTextHashes(res);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, hashText, hashEncoding, hmacEnabled, hmacKey]);

  const textVerifyMatch = useMemo(() => {
    const q = hashVerifyInput.trim();
    if (!q || !textHashes) return null;
    for (const alg of HASH_ALGS) {
      const val = textHashes[alg.id];
      const matched = hashEncoding === 'base64' ? val === q : val.toLowerCase() === q.toLowerCase();
      if (matched) return alg.id;
    }
    return 'none';
  }, [hashVerifyInput, textHashes, hashEncoding]);

  /* ---- 2. File Hash ---- */
  const [hashFile, setHashFile] = useState<File | null>(null);
  const [fileEncoding, setFileEncoding] = useState<'hex-lower' | 'hex-upper' | 'base64'>('hex-lower');
  const [fileHashes, setFileHashes] = useState<HashResultMap | null>(null);
  const [fileHashing, setFileHashing] = useState(false);
  const [fileHashError, setFileHashError] = useState<string | null>(null);
  const [fileVerifyInput, setFileVerifyInput] = useState('');

  useEffect(() => {
    if (mode !== 'file-hash' || !hashFile) return;
    let cancelled = false;
    setFileHashing(true);
    setFileHashError(null);
    void hashFile
      .arrayBuffer()
      .then((buf) => computeAllHashes(new Uint8Array(buf), fileEncoding))
      .then((res) => {
        if (!cancelled) {
          setFileHashes(res);
          setFileHashing(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setFileHashError(err instanceof Error ? err.message : 'Failed to read file.');
          setFileHashing(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, hashFile, fileEncoding]);

  const fileVerifyMatch = useMemo(() => {
    const q = fileVerifyInput.trim();
    if (!q || !fileHashes) return null;
    for (const alg of HASH_ALGS) {
      const val = fileHashes[alg.id];
      const matched = fileEncoding === 'base64' ? val === q : val.toLowerCase() === q.toLowerCase();
      if (matched) return alg.id;
    }
    return 'none';
  }, [fileVerifyInput, fileHashes, fileEncoding]);

  /* ---- 3. Encrypt Text ---- */
  const [encTextInput, setEncTextInput] = useState(initialText ?? 'Confidential note');
  const [encPassphrase, setEncPassphrase] = useState('');
  const [encFormat, setEncFormat] = useState<'compact' | 'json'>('compact');
  const [encTextOutput, setEncTextOutput] = useState('');
  const [encTextBusy, setEncTextBusy] = useState(false);
  const [encTextError, setEncTextError] = useState<string | null>(null);

  const handleEncryptText = useCallback(async () => {
    setEncTextError(null);
    if (!encPassphrase) {
      setEncTextError(ui.cryptoErrNeedPass);
      return;
    }
    setEncTextBusy(true);
    try {
      const salt = new Uint8Array(16);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(salt);
      crypto.getRandomValues(iv);
      const key = await deriveAesKey(encPassphrase, salt, PBKDF2_ITERATIONS, ['encrypt']);
      const ctBuf = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: toAB(iv) },
        key,
        toAB(textEncoder.encode(encTextInput))
      );
      const ct = new Uint8Array(ctBuf);
      if (encFormat === 'compact') {
        setEncTextOutput(bytesToBase64(concatBytes(TEXT_MAGIC, salt, iv, ct)));
      } else {
        setEncTextOutput(
          JSON.stringify(
            {
              v: 1,
              alg: 'AES-256-GCM',
              kdf: 'PBKDF2-SHA256',
              iterations: PBKDF2_ITERATIONS,
              salt: bytesToBase64(salt),
              iv: bytesToBase64(iv),
              ct: bytesToBase64(ct),
            },
            null,
            2
          )
        );
      }
    } catch (err) {
      setEncTextError(err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setEncTextBusy(false);
    }
  }, [encPassphrase, encTextInput, encFormat, ui.cryptoErrNeedPass]);

  /* ---- 4. Decrypt Text ---- */
  const [decTextInput, setDecTextInput] = useState(initialText ?? '');
  const [decPassphrase, setDecPassphrase] = useState('');
  const [decTextOutput, setDecTextOutput] = useState('');
  const [decTextBusy, setDecTextBusy] = useState(false);
  const [decTextError, setDecTextError] = useState<string | null>(null);

  const handleDecryptText = useCallback(async () => {
    setDecTextError(null);
    setDecTextOutput('');
    const raw = decTextInput.trim();
    if (!raw) {
      setDecTextError('Paste encrypted Base64 payload or JSON envelope.');
      return;
    }
    if (!decPassphrase) {
      setDecTextError(ui.cryptoErrNeedPass);
      return;
    }
    setDecTextBusy(true);
    try {
      let salt: Uint8Array;
      let iv: Uint8Array;
      let ct: Uint8Array;
      let iterations = PBKDF2_ITERATIONS;

      if (raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (
          parsed.alg !== 'AES-256-GCM' ||
          typeof parsed.salt !== 'string' ||
          typeof parsed.iv !== 'string' ||
          typeof parsed.ct !== 'string'
        ) {
          throw new Error('Invalid JSON envelope structure.');
        }
        salt = base64ToBytes(parsed.salt);
        iv = base64ToBytes(parsed.iv);
        ct = base64ToBytes(parsed.ct);
        if (typeof parsed.iterations === 'number' && parsed.iterations >= 1 && parsed.iterations <= 5_000_000) {
          iterations = Math.floor(parsed.iterations);
        }
      } else {
        const payload = base64ToBytes(raw);
        if (payload.length < 4 + 16 + 12 + 16) {
          throw new Error('Ciphertext payload is too short.');
        }
        for (let i = 0; i < 4; i++) {
          if (payload[i] !== TEXT_MAGIC[i]) {
            throw new Error('Unrecognized payload header (expected BKT1).');
          }
        }
        salt = payload.subarray(4, 20);
        iv = payload.subarray(20, 32);
        ct = payload.subarray(32);
      }

      if (salt.length !== 16 || iv.length !== 12 || ct.length < 16) {
        throw new Error('Invalid salt, IV, or ciphertext length.');
      }

      const key = await deriveAesKey(decPassphrase, salt, iterations, ['decrypt']);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toAB(iv) },
        key,
        toAB(ct)
      );
      setDecTextOutput(textDecoder.decode(new Uint8Array(plainBuf)));
    } catch (err) {
      const msg = err instanceof DOMException
        ? ui.cryptoErrWrongPass
        : err instanceof Error
        ? err.message
        : ui.errorLabel;
      setDecTextError(msg);
    } finally {
      setDecTextBusy(false);
    }
  }, [decTextInput, decPassphrase, ui.cryptoErrWrongPass, ui.errorLabel]);

  /* ---- 5. Encrypt File ---- */
  const [encFile, setEncFile] = useState<File | null>(null);
  const [encFilePass, setEncFilePass] = useState('');
  const [encFileBusy, setEncFileBusy] = useState(false);
  const [encFileError, setEncFileError] = useState<string | null>(null);
  const [encFileResult, setEncFileResult] = useState<{ blob: Blob; filename: string; size: number } | null>(null);

  const handleEncryptFile = useCallback(async () => {
    setEncFileError(null);
    if (!encFile) {
      setEncFileError('Drop or choose a file first.');
      return;
    }
    if (!encFilePass) {
      setEncFileError(ui.cryptoErrNeedPass);
      return;
    }
    setEncFileBusy(true);
    try {
      const fileBytes = new Uint8Array(await encFile.arrayBuffer());
      const metaBytes = textEncoder.encode(
        JSON.stringify({ name: encFile.name, type: encFile.type || 'application/octet-stream' })
      );
      const lenPrefix = new Uint8Array(4);
      new DataView(lenPrefix.buffer).setUint32(0, metaBytes.length, false);
      const plaintext = concatBytes(lenPrefix, metaBytes, fileBytes);

      const salt = new Uint8Array(16);
      const iv = new Uint8Array(12);
      crypto.getRandomValues(salt);
      crypto.getRandomValues(iv);

      const key = await deriveAesKey(encFilePass, salt, PBKDF2_ITERATIONS, ['encrypt']);
      const ct = new Uint8Array(
        await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toAB(iv) }, key, toAB(plaintext))
      );

      const outputBytes = concatBytes(FILE_MAGIC, salt, iv, ct);
      const blob = new Blob([toAB(outputBytes)], { type: 'application/octet-stream' });
      const outName = `${encFile.name}.enc`;
      setEncFileResult({ blob, filename: outName, size: blob.size });
      triggerBlobDownload(blob, outName);
    } catch (err) {
      setEncFileError(err instanceof Error ? err.message : 'File encryption failed.');
    } finally {
      setEncFileBusy(false);
    }
  }, [encFile, encFilePass, ui.cryptoErrNeedPass]);

  /* ---- 6. Decrypt File ---- */
  const [decFile, setDecFile] = useState<File | null>(null);
  const [decFilePass, setDecFilePass] = useState('');
  const [decFileBusy, setDecFileBusy] = useState(false);
  const [decFileError, setDecFileError] = useState<string | null>(null);
  const [decFileResult, setDecFileResult] = useState<{ blob: Blob; filename: string; size: number } | null>(null);

  const handleDecryptFile = useCallback(async () => {
    setDecFileError(null);
    setDecFileResult(null);
    if (!decFile) {
      setDecFileError('Drop or choose an encrypted .enc file first.');
      return;
    }
    if (!decFilePass) {
      setDecFileError(ui.cryptoErrNeedPass);
      return;
    }
    setDecFileBusy(true);
    try {
      const data = new Uint8Array(await decFile.arrayBuffer());
      if (data.length < FILE_MAGIC.length + 16 + 12 + 16 + 4) {
        throw new Error('File is too small to be a valid BrikTools encrypted file.');
      }
      for (let i = 0; i < FILE_MAGIC.length; i++) {
        if (data[i] !== FILE_MAGIC[i]) {
          throw new Error('Invalid file header (expected BKTF1).');
        }
      }
      const salt = data.subarray(5, 21);
      const iv = data.subarray(21, 33);
      const ct = data.subarray(33);

      const key = await deriveAesKey(decFilePass, salt, PBKDF2_ITERATIONS, ['decrypt']);
      const plain = new Uint8Array(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toAB(iv) }, key, toAB(ct))
      );

      if (plain.length < 4) {
        throw new Error('Decrypted payload is truncated.');
      }
      const metaLen = new DataView(plain.buffer, plain.byteOffset, 4).getUint32(0, false);
      if (4 + metaLen > plain.length) {
        throw new Error('Invalid metadata length in decrypted payload.');
      }
      const metaJson = textDecoder.decode(plain.subarray(4, 4 + metaLen));
      const meta = JSON.parse(metaJson) as { name?: string; type?: string };
      const body = plain.subarray(4 + metaLen);
      const origName = meta.name || decFile.name.replace(/\.enc$/i, '') || 'decrypted-file';
      const origType = meta.type || 'application/octet-stream';

      const blob = new Blob([toAB(body)], { type: origType });
      setDecFileResult({ blob, filename: origName, size: blob.size });
      triggerBlobDownload(blob, origName);
    } catch (err) {
      const msg = err instanceof DOMException
        ? ui.cryptoErrWrongPass
        : err instanceof Error
        ? err.message
        : ui.errorLabel;
      setDecFileError(msg);
    } finally {
      setDecFileBusy(false);
    }
  }, [decFile, decFilePass, ui.cryptoErrWrongPass, ui.errorLabel]);

  /* ---- 7. TOTP Generator ---- */
  const [totpSecret, setTotpSecret] = useState(() => generateRandomBase32Secret(20));
  const [totpIssuer, setTotpIssuer] = useState('BrikTools');
  const [totpAccount, setTotpAccount] = useState('user@example.com');
  const [totpAlg, setTotpAlg] = useState<'SHA-1' | 'SHA-256' | 'SHA-512'>('SHA-1');
  const [totpDigits, setTotpDigits] = useState<6 | 8>(6);
  const [totpPeriod, setTotpPeriod] = useState<15 | 30 | 60>(30);
  const [totpNowMs, setTotpNowMs] = useState(() => Date.now());
  const [totpCodes, setTotpCodes] = useState<{ prev: string; curr: string; next: string } | null>(null);
  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string>('');
  const [totpVerifyCode, setTotpVerifyCode] = useState('');

  useEffect(() => {
    if (mode !== 'totp-generator') return;
    const id = window.setInterval(() => setTotpNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [mode]);

  const nowSec = Math.floor(totpNowMs / 1000);
  const currentCounter = Math.floor(nowSec / totpPeriod);
  const secondsRemaining = totpPeriod - (nowSec % totpPeriod);
  const progressPct = (secondsRemaining / totpPeriod) * 100;

  useEffect(() => {
    if (mode !== 'totp-generator') return;
    let cancelled = false;
    try {
      const secretBytes = decodeBase32(totpSecret);
      setTotpError(null);
      void Promise.all([
        computeTotpAtCounter(secretBytes, currentCounter - 1, totpAlg, totpDigits),
        computeTotpAtCounter(secretBytes, currentCounter, totpAlg, totpDigits),
        computeTotpAtCounter(secretBytes, currentCounter + 1, totpAlg, totpDigits),
      ])
        .then(([prev, curr, next]) => {
          if (!cancelled) setTotpCodes({ prev, curr, next });
        })
        .catch((err) => {
          if (!cancelled) {
            setTotpCodes(null);
            setTotpError(err instanceof Error ? err.message : 'TOTP computation error.');
          }
        });
    } catch (err) {
      setTotpCodes(null);
      setTotpError(err instanceof Error ? err.message : 'Invalid Base32 secret.');
    }
    return () => {
      cancelled = true;
    };
  }, [mode, totpSecret, currentCounter, totpAlg, totpDigits]);

  const cleanedTotpSecret = useMemo(
    () => totpSecret.toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/, ''),
    [totpSecret]
  );

  const otpauthUri = useMemo(() => {
    const label = totpIssuer
      ? `${encodeURIComponent(totpIssuer)}:${encodeURIComponent(totpAccount || 'account')}`
      : encodeURIComponent(totpAccount || 'account');
    const params = new URLSearchParams({
      secret: cleanedTotpSecret,
      ...(totpIssuer ? { issuer: totpIssuer } : {}),
      algorithm: totpAlg.replace('-', ''),
      digits: String(totpDigits),
      period: String(totpPeriod),
    });
    return `otpauth://totp/${label}?${params.toString()}`;
  }, [cleanedTotpSecret, totpIssuer, totpAccount, totpAlg, totpDigits, totpPeriod]);

  useEffect(() => {
    if (mode !== 'totp-generator' || totpError || !cleanedTotpSecret) {
      setTotpQrDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(otpauthUri, {
      width: 192,
      margin: 2,
      color: { dark: '#111111', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setTotpQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setTotpQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [mode, otpauthUri, totpError, cleanedTotpSecret]);

  const totpVerifyStatus = useMemo(() => {
    const q = totpVerifyCode.replace(/\s+/g, '');
    if (!q || !totpCodes) return null;
    if (q === totpCodes.curr) return 'Valid (current window)';
    if (q === totpCodes.prev) return `Valid (-1 window, ${totpPeriod}s drift)`;
    if (q === totpCodes.next) return `Valid (+1 window, +${totpPeriod}s drift)`;
    return 'invalid';
  }, [totpVerifyCode, totpCodes, totpPeriod]);

  /* ---- 8. Key Pair Generator ---- */
  type KeyPairAlg =
    | 'ECDSA-P256'
    | 'ECDSA-P384'
    | 'ECDSA-P521'
    | 'Ed25519'
    | 'RSA-OAEP-2048'
    | 'RSA-OAEP-4096'
    | 'RSA-PSS-2048'
    | 'RSA-PSS-4096';

  const [kpAlg, setKpAlg] = useState<KeyPairAlg>('ECDSA-P256');
  const [kpBusy, setKpBusy] = useState(false);
  const [kpError, setKpError] = useState<string | null>(null);
  const [kpOut, setKpOut] = useState<{
    publicPem: string;
    privatePem: string;
    publicJwk: string;
    privateJwk: string;
  } | null>(null);

  const generateKeyPair = useCallback(async (alg: KeyPairAlg) => {
    setKpBusy(true);
    setKpError(null);
    try {
      let pair: CryptoKeyPair;
      if (alg.startsWith('ECDSA-')) {
        const namedCurve = alg.replace('ECDSA-', '') as 'P-256' | 'P-384' | 'P-521';
        pair = (await crypto.subtle.generateKey(
          { name: 'ECDSA', namedCurve },
          true,
          ['sign', 'verify']
        )) as CryptoKeyPair;
      } else if (alg === 'Ed25519') {
        pair = (await crypto.subtle.generateKey(
          { name: 'Ed25519' } as AlgorithmIdentifier,
          true,
          ['sign', 'verify']
        )) as CryptoKeyPair;
      } else {
        const isOaep = alg.startsWith('RSA-OAEP-');
        const mod = Number(alg.split('-')[2]) as 2048 | 4096;
        pair = (await crypto.subtle.generateKey(
          {
            name: isOaep ? 'RSA-OAEP' : 'RSA-PSS',
            modulusLength: mod,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: 'SHA-256',
          },
          true,
          isOaep ? ['encrypt', 'decrypt'] : ['sign', 'verify']
        )) as CryptoKeyPair;
      }

      const [spki, pkcs8, pubJwk, privJwk] = await Promise.all([
        crypto.subtle.exportKey('spki', pair.publicKey),
        crypto.subtle.exportKey('pkcs8', pair.privateKey),
        crypto.subtle.exportKey('jwk', pair.publicKey),
        crypto.subtle.exportKey('jwk', pair.privateKey),
      ]);

      setKpOut({
        publicPem: derToPem(spki, 'PUBLIC KEY'),
        privatePem: derToPem(pkcs8, 'PRIVATE KEY'),
        publicJwk: JSON.stringify(pubJwk, null, 2),
        privateJwk: JSON.stringify(privJwk, null, 2),
      });
    } catch (err) {
      setKpOut(null);
      if (alg === 'Ed25519') {
        setKpError(
          'Ed25519 Web Crypto generation is not supported in this browser runtime. Switch to ECDSA P-256 or RSA instead.'
        );
      } else {
        setKpError(err instanceof Error ? err.message : 'Key generation failed.');
      }
    } finally {
      setKpBusy(false);
    }
  }, []);

  /* ---- 9. SSH Key Generator ---- */
  type SshAlg = 'Ed25519' | 'RSA-2048' | 'RSA-4096';
  const [sshAlg, setSshAlg] = useState<SshAlg>('RSA-2048');
  const [sshComment, setSshComment] = useState('user@briktools.com');
  const [sshPrivFormat, setSshPrivFormat] = useState<'openssh' | 'pkcs8'>('openssh');
  const [sshBusy, setSshBusy] = useState(false);
  const [sshError, setSshError] = useState<string | null>(null);
  const [sshOut, setSshOut] = useState<{
    publicKey: string;
    fingerprint: string;
    openSshPrivate: string;
    pkcs8Private: string;
    baseName: string;
  } | null>(null);

  const generateSshKey = useCallback(async (alg: SshAlg, comment: string) => {
    setSshBusy(true);
    setSshError(null);
    const cleanComment = comment.trim();
    try {
      if (alg === 'Ed25519') {
        const pair = (await crypto.subtle.generateKey(
          { name: 'Ed25519' } as AlgorithmIdentifier,
          true,
          ['sign', 'verify']
        )) as CryptoKeyPair;

        const [rawPubBuf, pkcs8Buf, privJwk] = await Promise.all([
          crypto.subtle.exportKey('raw', pair.publicKey),
          crypto.subtle.exportKey('pkcs8', pair.privateKey),
          crypto.subtle.exportKey('jwk', pair.privateKey),
        ]);

        const pub32 = new Uint8Array(rawPubBuf);
        if (!privJwk.d) throw new Error('Failed to export Ed25519 private scalar.');
        const priv32 = base64ToBytes(privJwk.d);

        const pubBlob = concatBytes(sshString('ssh-ed25519'), sshString(pub32));
        const fpBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', toAB(pubBlob)));
        const fingerprint = `SHA256:${bytesToBase64Unpadded(fpBytes)}`;
        const publicKey = `ssh-ed25519 ${bytesToBase64(pubBlob)}${cleanComment ? ` ${cleanComment}` : ''}`;

        const privPayload = concatBytes(
          sshString(pub32),
          sshString(concatBytes(priv32, pub32))
        );
        const openSshPrivate = buildOpenSshPrivateKeyPem(
          'ssh-ed25519',
          pubBlob,
          privPayload,
          cleanComment
        );

        setSshOut({
          publicKey,
          fingerprint,
          openSshPrivate,
          pkcs8Private: derToPem(pkcs8Buf, 'PRIVATE KEY'),
          baseName: 'id_ed25519',
        });
      } else {
        const mod = alg === 'RSA-2048' ? 2048 : 4096;
        const pair = (await crypto.subtle.generateKey(
          {
            name: 'RSASSA-PKCS1-v1_5',
            modulusLength: mod,
            publicExponent: new Uint8Array([1, 0, 1]),
            hash: 'SHA-256',
          },
          true,
          ['sign', 'verify']
        )) as CryptoKeyPair;

        const [privJwk, pkcs8Buf] = await Promise.all([
          crypto.subtle.exportKey('jwk', pair.privateKey),
          crypto.subtle.exportKey('pkcs8', pair.privateKey),
        ]);

        if (!privJwk.n || !privJwk.e || !privJwk.d || !privJwk.p || !privJwk.q || !privJwk.qi) {
          throw new Error('Incomplete RSA JWK parameters.');
        }

        const nBytes = base64ToBytes(privJwk.n);
        const eBytes = base64ToBytes(privJwk.e);
        const dBytes = base64ToBytes(privJwk.d);
        const pBytes = base64ToBytes(privJwk.p);
        const qBytes = base64ToBytes(privJwk.q);
        const qiBytes = base64ToBytes(privJwk.qi);

        const pubBlob = concatBytes(
          sshString('ssh-rsa'),
          sshMpint(eBytes),
          sshMpint(nBytes)
        );
        const fpBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', toAB(pubBlob)));
        const fingerprint = `SHA256:${bytesToBase64Unpadded(fpBytes)}`;
        const publicKey = `ssh-rsa ${bytesToBase64(pubBlob)}${cleanComment ? ` ${cleanComment}` : ''}`;

        // OpenSSH ssh-rsa private key order: n, e, d, iqmp, p, q
        const privPayload = concatBytes(
          sshMpint(nBytes),
          sshMpint(eBytes),
          sshMpint(dBytes),
          sshMpint(qiBytes),
          sshMpint(pBytes),
          sshMpint(qBytes)
        );
        const openSshPrivate = buildOpenSshPrivateKeyPem(
          'ssh-rsa',
          pubBlob,
          privPayload,
          cleanComment
        );

        setSshOut({
          publicKey,
          fingerprint,
          openSshPrivate,
          pkcs8Private: derToPem(pkcs8Buf, 'PRIVATE KEY'),
          baseName: 'id_rsa',
        });
      }
    } catch (err) {
      setSshOut(null);
      if (alg === 'Ed25519') {
        setSshError(
          'Ed25519 Web Crypto generation is not supported in this browser runtime. Use RSA-2048 or RSA-4096 instead.'
        );
      } else {
        setSshError(err instanceof Error ? err.message : 'SSH key generation failed.');
      }
    } finally {
      setSshBusy(false);
    }
  }, []);

  /* ---- 10. RSA Key Generator ---- */
  const [rsaAlg, setRsaAlg] = useState<'RSA-OAEP' | 'RSASSA-PKCS1-v1_5'>('RSA-OAEP');
  const [rsaBits, setRsaBits] = useState<2048 | 3072 | 4096>(2048);
  const [rsaBusy, setRsaBusy] = useState(false);
  const [rsaError, setRsaError] = useState<string | null>(null);
  const [rsaOut, setRsaOut] = useState<{
    publicPem: string;
    privatePem: string;
    publicJwk: string;
    privateJwk: string;
  } | null>(null);

  const generateRsaKey = useCallback(async (alg: 'RSA-OAEP' | 'RSASSA-PKCS1-v1_5', bits: 2048 | 3072 | 4096) => {
    setRsaBusy(true);
    setRsaError(null);
    try {
      const pair = (await crypto.subtle.generateKey(
        {
          name: alg,
          modulusLength: bits,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        alg === 'RSA-OAEP' ? ['encrypt', 'decrypt'] : ['sign', 'verify']
      )) as CryptoKeyPair;

      const [spki, pkcs8, pubJwk, privJwk] = await Promise.all([
        crypto.subtle.exportKey('spki', pair.publicKey),
        crypto.subtle.exportKey('pkcs8', pair.privateKey),
        crypto.subtle.exportKey('jwk', pair.publicKey),
        crypto.subtle.exportKey('jwk', pair.privateKey),
      ]);

      setRsaOut({
        publicPem: derToPem(spki, 'PUBLIC KEY'),
        privatePem: derToPem(pkcs8, 'PRIVATE KEY'),
        publicJwk: JSON.stringify(pubJwk, null, 2),
        privateJwk: JSON.stringify(privJwk, null, 2),
      });
    } catch (err) {
      setRsaOut(null);
      setRsaError(err instanceof Error ? err.message : 'RSA key generation failed.');
    } finally {
      setRsaBusy(false);
    }
  }, []);

  // Auto-generate default keys once when entering key generator modes
  const autoGenRef = useRef<Set<CryptoMode>>(new Set());
  useEffect(() => {
    if (mode === 'key-pair-generator' && !kpOut && !autoGenRef.current.has('key-pair-generator')) {
      autoGenRef.current.add('key-pair-generator');
      void generateKeyPair(kpAlg);
    }
    if (mode === 'ssh-key-generator' && !sshOut && !autoGenRef.current.has('ssh-key-generator')) {
      autoGenRef.current.add('ssh-key-generator');
      void generateSshKey(sshAlg, sshComment);
    }
    if (mode === 'rsa-key-generator' && !rsaOut && !autoGenRef.current.has('rsa-key-generator')) {
      autoGenRef.current.add('rsa-key-generator');
      void generateRsaKey(rsaAlg, rsaBits);
    }
  }, [
    mode,
    kpOut,
    kpAlg,
    generateKeyPair,
    sshOut,
    sshAlg,
    sshComment,
    generateSshKey,
    rsaOut,
    rsaAlg,
    rsaBits,
    generateRsaKey,
  ]);

  /* ---- Status & Header Actions ---- */
  useEffect(() => {
    switch (mode) {
      case 'hash-generator':
        onStatusChange?.(
          `${textEncoder.encode(hashText).length} bytes · ${hmacEnabled ? 'HMAC' : 'Digest'} (${hashEncoding})`
        );
        break;
      case 'file-hash':
        onStatusChange?.(
          hashFile
            ? `${hashFile.name} · ${formatBytes(hashFile.size)} · ${fileHashing ? 'Hashing…' : '5 digests ready'}`
            : 'Waiting for file'
        );
        break;
      case 'encrypt-text':
        onStatusChange?.('AES-256-GCM · PBKDF2-SHA256 (100,000 iterations)');
        break;
      case 'decrypt-text':
        onStatusChange?.(decTextOutput ? 'Decrypted successfully' : 'AES-256-GCM · Ready to decrypt');
        break;
      case 'encrypt-file':
        onStatusChange?.(
          encFile ? `${encFile.name} (${formatBytes(encFile.size)}) · BKTF1 AES-256-GCM` : 'Drop a file to encrypt'
        );
        break;
      case 'decrypt-file':
        onStatusChange?.(
          decFile ? `${decFile.name} (${formatBytes(decFile.size)}) · BKTF1 AES-256-GCM` : 'Drop a .enc file to decrypt'
        );
        break;
      case 'totp-generator':
        onStatusChange?.(`RFC 6238 · ${totpAlg} · ${totpDigits} digits · ${secondsRemaining}s remaining`);
        break;
      case 'key-pair-generator':
        onStatusChange?.(`Web Crypto · ${kpAlg}${kpBusy ? ' · Generating…' : ''}`);
        break;
      case 'ssh-key-generator':
        onStatusChange?.(`OpenSSH · ${sshAlg}${sshBusy ? ' · Generating…' : ''}`);
        break;
      case 'rsa-key-generator':
        onStatusChange?.(`${rsaAlg} · ${rsaBits}-bit · SHA-256${rsaBusy ? ' · Generating…' : ''}`);
        break;
    }
  }, [
    mode,
    hashText,
    hmacEnabled,
    hashEncoding,
    hashFile,
    fileHashing,
    decTextOutput,
    encFile,
    decFile,
    totpAlg,
    totpDigits,
    secondsRemaining,
    kpAlg,
    kpBusy,
    sshAlg,
    sshBusy,
    rsaAlg,
    rsaBits,
    rsaBusy,
    onStatusChange,
  ]);

  useEffect(() => {
    if (!onRegisterActions) return;
    if (mode === 'key-pair-generator') {
      onRegisterActions(
        <BrutalButton
          type="button"
          size="sm"
          variant="accent"
          disabled={kpBusy}
          onClick={() => void generateKeyPair(kpAlg)}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${kpBusy ? 'animate-spin' : ''}`} />
          <span>{ui.cryptoGenerateKeyPair}</span>
        </BrutalButton>
      );
    } else if (mode === 'ssh-key-generator') {
      onRegisterActions(
        <BrutalButton
          type="button"
          size="sm"
          variant="accent"
          disabled={sshBusy}
          onClick={() => void generateSshKey(sshAlg, sshComment)}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${sshBusy ? 'animate-spin' : ''}`} />
          <span>{ui.generate}</span>
        </BrutalButton>
      );
    } else if (mode === 'rsa-key-generator') {
      onRegisterActions(
        <BrutalButton
          type="button"
          size="sm"
          variant="accent"
          disabled={rsaBusy}
          onClick={() => void generateRsaKey(rsaAlg, rsaBits)}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${rsaBusy ? 'animate-spin' : ''}`} />
          <span>{ui.cryptoGenerateRsa}</span>
        </BrutalButton>
      );
    } else if (mode === 'totp-generator') {
      onRegisterActions(
        <BrutalButton
          type="button"
          size="sm"
          variant="accent"
          onClick={() => setTotpSecret(generateRandomBase32Secret(20))}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{ui.cryptoNewSecret}</span>
        </BrutalButton>
      );
    } else {
      onRegisterActions(null);
    }
    return () => onRegisterActions(null);
  }, [
    onRegisterActions,
    mode,
    kpBusy,
    kpAlg,
    generateKeyPair,
    sshBusy,
    sshAlg,
    sshComment,
    generateSshKey,
    rsaBusy,
    rsaAlg,
    rsaBits,
    generateRsaKey,
    ui.cryptoGenerateKeyPair,
    ui.cryptoGenerateRsa,
    ui.cryptoNewSecret,
    ui.generate,
  ]);

  const localizedTabs: { id: CryptoMode; label: string }[] = [
    { id: 'hash-generator', label: ui.cryptoTabTextHash },
    { id: 'file-hash', label: ui.cryptoTabFileHash },
    { id: 'encrypt-text', label: ui.cryptoTabEncText },
    { id: 'decrypt-text', label: ui.cryptoTabDecText },
    { id: 'encrypt-file', label: ui.cryptoTabEncFile },
    { id: 'decrypt-file', label: ui.cryptoTabDecFile },
    { id: 'totp-generator', label: ui.cryptoTabTotp },
    { id: 'key-pair-generator', label: ui.cryptoTabKeyPair },
    { id: 'ssh-key-generator', label: ui.cryptoTabSshKey },
    { id: 'rsa-key-generator', label: ui.cryptoTabRsaKey },
  ];

  return (
    <div className="space-y-4">
      <BrutalTabs
        tabs={localizedTabs.length ? localizedTabs : MODE_TABS}
        active={mode}
        onChange={(id) => setMode(id as CryptoMode)}
      />

      {/* ===================== 1. TEXT HASH GENERATOR ===================== */}
      {mode === 'hash-generator' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <BrutalCard className="space-y-4 p-4 lg:col-span-5">
            <div className="flex items-center gap-2 border-b border-[var(--line-soft)] pb-2.5">
              <Hash className="h-4 w-4" />
              <span className="mono-label">{ui.cryptoInputOptions}</span>
            </div>

            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[var(--ink-2)]">{ui.cryptoInputTextUtf8}</span>
              <textarea
                rows={6}
                className="brutal-textarea w-full font-mono text-xs"
                value={hashText}
                onChange={(e) => setHashText(e.target.value)}
                placeholder={ui.cryptoTextHashPh}
              />
            </label>

            <BrutalSelect
              label={ui.cryptoOutputFormat}
              value={hashEncoding}
              onChange={(e) => setHashEncoding(e.target.value as typeof hashEncoding)}
            >
              <option value="hex-lower">{ui.cryptoHexLower}</option>
              <option value="hex-upper">{ui.cryptoHexUpper}</option>
              <option value="base64">Base64</option>
            </BrutalSelect>

            <BrutalToggle
              label={ui.cryptoHmacMode}
              description={ui.cryptoHmacDesc}
              checked={hmacEnabled}
              onChange={setHmacEnabled}
            />

            {hmacEnabled && (
              <BrutalInput
                label={ui.cryptoHmacSecret}
                value={hmacKey}
                onChange={(e) => setHmacKey(e.target.value)}
                className="font-mono text-xs"
              />
            )}

            <div className="space-y-1.5 border-t border-[var(--line-soft)] pt-3">
              <BrutalInput
                label={ui.cryptoVerifyChecksum}
                value={hashVerifyInput}
                onChange={(e) => setHashVerifyInput(e.target.value)}
                placeholder={ui.cryptoVerifyChecksumPh}
                className="font-mono text-xs"
              />
              {textVerifyMatch && (
                <div
                  className={`flex items-center gap-1.5 rounded-[var(--r)] border border-[var(--ink)] px-2.5 py-1.5 text-xs font-bold ${
                    textVerifyMatch === 'none'
                      ? 'bg-[var(--danger)] text-white'
                      : 'bg-[var(--mint)] text-[#15241c]'
                  }`}
                >
                  {textVerifyMatch === 'none' ? (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>{ui.cryptoNoMatch}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{fmtUi(ui.cryptoMatchesAlg, { alg: hmacEnabled ? `HMAC-${textVerifyMatch}` : textVerifyMatch })}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </BrutalCard>

          <div className="space-y-2.5 lg:col-span-7">
            {HASH_ALGS.map((alg) => {
              const value = textHashes?.[alg.id] ?? '';
              const isMatch = textVerifyMatch === alg.id;
              return (
                <BrutalCard
                  key={alg.id}
                  className={`p-3 ${isMatch ? 'ring-2 ring-[var(--success)]' : ''}`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="mono-label text-[var(--ink)]">
                        {hmacEnabled ? `HMAC-${alg.id}` : alg.id}
                      </span>
                      {isMatch && (
                        <span className="rounded border border-[var(--ink)] bg-[var(--mint)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#15241c]">
                          {ui.cryptoMatchBadge}
                        </span>
                      )}
                    </div>
                    <CopyButton text={value} label={ui.copy} />
                  </div>
                  <div className="rounded-[var(--r-sm)] border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-2 font-mono text-xs break-all text-[var(--ink)] select-all">
                    {value}
                  </div>
                </BrutalCard>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== 2. FILE HASH ===================== */}
      {mode === 'file-hash' && (
        <div className="space-y-4">
          <FileDropzone
            compact={Boolean(hashFile)}
            initialFile={initialFile}
            title={hashFile ? `${hashFile.name} (${formatBytes(hashFile.size)})` : ui.cryptoDropFileHash}
            subtitle={ui.cryptoFileHashSub}
            onFiles={(files) => {
              if (files[0]) setHashFile(files[0]);
            }}
          />

          {fileHashError && (
            <BrutalCard className="flex items-center gap-2 border-[var(--danger)] bg-[var(--surface)] p-3 text-xs font-bold text-[var(--danger)]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{fileHashError}</span>
            </BrutalCard>
          )}

          {hashFile && (
            <div className="grid gap-4 lg:grid-cols-12">
              <BrutalCard className="space-y-4 p-4 lg:col-span-4">
                <div className="mono-label border-b border-[var(--line-soft)] pb-2">
                  File & Verification
                </div>
                <div className="space-y-1 text-xs">
                  <div className="font-bold break-all text-[var(--ink)]">{hashFile.name}</div>
                  <div className="font-mono text-[var(--ink-2)]">
                    Size: {formatBytes(hashFile.size)} ({hashFile.size.toLocaleString()} bytes)
                  </div>
                  <div className="font-mono text-[var(--ink-3)]">
                    Type: {hashFile.type || 'application/octet-stream'}
                  </div>
                </div>

                <BrutalSelect
                  label={ui.cryptoOutputFormat}
                  value={fileEncoding}
                  onChange={(e) => setFileEncoding(e.target.value as typeof fileEncoding)}
                >
                  <option value="hex-lower">{ui.cryptoHexLower}</option>
                  <option value="hex-upper">{ui.cryptoHexUpper}</option>
                  <option value="base64">Base64</option>
                </BrutalSelect>

                <BrutalInput
                  label={ui.cryptoVerifyChecksum}
                  value={fileVerifyInput}
                  onChange={(e) => setFileVerifyInput(e.target.value)}
                  placeholder={ui.cryptoVerifyChecksumPh}
                  className="font-mono text-xs"
                />

                {fileVerifyMatch && (
                  <div
                    className={`flex items-center gap-1.5 rounded-[var(--r)] border border-[var(--ink)] px-2.5 py-2 text-xs font-bold ${
                      fileVerifyMatch === 'none'
                        ? 'bg-[var(--danger)] text-white'
                        : 'bg-[var(--mint)] text-[#15241c]'
                    }`}
                  >
                    {fileVerifyMatch === 'none' ? (
                      <>
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span>{ui.cryptoNoMatch}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>{fmtUi(ui.cryptoMatchesAlg, { alg: fileVerifyMatch })}</span>
                      </>
                    )}
                  </div>
                )}
              </BrutalCard>

              <div className="space-y-2.5 lg:col-span-8">
                {HASH_ALGS.map((alg) => {
                  const value = fileHashes?.[alg.id] ?? '';
                  const isMatch = fileVerifyMatch === alg.id;
                  return (
                    <BrutalCard
                      key={alg.id}
                      className={`p-3 ${isMatch ? 'ring-2 ring-[var(--success)]' : ''}`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="mono-label">{alg.id}</span>
                          {isMatch && (
                            <span className="rounded border border-[var(--ink)] bg-[var(--mint)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#15241c]">
                              {ui.cryptoVerifiedBadge}
                            </span>
                          )}
                        </div>
                        <CopyButton text={value} label={ui.copy} />
                      </div>
                      <div className="rounded-[var(--r-sm)] border border-[var(--line-mid)] bg-[var(--field)] px-2.5 py-2 font-mono text-xs break-all text-[var(--ink)] select-all">
                        {fileHashing ? 'Computing…' : value}
                      </div>
                    </BrutalCard>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================== 3. ENCRYPT TEXT ===================== */}
      {mode === 'encrypt-text' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <BrutalCard className="space-y-4 p-4 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-[var(--line-soft)] pb-2.5">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4" />
                <span className="mono-label">{ui.cryptoPlaintextKey}</span>
              </div>
              <span className="font-mono text-[10px] font-bold text-[var(--ink-3)]">
                AES-256-GCM · PBKDF2 100k
              </span>
            </div>

            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[var(--ink-2)]">{ui.cryptoPlaintextMsg}</span>
              <textarea
                rows={7}
                className="brutal-textarea w-full font-mono text-xs"
                value={encTextInput}
                onChange={(e) => setEncTextInput(e.target.value)}
                placeholder={ui.cryptoEncTextPh}
              />
            </label>

            <BrutalInput
              type="password"
              label={ui.cryptoPassphrase}
              value={encPassphrase}
              onChange={(e) => setEncPassphrase(e.target.value)}
              placeholder={ui.cryptoPassphrasePh}
            />

            <BrutalSelect
              label={ui.cryptoOutputEnvelope}
              value={encFormat}
              onChange={(e) => setEncFormat(e.target.value as 'compact' | 'json')}
            >
              <option value="compact">Compact Base64 (BKT1 + Salt + IV + Ciphertext)</option>
              <option value="json">JSON Envelope</option>
            </BrutalSelect>

            {encTextError && (
              <div className="rounded-[var(--r)] border border-[var(--ink)] bg-[var(--danger)] px-3 py-2 text-xs font-bold text-white">
                {encTextError}
              </div>
            )}

            <BrutalButton
              type="button"
              variant="primary"
              className="w-full"
              disabled={encTextBusy}
              onClick={() => void handleEncryptText()}
            >
              <Lock className="h-4 w-4" />
              <span>{encTextBusy ? ui.cryptoEncrypting : ui.cryptoEncryptText}</span>
            </BrutalButton>
          </BrutalCard>

          <div className="space-y-3 lg:col-span-6">
            <CodeOutput
              title={ui.outputLabel}
              code={encTextOutput}
              filename={encFormat === 'json' ? 'encrypted.json' : 'encrypted.txt'}
              maxHeight="340px"
            />
            <BrutalCard className="p-3 text-xs text-[var(--ink-2)]">
              AES-256-GCM · PBKDF2-SHA256 · <code className="font-mono font-bold text-[var(--ink)]">crypto.subtle</code>
            </BrutalCard>
          </div>
        </div>
      )}

      {/* ===================== 4. DECRYPT TEXT ===================== */}
      {mode === 'decrypt-text' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <BrutalCard className="space-y-4 p-4 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-[var(--line-soft)] pb-2.5">
              <div className="flex items-center gap-2">
                <Unlock className="h-4 w-4" />
                <span className="mono-label">{ui.cryptoCiphertextPass}</span>
              </div>
              <span className="font-mono text-[10px] font-bold text-[var(--ink-3)]">
                BKT1 Base64 / JSON
              </span>
            </div>

            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[var(--ink-2)]">
                {ui.cryptoEncryptedPayload}
              </span>
              <textarea
                rows={7}
                className="brutal-textarea w-full font-mono text-xs"
                value={decTextInput}
                onChange={(e) => setDecTextInput(e.target.value)}
                placeholder={ui.cryptoDecTextPh}
              />
            </label>

            <BrutalInput
              type="password"
              label={ui.cryptoPassphrase}
              value={decPassphrase}
              onChange={(e) => setDecPassphrase(e.target.value)}
              placeholder={ui.cryptoPassphrasePh}
            />

            {decTextError && (
              <div className="flex items-center gap-2 rounded-[var(--r)] border border-[var(--ink)] bg-[var(--danger)] px-3 py-2 text-xs font-bold text-white">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{decTextError}</span>
              </div>
            )}

            <BrutalButton
              type="button"
              variant="primary"
              className="w-full"
              disabled={decTextBusy}
              onClick={() => void handleDecryptText()}
            >
              <Unlock className="h-4 w-4" />
              <span>{decTextBusy ? ui.cryptoDecrypting : ui.cryptoDecryptText}</span>
            </BrutalButton>
          </BrutalCard>

          <div className="lg:col-span-6">
            <CodeOutput
              title={ui.cryptoDecryptedTitle}
              code={decTextOutput}
              filename="decrypted.txt"
              maxHeight="340px"
            />
          </div>
        </div>
      )}

      {/* ===================== 5. ENCRYPT FILE ===================== */}
      {mode === 'encrypt-file' && (
        <div className="space-y-4">
          <FileDropzone
            compact={Boolean(encFile)}
            initialFile={initialFile}
            title={encFile ? `${encFile.name} (${formatBytes(encFile.size)})` : ui.cryptoDropFileEnc}
            subtitle="AES-256-GCM (BKTF1)"
            onFiles={(files) => {
              if (files[0]) {
                setEncFile(files[0]);
                setEncFileResult(null);
                setEncFileError(null);
              }
            }}
          />

          <BrutalCard className="space-y-4 p-4">
            <div className="grid gap-4 md:grid-cols-2 md:items-end">
              <BrutalInput
                type="password"
                label={ui.cryptoEncPass}
                value={encFilePass}
                onChange={(e) => setEncFilePass(e.target.value)}
                placeholder={ui.cryptoPassphrasePh}
              />
              <BrutalButton
                type="button"
                variant="primary"
                disabled={encFileBusy || !encFile}
                onClick={() => void handleEncryptFile()}
              >
                <Lock className="h-4 w-4" />
                <span>{encFileBusy ? ui.cryptoEncrypting : ui.cryptoEncryptFileBtn}</span>
              </BrutalButton>
            </div>

            {encFileError && (
              <div className="flex items-center gap-2 rounded-[var(--r)] border border-[var(--ink)] bg-[var(--danger)] px-3 py-2 text-xs font-bold text-white">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{encFileError}</span>
              </div>
            )}

            {encFileResult && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r)] border border-[var(--ink)] bg-[var(--mint)] px-3.5 py-2.5 text-[#15241c]">
                <div className="text-xs font-bold">
                  <span className="font-mono">{encFileResult.filename}</span> ({formatBytes(encFileResult.size)})
                </div>
                <DownloadButton
                  filename={encFileResult.filename}
                  label={ui.download}
                  getBlob={() => encFileResult.blob}
                />
              </div>
            )}
          </BrutalCard>
        </div>
      )}

      {/* ===================== 6. DECRYPT FILE ===================== */}
      {mode === 'decrypt-file' && (
        <div className="space-y-4">
          <FileDropzone
            compact={Boolean(decFile)}
            initialFile={initialFile}
            title={decFile ? `${decFile.name} (${formatBytes(decFile.size)})` : ui.cryptoDropFileDec}
            subtitle="BKTF1 AES-256-GCM"
            onFiles={(files) => {
              if (files[0]) {
                setDecFile(files[0]);
                setDecFileResult(null);
                setDecFileError(null);
              }
            }}
          />

          <BrutalCard className="space-y-4 p-4">
            <div className="grid gap-4 md:grid-cols-2 md:items-end">
              <BrutalInput
                type="password"
                label={ui.cryptoDecPass}
                value={decFilePass}
                onChange={(e) => setDecFilePass(e.target.value)}
                placeholder={ui.cryptoPassphrasePh}
              />
              <BrutalButton
                type="button"
                variant="primary"
                disabled={decFileBusy || !decFile}
                onClick={() => void handleDecryptFile()}
              >
                <Unlock className="h-4 w-4" />
                <span>{decFileBusy ? ui.cryptoDecrypting : ui.cryptoDecryptFileBtn}</span>
              </BrutalButton>
            </div>

            {decFileError && (
              <div className="flex items-center gap-2 rounded-[var(--r)] border border-[var(--ink)] bg-[var(--danger)] px-3 py-2 text-xs font-bold text-white">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{decFileError}</span>
              </div>
            )}

            {decFileResult && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r)] border border-[var(--ink)] bg-[var(--mint)] px-3.5 py-2.5 text-[#15241c]">
                <div className="text-xs font-bold">
                  <span className="font-mono">{decFileResult.filename}</span> ({formatBytes(decFileResult.size)})
                </div>
                <DownloadButton
                  filename={decFileResult.filename}
                  label={ui.download}
                  getBlob={() => decFileResult.blob}
                />
              </div>
            )}
          </BrutalCard>
        </div>
      )}

      {/* ===================== 7. TOTP GENERATOR ===================== */}
      {mode === 'totp-generator' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <BrutalCard className="space-y-4 p-4 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-[var(--line-soft)] pb-2.5">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4" />
                <span className="mono-label">{ui.cryptoTotpConfig}</span>
              </div>
              <BrutalButton
                type="button"
                size="sm"
                onClick={() => setTotpSecret(generateRandomBase32Secret(20))}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{ui.regenerate}</span>
              </BrutalButton>
            </div>

            <BrutalInput
              label={ui.cryptoTotpSecret}
              value={totpSecret}
              onChange={(e) => setTotpSecret(e.target.value)}
              placeholder="JBSWY3DPEHPK3PXP"
              className="font-mono text-xs uppercase"
            />

            <div className="grid grid-cols-2 gap-3">
              <BrutalInput
                label={ui.cryptoTotpIssuer}
                value={totpIssuer}
                onChange={(e) => setTotpIssuer(e.target.value)}
                placeholder="BrikTools"
              />
              <BrutalInput
                label={ui.cryptoTotpAccount}
                value={totpAccount}
                onChange={(e) => setTotpAccount(e.target.value)}
                placeholder="user@example.com"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <BrutalSelect
                label={ui.cryptoAlgorithm}
                value={totpAlg}
                onChange={(e) => setTotpAlg(e.target.value as typeof totpAlg)}
              >
                <option value="SHA-1">SHA-1</option>
                <option value="SHA-256">SHA-256</option>
                <option value="SHA-512">SHA-512</option>
              </BrutalSelect>
              <BrutalSelect
                label={ui.cryptoDigits}
                value={String(totpDigits)}
                onChange={(e) => setTotpDigits(Number(e.target.value) as 6 | 8)}
              >
                <option value="6">6</option>
                <option value="8">8</option>
              </BrutalSelect>
              <BrutalSelect
                label={ui.cryptoPeriod}
                value={String(totpPeriod)}
                onChange={(e) => setTotpPeriod(Number(e.target.value) as 15 | 30 | 60)}
              >
                <option value="15">15s</option>
                <option value="30">30s</option>
                <option value="60">60s</option>
              </BrutalSelect>
            </div>

            <div className="space-y-1.5 border-t border-[var(--line-soft)] pt-3">
              <BrutalInput
                label={ui.cryptoVerify2fa}
                value={totpVerifyCode}
                onChange={(e) => setTotpVerifyCode(e.target.value)}
                placeholder={fmtUi(ui.cryptoVerify2faPh, { digits: totpDigits })}
                className="font-mono text-sm tracking-widest"
              />
              {totpVerifyStatus && (
                <div
                  className={`flex items-center gap-1.5 rounded-[var(--r)] border border-[var(--ink)] px-2.5 py-1.5 text-xs font-bold ${
                    totpVerifyStatus === 'invalid'
                      ? 'bg-[var(--danger)] text-white'
                      : 'bg-[var(--mint)] text-[#15241c]'
                  }`}
                >
                  {totpVerifyStatus === 'invalid' ? (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>{ui.cryptoInvalidCode}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{ui.cryptoValidCode}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </BrutalCard>

          <div className="space-y-4 lg:col-span-7">
            <BrutalCard className="space-y-4 p-4">
              {totpError ? (
                <div className="rounded-[var(--r)] border border-[var(--ink)] bg-[var(--danger)] px-3 py-2 text-xs font-bold text-white">
                  {totpError}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="mono-label text-[var(--ink-3)]">{ui.cryptoCurrentCode}</div>
                      <div className="mt-1 font-mono text-4xl font-black tracking-[0.18em] text-[var(--ink)]">
                        {totpCodes?.curr ?? '------'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] px-2.5 py-1 font-mono text-sm font-black">
                        {secondsRemaining}s
                      </span>
                      <CopyButton text={totpCodes?.curr ?? ''} label={ui.copy} size="md" variant="primary" />
                    </div>
                  </div>

                  {/* Countdown progress bar */}
                  <div className="h-3 w-full overflow-hidden rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--surface-2)]">
                    <div
                      className={`h-full transition-all duration-200 ${
                        secondsRemaining <= 5 ? 'bg-[var(--danger)]' : 'bg-[var(--cat,var(--accent))]'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  {/* Previous & Next windows */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
                      <div className="mono-label text-[10px] text-[var(--ink-3)]">
                        Previous (-{totpPeriod}s)
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="font-mono text-base font-bold">{totpCodes?.prev ?? '------'}</span>
                        <CopyButton text={totpCodes?.prev ?? ''} />
                      </div>
                    </div>
                    <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
                      <div className="mono-label text-[10px] text-[var(--ink-3)]">
                        Next (+{totpPeriod}s)
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="font-mono text-base font-bold">{totpCodes?.next ?? '------'}</span>
                        <CopyButton text={totpCodes?.next ?? ''} />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </BrutalCard>

            {/* QR Code + otpauth URI */}
            <BrutalCard className="p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="flex h-48 w-48 shrink-0 items-center justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-white p-2">
                  {totpQrDataUrl ? (
                    <img src={totpQrDataUrl} alt="TOTP QR Code" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-center font-mono text-xs text-[#666]">No QR</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="mono-label text-[var(--ink-2)]">otpauth:// Provisioning URI</span>
                    <CopyButton text={otpauthUri} />
                  </div>
                  <div className="rounded-[var(--r-sm)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5 font-mono text-xs break-all text-[var(--ink)] select-all">
                    {otpauthUri}
                  </div>
                </div>
              </div>
            </BrutalCard>
          </div>
        </div>
      )}

      {/* ===================== 8. KEY PAIR GENERATOR ===================== */}
      {mode === 'key-pair-generator' && (
        <div className="space-y-4">
          <BrutalCard className="flex flex-wrap items-end justify-between gap-4 p-4">
            <div className="min-w-[240px] flex-1">
              <BrutalSelect
                label="Algorithm / Curve"
                value={kpAlg}
                onChange={(e) => {
                  const next = e.target.value as KeyPairAlg;
                  setKpAlg(next);
                  void generateKeyPair(next);
                }}
              >
                <option value="ECDSA-P256">ECDSA P-256 (prime256v1)</option>
                <option value="ECDSA-P384">ECDSA P-384 (secp384r1)</option>
                <option value="ECDSA-P521">ECDSA P-521 (secp521r1)</option>
                <option value="Ed25519">Ed25519 (if browser supported)</option>
                <option value="RSA-OAEP-2048">RSA-OAEP 2048-bit (SHA-256)</option>
                <option value="RSA-OAEP-4096">RSA-OAEP 4096-bit (SHA-256)</option>
                <option value="RSA-PSS-2048">RSA-PSS 2048-bit (SHA-256)</option>
                <option value="RSA-PSS-4096">RSA-PSS 4096-bit (SHA-256)</option>
              </BrutalSelect>
            </div>
            <BrutalButton
              type="button"
              variant="primary"
              disabled={kpBusy}
              onClick={() => void generateKeyPair(kpAlg)}
            >
              <Key className="h-4 w-4" />
              <span>{kpBusy ? ui.processingLabel : ui.cryptoGenerateKeyPair}</span>
            </BrutalButton>
          </BrutalCard>

          {kpError && (
            <BrutalCard className="flex items-center gap-2 border-[var(--danger)] bg-[var(--danger)] p-3 text-xs font-bold text-white">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{kpError}</span>
            </BrutalCard>
          )}

          {kpOut && (
            <div className="grid gap-4 lg:grid-cols-2">
              <CodeOutput
                title="Public Key (SPKI PEM)"
                code={kpOut.publicPem}
                filename={`${kpAlg.toLowerCase()}-public.pem`}
                maxHeight="240px"
              />
              <CodeOutput
                title="Private Key (PKCS#8 PEM)"
                code={kpOut.privatePem}
                filename={`${kpAlg.toLowerCase()}-private.pem`}
                maxHeight="240px"
              />
              <CodeOutput
                title="Public Key (JWK)"
                code={kpOut.publicJwk}
                filename={`${kpAlg.toLowerCase()}-public.jwk.json`}
                maxHeight="220px"
              />
              <CodeOutput
                title="Private Key (JWK)"
                code={kpOut.privateJwk}
                filename={`${kpAlg.toLowerCase()}-private.jwk.json`}
                maxHeight="220px"
              />
            </div>
          )}
        </div>
      )}

      {/* ===================== 9. SSH KEY GENERATOR ===================== */}
      {mode === 'ssh-key-generator' && (
        <div className="space-y-4">
          <BrutalCard className="grid gap-4 p-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-3">
              <BrutalSelect
                label="Key Type"
                value={sshAlg}
                onChange={(e) => {
                  const next = e.target.value as SshAlg;
                  setSshAlg(next);
                  void generateSshKey(next, sshComment);
                }}
              >
                <option value="RSA-2048">RSA 2048-bit (ssh-rsa)</option>
                <option value="RSA-4096">RSA 4096-bit (ssh-rsa)</option>
                <option value="Ed25519">Ed25519 (ssh-ed25519)</option>
              </BrutalSelect>
            </div>
            <div className="md:col-span-4">
              <BrutalInput
                label="Key Comment"
                value={sshComment}
                onChange={(e) => setSshComment(e.target.value)}
                placeholder="user@host"
              />
            </div>
            <div className="md:col-span-3">
              <BrutalSelect
                label="Private Key Format"
                value={sshPrivFormat}
                onChange={(e) => setSshPrivFormat(e.target.value as 'openssh' | 'pkcs8')}
              >
                <option value="openssh">OpenSSH (openssh-key-v1)</option>
                <option value="pkcs8">PKCS#8 PEM</option>
              </BrutalSelect>
            </div>
            <div className="md:col-span-2">
              <BrutalButton
                type="button"
                variant="primary"
                className="w-full"
                disabled={sshBusy}
                onClick={() => void generateSshKey(sshAlg, sshComment)}
              >
                <FileKey2 className="h-4 w-4" />
                <span>{sshBusy ? ui.processingLabel : ui.generate}</span>
              </BrutalButton>
            </div>
          </BrutalCard>

          {sshError && (
            <BrutalCard className="flex items-center gap-2 border-[var(--danger)] bg-[var(--danger)] p-3 text-xs font-bold text-white">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{sshError}</span>
            </BrutalCard>
          )}

          {sshOut && (
            <div className="space-y-4">
              <BrutalCard className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="flex items-center gap-2">
                  <Fingerprint className="h-4 w-4" />
                  <span className="mono-label">Fingerprint:</span>
                  <code className="font-mono text-xs font-bold text-[var(--ink)]">{sshOut.fingerprint}</code>
                </div>
                <CopyButton text={sshOut.fingerprint} />
              </BrutalCard>

              <CodeOutput
                title={`Public Key (${sshOut.baseName}.pub)`}
                code={sshOut.publicKey}
                filename={`${sshOut.baseName}.pub`}
                maxHeight="160px"
              />

              <CodeOutput
                title={
                  sshPrivFormat === 'openssh'
                    ? `Private Key (${sshOut.baseName} · OpenSSH)`
                    : `Private Key (${sshOut.baseName}.pem · PKCS#8)`
                }
                code={sshPrivFormat === 'openssh' ? sshOut.openSshPrivate : sshOut.pkcs8Private}
                filename={sshPrivFormat === 'openssh' ? sshOut.baseName : `${sshOut.baseName}.pem`}
                maxHeight="320px"
              />
            </div>
          )}
        </div>
      )}

      {/* ===================== 10. RSA KEY GENERATOR ===================== */}
      {mode === 'rsa-key-generator' && (
        <div className="space-y-4">
          <BrutalCard className="grid gap-4 p-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-5">
              <BrutalSelect
                label="RSA Scheme"
                value={rsaAlg}
                onChange={(e) => {
                  const next = e.target.value as typeof rsaAlg;
                  setRsaAlg(next);
                  void generateRsaKey(next, rsaBits);
                }}
              >
                <option value="RSA-OAEP">RSA-OAEP (Encryption / SHA-256)</option>
                <option value="RSASSA-PKCS1-v1_5">RSASSA-PKCS1-v1_5 (Signing / SHA-256)</option>
              </BrutalSelect>
            </div>
            <div className="md:col-span-4">
              <BrutalSelect
                label="Key Size (Modulus Bits)"
                value={String(rsaBits)}
                onChange={(e) => {
                  const next = Number(e.target.value) as 2048 | 3072 | 4096;
                  setRsaBits(next);
                  void generateRsaKey(rsaAlg, next);
                }}
              >
                <option value="2048">2048 bits (standard)</option>
                <option value="3072">3072 bits (128-bit security)</option>
                <option value="4096">4096 bits (high security)</option>
              </BrutalSelect>
            </div>
            <div className="md:col-span-3">
              <BrutalButton
                type="button"
                variant="primary"
                className="w-full"
                disabled={rsaBusy}
                onClick={() => void generateRsaKey(rsaAlg, rsaBits)}
              >
                <Key className="h-4 w-4" />
                <span>{rsaBusy ? ui.processingLabel : ui.cryptoGenerateRsa}</span>
              </BrutalButton>
            </div>
          </BrutalCard>

          {rsaError && (
            <BrutalCard className="flex items-center gap-2 border-[var(--danger)] bg-[var(--danger)] p-3 text-xs font-bold text-white">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{rsaError}</span>
            </BrutalCard>
          )}

          {rsaOut && (
            <div className="grid gap-4 lg:grid-cols-2">
              <CodeOutput
                title={`Public Key (SPKI PEM · ${rsaBits}-bit)`}
                code={rsaOut.publicPem}
                filename={`rsa-${rsaBits}-public.pem`}
                maxHeight="240px"
              />
              <CodeOutput
                title={`Private Key (PKCS#8 PEM · ${rsaBits}-bit)`}
                code={rsaOut.privatePem}
                filename={`rsa-${rsaBits}-private.pem`}
                maxHeight="240px"
              />
              <CodeOutput
                title="Public Key (JWK)"
                code={rsaOut.publicJwk}
                filename={`rsa-${rsaBits}-public.jwk.json`}
                maxHeight="220px"
              />
              <CodeOutput
                title="Private Key (JWK)"
                code={rsaOut.privateJwk}
                filename={`rsa-${rsaBits}-private.jwk.json`}
                maxHeight="220px"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CryptoHashAuthEngine;
