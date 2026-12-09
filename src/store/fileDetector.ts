import type { InputKind } from '../types/tool';

export interface DetectedFileInfo {
  file: File;
  kind: InputKind;
  label: string;
  ext: string;
  previewUrl?: string;
  suggestedSlugs: string[];
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function detectFileKind(file: File): { kind: InputKind; label: string; ext: string; suggestedSlugs: string[] } {
  const name = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop()!.toUpperCase() : (mime.split('/')[1]?.toUpperCase() || 'FILE');

  if (name.endsWith('.svg') || mime === 'image/svg+xml') {
    return {
      kind: 'svg',
      label: 'SVG detected',
      ext: 'SVG',
      suggestedSlugs: ['svg-optimizer', 'svg-to-png', 'svg-inspector', 'svg-tools', 'color-extractor', 'favicon-generator'],
    };
  }
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|avif|gif|bmp|ico|tiff?)$/.test(name)) {
    return {
      kind: 'image',
      label: 'Image detected',
      ext,
      suggestedSlugs: [
        'photo-editor',
        'image-compress',
        'image-resize',
        'image-crop',
        'image-convert',
        'image-viewer',
        'screenshot-studio',
      ],
    };
  }
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return {
      kind: 'pdf',
      label: 'PDF detected',
      ext: 'PDF',
      suggestedSlugs: ['pdf-studio', 'pdf-compress', 'pdf-split', 'pdf-to-images', 'pdf-to-text', 'pdf-inspector', 'pdf-watermark'],
    };
  }
  if (name.endsWith('.json') || mime === 'application/json') {
    return {
      kind: 'json',
      label: 'JSON detected',
      ext: 'JSON',
      suggestedSlugs: ['json-formatter', 'json-validator', 'json-to-csv', 'json-to-typescript', 'yaml-json', 'json-schema'],
    };
  }
  if (name.endsWith('.csv') || name.endsWith('.tsv') || mime === 'text/csv') {
    return {
      kind: 'csv',
      label: name.endsWith('.tsv') ? 'TSV detected' : 'CSV detected',
      ext,
      suggestedSlugs: ['csv-analyzer', 'csv-to-json', 'csv-validator', 'tsv-to-csv', 'csv-to-sql', 'csv-formatter'],
    };
  }
  if (name.endsWith('.zip') || mime.includes('zip')) {
    return {
      kind: 'zip',
      label: 'ZIP detected',
      ext: 'ZIP',
      suggestedSlugs: ['zip-browser', 'zip-tool', 'file-inspector', 'file-hash'],
    };
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|flac|aac|m4a|opus)$/.test(name)) {
    return {
      kind: 'audio',
      label: 'Audio detected',
      ext,
      suggestedSlugs: ['audio-waveform', 'audio-trimmer', 'audio-inspector', 'audio-converter', 'audio-speed', 'audio-spectrogram'],
    };
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi|m4v)$/.test(name)) {
    return {
      kind: 'video',
      label: 'Video detected',
      ext,
      suggestedSlugs: ['video-trim', 'video-to-gif', 'video-inspector', 'video-frames', 'extract-audio', 'video-compress'],
    };
  }
  if (/\.(ttf|otf|woff2?)$/.test(name) || mime.includes('font')) {
    return {
      kind: 'font',
      label: 'Font detected',
      ext,
      suggestedSlugs: ['font-inspector', 'type-scale', 'file-inspector'],
    };
  }
  if (mime.startsWith('text/') || /\.(txt|md|markdown|html?|css|js|ts|jsx|tsx|xml|ya?ml|sql|log|ini|env)$/.test(name)) {
    const mdOrText = /\.(md|markdown)$/.test(name)
      ? ['markdown-editor', 'markdown-to-html', 'markdown-to-pdf', 'word-counter']
      : ['text-cleaner', 'word-counter', 'find-replace', 'case-converter', 'diff-checker', 'hash-generator'];
    return {
      kind: 'text',
      label: 'Text detected',
      ext,
      suggestedSlugs: mdOrText,
    };
  }
  return {
    kind: 'file',
    label: 'File detected',
    ext,
    suggestedSlugs: ['file-inspector', 'hex-viewer', 'file-hash', 'encrypt-file', 'zip-create', 'base64'],
  };
}
