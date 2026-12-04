import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Circle,
  Download,
  Mic,
  Monitor,
  Pause,
  Play,
  Square,
  Trash2,
  Video,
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
  triggerBlobDownload,
} from '../../components/ui';
import { audioBufferToWavBlob, getAudioContextCtor } from './audioUtils';

type RecorderMode =
  | 'screen-recorder'
  | 'webcam-recorder'
  | 'voice-recorder'
  | 'webcam-photo';

type PhotoFilterId = 'none' | 'grayscale(100%)' | 'sepia(100%)' | 'contrast(160%)' | 'invert(100%)';

interface CapturedPhoto {
  id: string;
  url: string;
  blob: Blob;
  ext: 'png' | 'jpg';
  width: number;
  height: number;
}

const VALID_MODES: RecorderMode[] = [
  'screen-recorder',
  'webcam-recorder',
  'voice-recorder',
  'webcam-photo',
];

function resolveRecorderMode(tool: ToolEngineProps['tool']): RecorderMode {
  const raw = (tool.preset?.mode as string) || tool.slug;
  return VALID_MODES.includes(raw as RecorderMode) ? (raw as RecorderMode) : 'voice-recorder';
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function pickVideoMime(): { mime: string; ext: string } {
  const candidates = [
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];
  if (typeof MediaRecorder === 'undefined') return { mime: 'video/webm', ext: 'webm' };
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    } catch {
      // ignore
    }
  }
  return { mime: 'video/webm', ext: 'webm' };
}

function pickAudioMime(): { mime: string; ext: string } {
  const candidates = [
    { mime: 'audio/webm;codecs=opus', ext: 'webm' },
    { mime: 'audio/webm', ext: 'webm' },
    { mime: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mime: 'audio/mp4', ext: 'm4a' },
  ];
  if (typeof MediaRecorder === 'undefined') return { mime: 'audio/webm', ext: 'webm' };
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    } catch {
      // ignore
    }
  }
  return { mime: 'audio/webm', ext: 'webm' };
}

