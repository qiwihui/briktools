/**
 * Pure-JS GIF87a / GIF89a binary parser and frame compositor.
 * Extracts individual composited RGBA frames + per-frame delay without external dependencies.
 */

export interface DecodedGifFrame {
  index: number;
  width: number;
  height: number;
  delayMs: number;
  dataUrl: string;
  blob: Blob;
}

function readSubBlocks(bytes: Uint8Array, startOffset: number): { data: Uint8Array; nextOffset: number } {
  const chunks: Uint8Array[] = [];
  let offset = startOffset;
  let total = 0;
  while (offset < bytes.length) {
    const len = bytes[offset++];
    if (len === 0) break;
    const end = Math.min(offset + len, bytes.length);
    const slice = bytes.subarray(offset, end);
    chunks.push(slice);
    total += slice.length;
    offset = end;
  }
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  return { data: merged, nextOffset: offset };
}

function lzwDecode(minCodeSize: number, data: Uint8Array, pixelCount: number): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);

  const resetTable = () => {
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
    for (let i = 0; i < clearCode; i++) {
      prefix[i] = -1;
      suffix[i] = i;
    }
  };
  resetTable();

  const output = new Uint8Array(pixelCount);
  let outPos = 0;

  let bitBuffer = 0;
  let bitCount = 0;
  let bytePos = 0;

  const readCode = (): number => {
    while (bitCount < codeSize && bytePos < data.length) {
      bitBuffer |= data[bytePos++] << bitCount;
      bitCount += 8;
    }
    if (bitCount < codeSize) return eoiCode;
    const code = bitBuffer & ((1 << codeSize) - 1);
    bitBuffer >>= codeSize;
    bitCount -= codeSize;
    return code;
  };

  let prevCode = -1;
  let firstChar = 0;

  while (outPos < pixelCount) {
    const code = readCode();
    if (code === eoiCode) break;
    if (code === clearCode) {
      resetTable();
      prevCode = -1;
      continue;
    }

    let inCode = code;
    let stackTop = 0;

    if (code >= nextCode) {
      if (prevCode === -1) break;
      stack[stackTop++] = firstChar;
      inCode = prevCode;
    }

    while (inCode >= clearCode && stackTop < 4096) {
      stack[stackTop++] = suffix[inCode];
      inCode = prefix[inCode];
    }
    firstChar = suffix[inCode];
    stack[stackTop++] = firstChar;

    while (stackTop > 0 && outPos < pixelCount) {
      output[outPos++] = stack[--stackTop];
    }

    if (prevCode !== -1 && nextCode < 4096) {
      prefix[nextCode] = prevCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode === 1 << codeSize && codeSize < 12) {
        codeSize++;
      }
    }
    prevCode = code;
  }

  return output;
}

function deinterlace(indices: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(indices.length);
  const starts = [0, 4, 2, 1];
  const steps = [8, 8, 4, 2];
  let srcRow = 0;
  for (let pass = 0; pass < 4; pass++) {
    for (let y = starts[pass]; y < h; y += steps[pass]) {
      out.set(indices.subarray(srcRow * w, (srcRow + 1) * w), y * w);
      srcRow++;
    }
  }
  return out;
}

