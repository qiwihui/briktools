import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileAudio,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import { formatBytes } from '../../store/fileDetector';
import {
  BrutalButton,
  BrutalCard,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import {
  analyzeAudioBuffer,
  audioBufferToWavBlob,
  baseFileName,
  createBufferFromChannels,
  decodeMediaFileToAudioBuffer,
  drawWaveformCanvas,
  extractChannels,
  fftRadix2,
  formatDuration,
  getAudioContextCtor,
  resampleAudioBuffer,
  resampleBufferLinear,
  timeStretchWSOLA,
  type WavBitDepth,
} from './audioUtils';

type AudioMode =
  | 'audio-inspector'
  | 'audio-waveform'
  | 'audio-trimmer'
  | 'audio-spectrogram'
  | 'extract-audio'
  | 'audio-volume'
  | 'audio-fade'
  | 'audio-speed'
  | 'audio-tempo'
  | 'audio-pitch'
  | 'reverse-audio'
  | 'normalize-audio'
  | 'remove-silence'
  | 'stereo-to-mono'
  | 'audio-converter'
  | 'audio-joiner';

interface LoadedAudioTrack {
  id: string;
  file: File;
  buffer: AudioBuffer;
}

const VALID_MODES: AudioMode[] = [
  'audio-inspector',
  'audio-waveform',
  'audio-trimmer',
  'audio-spectrogram',
  'extract-audio',
  'audio-volume',
  'audio-fade',
  'audio-speed',
  'audio-tempo',
  'audio-pitch',
  'reverse-audio',
  'normalize-audio',
  'remove-silence',
  'stereo-to-mono',
  'audio-converter',
  'audio-joiner',
];

function resolveAudioMode(tool: ToolEngineProps['tool']): AudioMode {
  const raw = (tool.preset?.mode as string) || tool.slug;
  return VALID_MODES.includes(raw as AudioMode) ? (raw as AudioMode) : 'audio-inspector';
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function spectrogramColor(
  norm: number,
  palette: 'inferno' | 'viridis' | 'grayscale' | 'cyan'
): [number, number, number] {
  const t = Math.max(0, Math.min(1, norm));
  if (palette === 'grayscale') {
    const v = Math.round(t * 255);
    return [v, v, v];
  }
  if (palette === 'cyan') {
    return [
      Math.round(Math.pow(t, 2.2) * 255),
      Math.round(Math.pow(t, 0.85) * 225),
      Math.round(Math.min(1, t * 1.4) * 255),
    ];
  }
  if (palette === 'viridis') {
    const r = Math.round(255 * Math.max(0, Math.min(1, -0.35 + 1.45 * t * t)));
    const g = Math.round(255 * Math.max(0, Math.min(1, 0.02 + 0.9 * t)));
    const b = Math.round(255 * Math.max(0, Math.min(1, 0.35 + 0.65 * Math.sin(t * Math.PI))));
    return [r, g, b];
  }
  // Inferno-like
  const r = Math.round(255 * Math.min(1, t * 2.1));
  const g = Math.round(255 * Math.max(0, Math.min(1, (t - 0.32) * 1.65)));
  const b = Math.round(
    255 * Math.max(0, Math.min(1, t < 0.5 ? t * 1.3 : 0.65 - (t - 0.5) * 0.4 + Math.max(0, t - 0.85) * 4))
  );
  return [r, g, b];
}

const AudioProcessorEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
  onRegisterActions,
}) => {
  const { showToast, resolvedTheme } = useApp();
  const mode = useMemo(() => resolveAudioMode(tool), [tool]);

  // Single-file state
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceBuffer, setSourceBuffer] = useState<AudioBuffer | null>(null);
  const [processedBuffer, setProcessedBuffer] = useState<AudioBuffer | null>(null);
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Multi-file joiner state
  const [tracks, setTracks] = useState<LoadedAudioTrack[]>([]);
  const [joinGapSec, setJoinGapSec] = useState(0);
  const joinInputRef = useRef<HTMLInputElement | null>(null);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const playCtxRef = useRef<AudioContext | null>(null);
  const playSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playStartTimeRef = useRef(0);
  const playDurationRef = useRef(0);
  const playRafRef = useRef<number | null>(null);

  // Mode-specific parameters
  // Waveform
  const [waveStyle, setWaveStyle] = useState<'mirror' | 'bars' | 'line'>('mirror');
  const [waveColor, setWaveColor] = useState('#111111');
  const [waveBgColor, setWaveBgColor] = useState('#ffffff');
  const [waveZoom, setWaveZoom] = useState(1);
  const [waveScroll, setWaveScroll] = useState(0);

  // Trimmer
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(1);
  const [trimFadeEdges, setTrimFadeEdges] = useState(true);

  // Spectrogram
  const [fftSize, setFftSize] = useState<512 | 1024 | 2048 | 4096>(1024);
  const [specPalette, setSpecPalette] = useState<'inferno' | 'viridis' | 'grayscale' | 'cyan'>('inferno');
  const [specScale, setSpecScale] = useState<'linear' | 'log'>('linear');
  const [specFloorDb, setSpecFloorDb] = useState(-80);

  // Extract audio
  const [wavBitDepth, setWavBitDepth] = useState<WavBitDepth>(16);

  // Volume
  const [gainPercent, setGainPercent] = useState(125);
  const [softLimiter, setSoftLimiter] = useState(true);

  // Fade
  const [fadeInSec, setFadeInSec] = useState(1);
  const [fadeOutSec, setFadeOutSec] = useState(1.5);
  const [fadeCurve, setFadeCurve] = useState<'linear' | 'exponential' | 's-curve'>('s-curve');

  // Speed / Tempo / Pitch
  const [speedFactor, setSpeedFactor] = useState(1.25);
  const [tempoFactor, setTempoFactor] = useState(1.15);
  const [pitchSemitones, setPitchSemitones] = useState(3);

  // Normalize
  const [normMode, setNormMode] = useState<'peak' | 'rms'>('peak');
  const [normTargetDb, setNormTargetDb] = useState(-1);
  const [normLimiter, setNormLimiter] = useState(true);
  const [appliedGainDb, setAppliedGainDb] = useState<number>(0);

  // Remove silence
  const [silenceThresholdDb, setSilenceThresholdDb] = useState(-40);
  const [silenceMinMs, setSilenceMinMs] = useState(300);
  const [silencePadMs, setSilencePadMs] = useState(50);
  const [silenceRegionsCount, setSilenceRegionsCount] = useState(0);

  // Stereo to mono
  const [monoMode, setMonoMode] = useState<'average' | 'left' | 'right' | 'side'>('average');

  // Converter
  const [convFormat, setConvFormat] = useState<'wav-16' | 'wav-24' | 'wav-32' | 'webm-opus'>('wav-16');
  const [convSampleRate, setConvSampleRate] = useState<number>(0); // 0 = original
  const [convChannels, setConvChannels] = useState<number>(0); // 0 = original
  const [encodingWebm, setEncodingWebm] = useState(false);
  const [webmProgress, setWebmProgress] = useState(0);
  const webmAbortRef = useRef<(() => void) | null>(null);

  // Canvas refs
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopPlayback = useCallback(() => {
    if (playRafRef.current !== null) {
      cancelAnimationFrame(playRafRef.current);
      playRafRef.current = null;
    }
    if (playSourceRef.current) {
      try {
        playSourceRef.current.stop();
        playSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      playSourceRef.current = null;
    }
    setIsPlaying(false);
    setPlayProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      webmAbortRef.current?.();
      if (playCtxRef.current && playCtxRef.current.state !== 'closed') {
        void playCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopPlayback]);

  // Reset theme-aware default colors for waveform when theme toggles
  useEffect(() => {
    if (resolvedTheme === 'dark') {
      setWaveColor((c) => (c === '#111111' ? '#38bdf8' : c));
      setWaveBgColor((c) => (c === '#ffffff' ? '#141416' : c));
    } else {
      setWaveColor((c) => (c === '#38bdf8' ? '#111111' : c));
      setWaveBgColor((c) => (c === '#141416' ? '#ffffff' : c));
    }
  }, [resolvedTheme]);

  const handleLoadFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      stopPlayback();
      setErrorMsg(null);
      setLoading(true);
      onStatusChange?.('Decoding audio...');
      try {
        if (mode === 'audio-joiner') {
          const decoded: LoadedAudioTrack[] = [];
          for (const f of files) {
            const buf = await decodeMediaFileToAudioBuffer(f);
            decoded.push({ id: uid(), file: f, buffer: buf });
          }
          setTracks((prev) => [...prev, ...decoded]);
          onStatusChange?.(`Loaded ${decoded.length} track(s)`);
        } else {
          const f = files[0];
          const buf = await decodeMediaFileToAudioBuffer(f);
          setSourceFile(f);
          setSourceBuffer(buf);
          setProcessedBuffer(buf);
          setTrimStart(0);
          setTrimEnd(Number(buf.duration.toFixed(2)));
          setFadeInSec(Math.min(1, Number((buf.duration * 0.15).toFixed(2))));
          setFadeOutSec(Math.min(1.5, Number((buf.duration * 0.2).toFixed(2))));
          onStatusChange?.(`Loaded ${f.name} (${formatDuration(buf.duration)})`);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not decode audio track from this file.';
        setErrorMsg(msg);
        showToast('Failed to decode audio');
        onStatusChange?.('Decode error');
      } finally {
        setLoading(false);
      }
    },
    [mode, onStatusChange, showToast, stopPlayback]
  );

  // Compute processed AudioBuffer whenever source or mode parameters change
  useEffect(() => {
    if (mode === 'audio-joiner') {
      if (tracks.length === 0) {
        setProcessedBuffer(null);
        return;
      }
      let cancelled = false;
      setProcessing(true);
      const timer = window.setTimeout(async () => {
        try {
          const targetRate = Math.max(...tracks.map((t) => t.buffer.sampleRate), 44100);
          const targetCh = Math.min(
            2,
            Math.max(...tracks.map((t) => t.buffer.numberOfChannels), 1)
          );
          const resampled = await Promise.all(
            tracks.map((t) => resampleAudioBuffer(t.buffer, targetRate, targetCh))
          );
          if (cancelled) return;

          const gapSamples = Math.round(joinGapSec * targetRate);
          let totalFrames = 0;
          resampled.forEach((b, idx) => {
            totalFrames += b.length;
            if (idx > 0) {
              totalFrames += gapSamples;
            }
          });
          totalFrames = Math.max(1, totalFrames);

          const outChannels = Array.from(
            { length: targetCh },
            () => new Float32Array(totalFrames)
          );

          let writePos = 0;
          resampled.forEach((b, idx) => {
            if (idx > 0 && gapSamples < 0) {
              const overlap = Math.min(Math.abs(gapSamples), writePos, b.length);
              writePos -= overlap;
              for (let ch = 0; ch < targetCh; ch++) {
                const src = b.getChannelData(ch);
                const dst = outChannels[ch];
                for (let i = 0; i < b.length; i++) {
                  if (i < overlap) {
                    const fadeIn = i / Math.max(1, overlap);
                    const fadeOut = 1 - fadeIn;
                    dst[writePos + i] = dst[writePos + i] * fadeOut + src[i] * fadeIn;
                  } else {
                    dst[writePos + i] = src[i];
                  }
                }
              }
              writePos += b.length;
            } else {
              if (idx > 0 && gapSamples > 0) {
                writePos += gapSamples;
              }
              for (let ch = 0; ch < targetCh; ch++) {
                outChannels[ch].set(b.getChannelData(ch), writePos);
              }
              writePos += b.length;
            }
          });

          if (!cancelled) {
            setProcessedBuffer(createBufferFromChannels(outChannels, targetRate));
          }
        } catch (err) {
          if (!cancelled) {
            setErrorMsg(err instanceof Error ? err.message : 'Join failed');
          }
        } finally {
          if (!cancelled) setProcessing(false);
        }
      }, 60);

      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    if (!sourceBuffer) {
      setProcessedBuffer(null);
      return;
    }

    let cancelled = false;
    setProcessing(true);

    const timer = window.setTimeout(async () => {
      try {
        let result: AudioBuffer = sourceBuffer;

        if (mode === 'audio-trimmer') {
          const sr = sourceBuffer.sampleRate;
          const sIdx = Math.max(0, Math.min(sourceBuffer.length - 1, Math.floor(trimStart * sr)));
          const eIdx = Math.max(sIdx + 1, Math.min(sourceBuffer.length, Math.floor(trimEnd * sr)));
          const len = eIdx - sIdx;
          const fadeSamples = trimFadeEdges ? Math.min(Math.floor(0.015 * sr), Math.floor(len / 4)) : 0;
          const chs = extractChannels(sourceBuffer).map((ch) => {
            const slice = ch.slice(sIdx, eIdx);
            for (let i = 0; i < fadeSamples; i++) {
              const g = i / Math.max(1, fadeSamples);
              slice[i] *= g;
              slice[slice.length - 1 - i] *= g;
            }
            return slice;
          });
          result = createBufferFromChannels(chs, sr);
        } else if (mode === 'audio-volume') {
          const gain = gainPercent / 100;
          const chs = extractChannels(sourceBuffer).map((ch) => {
            for (let i = 0; i < ch.length; i++) {
              let v = ch[i] * gain;
              if (softLimiter) {
                if (Math.abs(v) > 0.95) {
                  v = Math.tanh(v);
                }
              } else {
                v = Math.max(-1, Math.min(1, v));
              }
              ch[i] = v;
            }
            return ch;
          });
          result = createBufferFromChannels(chs, sourceBuffer.sampleRate);
        } else if (mode === 'audio-fade') {
          const sr = sourceBuffer.sampleRate;
          const inSamples = Math.min(sourceBuffer.length, Math.round(fadeInSec * sr));
          const outSamples = Math.min(sourceBuffer.length, Math.round(fadeOutSec * sr));
          const shape = (t: number) => {
            if (fadeCurve === 'exponential') return t * t;
            if (fadeCurve === 's-curve') return 0.5 * (1 - Math.cos(Math.PI * t));
            return t;
          };
          const chs = extractChannels(sourceBuffer).map((ch) => {
            for (let i = 0; i < inSamples; i++) {
              ch[i] *= shape(i / Math.max(1, inSamples));
            }
            for (let i = 0; i < outSamples; i++) {
              const idx = ch.length - 1 - i;
              if (idx >= 0) {
                ch[idx] *= shape(i / Math.max(1, outSamples));
              }
            }
            return ch;
          });
          result = createBufferFromChannels(chs, sr);
        } else if (mode === 'audio-speed') {
          const rate = Math.max(0.25, Math.min(4, speedFactor));
          if (Math.abs(rate - 1) > 0.001) {
            const outFrames = Math.max(1, Math.round(sourceBuffer.length / rate));
            const offline = new OfflineAudioContext(
              sourceBuffer.numberOfChannels,
              outFrames,
              sourceBuffer.sampleRate
            );
            const src = offline.createBufferSource();
            src.buffer = sourceBuffer;
            src.playbackRate.value = rate;
            src.connect(offline.destination);
            src.start(0);
            result = await offline.startRendering();
          }
        } else if (mode === 'audio-tempo') {
          result = timeStretchWSOLA(sourceBuffer, tempoFactor);
        } else if (mode === 'audio-pitch') {
          if (Math.abs(pitchSemitones) > 0.01) {
            const pitchRatio = Math.pow(2, pitchSemitones / 12);
            // Step 1: time-stretch by pitchRatio (duration * 1/pitchRatio -> wait: to keep duration after resampling by pitchRatio,
            // first stretch by tempo = 1/pitchRatio so duration becomes original * pitchRatio, then resample at rate = pitchRatio back to original length!)
            const stretched = timeStretchWSOLA(sourceBuffer, 1 / pitchRatio);
            result = resampleBufferLinear(stretched, pitchRatio, sourceBuffer.length);
          }
        } else if (mode === 'reverse-audio') {
          const chs = extractChannels(sourceBuffer).map((ch) => {
            ch.reverse();
            return ch;
          });
          result = createBufferFromChannels(chs, sourceBuffer.sampleRate);
        } else if (mode === 'normalize-audio') {
          const stats = analyzeAudioBuffer(sourceBuffer);
          const currentDb = normMode === 'peak' ? stats.peakDb : stats.rmsDb;
          const diffDb = currentDb > -120 ? normTargetDb - currentDb : 0;
          const linearGain = Math.pow(10, diffDb / 20);
          setAppliedGainDb(diffDb);
          const chs = extractChannels(sourceBuffer).map((ch) => {
            for (let i = 0; i < ch.length; i++) {
              let v = ch[i] * linearGain;
              if (normLimiter && Math.abs(v) > 0.98) {
                v = Math.tanh(v);
              } else {
                v = Math.max(-1, Math.min(1, v));
              }
              ch[i] = v;
            }
            return ch;
          });
          result = createBufferFromChannels(chs, sourceBuffer.sampleRate);
        } else if (mode === 'remove-silence') {
          const sr = sourceBuffer.sampleRate;
          const thresholdLin = Math.pow(10, silenceThresholdDb / 20);
          const minSilenceSamples = Math.round((silenceMinMs / 1000) * sr);
          const padSamples = Math.round((silencePadMs / 1000) * sr);
          const winSize = Math.max(64, Math.round(0.01 * sr)); // 10ms analysis windows
          const chData: Float32Array[] = [];
          for (let c = 0; c < sourceBuffer.numberOfChannels; c++) {
            chData.push(sourceBuffer.getChannelData(c));
          }

          const len = sourceBuffer.length;
          const isSilentFrame = new Uint8Array(len);
          for (let start = 0; start < len; start += winSize) {
            const end = Math.min(len, start + winSize);
            let peak = 0;
            for (let i = start; i < end; i++) {
              for (let c = 0; c < chData.length; c++) {
                const a = Math.abs(chData[c][i]);
                if (a > peak) peak = a;
              }
            }
            const silent = peak < thresholdLin ? 1 : 0;
            for (let i = start; i < end; i++) {
              isSilentFrame[i] = silent;
            }
          }

          // Identify contiguous silent runs >= minSilenceSamples
          const keep = new Uint8Array(len);
          keep.fill(1);
          let regions = 0;
          let idx = 0;
          while (idx < len) {
            if (isSilentFrame[idx] === 1) {
              let runEnd = idx;
              while (runEnd < len && isSilentFrame[runEnd] === 1) runEnd++;
              const runLen = runEnd - idx;
              if (runLen >= minSilenceSamples) {
                const cutStart = Math.min(runEnd, idx + padSamples);
                const cutEnd = Math.max(cutStart, runEnd - padSamples);
                if (cutEnd > cutStart) {
                  regions++;
                  for (let k = cutStart; k < cutEnd; k++) {
                    keep[k] = 0;
                  }
                }
              }
              idx = runEnd;
            } else {
              idx++;
            }
          }
          setSilenceRegionsCount(regions);

          let keptCount = 0;
          for (let i = 0; i < len; i++) {
            if (keep[i]) keptCount++;
          }
          if (keptCount > 0 && keptCount < len) {
            const outChs = Array.from(
              { length: chData.length },
              () => new Float32Array(keptCount)
            );
            let w = 0;
            for (let i = 0; i < len; i++) {
              if (keep[i]) {
                for (let c = 0; c < chData.length; c++) {
                  outChs[c][w] = chData[c][i];
                }
                w++;
              }
            }
            result = createBufferFromChannels(outChs, sr);
          }
        } else if (mode === 'stereo-to-mono') {
          const ch0 = sourceBuffer.getChannelData(0);
          const ch1 = sourceBuffer.numberOfChannels > 1 ? sourceBuffer.getChannelData(1) : null;
          const out = new Float32Array(sourceBuffer.length);
          for (let i = 0; i < sourceBuffer.length; i++) {
            const l = ch0[i];
            const r = ch1 ? ch1[i] : l;
            if (monoMode === 'left') out[i] = l;
            else if (monoMode === 'right') out[i] = r;
            else if (monoMode === 'side') out[i] = 0.5 * (l - r);
            else out[i] = 0.5 * (l + r);
          }
          result = createBufferFromChannels([out], sourceBuffer.sampleRate);
        } else if (mode === 'audio-converter') {
          const targetSr = convSampleRate > 0 ? convSampleRate : sourceBuffer.sampleRate;
          const targetCh = convChannels > 0 ? convChannels : sourceBuffer.numberOfChannels;
          result = await resampleAudioBuffer(sourceBuffer, targetSr, targetCh);
        }

        if (!cancelled) {
          setProcessedBuffer(result);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Processing failed');
        }
      } finally {
        if (!cancelled) setProcessing(false);
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    convChannels,
    convSampleRate,
    fadeCurve,
    fadeInSec,
    fadeOutSec,
    gainPercent,
    joinGapSec,
    mode,
    monoMode,
    normLimiter,
    normMode,
    normTargetDb,
    pitchSemitones,
    silenceMinMs,
    silencePadMs,
    silenceThresholdDb,
    softLimiter,
    sourceBuffer,
    speedFactor,
    tempoFactor,
    tracks,
    trimEnd,
    trimFadeEdges,
    trimStart,
  ]);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    const target =
      mode === 'audio-waveform' || mode === 'audio-trimmer' || mode === 'audio-fade' || mode === 'audio-inspector'
        ? sourceBuffer
        : processedBuffer || sourceBuffer;
    if (!canvas || !target) return;

    const dur = Math.max(0.001, target.duration);
    drawWaveformCanvas(canvas, target, {
      style: mode === 'audio-waveform' ? waveStyle : 'mirror',
      waveColor: mode === 'audio-waveform' ? waveColor : resolvedTheme === 'dark' ? '#38bdf8' : '#111111',
      bgColor: mode === 'audio-waveform' ? waveBgColor : resolvedTheme === 'dark' ? '#141416' : '#f8f8f5',
      progress: isPlaying ? playProgress : -1,
      zoom: mode === 'audio-waveform' ? waveZoom : 1,
      scrollOffset: mode === 'audio-waveform' ? waveScroll : 0,
      trimStartFrac: mode === 'audio-trimmer' ? trimStart / dur : undefined,
      trimEndFrac: mode === 'audio-trimmer' ? trimEnd / dur : undefined,
      fadeInFrac: mode === 'audio-fade' ? fadeInSec / dur : undefined,
      fadeOutFrac: mode === 'audio-fade' ? fadeOutSec / dur : undefined,
    });
  }, [
    fadeInSec,
    fadeOutSec,
    isPlaying,
    mode,
    playProgress,
    processedBuffer,
    resolvedTheme,
    sourceBuffer,
    trimEnd,
    trimStart,
    waveBgColor,
    waveColor,
    waveScroll,
    waveStyle,
    waveZoom,
  ]);

  // Draw spectrogram canvas
  useEffect(() => {
    if (mode !== 'audio-spectrogram' || !sourceBuffer) return;
    const canvas = specCanvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    const width = canvas.width;
    const height = canvas.height;
    const ch0 = sourceBuffer.getChannelData(0);
    const ch1 = sourceBuffer.numberOfChannels > 1 ? sourceBuffer.getChannelData(1) : null;
    const totalLen = sourceBuffer.length;

    const N = fftSize;
    const halfN = N >> 1;
    const hann = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
    }

    const imgData = ctx2d.createImageData(width, height);
    const pixels = imgData.data;
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    const dbRange = Math.abs(specFloorDb);
    const nyquist = sourceBuffer.sampleRate / 2;

    for (let x = 0; x < width; x++) {
      const center = Math.floor((x / width) * Math.max(1, totalLen - N));
      for (let i = 0; i < N; i++) {
        const sIdx = Math.min(totalLen - 1, center + i);
        const s = ch1 ? 0.5 * (ch0[sIdx] + ch1[sIdx]) : ch0[sIdx];
        re[i] = s * hann[i];
        im[i] = 0;
      }
      fftRadix2(re, im);

      for (let y = 0; y < height; y++) {
        const yFrac = 1 - y / (height - 1); // 0 at bottom, 1 at top
        let bin: number;
        if (specScale === 'log') {
          const minHz = 20;
          const freq = minHz * Math.pow(nyquist / minHz, yFrac);
          bin = Math.min(halfN - 1, Math.max(0, Math.round((freq / nyquist) * (halfN - 1))));
        } else {
          bin = Math.min(halfN - 1, Math.max(0, Math.round(yFrac * (halfN - 1))));
        }
        const mag = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin]) / halfN;
        const db = mag > 1e-10 ? 20 * Math.log10(mag) : specFloorDb;
        const norm = Math.max(0, Math.min(1, (db - specFloorDb) / dbRange));
        const [r, g, b] = spectrogramColor(norm, specPalette);
        const pIdx = (y * width + x) * 4;
        pixels[pIdx] = r;
        pixels[pIdx + 1] = g;
        pixels[pIdx + 2] = b;
        pixels[pIdx + 3] = 255;
      }
    }

    ctx2d.putImageData(imgData, 0, 0);

    // Axis labels
    ctx2d.fillStyle = 'rgba(0,0,0,0.55)';
    ctx2d.fillRect(0, 0, 64, height);
    ctx2d.fillStyle = '#ffffff';
    ctx2d.font = 'bold 11px monospace';
    const ticks = specScale === 'log' ? [50, 200, 1000, 5000, Math.round(nyquist)] : [0, 0.25, 0.5, 0.75, 1];
    ticks.forEach((tk) => {
      let yFrac: number;
      let hz: number;
      if (specScale === 'log') {
        hz = tk;
        yFrac = Math.log(hz / 20) / Math.log(nyquist / 20);
      } else {
        hz = tk * nyquist;
        yFrac = tk;
      }
      const py = Math.max(12, Math.min(height - 6, (1 - yFrac) * height));
      const label = hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : `${Math.round(hz)}Hz`;
      ctx2d.fillText(label, 6, py);
    });
  }, [fftSize, mode, sourceBuffer, specFloorDb, specPalette, specScale]);

  const handleTogglePlay = useCallback(() => {
    const target = processedBuffer || sourceBuffer;
    if (!target) return;

    if (isPlaying) {
      stopPlayback();
      return;
    }

    try {
      if (!playCtxRef.current || playCtxRef.current.state === 'closed') {
        const Ctx = getAudioContextCtor();
        playCtxRef.current = new Ctx();
      }
      const ctx = playCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const src = ctx.createBufferSource();
      src.buffer = target;
      src.connect(ctx.destination);
      src.onended = () => {
        if (playSourceRef.current === src) {
          stopPlayback();
        }
      };

      playSourceRef.current = src;
      playStartTimeRef.current = ctx.currentTime;
      playDurationRef.current = target.duration;
      src.start(0);
      setIsPlaying(true);

      const tick = () => {
        if (!playCtxRef.current || !playSourceRef.current) return;
        const elapsed = playCtxRef.current.currentTime - playStartTimeRef.current;
        const frac = Math.min(1, elapsed / Math.max(0.001, playDurationRef.current));
        setPlayProgress(frac);
        if (frac < 1) {
          playRafRef.current = requestAnimationFrame(tick);
        }
      };
      playRafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Playback failed');
    }
  }, [isPlaying, processedBuffer, showToast, sourceBuffer, stopPlayback]);

  const handleDownloadPng = useCallback(
    (canvas: HTMLCanvasElement | null, suffix: string) => {
      if (!canvas || !sourceFile) return;
      canvas.toBlob((blob) => {
        if (!blob) return;
        const name = `${baseFileName(sourceFile.name)}-${suffix}.png`;
        triggerBlobDownload(blob, name);
        showToast(`Saved ${name}`);
      }, 'image/png');
    },
    [showToast, sourceFile]
  );

  const handleDownloadWav = useCallback(
    (bitDepth: WavBitDepth = 16) => {
      const target = processedBuffer || sourceBuffer;
      if (!target) return;
      const blob = audioBufferToWavBlob(target, bitDepth);
      const prefix = sourceFile ? baseFileName(sourceFile.name) : 'joined-audio';
      const name = `${prefix}-${mode}.wav`;
      triggerBlobDownload(blob, name);
      showToast(`Exported ${name}`);
    },
    [mode, processedBuffer, showToast, sourceBuffer, sourceFile]
  );

  const handleExportWebmOpus = useCallback(async () => {
    const target = processedBuffer || sourceBuffer;
    if (!target || encodingWebm) return;
    if (typeof MediaRecorder === 'undefined') {
      showToast('MediaRecorder is not supported in this browser');
      return;
    }

    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : '';
    if (!mime) {
      showToast('WebM/Opus recording is not supported in this browser');
      return;
    }

    setEncodingWebm(true);
    setWebmProgress(0);
    const Ctx = getAudioContextCtor();
    const ctx = new Ctx();
    const dest = ctx.createMediaStreamDestination();
    const src = ctx.createBufferSource();
    src.buffer = target;
    src.connect(dest);

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(dest.stream, { mimeType: mime });
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    let aborted = false;
    const progressTimer = window.setInterval(() => {
      const p = Math.min(99, Math.round((ctx.currentTime / Math.max(0.1, target.duration)) * 100));
      setWebmProgress(p);
    }, 150);

    const cleanup = () => {
      window.clearInterval(progressTimer);
      try {
        src.stop();
      } catch {
        // ignore
      }
      void ctx.close().catch(() => {});
      webmAbortRef.current = null;
    };

    webmAbortRef.current = () => {
      aborted = true;
      if (recorder.state !== 'inactive') recorder.stop();
      cleanup();
      setEncodingWebm(false);
    };

    recorder.onstop = () => {
      cleanup();
      setEncodingWebm(false);
      if (!aborted && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mime });
        const name = `${sourceFile ? baseFileName(sourceFile.name) : 'audio'}.webm`;
        triggerBlobDownload(blob, name);
        showToast(`Exported ${name}`);
      }
    };

    src.onended = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };

    recorder.start(250);
    src.start(0);
  }, [encodingWebm, processedBuffer, showToast, sourceBuffer, sourceFile]);

  const handlePrimaryExport = useCallback(() => {
    if (mode === 'audio-waveform') {
      handleDownloadPng(waveCanvasRef.current, 'waveform');
    } else if (mode === 'audio-spectrogram') {
      handleDownloadPng(specCanvasRef.current, 'spectrogram');
    } else if (mode === 'audio-converter') {
      if (convFormat === 'webm-opus') {
        void handleExportWebmOpus();
      } else {
        const bd: WavBitDepth =
          convFormat === 'wav-24' ? 24 : convFormat === 'wav-32' ? 32 : 16;
        handleDownloadWav(bd);
      }
    } else if (mode === 'extract-audio') {
      handleDownloadWav(wavBitDepth);
    } else {
      handleDownloadWav(16);
    }
  }, [
    convFormat,
    handleDownloadPng,
    handleDownloadWav,
    handleExportWebmOpus,
    mode,
    wavBitDepth,
  ]);

  useEffect(() => {
    const hasAudio = mode === 'audio-joiner' ? tracks.length > 0 : Boolean(sourceBuffer);
    if (!hasAudio) {
      onRegisterActions?.(null);
      return;
    }
    onRegisterActions?.(
      <div className="flex items-center gap-2">
        <BrutalButton
          type="button"
          size="sm"
          variant={isPlaying ? 'danger' : 'default'}
          onClick={handleTogglePlay}
        >
          {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{isPlaying ? 'Stop' : 'Preview'}</span>
        </BrutalButton>
        {mode !== 'audio-inspector' ? (
          <BrutalButton
            type="button"
            size="sm"
            variant="primary"
            disabled={processing || encodingWebm}
            onClick={handlePrimaryExport}
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {mode === 'audio-waveform' || mode === 'audio-spectrogram'
                ? 'Download PNG'
                : mode === 'audio-converter' && convFormat === 'webm-opus'
                ? 'Export WebM'
                : 'Export WAV'}
            </span>
          </BrutalButton>
        ) : null}
      </div>
    );
  }, [
    convFormat,
    encodingWebm,
    handlePrimaryExport,
    handleTogglePlay,
    isPlaying,
    mode,
    onRegisterActions,
    processing,
    sourceBuffer,
    tracks.length,
  ]);

  const sourceStats = useMemo(
    () => (sourceBuffer ? analyzeAudioBuffer(sourceBuffer) : null),
    [sourceBuffer]
  );
  const processedStats = useMemo(
    () => (processedBuffer ? analyzeAudioBuffer(processedBuffer) : null),
    [processedBuffer]
  );

  // Joiner track helpers
  const moveTrack = (index: number, dir: -1 | 1) => {
    setTracks((prev) => {
      const next = [...prev];
      const targetIdx = index + dir;
      if (targetIdx < 0 || targetIdx >= next.length) return prev;
      [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
      return next;
    });
  };

  const removeTrack = (id: string) => {
    setTracks((prev) => prev.filter((t) => t.id !== id));
  };

  // Empty state dropzone
  const hasContent = mode === 'audio-joiner' ? tracks.length > 0 : Boolean(sourceBuffer);

  if (!hasContent) {
    return (
      <div className="space-y-4">
        <FileDropzone
          accept={mode === 'extract-audio' ? 'audio/*,video/*' : 'audio/*'}
          multiple={mode === 'audio-joiner'}
          initialFile={initialFile}
          title={
            mode === 'extract-audio'
              ? 'Drop a video or audio file'
              : mode === 'audio-joiner'
              ? 'Drop multiple audio files to join'
              : 'Drop an audio file'
          }
          subtitle={
            mode === 'extract-audio'
              ? 'MP4, WebM, MOV, MP3, WAV, OGG · decoded locally in your browser'
              : 'MP3, WAV, OGG, FLAC, AAC, M4A · processed 100% locally'
          }
          onFiles={handleLoadFiles}
        />
        {loading ? (
          <BrutalCard className="p-4 text-center text-sm font-bold">
            Decoding audio stream...
          </BrutalCard>
        ) : null}
        {errorMsg ? (
          <BrutalCard className="border-[var(--danger)] p-4 text-sm font-semibold text-[var(--danger)]">
            {errorMsg}
          </BrutalCard>
        ) : null}
      </div>
    );
  }

  const displayBuffer = processedBuffer || sourceBuffer;

  return (
    <div className="space-y-4">
      {/* Header summary & transport */}
      <BrutalCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileAudio className="h-5 w-5 shrink-0 text-[var(--ink)]" />
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-[var(--ink)]">
                {mode === 'audio-joiner'
                  ? `${tracks.length} tracks queued`
                  : sourceFile?.name}
              </div>
              <div className="font-mono text-xs text-[var(--ink-2)]">
                {displayBuffer
                  ? `${formatDuration(displayBuffer.duration)} · ${displayBuffer.sampleRate} Hz · ${
                      displayBuffer.numberOfChannels === 1 ? 'Mono' : `${displayBuffer.numberOfChannels} ch`
                    }`
                  : ''}
                {sourceFile ? ` · ${formatBytes(sourceFile.size)}` : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <BrutalButton
              type="button"
              size="sm"
              variant={isPlaying ? 'danger' : 'primary'}
              onClick={handleTogglePlay}
            >
              {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Stop' : 'Play Preview'}</span>
            </BrutalButton>
            {mode !== 'audio-joiner' ? (
              <BrutalButton
                type="button"
                size="sm"
                onClick={() => {
                  stopPlayback();
                  setSourceFile(null);
                  setSourceBuffer(null);
                  setProcessedBuffer(null);
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Replace File</span>
              </BrutalButton>
            ) : null}
          </div>
        </div>

        {/* Waveform view (hidden in spectrogram mode since spectrogram has its own primary canvas) */}
        {mode !== 'audio-spectrogram' ? (
          <canvas
            ref={waveCanvasRef}
            width={1000}
            height={mode === 'audio-waveform' ? 260 : 140}
            className={`w-full rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] ${
              mode === 'audio-waveform' ? 'h-56' : 'h-32'
            }`}
          />
        ) : null}
      </BrutalCard>

      {errorMsg ? (
        <BrutalCard className="border-[var(--danger)] p-3 text-xs font-bold text-[var(--danger)]">
          {errorMsg}
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO INSPECTOR */}
      {mode === 'audio-inspector' && sourceStats ? (
        <BrutalCard className="p-4 space-y-3">
          <div className="mono-label text-[var(--ink-2)]">AUDIO SIGNAL METRICS</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { k: 'Duration', v: `${sourceStats.duration.toFixed(3)} s (${formatDuration(sourceStats.duration)})` },
              { k: 'Sample Rate', v: `${sourceStats.sampleRate.toLocaleString()} Hz` },
              { k: 'Channels', v: sourceStats.channels === 1 ? '1 (Mono)' : `${sourceStats.channels} (Stereo)` },
              { k: 'Total Samples', v: sourceStats.length.toLocaleString() },
              { k: 'Peak Level', v: `${sourceStats.peakDb.toFixed(2)} dBFS (${(sourceStats.peak * 100).toFixed(1)}%)` },
              { k: 'RMS Level', v: `${sourceStats.rmsDb.toFixed(2)} dBFS` },
              { k: 'Dynamic Range', v: `${sourceStats.dynamicRangeDb.toFixed(2)} dB` },
              { k: 'DC Offset', v: `${(sourceStats.dcOffset * 100).toFixed(4)}%` },
              { k: 'Clipped Samples', v: sourceStats.clippedSamples.toLocaleString() },
              {
                k: 'Est. Bitrate',
                v: sourceFile && sourceStats.duration > 0
                  ? `${Math.round((sourceFile.size * 8) / sourceStats.duration / 1000)} kbps`
                  : 'N/A',
              },
              { k: 'File Size', v: sourceFile ? formatBytes(sourceFile.size) : 'N/A' },
              { k: 'MIME Type', v: sourceFile?.type || 'unknown' },
            ].map((item) => (
              <div
                key={item.k}
                className="rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--surface-2)] p-2.5"
              >
                <div className="mono-label text-[10px] text-[var(--ink-3)]">{item.k}</div>
                <div className="mt-0.5 font-mono text-xs font-bold text-[var(--ink)] break-all">
                  {item.v}
                </div>
              </div>
            ))}
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO WAVEFORM */}
      {mode === 'audio-waveform' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mono-label mb-2 text-[var(--ink-2)]">STYLE</div>
              <BrutalTabs
                tabs={[
                  { id: 'mirror', label: 'Mirror' },
                  { id: 'bars', label: 'Bars' },
                  { id: 'line', label: 'Line' },
                ]}
                active={waveStyle}
                onChange={(id) => setWaveStyle(id as 'mirror' | 'bars' | 'line')}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Wave Color</span>
                <input
                  type="color"
                  value={waveColor}
                  onChange={(e) => setWaveColor(e.target.value)}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface)] p-0.5"
                />
              </label>
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Background</span>
                <input
                  type="color"
                  value={waveBgColor}
                  onChange={(e) => setWaveBgColor(e.target.value)}
                  className="h-9 w-full cursor-pointer rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface)] p-0.5"
                />
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalSlider
              label="Zoom"
              value={waveZoom}
              min={1}
              max={16}
              step={1}
              unit="x"
              defaultValue={1}
              onChange={(z) => {
                setWaveZoom(z);
                if (z === 1) setWaveScroll(0);
              }}
            />
            <BrutalSlider
              label="Scroll Position"
              value={Math.round(waveScroll * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              defaultValue={0}
              onChange={(v) => setWaveScroll(v / 100)}
            />
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO TRIMMER */}
      {mode === 'audio-trimmer' && sourceBuffer ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalSlider
              label="Start Time"
              value={trimStart}
              min={0}
              max={Math.max(0.05, Number((trimEnd - 0.05).toFixed(2)))}
              step={0.01}
              unit="s"
              onChange={setTrimStart}
            />
            <BrutalSlider
              label="End Time"
              value={trimEnd}
              min={Math.min(sourceBuffer.duration, Number((trimStart + 0.05).toFixed(2)))}
              max={Number(sourceBuffer.duration.toFixed(2))}
              step={0.01}
              unit="s"
              onChange={setTrimEnd}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle
              label="Micro-fade edges (15ms)"
              description="Prevents clicks at trim boundaries"
              checked={trimFadeEdges}
              onChange={setTrimFadeEdges}
            />
            <div className="font-mono text-xs font-bold text-[var(--ink-2)]">
              Kept duration: {formatDuration(Math.max(0, trimEnd - trimStart))}
            </div>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO SPECTROGRAM */}
      {mode === 'audio-spectrogram' ? (
        <BrutalCard className="p-4 space-y-4">
          <canvas
            ref={specCanvasRef}
            width={1000}
            height={360}
            className="w-full h-72 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-black"
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <BrutalSelect
              label="FFT Size"
              value={fftSize}
              onChange={(e) => setFftSize(Number(e.target.value) as 512 | 1024 | 2048 | 4096)}
            >
              <option value={512}>512 (Fastest)</option>
              <option value={1024}>1024 (Balanced)</option>
              <option value={2048}>2048 (High Freq Res)</option>
              <option value={4096}>4096 (Ultra Freq Res)</option>
            </BrutalSelect>

            <BrutalSelect
              label="Color Palette"
              value={specPalette}
              onChange={(e) => setSpecPalette(e.target.value as typeof specPalette)}
            >
              <option value="inferno">Inferno</option>
              <option value="viridis">Viridis</option>
              <option value="cyan">Brutal Cyan</option>
              <option value="grayscale">Grayscale</option>
            </BrutalSelect>

            <BrutalSelect
              label="Frequency Scale"
              value={specScale}
              onChange={(e) => setSpecScale(e.target.value as 'linear' | 'log')}
            >
              <option value="linear">Linear (Hz)</option>
              <option value="log">Logarithmic</option>
            </BrutalSelect>

            <BrutalSlider
              label="Noise Floor"
              value={specFloorDb}
              min={-110}
              max={-40}
              step={5}
              unit=" dBFS"
              defaultValue={-80}
              onChange={setSpecFloorDb}
            />
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: EXTRACT AUDIO */}
      {mode === 'extract-audio' ? (
        <BrutalCard className="p-4 space-y-3">
          <div className="mono-label text-[var(--ink-2)]">EXTRACTED AUDIO STREAM</div>
          <p className="text-xs text-[var(--ink-2)]">
            Audio track decoded directly in-browser from the uploaded media container. Choose your WAV bit depth below.
          </p>
          <BrutalTabs
            tabs={[
              { id: '16', label: '16-bit PCM WAV' },
              { id: '24', label: '24-bit PCM WAV' },
              { id: '32', label: '32-bit Float WAV' },
            ]}
            active={String(wavBitDepth)}
            onChange={(id) => setWavBitDepth(Number(id) as WavBitDepth)}
          />
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO VOLUME */}
      {mode === 'audio-volume' ? (
        <BrutalCard className="p-4 space-y-4">
          <BrutalSlider
            label={`Gain (${gainPercent > 0 ? `${(20 * Math.log10(gainPercent / 100)).toFixed(1)} dB` : '-∞ dB'})`}
            value={gainPercent}
            min={0}
            max={400}
            step={5}
            unit="%"
            defaultValue={100}
            onChange={setGainPercent}
          />
          <BrutalToggle
            label="Soft-Clipping Limiter"
            description="Smoothly saturates peaks near 0 dBFS instead of harsh digital clipping"
            checked={softLimiter}
            onChange={setSoftLimiter}
          />
          {processedStats ? (
            <div className="font-mono text-xs text-[var(--ink-2)]">
              Output Peak: {processedStats.peakDb.toFixed(2)} dBFS · Clipped samples:{' '}
              {processedStats.clippedSamples}
            </div>
          ) : null}
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO FADE */}
      {mode === 'audio-fade' && sourceBuffer ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalSlider
              label="Fade-In Duration"
              value={fadeInSec}
              min={0}
              max={Number((sourceBuffer.duration / 2).toFixed(2))}
              step={0.05}
              unit="s"
              onChange={setFadeInSec}
            />
            <BrutalSlider
              label="Fade-Out Duration"
              value={fadeOutSec}
              min={0}
              max={Number((sourceBuffer.duration / 2).toFixed(2))}
              step={0.05}
              unit="s"
              onChange={setFadeOutSec}
            />
          </div>
          <div>
            <div className="mono-label mb-2 text-[var(--ink-2)]">FADE CURVE</div>
            <BrutalTabs
              tabs={[
                { id: 'linear', label: 'Linear' },
                { id: 'exponential', label: 'Exponential' },
                { id: 's-curve', label: 'S-Curve (Smooth)' },
              ]}
              active={fadeCurve}
              onChange={(id) => setFadeCurve(id as typeof fadeCurve)}
            />
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO SPEED */}
      {mode === 'audio-speed' && sourceBuffer ? (
        <BrutalCard className="p-4 space-y-4">
          <BrutalSlider
            label="Playback Speed (changes pitch & tempo)"
            value={speedFactor}
            min={0.25}
            max={4}
            step={0.05}
            unit="x"
            defaultValue={1}
            onChange={setSpeedFactor}
          />
          <div className="flex flex-wrap gap-1.5">
            {[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((v) => (
              <BrutalButton
                key={v}
                type="button"
                size="sm"
                variant={Math.abs(speedFactor - v) < 0.01 ? 'primary' : 'default'}
                onClick={() => setSpeedFactor(v)}
              >
                {v}x
              </BrutalButton>
            ))}
          </div>
          <div className="font-mono text-xs text-[var(--ink-2)]">
            Original: {formatDuration(sourceBuffer.duration)} → Output:{' '}
            {formatDuration(sourceBuffer.duration / speedFactor)}
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO TEMPO */}
      {mode === 'audio-tempo' && sourceBuffer ? (
        <BrutalCard className="p-4 space-y-4">
          <BrutalSlider
            label="Tempo Multiplier (WSOLA pitch-preserving)"
            value={tempoFactor}
            min={0.5}
            max={2}
            step={0.05}
            unit="x"
            defaultValue={1}
            onChange={setTempoFactor}
          />
          <div className="flex flex-wrap gap-1.5">
            {[0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2].map((v) => (
              <BrutalButton
                key={v}
                type="button"
                size="sm"
                variant={Math.abs(tempoFactor - v) < 0.01 ? 'primary' : 'default'}
                onClick={() => setTempoFactor(v)}
              >
                {v}x
              </BrutalButton>
            ))}
          </div>
          <div className="font-mono text-xs text-[var(--ink-2)]">
            Pitch preserved · Output duration:{' '}
            {processedBuffer ? formatDuration(processedBuffer.duration) : '...'}
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO PITCH */}
      {mode === 'audio-pitch' && sourceBuffer ? (
        <BrutalCard className="p-4 space-y-4">
          <BrutalSlider
            label="Pitch Shift (duration-preserving)"
            value={pitchSemitones}
            min={-12}
            max={12}
            step={0.5}
            unit=" st"
            defaultValue={0}
            onChange={setPitchSemitones}
          />
          <div className="flex flex-wrap gap-1.5">
            {[-12, -7, -5, -2, 0, 2, 5, 7, 12].map((st) => (
              <BrutalButton
                key={st}
                type="button"
                size="sm"
                variant={Math.abs(pitchSemitones - st) < 0.1 ? 'primary' : 'default'}
                onClick={() => setPitchSemitones(st)}
              >
                {st > 0 ? `+${st}` : st} st
              </BrutalButton>
            ))}
          </div>
          <div className="font-mono text-xs text-[var(--ink-2)]">
            Frequency factor: {Math.pow(2, pitchSemitones / 12).toFixed(3)}x · Duration preserved (
            {formatDuration(sourceBuffer.duration)})
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: REVERSE AUDIO */}
      {mode === 'reverse-audio' ? (
        <BrutalCard className="p-4">
          <div className="text-sm font-bold text-[var(--ink)]">
            Audio samples reversed across all channels.
          </div>
          <div className="mt-1 text-xs text-[var(--ink-2)]">
            Click Play Preview above to hear the reversed track, or Download WAV to save.
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: NORMALIZE AUDIO */}
      {mode === 'normalize-audio' && sourceStats && processedStats ? (
        <BrutalCard className="p-4 space-y-4">
          <BrutalTabs
            tabs={[
              { id: 'peak', label: 'Peak Normalization' },
              { id: 'rms', label: 'RMS Loudness Target' },
            ]}
            active={normMode}
            onChange={(id) => {
              const m = id as 'peak' | 'rms';
              setNormMode(m);
              setNormTargetDb(m === 'peak' ? -1 : -14);
            }}
          />
          <BrutalSlider
            label="Target Level"
            value={normTargetDb}
            min={-24}
            max={0}
            step={0.5}
            unit=" dBFS"
            defaultValue={-1}
            onChange={setNormTargetDb}
          />
          {normMode === 'rms' ? (
            <BrutalToggle
              label="Peak Safety Limiter"
              description="Prevents peaks from clipping when boosting quiet tracks to target RMS"
              checked={normLimiter}
              onChange={setNormLimiter}
            />
          ) : null}
          <div className="grid grid-cols-3 gap-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] p-3 font-mono text-xs">
            <div>
              <div className="text-[var(--ink-3)]">GAIN APPLIED</div>
              <div className="font-black text-[var(--ink)]">
                {appliedGainDb >= 0 ? '+' : ''}
                {appliedGainDb.toFixed(2)} dB
              </div>
            </div>
            <div>
              <div className="text-[var(--ink-3)]">PEAK (BEFORE → AFTER)</div>
              <div className="font-bold text-[var(--ink)]">
                {sourceStats.peakDb.toFixed(1)} → {processedStats.peakDb.toFixed(1)} dBFS
              </div>
            </div>
            <div>
              <div className="text-[var(--ink-3)]">RMS (BEFORE → AFTER)</div>
              <div className="font-bold text-[var(--ink)]">
                {sourceStats.rmsDb.toFixed(1)} → {processedStats.rmsDb.toFixed(1)} dBFS
              </div>
            </div>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: REMOVE SILENCE */}
      {mode === 'remove-silence' && sourceBuffer && processedBuffer ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <BrutalSlider
              label="Silence Threshold"
              value={silenceThresholdDb}
              min={-60}
              max={-10}
              step={1}
              unit=" dBFS"
              defaultValue={-40}
              onChange={setSilenceThresholdDb}
            />
            <BrutalSlider
              label="Min Silence Duration"
              value={silenceMinMs}
              min={100}
              max={2000}
              step={50}
              unit=" ms"
              defaultValue={300}
              onChange={setSilenceMinMs}
            />
            <BrutalSlider
              label="Edge Padding"
              value={silencePadMs}
              min={0}
              max={300}
              step={10}
              unit=" ms"
              defaultValue={50}
              onChange={setSilencePadMs}
            />
          </div>
          <div className="font-mono text-xs text-[var(--ink-2)]">
            Removed {silenceRegionsCount} silent region(s) · {formatDuration(sourceBuffer.duration)} →{' '}
            {formatDuration(processedBuffer.duration)} (
            {Math.max(
              0,
              Math.round(((sourceBuffer.duration - processedBuffer.duration) / sourceBuffer.duration) * 100)
            )}
            % shorter)
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: STEREO TO MONO */}
      {mode === 'stereo-to-mono' && sourceBuffer ? (
        <BrutalCard className="p-4 space-y-3">
          {sourceBuffer.numberOfChannels === 1 ? (
            <div className="text-xs font-bold text-[var(--ink-2)]">
              Input file is already Mono (1 channel). You can still export as a clean Mono WAV.
            </div>
          ) : null}
          <div className="mono-label text-[var(--ink-2)]">DOWNMIX STRATEGY</div>
          <BrutalTabs
            tabs={[
              { id: 'average', label: 'Average (L+R)/2' },
              { id: 'left', label: 'Left Channel Only' },
              { id: 'right', label: 'Right Channel Only' },
              { id: 'side', label: 'Mid/Side Diff (L-R)/2' },
            ]}
            active={monoMode}
            onChange={(id) => setMonoMode(id as typeof monoMode)}
          />
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO CONVERTER */}
      {mode === 'audio-converter' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <BrutalSelect
              label="Output Format"
              value={convFormat}
              onChange={(e) => setConvFormat(e.target.value as typeof convFormat)}
            >
              <option value="wav-16">WAV · 16-bit PCM</option>
              <option value="wav-24">WAV · 24-bit PCM</option>
              <option value="wav-32">WAV · 32-bit IEEE Float</option>
              <option value="webm-opus">WebM · Opus (MediaRecorder)</option>
            </BrutalSelect>

            <BrutalSelect
              label="Sample Rate"
              value={convSampleRate}
              onChange={(e) => setConvSampleRate(Number(e.target.value))}
            >
              <option value={0}>Original ({sourceBuffer?.sampleRate ?? 44100} Hz)</option>
              <option value={8000}>8,000 Hz</option>
              <option value={16000}>16,000 Hz</option>
              <option value={22050}>22,050 Hz</option>
              <option value={44100}>44,100 Hz</option>
              <option value={48000}>48,000 Hz</option>
            </BrutalSelect>

            <BrutalSelect
              label="Channels"
              value={convChannels}
              onChange={(e) => setConvChannels(Number(e.target.value))}
            >
              <option value={0}>Original ({sourceBuffer?.numberOfChannels ?? 2} ch)</option>
              <option value={1}>Mono (1 ch)</option>
              <option value={2}>Stereo (2 ch)</option>
            </BrutalSelect>
          </div>
          {encodingWebm ? (
            <div className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] p-3">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Encoding WebM/Opus in real time... {webmProgress}%</span>
                <BrutalButton type="button" size="sm" variant="danger" onClick={() => webmAbortRef.current?.()}>
                  Cancel
                </BrutalButton>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-[var(--surface)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{ width: `${webmProgress}%` }}
                />
              </div>
            </div>
          ) : null}
        </BrutalCard>
      ) : null}

      {/* MODE: AUDIO JOINER */}
      {mode === 'audio-joiner' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="mono-label text-[var(--ink-2)]">TRACK SEQUENCE ({tracks.length})</div>
            <div>
              <input
                ref={joinInputRef}
                type="file"
                accept="audio/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleLoadFiles(Array.from(e.target.files));
                    e.target.value = '';
                  }
                }}
              />
              <BrutalButton type="button" size="sm" onClick={() => joinInputRef.current?.click()}>
                <Plus className="h-3.5 w-3.5" />
                <span>Add Tracks</span>
              </BrutalButton>
            </div>
          </div>

          <div className="space-y-2">
            {tracks.map((tr, idx) => (
              <div
                key={tr.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-extrabold text-[var(--ink)]">
                    {idx + 1}. {tr.file.name}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--ink-2)]">
                    {formatDuration(tr.buffer.duration)} · {tr.buffer.sampleRate} Hz ·{' '}
                    {tr.buffer.numberOfChannels} ch
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <BrutalButton
                    type="button"
                    size="sm"
                    disabled={idx === 0}
                    onClick={() => moveTrack(idx, -1)}
                    title="Move Up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    size="sm"
                    disabled={idx === tracks.length - 1}
                    onClick={() => moveTrack(idx, 1)}
                    title="Move Down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </BrutalButton>
                  <BrutalButton
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={() => removeTrack(tr.id)}
                    title="Remove"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </BrutalButton>
                </div>
              </div>
            ))}
          </div>

          <BrutalSlider
            label={
              joinGapSec < 0
                ? `Crossfade Overlap (${Math.abs(joinGapSec).toFixed(1)}s)`
                : joinGapSec > 0
                ? `Silence Gap (${joinGapSec.toFixed(1)}s)`
                : 'Seamless Join (0s gap)'
            }
            value={joinGapSec}
            min={-5}
            max={5}
            step={0.1}
            unit="s"
            defaultValue={0}
            onChange={setJoinGapSec}
          />
        </BrutalCard>
      ) : null}

      {/* Bottom Export Footer */}
      {mode !== 'audio-inspector' ? (
        <BrutalCard className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="text-xs text-[var(--ink-2)]">
            {processing
              ? 'Processing audio buffer...'
              : processedBuffer
              ? `Ready · Output ${formatDuration(processedBuffer.duration)} (${processedBuffer.sampleRate} Hz, ${processedBuffer.numberOfChannels} ch)`
              : 'Ready'}
          </div>
          <BrutalButton
            type="button"
            variant="primary"
            disabled={processing || encodingWebm}
            onClick={handlePrimaryExport}
          >
            <Download className="h-4 w-4" />
            <span>
              {mode === 'audio-waveform' || mode === 'audio-spectrogram'
                ? 'Download PNG'
                : mode === 'audio-converter' && convFormat === 'webm-opus'
                ? encodingWebm
                  ? `Encoding ${webmProgress}%`
                  : 'Download WebM/Opus'
                : 'Download WAV'}
            </span>
          </BrutalButton>
        </BrutalCard>
      ) : null}
    </div>
  );
};

export default AudioProcessorEngine;
