import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { diffLines } from 'diff';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSearch,
  Search,
  Trash2,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalToggle,
  CopyButton,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { formatBytes } from '../../store/fileDetector';
import {
  computeShannonEntropy,
  detectMagicSignature,
  digestHex,
  formatHexPreview,
  getFileExtension,
  isLikelyUtf8Text,
  type MagicDetection,
} from './fileUtils';

/* ============================================================================
 * 1. FILE INSPECTOR
 * ========================================================================== */

interface InspectedFileResult {
  file: File;
  ext: string;
  sha256: string;
  sha1: string;
  entropy: number;
  magic: MagicDetection;
  hexHeader: string;
  previewKind: 'image' | 'text' | 'binary';
  imageUrl?: string;
  imageDimensions?: { width: number; height: number } | null;
  textPreview?: string;
  textTruncated?: boolean;
  lineCount?: number;
  wordCount?: number;
}

function describeEntropy(entropy: number): string {
  if (entropy === 0) return 'Uniform / Empty';
  if (entropy < 3.5) return 'Low (sparse or repetitive)';
  if (entropy < 5.5) return 'Medium (plain text / structured data)';
  if (entropy < 7.2) return 'Elevated (compiled code / dense binary)';
  return 'High (compressed, media, or encrypted)';
}

