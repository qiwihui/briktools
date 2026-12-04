import type { EngineLoaderMap } from '../../types/tool';

export const mediaEngines: EngineLoaderMap = {
  'webaudio-synth': () => import('./WebAudioSynthEngine'),
  'audio-processor': () => import('./AudioProcessorEngine'),
  'video-suite': () => import('./VideoSuiteEngine'),
  'media-recorder': () => import('./MediaRecorderEngine'),
};
