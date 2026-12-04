import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import {
  Download,
  Film,
  Grid,
  Image as ImageIcon,
  Loader2,
  RotateCw,
  Scissors,
  Upload,
  VolumeX,
} from 'lucide-react';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import { formatBytes } from '../../store/fileDetector';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { baseFileName, formatDuration, getAudioContextCtor } from './audioUtils';

type VideoMode =
  | 'video-trim'
  | 'video-inspector'
  | 'video-frames'
  | 'video-thumbnails'
  | 'video-to-gif'
  | 'video-crop'
  | 'video-compress'
  | 'video-resize'
  | 'mute-video'
  | 'video-rotate'
  | 'video-speed'
  | 'video-converter';

const VALID_VIDEO_MODES: VideoMode[] = [
  'video-trim',
  'video-inspector',
  'video-frames',
  'video-thumbnails',
  'video-to-gif',
  'video-crop',
  'video-compress',
  'video-resize',
  'mute-video',
  'video-rotate',
  'video-speed',
  'video-converter',
];

function resolveVideoMode(tool: ToolEngineProps['tool']): VideoMode {
  const raw = (tool.preset?.mode as string) || tool.slug;
  return VALID_VIDEO_MODES.includes(raw as VideoMode) ? (raw as VideoMode) : 'video-inspector';
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function getSupportedVideoMimeTypes(): { label: string; mime: string; ext: string }[] {
  const candidates = [
    { label: 'WebM · VP9', mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { label: 'WebM · VP8', mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { label: 'WebM · Default', mime: 'video/webm', ext: 'webm' },
    { label: 'MP4 · H.264', mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { label: 'MP4 · Default', mime: 'video/mp4', ext: 'mp4' },
  ];
  if (typeof MediaRecorder === 'undefined') return [];
  return candidates.filter((c) => {
    try {
      return MediaRecorder.isTypeSupported(c.mime);
    } catch {
      return false;
    }
  });
}

function createOffscreenVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.src = src;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    const onReady = () => {
      cleanup();
      resolve(v);
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Failed to load video stream'));
    };
    const cleanup = () => {
      v.removeEventListener('loadeddata', onReady);
      v.removeEventListener('error', onErr);
    };
    v.addEventListener('loadeddata', onReady);
    v.addEventListener('error', onErr);
    v.load();
  });
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const clamped = Math.max(0, Math.min(video.duration || 0, time));
    if (Math.abs(video.currentTime - clamped) < 0.003 && video.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    };
    const timer = window.setTimeout(done, 2000);
    video.addEventListener('seeked', done);
    video.currentTime = clamped;
  });
}

interface ExtractedFrame {
  id: string;
  time: number;
  url: string;
  blob: Blob;
}

const VideoSuiteEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
  onRegisterActions,
}) => {
  const { showToast } = useApp();
  const mode = useMemo(() => resolveVideoMode(tool), [tool]);

  // Source video state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    width: number;
    height: number;
    duration: number;
  } | null>(null);

  // Output / processing state
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusNote, setStatusNote] = useState('');
  const [outputBlob, setOutputBlob] = useState<Blob | null>(null);
  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputExt, setOutputExt] = useState<string>('webm');
  const abortControllerRef = useRef<{ aborted: boolean; stop?: () => void } | null>(null);

  // Inspector keyframes & codec matrix
  const [keyframes, setKeyframes] = useState<string[]>([]);

  // Trim
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(1);

  // Frames
  const [framesFps, setFramesFps] = useState(1);
  const [framesStart, setFramesStart] = useState(0);
  const [framesEnd, setFramesEnd] = useState(1);
  const [extractedFrames, setExtractedFrames] = useState<ExtractedFrame[]>([]);

  // Thumbnails contact sheet
  const [sheetCols, setSheetCols] = useState(4);
  const [sheetRows, setSheetRows] = useState(3);
  const [sheetThumbWidth, setSheetThumbWidth] = useState(240);
  const [sheetTimestamps, setSheetTimestamps] = useState(true);
  const [sheetDarkBg, setSheetDarkBg] = useState(false);
  const sheetCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sheetReady, setSheetReady] = useState(false);

  // Video to GIF
  const [gifStart, setGifStart] = useState(0);
  const [gifEnd, setGifEnd] = useState(5);
  const [gifFps, setGifFps] = useState(10);
  const [gifWidth, setGifWidth] = useState(420);
  const [gifMaxColors, setGifMaxColors] = useState(128);
  const [gifLoop, setGifLoop] = useState(true);

  // Crop
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropW, setCropW] = useState(640);
  const [cropH, setCropH] = useState(360);
  const cropPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Compress
  const [compressScale, setCompressScale] = useState(75);
  const [compressBitrateKbps, setCompressBitrateKbps] = useState(1000);
  const [compressFps, setCompressFps] = useState(30);
  const [compressMute, setCompressMute] = useState(false);

  // Resize
  const [resizeW, setResizeW] = useState(1280);
  const [resizeH, setResizeH] = useState(720);
  const [lockAspect, setLockAspect] = useState(true);

  // Rotate
  const [rotationDeg, setRotationDeg] = useState<0 | 90 | 180 | 270>(90);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);

  // Speed
  const [videoSpeed, setVideoSpeed] = useState(2);
  const [speedMute, setSpeedMute] = useState(true);

  // Converter
  const supportedMimes = useMemo(() => getSupportedVideoMimeTypes(), []);
  const [convMimeIdx, setConvMimeIdx] = useState(0);
  const [convBitrateKbps, setConvBitrateKbps] = useState(2500);
  const [convFps, setConvFps] = useState(30);
  const [convAudio, setConvAudio] = useState(true);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const revokeOutputs = useCallback(() => {
    setOutputUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setOutputBlob(null);
    setExtractedFrames((prev) => {
      prev.forEach((f) => URL.revokeObjectURL(f.url));
      return [];
    });
    setKeyframes((prev) => {
      prev.forEach((u) => URL.revokeObjectURL(u));
      return [];
    });
    setSheetReady(false);
  }, []);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.stop?.();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileSelected = useCallback(
    (files: File[]) => {
      const f = files[0];
      if (!f) return;
      abortControllerRef.current?.stop?.();
      revokeOutputs();
      setVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(f);
      });
      setVideoFile(f);
      setMeta(null);
      onStatusChange?.(`Loaded ${f.name}`);
    },
    [onStatusChange, revokeOutputs]
  );

  const handleLoadedMetadata = useCallback(
    (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const v = e.currentTarget;
      const w = v.videoWidth || 640;
      const h = v.videoHeight || 360;
      const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 1;
      setMeta({ width: w, height: h, duration: d });
      setTrimStart(0);
      setTrimEnd(Number(d.toFixed(2)));
      setFramesStart(0);
      setFramesEnd(Number(Math.min(d, 15).toFixed(2)));
      setGifStart(0);
      setGifEnd(Number(Math.min(d, 6).toFixed(2)));
      setGifWidth(Math.min(480, w));
      setCropX(0);
      setCropY(0);
      setCropW(w);
      setCropH(h);
      setResizeW(w);
      setResizeH(h);
      onStatusChange?.(`${w}×${h} · ${formatDuration(d)}`);
    },
    [onStatusChange]
  );

  // Auto-generate inspector keyframes when in video-inspector mode
  useEffect(() => {
    if (mode !== 'video-inspector' || !videoUrl || !meta) return;
    let cancelled = false;
    (async () => {
      try {
        const v = await createOffscreenVideo(videoUrl);
        if (cancelled) return;
        const canvas = document.createElement('canvas');
        const tw = 240;
        const th = Math.max(80, Math.round((tw * meta.height) / meta.width));
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const urls: string[] = [];
        const count = 6;
        for (let i = 0; i < count; i++) {
          if (cancelled) break;
          const t = (meta.duration * (i + 0.5)) / count;
          await seekVideo(v, t);
          ctx.drawImage(v, 0, 0, tw, th);
          const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.8));
          if (blob) urls.push(URL.createObjectURL(blob));
        }
        if (!cancelled) setKeyframes(urls);
      } catch {
        // ignore preview strip failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [meta, mode, videoUrl]);

  // Draw interactive crop preview
  useEffect(() => {
    if (mode !== 'video-crop' || !videoUrl || !meta) return;
    const canvas = cropPreviewCanvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    (async () => {
      try {
        const v = await createOffscreenVideo(videoUrl);
        if (cancelled) return;
        await seekVideo(v, Math.min(meta.duration * 0.2, meta.duration));
        if (cancelled) return;
        const maxW = 720;
        const scale = Math.min(1, maxW / meta.width);
        canvas.width = Math.round(meta.width * scale);
        canvas.height = Math.round(meta.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);

        // Darken outside crop box
        const sx = cropX * scale;
        const sy = cropY * scale;
        const sw = cropW * scale;
        const sh = cropH * scale;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fillRect(0, 0, canvas.width, sy);
        ctx.fillRect(0, sy + sh, canvas.width, canvas.height - (sy + sh));
        ctx.fillRect(0, sy, sx, sh);
        ctx.fillRect(sx + sw, sy, canvas.width - (sx + sw), sh);

        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(sx, sy, sw, sh);
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cropH, cropW, cropX, cropY, meta, mode, videoUrl]);

  // Shared canvas + MediaRecorder export runner
  const runMediaRecorderExport = useCallback(
    async (opts: {
      startTime: number;
      endTime: number;
      outWidth: number;
      outHeight: number;
      fps: number;
      bitrateKbps: number;
      mime: string;
      ext: string;
      keepAudio: boolean;
      playbackRate: number;
      drawFrame: (ctx: CanvasRenderingContext2D, video: HTMLVideoElement, w: number, h: number) => void;
    }) => {
      if (!videoUrl || !meta) return;
      if (typeof MediaRecorder === 'undefined') {
        showToast('MediaRecorder is not supported in this browser');
        return;
      }

      setBusy(true);
      setProgress(0);
      setStatusNote('Preparing video encoder...');
      setOutputUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setOutputBlob(null);

      const ctrl = { aborted: false, stop: undefined as (() => void) | undefined };
      abortControllerRef.current = ctrl;

      let v: HTMLVideoElement | null = null;
      let audioCtx: AudioContext | null = null;
      let rafId: number | null = null;
      let stream: MediaStream | null = null;

      try {
        v = await createOffscreenVideo(videoUrl);
        v.muted = !opts.keepAudio;
        v.playbackRate = opts.playbackRate;

        await seekVideo(v, opts.startTime);

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(opts.outWidth));
        canvas.height = Math.max(2, Math.round(opts.outHeight));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not initialize 2D canvas');

        opts.drawFrame(ctx, v, canvas.width, canvas.height);

        const canvasStream = canvas.captureStream(opts.fps);
        const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

        if (opts.keepAudio) {
          try {
            const Ctx = getAudioContextCtor();
            audioCtx = new Ctx();
            const srcNode = audioCtx.createMediaElementSource(v);
            const destNode = audioCtx.createMediaStreamDestination();
            srcNode.connect(destNode);
            // Note: NOT connected to audioCtx.destination so export runs silently
            destNode.stream.getAudioTracks().forEach((t) => tracks.push(t));
          } catch {
            // Video may have no audio track; continue video-only
            v.muted = true;
          }
        }

        stream = new MediaStream(tracks);
        const mimeToUse =
          opts.mime && MediaRecorder.isTypeSupported(opts.mime)
            ? opts.mime
            : supportedMimes[0]?.mime || 'video/webm';

        const recorder = new MediaRecorder(stream, {
          mimeType: mimeToUse,
          videoBitsPerSecond: opts.bitrateKbps * 1000,
        });

        const chunks: Blob[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };

        const finished = new Promise<Blob>((resolve, reject) => {
          recorder.onstop = () => {
            if (ctrl.aborted) {
              reject(new Error('Export cancelled'));
              return;
            }
            resolve(new Blob(chunks, { type: mimeToUse }));
          };
          recorder.onerror = () => reject(new Error('MediaRecorder encoding failed'));
        });

        ctrl.stop = () => {
          ctrl.aborted = true;
          if (recorder.state !== 'inactive') recorder.stop();
          v?.pause();
        };

        recorder.start(250);
        setStatusNote('Encoding video in real time...');
        await v.play();

        const span = Math.max(0.05, opts.endTime - opts.startTime);

        const loop = () => {
          if (!v || ctrl.aborted) return;
          opts.drawFrame(ctx, v, canvas.width, canvas.height);
          const pct = Math.min(99, Math.max(0, Math.round(((v.currentTime - opts.startTime) / span) * 100)));
          setProgress(pct);

          if (v.currentTime >= opts.endTime - 0.02 || v.ended) {
            v.pause();
            if (recorder.state !== 'inactive') recorder.stop();
            setProgress(100);
            return;
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);

        const blob = await finished;
        const url = URL.createObjectURL(blob);
        setOutputBlob(blob);
        setOutputUrl(url);
        setOutputExt(opts.ext);
        setStatusNote(`Encoded ${formatBytes(blob.size)}`);
        showToast('Video export ready');
      } catch (err) {
        if (!ctrl.aborted) {
          showToast(err instanceof Error ? err.message : 'Export failed');
        }
        setStatusNote('');
      } finally {
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (v) {
          v.pause();
          v.removeAttribute('src');
          v.load();
        }
        if (stream) {
          stream.getTracks().forEach((t) => t.stop());
        }
        if (audioCtx && audioCtx.state !== 'closed') {
          void audioCtx.close().catch(() => {});
        }
        abortControllerRef.current = null;
        setBusy(false);
      }
    },
    [meta, showToast, supportedMimes, videoUrl]
  );

  // Extract frames (PNG)
  const handleExtractFrames = useCallback(async () => {
    if (!videoUrl || !meta) return;
    setBusy(true);
    setProgress(0);
    setStatusNote('Extracting frames...');
    setExtractedFrames((prev) => {
      prev.forEach((f) => URL.revokeObjectURL(f.url));
      return [];
    });

    const ctrl = { aborted: false };
    abortControllerRef.current = ctrl;

    let v: HTMLVideoElement | null = null;
    try {
      v = await createOffscreenVideo(videoUrl);
      const canvas = document.createElement('canvas');
      canvas.width = meta.width;
      canvas.height = meta.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      const start = Math.max(0, framesStart);
      const end = Math.min(meta.duration, framesEnd);
      const step = 1 / Math.max(0.2, framesFps);
      const times: number[] = [];
      for (let t = start; t <= end + 0.001 && times.length < 180; t += step) {
        times.push(Number(t.toFixed(3)));
      }

      const list: ExtractedFrame[] = [];
      for (let i = 0; i < times.length; i++) {
        if (ctrl.aborted) break;
        await seekVideo(v, times[i]);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
        if (blob) {
          list.push({
            id: `${i}`,
            time: times[i],
            url: URL.createObjectURL(blob),
            blob,
          });
        }
        setProgress(Math.round(((i + 1) / times.length) * 100));
        setStatusNote(`Extracted frame ${i + 1} / ${times.length}`);
      }
      if (!ctrl.aborted) {
        setExtractedFrames(list);
        showToast(`Extracted ${list.length} PNG frames`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Frame extraction failed');
    } finally {
      if (v) {
        v.removeAttribute('src');
        v.load();
      }
      abortControllerRef.current = null;
      setBusy(false);
    }
  }, [framesEnd, framesFps, framesStart, meta, showToast, videoUrl]);

  const handleDownloadFramesZip = useCallback(async () => {
    if (!extractedFrames.length || !videoFile) return;
    const zip = new JSZip();
    extractedFrames.forEach((f, idx) => {
      const padded = String(idx + 1).padStart(4, '0');
      zip.file(`frame-${padded}-${f.time.toFixed(2)}s.png`, f.blob);
    });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const name = `${baseFileName(videoFile.name)}-frames.zip`;
    triggerBlobDownload(zipBlob, name);
    showToast(`Saved ${name}`);
  }, [extractedFrames, showToast, videoFile]);

  // Contact sheet thumbnails
  const handleGenerateContactSheet = useCallback(async () => {
    if (!videoUrl || !meta) return;
    const canvas = sheetCanvasRef.current;
    if (!canvas) return;
    setBusy(true);
    setProgress(0);
    setStatusNote('Generating contact sheet...');

    let v: HTMLVideoElement | null = null;
    try {
      v = await createOffscreenVideo(videoUrl);
      const total = sheetCols * sheetRows;
      const thumbW = sheetThumbWidth;
      const thumbH = Math.max(48, Math.round((thumbW * meta.height) / meta.width));
      const pad = 12;
      const headerH = 44;

      canvas.width = pad + sheetCols * (thumbW + pad);
      canvas.height = headerH + pad + sheetRows * (thumbH + pad);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      ctx.fillStyle = sheetDarkBg ? '#111111' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = sheetDarkBg ? '#f4f4f5' : '#111111';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(
        `${videoFile?.name || 'Video'} · ${meta.width}×${meta.height} · ${formatDuration(meta.duration)}`,
        pad,
        28
      );

      for (let i = 0; i < total; i++) {
        const t = (meta.duration * (i + 0.5)) / total;
        await seekVideo(v, t);
        const col = i % sheetCols;
        const row = Math.floor(i / sheetCols);
        const x = pad + col * (thumbW + pad);
        const y = headerH + pad + row * (thumbH + pad);
        ctx.drawImage(v, x, y, thumbW, thumbH);
        ctx.strokeStyle = sheetDarkBg ? '#3f3f46' : '#111111';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, thumbW, thumbH);

        if (sheetTimestamps) {
          const ts = formatDuration(t);
          ctx.fillStyle = 'rgba(0,0,0,0.75)';
          ctx.fillRect(x + 6, y + thumbH - 24, 66, 18);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(ts, x + 10, y + thumbH - 11);
        }
        setProgress(Math.round(((i + 1) / total) * 100));
      }

      setSheetReady(true);
      setStatusNote('Contact sheet ready');
      showToast('Contact sheet generated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Contact sheet failed');
    } finally {
      if (v) {
        v.removeAttribute('src');
        v.load();
      }
      setBusy(false);
    }
  }, [
    meta,
    sheetCols,
    sheetDarkBg,
    sheetRows,
    sheetThumbWidth,
    sheetTimestamps,
    showToast,
    videoFile?.name,
    videoUrl,
  ]);

  // Video to GIF using gifenc
  const handleExportGif = useCallback(async () => {
    if (!videoUrl || !meta) return;
    setBusy(true);
    setProgress(0);
    setStatusNote('Initializing GIF encoder...');
    setOutputUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setOutputBlob(null);

    const ctrl = { aborted: false, stop: undefined as (() => void) | undefined };
    ctrl.stop = () => {
      ctrl.aborted = true;
    };
    abortControllerRef.current = ctrl;

    let v: HTMLVideoElement | null = null;
    try {
      v = await createOffscreenVideo(videoUrl);
      const start = Math.max(0, gifStart);
      const end = Math.max(start + 0.2, Math.min(meta.duration, gifEnd));
      const w = Math.max(64, Math.min(800, gifWidth));
      const h = Math.max(48, Math.round((w * meta.height) / meta.width));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas 2D unavailable');

      const delayMs = Math.round(1000 / Math.max(1, gifFps));
      const stepSec = 1 / Math.max(1, gifFps);
      const times: number[] = [];
      for (let t = start; t <= end + 0.001 && times.length < 300; t += stepSec) {
        times.push(t);
      }

      const gif = GIFEncoder();
      for (let i = 0; i < times.length; i++) {
        if (ctrl.aborted) throw new Error('GIF export cancelled');
        await seekVideo(v, times[i]);
        ctx.drawImage(v, 0, 0, w, h);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const palette = quantize(rgba, gifMaxColors);
        const indexed = applyPalette(rgba, palette);
        gif.writeFrame(indexed, w, h, {
          palette,
          delay: delayMs,
          repeat: gifLoop ? 0 : -1,
        });
        setProgress(Math.round(((i + 1) / times.length) * 100));
        setStatusNote(`Encoding GIF frame ${i + 1} / ${times.length}...`);
      }

      gif.finish();
      const rawBytes = new Uint8Array(gif.bytes());
      const blob = new Blob([rawBytes], { type: 'image/gif' });
      const url = URL.createObjectURL(blob);
      setOutputBlob(blob);
      setOutputUrl(url);
      setOutputExt('gif');
      setStatusNote(`GIF ready · ${formatBytes(blob.size)} (${times.length} frames)`);
      showToast('Animated GIF ready');
    } catch (err) {
      if (!ctrl.aborted) {
        showToast(err instanceof Error ? err.message : 'GIF encoding failed');
      }
      setStatusNote('');
    } finally {
      if (v) {
        v.removeAttribute('src');
        v.load();
      }
      abortControllerRef.current = null;
      setBusy(false);
    }
  }, [gifEnd, gifFps, gifLoop, gifMaxColors, gifStart, gifWidth, meta, showToast, videoUrl]);

  // Execute action per mode
  const handleRunMode = useCallback(() => {
    if (!meta) return;
    const defaultMime = supportedMimes[0]?.mime || 'video/webm';
    const defaultExt = supportedMimes[0]?.ext || 'webm';

    if (mode === 'video-trim') {
      void runMediaRecorderExport({
        startTime: trimStart,
        endTime: Math.max(trimStart + 0.1, trimEnd),
        outWidth: meta.width,
        outHeight: meta.height,
        fps: 30,
        bitrateKbps: 2500,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: true,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, 0, 0, w, h),
      });
    } else if (mode === 'video-frames') {
      void handleExtractFrames();
    } else if (mode === 'video-thumbnails') {
      void handleGenerateContactSheet();
    } else if (mode === 'video-to-gif') {
      void handleExportGif();
    } else if (mode === 'video-crop') {
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: cropW,
        outHeight: cropH,
        fps: 30,
        bitrateKbps: 2500,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: true,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, cropX, cropY, cropW, cropH, 0, 0, w, h),
      });
    } else if (mode === 'video-compress') {
      const scale = compressScale / 100;
      const outW = Math.max(64, Math.round((meta.width * scale) / 2) * 2);
      const outH = Math.max(64, Math.round((meta.height * scale) / 2) * 2);
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: outW,
        outHeight: outH,
        fps: compressFps,
        bitrateKbps: compressBitrateKbps,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: !compressMute,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, 0, 0, w, h),
      });
    } else if (mode === 'video-resize') {
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: resizeW,
        outHeight: resizeH,
        fps: 30,
        bitrateKbps: 2500,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: true,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, 0, 0, w, h),
      });
    } else if (mode === 'mute-video') {
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: meta.width,
        outHeight: meta.height,
        fps: 30,
        bitrateKbps: 2500,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: false,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, 0, 0, w, h),
      });
    } else if (mode === 'video-rotate') {
      const swap = rotationDeg === 90 || rotationDeg === 270;
      const outW = swap ? meta.height : meta.width;
      const outH = swap ? meta.width : meta.height;
      const rad = (rotationDeg * Math.PI) / 180;
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: outW,
        outHeight: outH,
        fps: 30,
        bitrateKbps: 2500,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: true,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => {
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate(rad);
          ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
          ctx.drawImage(v, -meta.width / 2, -meta.height / 2, meta.width, meta.height);
          ctx.restore();
        },
      });
    } else if (mode === 'video-speed') {
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: meta.width,
        outHeight: meta.height,
        fps: 30,
        bitrateKbps: 2500,
        mime: defaultMime,
        ext: defaultExt,
        keepAudio: !speedMute,
        playbackRate: videoSpeed,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, 0, 0, w, h),
      });
    } else if (mode === 'video-converter') {
      const chosen = supportedMimes[convMimeIdx] || supportedMimes[0];
      void runMediaRecorderExport({
        startTime: 0,
        endTime: meta.duration,
        outWidth: meta.width,
        outHeight: meta.height,
        fps: convFps,
        bitrateKbps: convBitrateKbps,
        mime: chosen?.mime || 'video/webm',
        ext: chosen?.ext || 'webm',
        keepAudio: convAudio,
        playbackRate: 1,
        drawFrame: (ctx, v, w, h) => ctx.drawImage(v, 0, 0, w, h),
      });
    }
  }, [
    compressBitrateKbps,
    compressFps,
    compressMute,
    compressScale,
    convAudio,
    convBitrateKbps,
    convFps,
    convMimeIdx,
    cropH,
    cropW,
    cropX,
    cropY,
    flipH,
    flipV,
    handleExportGif,
    handleExtractFrames,
    handleGenerateContactSheet,
    meta,
    mode,
    resizeH,
    resizeW,
    rotationDeg,
    runMediaRecorderExport,
    speedMute,
    supportedMimes,
    trimEnd,
    trimStart,
    videoSpeed,
  ]);

  const handleDownloadOutput = useCallback(() => {
    if (mode === 'video-thumbnails') {
      const canvas = sheetCanvasRef.current;
      if (!canvas || !sheetReady || !videoFile) return;
      canvas.toBlob((blob) => {
        if (!blob) return;
        const name = `${baseFileName(videoFile.name)}-thumbnails.png`;
        triggerBlobDownload(blob, name);
        showToast(`Saved ${name}`);
      }, 'image/png');
      return;
    }
    if (!outputBlob || !videoFile) return;
    const name = `${baseFileName(videoFile.name)}-${mode}.${outputExt}`;
    triggerBlobDownload(outputBlob, name);
    showToast(`Saved ${name}`);
  }, [mode, outputBlob, outputExt, sheetReady, showToast, videoFile]);

  useEffect(() => {
    if (!videoFile || !meta) {
      onRegisterActions?.(null);
      return;
    }
    if (mode === 'video-inspector') {
      onRegisterActions?.(null);
      return;
    }
    onRegisterActions?.(
      <div className="flex items-center gap-2">
        <BrutalButton
          type="button"
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={handleRunMode}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          <span>{busy ? `${progress}%` : 'Process'}</span>
        </BrutalButton>
        {outputBlob || sheetReady ? (
          <BrutalButton type="button" size="sm" variant="accent" onClick={handleDownloadOutput}>
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </BrutalButton>
        ) : null}
      </div>
    );
  }, [
    busy,
    handleDownloadOutput,
    handleRunMode,
    meta,
    mode,
    onRegisterActions,
    outputBlob,
    progress,
    sheetReady,
    videoFile,
  ]);

  if (!videoFile || !videoUrl) {
    return (
      <FileDropzone
        accept="video/*"
        initialFile={initialFile}
        title="Drop a video file"
        subtitle="MP4, WebM, MOV · processed locally in your browser"
        onFiles={handleFileSelected}
      />
    );
  }

  const ratioGcd = meta ? gcd(meta.width, meta.height) : 1;

  return (
    <div className="space-y-4">
      {/* Header + source video player */}
      <BrutalCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Film className="h-5 w-5 shrink-0 text-[var(--ink)]" />
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold text-[var(--ink)]">
                {videoFile.name}
              </div>
              <div className="font-mono text-xs text-[var(--ink-2)]">
                {meta
                  ? `${meta.width}×${meta.height} · ${formatDuration(meta.duration)} · ${formatBytes(
                      videoFile.size
                    )}`
                  : formatBytes(videoFile.size)}
              </div>
            </div>
          </div>

          <BrutalButton
            type="button"
            size="sm"
            onClick={() => {
              abortControllerRef.current?.stop?.();
              revokeOutputs();
              URL.revokeObjectURL(videoUrl);
              setVideoFile(null);
              setVideoUrl(null);
              setMeta(null);
            }}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Replace Video</span>
          </BrutalButton>
        </div>

        <div className="overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-black">
          <video
            ref={previewVideoRef}
            src={videoUrl}
            controls
            playsInline
            onLoadedMetadata={handleLoadedMetadata}
            className="mx-auto max-h-[360px] w-full object-contain"
            style={
              mode === 'video-rotate'
                ? {
                    transform: `rotate(${rotationDeg}deg) scaleX(${flipH ? -1 : 1}) scaleY(${
                      flipV ? -1 : 1
                    })`,
                  }
                : undefined
            }
          />
        </div>
      </BrutalCard>

      {/* Progress Banner */}
      {busy ? (
        <BrutalCard className="p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>{statusNote || 'Processing...'}</span>
            <div className="flex items-center gap-2">
              <span className="font-mono">{progress}%</span>
              <BrutalButton
                type="button"
                size="sm"
                variant="danger"
                onClick={() => abortControllerRef.current?.stop?.()}
              >
                Cancel
              </BrutalButton>
            </div>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded border border-[var(--ink)] bg-[var(--surface-2)]">
            <div
              className="h-full bg-[var(--accent)] transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO INSPECTOR */}
      {mode === 'video-inspector' && meta ? (
        <div className="space-y-4">
          <BrutalCard className="p-4 space-y-3">
            <div className="mono-label text-[var(--ink-2)]">VIDEO METADATA</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { k: 'Resolution', v: `${meta.width} × ${meta.height}` },
                {
                  k: 'Aspect Ratio',
                  v: `${meta.width / ratioGcd}:${meta.height / ratioGcd} (${(
                    meta.width / meta.height
                  ).toFixed(2)})`,
                },
                { k: 'Duration', v: formatDuration(meta.duration) },
                { k: 'File Size', v: formatBytes(videoFile.size) },
                {
                  k: 'Est. Bitrate',
                  v: `${Math.round((videoFile.size * 8) / meta.duration / 1000)} kbps`,
                },
                { k: 'MIME Type', v: videoFile.type || 'unknown' },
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

          <BrutalCard className="p-4 space-y-3">
            <div className="mono-label text-[var(--ink-2)]">BROWSER CODEC SUPPORT PROBE</div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {[
                'video/mp4;codecs="avc1.42E01E, mp4a.40.2"',
                'video/webm;codecs="vp9, opus"',
                'video/webm;codecs="vp8, opus"',
                'video/webm;codecs="av01.0.04M.08"',
                'video/ogg;codecs="theora"',
              ].map((codec) => {
                const playSupport = previewVideoRef.current?.canPlayType(codec) || '';
                const recSupport =
                  typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(codec);
                return (
                  <div
                    key={codec}
                    className="rounded-[var(--r)] border-[var(--bw)] border-[var(--line-mid)] bg-[var(--surface-2)] p-2.5 text-xs"
                  >
                    <div className="font-mono text-[11px] font-bold text-[var(--ink)] break-all">
                      {codec}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--ink-2)]">
                      <span>Play: {playSupport || 'no'}</span>
                      <span>·</span>
                      <span>Record: {recSupport ? 'yes' : 'no'}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </BrutalCard>

          {keyframes.length > 0 ? (
            <BrutalCard className="p-4 space-y-3">
              <div className="mono-label text-[var(--ink-2)]">KEYFRAME PREVIEW STRIP</div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {keyframes.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Keyframe ${i + 1}`}
                    className="w-full rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] object-cover"
                  />
                ))}
              </div>
            </BrutalCard>
          ) : null}
        </div>
      ) : null}

      {/* MODE: VIDEO TRIM */}
      {mode === 'video-trim' && meta ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalSlider
              label="Start Time"
              value={trimStart}
              min={0}
              max={Math.max(0.1, Number((trimEnd - 0.1).toFixed(2)))}
              step={0.05}
              unit="s"
              onChange={setTrimStart}
            />
            <BrutalSlider
              label="End Time"
              value={trimEnd}
              min={Math.min(meta.duration, Number((trimStart + 0.1).toFixed(2)))}
              max={Number(meta.duration.toFixed(2))}
              step={0.05}
              unit="s"
              onChange={setTrimEnd}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono text-xs text-[var(--ink-2)]">
              Trimmed duration: {formatDuration(Math.max(0, trimEnd - trimStart))}
            </div>
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
              <Scissors className="h-4 w-4" />
              <span>Export Trimmed Video</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO FRAMES */}
      {mode === 'video-frames' && meta ? (
        <div className="space-y-4">
          <BrutalCard className="p-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <BrutalSlider
                label="Extract FPS"
                value={framesFps}
                min={0.2}
                max={10}
                step={0.2}
                unit=" fps"
                defaultValue={1}
                onChange={setFramesFps}
              />
              <BrutalSlider
                label="Start Time"
                value={framesStart}
                min={0}
                max={Math.max(0, Number((framesEnd - 0.1).toFixed(2)))}
                step={0.1}
                unit="s"
                onChange={setFramesStart}
              />
              <BrutalSlider
                label="End Time"
                value={framesEnd}
                min={Math.min(meta.duration, Number((framesStart + 0.1).toFixed(2)))}
                max={Number(meta.duration.toFixed(2))}
                step={0.1}
                unit="s"
                onChange={setFramesEnd}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[var(--ink-2)]">
                Capped at 180 PNG frames per batch for browser memory safety.
              </div>
              <div className="flex items-center gap-2">
                <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleExtractFrames}>
                  <ImageIcon className="h-4 w-4" />
                  <span>Extract Frames</span>
                </BrutalButton>
                {extractedFrames.length > 0 ? (
                  <BrutalButton type="button" variant="accent" onClick={handleDownloadFramesZip}>
                    <Download className="h-4 w-4" />
                    <span>Download ZIP ({extractedFrames.length})</span>
                  </BrutalButton>
                ) : null}
              </div>
            </div>
          </BrutalCard>

          {extractedFrames.length > 0 ? (
            <BrutalCard className="p-4 space-y-3">
              <div className="mono-label text-[var(--ink-2)]">
                EXTRACTED FILMSTRIP ({extractedFrames.length} PNGs)
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {extractedFrames.map((f, idx) => (
                  <div
                    key={f.id}
                    className="space-y-1.5 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] p-2"
                  >
                    <img src={f.url} alt={`Frame ${idx + 1}`} className="w-full rounded object-cover" />
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span>{f.time.toFixed(2)}s</span>
                      <button
                        type="button"
                        className="font-bold underline cursor-pointer"
                        onClick={() => triggerBlobDownload(f.blob, `frame-${idx + 1}.png`)}
                      >
                        PNG
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </BrutalCard>
          ) : null}
        </div>
      ) : null}

      {/* MODE: VIDEO THUMBNAILS (CONTACT SHEET) */}
      {mode === 'video-thumbnails' && meta ? (
        <div className="space-y-4">
          <BrutalCard className="p-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <BrutalSlider
                label="Columns"
                value={sheetCols}
                min={2}
                max={8}
                step={1}
                defaultValue={4}
                onChange={setSheetCols}
              />
              <BrutalSlider
                label="Rows"
                value={sheetRows}
                min={1}
                max={8}
                step={1}
                defaultValue={3}
                onChange={setSheetRows}
              />
              <BrutalSlider
                label="Tile Width"
                value={sheetThumbWidth}
                min={160}
                max={480}
                step={20}
                unit=" px"
                defaultValue={240}
                onChange={setSheetThumbWidth}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap gap-6">
                <BrutalToggle
                  label="Show Timestamps"
                  checked={sheetTimestamps}
                  onChange={setSheetTimestamps}
                />
                <BrutalToggle label="Dark Background" checked={sheetDarkBg} onChange={setSheetDarkBg} />
              </div>
              <div className="flex items-center gap-2">
                <BrutalButton
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={handleGenerateContactSheet}
                >
                  <Grid className="h-4 w-4" />
                  <span>Generate Contact Sheet</span>
                </BrutalButton>
                {sheetReady ? (
                  <BrutalButton type="button" variant="accent" onClick={handleDownloadOutput}>
                    <Download className="h-4 w-4" />
                    <span>Download PNG</span>
                  </BrutalButton>
                ) : null}
              </div>
            </div>
          </BrutalCard>

          <BrutalCard className={`p-4 ${sheetReady ? '' : 'hidden'}`}>
            <canvas
              ref={sheetCanvasRef}
              className="mx-auto max-w-full rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
            />
          </BrutalCard>
        </div>
      ) : null}

      {/* MODE: VIDEO TO GIF */}
      {mode === 'video-to-gif' && meta ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalSlider
              label="Start Time"
              value={gifStart}
              min={0}
              max={Math.max(0, Number((gifEnd - 0.2).toFixed(2)))}
              step={0.1}
              unit="s"
              onChange={setGifStart}
            />
            <BrutalSlider
              label="End Time"
              value={gifEnd}
              min={Math.min(meta.duration, Number((gifStart + 0.2).toFixed(2)))}
              max={Number(meta.duration.toFixed(2))}
              step={0.1}
              unit="s"
              onChange={setGifEnd}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <BrutalSlider
              label="Frame Rate"
              value={gifFps}
              min={4}
              max={24}
              step={1}
              unit=" fps"
              defaultValue={10}
              onChange={setGifFps}
            />
            <BrutalSlider
              label="Output Width"
              value={gifWidth}
              min={160}
              max={800}
              step={20}
              unit=" px"
              defaultValue={420}
              onChange={setGifWidth}
            />
            <BrutalSlider
              label="Max Palette Colors"
              value={gifMaxColors}
              min={16}
              max={256}
              step={16}
              defaultValue={128}
              onChange={setGifMaxColors}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle label="Loop Forever" checked={gifLoop} onChange={setGifLoop} />
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleExportGif}>
              <Download className="h-4 w-4" />
              <span>Create Animated GIF</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO CROP */}
      {mode === 'video-crop' && meta ? (
        <BrutalCard className="p-4 space-y-4">
          <canvas
            ref={cropPreviewCanvasRef}
            className="mx-auto max-h-64 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
          />
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Full', ratio: meta.width / meta.height },
              { label: '16:9', ratio: 16 / 9 },
              { label: '9:16', ratio: 9 / 16 },
              { label: '1:1', ratio: 1 },
              { label: '4:3', ratio: 4 / 3 },
              { label: '4:5', ratio: 4 / 5 },
            ].map((p) => (
              <BrutalButton
                key={p.label}
                type="button"
                size="sm"
                onClick={() => {
                  let w = meta.width;
                  let h = Math.round(w / p.ratio);
                  if (h > meta.height) {
                    h = meta.height;
                    w = Math.round(h * p.ratio);
                  }
                  w = Math.max(16, Math.round(w / 2) * 2);
                  h = Math.max(16, Math.round(h / 2) * 2);
                  setCropW(w);
                  setCropH(h);
                  setCropX(Math.round((meta.width - w) / 2));
                  setCropY(Math.round((meta.height - h) / 2));
                }}
              >
                {p.label}
              </BrutalButton>
            ))}
          </div>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            <BrutalInput
              label="X Offset"
              type="number"
              min={0}
              max={Math.max(0, meta.width - cropW)}
              value={cropX}
              onChange={(e) => setCropX(Math.max(0, Math.min(meta.width - cropW, Number(e.target.value) || 0)))}
            />
            <BrutalInput
              label="Y Offset"
              type="number"
              min={0}
              max={Math.max(0, meta.height - cropH)}
              value={cropY}
              onChange={(e) => setCropY(Math.max(0, Math.min(meta.height - cropH, Number(e.target.value) || 0)))}
            />
            <BrutalInput
              label="Width"
              type="number"
              min={16}
              max={meta.width - cropX}
              value={cropW}
              onChange={(e) => setCropW(Math.max(16, Math.min(meta.width - cropX, Number(e.target.value) || 16)))}
            />
            <BrutalInput
              label="Height"
              type="number"
              min={16}
              max={meta.height - cropY}
              value={cropH}
              onChange={(e) => setCropH(Math.max(16, Math.min(meta.height - cropY, Number(e.target.value) || 16)))}
            />
          </div>
          <div className="flex justify-end">
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
              <Scissors className="h-4 w-4" />
              <span>Export Cropped Video ({cropW}×{cropH})</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO COMPRESS */}
      {mode === 'video-compress' && meta ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <BrutalSlider
              label="Resolution Scale"
              value={compressScale}
              min={25}
              max={100}
              step={5}
              unit="%"
              defaultValue={75}
              onChange={setCompressScale}
            />
            <BrutalSlider
              label="Video Bitrate"
              value={compressBitrateKbps}
              min={200}
              max={4000}
              step={100}
              unit=" kbps"
              defaultValue={1000}
              onChange={setCompressBitrateKbps}
            />
            <BrutalSlider
              label="Target FPS"
              value={compressFps}
              min={15}
              max={60}
              step={5}
              unit=" fps"
              defaultValue={30}
              onChange={setCompressFps}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle
              label="Strip Audio Track"
              description="Saves extra bandwidth when sound is not needed"
              checked={compressMute}
              onChange={setCompressMute}
            />
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
              <Download className="h-4 w-4" />
              <span>Compress Video</span>
            </BrutalButton>
          </div>
          <div className="font-mono text-xs text-[var(--ink-2)]">
            Output dimensions: {Math.round((meta.width * compressScale) / 200) * 2}×
            {Math.round((meta.height * compressScale) / 200) * 2} · Est. size ~
            {formatBytes((compressBitrateKbps * 1000 * meta.duration) / 8)}
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO RESIZE */}
      {mode === 'video-resize' && meta ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: '1080p', h: 1080 },
              { label: '720p', h: 720 },
              { label: '480p', h: 480 },
              { label: '360p', h: 360 },
            ].map((p) => (
              <BrutalButton
                key={p.label}
                type="button"
                size="sm"
                onClick={() => {
                  const newH = p.h;
                  const newW = Math.round(((newH * meta.width) / meta.height) / 2) * 2;
                  setResizeH(newH);
                  setResizeW(newW);
                }}
              >
                {p.label}
              </BrutalButton>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalInput
              label="Width (px)"
              type="number"
              min={64}
              max={3840}
              value={resizeW}
              onChange={(e) => {
                const w = Math.max(64, Math.min(3840, Number(e.target.value) || 64));
                setResizeW(w);
                if (lockAspect) {
                  setResizeH(Math.max(64, Math.round(((w * meta.height) / meta.width) / 2) * 2));
                }
              }}
            />
            <BrutalInput
              label="Height (px)"
              type="number"
              min={64}
              max={2160}
              value={resizeH}
              onChange={(e) => {
                const h = Math.max(64, Math.min(2160, Number(e.target.value) || 64));
                setResizeH(h);
                if (lockAspect) {
                  setResizeW(Math.max(64, Math.round(((h * meta.width) / meta.height) / 2) * 2));
                }
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle label="Lock Aspect Ratio" checked={lockAspect} onChange={setLockAspect} />
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
              <Download className="h-4 w-4" />
              <span>Export {resizeW}×{resizeH}</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: MUTE VIDEO */}
      {mode === 'mute-video' ? (
        <BrutalCard className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
            <VolumeX className="h-4 w-4 text-[var(--ink)]" />
            <span>Re-encodes the canvas video stream with zero audio tracks.</span>
          </div>
          <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
            <VolumeX className="h-4 w-4" />
            <span>Strip Audio & Export</span>
          </BrutalButton>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO ROTATE */}
      {mode === 'video-rotate' ? (
        <BrutalCard className="p-4 space-y-4">
          <div>
            <div className="mono-label mb-2 text-[var(--ink-2)]">ROTATION</div>
            <BrutalTabs
              tabs={[
                { id: '0', label: '0°' },
                { id: '90', label: '90° CW' },
                { id: '180', label: '180°' },
                { id: '270', label: '270° CW' },
              ]}
              active={String(rotationDeg)}
              onChange={(id) => setRotationDeg(Number(id) as 0 | 90 | 180 | 270)}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-6">
              <BrutalToggle label="Flip Horizontal" checked={flipH} onChange={setFlipH} />
              <BrutalToggle label="Flip Vertical" checked={flipV} onChange={setFlipV} />
            </div>
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
              <RotateCw className="h-4 w-4" />
              <span>Export Transformed Video</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO SPEED */}
      {mode === 'video-speed' && meta ? (
        <BrutalCard className="p-4 space-y-4">
          <BrutalSlider
            label="Playback Speed"
            value={videoSpeed}
            min={0.25}
            max={4}
            step={0.25}
            unit="x"
            defaultValue={2}
            onChange={setVideoSpeed}
          />
          <div className="flex flex-wrap gap-1.5">
            {[0.25, 0.5, 1, 1.5, 2, 3, 4].map((s) => (
              <BrutalButton
                key={s}
                type="button"
                size="sm"
                variant={videoSpeed === s ? 'primary' : 'default'}
                onClick={() => setVideoSpeed(s)}
              >
                {s}x
              </BrutalButton>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle
              label="Mute Audio (recommended for 0.25x / 4x)"
              checked={speedMute}
              onChange={setSpeedMute}
            />
            <BrutalButton type="button" variant="primary" disabled={busy} onClick={handleRunMode}>
              <span>Export ({formatDuration(meta.duration / videoSpeed)})</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VIDEO CONVERTER */}
      {mode === 'video-converter' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <BrutalSelect
              label="Container / Codec (Browser Supported)"
              value={convMimeIdx}
              onChange={(e) => setConvMimeIdx(Number(e.target.value))}
            >
              {supportedMimes.length > 0 ? (
                supportedMimes.map((m, idx) => (
                  <option key={m.mime} value={idx}>
                    {m.label}
                  </option>
                ))
              ) : (
                <option value={0}>No MediaRecorder codecs available</option>
              )}
            </BrutalSelect>
            <BrutalSlider
              label="Bitrate"
              value={convBitrateKbps}
              min={500}
              max={8000}
              step={250}
              unit=" kbps"
              defaultValue={2500}
              onChange={setConvBitrateKbps}
            />
            <BrutalSlider
              label="Frame Rate"
              value={convFps}
              min={15}
              max={60}
              step={5}
              unit=" fps"
              defaultValue={30}
              onChange={setConvFps}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle label="Include Audio Track" checked={convAudio} onChange={setConvAudio} />
            <BrutalButton
              type="button"
              variant="primary"
              disabled={busy || supportedMimes.length === 0}
              onClick={handleRunMode}
            >
              <Download className="h-4 w-4" />
              <span>Convert Video</span>
            </BrutalButton>
          </div>
        </BrutalCard>
      ) : null}

      {/* Output preview & download */}
      {outputUrl && outputBlob ? (
        <BrutalCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-2)]">EXPORTED RESULT</div>
              <div className="font-mono text-xs text-[var(--ink)]">
                {formatBytes(outputBlob.size)} · .{outputExt.toUpperCase()}
                {videoFile.size > 0
                  ? ` (${Math.round((outputBlob.size / videoFile.size) * 100)}% of original)`
                  : ''}
              </div>
            </div>
            <BrutalButton type="button" variant="accent" onClick={handleDownloadOutput}>
              <Download className="h-4 w-4" />
              <span>Download .{outputExt.toUpperCase()}</span>
            </BrutalButton>
          </div>

          {outputExt === 'gif' ? (
            <img
              src={outputUrl}
              alt="Generated GIF"
              className="mx-auto max-h-80 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
            />
          ) : (
            <video
              src={outputUrl}
              controls
              playsInline
              className="mx-auto max-h-80 w-full rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-black object-contain"
            />
          )}
        </BrutalCard>
      ) : null}
    </div>
  );
};

export default VideoSuiteEngine;
