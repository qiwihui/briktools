import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFString,
  type PDFObject,
} from 'pdf-lib';

// PDF Standard Security Handler Padding String (PDF 1.7 spec, 7.6.3.3)
const PADDING_BYTES = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

// --- Pure JS MD5 (RFC 1321) ---
function md5(input: Uint8Array): Uint8Array {
  const len = input.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(input);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  for (let offset = 0; offset < paddedLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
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
      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      const rot = (sum << S[i]) | (sum >>> (32 - S[i]));
      B = (B + rot) >>> 0;
      A = temp;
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

// --- Pure JS RC4 ---
function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = new Uint8Array(data.length);
  let x = 0;
  let y = 0;
  for (let k = 0; k < data.length; k++) {
    x = (x + 1) & 0xff;
    y = (y + s[x]) & 0xff;
    const tmp = s[x];
    s[x] = s[y];
    s[y] = tmp;
    out[k] = data[k] ^ s[(s[x] + s[y]) & 0xff];
  }
  return out;
}

function padPassword(password: string): Uint8Array {
  const bytes = new TextEncoder().encode(password);
  const padded = new Uint8Array(32);
  const take = Math.min(bytes.length, 32);
  padded.set(bytes.subarray(0, take), 0);
  if (take < 32) {
    padded.set(PADDING_BYTES.subarray(0, 32 - take), take);
  }
  return padded;
}

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, '0');
  }
  return s.toUpperCase();
}

export interface PdfPermissionFlags {
  print: boolean;
  modify: boolean;
  copy: boolean;
  annotate: boolean;
  fillForms: boolean;
  extractAccessibility: boolean;
  assemble: boolean;
  printHighRes: boolean;
}

export const DEFAULT_PERMISSIONS: PdfPermissionFlags = {
  print: true,
  modify: false,
  copy: false,
  annotate: false,
  fillForms: true,
  extractAccessibility: true,
  assemble: false,
  printHighRes: true,
};

/**
 * Computes signed 32-bit PDF /P permission value (PDF 1.7 Table 22).
 */
export function computePdfPermissions(p: PdfPermissionFlags): number {
  let bits = 0xfffff0c0 | 0; // Required bits 7-8 = 1, 13-32 = 1, 1-2 = 0
  if (p.print) bits |= 1 << 2; // bit 3
  if (p.modify) bits |= 1 << 3; // bit 4
  if (p.copy) bits |= 1 << 4; // bit 5
  if (p.annotate) bits |= 1 << 5; // bit 6
  if (p.fillForms) bits |= 1 << 8; // bit 9
  if (p.extractAccessibility) bits |= 1 << 9; // bit 10
  if (p.assemble) bits |= 1 << 10; // bit 11
  if (p.printHighRes) bits |= 1 << 11; // bit 12
  return bits | 0;
}

function computeOwnerKey(ownerPassword: string, userPassword: string): Uint8Array {
  const paddedOwner = padPassword(ownerPassword || userPassword);
  let hash = md5(paddedOwner);
  for (let i = 0; i < 50; i++) {
    hash = md5(hash);
  }
  const key = hash.subarray(0, 16);
  let result = padPassword(userPassword);
  for (let i = 0; i < 20; i++) {
    const iterKey = new Uint8Array(16);
    for (let k = 0; k < 16; k++) iterKey[k] = key[k] ^ i;
    result = rc4(iterKey, result);
  }
  return result;
}

function computeEncryptionKey(
  userPassword: string,
  ownerKey: Uint8Array,
  permissions: number,
  fileId: Uint8Array
): Uint8Array {
  const paddedUser = padPassword(userPassword);
  const permBytes = new Uint8Array(4);
  new DataView(permBytes.buffer).setInt32(0, permissions, true);
  const input = new Uint8Array(32 + 32 + 4 + fileId.length);
  input.set(paddedUser, 0);
  input.set(ownerKey, 32);
  input.set(permBytes, 64);
  input.set(fileId, 68);

  let hash = md5(input);
  for (let i = 0; i < 50; i++) {
    hash = md5(hash.subarray(0, 16));
  }
  return hash.subarray(0, 16);
}

function computeUserKey(encKey: Uint8Array, fileId: Uint8Array): Uint8Array {
  const input = new Uint8Array(PADDING_BYTES.length + fileId.length);
  input.set(PADDING_BYTES, 0);
  input.set(fileId, PADDING_BYTES.length);
  let result = md5(input);
  for (let i = 0; i < 20; i++) {
    const iterKey = new Uint8Array(16);
    for (let k = 0; k < 16; k++) iterKey[k] = encKey[k] ^ i;
    result = rc4(iterKey, result);
  }
  const out = new Uint8Array(32);
  out.set(result, 0);
  out.set(new Uint8Array(16), 16);
  return out;
}

