import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Play, Square, Volume2 } from 'lucide-react';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  triggerBlobDownload,
} from '../../components/ui';
import { audioBufferToWavBlob, getAudioContextCtor } from './audioUtils';

type SynthMode =
  | 'tone-generator'
  | 'noise-generator'
  | 'frequency-sweep'
  | 'binaural-beats'
  | 'dtmf-generator'
  | 'metronome';

type Waveform = OscillatorType;
type NoiseType = 'white' | 'pink' | 'brown';
type SweepCurve = 'linear' | 'exponential';
type TimeSignature = '2/4' | '3/4' | '4/4' | '6/8';

const NOTES: { label: string; freq: number }[] = [
  { label: 'C4', freq: 261.63 },
  { label: 'C#4', freq: 277.18 },
  { label: 'D4', freq: 293.66 },
  { label: 'D#4', freq: 311.13 },
  { label: 'E4', freq: 329.63 },
  { label: 'F4', freq: 349.23 },
  { label: 'F#4', freq: 369.99 },
  { label: 'G4', freq: 392.0 },
  { label: 'G#4', freq: 415.3 },
  { label: 'A4', freq: 440.0 },
  { label: 'A#4', freq: 466.16 },
  { label: 'B4', freq: 493.88 },
  { label: 'C5', freq: 523.25 },
];

const BINAURAL_PRESETS: { id: string; label: string; beatHz: number; range: string }[] = [
  { id: 'delta', label: 'Delta', beatHz: 2, range: '0.5–4 Hz · Deep sleep' },
  { id: 'theta', label: 'Theta', beatHz: 6, range: '4–8 Hz · Meditation' },
  { id: 'alpha', label: 'Alpha', beatHz: 10, range: '8–14 Hz · Relaxed focus' },
  { id: 'beta', label: 'Beta', beatHz: 20, range: '14–30 Hz · Alertness' },
  { id: 'gamma', label: 'Gamma', beatHz: 40, range: '30–50 Hz · Peak cognition' },
];

const DTMF_ROWS: string[][] = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  A: [697, 1633],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  B: [770, 1633],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  C: [852, 1633],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
  D: [941, 1633],
};

function resolveMode(tool: ToolEngineProps['tool']): SynthMode {
  const raw = (tool.preset?.mode as string) || tool.slug;
  const valid: SynthMode[] = [
    'tone-generator',
    'noise-generator',
    'frequency-sweep',
    'binaural-beats',
    'dtmf-generator',
    'metronome',
  ];
  return valid.includes(raw as SynthMode) ? (raw as SynthMode) : 'tone-generator';
}

function fillNoiseChannel(data: Float32Array, type: NoiseType): void {
  if (type === 'white') {
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return;
  }
  if (type === 'pink') {
    // Paul Kellet's refined pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      const out = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, out));
    }
    return;
  }
  // Brown noise
  let lastOut = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * white) / 1.02;
    data[i] = Math.max(-1, Math.min(1, lastOut * 3.5));
  }
}

function beatsPerMeasure(sig: TimeSignature): number {
  switch (sig) {
    case '2/4':
      return 2;
    case '3/4':
      return 3;
    case '6/8':
      return 6;
    default:
      return 4;
  }
}

