export type FileToolMode =
  | 'zip-tool'
  | 'zip-browser'
  | 'zip-create'
  | 'file-inspector'
  | 'file-type-detector'
  | 'file-size-analyzer'
  | 'batch-rename'
  | 'duplicate-files'
  | 'file-compare'
  | 'folder-inspector'
  | 'hex-viewer';

export interface MagicDetection {
  format: string;
  category: string;
  mime: string;
  expectedExts: string[];
  confidence: 'magic' | 'heuristic' | 'unknown';
  detail?: string;
}

export interface FileWithPath {
  file: File;
  path: string;
}

export interface FolderTreeNode {
  name: string;
  path: string;
  totalSize: number;
  fileCount: number;
  folderCount: number;
  folders: FolderTreeNode[];
  files: FileWithPath[];
}

export function getFileExtension(name: string): string {
  const base = name.split('/').pop() ?? name;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function splitStemAndExt(name: string): { stem: string; ext: string } {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) {
    return { stem: name, ext: '' };
  }
  return { stem: name.slice(0, idx), ext: name.slice(idx) };
}

export function getRelativePath(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return rel && rel.length > 0 ? rel : file.name;
}

export async function digestHex(buffer: ArrayBuffer, algorithm: 'SHA-256' | 'SHA-1'): Promise<string> {
  const hashBuffer = await crypto.subtle.digest(algorithm, buffer);
  const bytes = new Uint8Array(hashBuffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function computeShannonEntropy(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const counts = new Uint32Array(256);
  for (let i = 0; i < bytes.length; i += 1) {
    counts[bytes[i]] += 1;
  }
  const len = bytes.length;
  let entropy = 0;
  for (let i = 0; i < 256; i += 1) {
    const c = counts[i];
    if (c === 0) continue;
    const p = c / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

export function isLikelyUtf8Text(bytes: Uint8Array, isTruncated = false): boolean {
  if (bytes.length === 0) return true;
  let end = bytes.length;
  if (isTruncated) {
    let trim = 0;
    while (trim < 3 && end - 1 - trim >= 0 && (bytes[end - 1 - trim] & 0xc0) === 0x80) {
      trim += 1;
    }
    if (end - 1 - trim >= 0 && (bytes[end - 1 - trim] & 0x80) !== 0 && trim < 3) {
      end = end - 1 - trim;
    }
  }
  const slice = end === bytes.length ? bytes : bytes.subarray(0, end);
  for (let i = 0; i < slice.length; i += 1) {
    if (slice[i] === 0) return false;
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(slice);
  } catch {
    return false;
  }
  if (text.length === 0) return true;
  let controlCount = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 32 && code !== 9 && code !== 10 && code !== 13 && code !== 12 && code !== 8) {
      controlCount += 1;
    }
  }
  return controlCount / text.length < 0.02;
}

function matchBytes(bytes: Uint8Array, offset: number, pattern: number[]): boolean {
  if (bytes.length < offset + pattern.length) return false;
  for (let i = 0; i < pattern.length; i += 1) {
    if (bytes[offset + i] !== pattern[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.length, offset + length);
  let out = '';
  for (let i = offset; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export function detectMagicSignature(bytes: Uint8Array, isTruncated = false): MagicDetection {
  if (bytes.length === 0) {
    return {
      format: 'Empty File',
      category: 'Empty',
      mime: 'application/x-empty',
      expectedExts: [],
      confidence: 'unknown',
      detail: '0 bytes',
    };
  }

  // PNG
  if (matchBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { format: 'PNG Image', category: 'Image', mime: 'image/png', expectedExts: ['png'], confidence: 'magic', detail: '89 50 4E 47 0D 0A 1A 0A' };
  }

  // JPEG
  if (matchBytes(bytes, 0, [0xff, 0xd8, 0xff])) {
    return { format: 'JPEG Image', category: 'Image', mime: 'image/jpeg', expectedExts: ['jpg', 'jpeg', 'jpe', 'jfif'], confidence: 'magic', detail: 'FF D8 FF' };
  }

  // GIF
  if (matchBytes(bytes, 0, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || matchBytes(bytes, 0, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) {
    return { format: 'GIF Image', category: 'Image', mime: 'image/gif', expectedExts: ['gif'], confidence: 'magic', detail: readAscii(bytes, 0, 6) };
  }

  // RIFF containers (WebP, WAV, AVI)
  if (matchBytes(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && bytes.length >= 12) {
    const sub = readAscii(bytes, 8, 4);
    if (sub === 'WEBP') {
      return { format: 'WebP Image', category: 'Image', mime: 'image/webp', expectedExts: ['webp'], confidence: 'magic', detail: 'RIFF....WEBP' };
    }
    if (sub === 'WAVE') {
      return { format: 'WAV Audio', category: 'Audio', mime: 'audio/wav', expectedExts: ['wav', 'wave'], confidence: 'magic', detail: 'RIFF....WAVE' };
    }
    if (sub === 'AVI ') {
      return { format: 'AVI Video', category: 'Video', mime: 'video/x-msvideo', expectedExts: ['avi'], confidence: 'magic', detail: 'RIFF....AVI' };
    }
    return { format: `RIFF (${sub.trim() || 'Generic'})`, category: 'Container', mime: 'application/octet-stream', expectedExts: ['riff', 'wav', 'webp', 'avi'], confidence: 'magic', detail: `RIFF....${sub}` };
  }

  // BMP (verify reserved bytes 6..9 are 0 to avoid false positives on text starting with "BM")
  if (bytes.length >= 14 && bytes[0] === 0x42 && bytes[1] === 0x4d && bytes[6] === 0 && bytes[7] === 0 && bytes[8] === 0 && bytes[9] === 0) {
    return { format: 'BMP Image', category: 'Image', mime: 'image/bmp', expectedExts: ['bmp', 'dib'], confidence: 'magic', detail: '42 4D (BM)' };
  }

  // ICO / CUR
  if (bytes.length >= 6 && (matchBytes(bytes, 0, [0x00, 0x00, 0x01, 0x00]) || matchBytes(bytes, 0, [0x00, 0x00, 0x02, 0x00]))) {
    const isCur = bytes[2] === 0x02;
    return {
      format: isCur ? 'Windows Cursor (CUR)' : 'Windows Icon (ICO)',
      category: 'Image',
      mime: 'image/x-icon',
      expectedExts: isCur ? ['cur'] : ['ico'],
      confidence: 'magic',
      detail: isCur ? '00 00 02 00' : '00 00 01 00',
    };
  }

  // PDF
  if (matchBytes(bytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { format: 'PDF Document', category: 'Document', mime: 'application/pdf', expectedExts: ['pdf'], confidence: 'magic', detail: readAscii(bytes, 0, 8).trim() };
  }

  // SQLite
  if (matchBytes(bytes, 0, [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00])) {
    return { format: 'SQLite 3 Database', category: 'Database', mime: 'application/vnd.sqlite3', expectedExts: ['sqlite', 'sqlite3', 'db', 'db3'], confidence: 'magic', detail: 'SQLite format 3' };
  }

  // ZIP / Office OOXML / JAR / EPUB / APK
  if (
    matchBytes(bytes, 0, [0x50, 0x4b, 0x03, 0x04]) ||
    matchBytes(bytes, 0, [0x50, 0x4b, 0x05, 0x06]) ||
    matchBytes(bytes, 0, [0x50, 0x4b, 0x07, 0x08])
  ) {
    return {
      format: 'ZIP / Office Archive',
      category: 'Archive',
      mime: 'application/zip',
      expectedExts: ['zip', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'jar', 'apk', 'xpi', 'vsix', 'pages', 'numbers', 'key'],
      confidence: 'magic',
      detail: `PK (${bytes[2].toString(16).padStart(2, '0')} ${bytes[3].toString(16).padStart(2, '0')})`,
    };
  }

  // GZIP
  if (matchBytes(bytes, 0, [0x1f, 0x8b])) {
    return { format: 'GZIP Archive', category: 'Archive', mime: 'application/gzip', expectedExts: ['gz', 'tgz', 'svgz'], confidence: 'magic', detail: '1F 8B' };
  }

  // TAR (ustar at offset 257)
  if (matchBytes(bytes, 257, [0x75, 0x73, 0x74, 0x61, 0x72])) {
    return { format: 'TAR Archive (POSIX ustar)', category: 'Archive', mime: 'application/x-tar', expectedExts: ['tar'], confidence: 'magic', detail: 'ustar @ +257' };
  }

  // FLAC
  if (matchBytes(bytes, 0, [0x66, 0x4c, 0x61, 0x43])) {
    return { format: 'FLAC Audio', category: 'Audio', mime: 'audio/flac', expectedExts: ['flac'], confidence: 'magic', detail: 'fLaC' };
  }

  // OGG
  if (matchBytes(bytes, 0, [0x4f, 0x67, 0x67, 0x53])) {
    return { format: 'OGG Media', category: 'Audio', mime: 'audio/ogg', expectedExts: ['ogg', 'oga', 'ogv', 'opus'], confidence: 'magic', detail: 'OggS' };
  }

  // MP3 (ID3 tag or MPEG audio sync)
  if (matchBytes(bytes, 0, [0x49, 0x44, 0x33])) {
    return { format: 'MP3 Audio (ID3v2)', category: 'Audio', mime: 'audio/mpeg', expectedExts: ['mp3'], confidence: 'magic', detail: 'ID3' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0 && (bytes[2] & 0xf0) !== 0xf0 && (bytes[2] & 0x0c) !== 0x0c) {
    return { format: 'MP3 Audio (MPEG Frame)', category: 'Audio', mime: 'audio/mpeg', expectedExts: ['mp3'], confidence: 'magic', detail: `FF ${bytes[1].toString(16).toUpperCase()}` };
  }

  // ISO Base Media File Format (MP4 / MOV / M4A / AVIF / HEIC)
  if (matchBytes(bytes, 4, [0x66, 0x74, 0x79, 0x70]) && bytes.length >= 12) {
    const brand = readAscii(bytes, 8, 4);
    if (brand === 'qt  ') {
      return { format: 'QuickTime MOV Video', category: 'Video', mime: 'video/quicktime', expectedExts: ['mov', 'qt'], confidence: 'magic', detail: 'ftyp qt' };
    }
    if (brand === 'M4A ') {
      return { format: 'M4A Audio', category: 'Audio', mime: 'audio/mp4', expectedExts: ['m4a', 'mp4'], confidence: 'magic', detail: 'ftyp M4A' };
    }
    if (brand === 'avif' || brand === 'avis') {
      return { format: 'AVIF Image', category: 'Image', mime: 'image/avif', expectedExts: ['avif'], confidence: 'magic', detail: `ftyp ${brand}` };
    }
    if (brand === 'heic' || brand === 'heix' || brand === 'mif1') {
      return { format: 'HEIC/HEIF Image', category: 'Image', mime: 'image/heic', expectedExts: ['heic', 'heif'], confidence: 'magic', detail: `ftyp ${brand}` };
    }
    return { format: 'MP4 / ISO Media', category: 'Video', mime: 'video/mp4', expectedExts: ['mp4', 'm4v', 'm4a', 'mov', '3gp'], confidence: 'magic', detail: `ftyp ${brand.trim()}` };
  }

  // EBML (WebM / MKV)
  if (matchBytes(bytes, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    const headStr = readAscii(bytes, 0, Math.min(bytes.length, 128)).toLowerCase();
    if (headStr.includes('webm')) {
      return { format: 'WebM Video', category: 'Video', mime: 'video/webm', expectedExts: ['webm'], confidence: 'magic', detail: '1A 45 DF A3 (webm)' };
    }
    if (headStr.includes('matroska')) {
      return { format: 'Matroska (MKV) Video', category: 'Video', mime: 'video/x-matroska', expectedExts: ['mkv', 'mka'], confidence: 'magic', detail: '1A 45 DF A3 (matroska)' };
    }
    return { format: 'WebM / MKV (EBML)', category: 'Video', mime: 'video/webm', expectedExts: ['webm', 'mkv', 'mka'], confidence: 'magic', detail: '1A 45 DF A3' };
  }

  // Fonts: WOFF, WOFF2, OTF, TTF
  if (matchBytes(bytes, 0, [0x77, 0x4f, 0x46, 0x46])) {
    return { format: 'WOFF Web Font', category: 'Font', mime: 'font/woff', expectedExts: ['woff'], confidence: 'magic', detail: 'wOFF' };
  }
  if (matchBytes(bytes, 0, [0x77, 0x4f, 0x46, 0x32])) {
    return { format: 'WOFF2 Web Font', category: 'Font', mime: 'font/woff2', expectedExts: ['woff2'], confidence: 'magic', detail: 'wOF2' };
  }
  if (matchBytes(bytes, 0, [0x4f, 0x54, 0x54, 0x4f])) {
    return { format: 'OpenType Font (OTF)', category: 'Font', mime: 'font/otf', expectedExts: ['otf'], confidence: 'magic', detail: 'OTTO' };
  }
  if (bytes.length >= 12 && (matchBytes(bytes, 0, [0x00, 0x01, 0x00, 0x00]) || matchBytes(bytes, 0, [0x74, 0x72, 0x75, 0x65]))) {
    return { format: 'TrueType Font (TTF)', category: 'Font', mime: 'font/ttf', expectedExts: ['ttf', 'ttc'], confidence: 'magic', detail: bytes[0] === 0 ? '00 01 00 00' : 'true' };
  }

  // Executables: ELF, Mach-O, PE/MZ
  if (matchBytes(bytes, 0, [0x7f, 0x45, 0x4c, 0x46])) {
    return { format: 'ELF Executable / Binary', category: 'Executable', mime: 'application/x-elf', expectedExts: ['elf', 'so', 'o', 'bin', 'out'], confidence: 'magic', detail: '7F 45 4C 46' };
  }
  if (
    matchBytes(bytes, 0, [0xfe, 0xed, 0xfa, 0xce]) ||
    matchBytes(bytes, 0, [0xfe, 0xed, 0xfa, 0xcf]) ||
    matchBytes(bytes, 0, [0xce, 0xfa, 0xed, 0xfe]) ||
    matchBytes(bytes, 0, [0xcf, 0xfa, 0xed, 0xfe]) ||
    matchBytes(bytes, 0, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    const isFat = matchBytes(bytes, 0, [0xca, 0xfe, 0xba, 0xbe]);
    return {
      format: isFat ? 'Mach-O Universal / Java Class' : 'Mach-O Binary',
      category: 'Executable',
      mime: 'application/x-mach-binary',
      expectedExts: isFat ? ['dylib', 'bundle', 'o', 'class', 'bin'] : ['dylib', 'bundle', 'o', 'bin'],
      confidence: 'magic',
      detail: Array.from(bytes.slice(0, 4)).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '),
    };
  }
  if (bytes.length >= 64 && matchBytes(bytes, 0, [0x4d, 0x5a]) && !isLikelyUtf8Text(bytes, isTruncated)) {
    return { format: 'Windows PE / MZ Executable', category: 'Executable', mime: 'application/vnd.microsoft.portable-executable', expectedExts: ['exe', 'dll', 'sys', 'ocx', 'scr', 'efi'], confidence: 'magic', detail: '4D 5A (MZ)' };
  }

  // Text heuristics (SVG, JSON, UTF-8 text)
  if (isLikelyUtf8Text(bytes, isTruncated)) {
    const sample = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(bytes.length, 4096)));
    const trimmed = sample.trimStart().toLowerCase();
    if (trimmed.startsWith('<svg') || (trimmed.startsWith('<?xml') && trimmed.includes('<svg'))) {
      return { format: 'SVG Vector Image', category: 'Image / Vector', mime: 'image/svg+xml', expectedExts: ['svg'], confidence: 'heuristic', detail: 'UTF-8 <svg> markup' };
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      let validJson = false;
      if (!isTruncated && bytes.length <= 512 * 1024) {
        try {
          JSON.parse(sample);
          validJson = true;
        } catch {
          validJson = false;
        }
      } else {
        // Structural check for truncated buffers
        validJson = /^[\[{]\s*("[^"]*"|\d|true|false|null|[\[{}\]])/.test(trimmed);
      }
      if (validJson) {
        return {
          format: 'JSON Data',
          category: 'Data',
          mime: 'application/json',
          expectedExts: ['json', 'geojson', 'webmanifest', 'map', 'ipynb', 'lock'],
          confidence: 'heuristic',
          detail: 'UTF-8 JSON structure',
        };
      }
    }
    return {
      format: 'UTF-8 Plain Text',
      category: 'Text',
      mime: 'text/plain',
      expectedExts: [
        'txt', 'md', 'markdown', 'csv', 'tsv', 'html', 'htm', 'css', 'scss', 'less',
        'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'xml', 'yaml', 'yml', 'toml', 'ini',
        'cfg', 'conf', 'env', 'log', 'sh', 'bash', 'zsh', 'py', 'rb', 'go', 'rs',
        'java', 'c', 'cpp', 'h', 'hpp', 'sql', 'json', 'svg', 'gitignore', 'license',
      ],
      confidence: 'heuristic',
      detail: 'Valid UTF-8 text',
    };
  }

  return {
    format: 'Unknown Binary',
    category: 'Binary',
    mime: 'application/octet-stream',
    expectedExts: [],
    confidence: 'unknown',
    detail: Array.from(bytes.slice(0, 4)).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '),
  };
}

export function formatHexLine(bytes: Uint8Array, offset: number, length = 16): string {
  const hexParts: string[] = [];
  let ascii = '';
  for (let i = 0; i < length; i += 1) {
    if (offset + i < bytes.length) {
      const b = bytes[offset + i];
      hexParts.push(b.toString(16).padStart(2, '0').toUpperCase());
      ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
    } else {
      hexParts.push('  ');
      ascii += ' ';
    }
  }
  const left = hexParts.slice(0, 8).join(' ');
  const right = hexParts.slice(8).join(' ');
  return `${offset.toString(16).padStart(8, '0').toUpperCase()}  ${left}  ${right}  |${ascii}|`;
}

export function formatHexPreview(bytes: Uint8Array, maxBytes = 256): string {
  const limit = Math.min(bytes.length, maxBytes);
  const lines: string[] = [];
  for (let offset = 0; offset < limit; offset += 16) {
    lines.push(formatHexLine(bytes.subarray(0, limit), offset, 16));
  }
  return lines.join('\n');
}

export type CaseTransform = 'keep' | 'lower' | 'upper' | 'title' | 'kebab' | 'snake';

export function applyCaseTransform(input: string, mode: CaseTransform): string {
  if (mode === 'keep') return input;
  if (mode === 'lower') return input.toLowerCase();
  if (mode === 'upper') return input.toUpperCase();
  const words = input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (mode === 'title') {
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  }
  if (mode === 'kebab') {
    return words.map((w) => w.toLowerCase()).join('-');
  }
  return words.map((w) => w.toLowerCase()).join('_');
}

export function buildFolderTree(items: FileWithPath[]): FolderTreeNode {
  const root: FolderTreeNode = {
    name: 'root',
    path: '',
    totalSize: 0,
    fileCount: 0,
    folderCount: 0,
    folders: [],
    files: [],
  };

  const folderMap = new Map<string, FolderTreeNode>();
  folderMap.set('', root);

  const ensureFolder = (folderPath: string): FolderTreeNode => {
    const existing = folderMap.get(folderPath);
    if (existing) return existing;
    const parts = folderPath.split('/');
    const name = parts[parts.length - 1];
    const parentPath = parts.slice(0, -1).join('/');
    const parent = ensureFolder(parentPath);
    const node: FolderTreeNode = {
      name,
      path: folderPath,
      totalSize: 0,
      fileCount: 0,
      folderCount: 0,
      folders: [],
      files: [],
    };
    parent.folders.push(node);
    folderMap.set(folderPath, node);
    return node;
  };

  for (const item of items) {
    const cleanPath = item.path.replace(/^\/+/, '');
    const parts = cleanPath.split('/').filter(Boolean);
    const dirPath = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
    const folder = ensureFolder(dirPath);
    folder.files.push({ file: item.file, path: cleanPath });
  }

  const aggregate = (node: FolderTreeNode): { size: number; files: number; folders: number } => {
    let size = 0;
    let files = node.files.length;
    let folders = node.folders.length;
    for (const f of node.files) {
      size += f.file.size;
    }
    for (const child of node.folders) {
      const sub = aggregate(child);
      size += sub.size;
      files += sub.files;
      folders += sub.folders;
    }
    node.totalSize = size;
    node.fileCount = files;
    node.folderCount = folders;
    node.folders.sort((a, b) => b.totalSize - a.totalSize || a.name.localeCompare(b.name));
    node.files.sort((a, b) => b.file.size - a.file.size || a.path.localeCompare(b.path));
    return { size, files, folders };
  };

  aggregate(root);
  return root;
}

export function renderAsciiTree(node: FolderTreeNode, prefix = '', isRoot = true): string {
  const lines: string[] = [];
  if (isRoot) {
    lines.push(`${node.name}/ (${node.fileCount} files, ${node.totalSize} B)`);
  }
  const entries: Array<{ kind: 'folder'; node: FolderTreeNode } | { kind: 'file'; item: FileWithPath }> = [
    ...node.folders.map((f) => ({ kind: 'folder' as const, node: f })),
    ...node.files.map((f) => ({ kind: 'file' as const, item: f })),
  ];
  entries.forEach((entry, idx) => {
    const isLast = idx === entries.length - 1;
    const connector = isLast ? '└── ' : '├── ';
    const nextPrefix = prefix + (isLast ? '    ' : '│   ');
    if (entry.kind === 'folder') {
      lines.push(`${prefix}${connector}${entry.node.name}/ (${entry.node.fileCount} files)`);
      lines.push(renderAsciiTree(entry.node, nextPrefix, false));
    } else {
      const base = entry.item.path.split('/').pop() ?? entry.item.path;
      lines.push(`${prefix}${connector}${base} (${entry.item.file.size} B)`);
    }
  });
  return lines.filter(Boolean).join('\n');
}

interface DropEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (success: (f: File) => void, error?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (success: (entries: DropEntry[]) => void, error?: (err: unknown) => void) => void;
  };
}

export async function collectDroppedFiles(dataTransfer: DataTransfer): Promise<FileWithPath[]> {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries = items
    .map((item) => {
      const fn = (item as unknown as { webkitGetAsEntry?: () => DropEntry | null }).webkitGetAsEntry;
      return fn ? fn.call(item) : null;
    })
    .filter((entry): entry is DropEntry => entry !== null);

  if (entries.length === 0) {
    return Array.from(dataTransfer.files).map((file) => ({
      file,
      path: getRelativePath(file),
    }));
  }

  const results: FileWithPath[] = [];

  const readEntry = async (entry: DropEntry, parentPath: string): Promise<void> => {
    const relPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((resolve, reject) => {
        entry.file!(resolve, reject);
      });
      results.push({ file, path: relPath });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      const children: DropEntry[] = [];
      // readEntries returns batches (often max 100 per call) until an empty array
      while (true) {
        const batch = await new Promise<DropEntry[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
        if (batch.length === 0) break;
        children.push(...batch);
      }
      for (const child of children) {
        await readEntry(child, relPath);
      }
    }
  };

  for (const entry of entries) {
    await readEntry(entry, '');
  }
  return results;
}
