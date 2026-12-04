import React from 'react';
import { Modal } from '../components/ui';
import { t, type TranslationDict } from '../i18n/translations';
import { useApp } from '../store/AppContext';

const SHORTCUTS: { keys: string[]; key: keyof TranslationDict }[] = [
  { keys: ['⌘', 'K'], key: 'shortcutSearch' },
  { keys: ['⌘', 'O'], key: 'shortcutOpen' },
  { keys: ['⌘', 'V'], key: 'shortcutPaste' },
  { keys: ['⇧', '?'], key: 'shortcutHelp' },
  { keys: ['ESC'], key: 'shortcutEsc' },
];

export const ShortcutsModal: React.FC = () => {
  const { settings, shortcutsOpen, setShortcutsOpen } = useApp();
  const locale = settings.locale;

  return (
    <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title={t(locale, 'shortcutsTitle')}>
      <div className="space-y-2.5">
        {SHORTCUTS.map((s) => (
          <div
            key={s.key}
            className="flex items-center justify-between rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] px-3 py-2"
          >
            <span className="text-sm font-medium text-[var(--ink)]">{t(locale, s.key)}</span>
            <div className="flex items-center gap-1">
              {s.keys.map((k) => (
                <span key={k} className="brutal-kbd">
                  {k}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
};
