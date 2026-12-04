import crypto from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { fail, ok } from '../config.js';

const JTL1_MAGIC = Buffer.from([0x4a, 0x54, 0x4c, 0x31]); // JTL1
const DEFAULT_PBKDF2_ITERATIONS = 100_000;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

const PASSPHRASE_WORDS = [
  'amber', 'anchor', 'apricot', 'atlas', 'autumn', 'bamboo', 'beacon', 'breeze',
  'cactus', 'canyon', 'cascade', 'cedar', 'cinder', 'cipher', 'cobalt', 'comet',
  'compass', 'copper', 'coral', 'cosmos', 'crescent', 'crimson', 'crystal', 'cypress',
  'dawn', 'delta', 'dolphin', 'dune', 'echo', 'eclipse', 'emerald', 'ember',
  'falcon', 'fern', 'fjord', 'flint', 'forest', 'fossil', 'frost', 'galaxy',
  'garnet', 'geyser', 'glacier', 'granite', 'harbor', 'harvest', 'hazel', 'horizon',
  'indigo', 'island', 'ivory', 'jade', 'jasper', 'juniper', 'kestrel', 'lagoon',
  'lantern', 'larch', 'laurel', 'lava', 'lemon', 'lichen', 'linden', 'lotus',
  'lunar', 'lynx', 'magnet', 'maple', 'marble', 'meadow', 'mercury', 'meteor',
  'mint', 'mirage', 'monarch', 'mosaic', 'moss', 'nebula', 'nectar', 'nickel',
  'nimbus', 'oak', 'oasis', 'obsidian', 'ocean', 'olive', 'onyx', 'opal',
  'orbit', 'orchid', 'osprey', 'otter', 'ozone', 'palace', 'panther', 'pebble',
  'pelican', 'pepper', 'petal', 'phoenix', 'pine', 'planet', 'plasma', 'plume',
  'polar', 'poplar', 'prism', 'pulse', 'quartz', 'quiver', 'raven', 'redwood',
  'reef', 'ridge', 'ripple', 'river', 'rocket', 'saffron', 'sage', 'salmon',
  'sapphire', 'saturn', 'scarlet', 'sequoia', 'shadow', 'sierra', 'silver', 'slate',
  'solar', 'sonnet', 'sparrow', 'spire', 'spruce', 'starlight', 'storm', 'summit',
  'sunbeam', 'surf', 'tangerine', 'tempo', 'thistle', 'thunder', 'timber', 'topaz',
  'torrent', 'trident', 'tundra', 'tulip', 'turbine', 'umber', 'valley', 'velvet',
  'vertex', 'violet', 'vortex', 'walnut', 'wave', 'willow', 'zephyr', 'zenith',
];