const MediaRecorderEngine: React.FC<ToolEngineProps> = ({
  tool,
  onStatusChange,
  onRegisterActions,
}) => {
  const { showToast, resolvedTheme } = useApp();
  const mode = useMemo(() => resolveRecorderMode(tool), [tool]);

  // Device lists
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [selectedMic, setSelectedMic] = useState('');

  // Stream & recorder state
  const [streamActive, setStreamActive] = useState(false);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Recorded output
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedExt, setRecordedExt] = useState('webm');
  const [convertingWav, setConvertingWav] = useState(false);

  // Screen recorder options
  const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
  const [includeMicAudio, setIncludeMicAudio] = useState(false);

  // Webcam options
  const [camResolution, setCamResolution] = useState<'480p' | '720p' | '1080p'>('720p');
  const [mirrorPreview, setMirrorPreview] = useState(true);

  // Photo options
  const [photoFilter, setPhotoFilter] = useState<PhotoFilterId>('none');
  const [countdownSec, setCountdownSec] = useState<0 | 3 | 5>(0);
  const [countdownRemaining, setCountdownRemaining] = useState<number | null>(null);
  const [photoFormat, setPhotoFormat] = useState<'png' | 'jpg'>('png');
  const [jpegQuality, setJpegQuality] = useState(92);
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);

  // Refs for cleanup
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mixCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const vids = list.filter((d) => d.kind === 'videoinput');
      const auds = list.filter((d) => d.kind === 'audioinput');
      setVideoDevices(vids);
      setAudioDevices(auds);
      if (vids.length > 0 && !selectedCamera) setSelectedCamera(vids[0].deviceId);
      if (auds.length > 0 && !selectedMic) setSelectedMic(auds[0].deviceId);
    } catch {
      // ignore enumeration errors
    }
  }, [selectedCamera, selectedMic]);

  const stopAllStreams = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;

    streamsRef.current.forEach((s) => {
      s.getTracks().forEach((t) => t.stop());
    });
    streamsRef.current = [];

    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    if (mixCtxRef.current && mixCtxRef.current.state !== 'closed') {
      void mixCtxRef.current.close().catch(() => {});
    }
    mixCtxRef.current = null;
    analyserRef.current = null;

    setCountdownRemaining(null);
    setStreamActive(false);
    setRecState('idle');
  }, []);

  useEffect(() => {
    void refreshDevices();
    return () => {
      stopAllStreams();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      photos.forEach((p) => URL.revokeObjectURL(p.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stop streams if tool mode changes
  useEffect(() => {
    stopAllStreams();
  }, [mode, stopAllStreams]);

  // Voice recorder waveform visualizer loop
  useEffect(() => {
    if (mode !== 'voice-recorder') return;
    const canvas = waveCanvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        const w = canvas.width;
        const h = canvas.height;
        const isDark = resolvedTheme === 'dark';
        ctx2d.fillStyle = isDark ? '#141416' : '#f8f8f5';
        ctx2d.fillRect(0, 0, w, h);

        ctx2d.strokeStyle = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';
        ctx2d.lineWidth = 1;
        ctx2d.beginPath();
        ctx2d.moveTo(0, h / 2);
        ctx2d.lineTo(w, h / 2);
        ctx2d.stroke();

        const analyser = analyserRef.current;
        if (analyser && streamActive) {
          const buf = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(buf);
          ctx2d.strokeStyle = recState === 'recording' ? '#ef4444' : isDark ? '#38bdf8' : '#111111';
          ctx2d.lineWidth = 2.2;
          ctx2d.beginPath();
          const slice = w / buf.length;
          for (let i = 0; i < buf.length; i++) {
            const y = h / 2 - buf[i] * (h * 0.44);
            if (i === 0) ctx2d.moveTo(0, y);
            else ctx2d.lineTo(i * slice, y);
          }
          ctx2d.stroke();
        }
      }
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [mode, recState, resolvedTheme, streamActive]);

  const attachPreviewStream = useCallback((stream: MediaStream) => {
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = stream;
      void liveVideoRef.current.play().catch(() => {});
    }
  }, []);

  const beginMediaRecorder = useCallback(
    (stream: MediaStream, kind: 'video' | 'audio') => {
      if (typeof MediaRecorder === 'undefined') {
        setErrorMsg('MediaRecorder is not supported in this browser.');
        return;
      }
      const { mime, ext } = kind === 'video' ? pickVideoMime() : pickAudioMime();
      chunksRef.current = [];
      setRecordedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setRecordedBlob(null);

      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: mime });
          const url = URL.createObjectURL(blob);
          setRecordedBlob(blob);
          setRecordedUrl(url);
          setRecordedExt(ext);
          onStatusChange?.(`Recording saved (${formatBytes(blob.size)})`);
          showToast('Recording ready');
        }
        setRecState('idle');
      };

      recorderRef.current = recorder;
      recorder.start(250);
      setElapsedSec(0);
      setRecState('recording');
      onStatusChange?.('Recording...');

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    },
    [onStatusChange, showToast]
  );

  // Start Screen Recording
  const handleStartScreen = useCallback(async () => {
    setErrorMsg(null);
    stopAllStreams();
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Screen capture (getDisplayMedia) is not supported in this browser.');
      }
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: includeSystemAudio,
      });
      streamsRef.current.push(displayStream);

      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          stopAllStreams();
        };
      }

      let recordStream = displayStream;
      if (includeMicAudio) {
        const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamsRef.current.push(micStream);

        const Ctx = getAudioContextCtor();
        const ctx = new Ctx();
        mixCtxRef.current = ctx;
        const dest = ctx.createMediaStreamDestination();

        if (displayStream.getAudioTracks().length > 0) {
          const sysSrc = ctx.createMediaStreamSource(
            new MediaStream(displayStream.getAudioTracks())
          );
          sysSrc.connect(dest);
        }
        const micSrc = ctx.createMediaStreamSource(micStream);
        micSrc.connect(dest);

        recordStream = new MediaStream([
          ...displayStream.getVideoTracks(),
          ...dest.stream.getAudioTracks(),
        ]);
      }

      attachPreviewStream(displayStream);
      setStreamActive(true);
      beginMediaRecorder(recordStream, 'video');
    } catch (err) {
      stopAllStreams();
      const msg = err instanceof Error ? err.message : 'Screen capture permission denied.';
      setErrorMsg(msg);
      showToast(msg);
    }
  }, [attachPreviewStream, beginMediaRecorder, includeMicAudio, includeSystemAudio, showToast, stopAllStreams]);

  // Start Webcam Preview (for webcam-recorder or webcam-photo)
  const handleStartCamera = useCallback(
    async (withAudio: boolean) => {
      setErrorMsg(null);
      stopAllStreams();
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access (getUserMedia) is not supported in this browser.');
        }
        const resMap = {
          '480p': { width: 854, height: 480 },
          '720p': { width: 1280, height: 720 },
          '1080p': { width: 1920, height: 1080 },
        }[camResolution];

        const stream = await navigator.mediaDevices.getUserMedia({
          video: selectedCamera
            ? { deviceId: { exact: selectedCamera }, ...resMap }
            : resMap,
          audio: withAudio
            ? selectedMic
              ? { deviceId: { exact: selectedMic } }
              : true
            : false,
        });
        streamsRef.current.push(stream);
        attachPreviewStream(stream);
        setStreamActive(true);
        void refreshDevices();
        onStatusChange?.('Camera ready');
        return stream;
      } catch (err) {
        stopAllStreams();
        const msg = err instanceof Error ? err.message : 'Could not access camera.';
        setErrorMsg(msg);
        showToast(msg);
        return null;
      }
    },
    [
      attachPreviewStream,
      camResolution,
      onStatusChange,
      refreshDevices,
      selectedCamera,
      selectedMic,
      showToast,
      stopAllStreams,
    ]
  );

  // Start Voice Recording
  const handleStartVoice = useCallback(async () => {
    setErrorMsg(null);
    stopAllStreams();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedMic ? { deviceId: { exact: selectedMic } } : true,
      });
      streamsRef.current.push(stream);

      const Ctx = getAudioContextCtor();
      const ctx = new Ctx();
      mixCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      src.connect(analyser);
      analyserRef.current = analyser;

      setStreamActive(true);
      void refreshDevices();
      beginMediaRecorder(stream, 'audio');
    } catch (err) {
      stopAllStreams();
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      setErrorMsg(msg);
      showToast(msg);
    }
  }, [beginMediaRecorder, refreshDevices, selectedMic, showToast, stopAllStreams]);

  const handlePauseResume = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setRecState('paused');
      onStatusChange?.('Paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
      setRecState('recording');
      onStatusChange?.('Recording...');
    }
  }, [onStatusChange]);

  const handleStopRecording = useCallback(() => {
    stopAllStreams();
  }, [stopAllStreams]);

  // Capture photo immediately
  const capturePhotoNow = useCallback(() => {
    const video = liveVideoRef.current;
    if (!video || video.videoWidth === 0) return;

    const w = video.videoWidth;
    const h = video.videoHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (photoFilter !== 'none') {
      ctx.filter = photoFilter;
    }
    if (mirrorPreview) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, w, h);
    ctx.restore();

    const mime = photoFormat === 'jpg' ? 'image/jpeg' : 'image/png';
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const item: CapturedPhoto = {
          id: Math.random().toString(36).slice(2, 9),
          url,
          blob,
          ext: photoFormat,
          width: w,
          height: h,
        };
        setPhotos((prev) => [item, ...prev]);
        showToast(`Captured ${w}×${h} ${photoFormat.toUpperCase()}`);
      },
      mime,
      photoFormat === 'jpg' ? jpegQuality / 100 : undefined
    );
  }, [jpegQuality, mirrorPreview, photoFilter, photoFormat, showToast]);

  const handleCapturePhoto = useCallback(() => {
    if (!streamActive) return;
    if (countdownSec === 0) {
      capturePhotoNow();
      return;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
    }
    let left = countdownSec;
    setCountdownRemaining(left);
    countdownTimerRef.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setCountdownRemaining(null);
        capturePhotoNow();
      } else {
        setCountdownRemaining(left);
      }
    }, 1000);
  }, [capturePhotoNow, countdownSec, streamActive]);

  const handleDownloadWavFromVoice = useCallback(async () => {
    if (!recordedBlob) return;
    setConvertingWav(true);
    try {
      const arrayBuf = await recordedBlob.arrayBuffer();
      const Ctx = getAudioContextCtor();
      const ctx = new Ctx();
      try {
        const audioBuf = await ctx.decodeAudioData(arrayBuf);
        const wavBlob = audioBufferToWavBlob(audioBuf, 16);
        const name = `voice-recording-${Date.now()}.wav`;
        triggerBlobDownload(wavBlob, name);
        showToast(`Exported ${name}`);
      } finally {
        await ctx.close().catch(() => {});
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not convert recording to WAV');
    } finally {
      setConvertingWav(false);
    }
  }, [recordedBlob, showToast]);

  useEffect(() => {
    if (mode === 'webcam-photo') {
      onRegisterActions?.(
        streamActive ? (
          <BrutalButton type="button" size="sm" variant="primary" onClick={handleCapturePhoto}>
            <Camera className="h-3.5 w-3.5" />
            <span>Take Photo</span>
          </BrutalButton>
        ) : null
      );
      return;
    }

    onRegisterActions?.(
      recordedBlob ? (
        <BrutalButton
          type="button"
          size="sm"
          variant="primary"
          onClick={() => triggerBlobDownload(recordedBlob, `${mode}-${Date.now()}.${recordedExt}`)}
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download .{recordedExt.toUpperCase()}</span>
        </BrutalButton>
      ) : null
    );
  }, [handleCapturePhoto, mode, onRegisterActions, recordedBlob, recordedExt, streamActive]);

  return (
    <div className="space-y-4">
      {errorMsg ? (
        <BrutalCard className="border-[var(--danger)] p-3 text-xs font-bold text-[var(--danger)]">
          {errorMsg}
        </BrutalCard>
      ) : null}

      {/* MODE: SCREEN RECORDER */}
      {mode === 'screen-recorder' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Monitor className="h-4 w-4" />
              <span className="mono-label text-[var(--ink-2)]">SCREEN RECORDER</span>
              {recState !== 'idle' ? (
                <span className="rounded bg-[var(--danger)] px-2 py-0.5 font-mono text-xs font-bold text-white">
                  {recState === 'paused' ? 'PAUSED' : 'REC'} · {formatClock(elapsedSec)}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {recState === 'idle' ? (
                <BrutalButton type="button" variant="primary" onClick={handleStartScreen}>
                  <Circle className="h-4 w-4" />
                  <span>Start Screen Recording</span>
                </BrutalButton>
              ) : (
                <>
                  <BrutalButton type="button" onClick={handlePauseResume}>
                    {recState === 'paused' ? (
                      <>
                        <Play className="h-4 w-4" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-4 w-4" />
                        <span>Pause</span>
                      </>
                    )}
                  </BrutalButton>
                  <BrutalButton type="button" variant="danger" onClick={handleStopRecording}>
                    <Square className="h-4 w-4" />
                    <span>Stop</span>
                  </BrutalButton>
                </>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalToggle
              label="Include System / Tab Audio"
              description="Browser prompts if tab/system audio sharing is available"
              checked={includeSystemAudio}
              onChange={setIncludeSystemAudio}
            />
            <BrutalToggle
              label="Mix Microphone Audio"
              description="Mixes mic input via Web Audio API during recording"
              checked={includeMicAudio}
              onChange={setIncludeMicAudio}
            />
          </div>

          <div className="overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-black">
            <video
              ref={liveVideoRef}
              muted
              autoPlay
              playsInline
              className="mx-auto max-h-[360px] w-full object-contain"
            />
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: WEBCAM RECORDER */}
      {mode === 'webcam-recorder' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <BrutalSelect
              label="Camera"
              value={selectedCamera}
              onChange={(e) => setSelectedCamera(e.target.value)}
            >
              {videoDevices.length === 0 ? (
                <option value="">Default Camera</option>
              ) : (
                videoDevices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))
              )}
            </BrutalSelect>
            <BrutalSelect
              label="Microphone"
              value={selectedMic}
              onChange={(e) => setSelectedMic(e.target.value)}
            >
              {audioDevices.length === 0 ? (
                <option value="">Default Microphone</option>
              ) : (
                audioDevices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Mic ${i + 1}`}
                  </option>
                ))
              )}
            </BrutalSelect>
            <BrutalSelect
              label="Resolution"
              value={camResolution}
              onChange={(e) => setCamResolution(e.target.value as typeof camResolution)}
            >
              <option value="480p">480p (854×480)</option>
              <option value="720p">720p HD (1280×720)</option>
              <option value="1080p">1080p Full HD (1920×1080)</option>
            </BrutalSelect>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <BrutalToggle label="Mirror Preview" checked={mirrorPreview} onChange={setMirrorPreview} />
            <div className="flex flex-wrap items-center gap-2">
              {recState !== 'idle' ? (
                <span className="rounded bg-[var(--danger)] px-2 py-1 font-mono text-xs font-bold text-white">
                  {recState === 'paused' ? 'PAUSED' : 'REC'} · {formatClock(elapsedSec)}
                </span>
              ) : null}

              {!streamActive ? (
                <BrutalButton type="button" onClick={() => void handleStartCamera(true)}>
                  <Video className="h-4 w-4" />
                  <span>Open Camera</span>
                </BrutalButton>
              ) : null}

              {recState === 'idle' ? (
                <BrutalButton
                  type="button"
                  variant="primary"
                  onClick={async () => {
                    const s =
                      streamActive && streamsRef.current[0]
                        ? streamsRef.current[0]
                        : await handleStartCamera(true);
                    if (s) beginMediaRecorder(s, 'video');
                  }}
                >
                  <Circle className="h-4 w-4" />
                  <span>Start Recording</span>
                </BrutalButton>
              ) : (
                <>
                  <BrutalButton type="button" onClick={handlePauseResume}>
                    {recState === 'paused' ? 'Resume' : 'Pause'}
                  </BrutalButton>
                  <BrutalButton type="button" variant="danger" onClick={handleStopRecording}>
                    <Square className="h-4 w-4" />
                    <span>Stop</span>
                  </BrutalButton>
                </>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-black">
            <video
              ref={liveVideoRef}
              muted
              autoPlay
              playsInline
              className="mx-auto max-h-[360px] w-full object-contain"
              style={{ transform: mirrorPreview ? 'scaleX(-1)' : undefined }}
            />
          </div>
        </BrutalCard>
      ) : null}

      {/* MODE: VOICE RECORDER */}
      {mode === 'voice-recorder' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex-1 min-w-[220px]">
              <BrutalSelect
                label="Microphone Input"
                value={selectedMic}
                onChange={(e) => setSelectedMic(e.target.value)}
              >
                {audioDevices.length === 0 ? (
                  <option value="">Default Microphone</option>
                ) : (
                  audioDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Mic ${i + 1}`}
                    </option>
                  ))
                )}
              </BrutalSelect>
            </div>

            <div className="flex items-center gap-2">
              {recState !== 'idle' ? (
                <span className="rounded bg-[var(--danger)] px-2.5 py-1.5 font-mono text-xs font-bold text-white">
                  {recState === 'paused' ? 'PAUSED' : 'REC'} · {formatClock(elapsedSec)}
                </span>
              ) : null}

              {recState === 'idle' ? (
                <BrutalButton type="button" variant="primary" onClick={handleStartVoice}>
                  <Mic className="h-4 w-4" />
                  <span>Record Voice</span>
                </BrutalButton>
              ) : (
                <>
                  <BrutalButton type="button" onClick={handlePauseResume}>
                    {recState === 'paused' ? 'Resume' : 'Pause'}
                  </BrutalButton>
                  <BrutalButton type="button" variant="danger" onClick={handleStopRecording}>
                    <Square className="h-4 w-4" />
                    <span>Stop</span>
                  </BrutalButton>
                </>
              )}
            </div>
          </div>

          <canvas
            ref={waveCanvasRef}
            width={960}
            height={160}
            className="w-full h-36 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)]"
          />
        </BrutalCard>
      ) : null}

      {/* MODE: WEBCAM PHOTO */}
      {mode === 'webcam-photo' ? (
        <div className="space-y-4">
          <BrutalCard className="p-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <BrutalSelect
                label="Camera"
                value={selectedCamera}
                onChange={(e) => setSelectedCamera(e.target.value)}
              >
                {videoDevices.length === 0 ? (
                  <option value="">Default Camera</option>
                ) : (
                  videoDevices.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))
                )}
              </BrutalSelect>

              <BrutalSelect
                label="Filter"
                value={photoFilter}
                onChange={(e) => setPhotoFilter(e.target.value as PhotoFilterId)}
              >
                <option value="none">Normal</option>
                <option value="grayscale(100%)">Grayscale</option>
                <option value="sepia(100%)">Sepia</option>
                <option value="contrast(160%)">High Contrast</option>
                <option value="invert(100%)">Invert</option>
              </BrutalSelect>

              <div>
                <div className="mono-label mb-1.5 text-[var(--ink-2)]">TIMER</div>
                <BrutalTabs
                  tabs={[
                    { id: '0', label: 'Instant' },
                    { id: '3', label: '3s' },
                    { id: '5', label: '5s' },
                  ]}
                  active={String(countdownSec)}
                  onChange={(id) => setCountdownSec(Number(id) as 0 | 3 | 5)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <BrutalToggle label="Mirror" checked={mirrorPreview} onChange={setMirrorPreview} />
                <BrutalTabs
                  tabs={[
                    { id: 'png', label: 'PNG' },
                    { id: 'jpg', label: 'JPEG' },
                  ]}
                  active={photoFormat}
                  onChange={(id) => setPhotoFormat(id as 'png' | 'jpg')}
                />
              </div>

              <div className="flex items-center gap-2">
                {!streamActive ? (
                  <BrutalButton type="button" variant="primary" onClick={() => void handleStartCamera(false)}>
                    <Camera className="h-4 w-4" />
                    <span>Start Camera</span>
                  </BrutalButton>
                ) : (
                  <>
                    <BrutalButton
                      type="button"
                      variant="primary"
                      disabled={countdownRemaining !== null}
                      onClick={handleCapturePhoto}
                    >
                      <Camera className="h-4 w-4" />
                      <span>
                        {countdownRemaining !== null ? `Capturing in ${countdownRemaining}...` : 'Capture Photo'}
                      </span>
                    </BrutalButton>
                    <BrutalButton type="button" variant="danger" onClick={stopAllStreams}>
                      Stop Camera
                    </BrutalButton>
                  </>
                )}
              </div>
            </div>

            {photoFormat === 'jpg' ? (
              <BrutalSlider
                label="JPEG Quality"
                value={jpegQuality}
                min={50}
                max={100}
                step={2}
                unit="%"
                defaultValue={92}
                onChange={setJpegQuality}
              />
            ) : null}

            <div className="relative overflow-hidden rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-black">
              <video
                ref={liveVideoRef}
                muted
                autoPlay
                playsInline
                className="mx-auto max-h-[380px] w-full object-contain"
                style={{
                  transform: mirrorPreview ? 'scaleX(-1)' : undefined,
                  filter: photoFilter === 'none' ? undefined : photoFilter,
                }}
              />
              {countdownRemaining !== null ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <div className="font-mono text-7xl font-black text-white drop-shadow">
                    {countdownRemaining}
                  </div>
                </div>
              ) : null}
            </div>
          </BrutalCard>

          {photos.length > 0 ? (
            <BrutalCard className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[var(--ink-2)]">
                  CAPTURED PHOTOS ({photos.length})
                </span>
                <BrutalButton
                  type="button"
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    photos.forEach((p) => URL.revokeObjectURL(p.url));
                    setPhotos([]);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear All</span>
                </BrutalButton>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {photos.map((p, idx) => (
                  <div
                    key={p.id}
                    className="space-y-2 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] p-2.5"
                  >
                    <img src={p.url} alt={`Captured ${idx + 1}`} className="w-full rounded" />
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span>
                        {p.width}×{p.height} · {formatBytes(p.blob.size)}
                      </span>
                      <BrutalButton
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          triggerBlobDownload(p.blob, `webcam-photo-${idx + 1}.${p.ext}`)
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>.{p.ext.toUpperCase()}</span>
                      </BrutalButton>
                    </div>
                  </div>
                ))}
              </div>
            </BrutalCard>
          ) : null}
        </div>
      ) : null}

      {/* Recorded playback & download */}
      {mode !== 'webcam-photo' && recordedUrl && recordedBlob ? (
        <BrutalCard className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="mono-label text-[var(--ink-2)]">RECORDED CLIP</div>
              <div className="font-mono text-xs text-[var(--ink)]">
                {formatBytes(recordedBlob.size)} · .{recordedExt.toUpperCase()}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <BrutalButton
                type="button"
                variant="primary"
                onClick={() =>
                  triggerBlobDownload(recordedBlob, `${mode}-${Date.now()}.${recordedExt}`)
                }
              >
                <Download className="h-4 w-4" />
                <span>Download .{recordedExt.toUpperCase()}</span>
              </BrutalButton>
              {mode === 'voice-recorder' ? (
                <BrutalButton
                  type="button"
                  variant="accent"
                  disabled={convertingWav}
                  onClick={handleDownloadWavFromVoice}
                >
                  <Download className="h-4 w-4" />
                  <span>{convertingWav ? 'Converting...' : 'Download WAV'}</span>
                </BrutalButton>
              ) : null}
            </div>
          </div>

          {mode === 'voice-recorder' ? (
            <audio src={recordedUrl} controls className="w-full" />
          ) : (
            <video
              src={recordedUrl}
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

export default MediaRecorderEngine;
