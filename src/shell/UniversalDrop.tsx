import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CornerDownLeft, File as FileIcon, Upload, X } from 'lucide-react';
import { getToolDescription, getToolTitle } from '../i18n/toolsI18n';
import { localePath, t } from '../i18n/translations';
import { TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import { detectFileKind, formatBytes } from '../store/fileDetector';
import { ToolIcon } from './ToolIcon';

const SUPPORTED_BADGES = ['IMAGE', 'PDF', 'CSV', 'JSON', 'ZIP', 'TEXT', 'AUDIO', 'VIDEO', 'SVG', 'FONT'];

export const UniversalDrop: React.FC = () => {
  const navigate = useNavigate();
  const { settings, setPendingFile, registerFile } = useApp();
  const [dragging, setDragging] = useState(false);
  const [detected, setDetected] = useState<{
    file: File;
    label: string;
    ext: string;
    previewUrl?: string;
    suggestedSlugs: string[];
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (detected?.previewUrl) URL.revokeObjectURL(detected.previewUrl);
    };
  }, [detected]);

  const handleFile = (file: File) => {
    void registerFile(file);
    const info = detectFileKind(file);
    let previewUrl: string | undefined;
    if (info.kind === 'image' || info.kind === 'svg') {
      previewUrl = URL.createObjectURL(file);
    }
    setDetected((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        file,
        label: info.label,
        ext: info.ext,
        previewUrl,
        suggestedSlugs: info.suggestedSlugs,
      };
    });
  };

  const openToolWithFile = (slug: string) => {
    if (!detected) return;
    setPendingFile(detected.file);
    navigate(localePath(settings.locale, `/tools/${slug}/`));
  };

  if (detected) {
    const primarySlug = detected.suggestedSlugs[0];
    const primaryTool = TOOL_BY_SLUG[primarySlug];
    return (
      <div className="brutal-card animate-pop-in flex h-full flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--line-soft)] bg-[var(--surface-2)] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--accent-fg)]">
              {detected.label}
            </span>
            <span className="truncate text-xs font-semibold text-[var(--ink)]">{detected.file.name}</span>
          </div>
          <button
            type="button"
            aria-label={t(settings.locale, 'clearFile')}
            onClick={() => setDetected(null)}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-1 flex-col justify-between gap-4 p-4">
          <div className="flex items-center gap-3.5">
            <div className="checker-bg flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)]">
              {detected.previewUrl ? (
                <img
                  src={detected.previewUrl}
                  alt={detected.file.name}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <FileIcon className="h-8 w-8 text-[var(--ink-3)]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-[var(--ink)]">{detected.file.name}</div>
              <div className="mt-0.5 font-mono text-xs text-[var(--ink-3)]">
                {detected.ext} · {formatBytes(detected.file.size)}
              </div>
              <div className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold text-[var(--success)]">
                <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
                <span>{t(settings.locale, 'readByTabOnly')}</span>
              </div>
            </div>
          </div>

          <div>
            <div className="mono-label mb-2 text-[var(--ink-3)]">{t(settings.locale, 'openWith')}</div>
            <div className="space-y-1.5">
              {detected.suggestedSlugs.slice(0, 4).map((slug, idx) => {
                const tool = TOOL_BY_SLUG[slug];
                if (!tool) return null;
                const isPrimary = idx === 0;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => openToolWithFile(slug)}
                    data-cat={tool.primaryCategory}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-[12px] border px-3 py-2 text-start transition-all ${
                      isPrimary
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-sm)] hover:opacity-95'
                        : 'border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)] hover:bg-[var(--cat-tint)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5 pe-2">
                      <ToolIcon tool={tool} className={`h-4 w-4 shrink-0 ${isPrimary ? '' : 'text-[var(--cat)]'}`} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">
                          {isPrimary && primaryTool
                            ? `${t(settings.locale, 'openInTool')} ${getToolTitle(primaryTool, settings.locale)}`
                            : getToolTitle(tool, settings.locale)}
                        </div>
                        <div className={`truncate text-[11px] ${isPrimary ? 'opacity-85' : 'text-[var(--ink-3)]'}`}>
                          {getToolDescription(tool, settings.locale)}
                        </div>
                      </div>
                    </div>
                    {isPrimary ? (
                      <CornerDownLeft className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`brutal-dropzone brutal-dropzone-hero flex h-full flex-col justify-between gap-5 p-6 ${
        dragging ? 'is-dragging' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) handleFile(f);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = '';
        }}
      />

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-[14px] border border-[var(--line-mid)] bg-[var(--surface)] text-[var(--accent)] shadow-[var(--sh-sm)]">
            <Upload className="h-5 w-5" />
          </div>
          <span className="brutal-kbd">{t(settings.locale, 'dropOrSelect')}</span>
        </div>
        <div>
          <h2 className="display-heading text-xl sm:text-2xl text-[var(--ink)]">
            {t(settings.locale, 'dropTitle')}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">
            {t(settings.locale, 'dropSubtitle')}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {SUPPORTED_BADGES.map((b) => (
            <span
              key={b}
              className="rounded-full border border-[var(--line-mid)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-2)]"
            >
              {b}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-soft)] pt-4">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="brutal-btn brutal-btn-primary px-4 py-2 text-xs"
        >
          {t(settings.locale, 'chooseFile')}
        </button>
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold text-[var(--success)]">
          <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
          <span>{t(settings.locale, 'nothingLeaves')}</span>
        </div>
      </div>
    </div>
  );
};