export const FileInspectorView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [result, setResult] = useState<InspectedFileResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const cleanupUrl = useCallback(() => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
  }, []);

  useEffect(() => () => cleanupUrl(), [cleanupUrl]);

  const inspectFile = useCallback(
    async (file: File) => {
      setLoading(true);
      setError(null);
      cleanupUrl();
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const [sha256, sha1] = await Promise.all([digestHex(buffer, 'SHA-256'), digestHex(buffer, 'SHA-1')]);
        const entropy = computeShannonEntropy(bytes);
        const magic = detectMagicSignature(bytes, false);
        const hexHeader = formatHexPreview(bytes, 256);
        const ext = getFileExtension(file.name);

        const isImage = file.type.startsWith('image/') || magic.category.startsWith('Image');
        if (isImage) {
          const url = URL.createObjectURL(file);
          imageUrlRef.current = url;
          setResult({
            file,
            ext,
            sha256,
            sha1,
            entropy,
            magic,
            hexHeader,
            previewKind: 'image',
            imageUrl: url,
            imageDimensions: null,
          });
        } else if (isLikelyUtf8Text(bytes.subarray(0, Math.min(bytes.length, 65536)), bytes.length > 65536)) {
          const maxBytes = 128 * 1024;
          const truncated = bytes.length > maxBytes;
          const fullText = new TextDecoder('utf-8', { fatal: false }).decode(
            truncated ? bytes.subarray(0, maxBytes) : bytes
          );
          const lineCount = fullText.length === 0 ? 0 : fullText.split(/\r\n|\r|\n/).length;
          const wordCount = fullText.trim() ? fullText.trim().split(/\s+/).length : 0;
          setResult({
            file,
            ext,
            sha256,
            sha1,
            entropy,
            magic,
            hexHeader,
            previewKind: 'text',
            textPreview: fullText,
            textTruncated: truncated,
            lineCount,
            wordCount,
          });
        } else {
          setResult({
            file,
            ext,
            sha256,
            sha1,
            entropy,
            magic,
            hexHeader,
            previewKind: 'binary',
          });
        }
        showToast(`Inspected ${file.name}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to inspect file');
      } finally {
        setLoading(false);
      }
    },
    [cleanupUrl, showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      void inspectFile(initialFile);
    }
  }, [initialFile, inspectFile, registerFile]);

  useEffect(() => {
    if (!result) {
      onStatusChange?.('Drop any file to inspect hashes, magic bytes, entropy, and preview');
      return;
    }
    onStatusChange?.(
      `${result.file.name} · ${formatBytes(result.file.size)} · ${result.magic.format} · entropy ${result.entropy.toFixed(2)} b/B`
    );
  }, [result, onStatusChange]);

  const handleExportReport = () => {
    if (!result) return;
    const report = {
      filename: result.file.name,
      extension: result.ext || null,
      sizeBytes: result.file.size,
      sizeFormatted: formatBytes(result.file.size),
      declaredMime: result.file.type || null,
      lastModified: new Date(result.file.lastModified).toISOString(),
      magicSignature: result.magic,
      sha256: result.sha256,
      sha1: result.sha1,
      shannonEntropyBitsPerByte: Number(result.entropy.toFixed(4)),
      imageDimensions: result.imageDimensions ?? null,
      lineCount: result.lineCount ?? null,
      wordCount: result.wordCount ?? null,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    triggerBlobDownload(blob, `${result.file.name}-inspect.json`);
    showToast('Exported JSON report');
  };

  if (!result) {
    return (
      <div className="space-y-4">
        <FileDropzone
          title="Drop any file to inspect"
          subtitle="Computes SHA-256, SHA-1, Shannon entropy, magic signature, metadata, hex header, and content preview"
          onFiles={(files) => {
            if (files[0]) void inspectFile(files[0]);
          }}
        />
        {loading ? (
          <BrutalCard className="p-4 text-sm font-bold text-[var(--ink-2)]">Analyzing file…</BrutalCard>
        ) : null}
        {error ? (
          <BrutalCard className="border-[var(--danger)] p-4 text-sm font-bold text-[var(--danger)]">
            {error}
          </BrutalCard>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <BrutalCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-soft)]">
              <FileSearch className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-black text-[var(--ink)]">{result.file.name}</div>
              <div className="font-mono text-xs text-[var(--ink-2)]">
                {formatBytes(result.file.size)} ({result.file.size.toLocaleString()} bytes) · {result.magic.format}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BrutalButton type="button" size="sm" variant="primary" onClick={handleExportReport}>
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                cleanupUrl();
                setResult(null);
              }}
            >
              Inspect Another
            </BrutalButton>
          </div>
        </div>
      </BrutalCard>

      {/* Core Metadata + Entropy */}
      <div className="grid gap-4 md:grid-cols-2">
        <BrutalCard className="p-4 space-y-3">
          <div className="mono-label text-[var(--ink-2)]">File Metadata & Signature</div>
          <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs">
            <dt className="font-bold text-[var(--ink-3)]">Filename</dt>
            <dd className="col-span-2 truncate font-mono text-[var(--ink)]" title={result.file.name}>
              {result.file.name}
            </dd>
            <dt className="font-bold text-[var(--ink-3)]">Extension</dt>
            <dd className="col-span-2 font-mono text-[var(--ink)]">
              {result.ext ? `.${result.ext}` : '(none)'}
            </dd>
            <dt className="font-bold text-[var(--ink-3)]">Exact Size</dt>
            <dd className="col-span-2 font-mono text-[var(--ink)]">
              {result.file.size.toLocaleString()} B ({formatBytes(result.file.size)})
            </dd>
            <dt className="font-bold text-[var(--ink-3)]">Declared MIME</dt>
            <dd className="col-span-2 font-mono text-[var(--ink)]">{result.file.type || '(none declared)'}</dd>
            <dt className="font-bold text-[var(--ink-3)]">Last Modified</dt>
            <dd className="col-span-2 font-mono text-[var(--ink)]">
              {new Date(result.file.lastModified).toLocaleString()}
            </dd>
            <dt className="font-bold text-[var(--ink-3)]">Magic Format</dt>
            <dd className="col-span-2 font-mono text-[var(--ink)]">
              <span className="font-bold">{result.magic.format}</span>
              {result.magic.detail ? ` · ${result.magic.detail}` : ''}
            </dd>
            <dt className="font-bold text-[var(--ink-3)]">Detected MIME</dt>
            <dd className="col-span-2 font-mono text-[var(--ink)]">{result.magic.mime}</dd>
          </dl>
        </BrutalCard>

        <BrutalCard className="p-4 space-y-3">
          <div className="mono-label text-[var(--ink-2)]">Hashes & Shannon Entropy</div>
          <div className="space-y-2.5">
            <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[10px] text-[var(--ink-3)]">SHA-256</span>
                <CopyButton text={result.sha256} />
              </div>
              <div className="mt-1 break-all font-mono text-xs text-[var(--ink)]">{result.sha256}</div>
            </div>

            <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="flex items-center justify-between">
                <span className="mono-label text-[10px] text-[var(--ink-3)]">SHA-1</span>
                <CopyButton text={result.sha1} />
              </div>
              <div className="mt-1 break-all font-mono text-xs text-[var(--ink)]">{result.sha1}</div>
            </div>

            <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="mono-label text-[10px] text-[var(--ink-3)]">Shannon Entropy</span>
                <span className="font-mono font-bold text-[var(--ink)]">{result.entropy.toFixed(4)} bits/byte</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full border border-[var(--ink)] bg-[var(--surface-2)]">
                <div
                  className="h-full bg-[var(--cat)]"
                  style={{ width: `${Math.min(100, (result.entropy / 8) * 100)}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-[var(--ink-2)]">{describeEntropy(result.entropy)}</div>
            </div>
          </div>
        </BrutalCard>
      </div>

      {/* Header Hex + Content Preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        <BrutalCard className="overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">Header Hex Preview (first 256 bytes)</span>
            <CopyButton text={result.hexHeader} />
          </div>
          <pre className="m-0 max-h-[320px] overflow-auto bg-[var(--field)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)]">
            <code>{result.hexHeader || '(empty file)'}</code>
          </pre>
        </BrutalCard>

        <BrutalCard className="overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">
              {result.previewKind === 'image'
                ? 'Image Preview'
                : result.previewKind === 'text'
                ? `Text Preview (${result.lineCount} lines · ${result.wordCount} words)`
                : 'Binary Payload'}
            </span>
            {result.previewKind === 'text' && result.textPreview !== undefined ? (
              <CopyButton text={result.textPreview} />
            ) : null}
          </div>
          <div className="p-3">
            {result.previewKind === 'image' && result.imageUrl ? (
              <div className="space-y-2">
                <div className="checker-bg flex max-h-[260px] items-center justify-center overflow-auto rounded border border-[var(--line-mid)] p-3">
                  <img
                    src={result.imageUrl}
                    alt={result.file.name}
                    className="max-h-[230px] max-w-full object-contain"
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      setResult((prev) =>
                        prev
                          ? { ...prev, imageDimensions: { width: img.naturalWidth, height: img.naturalHeight } }
                          : prev
                      );
                    }}
                  />
                </div>
                {result.imageDimensions ? (
                  <div className="font-mono text-xs text-[var(--ink-2)]">
                    Dimensions: {result.imageDimensions.width} × {result.imageDimensions.height} px
                  </div>
                ) : null}
              </div>
            ) : result.previewKind === 'text' ? (
              <div className="space-y-2">
                {result.textTruncated ? (
                  <div className="rounded border border-[var(--warning)] bg-[var(--yellow)]/20 px-2.5 py-1 text-[11px] font-semibold">
                    Preview truncated to first 128 KB.
                  </div>
                ) : null}
                <pre className="m-0 max-h-[270px] overflow-auto rounded border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs leading-relaxed text-[var(--ink)]">
                  <code>{result.textPreview || '(empty file)'}</code>
                </pre>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-[var(--ink-3)]">
                Binary file detected ({result.magic.format}). Inspect raw bytes using the hex header on the left or Hex Viewer.
              </div>
            )}
          </div>
        </BrutalCard>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. FILE TYPE DETECTOR
 * ========================================================================== */

interface DetectedTypeRow {
  id: string;
  file: File;
  ext: string;
  headerHex: string;
  magic: MagicDetection;
  status: 'match' | 'mismatch' | 'no-ext' | 'unknown';
}

function classifyTypeStatus(ext: string, magic: MagicDetection): DetectedTypeRow['status'] {
  if (magic.confidence === 'unknown' || magic.expectedExts.length === 0) {
    return 'unknown';
  }
  if (!ext) return 'no-ext';
  return magic.expectedExts.includes(ext.toLowerCase()) ? 'match' : 'mismatch';
}

export const FileTypeDetectorView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [rows, setRows] = useState<DetectedTypeRow[]>([]);
  const [mismatchesOnly, setMismatchesOnly] = useState(false);
  const consumedInitialRef = useRef<File | null>(null);

  const analyzeFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const newRows: DetectedTypeRow[] = [];
      for (const file of files) {
        // Read up to 4096 bytes so 64-byte headers, TAR @ +257, and SVG/JSON/UTF-8 detection all work accurately
        const sliceLen = Math.min(file.size, 4096);
        const buf = await file.slice(0, sliceLen).arrayBuffer();
        const bytes = new Uint8Array(buf);
        const magic = detectMagicSignature(bytes, file.size > sliceLen);
        const ext = getFileExtension(file.name);
        const headerHex = Array.from(bytes.subarray(0, Math.min(16, bytes.length)))
          .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
          .join(' ');
        newRows.push({
          id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          ext,
          headerHex,
          magic,
          status: classifyTypeStatus(ext, magic),
        });
      }
      setRows((prev) => [...prev, ...newRows]);
      showToast(`Analyzed ${newRows.length} file${newRows.length === 1 ? '' : 's'}`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      void analyzeFiles([initialFile]);
    }
  }, [initialFile, analyzeFiles, registerFile]);

  const counts = useMemo(() => {
    let matches = 0;
    let mismatches = 0;
    let unknown = 0;
    for (const r of rows) {
      if (r.status === 'match') matches += 1;
      else if (r.status === 'mismatch') mismatches += 1;
      else if (r.status === 'unknown') unknown += 1;
    }
    return { total: rows.length, matches, mismatches, unknown };
  }, [rows]);

  useEffect(() => {
    if (rows.length === 0) {
      onStatusChange?.('Drop files to verify true magic-byte signatures against file extensions');
      return;
    }
    onStatusChange?.(
      `${counts.total} files · ${counts.matches} match · ${counts.mismatches} mismatch${counts.mismatches === 1 ? '' : 'es'}`
    );
  }, [rows.length, counts, onStatusChange]);

  const visibleRows = useMemo(
    () => (mismatchesOnly ? rows.filter((r) => r.status === 'mismatch') : rows),
    [rows, mismatchesOnly]
  );

  return (
    <div className="space-y-4">
      <FileDropzone
        multiple
        compact={rows.length > 0}
        title="Drop files to detect true format from magic bytes"
        subtitle="Reads binary header bytes locally to identify PNG, JPEG, PDF, ZIP, TAR, MP4, ELF, Mach-O, SQLite, SVG, JSON, and more"
        onFiles={(files) => void analyzeFiles(files)}
      />

      {rows.length > 0 ? (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Files Scanned</div>
              <div className="mt-1 text-xl font-black">{counts.total}</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--success)]">Extension Matches</div>
              <div className="mt-1 text-xl font-black text-[var(--success)]">{counts.matches}</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--danger)]">Mismatches Flagged</div>
              <div className="mt-1 text-xl font-black text-[var(--danger)]">{counts.mismatches}</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Unknown / No Ext</div>
              <div className="mt-1 text-xl font-black">{counts.total - counts.matches - counts.mismatches}</div>
            </BrutalCard>
          </div>

          <BrutalCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <BrutalToggle
                label={`Show mismatches only (${counts.mismatches})`}
                checked={mismatchesOnly}
                onChange={setMismatchesOnly}
              />
              <div className="flex items-center gap-2">
                <BrutalButton
                  type="button"
                  size="sm"
                  onClick={() => {
                    const report = rows.map((r) => ({
                      name: r.file.name,
                      size: r.file.size,
                      declaredExtension: r.ext || null,
                      detectedFormat: r.magic.format,
                      detectedMime: r.magic.mime,
                      expectedExtensions: r.magic.expectedExts,
                      status: r.status,
                      headerHex: r.headerHex,
                    }));
                    triggerBlobDownload(
                      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
                      'file-type-detection.json'
                    );
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </BrutalButton>
                <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setRows([])}>
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </BrutalButton>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-[var(--line-mid)] bg-[var(--surface)] font-mono text-[10px] uppercase text-[var(--ink-3)]">
                  <tr>
                    <th className="px-3 py-2">Filename</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Declared Ext</th>
                    <th className="px-3 py-2">True Format (Magic)</th>
                    <th className="px-3 py-2">MIME</th>
                    <th className="px-3 py-2">Header Bytes (Hex)</th>
                    <th className="px-3 py-2 text-right">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {visibleRows.map((row) => (
                    <tr
                      key={row.id}
                      className={row.status === 'mismatch' ? 'bg-[var(--coral)]/15' : 'hover:bg-[var(--cat-tint)]'}
                    >
                      <td className="max-w-[220px] truncate px-3 py-2 font-mono text-[11px] font-bold" title={row.file.name}>
                        {row.file.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {row.status === 'match' ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[var(--ink)] bg-[var(--mint)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1c1b18]">
                            <CheckCircle2 className="h-3 w-3" />
                            MATCH
                          </span>
                        ) : row.status === 'mismatch' ? (
                          <span className="inline-flex items-center gap-1 rounded border border-[var(--ink)] bg-[var(--danger)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            <AlertTriangle className="h-3 w-3" />
                            MISMATCH
                          </span>
                        ) : row.status === 'no-ext' ? (
                          <span className="inline-flex items-center rounded border border-[var(--ink)] bg-[var(--yellow)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1c1b18]">
                            NO EXT
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded border border-[var(--line-mid)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--ink-2)]">
                            UNKNOWN
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">
                        {row.ext ? `.${row.ext}` : '—'}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-bold text-[var(--ink)]">{row.magic.format}</div>
                        {row.status === 'mismatch' ? (
                          <div className="font-mono text-[10px] text-[var(--danger)]">
                            Expected: {row.magic.expectedExts.map((e) => `.${e}`).join(', ')}
                          </div>
                        ) : row.magic.detail ? (
                          <div className="font-mono text-[10px] text-[var(--ink-3)]">{row.magic.detail}</div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-[var(--ink-2)]">
                        {row.magic.mime}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[10px] text-[var(--ink-3)]">
                        {row.headerHex || '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px]">
                        {formatBytes(row.file.size)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BrutalCard>
        </>
      ) : null}
    </div>
  );
};

/* ============================================================================
 * 3. FILE COMPARE
 * ========================================================================== */

interface LoadedSide {
  file: File;
  bytes: Uint8Array;
  sha256: string;
  isText: boolean;
  text: string | null;
}

interface ByteDiffOffset {
  offset: number;
  byteA: number | null;
  byteB: number | null;
}

interface CompareSummary {
  identical: boolean;
  matchingBytes: number;
  maxLen: number;
  minLen: number;
  matchPct: number;
  totalDiffCount: number;
  first50Diffs: ByteDiffOffset[];
  bothText: boolean;
  diffHunks: Array<{ kind: 'added' | 'removed' | 'same'; lineNumberA: number | null; lineNumberB: number | null; text: string }>;
  addedLines: number;
  removedLines: number;
  textDiffSkippedReason: string | null;
}

async function loadSide(file: File): Promise<LoadedSide> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const sha256 = await digestHex(buf, 'SHA-256');
  const textCheck = isLikelyUtf8Text(bytes.subarray(0, Math.min(bytes.length, 65536)), bytes.length > 65536);
  let text: string | null = null;
  if (textCheck && bytes.length <= 2 * 1024 * 1024) {
    text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  return { file, bytes, sha256, isText: textCheck, text };
}

function computeComparison(a: LoadedSide, b: LoadedSide): CompareSummary {
  const lenA = a.bytes.length;
  const lenB = b.bytes.length;
  const minLen = Math.min(lenA, lenB);
  const maxLen = Math.max(lenA, lenB);

  let matchingBytes = 0;
  let totalDiffCount = Math.abs(lenA - lenB);
  const first50Diffs: ByteDiffOffset[] = [];

  for (let i = 0; i < minLen; i += 1) {
    if (a.bytes[i] === b.bytes[i]) {
      matchingBytes += 1;
    } else {
      totalDiffCount += 1;
      if (first50Diffs.length < 50) {
        first50Diffs.push({ offset: i, byteA: a.bytes[i], byteB: b.bytes[i] });
      }
    }
  }

  for (let i = minLen; i < maxLen && first50Diffs.length < 50; i += 1) {
    first50Diffs.push({
      offset: i,
      byteA: i < lenA ? a.bytes[i] : null,
      byteB: i < lenB ? b.bytes[i] : null,
    });
  }

  const identical = a.sha256 === b.sha256 && lenA === lenB;
  const matchPct = maxLen === 0 ? 100 : (matchingBytes / maxLen) * 100;

  let textDiffSkippedReason: string | null = null;
  const diffHunks: CompareSummary['diffHunks'] = [];
  let addedLines = 0;
  let removedLines = 0;
  const bothText = a.isText && b.isText;

  if (bothText) {
    if (a.text === null || b.text === null) {
      textDiffSkippedReason = 'One or both text files exceed 2 MB; line-by-line text diff was skipped to keep the UI responsive.';
    } else {
      const changes = diffLines(a.text, b.text);
      let lineA = 1;
      let lineB = 1;
      for (const ch of changes) {
        const rawLines = ch.value.split(/\r\n|\n/);
        if (rawLines.length > 1 && rawLines[rawLines.length - 1] === '') {
          rawLines.pop();
        }
        for (const line of rawLines) {
          if (ch.added) {
            addedLines += 1;
            diffHunks.push({ kind: 'added', lineNumberA: null, lineNumberB: lineB++, text: line });
          } else if (ch.removed) {
            removedLines += 1;
            diffHunks.push({ kind: 'removed', lineNumberA: lineA++, lineNumberB: null, text: line });
          } else {
            diffHunks.push({ kind: 'same', lineNumberA: lineA++, lineNumberB: lineB++, text: line });
          }
        }
      }
    }
  }

  return {
    identical,
    matchingBytes,
    maxLen,
    minLen,
    matchPct,
    totalDiffCount,
    first50Diffs,
    bothText,
    diffHunks,
    addedLines,
    removedLines,
    textDiffSkippedReason,
  };
}

function formatByteCell(val: number | null): string {
  if (val === null) return 'EOF';
  const hex = `0x${val.toString(16).padStart(2, '0').toUpperCase()}`;
  const ch = val >= 0x20 && val <= 0x7e ? ` '${String.fromCharCode(val)}'` : '';
  return `${hex}${ch}`;
}

export const FileCompareView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [sideA, setSideA] = useState<LoadedSide | null>(null);
  const [sideB, setSideB] = useState<LoadedSide | null>(null);
  const [onlyChangedLines, setOnlyChangedLines] = useState(false);
  const consumedInitialRef = useRef<File | null>(null);

  const handleLoadA = useCallback(
    async (file: File) => {
      const loaded = await loadSide(file);
      setSideA(loaded);
      showToast(`Loaded File A: ${file.name}`);
    },
    [showToast]
  );

  const handleLoadB = useCallback(
    async (file: File) => {
      const loaded = await loadSide(file);
      setSideB(loaded);
      showToast(`Loaded File B: ${file.name}`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      void handleLoadA(initialFile);
    }
  }, [initialFile, handleLoadA, registerFile]);

  const comparison = useMemo(() => {
    if (!sideA || !sideB) return null;
    return computeComparison(sideA, sideB);
  }, [sideA, sideB]);

  useEffect(() => {
    if (!sideA && !sideB) {
      onStatusChange?.('Drop File A and File B to compare SHA-256, byte offsets, and line diffs');
    } else if (!comparison) {
      onStatusChange?.('Drop the second file to start comparison');
    } else {
      onStatusChange?.(
        comparison.identical
          ? `Identical · ${formatBytes(sideA!.file.size)} · SHA-256 match`
          : `Different · ${comparison.matchPct.toFixed(2)}% byte match · ${comparison.totalDiffCount.toLocaleString()} differing bytes`
      );
    }
  }, [sideA, sideB, comparison, onStatusChange]);

  const visibleHunks = useMemo(() => {
    if (!comparison) return [];
    return onlyChangedLines ? comparison.diffHunks.filter((h) => h.kind !== 'same') : comparison.diffHunks;
  }, [comparison, onlyChangedLines]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <BrutalCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">File A (Original)</span>
            {sideA ? (
              <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setSideA(null)}>
                Clear
              </BrutalButton>
            ) : null}
          </div>
          {!sideA ? (
            <FileDropzone
              compact
              title="Drop File A"
              subtitle="First file for comparison"
              onFiles={(files) => {
                if (files[0]) void handleLoadA(files[0]);
              }}
            />
          ) : (
            <div className="space-y-1.5 rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3">
              <div className="truncate font-mono text-xs font-bold">{sideA.file.name}</div>
              <div className="font-mono text-[11px] text-[var(--ink-2)]">
                {sideA.file.size.toLocaleString()} B ({formatBytes(sideA.file.size)}) · {sideA.isText ? 'UTF-8 Text' : 'Binary'}
              </div>
              <div className="break-all font-mono text-[10px] text-[var(--ink-3)]">SHA-256: {sideA.sha256}</div>
            </div>
          )}
        </BrutalCard>

        <BrutalCard className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">File B (Target)</span>
            <div className="flex items-center gap-1">
              {sideA && sideB ? (
                <BrutalButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const tmp = sideA;
                    setSideA(sideB);
                    setSideB(tmp);
                  }}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>Swap</span>
                </BrutalButton>
              ) : null}
              {sideB ? (
                <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setSideB(null)}>
                  Clear
                </BrutalButton>
              ) : null}
            </div>
          </div>
          {!sideB ? (
            <FileDropzone
              compact
              title="Drop File B"
              subtitle="Second file for comparison"
              onFiles={(files) => {
                if (files[0]) void handleLoadB(files[0]);
              }}
            />
          ) : (
            <div className="space-y-1.5 rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3">
              <div className="truncate font-mono text-xs font-bold">{sideB.file.name}</div>
              <div className="font-mono text-[11px] text-[var(--ink-2)]">
                {sideB.file.size.toLocaleString()} B ({formatBytes(sideB.file.size)}) · {sideB.isText ? 'UTF-8 Text' : 'Binary'}
              </div>
              <div className="break-all font-mono text-[10px] text-[var(--ink-3)]">SHA-256: {sideB.sha256}</div>
            </div>
          )}
        </BrutalCard>
      </div>

      {comparison && sideA && sideB ? (
        <div className="space-y-4">
          {/* Verdict banner */}
          <BrutalCard
            className={`p-4 ${
              comparison.identical ? 'bg-[var(--mint)]/25' : 'bg-[var(--coral)]/15'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {comparison.identical ? (
                  <CheckCircle2 className="h-6 w-6 text-[var(--success)]" />
                ) : (
                  <AlertTriangle className="h-6 w-6 text-[var(--danger)]" />
                )}
                <div>
                  <div className="text-base font-black text-[var(--ink)]">
                    {comparison.identical ? 'Files are byte-for-byte identical' : 'Files differ'}
                  </div>
                  <div className="font-mono text-xs text-[var(--ink-2)]">
                    Byte match: {comparison.matchPct.toFixed(2)}% ({comparison.matchingBytes.toLocaleString()} /{' '}
                    {comparison.maxLen.toLocaleString()} bytes) · Size delta:{' '}
                    {sideB.file.size - sideA.file.size >= 0 ? '+' : ''}
                    {(sideB.file.size - sideA.file.size).toLocaleString()} B
                  </div>
                </div>
              </div>
              <span className="rounded border border-[var(--ink)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-bold">
                SHA-256 {sideA.sha256 === sideB.sha256 ? 'EQUAL' : 'DIFFERENT'}
              </span>
            </div>
          </BrutalCard>

          {/* Line-by-line Text Diff */}
          {comparison.bothText ? (
            <BrutalCard className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <div className="flex items-center gap-3">
                  <span className="mono-label text-[var(--ink-2)]">Line-by-Line Text Diff</span>
                  <span className="font-mono text-xs font-bold text-[var(--success)]">
                    +{comparison.addedLines} added
                  </span>
                  <span className="font-mono text-xs font-bold text-[var(--danger)]">
                    -{comparison.removedLines} removed
                  </span>
                </div>
                <BrutalToggle
                  label="Changed lines only"
                  checked={onlyChangedLines}
                  onChange={setOnlyChangedLines}
                />
              </div>
              {comparison.textDiffSkippedReason ? (
                <div className="p-4 text-xs text-[var(--ink-2)]">{comparison.textDiffSkippedReason}</div>
              ) : comparison.identical ? (
                <div className="p-4 text-xs font-semibold text-[var(--success)]">
                  No line differences — text contents are identical.
                </div>
              ) : (
                <div className="max-h-[420px] overflow-auto bg-[var(--field)] font-mono text-xs">
                  {visibleHunks.slice(0, 3000).map((hunk, idx) => (
                    <div
                      key={idx}
                      className={`grid grid-cols-[48px_48px_20px_1fr] border-b border-[var(--line-soft)]/50 px-2 py-0.5 ${
                        hunk.kind === 'added'
                          ? 'bg-[var(--mint)]/25 text-[var(--ink)]'
                          : hunk.kind === 'removed'
                          ? 'bg-[var(--coral)]/25 text-[var(--ink)]'
                          : 'text-[var(--ink-2)]'
                      }`}
                    >
                      <span className="select-none pr-2 text-right text-[10px] text-[var(--ink-3)]">
                        {hunk.lineNumberA ?? ''}
                      </span>
                      <span className="select-none pr-2 text-right text-[10px] text-[var(--ink-3)]">
                        {hunk.lineNumberB ?? ''}
                      </span>
                      <span className="select-none font-bold">
                        {hunk.kind === 'added' ? '+' : hunk.kind === 'removed' ? '-' : ' '}
                      </span>
                      <span className="whitespace-pre-wrap break-all">{hunk.text}</span>
                    </div>
                  ))}
                  {visibleHunks.length > 3000 ? (
                    <div className="p-3 text-center text-xs text-[var(--ink-3)]">
                      Showing first 3,000 diff lines ({visibleHunks.length.toLocaleString()} total).
                    </div>
                  ) : null}
                </div>
              )}
            </BrutalCard>
          ) : null}

          {/* First 50 Differing Byte Offsets */}
          {!comparison.identical ? (
            <BrutalCard className="overflow-hidden">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">
                  First {comparison.first50Diffs.length} Differing Byte Offsets (of{' '}
                  {comparison.totalDiffCount.toLocaleString()} total)
                </span>
              </div>
              <div className="max-h-[340px] overflow-auto">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 border-b border-[var(--line-mid)] bg-[var(--surface)] text-[10px] uppercase text-[var(--ink-3)]">
                    <tr>
                      <th className="px-3 py-2">Offset (Hex)</th>
                      <th className="px-3 py-2">Offset (Dec)</th>
                      <th className="px-3 py-2">File A Byte</th>
                      <th className="px-3 py-2">File B Byte</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line-soft)]">
                    {comparison.first50Diffs.map((d) => (
                      <tr key={d.offset} className="hover:bg-[var(--cat-tint)]">
                        <td className="px-3 py-1.5 font-bold">
                          0x{d.offset.toString(16).padStart(8, '0').toUpperCase()}
                        </td>
                        <td className="px-3 py-1.5 text-[var(--ink-2)]">{d.offset.toLocaleString()}</td>
                        <td className="px-3 py-1.5 text-[var(--danger)]">{formatByteCell(d.byteA)}</td>
                        <td className="px-3 py-1.5 text-[var(--success)]">{formatByteCell(d.byteB)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </BrutalCard>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

/* ============================================================================
 * 4. HEX VIEWER
 * ========================================================================== */

function parseHexPattern(input: string): Uint8Array | null {
  const cleaned = input.replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
  if (cleaned.length < 2 || cleaned.length % 2 !== 0) return null;
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export const HexViewerView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [pageSize, setPageSize] = useState(512);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageBytes, setPageBytes] = useState<Uint8Array>(() => new Uint8Array(0));
  const [selectedOffset, setSelectedOffset] = useState<number>(0);
  const [inspectorWindow, setInspectorWindow] = useState<Uint8Array>(() => new Uint8Array(0));

  const [jumpInput, setJumpInput] = useState('');
  const [searchMode, setSearchMode] = useState<'ascii' | 'hex'>('ascii');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searchPatternLen, setSearchPatternLen] = useState(0);
  const [searching, setSearching] = useState(false);

  const consumedInitialRef = useRef<File | null>(null);

  const loadFile = useCallback(
    (nextFile: File) => {
      setFile(nextFile);
      setPageIndex(0);
      setSelectedOffset(0);
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setSearchPatternLen(0);
      showToast(`Opened ${nextFile.name} (${formatBytes(nextFile.size)})`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      loadFile(initialFile);
    }
  }, [initialFile, loadFile, registerFile]);

  const totalPages = useMemo(() => {
    if (!file || file.size === 0) return 1;
    return Math.ceil(file.size / pageSize);
  }, [file, pageSize]);

  // Load current page slice on demand
  useEffect(() => {
    if (!file) {
      setPageBytes(new Uint8Array(0));
      return;
    }
    let cancelled = false;
    const start = pageIndex * pageSize;
    const end = Math.min(file.size, start + pageSize);
    void file
      .slice(start, end)
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) setPageBytes(new Uint8Array(buf));
      });
    return () => {
      cancelled = true;
    };
  }, [file, pageIndex, pageSize]);

  // Load 4 bytes around selectedOffset for the Byte Inspector (works even across page boundary!)
  useEffect(() => {
    if (!file || file.size === 0) {
      setInspectorWindow(new Uint8Array(0));
      return;
    }
    let cancelled = false;
    const clamped = Math.max(0, Math.min(selectedOffset, file.size - 1));
    const end = Math.min(file.size, clamped + 4);
    void file
      .slice(clamped, end)
      .arrayBuffer()
      .then((buf) => {
        if (!cancelled) setInspectorWindow(new Uint8Array(buf));
      });
    return () => {
      cancelled = true;
    };
  }, [file, selectedOffset]);

  useEffect(() => {
    if (!file) {
      onStatusChange?.('Drop any file to browse raw bytes in Hex & ASCII');
      return;
    }
    onStatusChange?.(
      `${file.name} · ${file.size.toLocaleString()} B · Offset 0x${selectedOffset.toString(16).padStart(8, '0').toUpperCase()} · Page ${pageIndex + 1}/${totalPages}`
    );
  }, [file, selectedOffset, pageIndex, totalPages, onStatusChange]);

  const pageStartOffset = pageIndex * pageSize;

  const rows = useMemo(() => {
    const out: Array<{ rowOffset: number; bytes: Uint8Array }> = [];
    for (let i = 0; i < pageBytes.length; i += 16) {
      out.push({
        rowOffset: pageStartOffset + i,
        bytes: pageBytes.subarray(i, Math.min(i + 16, pageBytes.length)),
      });
    }
    return out;
  }, [pageBytes, pageStartOffset]);

  const inspectorValues = useMemo(() => {
    if (inspectorWindow.length === 0) return null;
    const dv = new DataView(inspectorWindow.buffer, inspectorWindow.byteOffset, inspectorWindow.byteLength);
    const u8 = dv.getUint8(0);
    const i8 = dv.getInt8(0);
    const has16 = inspectorWindow.length >= 2;
    const has32 = inspectorWindow.length >= 4;
    return {
      u8,
      i8,
      u16le: has16 ? dv.getUint16(0, true) : null,
      u16be: has16 ? dv.getUint16(0, false) : null,
      i16le: has16 ? dv.getInt16(0, true) : null,
      i16be: has16 ? dv.getInt16(0, false) : null,
      u32le: has32 ? dv.getUint32(0, true) : null,
      u32be: has32 ? dv.getUint32(0, false) : null,
      i32le: has32 ? dv.getInt32(0, true) : null,
      i32be: has32 ? dv.getInt32(0, false) : null,
      bits: u8.toString(2).padStart(8, '0'),
      ascii: u8 >= 0x20 && u8 <= 0x7e ? String.fromCharCode(u8) : '(non-printable)',
    };
  }, [inspectorWindow]);

  const jumpToOffset = (offset: number) => {
    if (!file || file.size === 0) return;
    const clamped = Math.max(0, Math.min(offset, file.size - 1));
    setPageIndex(Math.floor(clamped / pageSize));
    setSelectedOffset(clamped);
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = jumpInput.trim();
    if (!raw) return;
    const parsed = raw.toLowerCase().startsWith('0x')
      ? parseInt(raw.slice(2), 16)
      : /^[0-9a-fA-F]+$/.test(raw)
      ? parseInt(raw, 16)
      : NaN;
    if (Number.isNaN(parsed) || parsed < 0) {
      showToast('Enter a valid hex offset (e.g. 1A0 or 0x1A0)');
      return;
    }
    jumpToOffset(parsed);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !searchQuery.trim()) return;

    let needle: Uint8Array;
    if (searchMode === 'hex') {
      const parsed = parseHexPattern(searchQuery);
      if (!parsed) {
        showToast('Enter an even number of hex digits (e.g. 89 50 4E 47)');
        return;
      }
      needle = parsed;
    } else {
      const text = searchCaseSensitive ? searchQuery : searchQuery.toLowerCase();
      needle = new TextEncoder().encode(text);
    }

    if (needle.length === 0) return;

    setSearching(true);
    try {
      const matches: number[] = [];
      const maxMatches = 500;
      const chunkSize = 1024 * 1024;
      const overlap = Math.max(0, needle.length - 1);

      for (let start = 0; start < file.size && matches.length < maxMatches; start += chunkSize) {
        const end = Math.min(file.size, start + chunkSize + overlap);
        const buf = await file.slice(start, end).arrayBuffer();
        const chunk = new Uint8Array(buf);
        const searchLimit = start + chunkSize >= file.size ? chunk.length - needle.length + 1 : Math.min(chunkSize, chunk.length - needle.length + 1);

        for (let i = 0; i < searchLimit; i += 1) {
          let ok = true;
          for (let j = 0; j < needle.length; j += 1) {
            let b = chunk[i + j];
            if (searchMode === 'ascii' && !searchCaseSensitive && b >= 65 && b <= 90) {
              b += 32;
            }
            if (b !== needle[j]) {
              ok = false;
              break;
            }
          }
          if (ok) {
            matches.push(start + i);
            if (matches.length >= maxMatches) break;
          }
        }
      }

      setSearchMatches(matches);
      setSearchPatternLen(needle.length);
      setActiveMatchIdx(0);
      if (matches.length > 0) {
        jumpToOffset(matches[0]);
        showToast(`Found ${matches.length}${matches.length >= maxMatches ? '+' : ''} match${matches.length === 1 ? '' : 'es'}`);
      } else {
        showToast('Pattern not found');
      }
    } finally {
      setSearching(false);
    }
  };

  const isMatchedByte = (absOffset: number): boolean => {
    if (searchPatternLen === 0 || searchMatches.length === 0) return false;
    for (const start of searchMatches) {
      if (absOffset >= start && absOffset < start + searchPatternLen) return true;
      if (start > absOffset) break;
    }
    return false;
  };

  if (!file) {
    return (
      <FileDropzone
        title="Drop any file to open in Hex Viewer"
        subtitle="Paginated 16-byte/row Hex + ASCII dump with offset jump, pattern search, and integer byte inspector"
        onFiles={(files) => {
          if (files[0]) loadFile(files[0]);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <BrutalCard className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-sm font-black text-[var(--ink)]">{file.name}</span>
            <span className="ml-2 font-mono text-xs text-[var(--ink-2)]">
              {file.size.toLocaleString()} bytes ({formatBytes(file.size)})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <BrutalSelect
              value={pageSize}
              onChange={(e) => {
                const nextSize = Number(e.target.value);
                setPageSize(nextSize);
                setPageIndex(Math.floor(selectedOffset / nextSize));
              }}
            >
              <option value={256}>256 B / page</option>
              <option value={512}>512 B / page</option>
              <option value={1024}>1024 B / page</option>
            </BrutalSelect>
            <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setFile(null)}>
              Open Another
            </BrutalButton>
          </div>
        </div>

        <div className="grid gap-3 border-t border-[var(--line-soft)] pt-3 lg:grid-cols-12 lg:items-end">
          {/* Jump to hex offset */}
          <form onSubmit={handleJumpSubmit} className="flex items-end gap-2 lg:col-span-4">
            <div className="flex-1">
              <BrutalInput
                label="Jump to hex offset"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="e.g. 0x1A0 or 100"
              />
            </div>
            <BrutalButton type="submit" size="sm">
              Go
            </BrutalButton>
          </form>

          {/* Search */}
          <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-2 lg:col-span-8">
            <div className="w-28">
              <BrutalSelect
                label="Search mode"
                value={searchMode}
                onChange={(e) => setSearchMode(e.target.value as 'ascii' | 'hex')}
              >
                <option value="ascii">ASCII</option>
                <option value="hex">Hex</option>
              </BrutalSelect>
            </div>
            <div className="min-w-[180px] flex-1">
              <BrutalInput
                label={searchMode === 'hex' ? 'Hex bytes (e.g. 89 50 4E 47)' : 'ASCII text'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={searchMode === 'hex' ? '50 4B 03 04' : 'Search text…'}
              />
            </div>
            {searchMode === 'ascii' ? (
              <div className="pb-1">
                <BrutalToggle label="Case" checked={searchCaseSensitive} onChange={setSearchCaseSensitive} />
              </div>
            ) : null}
            <BrutalButton type="submit" size="sm" variant="primary" disabled={searching}>
              <Search className="h-3.5 w-3.5" />
              <span>{searching ? 'Scanning…' : 'Find'}</span>
            </BrutalButton>
            {searchMatches.length > 0 ? (
              <div className="flex items-center gap-1 pb-0.5">
                <BrutalButton
                  type="button"
                  size="sm"
                  onClick={() => {
                    const next = (activeMatchIdx - 1 + searchMatches.length) % searchMatches.length;
                    setActiveMatchIdx(next);
                    jumpToOffset(searchMatches[next]);
                  }}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </BrutalButton>
                <span className="font-mono text-xs font-bold">
                  {activeMatchIdx + 1}/{searchMatches.length}
                </span>
                <BrutalButton
                  type="button"
                  size="sm"
                  onClick={() => {
                    const next = (activeMatchIdx + 1) % searchMatches.length;
                    setActiveMatchIdx(next);
                    jumpToOffset(searchMatches[next]);
                  }}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </BrutalButton>
              </div>
            ) : null}
          </form>
        </div>
      </BrutalCard>

      {/* Main Hex Grid + Byte Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <BrutalCard className="lg:col-span-8 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">
              Hex & ASCII View (Page {pageIndex + 1} / {totalPages})
            </span>
            <div className="flex items-center gap-1">
              <BrutalButton type="button" size="sm" disabled={pageIndex === 0} onClick={() => setPageIndex(0)}>
                First
              </BrutalButton>
              <BrutalButton
                type="button"
                size="sm"
                disabled={pageIndex === 0}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              >
                Prev
              </BrutalButton>
              <BrutalButton
                type="button"
                size="sm"
                disabled={pageIndex >= totalPages - 1}
                onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
              >
                Next
              </BrutalButton>
              <BrutalButton
                type="button"
                size="sm"
                disabled={pageIndex >= totalPages - 1}
                onClick={() => setPageIndex(totalPages - 1)}
              >
                Last
              </BrutalButton>
            </div>
          </div>

          <div className="overflow-x-auto bg-[var(--field)] p-3 font-mono text-xs">
            {rows.length === 0 ? (
              <div className="py-8 text-center text-[var(--ink-3)]">(empty file · 0 bytes)</div>
            ) : (
              <div className="min-w-[660px] space-y-0.5">
                <div className="mb-1 flex items-center gap-4 border-b border-[var(--line-mid)] pb-1 text-[10px] font-bold uppercase text-[var(--ink-3)]">
                  <span className="w-[74px] shrink-0">Offset</span>
                  <span className="flex-1">00 01 02 03 04 05 06 07 &nbsp;08 09 0A 0B 0C 0D 0E 0F</span>
                  <span className="w-[140px] shrink-0">ASCII</span>
                </div>
                {rows.map((row) => (
                  <div key={row.rowOffset} className="flex items-center gap-4 leading-6">
                    <span className="w-[74px] shrink-0 select-none text-[var(--ink-3)]">
                      {row.rowOffset.toString(16).padStart(8, '0').toUpperCase()}
                    </span>

                    <div className="flex flex-1 items-center gap-1">
                      {Array.from({ length: 16 }, (_, col) => {
                        const absOffset = row.rowOffset + col;
                        const hasByte = col < row.bytes.length;
                        const byteVal = hasByte ? row.bytes[col] : 0;
                        const isSelected = hasByte && absOffset === selectedOffset;
                        const isMatch = hasByte && isMatchedByte(absOffset);
                        return (
                          <React.Fragment key={col}>
                            {col === 8 ? <span className="w-2 shrink-0" /> : null}
                            {hasByte ? (
                              <button
                                type="button"
                                onClick={() => setSelectedOffset(absOffset)}
                                className={`w-[22px] rounded px-0.5 text-center transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-[var(--ink)] font-bold text-[var(--surface)]'
                                    : isMatch
                                    ? 'bg-[var(--yellow)] font-bold text-[#1c1b18]'
                                    : byteVal === 0
                                    ? 'text-[var(--ink-4)] hover:bg-[var(--cat-soft)]'
                                    : 'text-[var(--ink)] hover:bg-[var(--cat-soft)]'
                                }`}
                              >
                                {byteVal.toString(16).padStart(2, '0').toUpperCase()}
                              </button>
                            ) : (
                              <span className="w-[22px] text-center">&nbsp;</span>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    <div className="flex w-[140px] shrink-0 items-center border-l border-[var(--line-soft)] pl-2">
                      {Array.from({ length: 16 }, (_, col) => {
                        const absOffset = row.rowOffset + col;
                        if (col >= row.bytes.length) return null;
                        const b = row.bytes[col];
                        const ch = b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
                        const isSelected = absOffset === selectedOffset;
                        const isMatch = isMatchedByte(absOffset);
                        return (
                          <button
                            key={col}
                            type="button"
                            onClick={() => setSelectedOffset(absOffset)}
                            className={`w-[8px] text-center cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--ink)] font-bold text-[var(--surface)]'
                                : isMatch
                                ? 'bg-[var(--yellow)] font-bold text-[#1c1b18]'
                                : b >= 0x20 && b <= 0x7e
                                ? 'text-[var(--ink)]'
                                : 'text-[var(--ink-4)]'
                            }`}
                          >
                            {ch}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </BrutalCard>

        {/* Byte Inspector */}
        <BrutalCard className="lg:col-span-4 p-4 space-y-3">
          <div className="mono-label text-[var(--ink-2)]">Byte Inspector</div>
          {!inspectorValues ? (
            <div className="text-xs text-[var(--ink-3)]">Click any byte in the hex grid to decode integer representations.</div>
          ) : (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs">
              <dt className="text-[var(--ink-3)]">Offset</dt>
              <dd className="font-bold">
                0x{selectedOffset.toString(16).padStart(8, '0').toUpperCase()} ({selectedOffset})
              </dd>

              <dt className="text-[var(--ink-3)]">Hex / ASCII</dt>
              <dd className="font-bold">
                0x{inspectorValues.u8.toString(16).padStart(2, '0').toUpperCase()} · {inspectorValues.ascii}
              </dd>

              <dt className="text-[var(--ink-3)]">Binary Bits</dt>
              <dd className="font-bold">{inspectorValues.bits}</dd>

              <dt className="text-[var(--ink-3)]">uint8 / int8</dt>
              <dd>
                {inspectorValues.u8} / {inspectorValues.i8}
              </dd>

              <dt className="text-[var(--ink-3)]">uint16 (LE / BE)</dt>
              <dd>
                {inspectorValues.u16le !== null ? `${inspectorValues.u16le} / ${inspectorValues.u16be}` : 'EOF'}
              </dd>

              <dt className="text-[var(--ink-3)]">int16 (LE / BE)</dt>
              <dd>
                {inspectorValues.i16le !== null ? `${inspectorValues.i16le} / ${inspectorValues.i16be}` : 'EOF'}
              </dd>

              <dt className="text-[var(--ink-3)]">uint32 (LE / BE)</dt>
              <dd className="break-all">
                {inspectorValues.u32le !== null ? `${inspectorValues.u32le} / ${inspectorValues.u32be}` : 'EOF'}
              </dd>

              <dt className="text-[var(--ink-3)]">int32 (LE / BE)</dt>
              <dd className="break-all">
                {inspectorValues.i32le !== null ? `${inspectorValues.i32le} / ${inspectorValues.i32be}` : 'EOF'}
              </dd>
            </dl>
          )}
        </BrutalCard>
      </div>
    </div>
  );
};