export async function decodeGifFrames(file: File): Promise<{
  width: number;
  height: number;
  frames: DecodedGifFrame[];
}> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);

  if (bytes.length < 13) {
    throw new Error('File is too small to be a GIF');
  }
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2]);
  if (header !== 'GIF') {
    throw new Error('Not a valid GIF file (missing GIF header)');
  }

  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  const packed = bytes[10];
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;

  let offset = 13;
  let gct: Uint8Array | null = null;
  if (hasGct) {
    gct = bytes.subarray(offset, offset + gctSize * 3);
    offset += gctSize * 3;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = width;
  frameCanvas.height = height;
  const frameCtx = frameCanvas.getContext('2d');
  if (!frameCtx) throw new Error('Canvas 2D context unavailable');

  let gceDelayCs = 10;
  let gceDisposal = 0;
  let gceHasTrans = false;
  let gceTransIndex = 0;

  const frames: DecodedGifFrame[] = [];
  let prevImageData: ImageData | null = null;

  while (offset < bytes.length) {
    const block = bytes[offset++];
    if (block === 0x3b) break; // Trailer

    if (block === 0x21) {
      // Extension
      const label = bytes[offset++];
      if (label === 0xf9) {
        // Graphic Control Extension
        const size = bytes[offset++];
        if (size === 4 && offset + 4 <= bytes.length) {
          const gcePacked = bytes[offset];
          gceDisposal = (gcePacked >> 2) & 0x07;
          gceHasTrans = (gcePacked & 0x01) !== 0;
          gceDelayCs = bytes[offset + 1] | (bytes[offset + 2] << 8);
          gceTransIndex = bytes[offset + 3];
        }
        offset += size;
        if (bytes[offset] === 0) offset++;
      } else {
        const sub = readSubBlocks(bytes, offset + (label === 0xff || label === 0x01 ? bytes[offset] + 1 : 0));
        offset = sub.nextOffset;
      }
      continue;
    }

    if (block === 0x2c) {
      // Image Descriptor
      const left = bytes[offset] | (bytes[offset + 1] << 8);
      const top = bytes[offset + 2] | (bytes[offset + 3] << 8);
      const fw = bytes[offset + 4] | (bytes[offset + 5] << 8);
      const fh = bytes[offset + 6] | (bytes[offset + 7] << 8);
      const imgPacked = bytes[offset + 8];
      offset += 9;

      const hasLct = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = hasLct ? 1 << ((imgPacked & 0x07) + 1) : 0;

      let palette = gct;
      if (hasLct) {
        palette = bytes.subarray(offset, offset + lctSize * 3);
        offset += lctSize * 3;
      }

      const minCodeSize = bytes[offset++];
      const sub = readSubBlocks(bytes, offset);
      offset = sub.nextOffset;

      if (!palette || fw <= 0 || fh <= 0) continue;

      if (gceDisposal === 3) {
        prevImageData = ctx.getImageData(0, 0, width, height);
      }

      let indices = lzwDecode(minCodeSize, sub.data, fw * fh);
      if (interlaced) {
        indices = deinterlace(indices, fw, fh);
      }

      const patch = frameCtx.createImageData(fw, fh);
      const pd = patch.data;
      for (let i = 0; i < fw * fh; i++) {
        const idx = indices[i];
        const o = i * 4;
        if (gceHasTrans && idx === gceTransIndex) {
          pd[o + 3] = 0;
        } else {
          const p = idx * 3;
          pd[o] = palette[p] ?? 0;
          pd[o + 1] = palette[p + 1] ?? 0;
          pd[o + 2] = palette[p + 2] ?? 0;
          pd[o + 3] = 255;
        }
      }

      const patchCanvas = document.createElement('canvas');
      patchCanvas.width = fw;
      patchCanvas.height = fh;
      patchCanvas.getContext('2d')?.putImageData(patch, 0, 0);
      ctx.drawImage(patchCanvas, left, top);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Frame encode failed'))), 'image/png');
      });
      const dataUrl = canvas.toDataURL('image/png');

      frames.push({
        index: frames.length,
        width,
        height,
        delayMs: Math.max(20, (gceDelayCs || 10) * 10),
        dataUrl,
        blob,
      });

      if (gceDisposal === 2) {
        ctx.clearRect(left, top, fw, fh);
      } else if (gceDisposal === 3 && prevImageData) {
        ctx.putImageData(prevImageData, 0, 0);
      }

      // Reset GCE defaults for next frame
      gceDelayCs = 10;
      gceDisposal = 0;
      gceHasTrans = false;
      gceTransIndex = 0;
      prevImageData = null;
    }
  }

  return { width, height, frames };
}
