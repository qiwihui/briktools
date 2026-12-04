import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CopyCheck,
  Download,
  File as FileIcon,
  Folder,
  FolderOpen,
  Trash2,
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
  applyCaseTransform,
  buildFolderTree,
  collectDroppedFiles,
  digestHex,
  getFileExtension,
  getRelativePath,
  renderAsciiTree,
  splitStemAndExt,
  type CaseTransform,
  type FileWithPath,
  type FolderTreeNode,
} from './fileUtils';

/* ============================================================================
 * 1. FILE SIZE ANALYZER
 * ========================================================================== */

interface SizeBucket {
  label: string;
  min: number;
  max: number;
  count: number;
  bytes: number;
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export const FileSizeAnalyzerView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [items, setItems] = useState<FileWithPath[]>([]);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const appendItems = useCallback(
    (incoming: FileWithPath[]) => {
      if (!incoming.length) return;
      setItems((prev) => {
        const map = new Map(prev.map((i) => [`${i.path}::${i.file.size}`, i]));
        for (const item of incoming) {
          map.set(`${item.path}::${item.file.size}`, item);
        }
        return Array.from(map.values());
      });
      showToast(`Loaded ${incoming.length} file${incoming.length === 1 ? '' : 's'}`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      appendItems([{ file: initialFile, path: getRelativePath(initialFile) }]);
    }
  }, [initialFile, appendItems, registerFile]);

  const analysis = useMemo(() => {
    const totalBytes = items.reduce((acc, i) => acc + i.file.size, 0);
    const count = items.length;
    const sorted = [...items].sort((a, b) => b.file.size - a.file.size);
    const avgBytes = count > 0 ? totalBytes / count : 0;
    const medianBytes =
      count === 0
        ? 0
        : count % 2 === 1
        ? sorted[Math.floor(count / 2)].file.size
        : (sorted[count / 2 - 1].file.size + sorted[count / 2].file.size) / 2;

    const extMap = new Map<string, { ext: string; count: number; bytes: number }>();
    for (const item of items) {
      const ext = getFileExtension(item.path) || '(no ext)';
      const entry = extMap.get(ext) ?? { ext, count: 0, bytes: 0 };
      entry.count += 1;
      entry.bytes += item.file.size;
      extMap.set(ext, entry);
    }
    const extensions = Array.from(extMap.values()).sort((a, b) => b.bytes - a.bytes || b.count - a.count);

    const buckets: SizeBucket[] = [
      { label: '< 1 KB', min: 0, max: 1024, count: 0, bytes: 0 },
      { label: '1 KB – 100 KB', min: 1024, max: 100 * 1024, count: 0, bytes: 0 },
      { label: '100 KB – 1 MB', min: 100 * 1024, max: 1024 * 1024, count: 0, bytes: 0 },
      { label: '1 MB – 10 MB', min: 1024 * 1024, max: 10 * 1024 * 1024, count: 0, bytes: 0 },
      { label: '10 MB – 100 MB', min: 10 * 1024 * 1024, max: 100 * 1024 * 1024, count: 0, bytes: 0 },
      { label: '> 100 MB', min: 100 * 1024 * 1024, max: Infinity, count: 0, bytes: 0 },
    ];
    for (const item of items) {
      const sz = item.file.size;
      const b = buckets.find((bucket) => sz >= bucket.min && sz < bucket.max);
      if (b) {
        b.count += 1;
        b.bytes += sz;
      }
    }

    return {
      totalBytes,
      count,
      avgBytes,
      medianBytes,
      largest: sorted[0] ?? null,
      leaderboard: sorted.slice(0, 30),
      extensions,
      buckets,
    };
  }, [items]);

  useEffect(() => {
    if (items.length === 0) {
      onStatusChange?.('Drop files or pick a folder to analyze size distribution and extensions');
    } else {
      onStatusChange?.(
        `${analysis.count} files · ${formatBytes(analysis.totalBytes)} total · ${analysis.extensions.length} file types`
      );
    }
  }, [items.length, analysis.count, analysis.totalBytes, analysis.extensions.length, onStatusChange]);

