export type WavBitDepth = 16 | 24 | 32;

export function baseFileName(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs.toFixed(2)}`;
}

export function getAudioContextCtor(): typeof AudioContext {
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = w.AudioContext || w.webkitAudioContext;
  if (!Ctor) {
    throw new Error('Web Audio API is not supported in this browser.');
  }
  return Ctor;
}

export async function decodeMediaFileToAudioBuffer(file: File): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer();
  const Ctx = getAudioContextCtor();
  const ctx = new Ctx();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function createBufferFromChannels(
  channels: Float32Array[],
  sampleRate: number
): AudioBuffer {
  const numChannels = Math.max(1, channels.length);
  const length = Math.max(1, channels[0]?.length ?? 1);
  const buffer = new AudioBuffer({
    numberOfChannels: numChannels,
    length,
    sampleRate,
  });
  for (let ch = 0; ch < numChannels; ch++) {
    const src = channels[ch];
    if (src) {
      const copy = new Float32Array(length);
      copy.set(src.subarray(0, length));
      buffer.copyToChannel(copy, ch);
    }
  }
  return buffer;
}

export function extractChannels(buffer: AudioBuffer): Float32Array[] {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    channels.push(new Float32Array(buffer.getChannelData(ch)));
  }
  return channels;
}

export async function resampleAudioBuffer(
  buffer: AudioBuffer,
  targetSampleRate: number,
  targetChannels: number = buffer.numberOfChannels
): Promise<AudioBuffer> {
  const outChannels = Math.max(1, Math.min(2, targetChannels));
  if (
    buffer.sampleRate === targetSampleRate &&
    buffer.numberOfChannels === outChannels
  ) {
    return buffer;
  }
  const frameCount = Math.max(1, Math.round(buffer.duration * targetSampleRate));
  const offline = new OfflineAudioContext(outChannels, frameCount, targetSampleRate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start(0);
  return await offline.startRendering();
}

export function audioBufferToWavBlob(
  buffer: AudioBuffer,
  bitDepth: WavBitDepth = 16
): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM / IEEE Float fmt chunk size
  view.setUint16(20, bitDepth === 32 ? 3 : 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  if (bitDepth === 16) {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const s = Math.max(-1, Math.min(1, channelData[ch][i]));
        const intVal = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
        view.setInt16(offset, Math.max(-32768, Math.min(32767, intVal)), true);
        offset += 2;
      }
    }
  } else if (bitDepth === 24) {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const s = Math.max(-1, Math.min(1, channelData[ch][i]));
        const raw = s < 0 ? Math.round(s * 8388608) : Math.round(s * 8388607);
        const clamped = Math.max(-8388608, Math.min(8388607, raw));
        view.setUint8(offset, clamped & 0xff);
        view.setUint8(offset + 1, (clamped >> 8) & 0xff);
        view.setUint8(offset + 2, (clamped >> 16) & 0xff);
        offset += 3;
      }
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        view.setFloat32(offset, channelData[ch][i], true);
        offset += 4;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export interface AudioStats {
  duration: number;
  sampleRate: number;
  channels: number;
  length: number;
  peak: number;
  peakDb: number;
  rms: number;
  rmsDb: number;
  dcOffset: number;
  dynamicRangeDb: number;
  clippedSamples: number;
}

export function analyzeAudioBuffer(buffer: AudioBuffer): AudioStats {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  let peak = 0;
  let sumSq = 0;
  let sum = 0;
  let clippedSamples = 0;
  const totalSamples = numChannels * length;

  for (let ch = 0; ch < numChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const s = data[i];
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
      if (abs >= 0.9999) clippedSamples++;
      sumSq += s * s;
      sum += s;
    }
  }

  const rms = totalSamples > 0 ? Math.sqrt(sumSq / totalSamples) : 0;
  const dcOffset = totalSamples > 0 ? sum / totalSamples : 0;
  const peakDb = peak > 1e-8 ? 20 * Math.log10(peak) : -160;
  const rmsDb = rms > 1e-8 ? 20 * Math.log10(rms) : -160;

  return {
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: numChannels,
    length,
    peak,
    peakDb,
    rms,
    rmsDb,
    dcOffset,
    dynamicRangeDb: Math.max(0, peakDb - rmsDb),
    clippedSamples,
  };
}

/**
 * In-place Radix-2 Cooley-Tukey FFT.
 * `re` and `im` must have identical power-of-2 length.
 */
export function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + half;
        const oddRe = re[oddIdx] * wRe - im[oddIdx] * wIm;
        const oddIm = re[oddIdx] * wIm + im[oddIdx] * wRe;
        re[oddIdx] = re[evenIdx] - oddRe;
        im[oddIdx] = im[evenIdx] - oddIm;
        re[evenIdx] += oddRe;
        im[evenIdx] += oddIm;
        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Pitch-preserving time-scale modification using WSOLA (Waveform Similarity Overlap-Add).
 * `tempo` > 1 speeds up (shorter duration); `tempo` < 1 slows down (longer duration).
 */
export function timeStretchWSOLA(
  buffer: AudioBuffer,
  tempo: number
): AudioBuffer {
  const clampedTempo = Math.max(0.25, Math.min(4, tempo));
  if (Math.abs(clampedTempo - 1) < 0.001) return buffer;

  const numChannels = buffer.numberOfChannels;
  const inLen = buffer.length;
  const sampleRate = buffer.sampleRate;
  const channels = extractChannels(buffer);

  const frameSize = 2048;
  const halfFrame = frameSize >> 1;
  const synHop = 512;
  const anaHop = synHop * clampedTempo;
  const searchRadius = 256;

  if (inLen < frameSize + searchRadius) {
    return buffer;
  }

  const outLen = Math.max(frameSize, Math.round(inLen / clampedTempo));
  const outChannels = Array.from({ length: numChannels }, () => new Float32Array(outLen));
  const norm = new Float32Array(outLen);

  const window = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (frameSize - 1)));
  }

  const refChannel = channels[0];

  // Copy initial frame
  for (let ch = 0; ch < numChannels; ch++) {
    for (let i = 0; i < frameSize && i < outLen; i++) {
      outChannels[ch][i] += channels[ch][i] * window[i];
    }
  }
  for (let i = 0; i < frameSize && i < outLen; i++) {
    norm[i] += window[i];
  }

  let prevInPos = 0;
  let outPos = synHop;
  let stepIdx = 1;

  while (outPos + frameSize <= outLen) {
    const nominalIn = Math.round(stepIdx * anaHop);
    if (nominalIn + frameSize >= inLen) break;

    // Natural continuation of previous frame in input
    const naturalPos = Math.min(inLen - frameSize - 1, prevInPos + synHop);
    const minSearch = Math.max(0, nominalIn - searchRadius);
    const maxSearch = Math.min(inLen - frameSize - 1, nominalIn + searchRadius);

    let bestOffset = nominalIn;
    let bestScore = -Infinity;

    // Coarse-to-fine search on channel 0 for waveform alignment
    for (let cand = minSearch; cand <= maxSearch; cand += 4) {
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (let k = 0; k < halfFrame; k += 4) {
        const a = refChannel[naturalPos + k];
        const b = refChannel[cand + k];
        num += a * b;
        denA += a * a;
        denB += b * b;
      }
      const denom = Math.sqrt(denA * denB) + 1e-9;
      const score = num / denom;
      if (score > bestScore) {
        bestScore = score;
        bestOffset = cand;
      }
    }

    const fineStart = Math.max(minSearch, bestOffset - 3);
    const fineEnd = Math.min(maxSearch, bestOffset + 3);
    for (let cand = fineStart; cand <= fineEnd; cand++) {
      let num = 0;
      let denA = 0;
      let denB = 0;
      for (let k = 0; k < halfFrame; k += 2) {
        const a = refChannel[naturalPos + k];
        const b = refChannel[cand + k];
        num += a * b;
        denA += a * a;
        denB += b * b;
      }
      const denom = Math.sqrt(denA * denB) + 1e-9;
      const score = num / denom;
      if (score > bestScore) {
        bestScore = score;
        bestOffset = cand;
      }
    }

    for (let ch = 0; ch < numChannels; ch++) {
      const src = channels[ch];
      const dst = outChannels[ch];
      for (let i = 0; i < frameSize; i++) {
        dst[outPos + i] += src[bestOffset + i] * window[i];
      }
    }
    for (let i = 0; i < frameSize; i++) {
      norm[outPos + i] += window[i];
    }

    prevInPos = bestOffset;
    outPos += synHop;
    stepIdx++;
  }

  for (let i = 0; i < outLen; i++) {
    const w = norm[i];
    if (w > 1e-6) {
      for (let ch = 0; ch < numChannels; ch++) {
        outChannels[ch][i] /= w;
      }
    }
  }

  return createBufferFromChannels(outChannels, sampleRate);
}

/**
 * Resample channels linearly to change pitch & duration by `rate`
 * (`rate` > 1 shortens duration and raises pitch).
 */
export function resampleBufferLinear(
  buffer: AudioBuffer,
  rate: number,
  targetLength?: number
): AudioBuffer {
  const numChannels = buffer.numberOfChannels;
  const inLen = buffer.length;
  const outLen = targetLength ?? Math.max(1, Math.round(inLen / rate));
  const channels = extractChannels(buffer);
  const outChannels = Array.from({ length: numChannels }, () => new Float32Array(outLen));

  for (let ch = 0; ch < numChannels; ch++) {
    const src = channels[ch];
    const dst = outChannels[ch];
    for (let i = 0; i < outLen; i++) {
      const pos = i * rate;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = idx < inLen ? src[idx] : 0;
      const s1 = idx + 1 < inLen ? src[idx + 1] : s0;
      dst[i] = s0 + (s1 - s0) * frac;
    }
  }

  return createBufferFromChannels(outChannels, buffer.sampleRate);
}

export function drawWaveformCanvas(
  canvas: HTMLCanvasElement,
  buffer: AudioBuffer,
  opts: {
    style?: 'bars' | 'line' | 'mirror';
    waveColor?: string;
    bgColor?: string;
    progress?: number;
    zoom?: number;
    scrollOffset?: number;
    trimStartFrac?: number;
    trimEndFrac?: number;
    fadeInFrac?: number;
    fadeOutFrac?: number;
  } = {}
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const {
    style = 'mirror',
    waveColor = '#111111',
    bgColor = '#ffffff',
    progress = -1,
    zoom = 1,
    scrollOffset = 0,
    trimStartFrac,
    trimEndFrac,
    fadeInFrac,
    fadeOutFrac,
  } = opts;

  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  // Mix channels for display
  const len = buffer.length;
  const numCh = buffer.numberOfChannels;
  const ch0 = buffer.getChannelData(0);
  const ch1 = numCh > 1 ? buffer.getChannelData(1) : null;

  const visibleSamples = Math.max(1, Math.floor(len / Math.max(1, zoom)));
  const maxStart = Math.max(0, len - visibleSamples);
  const startSample = Math.round(Math.max(0, Math.min(1, scrollOffset)) * maxStart);

  // Center line
  ctx.strokeStyle = 'rgba(128,128,128,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  const midY = h / 2;
  const amp = h * 0.44;

  if (style === 'line') {
    ctx.strokeStyle = waveColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
      const sIdx = Math.min(
        len - 1,
        startSample + Math.floor((x / w) * visibleSamples)
      );
      const val = ch1 ? 0.5 * (ch0[sIdx] + ch1[sIdx]) : ch0[sIdx];
      const y = midY - val * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    const barStep = style === 'bars' ? 4 : 2;
    const barWidth = style === 'bars' ? 3 : 1.5;
    ctx.fillStyle = waveColor;

    for (let x = 0; x < w; x += barStep) {
      const segStart = startSample + Math.floor((x / w) * visibleSamples);
      const segEnd = Math.min(
        len,
        startSample + Math.floor(((x + barStep) / w) * visibleSamples) + 1
      );
      let min = 1;
      let max = -1;
      const step = Math.max(1, Math.floor((segEnd - segStart) / 64));
      for (let i = segStart; i < segEnd; i += step) {
        const val = ch1 ? 0.5 * (ch0[i] + ch1[i]) : ch0[i];
        if (val < min) min = val;
        if (val > max) max = val;
      }
      if (min > max) {
        min = 0;
        max = 0;
      }
      if (style === 'bars') {
        const peak = Math.max(Math.abs(min), Math.abs(max));
        const bh = Math.max(2, peak * amp * 2);
        ctx.fillRect(x, midY - bh / 2, barWidth, bh);
      } else {
        const top = midY - max * amp;
        const bottom = midY - min * amp;
        ctx.fillRect(x, top, barWidth, Math.max(2, bottom - top));
      }
    }
  }

  // Trim overlays
  if (trimStartFrac !== undefined && trimEndFrac !== undefined) {
    const sx = trimStartFrac * w;
    const ex = trimEndFrac * w;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    if (sx > 0) ctx.fillRect(0, 0, sx, h);
    if (ex < w) ctx.fillRect(ex, 0, w - ex, h);

    ctx.strokeStyle = '#ff3b30';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
    ctx.moveTo(ex, 0);
    ctx.lineTo(ex, h);
    ctx.stroke();
  }

  // Fade envelope overlay
  if (fadeInFrac !== undefined || fadeOutFrac !== undefined) {
    const fi = Math.max(0, Math.min(0.5, fadeInFrac ?? 0)) * w;
    const fo = Math.max(0, Math.min(0.5, fadeOutFrac ?? 0)) * w;
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(fi, 10);
    ctx.lineTo(w - fo, 10);
    ctx.lineTo(w, midY);
    ctx.stroke();
  }

  // Playback progress cursor
  if (progress >= 0 && progress <= 1) {
    const viewStartFrac = startSample / len;
    const viewSpanFrac = visibleSamples / len;
    const localProgress = (progress - viewStartFrac) / viewSpanFrac;
    if (localProgress >= 0 && localProgress <= 1) {
      const px = localProgress * w;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
  }
}