function objectKey(encKey: Uint8Array, objNum: number, genNum: number): Uint8Array {
  const buf = new Uint8Array(encKey.length + 5);
  buf.set(encKey, 0);
  buf[encKey.length] = objNum & 0xff;
  buf[encKey.length + 1] = (objNum >> 8) & 0xff;
  buf[encKey.length + 2] = (objNum >> 16) & 0xff;
  buf[encKey.length + 3] = genNum & 0xff;
  buf[encKey.length + 4] = (genNum >> 8) & 0xff;
  return md5(buf);
}

function encryptObjectTree(
  obj: PDFObject,
  key: Uint8Array
): PDFObject {
  if (obj instanceof PDFString) {
    const plain = obj.asBytes();
    return PDFHexString.of(toHex(rc4(key, plain)));
  }
  if (obj instanceof PDFHexString) {
    const plain = obj.asBytes();
    return PDFHexString.of(toHex(rc4(key, plain)));
  }
  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) {
      const item = obj.get(i);
      const next = encryptObjectTree(item, key);
      if (next !== item) obj.set(i, next);
    }
    return obj;
  }
  if (obj instanceof PDFDict) {
    const entries = obj.entries();
    for (const [k, v] of entries) {
      const next = encryptObjectTree(v, key);
      if (next !== v) obj.set(k, next);
    }
    return obj;
  }
  if (obj instanceof PDFRawStream) {
    const entries = obj.dict.entries();
    for (const [k, v] of entries) {
      const next = encryptObjectTree(v, key);
      if (next !== v) obj.dict.set(k, next);
    }
    const encryptedContents = rc4(key, obj.contents);
    const clonedDict = obj.dict.clone();
    clonedDict.set(PDFName.of('Length'), PDFNumber.of(encryptedContents.length));
    return PDFRawStream.of(clonedDict, encryptedContents);
  }
  return obj;
}

/**
 * Encrypts a PDF byte buffer using PDF Standard Security Handler (RC4-128, V=2, R=3).
 */
export async function encryptPdfBytes(
  sourceBytes: Uint8Array,
  opts: {
    userPassword?: string;
    ownerPassword?: string;
    permissions?: PdfPermissionFlags;
    ignoreEncryption?: boolean;
  }
): Promise<Uint8Array> {
  // Normalize via pdf-lib with useObjectStreams: false so every stream is a PDFRawStream
  const initialDoc = await PDFDocument.load(sourceBytes, {
    ignoreEncryption: opts.ignoreEncryption ?? true,
  });
  const normalizedBytes = await initialDoc.save({ useObjectStreams: false });
  const doc = await PDFDocument.load(normalizedBytes);

  const userPassword = opts.userPassword ?? '';
  const ownerPassword = opts.ownerPassword || userPassword || cryptoRandomHex(12);
  const perms = computePdfPermissions(opts.permissions ?? DEFAULT_PERMISSIONS);

  const fileId = new Uint8Array(16);
  crypto.getRandomValues(fileId);
  const fileIdHex = toHex(fileId);

  const ownerKey = computeOwnerKey(ownerPassword, userPassword);
  const encKey = computeEncryptionKey(userPassword, ownerKey, perms, fileId);
  const userKey = computeUserKey(encKey, fileId);

  const entries = doc.context.enumerateIndirectObjects();
  for (const [ref, obj] of entries) {
    const key = objectKey(encKey, ref.objectNumber, ref.generationNumber);
    const encrypted = encryptObjectTree(obj, key);
    if (encrypted !== obj) {
      doc.context.assign(ref, encrypted);
    }
  }

  const encryptDict = doc.context.obj({
    Filter: PDFName.of('Standard'),
    V: PDFNumber.of(2),
    R: PDFNumber.of(3),
    Length: PDFNumber.of(128),
    P: PDFNumber.of(perms),
    O: PDFHexString.of(toHex(ownerKey)),
    U: PDFHexString.of(toHex(userKey)),
  });
  const encryptRef: PDFRef = doc.context.register(encryptDict);

  const idArray = PDFArray.withContext(doc.context);
  idArray.push(PDFHexString.of(fileIdHex));
  idArray.push(PDFHexString.of(fileIdHex));

  doc.context.trailerInfo.Encrypt = encryptRef;
  doc.context.trailerInfo.ID = idArray;

  return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}

function cryptoRandomHex(bytesLen: number): string {
  const b = new Uint8Array(bytesLen);
  crypto.getRandomValues(b);
  return toHex(b);
}