const WebAudioSynthEngine: React.FC<ToolEngineProps> = ({
  tool,
  onStatusChange,
  onRegisterActions,
}) => {
  const { showToast, resolvedTheme } = useApp();
  const mode = useMemo(() => resolveMode(tool), [tool]);

  // Common state
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(50);
  const [exportDuration, setExportDuration] = useState(3);
  const [exporting, setExporting] = useState(false);

  // Tone generator
  const [waveform, setWaveform] = useState<Waveform>('sine');
  const [frequency, setFrequency] = useState(440);

  // Noise generator
  const [noiseType, setNoiseType] = useState<NoiseType>('white');

  // Frequency sweep
  const [sweepStart, setSweepStart] = useState(100);
  const [sweepEnd, setSweepEnd] = useState(2000);
  const [sweepDuration, setSweepDuration] = useState(5);
  const [sweepCurve, setSweepCurve] = useState<SweepCurve>('exponential');
  const [sweepWaveform, setSweepWaveform] = useState<Waveform>('sine');

  // Binaural beats
  const [carrierHz, setCarrierHz] = useState(200);
  const [beatHz, setBeatHz] = useState(10);

  // DTMF generator
  const [dtmfSequence, setDtmfSequence] = useState('123456789*0#');
  const [dtmfToneMs, setDtmfToneMs] = useState(120);
  const [dtmfGapMs, setDtmfGapMs] = useState(60);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  // Metronome
  const [bpm, setBpm] = useState(120);
  const [timeSignature, setTimeSignature] = useState<TimeSignature>('4/4');
  const [currentBeat, setCurrentBeat] = useState<number>(-1);
  const tapTimesRef = useRef<number[]>([]);

  // Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const activeNodesRef = useRef<{
    oscillators: OscillatorNode[];
    sources: AudioBufferSourceNode[];
  }>({ oscillators: [], sources: [] });
  const stopTimeoutRef = useRef<number | null>(null);
  const metronomeTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Metronome scheduler refs
  const bpmRef = useRef(bpm);
  const timeSigRef = useRef(timeSignature);
  const volumeRef = useRef(volume);
  const nextNoteTimeRef = useRef(0);
  const nextBeatIndexRef = useRef(0);
  const scheduledBeatsRef = useRef<{ time: number; beat: number }[]>([]);

  bpmRef.current = bpm;
  timeSigRef.current = timeSignature;
  volumeRef.current = volume;

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const Ctx = getAudioContextCtor();
      const ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      const gain = ctx.createGain();
      gain.gain.value = volumeRef.current / 100;
      gain.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      masterGainRef.current = gain;
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
    return {
      ctx: audioCtxRef.current,
      gain: masterGainRef.current!,
      analyser: analyserRef.current!,
    };
  }, []);

  const stopPlayback = useCallback(() => {
    if (stopTimeoutRef.current !== null) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    if (metronomeTimerRef.current !== null) {
      window.clearInterval(metronomeTimerRef.current);
      metronomeTimerRef.current = null;
    }
    for (const osc of activeNodesRef.current.oscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    for (const src of activeNodesRef.current.sources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeNodesRef.current = { oscillators: [], sources: [] };
    scheduledBeatsRef.current = [];
    setCurrentBeat(-1);
    setActiveKey(null);
    setIsPlaying(false);
    onStatusChange?.('Stopped');
  }, [onStatusChange]);

  // Cleanup on unmount or mode change
  useEffect(() => {
    stopPlayback();
  }, [mode, stopPlayback]);

  useEffect(() => {
    return () => {
      stopPlayback();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopPlayback]);

  // Live volume update
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        volume / 100,
        audioCtxRef.current.currentTime,
        0.015
      );
    }
  }, [volume]);

  // Live tone frequency / waveform update
  useEffect(() => {
    if (!isPlaying || mode !== 'tone-generator' || !audioCtxRef.current) return;
    const osc = activeNodesRef.current.oscillators[0];
    if (osc) {
      osc.type = waveform;
      osc.frequency.setTargetAtTime(
        Math.max(20, Math.min(20000, frequency)),
        audioCtxRef.current.currentTime,
        0.015
      );
    }
  }, [frequency, waveform, isPlaying, mode]);

  // Live binaural frequency update
  useEffect(() => {
    if (!isPlaying || mode !== 'binaural-beats' || !audioCtxRef.current) return;
    const [oscL, oscR] = activeNodesRef.current.oscillators;
    if (oscL && oscR) {
      const leftHz = Math.max(20, carrierHz - beatHz / 2);
      const rightHz = Math.max(20, carrierHz + beatHz / 2);
      const now = audioCtxRef.current.currentTime;
      oscL.frequency.setTargetAtTime(leftHz, now, 0.015);
      oscR.frequency.setTargetAtTime(rightHz, now, 0.015);
    }
  }, [carrierHz, beatHz, isPlaying, mode]);

  // Live oscilloscope loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        const w = canvas.width;
        const h = canvas.height;
        const isDark = resolvedTheme === 'dark';
        ctx2d.fillStyle = isDark ? '#141416' : '#f8f8f5';
        ctx2d.fillRect(0, 0, w, h);

        // Subtle grid
        ctx2d.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        ctx2d.lineWidth = 1;
        ctx2d.beginPath();
        ctx2d.moveTo(0, h / 2);
        ctx2d.lineTo(w, h / 2);
        ctx2d.moveTo(w / 2, 0);
        ctx2d.lineTo(w / 2, h);
        ctx2d.stroke();

        const analyser = analyserRef.current;
        if (analyser && isPlaying) {
          const bufLen = analyser.fftSize;
          const dataArray = new Float32Array(bufLen);
          analyser.getFloatTimeDomainData(dataArray);

          ctx2d.strokeStyle = isDark ? '#38bdf8' : '#111111';
          ctx2d.lineWidth = 2.2;
          ctx2d.beginPath();
          const sliceWidth = w / bufLen;
          let x = 0;
          for (let i = 0; i < bufLen; i++) {
            const y = h / 2 - dataArray[i] * (h * 0.42);
            if (i === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
            x += sliceWidth;
          }
          ctx2d.stroke();
        } else {
          ctx2d.strokeStyle = isDark ? '#52525b' : '#a1a1aa';
          ctx2d.lineWidth = 1.5;
          ctx2d.beginPath();
          ctx2d.moveTo(0, h / 2);
          ctx2d.lineTo(w, h / 2);
          ctx2d.stroke();
        }
      }

      // Sync visual beat indicator with AudioContext clock for metronome
      if (mode === 'metronome' && isPlaying && audioCtxRef.current) {
        const now = audioCtxRef.current.currentTime;
        while (
          scheduledBeatsRef.current.length > 0 &&
          scheduledBeatsRef.current[0].time <= now + 0.01
        ) {
          const item = scheduledBeatsRef.current.shift()!;
          setCurrentBeat(item.beat);
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, mode, resolvedTheme]);

  // Play handlers
  const startTone = useCallback(() => {
    stopPlayback();
    const { ctx, gain } = ensureAudioContext();
    const osc = ctx.createOscillator();
    osc.type = waveform;
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    osc.connect(gain);
    osc.start();
    activeNodesRef.current.oscillators.push(osc);
    setIsPlaying(true);
    onStatusChange?.(`Playing ${frequency.toFixed(1)} Hz (${waveform})`);
  }, [ensureAudioContext, frequency, onStatusChange, stopPlayback, waveform]);

  const startNoise = useCallback(() => {
    stopPlayback();
    const { ctx, gain } = ensureAudioContext();
    const bufferLen = ctx.sampleRate * 4;
    const noiseBuffer = ctx.createBuffer(2, bufferLen, ctx.sampleRate);
    fillNoiseChannel(noiseBuffer.getChannelData(0), noiseType);
    fillNoiseChannel(noiseBuffer.getChannelData(1), noiseType);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    src.connect(gain);
    src.start();
    activeNodesRef.current.sources.push(src);
    setIsPlaying(true);
    onStatusChange?.(`Playing ${noiseType} noise`);
  }, [ensureAudioContext, noiseType, onStatusChange, stopPlayback]);

  // Restart noise if noiseType switches while playing
  useEffect(() => {
    if (isPlaying && mode === 'noise-generator') {
      startNoise();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noiseType]);

  const startSweep = useCallback(() => {
    stopPlayback();
    const { ctx, gain } = ensureAudioContext();
    const osc = ctx.createOscillator();
    osc.type = sweepWaveform;
    const now = ctx.currentTime;
    const sHz = Math.max(20, sweepStart);
    const eHz = Math.max(20, sweepEnd);
    const dur = Math.max(0.2, sweepDuration);

    osc.frequency.setValueAtTime(sHz, now);
    if (sweepCurve === 'exponential') {
      osc.frequency.exponentialRampToValueAtTime(eHz, now + dur);
    } else {
      osc.frequency.linearRampToValueAtTime(eHz, now + dur);
    }
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    activeNodesRef.current.oscillators.push(osc);
    setIsPlaying(true);
    onStatusChange?.(`Sweeping ${sHz} Hz → ${eHz} Hz (${dur}s)`);

    stopTimeoutRef.current = window.setTimeout(() => {
      stopPlayback();
    }, dur * 1000 + 40);
  }, [
    ensureAudioContext,
    onStatusChange,
    stopPlayback,
    sweepCurve,
    sweepDuration,
    sweepEnd,
    sweepStart,
    sweepWaveform,
  ]);

  const startBinaural = useCallback(() => {
    stopPlayback();
    const { ctx, gain } = ensureAudioContext();
    const leftHz = Math.max(20, carrierHz - beatHz / 2);
    const rightHz = Math.max(20, carrierHz + beatHz / 2);

    const oscL = ctx.createOscillator();
    const oscR = ctx.createOscillator();
    const panL = ctx.createStereoPanner();
    const panR = ctx.createStereoPanner();

    oscL.type = 'sine';
    oscR.type = 'sine';
    oscL.frequency.setValueAtTime(leftHz, ctx.currentTime);
    oscR.frequency.setValueAtTime(rightHz, ctx.currentTime);
    panL.pan.setValueAtTime(-1, ctx.currentTime);
    panR.pan.setValueAtTime(1, ctx.currentTime);

    oscL.connect(panL);
    oscR.connect(panR);
    panL.connect(gain);
    panR.connect(gain);

    oscL.start();
    oscR.start();
    activeNodesRef.current.oscillators.push(oscL, oscR);
    setIsPlaying(true);
    onStatusChange?.(`Binaural ${leftHz.toFixed(1)} Hz / ${rightHz.toFixed(1)} Hz`);
  }, [beatHz, carrierHz, ensureAudioContext, onStatusChange, stopPlayback]);

  const playSingleDtmf = useCallback(
    (key: string) => {
      const pair = DTMF_FREQS[key];
      if (!pair) return;
      const { ctx, gain } = ensureAudioContext();
      const now = ctx.currentTime;
      const dur = Math.max(0.05, dtmfToneMs / 1000);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const mix = ctx.createGain();
      mix.gain.setValueAtTime(0.001, now);
      mix.gain.linearRampToValueAtTime(0.45, now + 0.008);
      mix.gain.setValueAtTime(0.45, now + dur - 0.01);
      mix.gain.linearRampToValueAtTime(0.0001, now + dur);

      osc1.frequency.setValueAtTime(pair[0], now);
      osc2.frequency.setValueAtTime(pair[1], now);
      osc1.connect(mix);
      osc2.connect(mix);
      mix.connect(gain);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + dur + 0.01);
      osc2.stop(now + dur + 0.01);
    },
    [dtmfToneMs, ensureAudioContext]
  );

  const playDtmfSequence = useCallback(() => {
    stopPlayback();
    const keys = dtmfSequence
      .toUpperCase()
      .split('')
      .filter((ch) => Boolean(DTMF_FREQS[ch]));
    if (keys.length === 0) {
      showToast('Enter valid DTMF digits (0-9, *, #, A-D)');
      return;
    }

    const { ctx, gain } = ensureAudioContext();
    const toneSec = dtmfToneMs / 1000;
    const gapSec = dtmfGapMs / 1000;
    const stepSec = toneSec + gapSec;
    const startAt = ctx.currentTime + 0.03;

    keys.forEach((k, idx) => {
      const [f1, f2] = DTMF_FREQS[k];
      const t0 = startAt + idx * stepSec;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const env = ctx.createGain();

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.45, t0 + 0.006);
      env.gain.setValueAtTime(0.45, t0 + Math.max(0.01, toneSec - 0.008));
      env.gain.linearRampToValueAtTime(0.0001, t0 + toneSec);

      osc1.frequency.setValueAtTime(f1, t0);
      osc2.frequency.setValueAtTime(f2, t0);
      osc1.connect(env);
      osc2.connect(env);
      env.connect(gain);

      osc1.start(t0);
      osc2.start(t0);
      osc1.stop(t0 + toneSec + 0.01);
      osc2.stop(t0 + toneSec + 0.01);
      activeNodesRef.current.oscillators.push(osc1, osc2);
    });

    setIsPlaying(true);
    onStatusChange?.(`Playing DTMF sequence (${keys.length} tones)`);
    stopTimeoutRef.current = window.setTimeout(() => {
      stopPlayback();
    }, keys.length * stepSec * 1000 + 80);
  }, [
    dtmfGapMs,
    dtmfSequence,
    dtmfToneMs,
    ensureAudioContext,
    onStatusChange,
    showToast,
    stopPlayback,
  ]);

  const startMetronome = useCallback(() => {
    stopPlayback();
    const { ctx, gain } = ensureAudioContext();
    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    nextBeatIndexRef.current = 0;
    scheduledBeatsRef.current = [];

    const scheduleAheadTime = 0.12;
    const lookaheadMs = 25;

    const scheduler = () => {
      const currentBpm = Math.max(30, Math.min(300, bpmRef.current));
      const totalBeats = beatsPerMeasure(timeSigRef.current);
      const secondsPerBeat = 60.0 / currentBpm;

      while (nextNoteTimeRef.current < ctx.currentTime + scheduleAheadTime) {
        const beatNum = nextBeatIndexRef.current % totalBeats;
        const t = nextNoteTimeRef.current;
        const isAccent = beatNum === 0;

        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(isAccent ? 1200 : 800, t);

        env.gain.setValueAtTime(0.001, t);
        env.gain.exponentialRampToValueAtTime(isAccent ? 0.9 : 0.55, t + 0.004);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

        osc.connect(env);
        env.connect(gain);
        osc.start(t);
        osc.stop(t + 0.06);

        scheduledBeatsRef.current.push({ time: t, beat: beatNum });
        nextNoteTimeRef.current += secondsPerBeat;
        nextBeatIndexRef.current = (nextBeatIndexRef.current + 1) % totalBeats;
      }
    };

    scheduler();
    metronomeTimerRef.current = window.setInterval(scheduler, lookaheadMs);
    setIsPlaying(true);
    onStatusChange?.(`Metronome running at ${bpmRef.current} BPM (${timeSigRef.current})`);
  }, [ensureAudioContext, onStatusChange, stopPlayback]);

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    switch (mode) {
      case 'tone-generator':
        startTone();
        break;
      case 'noise-generator':
        startNoise();
        break;
      case 'frequency-sweep':
        startSweep();
        break;
      case 'binaural-beats':
        startBinaural();
        break;
      case 'dtmf-generator':
        playDtmfSequence();
        break;
      case 'metronome':
        startMetronome();
        break;
    }
  }, [
    isPlaying,
    mode,
    playDtmfSequence,
    startBinaural,
    startMetronome,
    startNoise,
    startSweep,
    startTone,
    stopPlayback,
  ]);

  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-8);
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) {
        sum += recent[i] - recent[i - 1];
      }
      const avgMs = sum / (recent.length - 1);
      const nextBpm = Math.max(30, Math.min(300, Math.round(60000 / avgMs)));
      setBpm(nextBpm);
    }
  }, []);

  // Offline WAV Export
  const handleExportWav = useCallback(async () => {
    setExporting(true);
    try {
      const sampleRate = 44100;
      const vol = Math.max(0.01, volume / 100);
      let rendered: AudioBuffer;
      let filename = `${mode}.wav`;

      if (mode === 'tone-generator') {
        const dur = Math.max(0.2, Math.min(60, exportDuration));
        const offline = new OfflineAudioContext(1, Math.round(sampleRate * dur), sampleRate);
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        osc.type = waveform;
        osc.frequency.setValueAtTime(frequency, 0);
        gain.gain.setValueAtTime(vol, 0);
        // Short fade-out to avoid click at end
        gain.gain.setValueAtTime(vol, Math.max(0, dur - 0.015));
        gain.gain.linearRampToValueAtTime(0, dur);
        osc.connect(gain);
        gain.connect(offline.destination);
        osc.start(0);
        osc.stop(dur);
        rendered = await offline.startRendering();
        filename = `tone-${Math.round(frequency)}hz-${waveform}.wav`;
      } else if (mode === 'noise-generator') {
        const dur = Math.max(0.2, Math.min(60, exportDuration));
        const offline = new OfflineAudioContext(2, Math.round(sampleRate * dur), sampleRate);
        const buf = offline.createBuffer(2, Math.round(sampleRate * dur), sampleRate);
        fillNoiseChannel(buf.getChannelData(0), noiseType);
        fillNoiseChannel(buf.getChannelData(1), noiseType);
        const src = offline.createBufferSource();
        const gain = offline.createGain();
        src.buffer = buf;
        gain.gain.setValueAtTime(vol, 0);
        src.connect(gain);
        gain.connect(offline.destination);
        src.start(0);
        rendered = await offline.startRendering();
        filename = `${noiseType}-noise-${dur}s.wav`;
      } else if (mode === 'frequency-sweep') {
        const dur = Math.max(0.2, sweepDuration);
        const offline = new OfflineAudioContext(1, Math.round(sampleRate * dur), sampleRate);
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        osc.type = sweepWaveform;
        const sHz = Math.max(20, sweepStart);
        const eHz = Math.max(20, sweepEnd);
        osc.frequency.setValueAtTime(sHz, 0);
        if (sweepCurve === 'exponential') {
          osc.frequency.exponentialRampToValueAtTime(eHz, dur);
        } else {
          osc.frequency.linearRampToValueAtTime(eHz, dur);
        }
        gain.gain.setValueAtTime(vol, 0);
        gain.gain.setValueAtTime(vol, Math.max(0, dur - 0.015));
        gain.gain.linearRampToValueAtTime(0, dur);
        osc.connect(gain);
        gain.connect(offline.destination);
        osc.start(0);
        osc.stop(dur);
        rendered = await offline.startRendering();
        filename = `sweep-${sHz}-${eHz}hz.wav`;
      } else if (mode === 'binaural-beats') {
        const dur = Math.max(0.5, Math.min(120, exportDuration));
        const offline = new OfflineAudioContext(2, Math.round(sampleRate * dur), sampleRate);
        const leftHz = Math.max(20, carrierHz - beatHz / 2);
        const rightHz = Math.max(20, carrierHz + beatHz / 2);
        const oscL = offline.createOscillator();
        const oscR = offline.createOscillator();
        const panL = offline.createStereoPanner();
        const panR = offline.createStereoPanner();
        const gain = offline.createGain();
        oscL.frequency.setValueAtTime(leftHz, 0);
        oscR.frequency.setValueAtTime(rightHz, 0);
        panL.pan.setValueAtTime(-1, 0);
        panR.pan.setValueAtTime(1, 0);
        gain.gain.setValueAtTime(vol, 0);
        gain.gain.setValueAtTime(vol, Math.max(0, dur - 0.02));
        gain.gain.linearRampToValueAtTime(0, dur);
        oscL.connect(panL);
        oscR.connect(panR);
        panL.connect(gain);
        panR.connect(gain);
        gain.connect(offline.destination);
        oscL.start(0);
        oscR.start(0);
        oscL.stop(dur);
        oscR.stop(dur);
        rendered = await offline.startRendering();
        filename = `binaural-${carrierHz}hz-${beatHz}hz.wav`;
      } else if (mode === 'dtmf-generator') {
        const keys = dtmfSequence
          .toUpperCase()
          .split('')
          .filter((ch) => Boolean(DTMF_FREQS[ch]));
        if (keys.length === 0) {
          showToast('Enter valid DTMF digits first');
          setExporting(false);
          return;
        }
        const toneSec = dtmfToneMs / 1000;
        const gapSec = dtmfGapMs / 1000;
        const stepSec = toneSec + gapSec;
        const dur = Math.max(0.2, keys.length * stepSec + 0.05);
        const offline = new OfflineAudioContext(1, Math.round(sampleRate * dur), sampleRate);
        const master = offline.createGain();
        master.gain.setValueAtTime(vol, 0);
        master.connect(offline.destination);

        keys.forEach((k, idx) => {
          const [f1, f2] = DTMF_FREQS[k];
          const t0 = idx * stepSec;
          const osc1 = offline.createOscillator();
          const osc2 = offline.createOscillator();
          const env = offline.createGain();
          env.gain.setValueAtTime(0.0001, t0);
          env.gain.linearRampToValueAtTime(0.45, t0 + 0.006);
          env.gain.setValueAtTime(0.45, t0 + Math.max(0.01, toneSec - 0.008));
          env.gain.linearRampToValueAtTime(0.0001, t0 + toneSec);
          osc1.frequency.setValueAtTime(f1, t0);
          osc2.frequency.setValueAtTime(f2, t0);
          osc1.connect(env);
          osc2.connect(env);
          env.connect(master);
          osc1.start(t0);
          osc2.start(t0);
          osc1.stop(t0 + toneSec + 0.005);
          osc2.stop(t0 + toneSec + 0.005);
        });

        rendered = await offline.startRendering();
        filename = `dtmf-${keys.join('').replace(/[^0-9A-D]/g, '') || 'tones'}.wav`;
      } else {
        // Metronome loop export (4 measures)
        const totalBeats = beatsPerMeasure(timeSignature);
        const numBeats = totalBeats * 4;
        const spb = 60 / Math.max(30, Math.min(300, bpm));
        const dur = numBeats * spb + 0.1;
        const offline = new OfflineAudioContext(1, Math.round(sampleRate * dur), sampleRate);
        const master = offline.createGain();
        master.gain.setValueAtTime(vol, 0);
        master.connect(offline.destination);

        for (let b = 0; b < numBeats; b++) {
          const t = b * spb;
          const isAccent = b % totalBeats === 0;
          const osc = offline.createOscillator();
          const env = offline.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(isAccent ? 1200 : 800, t);
          env.gain.setValueAtTime(0.001, t);
          env.gain.exponentialRampToValueAtTime(isAccent ? 0.9 : 0.55, t + 0.004);
          env.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
          osc.connect(env);
          env.connect(master);
          osc.start(t);
          osc.stop(t + 0.06);
        }
        rendered = await offline.startRendering();
        filename = `metronome-${bpm}bpm-${timeSignature.replace('/', '-')}.wav`;
      }

      const wavBlob = audioBufferToWavBlob(rendered, 16);
      triggerBlobDownload(wavBlob, filename);
      showToast(`Exported ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'WAV export failed');
    } finally {
      setExporting(false);
    }
  }, [
    beatHz,
    bpm,
    carrierHz,
    dtmfGapMs,
    dtmfSequence,
    dtmfToneMs,
    exportDuration,
    frequency,
    mode,
    noiseType,
    showToast,
    sweepCurve,
    sweepDuration,
    sweepEnd,
    sweepStart,
    sweepWaveform,
    timeSignature,
    volume,
    waveform,
  ]);

  useEffect(() => {
    onRegisterActions?.(
      <div className="flex items-center gap-2">
        <BrutalButton
          type="button"
          size="sm"
          variant={isPlaying ? 'danger' : 'primary'}
          onClick={handleTogglePlay}
        >
          {isPlaying ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{isPlaying ? 'Stop' : 'Play'}</span>
        </BrutalButton>
        <BrutalButton
          type="button"
          size="sm"
          variant="default"
          disabled={exporting}
          onClick={handleExportWav}
        >
          <Download className="h-3.5 w-3.5" />
          <span>{exporting ? 'Rendering...' : 'Export WAV'}</span>
        </BrutalButton>
      </div>
    );
  }, [exporting, handleExportWav, handleTogglePlay, isPlaying, onRegisterActions]);

  const beatCount = beatsPerMeasure(timeSignature);

  return (
    <div className="space-y-4">
      {/* Live Oscilloscope */}
      <BrutalCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[var(--ink-2)]" />
            <span className="mono-label text-[var(--ink-2)]">
              LIVE OSCILLOSCOPE · {mode.toUpperCase()}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <BrutalButton
              type="button"
              variant={isPlaying ? 'danger' : 'primary'}
              onClick={handleTogglePlay}
            >
              {isPlaying ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isPlaying ? 'Stop' : mode === 'metronome' ? 'Start' : 'Play'}</span>
            </BrutalButton>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={960}
          height={180}
          className="w-full h-36 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)]"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <BrutalSlider
            label="Master Volume"
            value={volume}
            min={0}
            max={100}
            unit="%"
            defaultValue={50}
            onChange={setVolume}
          />
          {mode !== 'frequency-sweep' && mode !== 'dtmf-generator' && mode !== 'metronome' ? (
            <BrutalSlider
              label="WAV Export Duration"
              value={exportDuration}
              min={1}
              max={30}
              step={1}
              unit="s"
              defaultValue={3}
              onChange={setExportDuration}
            />
          ) : null}
        </div>
      </BrutalCard>

      {/* Mode-specific controls */}
      {mode === 'tone-generator' ? (
        <BrutalCard className="p-4 space-y-4">
          <div>
            <div className="mono-label mb-2 text-[var(--ink-2)]">WAVEFORM</div>
            <BrutalTabs
              tabs={[
                { id: 'sine', label: 'Sine' },
                { id: 'square', label: 'Square' },
                { id: 'sawtooth', label: 'Sawtooth' },
                { id: 'triangle', label: 'Triangle' },
              ]}
              active={waveform}
              onChange={(id) => setWaveform(id as Waveform)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_160px] items-end">
            <BrutalSlider
              label="Frequency"
              value={frequency}
              min={20}
              max={2000}
              step={0.5}
              unit=" Hz"
              defaultValue={440}
              onChange={setFrequency}
            />
            <BrutalInput
              label="Exact Hz (20–20000)"
              type="number"
              min={20}
              max={20000}
              step={0.1}
              value={frequency}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v)) setFrequency(Math.max(20, Math.min(20000, v)));
              }}
            />
          </div>

          <div>
            <div className="mono-label mb-2 text-[var(--ink-2)]">MUSICAL NOTES (A4 = 440 HZ)</div>
            <div className="flex flex-wrap gap-1.5">
              {NOTES.map((n) => {
                const selected = Math.abs(frequency - n.freq) < 0.5;
                return (
                  <BrutalButton
                    key={n.label}
                    type="button"
                    size="sm"
                    variant={selected ? 'primary' : 'default'}
                    onClick={() => setFrequency(n.freq)}
                  >
                    {n.label}
                  </BrutalButton>
                );
              })}
            </div>
          </div>
        </BrutalCard>
      ) : null}

      {mode === 'noise-generator' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="mono-label text-[var(--ink-2)]">NOISE SPECTRUM</div>
          <BrutalTabs
            tabs={[
              { id: 'white', label: 'White Noise', badge: 'Flat 0 dB/oct' },
              { id: 'pink', label: 'Pink Noise', badge: '-3 dB/oct' },
              { id: 'brown', label: 'Brown Noise', badge: '-6 dB/oct' },
            ]}
            active={noiseType}
            onChange={(id) => setNoiseType(id as NoiseType)}
          />
          <p className="text-xs text-[var(--ink-2)]">
            {noiseType === 'white'
              ? 'Equal energy per frequency — crisp static useful for masking high-frequency noise and audio testing.'
              : noiseType === 'pink'
              ? 'Equal energy per octave — balanced, natural sound like steady rain or wind.'
              : 'Deep low-frequency emphasis — warm rumble similar to distant thunder or waterfall.'}
          </p>
        </BrutalCard>
      ) : null}

      {mode === 'frequency-sweep' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalInput
              label="Start Frequency (Hz)"
              type="number"
              min={20}
              max={20000}
              value={sweepStart}
              onChange={(e) => setSweepStart(Math.max(20, Math.min(20000, Number(e.target.value) || 20)))}
            />
            <BrutalInput
              label="End Frequency (Hz)"
              type="number"
              min={20}
              max={20000}
              value={sweepEnd}
              onChange={(e) => setSweepEnd(Math.max(20, Math.min(20000, Number(e.target.value) || 20)))}
            />
          </div>

          <BrutalSlider
            label="Sweep Duration"
            value={sweepDuration}
            min={0.5}
            max={30}
            step={0.5}
            unit="s"
            defaultValue={5}
            onChange={setSweepDuration}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mono-label mb-2 text-[var(--ink-2)]">SWEEP CURVE</div>
              <BrutalTabs
                tabs={[
                  { id: 'exponential', label: 'Exponential (Log)' },
                  { id: 'linear', label: 'Linear' },
                ]}
                active={sweepCurve}
                onChange={(id) => setSweepCurve(id as SweepCurve)}
              />
            </div>
            <BrutalSelect
              label="Waveform"
              value={sweepWaveform}
              onChange={(e) => setSweepWaveform(e.target.value as Waveform)}
            >
              <option value="sine">Sine</option>
              <option value="triangle">Triangle</option>
              <option value="square">Square</option>
              <option value="sawtooth">Sawtooth</option>
            </BrutalSelect>
          </div>
        </BrutalCard>
      ) : null}

      {mode === 'binaural-beats' ? (
        <BrutalCard className="p-4 space-y-4">
          <div>
            <div className="mono-label mb-2 text-[var(--ink-2)]">BRAINWAVE PRESETS (HEADPHONES RECOMMENDED)</div>
            <div className="flex flex-wrap gap-2">
              {BINAURAL_PRESETS.map((p) => (
                <BrutalButton
                  key={p.id}
                  type="button"
                  size="sm"
                  variant={Math.abs(beatHz - p.beatHz) < 0.5 ? 'primary' : 'default'}
                  onClick={() => setBeatHz(p.beatHz)}
                >
                  {p.label} ({p.beatHz} Hz)
                </BrutalButton>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <BrutalSlider
              label="Carrier Frequency"
              value={carrierHz}
              min={60}
              max={600}
              step={1}
              unit=" Hz"
              defaultValue={200}
              onChange={setCarrierHz}
            />
            <BrutalSlider
              label="Beat Frequency"
              value={beatHz}
              min={0.5}
              max={50}
              step={0.5}
              unit=" Hz"
              defaultValue={10}
              onChange={setBeatHz}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] p-3 text-xs">
            <div>
              <div className="mono-label text-[var(--ink-3)]">LEFT EAR</div>
              <div className="font-mono text-base font-extrabold text-[var(--ink)]">
                {(carrierHz - beatHz / 2).toFixed(1)} Hz
              </div>
            </div>
            <div>
              <div className="mono-label text-[var(--ink-3)]">RIGHT EAR</div>
              <div className="font-mono text-base font-extrabold text-[var(--ink)]">
                {(carrierHz + beatHz / 2).toFixed(1)} Hz
              </div>
            </div>
          </div>
        </BrutalCard>
      ) : null}

      {mode === 'dtmf-generator' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-[260px_1fr]">
            <div>
              <div className="mono-label mb-2 text-[var(--ink-2)]">4×4 DTMF KEYPAD</div>
              <div className="grid grid-cols-4 gap-2">
                {DTMF_ROWS.flat().map((key) => {
                  const [f1, f2] = DTMF_FREQS[key];
                  return (
                    <BrutalButton
                      key={key}
                      type="button"
                      variant={activeKey === key ? 'primary' : 'default'}
                      className="flex-col py-2.5"
                      onClick={() => {
                        setActiveKey(key);
                        playSingleDtmf(key);
                        setDtmfSequence((prev) => prev + key);
                        window.setTimeout(() => setActiveKey(null), dtmfToneMs);
                      }}
                    >
                      <span className="text-base font-black">{key}</span>
                      <span className="font-mono text-[9px] text-[var(--ink-3)]">
                        {f1}+{f2}
                      </span>
                    </BrutalButton>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <BrutalInput
                    label="Dial Sequence (0-9, *, #, A-D)"
                    value={dtmfSequence}
                    onChange={(e) => setDtmfSequence(e.target.value.toUpperCase())}
                    placeholder="123456789*0#"
                  />
                </div>
                <BrutalButton
                  type="button"
                  size="sm"
                  onClick={() => setDtmfSequence('')}
                >
                  Clear
                </BrutalButton>
              </div>
              <BrutalSlider
                label="Tone Duration"
                value={dtmfToneMs}
                min={50}
                max={500}
                step={10}
                unit=" ms"
                defaultValue={120}
                onChange={setDtmfToneMs}
              />
              <BrutalSlider
                label="Gap Duration"
                value={dtmfGapMs}
                min={20}
                max={300}
                step={10}
                unit=" ms"
                defaultValue={60}
                onChange={setDtmfGapMs}
              />
            </div>
          </div>
        </BrutalCard>
      ) : null}

      {mode === 'metronome' ? (
        <BrutalCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrutalButton type="button" size="sm" onClick={() => setBpm((b) => Math.max(30, b - 1))}>
                −1
              </BrutalButton>
              <div className="text-center min-w-[90px]">
                <div className="font-mono text-3xl font-black text-[var(--ink)]">{bpm}</div>
                <div className="mono-label text-[var(--ink-3)]">BPM</div>
              </div>
              <BrutalButton type="button" size="sm" onClick={() => setBpm((b) => Math.min(300, b + 1))}>
                +1
              </BrutalButton>
              <BrutalButton type="button" variant="accent" onClick={handleTapTempo}>
                Tap Tempo
              </BrutalButton>
            </div>

            <div>
              <div className="mono-label mb-1.5 text-[var(--ink-2)]">TIME SIGNATURE</div>
              <BrutalTabs
                tabs={[
                  { id: '2/4', label: '2/4' },
                  { id: '3/4', label: '3/4' },
                  { id: '4/4', label: '4/4' },
                  { id: '6/8', label: '6/8' },
                ]}
                active={timeSignature}
                onChange={(id) => setTimeSignature(id as TimeSignature)}
              />
            </div>
          </div>

          <BrutalSlider
            label="Tempo"
            value={bpm}
            min={30}
            max={300}
            step={1}
            unit=" BPM"
            defaultValue={120}
            onChange={setBpm}
          />

          <div className="flex items-center justify-center gap-3 py-2">
            {Array.from({ length: beatCount }, (_, idx) => {
              const active = currentBeat === idx;
              const accent = idx === 0;
              return (
                <div
                  key={idx}
                  className={`flex h-11 w-11 items-center justify-center rounded-full border-[var(--bw)] border-[var(--ink)] font-mono text-sm font-black transition-transform ${
                    active
                      ? accent
                        ? 'scale-115 bg-[var(--accent)] text-white shadow-[var(--sh-sm)]'
                        : 'scale-110 bg-[var(--ink)] text-[var(--surface)]'
                      : 'bg-[var(--surface-2)] text-[var(--ink-2)]'
                  }`}
                >
                  {idx + 1}
                </div>
              );
            })}
          </div>
        </BrutalCard>
      ) : null}

      {/* Bottom Export Bar */}
      <BrutalCard className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-xs text-[var(--ink-2)]">
          Synthesized cleanly via Web Audio API (`OfflineAudioContext`) as 44.1 kHz PCM WAV.
        </div>
        <BrutalButton
          type="button"
          variant="primary"
          disabled={exporting}
          onClick={handleExportWav}
        >
          <Download className="h-4 w-4" />
          <span>{exporting ? 'Rendering WAV...' : 'Download WAV'}</span>
        </BrutalButton>
      </BrutalCard>
    </div>
  );
};

export default WebAudioSynthEngine;
