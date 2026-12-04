import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Download,
  File as FileIcon,
  FilePlus2,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalToggle,
  CopyButton,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { useApp } from '../../store/AppContext';
import { formatBytes } from '../../store/fileDetector';
import {
  collectDroppedFiles,
  detectMagicSignature,
  formatHexPreview,
  getFileExtension,
  getRelativePath,
  isLikelyUtf8Text,
  type FileWithPath,
} from './fileUtils';

interface ZipInternalData {
  uncompressedSize?: number;
  compressedSize?: number;
}

interface ZipEntryMeta {
  name: string;
  dir: boolean;
  date: Date;
  uncompressedSize: number;
  compressedSize: number | null;
  compressionPct: number | null;
  isNew?: boolean;
}

interface EntryPreview {
  name: string;
  kind: 'image' | 'text' | 'binary';
  size: number;
  mime: string;
  imageUrl?: string;
  imageDimensions?: { width: number; height: number } | null;
  textContent?: string;
  truncated?: boolean;
  lineCount?: number;
  wordCount?: number;
  hexPreview?: string;
  magicLabel?: string;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);

function guessImageMime(ext: string): string {
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'bmp':
      return 'image/bmp';
    case 'ico':
      return 'image/x-icon';
    case 'avif':
      return 'image/avif';
    default:
      return 'application/octet-stream';
  }
}

