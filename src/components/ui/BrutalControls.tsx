import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { extractSafeFormat, trackToolEvent } from '../../lib/analytics';
import { useApp } from '../../store/AppContext';

export const BrutalButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'default' | 'primary' | 'accent' | 'ghost' | 'danger';
    size?: 'sm' | 'md' | 'lg';
  }
> = ({ variant = 'default', size = 'md', className = '', children, ...rest }) => {
  const variantCls =
    variant === 'primary'
      ? 'brutal-btn-primary'
      : variant === 'accent'
      ? 'brutal-btn-accent'
      : variant === 'ghost'
      ? 'brutal-btn-ghost'
      : variant === 'danger'
      ? 'bg-[var(--danger)] text-white'
      : '';
  const sizeCls =
    size === 'sm' ? 'px-2.5 py-1 text-xs' : size === 'lg' ? 'px-5 py-2.5 text-base' : '';
  return (
    <button className={`brutal-btn ${variantCls} ${sizeCls} ${className}`} {...rest}>
      {children}
    </button>
  );
};

export const BrutalCard: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }
> = ({ interactive = false, className = '', children, ...rest }) => (
  <div
    className={`brutal-card ${interactive ? 'brutal-card-interactive' : ''} ${className}`}
    {...rest}
  >
    {children}
  </div>
);

export const BrutalTabs: React.FC<{
  tabs: { id: string; label: string; badge?: string }[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ tabs, active, onChange, className = '' }) => (
  <div className={`flex flex-wrap gap-1.5 ${className}`} role="tablist">
    {tabs.map((t) => {
      const isActive = t.id === active;
      return (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={isActive}
          onClick={() => onChange(t.id)}
          className={`rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
            isActive
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)] shadow-[var(--sh-sm)]'
              : 'border-[var(--line-mid)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
          }`}
        >
          {t.label}
          {t.badge ? (
            <span
              className={`ml-1.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                isActive ? 'bg-white/20 text-[var(--accent-fg)]' : 'bg-[var(--surface-2)] text-[var(--ink)]'
              }`}
            >
              {t.badge}
            </span>
          ) : null}
        </button>
      );
    })}
  </div>
);

export const BrutalSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, defaultValue, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span
        className="font-semibold text-[var(--ink)] select-none"
        title={defaultValue !== undefined ? 'Double-click to reset' : undefined}
        onDoubleClick={() => {
          if (defaultValue !== undefined) onChange(defaultValue);
        }}
      >
        {label}
      </span>
      <span className="font-mono text-[var(--ink-2)]">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      className="brutal-range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);

export const BrutalToggle: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  description?: string;
}> = ({ label, checked, onChange, description }) => (
  <label className="flex cursor-pointer items-center justify-between gap-3 select-none">
    <div>
      <div className="text-sm font-semibold text-[var(--ink)]">{label}</div>
      {description ? <div className="text-xs text-[var(--ink-3)]">{description}</div> : null}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
        checked
          ? 'border-[var(--accent)] bg-[var(--accent)]'
          : 'border-[var(--line-mid)] bg-[var(--surface-2)]'
      }`}
    >
      <span
        className={`block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  </label>
);

export const BrutalSelect: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }
> = ({ label, className = '', children, ...rest }) => (
  <label className="block space-y-1">
    {label ? <span className="block text-xs font-bold text-[var(--ink-2)]">{label}</span> : null}
    <select className={`brutal-select w-full ${className}`} {...rest}>
      {children}
    </select>
  </label>
);

export const BrutalInput: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string }
> = ({ label, className = '', ...rest }) => (
  <label className="block space-y-1">
    {label ? <span className="block text-xs font-bold text-[var(--ink-2)]">{label}</span> : null}
    <input className={`brutal-input w-full ${className}`} {...rest} />
  </label>
);

export const CopyButton: React.FC<{
  text: string;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'default' | 'primary' | 'accent';
  className?: string;
}> = ({ text, label = 'Copy', size = 'sm', variant = 'default', className = '' }) => {
  const { showToast } = useApp();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      trackToolEvent('tool_copy');
      setCopied(true);
      showToast('Copied to clipboard');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast('Copy failed');
    }
  };

  return (
    <BrutalButton
      type="button"
      size={size}
      variant={variant}
      onClick={handleCopy}
      disabled={!text}
      className={className}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? 'Copied' : label}</span>
    </BrutalButton>
  );
};

export function triggerBlobDownload(blob: Blob, filename: string): void {
  trackToolEvent('tool_export', { format: extractSafeFormat(filename) });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const DownloadButton: React.FC<{
  getBlob: () => Blob | Promise<Blob | null> | null;
  filename: string;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'default' | 'primary' | 'accent';
  disabled?: boolean;
  className?: string;
}> = ({ getBlob, filename, label = 'Download', size = 'sm', variant = 'primary', disabled, className = '' }) => {
  const { showToast } = useApp();

  const handleDownload = async () => {
    const blob = await getBlob();
    if (!blob) return;
    triggerBlobDownload(blob, filename);
    showToast(`Saved ${filename}`);
  };

  return (
    <BrutalButton
      type="button"
      size={size}
      variant={variant}
      disabled={disabled}
      onClick={handleDownload}
      className={className}
    >
      <Download className="h-3.5 w-3.5" />
      <span>{label}</span>
    </BrutalButton>
  );
};

export const CodeOutput: React.FC<{
  code: string;
  title?: string;
  filename?: string;
  maxHeight?: string;
}> = ({ code, title = 'Output', filename, maxHeight = '280px' }) => (
  <div className="brutal-card overflow-hidden">
    <div className="flex items-center justify-between border-b border-[var(--line-mid)] bg-[var(--surface-2)] px-3.5 py-2.5">
      <span className="mono-label text-[var(--ink-2)]">{title}</span>
      <div className="flex items-center gap-2">
        <CopyButton text={code} />
        {filename ? (
          <DownloadButton
            filename={filename}
            label="Save"
            variant="default"
            disabled={!code}
            getBlob={() => new Blob([code], { type: 'text/plain;charset=utf-8' })}
          />
        ) : null}
      </div>
    </div>
    <pre
      className="m-0 overflow-auto bg-[var(--field)] p-3 font-mono text-xs leading-relaxed text-[var(--ink)]"
      style={{ maxHeight }}
    >
      <code>{code || '// Output will appear here'}</code>
    </pre>
  </div>
);