function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/, '');
  if (!cleaned) throw new Error('Base32 secret cannot be empty.');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) throw new Error(`Invalid Base32 character "${cleaned[i]}".`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function base64UrlEncode(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(segment: string): Buffer {
  const pad = (4 - (segment.length % 4)) % 4;
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(pad);
  return Buffer.from(base64, 'base64');
}

function generateUuidV7(): string {
  const bytes = crypto.randomBytes(16);
  const nowMs = BigInt(Date.now());
  // 48-bit big-endian Unix ms timestamp
  bytes[0] = Number((nowMs >> 40n) & 0xffn);
  bytes[1] = Number((nowMs >> 32n) & 0xffn);
  bytes[2] = Number((nowMs >> 24n) & 0xffn);
  bytes[3] = Number((nowMs >> 16n) & 0xffn);
  bytes[4] = Number((nowMs >> 8n) & 0xffn);
  bytes[5] = Number(nowMs & 0xffn);
  // version 7 (0111)
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  // variant 10xx
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const DEFAULT_NANOID_ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';

function generateNanoId(size: number, alphabet: string): string {
  const mask = (2 << (31 - Math.clz32((alphabet.length - 1) | 1))) - 1;
  const step = Math.ceil((1.6 * mask * size) / alphabet.length);
  let id = '';
  while (id.length < size) {
    const bytes = crypto.randomBytes(step);
    for (let i = 0; i < bytes.length && id.length < size; i++) {
      const idx = bytes[i] & mask;
      if (idx < alphabet.length) {
        id += alphabet[idx];
      }
    }
  }
  return id;
}

export function registerSecurityTools(server: McpServer): void {
  server.registerTool(
    'hash_compute',
    {
      title: 'Hash & HMAC Generator',
      description: 'Compute cryptographic digests (MD5, SHA-1, SHA-256, SHA-384, SHA-512) or HMAC-SHA256 using Node crypto.',
      inputSchema: {
        text: z.string().describe('Input text to hash.'),
        algorithm: z
          .enum(['md5', 'sha1', 'sha256', 'sha384', 'sha512', 'hmac_sha256'])
          .default('sha256')
          .describe('Digest or HMAC algorithm (default "sha256").'),
        secret: z.string().optional().describe('Secret key (required when algorithm is "hmac_sha256").'),
        encoding: z.enum(['hex', 'base64']).default('hex').describe('Output encoding (default "hex").'),
      },
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ text, algorithm, secret, encoding }) => {
      if (algorithm === 'hmac_sha256') {
        if (!secret) return fail('Parameter "secret" is required for hmac_sha256.');
        const digest = crypto.createHmac('sha256', secret).update(text, 'utf8').digest(encoding);
        return ok({ algorithm, encoding, digest });
      }
      const digest = crypto.createHash(algorithm).update(text, 'utf8').digest(encoding);
      return ok({ algorithm, encoding, digest });
    }
  );

  server.registerTool(
    'crypto_aes_gcm',
    {
      title: 'AES-256-GCM Encrypt & Decrypt',
      description:
        'Encrypt or decrypt text with AES-256-GCM and PBKDF2-SHA256 key derivation using the compact JTL1 Base64 payload format.',
      inputSchema: {
        operation: z.enum(['encrypt', 'decrypt']).describe('Whether to encrypt plaintext or decrypt JTL1 ciphertext.'),
        text: z.string().describe('Plaintext to encrypt, or JTL1 Base64 payload to decrypt.'),
        passphrase: z.string().min(1).describe('Passphrase used for PBKDF2-SHA256 key derivation.'),
        iterations: z
          .number()
          .int()
          .min(1000)
          .max(2_000_000)
          .default(DEFAULT_PBKDF2_ITERATIONS)
          .describe('PBKDF2 iterations (default 100000).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: false },
    },
    async ({ operation, text, passphrase, iterations }) => {
      if (operation === 'encrypt') {
        const salt = crypto.randomBytes(16);
        const iv = crypto.randomBytes(12);
        const key = crypto.pbkdf2Sync(passphrase, salt, iterations, 32, 'sha256');
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
        const authTag = cipher.getAuthTag();
        const payload = Buffer.concat([JTL1_MAGIC, salt, iv, encrypted, authTag]).toString('base64');
        return ok({
          format: 'JTL1',
          algorithm: 'AES-256-GCM',
          kdf: 'PBKDF2-SHA256',
          iterations,
          payload,
        });
      }

      try {
        const raw = Buffer.from(text.trim(), 'base64');
        if (raw.length < 4 + 16 + 12 + 16) {
          return fail('Ciphertext payload is too short.');
        }
        if (!raw.subarray(0, 4).equals(JTL1_MAGIC)) {
          return fail('Unrecognized payload header (expected JTL1).');
        }
        const salt = raw.subarray(4, 20);
        const iv = raw.subarray(20, 32);
        const authTag = raw.subarray(raw.length - 16);
        const ciphertext = raw.subarray(32, raw.length - 16);
        const key = crypto.pbkdf2Sync(passphrase, salt, iterations, 32, 'sha256');
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(authTag);
        const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
        return ok({ plaintext: decrypted });
      } catch {
        return fail('Decryption failed: wrong passphrase or corrupted ciphertext.');
      }
    }
  );

  server.registerTool(
    'password_generate',
    {
      title: 'Cryptographic Password & Secret Generator',
      description:
        'Generate cryptographically random passwords, Diceware-style passphrases, hex tokens, Base64 secrets, or numeric PINs with exact entropy bits.',
      inputSchema: {
        mode: z
          .enum(['password', 'passphrase', 'hex', 'base64', 'pin'])
          .default('password')
          .describe('Secret generation mode (default "password").'),
        length: z
          .number()
          .int()
          .min(1)
          .max(256)
          .optional()
          .describe('Characters for password/PIN, word count for passphrase, or byte length for hex/base64.'),
        count: z.number().int().min(1).max(50).default(1).describe('Number of secrets to generate (1-50, default 1).'),
        uppercase: z.boolean().default(true).describe('Include A-Z in password mode.'),
        lowercase: z.boolean().default(true).describe('Include a-z in password mode.'),
        numbers: z.boolean().default(true).describe('Include 0-9 in password mode.'),
        symbols: z.boolean().default(true).describe('Include symbols in password mode.'),
        excludeAmbiguous: z.boolean().default(false).describe('Exclude visually ambiguous characters (0, O, I, l, 1).'),
        separator: z.string().default('-').describe('Word separator for passphrase mode (default "-").'),
      },
      annotations: { readOnlyHint: true, idempotentHint: false },
    },
    async ({ mode, length, count, uppercase, lowercase, numbers, symbols, excludeAmbiguous, separator }) => {
      const results: string[] = [];
      let entropyBits = 0;

      if (mode === 'password') {
        const len = length ?? 16;
        let pool = '';
        if (uppercase) pool += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        if (lowercase) pool += 'abcdefghijklmnopqrstuvwxyz';
        if (numbers) pool += '0123456789';
        if (symbols) pool += '!@#$%^&*()-_=+[]{}|;:,.<>?';
        if (excludeAmbiguous) pool = pool.replace(/[0OIl1]/g, '');
        if (!pool.length) return fail('At least one character class must be enabled.');
        entropyBits = Number((len * Math.log2(pool.length)).toFixed(2));
        for (let c = 0; c < count; c++) {
          let s = '';
          for (let i = 0; i < len; i++) {
            s += pool[crypto.randomInt(0, pool.length)];
          }
          results.push(s);
        }
      } else if (mode === 'passphrase') {
        const wordsCount = length ?? 4;
        entropyBits = Number((wordsCount * Math.log2(PASSPHRASE_WORDS.length)).toFixed(2));
        for (let c = 0; c < count; c++) {
          const picked: string[] = [];
          for (let i = 0; i < wordsCount; i++) {
            picked.push(PASSPHRASE_WORDS[crypto.randomInt(0, PASSPHRASE_WORDS.length)]);
          }
          results.push(picked.join(separator));
        }
      } else if (mode === 'hex') {
        const bytesLen = length ?? 32;
        entropyBits = bytesLen * 8;
        for (let c = 0; c < count; c++) {
          results.push(crypto.randomBytes(bytesLen).toString('hex'));
        }
      } else if (mode === 'base64') {
        const bytesLen = length ?? 32;
        entropyBits = bytesLen * 8;
        for (let c = 0; c < count; c++) {
          results.push(crypto.randomBytes(bytesLen).toString('base64url'));
        }
      } else {
        const digits = length ?? 6;
        entropyBits = Number((digits * Math.log2(10)).toFixed(2));
        for (let c = 0; c < count; c++) {
          let pin = '';
          for (let i = 0; i < digits; i++) {
            pin += String(crypto.randomInt(0, 10));
          }
          results.push(pin);
        }
      }

      return ok({
        mode,
        count: results.length,
        entropyBits,
        value: results[0],
        values: results,
      });
    }
  );

  server.registerTool(
    'jwt_inspect_sign',
    {
      title: 'JWT Decode, Sign & Verify',
      description: 'Decode JWT headers/claims, sign HS256 JSON Web Tokens, or verify HS256 JWT signatures and expiration.',
      inputSchema: {
        operation: z.enum(['decode', 'sign', 'verify']).describe('JWT operation.'),
        token: z.string().optional().describe('JWT string (required for decode/verify).'),
        secret: z.string().optional().describe('HMAC-SHA256 secret (required for sign/verify).'),
        payload: z
          .union([z.record(z.unknown()), z.string()])
          .optional()
          .describe('JWT claims object or JSON string (required for sign).'),
        expiresInSeconds: z.number().int().positive().optional().describe('Optional exp offset in seconds when signing.'),
      },
      annotations: { readOnlyHint: true, idempotentHint: false },
    },
    async ({ operation, token, secret, payload, expiresInSeconds }) => {
      if (operation === 'sign') {
        if (!secret) return fail('Parameter "secret" is required for sign.');
        if (payload === undefined) return fail('Parameter "payload" is required for sign.');
        let claims: Record<string, unknown>;
        try {
          claims = typeof payload === 'string' ? (JSON.parse(payload) as Record<string, unknown>) : { ...payload };
        } catch (err) {
          return fail(`Invalid payload JSON: ${err instanceof Error ? err.message : String(err)}`);
        }
        const nowSec = Math.floor(Date.now() / 1000);
        if (claims.iat === undefined) claims.iat = nowSec;
        if (expiresInSeconds !== undefined && claims.exp === undefined) {
          claims.exp = nowSec + expiresInSeconds;
        }
        const header = { alg: 'HS256', typ: 'JWT' };
        const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claims))}`;
        const sig = base64UrlEncode(crypto.createHmac('sha256', secret).update(signingInput).digest());
        return ok({
          token: `${signingInput}.${sig}`,
          header,
          payload: claims,
        });
      }

      if (!token) return fail(`Parameter "token" is required for ${operation}.`);
      const parts = token.trim().split('.');
      if (parts.length !== 3) return fail('Invalid JWT structure (expected 3 dot-separated segments).');

      let header: Record<string, unknown>;
      let decodedPayload: Record<string, unknown>;
      try {
        header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as Record<string, unknown>;
        decodedPayload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as Record<string, unknown>;
      } catch {
        return fail('Failed to decode JWT header or payload JSON.');
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const exp = typeof decodedPayload.exp === 'number' ? decodedPayload.exp : undefined;
      const iat = typeof decodedPayload.iat === 'number' ? decodedPayload.iat : undefined;
      const nbf = typeof decodedPayload.nbf === 'number' ? decodedPayload.nbf : undefined;
      const isExpired = exp !== undefined ? nowSec >= exp : false;
      const isNotYetValid = nbf !== undefined ? nowSec < nbf : false;

      if (operation === 'decode') {
        return ok({
          header,
          payload: decodedPayload,
          signature: parts[2],
          isExpired,
          isNotYetValid,
          ...(iat !== undefined ? { issuedAt: new Date(iat * 1000).toISOString() } : {}),
          ...(exp !== undefined ? { expiresAt: new Date(exp * 1000).toISOString() } : {}),
        });
      }

      if (!secret) return fail('Parameter "secret" is required for verify.');
      if (header.alg !== 'HS256') {
        return ok({
          valid: false,
          signatureValid: false,
          reason: `Unsupported algorithm "${String(header.alg)}" (only HS256 is verified).`,
          header,
          payload: decodedPayload,
        });
      }

      const signingInput = `${parts[0]}.${parts[1]}`;
      const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(signingInput).digest());
      const actualBuf = Buffer.from(parts[2], 'utf8');
      const expectedBuf = Buffer.from(expectedSig, 'utf8');
      const signatureValid =
        actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
      const valid = signatureValid && !isExpired && !isNotYetValid;

      return ok({
        valid,
        signatureValid,
        isExpired,
        isNotYetValid,
        header,
        payload: decodedPayload,
        ...(exp !== undefined ? { expiresAt: new Date(exp * 1000).toISOString() } : {}),
      });
    }
  );

  server.registerTool(
    'totp_generate',
    {
      title: 'RFC 6238 TOTP Code Generator',
      description: 'Generate an RFC 6238 TOTP 6-digit (or 8-digit) verification code and remaining validity seconds from a Base32 secret.',
      inputSchema: {
        secret: z.string().describe('Base32-encoded TOTP secret (spaces/hyphens allowed).'),
        digits: z.number().int().min(6).max(8).default(6).describe('Number of digits (default 6).'),
        period: z.number().int().min(10).max(300).default(30).describe('Time step in seconds (default 30).'),
        algorithm: z.enum(['sha1', 'sha256', 'sha512']).default('sha1').describe('HMAC algorithm (default "sha1").'),
        timestampMs: z.number().int().optional().describe('Optional Unix epoch milliseconds (defaults to now).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: false },
    },
    async ({ secret, digits, period, algorithm, timestampMs }) => {
      try {
        const key = decodeBase32(secret);
        const nowMs = timestampMs ?? Date.now();
        const epochSec = Math.floor(nowMs / 1000);
        const counter = Math.floor(epochSec / period);
        const secondsRemaining = period - (epochSec % period);

        const counterBuf = Buffer.alloc(8);
        counterBuf.writeBigUInt64BE(BigInt(counter));
        const hmac = crypto.createHmac(algorithm, key).update(counterBuf).digest();
        const offset = hmac[hmac.length - 1] & 0x0f;
        const binary =
          ((hmac[offset] & 0x7f) << 24) |
          ((hmac[offset + 1] & 0xff) << 16) |
          ((hmac[offset + 2] & 0xff) << 8) |
          (hmac[offset + 3] & 0xff);
        const code = String(binary % 10 ** digits).padStart(digits, '0');
        const validUntilSec = (counter + 1) * period;

        return ok({
          code,
          digits,
          period,
          algorithm,
          secondsRemaining,
          validUntil: new Date(validUntilSec * 1000).toISOString(),
        });
      } catch (err) {
        return fail(err instanceof Error ? err.message : 'Failed to generate TOTP code.');
      }
    }
  );

  server.registerTool(
    'uuid_nanoid_generate',
    {
      title: 'Bulk UUID v4 / v7 & NanoID Generator',
      description: 'Generate single or bulk RFC 4122 UUID v4, RFC 9562 time-ordered UUID v7, or URL-safe NanoID identifiers.',
      inputSchema: {
        version: z.enum(['v4', 'v7', 'nanoid']).default('v4').describe('ID format: "v4", "v7", or "nanoid" (default "v4").'),
        count: z.number().int().min(1).max(100).default(1).describe('How many IDs to generate (1-100, default 1).'),
        size: z.number().int().min(4).max(128).default(21).describe('NanoID character length (default 21).'),
        alphabet: z.string().min(2).max(256).optional().describe('Custom NanoID alphabet.'),
        uppercase: z.boolean().default(false).describe('Uppercase UUID hex characters (v4/v7 only).'),
      },
      annotations: { readOnlyHint: true, idempotentHint: false },
    },
    async ({ version, count, size, alphabet, uppercase }) => {
      const customAlphabet = alphabet ?? DEFAULT_NANOID_ALPHABET;
      const ids: string[] = [];
      for (let i = 0; i < count; i++) {
        if (version === 'v4') {
          const id = crypto.randomUUID();
          ids.push(uppercase ? id.toUpperCase() : id);
        } else if (version === 'v7') {
          const id = generateUuidV7();
          ids.push(uppercase ? id.toUpperCase() : id);
        } else {
          ids.push(generateNanoId(size, customAlphabet));
        }
      }
      return ok({
        version,
        count: ids.length,
        id: ids[0],
        ids,
      });
    }
  );
}
