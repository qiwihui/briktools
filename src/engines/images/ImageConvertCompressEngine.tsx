import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  ArrowRight,
  Download,
  Eye,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalToggle,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import { fmtUi, useEngineUi } from '../../i18n/engineUi';
import { useApp } from '../../store/AppContext';
import type { ToolEngineProps } from '../../types/tool';
import {
  canvasToBlob,
  extensionForMime,
  formatBytes,
  loadImageFromBlob,
  stripExtension,
} from './imageUtils';

type OutputMime = 'image/jpeg' | 'image/png' | 'image/webp';
type ResizeMode = 'original' | 'max-dim' | 'exact' | 'percent';

interface QueueItem {
  id: string;
  file: File;
  origWidth: number;
  origHeight: number;
  origUrl: string;
  outBlob: Blob | null;
  outUrl: string | null;
  outWidth: number;
  outHeight: number;
  processing: boolean;
  error?: string;
}

function getPresetDefaults(mode: string): {
  mime: OutputMime;
  quality: number;
  resizeMode: ResizeMode;
  maxDim: number;
} {
  if (mode.endsWith('-to-png')) {
    return { mime: 'image/png', quality: 92, resizeMode: 'original', maxDim: 1920 };
  }
  if (mode.endsWith('-to-jpg')) {
    return { mime: 'image/jpeg', quality: 86, resizeMode: 'original', maxDim: 1920 };
  }
  if (mode.endsWith('-to-webp')) {
    return { mime: 'image/webp', quality: 84, resizeMode: 'original', maxDim: 1920 };
  }
  if (mode.includes('resize')) {
    return { mime: 'image/png', quality: 90, resizeMode: 'max-dim', maxDim: 1200 };
  }
  if (mode.includes('compress') || mode.includes('optimizer')) {
    return { mime: 'image/webp', quality: 78, resizeMode: 'original', maxDim: 1920 };
  }
  return { mime: 'image/webp', quality: 85, resizeMode: 'original', maxDim: 1920 };
}

const ImageConvertCompressEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
}) => {
  const { showToast } = useApp();
  const ui = useEngineUi();
  const modeStr = String(tool.preset?.mode ?? tool.slug);
  const defaults = useMemo(() => getPresetDefaults(modeStr), [modeStr]);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [outputMime, setOutputMime] = useState<OutputMime>(defaults.mime);
  const [quality, setQuality] = useState<number>(defaults.quality);
  const [resizeMode, setResizeMode] = useState<ResizeMode>(defaults.resizeMode);
  const [maxDim, setMaxDim] = useState<number>(defaults.maxDim);
  const [targetWidth, setTargetWidth] = useState<number>(1200);
  const [targetHeight, setTargetHeight] = useState<number>(800);
  const [percent, setPercent] = useState<number>(50);
  const [lockAspect, setLockAspect] = useState<boolean>(true);
  const [jpegBg, setJpegBg] = useState<string>('#ffffff');

  const [compareView, setCompareView] = useState<'split' | 'output' | 'original'>('split');
  const [splitPos, setSplitPos] = useState<number>(50);

  const urlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setOutputMime(defaults.mime);
    setQuality(defaults.quality);
    setResizeMode(defaults.resizeMode);
    setMaxDim(defaults.maxDim);
  }, [defaults]);

  useEffect(() => {
    return () => {
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      urlsRef.current.clear();
    };
  }, []);

  const selectedItem = useMemo(
    () => queue.find((q) => q.id === selectedId) ?? queue[0] ?? null,
    [queue, selectedId]
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      const nextItems: QueueItem[] = [];
      for (const f of files) {
        try {
          const loaded = await loadImageFromBlob(f, f.name);
          const origUrl = URL.createObjectURL(f);
          urlsRef.current.add(origUrl);
          nextItems.push({
            id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
            file: f,
            origWidth: loaded.width,
            origHeight: loaded.height,
            origUrl,
            outBlob: null,
            outUrl: null,
            outWidth: loaded.width,
            outHeight: loaded.height,
            processing: true,
          });
        } catch (err) {
          showToast(`Skipped ${f.name}: ${err instanceof Error ? err.message : 'invalid image'}`);
        }
      }
      if (!nextItems.length) return;
      setQueue((prev) => [...prev, ...nextItems]);
      setSelectedId((prev) => prev ?? nextItems[0].id);
      if (nextItems[0]) {
        setTargetWidth(nextItems[0].origWidth);
        setTargetHeight(nextItems[0].origHeight);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (initialFile) void addFiles([initialFile]);
  }, [initialFile, addFiles]);

  // Reprocess queue whenever settings or queue length changes
  const queueIdsKey = queue.map((q) => q.id).join('|');
  useEffect(() => {
    if (!queue.length) return;
    let cancelled = false;

    const run = async () => {
      for (const item of queue) {
        if (cancelled) return;
        try {
          const loaded = await loadImageFromBlob(item.file, item.file.name);
          let w = loaded.width;
          let h = loaded.height;

          if (resizeMode === 'max-dim') {
            const m = Math.max(16, maxDim);
            if (Math.max(w, h) > m) {
              const s = m / Math.max(w, h);
              w = Math.max(1, Math.round(w * s));
              h = Math.max(1, Math.round(h * s));
            }
          } else if (resizeMode === 'exact') {
            w = Math.max(1, targetWidth);
            h = lockAspect
              ? Math.max(1, Math.round((w * loaded.height) / loaded.width))
              : Math.max(1, targetHeight);
          } else if (resizeMode === 'percent') {
            const s = Math.max(1, percent) / 100;
            w = Math.max(1, Math.round(w * s));
            h = Math.max(1, Math.round(h * s));
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          if (outputMime === 'image/jpeg') {
            ctx.fillStyle = jpegBg;
            ctx.fillRect(0, 0, w, h);
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(loaded.img, 0, 0, w, h);

          const blob = await canvasToBlob(canvas, outputMime, quality / 100);
          if (cancelled) return;

          const outUrl = URL.createObjectURL(blob);
          urlsRef.current.add(outUrl);

          setQueue((prev) =>
            prev.map((q) => {
              if (q.id !== item.id) return q;
              if (q.outUrl) {
                URL.revokeObjectURL(q.outUrl);
                urlsRef.current.delete(q.outUrl);
              }
              return {
                ...q,
                outBlob: blob,
                outUrl,
                outWidth: w,
                outHeight: h,
                processing: false,
                error: undefined,
              };
            })
          );
        } catch (err) {
          if (cancelled) return;
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    processing: false,
                    error: err instanceof Error ? err.message : 'Processing failed',
                  }
                : q
            )
          );
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueIdsKey, outputMime, quality, resizeMode, maxDim, targetWidth, targetHeight, percent, lockAspect, jpegBg]);

  const totals = useMemo(() => {
    const orig = queue.reduce((s, q) => s + q.file.size, 0);
    const out = queue.reduce((s, q) => s + (q.outBlob?.size ?? 0), 0);
    const saved = orig > 0 && out > 0 ? Math.round(((orig - out) / orig) * 100) : 0;
    return { orig, out, saved };
  }, [queue]);

  useEffect(() => {
    if (!queue.length) {
      onStatusChange?.(ui.imgStatusReady);
      return;
    }
    onStatusChange?.(
      `${queue.length} file${queue.length === 1 ? '' : 's'} · ${formatBytes(totals.orig)} → ${formatBytes(totals.out)} (${totals.saved >= 0 ? `-${totals.saved}%` : `+${Math.abs(totals.saved)}%`})`
    );
  }, [queue.length, totals, onStatusChange, ui.imgStatusReady]);

  const removeItem = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target) {
        URL.revokeObjectURL(target.origUrl);
        urlsRef.current.delete(target.origUrl);
        if (target.outUrl) {
          URL.revokeObjectURL(target.outUrl);
          urlsRef.current.delete(target.outUrl);
        }
      }
      const next = prev.filter((q) => q.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
  };

  const clearAll = () => {
    queue.forEach((q) => {
      URL.revokeObjectURL(q.origUrl);
      urlsRef.current.delete(q.origUrl);
      if (q.outUrl) {
        URL.revokeObjectURL(q.outUrl);
        urlsRef.current.delete(q.outUrl);
      }
    });
    setQueue([]);
    setSelectedId(null);
  };

  const downloadZip = async () => {
    const ready = queue.filter((q) => q.outBlob);
    if (!ready.length) return;
    const zip = new JSZip();
    const ext = extensionForMime(outputMime);
    ready.forEach((q, idx) => {
      if (!q.outBlob) return;
      const base = stripExtension(q.file.name);
      zip.file(`${base}-${idx + 1}.${ext}`, q.outBlob);
    });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    triggerBlobDownload(zipBlob, `briktools-images-${ext}.zip`);
    showToast(`Exported ${ready.length} images in ZIP`);
  };

  if (!queue.length) {
    return (
      <FileDropzone
        accept="image/*"
        multiple
        initialFile={initialFile}
        title={ui.imgDropTitle}
        subtitle={ui.imgDropSubtitle}
        onFiles={addFiles}
      />
    );
  }

  const ext = extensionForMime(outputMime);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Settings Left */}
      <div className="space-y-3 lg:col-span-4">
        <div className="brutal-card p-3.5 space-y-3">
          <BrutalSelect
            label={ui.imgOutputFormat}
            value={outputMime}
            onChange={(e) => setOutputMime(e.target.value as OutputMime)}
          >
            <option value="image/webp">{ui.imgFmtWebp}</option>
            <option value="image/jpeg">{ui.imgFmtJpeg}</option>
            <option value="image/png">{ui.imgFmtPng}</option>
          </BrutalSelect>

          {outputMime !== 'image/png' && (
            <BrutalSlider
              label={ui.imgQuality}
              value={quality}
              min={10}
              max={100}
              defaultValue={85}
              unit="%"
              onChange={setQuality}
            />
          )}

          {outputMime === 'image/jpeg' && (
            <label className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--ink-2)]">
              <span>{ui.imgJpegBg}</span>
              <input
                type="color"
                value={jpegBg}
                onChange={(e) => setJpegBg(e.target.value)}
                className="h-8 w-14 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] p-0.5"
              />
            </label>
          )}
        </div>

        <div className="brutal-card p-3.5 space-y-3">
          <BrutalSelect
            label={ui.imgResizeMode}
            value={resizeMode}
            onChange={(e) => setResizeMode(e.target.value as ResizeMode)}
          >
            <option value="original">{ui.imgResizeOriginal}</option>
            <option value="max-dim">{ui.imgResizeMaxDim}</option>
            <option value="exact">{ui.imgResizeExact}</option>
            <option value="percent">{ui.imgResizePercent}</option>
          </BrutalSelect>

          {resizeMode === 'max-dim' && (
            <BrutalInput
              label={ui.imgMaxDim}
              type="number"
              min={16}
              max={8000}
              value={maxDim}
              onChange={(e) => setMaxDim(Math.max(16, Number(e.target.value) || 1200))}
            />
          )}

          {resizeMode === 'exact' && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <BrutalInput
                  label={ui.imgWidthPx}
                  type="number"
                  min={1}
                  max={8000}
                  value={targetWidth}
                  onChange={(e) => {
                    const w = Math.max(1, Number(e.target.value) || 1);
                    setTargetWidth(w);
                    if (lockAspect && selectedItem) {
                      setTargetHeight(
                        Math.max(1, Math.round((w * selectedItem.origHeight) / selectedItem.origWidth))
                      );
                    }
                  }}
                />
                <BrutalInput
                  label={ui.imgHeightPx}
                  type="number"
                  min={1}
                  max={8000}
                  disabled={lockAspect}
                  value={targetHeight}
                  onChange={(e) => setTargetHeight(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
              <BrutalButton
                size="sm"
                onClick={() => setLockAspect((v) => !v)}
              >
                {lockAspect ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                {lockAspect ? ui.imgAspectLocked : ui.imgAspectUnlocked}
              </BrutalButton>
            </div>
          )}

          {resizeMode === 'percent' && (
            <BrutalSlider
              label={ui.imgScalePct}
              value={percent}
              min={10}
              max={200}
              defaultValue={50}
              unit="%"
              onChange={setPercent}
            />
          )}
        </div>

        {/* Batch Summary */}
        <div className="brutal-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">{ui.imgBatchTotals}</span>
            <span
              className={`font-mono text-xs font-black ${
                totals.saved >= 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
              }`}
            >
              {totals.saved >= 0 ? `-${totals.saved}% ${ui.imgSavedPct}` : `+${Math.abs(totals.saved)}%`}
            </span>
          </div>
          <div className="flex items-center justify-between font-mono text-xs text-[var(--ink-2)]">
            <span>{formatBytes(totals.orig)}</span>
            <ArrowRight className="h-3.5 w-3.5" />
            <span className="font-bold text-[var(--ink)]">{formatBytes(totals.out)}</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {queue.length > 1 ? (
              <BrutalButton size="sm" variant="primary" onClick={() => void downloadZip()}>
                <Archive className="h-3.5 w-3.5" />
                {fmtUi(ui.imgDownloadZip, { count: queue.length })}
              </BrutalButton>
            ) : selectedItem?.outBlob ? (
              <BrutalButton
                size="sm"
                variant="primary"
                onClick={() => {
                  if (!selectedItem.outBlob) return;
                  triggerBlobDownload(
                    selectedItem.outBlob,
                    `${stripExtension(selectedItem.file.name)}.${ext}`
                  );
                }}
              >
                <Download className="h-3.5 w-3.5" />
                {fmtUi(ui.imgDownloadExt, { ext })}
              </BrutalButton>
            ) : null}
            <label className="brutal-btn px-2.5 py-1 text-xs cursor-pointer">
              <Plus className="h-3.5 w-3.5" />
              {ui.imgAddFiles}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) void addFiles(Array.from(e.target.files));
                }}
              />
            </label>
            <BrutalButton size="sm" variant="ghost" onClick={clearAll}>
              {ui.clear}
            </BrutalButton>
          </div>
        </div>
      </div>

      {/* Preview + Queue Right */}
      <div className="space-y-3 lg:col-span-8">
        {selectedItem && (
          <div className="brutal-card p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs">
                <span className="font-bold text-[var(--ink)]">{selectedItem.file.name}</span>
                <span className="ml-2 text-[var(--ink-3)]">
                  {selectedItem.origWidth}×{selectedItem.origHeight} → {selectedItem.outWidth}×{selectedItem.outHeight}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['split', 'output', 'original'] as const).map((m) => (
                  <BrutalButton
                    key={m}
                    size="sm"
                    variant={compareView === m ? 'primary' : 'default'}
                    onClick={() => setCompareView(m)}
                  >
                    <Eye className="h-3 w-3" />
                    {m === 'split' ? ui.imgSplitView : m === 'output' ? ui.outputLabel : ui.originalLabel}
                  </BrutalButton>
                ))}
              </div>
            </div>

            {compareView === 'split' && (
              <BrutalSlider
                label={ui.imgSplitDivider}
                value={splitPos}
                min={0}
                max={100}
                defaultValue={50}
                unit="%"
                onChange={setSplitPos}
              />
            )}

            <div className="checker-bg relative flex min-h-[300px] items-center justify-center overflow-hidden rounded-[var(--r)] border-[1.5px] border-[var(--ink)] p-3">
              {selectedItem.outUrl ? (
                <div className="relative inline-block max-h-[420px] max-w-full">
                  <img
                    src={compareView === 'original' ? selectedItem.origUrl : selectedItem.outUrl}
                    alt={selectedItem.file.name}
                    className="block max-h-[400px] max-w-full object-contain"
                  />
                  {compareView === 'split' && (
                    <>
                      <img
                        src={selectedItem.origUrl}
                        alt={ui.originalLabel}
                        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                        style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
                      />
                      <div
                        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_0_1px_#1f1e1a]"
                        style={{ left: `${splitPos}%` }}
                      />
                    </>
                  )}
                </div>
              ) : (
                <div className="text-xs font-bold text-[var(--ink-2)]">{ui.imgEncoding}</div>
              )}
            </div>
          </div>
        )}

        {/* Queue list */}
        <div className="brutal-card overflow-hidden">
          <div className="flex items-center justify-between border-b-[var(--bw)] border-[var(--ink)] bg-[var(--surface-2)] px-3 py-2">
            <span className="mono-label text-[var(--ink-2)]">{fmtUi(ui.imgQueue, { count: queue.length })}</span>
            {queue.length > 1 && (
              <BrutalButton size="sm" onClick={() => void downloadZip()}>
                <Archive className="h-3.5 w-3.5" />
                {ui.imgZipAll}
              </BrutalButton>
            )}
          </div>
          <div className="divide-y divide-[var(--line-soft)] max-h-[280px] overflow-y-auto">
            {queue.map((item) => {
              const outSize = item.outBlob?.size ?? 0;
              const diff =
                item.file.size > 0 && outSize > 0
                  ? Math.round(((item.file.size - outSize) / item.file.size) * 100)
                  : 0;
              const isSelected = selectedItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs ${
                    isSelected ? 'bg-[var(--cat-soft)]' : 'hover:bg-[var(--field)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <img
                      src={item.outUrl ?? item.origUrl}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded border border-[var(--ink)] object-cover"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-[var(--ink)]">{item.file.name}</div>
                      <div className="font-mono text-[11px] text-[var(--ink-3)]">
                        {item.origWidth}×{item.origHeight} → {item.outWidth}×{item.outHeight}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right font-mono">
                      <div>
                        {formatBytes(item.file.size)} → <strong>{formatBytes(outSize)}</strong>
                      </div>
                      <div
                        className={`text-[11px] font-bold ${
                          diff >= 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                        }`}
                      >
                        {diff >= 0 ? `-${diff}%` : `+${Math.abs(diff)}%`}
                      </div>
                    </div>
                    {item.outBlob && (
                      <BrutalButton
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!item.outBlob) return;
                          triggerBlobDownload(item.outBlob, `${stripExtension(item.file.name)}.${ext}`);
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </BrutalButton>
                    )}
                    <BrutalButton
                      size="sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeItem(item.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </BrutalButton>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ImageConvertCompressEngine;
