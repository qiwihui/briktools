import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Languages } from 'lucide-react';
import { LOCALES, localePath, stripLocalePrefix, t } from '../i18n/translations';
import { useApp } from '../store/AppContext';
import type { LocaleCode } from '../types/tool';

export const LanguageSwitcher: React.FC<{
  onOpen?: () => void;
}> = ({ onOpen }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, setLocale } = useApp();
  const locale = settings.locale;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const handleSelect = (nextLocale: LocaleCode) => {
    setOpen(false);
    setLocale(nextLocale);
    const baseRoute = stripLocalePrefix(location.pathname);
    navigate(localePath(nextLocale, baseRoute));
  };

  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => {
          onOpen?.();
          setOpen((v) => !v);
        }}
        aria-label={t(locale, 'languageLabel')}
        aria-expanded={open}
        data-testid="language-switcher"
        className="brutal-btn px-2.5 py-1.5 text-xs"
      >
        <Languages className="h-3.5 w-3.5" />
        <span>{locale.toUpperCase()}</span>
        <ChevronDown className="h-3 w-3" />
      </button>
      {open && (
        <div className="brutal-card animate-pop-in absolute end-0 top-full z-50 mt-2 max-h-[75vh] w-44 overflow-y-auto p-1.5">
          {LOCALES.map((l) => (
            <button
              key={l.code}
              type="button"
              data-locale-option={l.code}
              onClick={() => handleSelect(l.code)}
              className={`flex w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-start text-xs font-semibold transition-colors ${
                locale === l.code
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]'
              }`}
            >
              <span>{l.native}</span>
              <span className="font-mono text-[10px] opacity-75">{l.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