async function extractEntryList(zip: JSZip, newlyAddedSizes: Map<string, number>): Promise<ZipEntryMeta[]> {
  const list: ZipEntryMeta[] = [];
  const entries = Object.values(zip.files);

  for (const entry of entries) {
    const internal = (entry as unknown as { _data?: ZipInternalData })._data;
    let uncompressedSize = 0;
    let compressedSize: number | null = null;
    const isNew = newlyAddedSizes.has(entry.name);

    if (!entry.dir) {
      if (isNew) {
        uncompressedSize = newlyAddedSizes.get(entry.name) ?? 0;
        compressedSize = null;
      } else if (typeof internal?.uncompressedSize === 'number') {
        uncompressedSize = internal.uncompressedSize;
        compressedSize = typeof internal.compressedSize === 'number' ? internal.compressedSize : null;
      } else {
        const bytes = await entry.async('uint8array');
        uncompressedSize = bytes.byteLength;
      }
    }

    const compressionPct =
      !entry.dir && compressedSize !== null && uncompressedSize > 0
        ? ((1 - compressedSize / uncompressedSize) * 100)
        : null;

    list.push({
      name: entry.name,
      dir: entry.dir,
      date: entry.date,
      uncompressedSize,
      compressedSize,
      compressionPct,
      isNew,
    });
  }

  list.sort((a, b) => {
    if (a.dir !== b.dir) return a.dir ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return list;
}

export const ZipBrowserView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [zipInstance, setZipInstance] = useState<JSZip | null>(null);
  const [archiveName, setArchiveName] = useState<string>('archive.zip');
  const [entries, setEntries] = useState<ZipEntryMeta[]>([]);
  const [newSizes, setNewSizes] = useState<Map<string, number>>(() => new Map());
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [showFolders, setShowFolders] = useState(true);
  const [addFolderPrefix, setAddFolderPrefix] = useState('');
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [preview, setPreview] = useState<EntryPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [repackProgress, setRepackProgress] = useState<number | null>(null);
  const [compressionLevel, setCompressionLevel] = useState(6);

  const addInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  useEffect(() => () => revokePreviewUrl(), [revokePreviewUrl]);

  const loadZipFile = useCallback(
    async (file: File) => {
      setLoading(true);
      setError(null);
      revokePreviewUrl();
      setPreview(null);
      setSelectedName(null);
      try {
        const loaded = await JSZip.loadAsync(file);
        const emptyNew = new Map<string, number>();
        const list = await extractEntryList(loaded, emptyNew);
        setZipInstance(loaded);
        setArchiveName(file.name);
        setNewSizes(emptyNew);
        setEntries(list);
        setDirty(false);
        showToast(`Loaded ${file.name} (${list.filter((e) => !e.dir).length} files)`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to parse ZIP archive.');
      } finally {
        setLoading(false);
      }
    },
    [revokePreviewUrl, showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      void loadZipFile(initialFile);
    }
  }, [initialFile, loadZipFile, registerFile]);

  const handleStartEmpty = () => {
    revokePreviewUrl();
    setPreview(null);
    setSelectedName(null);
    setZipInstance(new JSZip());
    setArchiveName('new-archive.zip');
    setNewSizes(new Map());
    setEntries([]);
    setDirty(true);
    setError(null);
  };

  const totals = useMemo(() => {
    const fileEntries = entries.filter((e) => !e.dir);
    const folderCount = entries.filter((e) => e.dir).length;
    const totalUncompressed = fileEntries.reduce((acc, e) => acc + e.uncompressedSize, 0);
    const knownCompressed = fileEntries.reduce((acc, e) => acc + (e.compressedSize ?? e.uncompressedSize), 0);
    const ratio = totalUncompressed > 0 ? ((1 - knownCompressed / totalUncompressed) * 100) : 0;
    return { fileCount: fileEntries.length, folderCount, totalUncompressed, knownCompressed, ratio };
  }, [entries]);

  useEffect(() => {
    if (!zipInstance) {
      onStatusChange?.('Drop a .zip archive to browse, preview, edit, or repack');
      return;
    }
    onStatusChange?.(
      `${archiveName} · ${totals.fileCount} files · ${formatBytes(totals.totalUncompressed)}${dirty ? ' · modified' : ''}`
    );
  }, [zipInstance, archiveName, totals, dirty, onStatusChange]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (!showFolders && e.dir) return false;
      if (q && !e.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, query, showFolders]);

  const handleSelectEntry = useCallback(
    async (entryMeta: ZipEntryMeta) => {
      if (!zipInstance || entryMeta.dir) return;
      const obj = zipInstance.file(entryMeta.name);
      if (!obj) return;
      setSelectedName(entryMeta.name);
      setPreviewLoading(true);
      revokePreviewUrl();

      try {
        const bytes = await obj.async('uint8array');
        const ext = getFileExtension(entryMeta.name);
        const magic = detectMagicSignature(bytes.subarray(0, Math.min(bytes.length, 4096)), bytes.length > 4096);

        if (IMAGE_EXTS.has(ext) || magic.category === 'Image') {
          const mime = ext ? guessImageMime(ext) : magic.mime;
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const blob = new Blob([copy], { type: mime });
          const url = URL.createObjectURL(blob);
          previewUrlRef.current = url;
          setPreview({
            name: entryMeta.name,
            kind: 'image',
            size: bytes.byteLength,
            mime,
            imageUrl: url,
            imageDimensions: null,
          });
        } else if (isLikelyUtf8Text(bytes.subarray(0, Math.min(bytes.length, 65536)), bytes.length > 65536)) {
          const maxCharsBytes = 200 * 1024;
          const truncated = bytes.byteLength > maxCharsBytes;
          const slice = truncated ? bytes.subarray(0, maxCharsBytes) : bytes;
          const text = new TextDecoder('utf-8', { fatal: false }).decode(slice);
          const lineCount = text.length === 0 ? 0 : text.split(/\r\n|\r|\n/).length;
          const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
          setPreview({
            name: entryMeta.name,
            kind: 'text',
            size: bytes.byteLength,
            mime: magic.mime,
            textContent: text,
            truncated,
            lineCount,
            wordCount,
          });
        } else {
          setPreview({
            name: entryMeta.name,
            kind: 'binary',
            size: bytes.byteLength,
            mime: magic.mime,
            hexPreview: formatHexPreview(bytes, 512),
            magicLabel: `${magic.format}${magic.detail ? ` (${magic.detail})` : ''}`,
          });
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to preview entry');
      } finally {
        setPreviewLoading(false);
      }
    },
    [zipInstance, revokePreviewUrl, showToast]
  );

  const handleDownloadEntry = async (entryMeta: ZipEntryMeta) => {
    if (!zipInstance || entryMeta.dir) return;
    const obj = zipInstance.file(entryMeta.name);
    if (!obj) return;
    const blob = await obj.async('blob');
    const baseName = entryMeta.name.split('/').filter(Boolean).pop() ?? 'extracted-file';
    triggerBlobDownload(blob, baseName);
    showToast(`Extracted ${baseName}`);
  };

  const handleDeleteEntry = async (entryMeta: ZipEntryMeta) => {
    if (!zipInstance) return;
    zipInstance.remove(entryMeta.name);
    const nextNew = new Map(newSizes);
    if (entryMeta.dir) {
      for (const key of Array.from(nextNew.keys())) {
        if (key.startsWith(entryMeta.name)) nextNew.delete(key);
      }
    } else {
      nextNew.delete(entryMeta.name);
    }
    setNewSizes(nextNew);
    if (selectedName === entryMeta.name || (entryMeta.dir && selectedName?.startsWith(entryMeta.name))) {
      revokePreviewUrl();
      setPreview(null);
      setSelectedName(null);
    }
    const list = await extractEntryList(zipInstance, nextNew);
    setEntries(list);
    setDirty(true);
    showToast(`Removed ${entryMeta.name}`);
  };

  const handleAddFiles = async (files: FileList | File[]) => {
    if (!zipInstance) return;
    const arr = Array.from(files);
    if (!arr.length) return;
    const prefix = addFolderPrefix.trim().replace(/^\/+|\/+$/g, '');
    const nextNew = new Map(newSizes);

    for (const file of arr) {
      const rel = getRelativePath(file).replace(/^\/+/, '');
      const targetPath = prefix ? `${prefix}/${rel}` : rel;
      zipInstance.file(targetPath, file, { date: new Date(file.lastModified) });
      nextNew.set(targetPath, file.size);
    }

    setNewSizes(nextNew);
    const list = await extractEntryList(zipInstance, nextNew);
    setEntries(list);
    setDirty(true);
    showToast(`Added ${arr.length} file${arr.length === 1 ? '' : 's'} to archive`);
  };

  const handleRepackDownload = async () => {
    if (!zipInstance) return;
    setRepackProgress(0);
    try {
      const blob = await zipInstance.generateAsync(
        {
          type: 'blob',
          compression: 'DEFLATE',
          compressionOptions: { level: compressionLevel },
        },
        (meta) => setRepackProgress(Math.round(meta.percent))
      );
      const outName = archiveName.toLowerCase().endsWith('.zip')
        ? dirty
          ? archiveName.replace(/\.zip$/i, '-updated.zip')
          : archiveName
        : `${archiveName}.zip`;
      triggerBlobDownload(blob, outName);
      showToast(`Saved ${outName} (${formatBytes(blob.size)})`);
    } finally {
      setRepackProgress(null);
    }
  };

  if (!zipInstance) {
    return (
      <div className="space-y-4">
        <FileDropzone
          accept=".zip,application/zip,application/x-zip-compressed"
          title="Drop a .zip archive to inspect & edit"
          subtitle="Browse entries, preview text & images, extract files, or add/remove entries locally"
          onFiles={(files) => {
            if (files[0]) void loadZipFile(files[0]);
          }}
        />
        {loading ? (
          <BrutalCard className="p-4 text-sm font-bold text-[var(--ink-2)]">
            Reading ZIP central directory…
          </BrutalCard>
        ) : null}
        {error ? (
          <BrutalCard className="border-[var(--danger)] p-4 text-sm font-bold text-[var(--danger)]">
            {error}
          </BrutalCard>
        ) : null}
        <div className="flex justify-center">
          <BrutalButton type="button" variant="ghost" size="sm" onClick={handleStartEmpty}>
            <FilePlus2 className="h-4 w-4" />
            <span>Or start with an empty archive</span>
          </BrutalButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top archive summary bar */}
      <BrutalCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-soft)]">
              <Archive className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-black text-[var(--ink)]">{archiveName}</span>
                {dirty ? (
                  <span className="rounded border border-[var(--ink)] bg-[var(--yellow)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1c1b18]">
                    MODIFIED
                  </span>
                ) : null}
              </div>
              <div className="mt-0.5 font-mono text-xs text-[var(--ink-2)]">
                {totals.fileCount} files · {totals.folderCount} folders · {formatBytes(totals.totalUncompressed)} uncompressed ·{' '}
                {formatBytes(totals.knownCompressed)} compressed ({totals.ratio.toFixed(1)}% saved)
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={addInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void handleAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <BrutalButton type="button" size="sm" onClick={() => addInputRef.current?.click()}>
              <Plus className="h-3.5 w-3.5" />
              <span>Add Files</span>
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              variant="primary"
              disabled={repackProgress !== null || entries.length === 0}
              onClick={handleRepackDownload}
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {repackProgress !== null ? `Packing ${repackProgress}%` : dirty ? 'Repack & Download .zip' : 'Download .zip'}
              </span>
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                revokePreviewUrl();
                setZipInstance(null);
                setEntries([]);
                setPreview(null);
                setSelectedName(null);
              }}
            >
              Open Another
            </BrutalButton>
          </div>
        </div>

        {/* Filter & Add options */}
        <div className="mt-3 grid gap-3 border-t border-[var(--line-soft)] pt-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--ink-3)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter entries by path or filename…"
                className="brutal-input w-full pl-8"
              />
            </div>
          </div>
          <div className="sm:col-span-3">
            <BrutalInput
              label="Target folder for added files"
              value={addFolderPrefix}
              onChange={(e) => setAddFolderPrefix(e.target.value)}
              placeholder="e.g. assets/images"
            />
          </div>
          <div className="sm:col-span-2">
            <BrutalSelect
              label="Repack level"
              value={compressionLevel}
              onChange={(e) => setCompressionLevel(Number(e.target.value))}
            >
              {[1, 3, 6, 9].map((lvl) => (
                <option key={lvl} value={lvl}>
                  DEFLATE {lvl}
                </option>
              ))}
            </BrutalSelect>
          </div>
          <div className="sm:col-span-2 flex items-center pb-1">
            <BrutalToggle label="Folders" checked={showFolders} onChange={setShowFolders} />
          </div>
        </div>
      </BrutalCard>

      {/* Main split browser + preview */}
      <div className="grid gap-4 lg:grid-cols-12">
        <BrutalCard className="lg:col-span-7 overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">
              Archive Entries ({filteredEntries.length})
            </span>
            <span className="font-mono text-[11px] text-[var(--ink-3)]">Click any file to preview</span>
          </div>
          <div className="max-h-[480px] overflow-auto">
            {filteredEntries.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--ink-3)]">
                {entries.length === 0
                  ? 'Archive is empty. Click "Add Files" above to insert files.'
                  : 'No entries match your filter.'}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-[var(--line-mid)] bg-[var(--surface)] font-mono text-[10px] uppercase text-[var(--ink-3)]">
                  <tr>
                    <th className="px-3 py-2">Path</th>
                    <th className="px-2 py-2 text-right">Size</th>
                    <th className="px-2 py-2 text-right">Packed</th>
                    <th className="px-2 py-2 text-right">Saved</th>
                    <th className="px-2 py-2 text-right">Modified</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {filteredEntries.map((entry) => {
                    const isSelected = selectedName === entry.name;
                    const ext = getFileExtension(entry.name);
                    const isImg = !entry.dir && IMAGE_EXTS.has(ext);
                    return (
                      <tr
                        key={entry.name}
                        onClick={() => {
                          if (!entry.dir) void handleSelectEntry(entry);
                        }}
                        className={`transition-colors ${
                          entry.dir ? 'bg-[var(--surface-2)]/40' : 'cursor-pointer hover:bg-[var(--cat-tint)]'
                        } ${isSelected ? 'bg-[var(--cat-soft)] font-semibold' : ''}`}
                      >
                        <td className="max-w-[240px] truncate px-3 py-2 font-mono text-[11px]" title={entry.name}>
                          <span className="inline-flex items-center gap-1.5">
                            {entry.dir ? (
                              <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--ink-2)]" />
                            ) : isImg ? (
                              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                            ) : (
                              <FileIcon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)]" />
                            )}
                            <span className="truncate">{entry.name}</span>
                            {entry.isNew ? (
                              <span className="rounded bg-[var(--mint)] px-1 text-[9px] font-bold text-[#1c1b18]">
                                NEW
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[11px]">
                          {entry.dir ? '—' : formatBytes(entry.uncompressedSize)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[11px] text-[var(--ink-2)]">
                          {entry.dir
                            ? '—'
                            : entry.compressedSize !== null
                            ? formatBytes(entry.compressedSize)
                            : 'pending'}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[11px] text-[var(--ink-2)]">
                          {entry.compressionPct !== null ? `${entry.compressionPct.toFixed(0)}%` : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[10px] text-[var(--ink-3)]">
                          {entry.date.toLocaleDateString()}
                        </td>
                        <td
                          className="whitespace-nowrap px-3 py-2 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {!entry.dir ? (
                              <button
                                type="button"
                                title="Extract & download file"
                                onClick={() => void handleDownloadEntry(entry)}
                                className="rounded border border-transparent p-1 hover:border-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              title="Delete entry"
                              onClick={() => void handleDeleteEntry(entry)}
                              className="rounded border border-transparent p-1 text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--surface)] cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </BrutalCard>

        {/* Preview Panel */}
        <BrutalCard className="lg:col-span-5 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">Entry Preview</span>
            {preview ? (
              <div className="flex items-center gap-1.5">
                {preview.kind === 'text' && preview.textContent !== undefined ? (
                  <CopyButton text={preview.textContent} />
                ) : null}
                <BrutalButton
                  type="button"
                  size="sm"
                  onClick={() => {
                    const match = entries.find((e) => e.name === preview.name);
                    if (match) void handleDownloadEntry(match);
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Extract</span>
                </BrutalButton>
              </div>
            ) : null}
          </div>

          <div className="flex-1 p-4">
            {previewLoading ? (
              <div className="py-12 text-center text-xs font-bold text-[var(--ink-3)]">Decompressing entry…</div>
            ) : !preview ? (
              <div className="py-12 text-center text-xs text-[var(--ink-3)]">
                Select any file from the archive list to inspect its text, image, or binary header.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
                  <div className="truncate font-mono text-xs font-bold text-[var(--ink)]" title={preview.name}>
                    {preview.name}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-[var(--ink-2)]">
                    <span>{formatBytes(preview.size)} ({preview.size.toLocaleString()} B)</span>
                    <span>{preview.mime}</span>
                    {preview.kind === 'text' ? (
                      <span>
                        {preview.lineCount} lines · {preview.wordCount} words
                      </span>
                    ) : null}
                    {preview.kind === 'image' && preview.imageDimensions ? (
                      <span>
                        {preview.imageDimensions.width} × {preview.imageDimensions.height} px
                      </span>
                    ) : null}
                  </div>
                </div>

                {preview.kind === 'image' && preview.imageUrl ? (
                  <div className="checker-bg flex max-h-[340px] items-center justify-center overflow-auto rounded-[var(--r)] border border-[var(--line-mid)] p-3">
                    <img
                      src={preview.imageUrl}
                      alt={preview.name}
                      className="max-h-[300px] max-w-full object-contain"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setPreview((prev) =>
                          prev && prev.name === preview.name
                            ? { ...prev, imageDimensions: { width: img.naturalWidth, height: img.naturalHeight } }
                            : prev
                        );
                      }}
                    />
                  </div>
                ) : preview.kind === 'text' ? (
                  <div className="space-y-2">
                    {preview.truncated ? (
                      <div className="rounded border border-[var(--warning)] bg-[var(--yellow)]/20 px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]">
                        Showing first 200 KB of text preview. Extract to view the complete file.
                      </div>
                    ) : null}
                    <pre className="max-h-[340px] overflow-auto rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs leading-relaxed text-[var(--ink)]">
                      <code>{preview.textContent || '(empty file)'}</code>
                    </pre>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--ink-2)]">
                      Detected type: <span className="font-mono text-[var(--ink)]">{preview.magicLabel}</span>
                    </div>
                    <pre className="max-h-[320px] overflow-auto rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ink)]">
                      <code>{preview.hexPreview || '(empty)'}</code>
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </BrutalCard>
      </div>
    </div>
  );
};

export const ZipCreateView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [items, setItems] = useState<FileWithPath[]>([]);
  const [archiveName, setArchiveName] = useState('archive.zip');
  const [compression, setCompression] = useState<'DEFLATE' | 'STORE'>('DEFLATE');
  const [level, setLevel] = useState(6);
  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentFile, setCurrentFile] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ blob: Blob; filename: string; rawSize: number } | null>(null);

  const folderInputRef = useRef<HTMLInputElement>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const appendFiles = useCallback(
    (incoming: FileWithPath[]) => {
      if (!incoming.length) return;
      setItems((prev) => {
        const byPath = new Map(prev.map((item) => [item.path, item]));
        for (const item of incoming) {
          byPath.set(item.path, item);
        }
        return Array.from(byPath.values());
      });
      setLastResult(null);
      showToast(`Added ${incoming.length} file${incoming.length === 1 ? '' : 's'}`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      appendFiles([{ file: initialFile, path: getRelativePath(initialFile) }]);
    }
  }, [initialFile, appendFiles, registerFile]);

  const totalRawSize = useMemo(() => items.reduce((acc, item) => acc + item.file.size, 0), [items]);

  useEffect(() => {
    if (items.length === 0) {
      onStatusChange?.('Drop files or pick a folder to create a .zip archive');
    } else {
      onStatusChange?.(
        `${items.length} file${items.length === 1 ? '' : 's'} queued · ${formatBytes(totalRawSize)} · ${compression}${
          compression === 'DEFLATE' ? ` L${level}` : ''
        }`
      );
    }
  }, [items.length, totalRawSize, compression, level, onStatusChange]);

  const handleBuildZip = async () => {
    if (!items.length) return;
    setBuilding(true);
    setProgress(0);
    setCurrentFile(null);
    try {
      const zip = new JSZip();
      for (const item of items) {
        zip.file(item.path.replace(/^\/+/, ''), item.file, {
          date: new Date(item.file.lastModified),
        });
      }
      const blob = await zip.generateAsync(
        {
          type: 'blob',
          compression,
          compressionOptions: compression === 'DEFLATE' ? { level } : undefined,
        },
        (meta) => {
          setProgress(Math.round(meta.percent));
          setCurrentFile(meta.currentFile);
        }
      );
      const rawName = archiveName.trim() || 'archive';
      const outName = rawName.toLowerCase().endsWith('.zip') ? rawName : `${rawName}.zip`;
      setLastResult({ blob, filename: outName, rawSize: totalRawSize });
      triggerBlobDownload(blob, outName);
      showToast(`Created ${outName} (${formatBytes(blob.size)})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ZIP creation failed');
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Dropzone + folder picker */}
      <div
        onDrop={(e) => {
          if (e.dataTransfer.items?.length) {
            e.preventDefault();
            e.stopPropagation();
            void collectDroppedFiles(e.dataTransfer).then((collected) => {
              if (collected.length) {
                collected.slice(0, 5).forEach((c) => void registerFile(c.file));
                appendFiles(collected);
              }
            });
          }
        }}
      >
        <FileDropzone
          multiple
          compact={items.length > 0}
          title="Drop files or folders to pack into a .zip"
          subtitle="Drag multiple files, or use the folder picker below to keep directory structure"
          onFiles={(files) => appendFiles(files.map((f) => ({ file: f, path: getRelativePath(f) })))}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={folderInputRef}
            type="file"
            multiple
            className="hidden"
            {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
            onChange={(e) => {
              if (e.target.files?.length) {
                const list = Array.from(e.target.files).map((f) => ({ file: f, path: getRelativePath(f) }));
                appendFiles(list);
                e.target.value = '';
              }
            }}
          />
          <BrutalButton type="button" size="sm" onClick={() => folderInputRef.current?.click()}>
            <FolderOpen className="h-4 w-4" />
            <span>Add Folder</span>
          </BrutalButton>
          {items.length > 0 ? (
            <BrutalButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setItems([]);
                setLastResult(null);
              }}
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Queue</span>
            </BrutalButton>
          ) : null}
        </div>
        {items.length > 0 ? (
          <div className="font-mono text-xs font-bold text-[var(--ink-2)]">
            {items.length} file{items.length === 1 ? '' : 's'} · {formatBytes(totalRawSize)} total
          </div>
        ) : null}
      </div>

      {items.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Options & Generate */}
          <BrutalCard className="lg:col-span-4 space-y-4 p-4">
            <div className="mono-label text-[var(--ink-2)]">Archive Settings</div>
            <BrutalInput
              label="Output filename"
              value={archiveName}
              onChange={(e) => setArchiveName(e.target.value)}
              placeholder="archive.zip"
            />
            <BrutalSelect
              label="Compression method"
              value={compression}
              onChange={(e) => setCompression(e.target.value as 'DEFLATE' | 'STORE')}
            >
              <option value="DEFLATE">DEFLATE (Compressed)</option>
              <option value="STORE">STORE (No compression · Fastest)</option>
            </BrutalSelect>
            {compression === 'DEFLATE' ? (
              <BrutalSlider
                label="Compression level"
                value={level}
                min={1}
                max={9}
                defaultValue={6}
                onChange={setLevel}
              />
            ) : null}

            <BrutalButton
              type="button"
              variant="primary"
              className="w-full"
              disabled={building || items.length === 0}
              onClick={handleBuildZip}
            >
              <Upload className="h-4 w-4" />
              <span>{building ? `Compressing… ${progress}%` : 'Create & Download .zip'}</span>
            </BrutalButton>

            {building ? (
              <div className="space-y-1.5">
                <div className="h-3 w-full overflow-hidden rounded-[var(--r-sm)] border border-[var(--ink)] bg-[var(--surface-2)]">
                  <div
                    className="h-full bg-[var(--cat)] transition-all duration-100"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="truncate font-mono text-[11px] text-[var(--ink-3)]">
                  {progress}% {currentFile ? `· ${currentFile}` : ''}
                </div>
              </div>
            ) : null}

            {lastResult && !building ? (
              <div className="space-y-2 rounded-[var(--r)] border border-[var(--ink)] bg-[var(--cat-tint)] p-3">
                <div className="text-xs font-extrabold text-[var(--ink)]">Archive ready: {lastResult.filename}</div>
                <div className="font-mono text-[11px] text-[var(--ink-2)]">
                  Output: {formatBytes(lastResult.blob.size)} (from {formatBytes(lastResult.rawSize)},{' '}
                  {lastResult.rawSize > 0
                    ? `${((1 - lastResult.blob.size / lastResult.rawSize) * 100).toFixed(1)}% saved`
                    : '0%'}
                  )
                </div>
                <BrutalButton
                  type="button"
                  size="sm"
                  className="w-full"
                  onClick={() => triggerBlobDownload(lastResult.blob, lastResult.filename)}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Again</span>
                </BrutalButton>
              </div>
            ) : null}
          </BrutalCard>

          {/* File Queue */}
          <BrutalCard className="lg:col-span-8 overflow-hidden">
            <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">Files to Pack ({items.length})</span>
              <span className="font-mono text-[11px] text-[var(--ink-3)]">{formatBytes(totalRawSize)}</span>
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-[var(--line-mid)] bg-[var(--surface)] font-mono text-[10px] uppercase text-[var(--ink-3)]">
                  <tr>
                    <th className="px-3 py-2">Archive Path</th>
                    <th className="px-3 py-2 text-right">Size</th>
                    <th className="px-3 py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {items.map((item) => (
                    <tr key={item.path} className="hover:bg-[var(--cat-tint)]">
                      <td className="max-w-[360px] truncate px-3 py-2 font-mono text-[11px]" title={item.path}>
                        {item.path}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px]">
                        {formatBytes(item.file.size)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setItems((prev) => prev.filter((p) => p.path !== item.path));
                            setLastResult(null);
                          }}
                          className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface-2)] cursor-pointer"
                          title="Remove file"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BrutalCard>
        </div>
      ) : null}
    </div>
  );
};