  const exportJson = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      fileCount: analysis.count,
      totalBytes: analysis.totalBytes,
      totalFormatted: formatBytes(analysis.totalBytes),
      averageBytes: Math.round(analysis.avgBytes),
      medianBytes: Math.round(analysis.medianBytes),
      extensionBreakdown: analysis.extensions.map((e) => ({
        extension: e.ext,
        count: e.count,
        bytes: e.bytes,
        sharePct: analysis.totalBytes > 0 ? Number(((e.bytes / analysis.totalBytes) * 100).toFixed(2)) : 0,
      })),
      sizeBuckets: analysis.buckets.map((b) => ({
        bucket: b.label,
        count: b.count,
        bytes: b.bytes,
      })),
      files: items.map((i) => ({
        path: i.path,
        extension: getFileExtension(i.path) || null,
        bytes: i.file.size,
        lastModified: new Date(i.file.lastModified).toISOString(),
      })),
    };
    triggerBlobDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      'file-size-report.json'
    );
    showToast('Exported JSON report');
  };

  const exportCsv = () => {
    const header = 'path,extension,bytes,formatted_size,share_pct,last_modified\n';
    const rows = [...items]
      .sort((a, b) => b.file.size - a.file.size)
      .map((i) => {
        const ext = getFileExtension(i.path) || '';
        const pct = analysis.totalBytes > 0 ? ((i.file.size / analysis.totalBytes) * 100).toFixed(2) : '0';
        return [
          escapeCsvCell(i.path),
          escapeCsvCell(ext),
          String(i.file.size),
          escapeCsvCell(formatBytes(i.file.size)),
          pct,
          new Date(i.file.lastModified).toISOString(),
        ].join(',');
      });
    triggerBlobDownload(new Blob([header + rows.join('\n')], { type: 'text/csv;charset=utf-8' }), 'file-size-report.csv');
    showToast('Exported CSV report');
  };

  const maxBucketCount = Math.max(1, ...analysis.buckets.map((b) => b.count));

  return (
    <div className="space-y-4">
      <div
        onDrop={(e) => {
          if (e.dataTransfer.items?.length) {
            e.preventDefault();
            e.stopPropagation();
            void collectDroppedFiles(e.dataTransfer).then((collected) => {
              if (collected.length) {
                collected.slice(0, 5).forEach((c) => void registerFile(c.file));
                appendItems(collected);
              }
            });
          }
        }}
      >
        <FileDropzone
          multiple
          compact={items.length > 0}
          title="Drop files or a folder to analyze sizes"
          subtitle="Instant breakdown by extension, size buckets, and largest files — zero uploads"
          onFiles={(files) => appendItems(files.map((f) => ({ file: f, path: getRelativePath(f) })))}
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
                appendItems(Array.from(e.target.files).map((f) => ({ file: f, path: getRelativePath(f) })));
                e.target.value = '';
              }
            }}
          />
          <BrutalButton type="button" size="sm" onClick={() => folderInputRef.current?.click()}>
            <FolderOpen className="h-4 w-4" />
            <span>Analyze Folder</span>
          </BrutalButton>
          {items.length > 0 ? (
            <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setItems([])}>
              <Trash2 className="h-4 w-4" />
              <span>Clear</span>
            </BrutalButton>
          ) : null}
        </div>

        {items.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <BrutalButton type="button" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </BrutalButton>
            <BrutalButton type="button" size="sm" variant="primary" onClick={exportJson}>
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </BrutalButton>
          </div>
        ) : null}
      </div>

      {items.length > 0 ? (
        <>
          {/* KPIs */}
          <div className="grid gap-3 sm:grid-cols-4">
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Total Size</div>
              <div className="mt-1 text-xl font-black">{formatBytes(analysis.totalBytes)}</div>
              <div className="font-mono text-[10px] text-[var(--ink-3)]">
                {analysis.totalBytes.toLocaleString()} bytes
              </div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Files</div>
              <div className="mt-1 text-xl font-black">{analysis.count.toLocaleString()}</div>
              <div className="font-mono text-[10px] text-[var(--ink-3)]">
                {analysis.extensions.length} distinct extensions
              </div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Avg / Median</div>
              <div className="mt-1 text-xl font-black">{formatBytes(Math.round(analysis.avgBytes))}</div>
              <div className="font-mono text-[10px] text-[var(--ink-3)]">
                Median: {formatBytes(Math.round(analysis.medianBytes))}
              </div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Largest File</div>
              <div className="mt-1 text-xl font-black">
                {analysis.largest ? formatBytes(analysis.largest.file.size) : '—'}
              </div>
              <div className="truncate font-mono text-[10px] text-[var(--ink-3)]" title={analysis.largest?.path}>
                {analysis.largest?.path ?? '—'}
              </div>
            </BrutalCard>
          </div>

          {/* Extension breakdown + Size buckets */}
          <div className="grid gap-4 lg:grid-cols-12">
            <BrutalCard className="lg:col-span-7 overflow-hidden">
              <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Extension Breakdown</span>
              </div>
              <div className="max-h-[340px] overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 border-b border-[var(--line-mid)] bg-[var(--surface)] font-mono text-[10px] uppercase text-[var(--ink-3)]">
                    <tr>
                      <th className="px-3 py-2">Ext</th>
                      <th className="px-2 py-2 text-right">Files</th>
                      <th className="px-2 py-2 text-right">Size</th>
                      <th className="px-3 py-2 w-40">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line-soft)]">
                    {analysis.extensions.map((ext) => {
                      const pct = analysis.totalBytes > 0 ? (ext.bytes / analysis.totalBytes) * 100 : 0;
                      return (
                        <tr key={ext.ext} className="hover:bg-[var(--cat-tint)]">
                          <td className="px-3 py-2 font-mono font-bold">
                            {ext.ext === '(no ext)' ? ext.ext : `.${ext.ext}`}
                          </td>
                          <td className="px-2 py-2 text-right font-mono">{ext.count}</td>
                          <td className="px-2 py-2 text-right font-mono">{formatBytes(ext.bytes)}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <div className="h-2.5 flex-1 overflow-hidden rounded-sm border border-[var(--ink)] bg-[var(--surface-2)]">
                                <div className="h-full bg-[var(--cat)]" style={{ width: `${Math.max(2, pct)}%` }} />
                              </div>
                              <span className="w-11 text-right font-mono text-[10px]">{pct.toFixed(1)}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </BrutalCard>

            <BrutalCard className="lg:col-span-5 p-4 space-y-3">
              <div className="mono-label text-[var(--ink-2)]">Size Distribution Buckets</div>
              <div className="space-y-2.5">
                {analysis.buckets.map((b) => {
                  const pctCount = (b.count / maxBucketCount) * 100;
                  return (
                    <div key={b.label} className="space-y-1">
                      <div className="flex items-center justify-between font-mono text-xs">
                        <span className="font-bold">{b.label}</span>
                        <span className="text-[var(--ink-2)]">
                          {b.count} files · {formatBytes(b.bytes)}
                        </span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-[var(--r-sm)] border border-[var(--ink)] bg-[var(--surface-2)]">
                        <div
                          className="h-full bg-[var(--cat)] transition-all"
                          style={{ width: b.count > 0 ? `${Math.max(3, pctCount)}%` : '0%' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </BrutalCard>
          </div>

          {/* Largest Files Leaderboard */}
          <BrutalCard className="overflow-hidden">
            <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">
                Largest Files Leaderboard (Top {analysis.leaderboard.length})
              </span>
            </div>
            <div className="max-h-[320px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-[var(--line-mid)] bg-[var(--surface)] font-mono text-[10px] uppercase text-[var(--ink-3)]">
                  <tr>
                    <th className="px-3 py-2 w-10">#</th>
                    <th className="px-3 py-2">Path</th>
                    <th className="px-3 py-2 text-right">Size</th>
                    <th className="px-3 py-2 text-right">% Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {analysis.leaderboard.map((item, idx) => {
                    const pct = analysis.totalBytes > 0 ? (item.file.size / analysis.totalBytes) * 100 : 0;
                    return (
                      <tr key={`${item.path}-${idx}`} className="hover:bg-[var(--cat-tint)]">
                        <td className="px-3 py-1.5 font-mono text-[var(--ink-3)]">{idx + 1}</td>
                        <td className="max-w-[420px] truncate px-3 py-1.5 font-mono text-[11px]" title={item.path}>
                          {item.path}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right font-mono font-bold">
                          {formatBytes(item.file.size)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-right font-mono text-[var(--ink-2)]">
                          {pct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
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
 * 2. BATCH RENAME
 * ========================================================================== */

export const BatchRenameView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [files, setFiles] = useState<File[]>([]);
  const [findStr, setFindStr] = useState('');
  const [replaceStr, setReplaceStr] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [caseInsensitive, setCaseInsensitive] = useState(true);
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [caseTransform, setCaseTransform] = useState<CaseTransform>('keep');
  const [seqStart, setSeqStart] = useState(1);
  const [seqPad, setSeqPad] = useState(3);
  const [appendSeqIfUnused, setAppendSeqIfUnused] = useState(false);
  const [preserveExt, setPreserveExt] = useState(true);
  const [packingZip, setPackingZip] = useState<number | null>(null);

  const consumedInitialRef = useRef<File | null>(null);

  const addFiles = useCallback(
    (incoming: File[]) => {
      if (!incoming.length) return;
      setFiles((prev) => [...prev, ...incoming]);
      showToast(`Added ${incoming.length} file${incoming.length === 1 ? '' : 's'}`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      addFiles([initialFile]);
    }
  }, [initialFile, addFiles, registerFile]);

  const compiledRegex = useMemo(() => {
    if (!useRegex || !findStr) return { regex: null as RegExp | null, error: null as string | null };
    try {
      const flags = caseInsensitive ? 'gi' : 'g';
      return { regex: new RegExp(findStr, flags), error: null };
    } catch (err) {
      return { regex: null, error: err instanceof Error ? err.message : 'Invalid regular expression' };
    }
  }, [useRegex, findStr, caseInsensitive]);

  const previews = useMemo(() => {
    const rawTargets = files.map((file, index) => {
      const seqNum = String(seqStart + index).padStart(seqPad, '0');
      const expandSeq = (s: string) => s.replace(/\{n\}/g, seqNum);
      const { stem, ext } = splitStemAndExt(file.name);
      let nextStem = preserveExt ? stem : file.name;

      // 1. Find & Replace
      if (findStr) {
        const rep = expandSeq(replaceStr);
        if (useRegex) {
          if (compiledRegex.regex) {
            nextStem = nextStem.replace(compiledRegex.regex, rep);
          }
        } else if (caseInsensitive) {
          const escaped = findStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          nextStem = nextStem.replace(new RegExp(escaped, 'gi'), rep);
        } else {
          nextStem = nextStem.split(findStr).join(rep);
        }
      }

      // 2. Case transform
      nextStem = applyCaseTransform(nextStem, caseTransform);

      // 3. Prefix & Suffix (with {n} expansion)
      const expandedPrefix = expandSeq(prefix);
      const expandedSuffix = expandSeq(suffix);
      nextStem = `${expandedPrefix}${nextStem}${expandedSuffix}`;

      // 4. Optional auto-sequence if {n} wasn't used explicitly
      const usedToken = prefix.includes('{n}') || suffix.includes('{n}') || replaceStr.includes('{n}');
      if (appendSeqIfUnused && !usedToken) {
        nextStem = `${nextStem}_${seqNum}`;
      }

      const finalExt = preserveExt ? ext : '';
      const newName = `${nextStem}${finalExt}`.trim() || file.name;
      return { file, originalName: file.name, newName };
    });

    const nameCounts = new Map<string, number>();
    for (const r of rawTargets) {
      nameCounts.set(r.newName, (nameCounts.get(r.newName) ?? 0) + 1);
    }

    return rawTargets.map((r) => ({
      ...r,
      changed: r.originalName !== r.newName,
      collision: (nameCounts.get(r.newName) ?? 0) > 1,
    }));
  }, [
    files,
    findStr,
    replaceStr,
    useRegex,
    caseInsensitive,
    compiledRegex.regex,
    caseTransform,
    prefix,
    suffix,
    seqStart,
    seqPad,
    appendSeqIfUnused,
    preserveExt,
  ]);

  const collisionCount = useMemo(() => previews.filter((p) => p.collision).length, [previews]);
  const changedCount = useMemo(() => previews.filter((p) => p.changed).length, [previews]);

  useEffect(() => {
    if (files.length === 0) {
      onStatusChange?.('Drop multiple files to preview and download batch renames');
    } else {
      onStatusChange?.(
        `${files.length} files · ${changedCount} renamed${collisionCount > 0 ? ` · ${collisionCount} collisions` : ''}`
      );
    }
  }, [files.length, changedCount, collisionCount, onStatusChange]);

  const handleDownloadAllZip = async () => {
    if (!previews.length) return;
    setPackingZip(0);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();
      for (const item of previews) {
        let targetName = item.newName;
        if (usedNames.has(targetName)) {
          const n = usedNames.get(targetName)! + 1;
          usedNames.set(targetName, n);
          const { stem, ext } = splitStemAndExt(targetName);
          targetName = `${stem}-${n}${ext}`;
        } else {
          usedNames.set(targetName, 1);
        }
        zip.file(targetName, item.file, { date: new Date(item.file.lastModified) });
      }
      const blob = await zip.generateAsync(
        { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
        (meta) => setPackingZip(Math.round(meta.percent))
      );
      triggerBlobDownload(blob, 'renamed-files.zip');
      showToast(`Downloaded renamed-files.zip (${previews.length} files)`);
    } finally {
      setPackingZip(null);
    }
  };

  return (
    <div className="space-y-4">
      <FileDropzone
        multiple
        compact={files.length > 0}
        title="Drop files to batch rename"
        subtitle="Apply regex find/replace, prefixes, suffixes, case transforms, and {n} sequential numbering"
        onFiles={addFiles}
      />

      {files.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Rules Panel */}
          <BrutalCard className="lg:col-span-5 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="mono-label text-[var(--ink-2)]">Rename Rules</span>
              <BrutalButton
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFindStr('');
                  setReplaceStr('');
                  setPrefix('');
                  setSuffix('');
                  setCaseTransform('keep');
                  setSeqStart(1);
                  setSeqPad(3);
                  setAppendSeqIfUnused(false);
                }}
              >
                Reset Rules
              </BrutalButton>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <BrutalInput
                label="Find"
                value={findStr}
                onChange={(e) => setFindStr(e.target.value)}
                placeholder={useRegex ? 'e.g. ^IMG_(\\d+)' : 'e.g. copy'}
              />
              <BrutalInput
                label="Replace with"
                value={replaceStr}
                onChange={(e) => setReplaceStr(e.target.value)}
                placeholder="Supports {n}"
              />
            </div>

            {compiledRegex.error ? (
              <div className="rounded border border-[var(--danger)] bg-[var(--coral)]/20 px-2.5 py-1 font-mono text-[11px] text-[var(--danger)]">
                Regex error: {compiledRegex.error}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-4">
              <BrutalToggle label="Regex" checked={useRegex} onChange={setUseRegex} />
              <BrutalToggle label="Ignore case" checked={caseInsensitive} onChange={setCaseInsensitive} />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <BrutalInput
                label="Prefix (supports {n})"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="e.g. photo-{n}-"
              />
              <BrutalInput
                label="Suffix (supports {n})"
                value={suffix}
                onChange={(e) => setSuffix(e.target.value)}
                placeholder="e.g. -final"
              />
            </div>

            <BrutalSelect
              label="Case Transform"
              value={caseTransform}
              onChange={(e) => setCaseTransform(e.target.value as CaseTransform)}
            >
              <option value="keep">Keep original case</option>
              <option value="lower">lowercase</option>
              <option value="upper">UPPERCASE</option>
              <option value="title">Title Case</option>
              <option value="kebab">kebab-case</option>
              <option value="snake">snake_case</option>
            </BrutalSelect>

            <div className="grid gap-3 rounded-[var(--r)] border border-[var(--line-mid)] bg-[var(--field)] p-3 sm:grid-cols-2">
              <BrutalInput
                label="Sequence start {n}"
                type="number"
                value={seqStart}
                onChange={(e) => setSeqStart(Number(e.target.value) || 0)}
              />
              <BrutalSlider
                label="Zero-pad digits"
                value={seqPad}
                min={1}
                max={6}
                defaultValue={3}
                onChange={setSeqPad}
              />
              <div className="sm:col-span-2 space-y-2">
                <BrutalToggle
                  label="Auto-append _{n} when {n} not in prefix/suffix"
                  checked={appendSeqIfUnused}
                  onChange={setAppendSeqIfUnused}
                />
                <BrutalToggle
                  label="Preserve file extension"
                  checked={preserveExt}
                  onChange={setPreserveExt}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <BrutalButton
                type="button"
                variant="primary"
                className="flex-1"
                disabled={packingZip !== null}
                onClick={handleDownloadAllZip}
              >
                <Archive className="h-4 w-4" />
                <span>
                  {packingZip !== null ? `Packing ${packingZip}%` : `Download All as ZIP (${previews.length})`}
                </span>
              </BrutalButton>
              <BrutalButton type="button" variant="ghost" onClick={() => setFiles([])}>
                Clear
              </BrutalButton>
            </div>
          </BrutalCard>

          {/* Before -> After Table */}
          <BrutalCard className="lg:col-span-7 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
              <span className="mono-label text-[var(--ink-2)]">
                Live Preview ({changedCount}/{previews.length} changed)
              </span>
              {collisionCount > 0 ? (
                <span className="inline-flex items-center gap-1 rounded border border-[var(--ink)] bg-[var(--danger)] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  <AlertTriangle className="h-3 w-3" />
                  {collisionCount} duplicate target name{collisionCount === 1 ? '' : 's'}
                </span>
              ) : null}
            </div>
            <div className="max-h-[520px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-[var(--line-mid)] bg-[var(--surface)] font-mono text-[10px] uppercase text-[var(--ink-3)]">
                  <tr>
                    <th className="px-3 py-2">Before</th>
                    <th className="px-1 py-2 w-5"></th>
                    <th className="px-3 py-2">After</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {previews.map((row, idx) => (
                    <tr
                      key={`${row.originalName}-${idx}`}
                      className={row.collision ? 'bg-[var(--coral)]/20' : 'hover:bg-[var(--cat-tint)]'}
                    >
                      <td className="max-w-[180px] truncate px-3 py-2 font-mono text-[11px] text-[var(--ink-2)]" title={row.originalName}>
                        {row.originalName}
                      </td>
                      <td className="px-1 py-2 text-[var(--ink-3)]">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </td>
                      <td
                        className={`max-w-[210px] truncate px-3 py-2 font-mono text-[11px] ${
                          row.collision
                            ? 'font-bold text-[var(--danger)]'
                            : row.changed
                            ? 'font-bold text-[var(--ink)]'
                            : 'text-[var(--ink-3)]'
                        }`}
                        title={row.newName}
                      >
                        {row.newName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title={`Download ${row.newName}`}
                            onClick={() => {
                              triggerBlobDownload(row.file, row.newName);
                              showToast(`Saved ${row.newName}`);
                            }}
                            className="rounded border border-transparent p-1 hover:border-[var(--ink)] hover:bg-[var(--surface)] cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Remove file"
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded border border-transparent p-1 text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--surface)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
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

/* ============================================================================
 * 3. DUPLICATE FILES
 * ========================================================================== */

interface DuplicateGroup {
  hash: string;
  size: number;
  items: FileWithPath[];
}

export const DuplicateFilesView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [items, setItems] = useState<FileWithPath[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<string | null>(null);
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [uniqueItems, setUniqueItems] = useState<FileWithPath[]>([]);
  const [keepIndexByHash, setKeepIndexByHash] = useState<Record<string, number>>({});
  const [packingZip, setPackingZip] = useState<number | null>(null);

  const folderInputRef = useRef<HTMLInputElement>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const runDedupeScan = useCallback(
    async (allItems: FileWithPath[]) => {
      if (allItems.length === 0) {
        setGroups([]);
        setUniqueItems([]);
        return;
      }
      setScanning(true);
      setScanProgress('Grouping files by byte size…');

      try {
        const bySize = new Map<number, FileWithPath[]>();
        for (const item of allItems) {
          const list = bySize.get(item.file.size) ?? [];
          list.push(item);
          bySize.set(item.file.size, list);
        }

        const singles: FileWithPath[] = [];
        const candidates: FileWithPath[] = [];
        for (const list of bySize.values()) {
          if (list.length === 1) singles.push(list[0]);
          else candidates.push(...list);
        }

        const byHash = new Map<string, DuplicateGroup>();
        for (let i = 0; i < candidates.length; i += 1) {
          const item = candidates[i];
          setScanProgress(`Hashing candidate ${i + 1} / ${candidates.length} (${item.file.name})…`);
          const buf = await item.file.arrayBuffer();
          const hash = await digestHex(buf, 'SHA-256');
          const key = `${item.file.size}:${hash}`;
          const grp = byHash.get(key) ?? { hash, size: item.file.size, items: [] };
          grp.items.push(item);
          byHash.set(key, grp);
        }

        const dupGroups: DuplicateGroup[] = [];
        const resolvedSingles = [...singles];
        for (const grp of byHash.values()) {
          if (grp.items.length > 1) {
            dupGroups.push(grp);
          } else {
            resolvedSingles.push(grp.items[0]);
          }
        }

        dupGroups.sort((a, b) => b.size * (b.items.length - 1) - a.size * (a.items.length - 1));
        setGroups(dupGroups);
        setUniqueItems(resolvedSingles);
        setKeepIndexByHash({});
        showToast(
          dupGroups.length > 0
            ? `Found ${dupGroups.length} duplicate group${dupGroups.length === 1 ? '' : 's'}`
            : 'No duplicate files found'
        );
      } finally {
        setScanning(false);
        setScanProgress(null);
      }
    },
    [showToast]
  );

  const addAndScan = useCallback(
    (incoming: FileWithPath[]) => {
      if (!incoming.length) return;
      setItems((prev) => {
        const merged = [...prev, ...incoming];
        void runDedupeScan(merged);
        return merged;
      });
    },
    [runDedupeScan]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      addAndScan([{ file: initialFile, path: getRelativePath(initialFile) }]);
    }
  }, [initialFile, addAndScan, registerFile]);

  const stats = useMemo(() => {
    const totalSize = items.reduce((acc, i) => acc + i.file.size, 0);
    let redundantCopies = 0;
    let wastedBytes = 0;
    for (const g of groups) {
      redundantCopies += g.items.length - 1;
      wastedBytes += g.size * (g.items.length - 1);
    }
    return { totalFiles: items.length, totalSize, redundantCopies, wastedBytes };
  }, [items, groups]);

  useEffect(() => {
    if (items.length === 0) {
      onStatusChange?.('Drop files or pick a folder to find SHA-256 duplicates');
    } else if (scanning) {
      onStatusChange?.(scanProgress ?? 'Scanning for duplicates…');
    } else {
      onStatusChange?.(
        `${stats.totalFiles} scanned · ${groups.length} duplicate groups · ${formatBytes(stats.wastedBytes)} wasted`
      );
    }
  }, [items.length, scanning, scanProgress, stats, groups.length, onStatusChange]);

  const handleExportDeduplicatedZip = async () => {
    if (items.length === 0) return;
    setPackingZip(0);
    try {
      const zip = new JSZip();
      const keptList: FileWithPath[] = [...uniqueItems];
      for (const g of groups) {
        const keepIdx = keepIndexByHash[g.hash] ?? 0;
        keptList.push(g.items[keepIdx] ?? g.items[0]);
      }

      const usedPaths = new Map<string, number>();
      for (const item of keptList) {
        let p = item.path.replace(/^\/+/, '');
        if (usedPaths.has(p)) {
          const n = usedPaths.get(p)! + 1;
          usedPaths.set(p, n);
          const { stem, ext } = splitStemAndExt(p);
          p = `${stem}-${n}${ext}`;
        } else {
          usedPaths.set(p, 1);
        }
        zip.file(p, item.file, { date: new Date(item.file.lastModified) });
      }

      const blob = await zip.generateAsync(
        { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
        (meta) => setPackingZip(Math.round(meta.percent))
      );
      triggerBlobDownload(blob, 'deduplicated-files.zip');
      showToast(`Exported ${keptList.length} unique files to deduplicated-files.zip`);
    } finally {
      setPackingZip(null);
    }
  };

  const handleExportReport = () => {
    const report = {
      scannedFiles: stats.totalFiles,
      totalBytes: stats.totalSize,
      duplicateGroupCount: groups.length,
      redundantCopies: stats.redundantCopies,
      wastedBytes: stats.wastedBytes,
      groups: groups.map((g) => ({
        sha256: g.hash,
        sizeBytes: g.size,
        wastedBytes: g.size * (g.items.length - 1),
        keptPath: (g.items[keepIndexByHash[g.hash] ?? 0] ?? g.items[0]).path,
        copies: g.items.map((i) => ({
          path: i.path,
          lastModified: new Date(i.file.lastModified).toISOString(),
        })),
      })),
    };
    triggerBlobDownload(
      new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
      'duplicate-files-report.json'
    );
    showToast('Exported duplicate report JSON');
  };

  return (
    <div className="space-y-4">
      <div
        onDrop={(e) => {
          if (e.dataTransfer.items?.length) {
            e.preventDefault();
            e.stopPropagation();
            void collectDroppedFiles(e.dataTransfer).then((collected) => {
              if (collected.length) {
                collected.slice(0, 5).forEach((c) => void registerFile(c.file));
                addAndScan(collected);
              }
            });
          }
        }}
      >
        <FileDropzone
          multiple
          compact={items.length > 0}
          title="Drop files or folders to detect duplicates"
          subtitle="Groups by byte size first, then verifies exact SHA-256 hashes locally"
          onFiles={(files) => addAndScan(files.map((f) => ({ file: f, path: getRelativePath(f) })))}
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
                addAndScan(Array.from(e.target.files).map((f) => ({ file: f, path: getRelativePath(f) })));
                e.target.value = '';
              }
            }}
          />
          <BrutalButton type="button" size="sm" onClick={() => folderInputRef.current?.click()}>
            <FolderOpen className="h-4 w-4" />
            <span>Scan Folder</span>
          </BrutalButton>
          {items.length > 0 ? (
            <BrutalButton
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setItems([]);
                setGroups([]);
                setUniqueItems([]);
              }}
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear</span>
            </BrutalButton>
          ) : null}
        </div>

        {items.length > 0 && !scanning ? (
          <div className="flex flex-wrap items-center gap-2">
            <BrutalButton type="button" size="sm" onClick={handleExportReport}>
              <Download className="h-3.5 w-3.5" />
              <span>JSON Report</span>
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              variant="primary"
              disabled={packingZip !== null}
              onClick={handleExportDeduplicatedZip}
            >
              <Archive className="h-3.5 w-3.5" />
              <span>
                {packingZip !== null ? `Packing ${packingZip}%` : 'Export Deduplicated ZIP'}
              </span>
            </BrutalButton>
          </div>
        ) : null}
      </div>

      {scanning ? (
        <BrutalCard className="p-4 text-xs font-bold text-[var(--ink-2)]">{scanProgress}</BrutalCard>
      ) : null}

      {items.length > 0 && !scanning ? (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Files Scanned</div>
              <div className="mt-1 text-xl font-black">{stats.totalFiles}</div>
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{formatBytes(stats.totalSize)} total</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Duplicate Groups</div>
              <div className="mt-1 text-xl font-black">{groups.length}</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--danger)]">Redundant Copies</div>
              <div className="mt-1 text-xl font-black text-[var(--danger)]">{stats.redundantCopies}</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--warning)]">Wasted Space</div>
              <div className="mt-1 text-xl font-black text-[var(--warning)]">{formatBytes(stats.wastedBytes)}</div>
              <div className="font-mono text-[10px] text-[var(--ink-3)]">
                {stats.totalSize > 0 ? `${((stats.wastedBytes / stats.totalSize) * 100).toFixed(1)}% of total` : '0%'}
              </div>
            </BrutalCard>
          </div>

          {groups.length === 0 ? (
            <BrutalCard className="flex items-center gap-3 bg-[var(--mint)]/20 p-4">
              <CheckCircle2 className="h-5 w-5 text-[var(--success)]" />
              <div className="text-sm font-bold">
                All {stats.totalFiles} files are unique by SHA-256 hash. Zero duplicates found.
              </div>
            </BrutalCard>
          ) : (
            <div className="space-y-3">
              {groups.map((grp, gIdx) => {
                const keepIdx = keepIndexByHash[grp.hash] ?? 0;
                const wasted = grp.size * (grp.items.length - 1);
                return (
                  <BrutalCard key={grp.hash} className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <CopyCheck className="h-4 w-4" />
                        <span className="font-bold text-xs">
                          Group #{gIdx + 1} · {grp.items.length} identical copies
                        </span>
                        <span className="font-mono text-[11px] text-[var(--ink-2)]">
                          {formatBytes(grp.size)} each · {formatBytes(wasted)} wasted
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-[var(--ink-3)]" title={grp.hash}>
                        SHA-256: {grp.hash.slice(0, 16)}…
                      </span>
                    </div>
                    <div className="divide-y divide-[var(--line-soft)]">
                      {grp.items.map((item, idx) => {
                        const isKept = idx === keepIdx;
                        return (
                          <div
                            key={`${item.path}-${idx}`}
                            className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
                              isKept ? 'bg-[var(--mint)]/15' : ''
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-mono text-[11px] font-bold" title={item.path}>
                                {item.path}
                              </div>
                              <div className="font-mono text-[10px] text-[var(--ink-3)]">
                                Modified {new Date(item.file.lastModified).toLocaleString()}
                              </div>
                            </div>
                            <BrutalButton
                              type="button"
                              size="sm"
                              variant={isKept ? 'accent' : 'default'}
                              onClick={() => setKeepIndexByHash((prev) => ({ ...prev, [grp.hash]: idx }))}
                            >
                              {isKept ? 'Keeping in ZIP' : 'Keep this copy'}
                            </BrutalButton>
                          </div>
                        );
                      })}
                    </div>
                  </BrutalCard>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};

/* ============================================================================
 * 4. FOLDER INSPECTOR
 * ========================================================================== */

const FolderBranchRow: React.FC<{
  node: FolderTreeNode;
  rootSize: number;
  depth: number;
  expanded: Set<string>;
  toggleExpand: (path: string) => void;
}> = ({ node, rootSize, depth, expanded, toggleExpand }) => {
  const isOpen = expanded.has(node.path);
  const pct = rootSize > 0 ? (node.totalSize / rootSize) * 100 : 0;

  return (
    <div>
      {depth > 0 ? (
        <button
          type="button"
          onClick={() => toggleExpand(node.path)}
          className="flex w-full items-center justify-between gap-2 border-b border-[var(--line-soft)] px-3 py-1.5 text-left text-xs hover:bg-[var(--cat-tint)] cursor-pointer"
          style={{ paddingLeft: `${depth * 16 + 12}px` }}
        >
          <span className="flex min-w-0 items-center gap-1.5 font-mono font-bold">
            {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
            <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--ink-2)]" />
            <span className="truncate">{node.name}/</span>
            <span className="font-normal text-[10px] text-[var(--ink-3)]">({node.fileCount} files)</span>
          </span>
          <span className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
            <span className="hidden sm:inline-block w-20 h-2 overflow-hidden rounded-sm border border-[var(--ink)] bg-[var(--surface-2)]">
              <span className="block h-full bg-[var(--cat)]" style={{ width: `${Math.max(2, pct)}%` }} />
            </span>
            <span className="w-16 text-right font-bold">{formatBytes(node.totalSize)}</span>
          </span>
        </button>
      ) : null}

      {(depth === 0 || isOpen) ? (
        <div>
          {node.folders.map((sub) => (
            <FolderBranchRow
              key={sub.path}
              node={sub}
              rootSize={rootSize}
              depth={depth + 1}
              expanded={expanded}
              toggleExpand={toggleExpand}
            />
          ))}
          {node.files.map((item) => {
            const base = item.path.split('/').pop() ?? item.path;
            return (
              <div
                key={item.path}
                className="flex items-center justify-between gap-2 border-b border-[var(--line-soft)]/60 py-1 pr-3 text-xs text-[var(--ink-2)]"
                style={{ paddingLeft: `${(depth + 1) * 16 + 12}px` }}
              >
                <span className="flex min-w-0 items-center gap-1.5 font-mono text-[11px]">
                  <FileIcon className="h-3 w-3 shrink-0 text-[var(--ink-3)]" />
                  <span className="truncate" title={item.path}>
                    {base}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[11px]">{formatBytes(item.file.size)}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

function serializeTreeJson(node: FolderTreeNode): unknown {
  return {
    name: node.name,
    path: node.path || '/',
    totalSize: node.totalSize,
    fileCount: node.fileCount,
    folders: node.folders.map(serializeTreeJson),
    files: node.files.map((f) => ({
      name: f.path.split('/').pop() ?? f.path,
      path: f.path,
      size: f.file.size,
    })),
  };
}

export const FolderInspectorView: React.FC<{
  initialFile?: File | null;
  onStatusChange?: (status: string) => void;
}> = ({ initialFile, onStatusChange }) => {
  const { showToast, registerFile } = useApp();
  const [items, setItems] = useState<FileWithPath[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const folderInputRef = useRef<HTMLInputElement>(null);
  const consumedInitialRef = useRef<File | null>(null);

  const loadItems = useCallback(
    (incoming: FileWithPath[], replace = false) => {
      if (!incoming.length) return;
      setItems((prev) => {
        const next = replace ? incoming : [...prev, ...incoming];
        const tree = buildFolderTree(next);
        const initialOpen = new Set<string>();
        for (const f of tree.folders) initialOpen.add(f.path);
        setExpanded(initialOpen);
        return next;
      });
      showToast(`Loaded ${incoming.length} file${incoming.length === 1 ? '' : 's'}`);
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void registerFile(initialFile);
      loadItems([{ file: initialFile, path: getRelativePath(initialFile) }]);
    }
  }, [initialFile, loadItems, registerFile]);

  const tree = useMemo(() => buildFolderTree(items), [items]);

  const extSummary = useMemo(() => {
    const map = new Map<string, { ext: string; count: number; size: number }>();
    for (const item of items) {
      const ext = getFileExtension(item.path) || '(none)';
      const cur = map.get(ext) ?? { ext, count: 0, size: 0 };
      cur.count += 1;
      cur.size += item.file.size;
      map.set(ext, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.size - a.size);
  }, [items]);

  const largestFiles = useMemo(() => [...items].sort((a, b) => b.file.size - a.file.size).slice(0, 15), [items]);
  const asciiTree = useMemo(() => (items.length > 0 ? renderAsciiTree(tree) : ''), [items.length, tree]);

  useEffect(() => {
    if (items.length === 0) {
      onStatusChange?.('Pick a directory or drop folders/files to inspect hierarchy and sizes');
    } else {
      onStatusChange?.(
        `${tree.fileCount} files across ${tree.folderCount} folders · ${formatBytes(tree.totalSize)}`
      );
    }
  }, [items.length, tree.fileCount, tree.folderCount, tree.totalSize, onStatusChange]);

  const toggleExpand = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const expandAll = () => {
    const all = new Set<string>();
    const walk = (n: FolderTreeNode) => {
      if (n.path) all.add(n.path);
      n.folders.forEach(walk);
    };
    walk(tree);
    setExpanded(all);
  };

  return (
    <div className="space-y-4">
      <div
        onDrop={(e) => {
          if (e.dataTransfer.items?.length) {
            e.preventDefault();
            e.stopPropagation();
            void collectDroppedFiles(e.dataTransfer).then((collected) => {
              if (collected.length) {
                collected.slice(0, 5).forEach((c) => void registerFile(c.file));
                loadItems(collected, false);
              }
            });
          }
        }}
      >
        <FileDropzone
          multiple
          compact={items.length > 0}
          title="Drop a folder or files to inspect directory tree"
          subtitle="Use 'Choose Folder' below or drag a directory straight onto this dropzone"
          onFiles={(files) => loadItems(files.map((f) => ({ file: f, path: getRelativePath(f) })), false)}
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
                loadItems(
                  Array.from(e.target.files).map((f) => ({ file: f, path: getRelativePath(f) })),
                  true
                );
                e.target.value = '';
              }
            }}
          />
          <BrutalButton type="button" size="sm" variant="primary" onClick={() => folderInputRef.current?.click()}>
            <FolderOpen className="h-4 w-4" />
            <span>Choose Folder</span>
          </BrutalButton>
          {items.length > 0 ? (
            <BrutalButton type="button" size="sm" variant="ghost" onClick={() => setItems([])}>
              <Trash2 className="h-4 w-4" />
              <span>Clear</span>
            </BrutalButton>
          ) : null}
        </div>

        {items.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={asciiTree} label="Copy Tree" />
            <BrutalButton
              type="button"
              size="sm"
              onClick={() =>
                triggerBlobDownload(
                  new Blob([asciiTree], { type: 'text/plain;charset=utf-8' }),
                  'folder-tree.txt'
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export TXT</span>
            </BrutalButton>
            <BrutalButton
              type="button"
              size="sm"
              onClick={() =>
                triggerBlobDownload(
                  new Blob([JSON.stringify(serializeTreeJson(tree), null, 2)], { type: 'application/json' }),
                  'folder-tree.json'
                )
              }
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </BrutalButton>
          </div>
        ) : null}
      </div>

      {items.length > 0 ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Total Size</div>
              <div className="mt-1 text-xl font-black">{formatBytes(tree.totalSize)}</div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Files / Subfolders</div>
              <div className="mt-1 text-xl font-black">
                {tree.fileCount} / {tree.folderCount}
              </div>
            </BrutalCard>
            <BrutalCard className="p-3">
              <div className="mono-label text-[10px] text-[var(--ink-3)]">Unique Extensions</div>
              <div className="mt-1 text-xl font-black">{extSummary.length}</div>
            </BrutalCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Collapsible Folder Tree */}
            <BrutalCard className="lg:col-span-7 overflow-hidden">
              <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                <span className="mono-label text-[var(--ink-2)]">Hierarchical Folder Tree</span>
                <div className="flex items-center gap-1.5">
                  <BrutalButton type="button" size="sm" onClick={expandAll}>
                    Expand All
                  </BrutalButton>
                  <BrutalButton type="button" size="sm" onClick={() => setExpanded(new Set())}>
                    Collapse
                  </BrutalButton>
                </div>
              </div>
              <div className="max-h-[480px] overflow-auto">
                <FolderBranchRow
                  node={tree}
                  rootSize={tree.totalSize}
                  depth={0}
                  expanded={expanded}
                  toggleExpand={toggleExpand}
                />
              </div>
            </BrutalCard>

            {/* Right column: Extensions + Largest Files */}
            <div className="lg:col-span-5 space-y-4">
              <BrutalCard className="overflow-hidden">
                <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                  <span className="mono-label text-[var(--ink-2)]">Extensions ({extSummary.length})</span>
                </div>
                <div className="max-h-[210px] overflow-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <tbody className="divide-y divide-[var(--line-soft)]">
                      {extSummary.map((e) => (
                        <tr key={e.ext}>
                          <td className="px-3 py-1.5 font-mono font-bold">
                            {e.ext === '(none)' ? e.ext : `.${e.ext}`}
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono text-[var(--ink-2)]">{e.count} files</td>
                          <td className="px-3 py-1.5 text-right font-mono">{formatBytes(e.size)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </BrutalCard>

              <BrutalCard className="overflow-hidden">
                <div className="border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
                  <span className="mono-label text-[var(--ink-2)]">Largest Files</span>
                </div>
                <div className="max-h-[220px] overflow-auto divide-y divide-[var(--line-soft)]">
                  {largestFiles.map((item, idx) => (
                    <div key={`${item.path}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                      <span className="truncate font-mono text-[11px]" title={item.path}>
                        {item.path}
                      </span>
                      <span className="shrink-0 font-mono font-bold">{formatBytes(item.file.size)}</span>
                    </div>
                  ))}
                </div>
              </BrutalCard>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
