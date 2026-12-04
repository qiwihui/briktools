export interface LoadedImage {
  img: HTMLImageElement;
  width: number;
  height: number;
  name: string;
  size: number;
  type: string;
}

export function loadImageFromBlob(
  blob: Blob,
  name = 'image.png'
): Promise<LoadedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        name,
        size: blob.size,
        type: blob.type || 'image/png',
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to decode image "${name}"`));
    };
    img.src = url;
  });
}

export function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

export function fileToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        canvas.toBlob(
          (fallback) => {
            if (fallback) resolve(fallback);
            else reject(new Error('Canvas export failed'));
          },
          'image/png'
        );
      },
      mime,
      quality
    );
  });
}

export async function copyCanvasToClipboard(
  canvas: HTMLCanvasElement
): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const blob = await canvasToBlob(canvas, 'image/png', 1);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export function extensionForMime(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/x-icon') return 'ico';
  return 'png';
}

export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspectRatio(w: number, h: number): string {
  if (!w || !h) return '—';
  const d = gcd(w, h);
  return `${Math.round(w / d)}:${Math.round(h / d)}`;
}

/**
 * Renders a source canvas onto a target canvas with optional H/V perspective tilt (-30..30).
 * Uses vertical/horizontal strip resampling so perspective distortion is visible and smooth.
 */
export function renderPerspectiveCanvas(
  source: HTMLCanvasElement,
  tiltH: number,
  tiltV: number
): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  if (Math.abs(tiltH) < 0.25 && Math.abs(tiltV) < 0.25) {
    return source;
  }

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  // First apply vertical tilt (top/bottom trapezoid) via horizontal strips
  const temp = document.createElement('canvas');
  temp.width = w;
  temp.height = h;
  const tCtx = temp.getContext('2d');
  if (!tCtx) return source;

  const vFactor = clamp(tiltV / 100, -0.42, 0.42);
  if (Math.abs(vFactor) > 0.002) {
    for (let y = 0; y < h; y++) {
      const t = h > 1 ? y / (h - 1) - 0.5 : 0; // -0.5 to 0.5
      const scaleX = 1 - t * vFactor * 2;
      const drawW = Math.max(1, w * scaleX);
      const dx = (w - drawW) / 2;
      tCtx.drawImage(source, 0, y, w, 1, dx, y, drawW, 1);
    }
  } else {
    tCtx.drawImage(source, 0, 0);
  }

  // Then apply horizontal tilt (left/right trapezoid) via vertical strips
  const hFactor = clamp(tiltH / 100, -0.42, 0.42);
  if (Math.abs(hFactor) > 0.002) {
    for (let x = 0; x < w; x++) {
      const t = w > 1 ? x / (w - 1) - 0.5 : 0;
      const scaleY = 1 - t * hFactor * 2;
      const drawH = Math.max(1, h * scaleY);
      const dy = (h - drawH) / 2;
      ctx.drawImage(temp, x, 0, 1, h, x, dy, 1, drawH);
    }
  } else {
    ctx.drawImage(temp, 0, 0);
  }

  return out;
}

/**
 * Builds a valid multi-size binary Windows .ico file containing PNG payloads.
 */
export async function encodeIcoFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  sizes: number[] = [16, 32, 48, 64]
): Promise<Blob> {
  const pngBuffers: { size: number; data: Uint8Array }[] = [];

  for (const size of sizes) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) continue;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, 0, 0, size, size);
    const blob = await canvasToBlob(c, 'image/png', 1);
    const ab = await blob.arrayBuffer();
    pngBuffers.push({ size, data: new Uint8Array(ab) });
  }

  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  const totalPayload = pngBuffers.reduce((sum, item) => sum + item.data.byteLength, 0);
  const out = new Uint8Array(headerSize + totalPayload);
  const view = new DataView(out.buffer);

  // ICONDIR
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // 1 = ICO
  view.setUint16(4, count, true);

  let offset = headerSize;
  pngBuffers.forEach((item, index) => {
    const entryOffset = 6 + index * 16;
    const dimByte = item.size >= 256 ? 0 : item.size;
    view.setUint8(entryOffset, dimByte); // width
    view.setUint8(entryOffset + 1, dimByte); // height
    view.setUint8(entryOffset + 2, 0); // palette color count
    view.setUint8(entryOffset + 3, 0); // reserved
    view.setUint16(entryOffset + 4, 1, true); // color planes
    view.setUint16(entryOffset + 6, 32, true); // bits per pixel
    view.setUint32(entryOffset + 8, item.data.byteLength, true); // payload size
    view.setUint32(entryOffset + 12, offset, true); // payload offset

    out.set(item.data, offset);
    offset += item.data.byteLength;
  });

  return new Blob([out], { type: 'image/x-icon' });
}

export function createSampleGradientCanvas(width = 960, height = 640): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#3554f5');
  grad.addColorStop(0.5, '#8196f5');
  grad.addColorStop(1, '#fa9387');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(width * 0.25, height * 0.35, Math.min(width, height) * 0.22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(250,221,124,0.45)';
  ctx.beginPath();
  ctx.arc(width * 0.72, height * 0.65, Math.min(width, height) * 0.28, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1f1e1a';
  ctx.font = '900 44px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('JELLY TOOLS SAMPLE', width / 2, height / 2);
  return c;
}
