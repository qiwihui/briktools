import React from 'react';
import { Modal } from '../components/ui';
import { useApp } from '../store/AppContext';

const SHORTCUTS = [
  { keys: ['⌘', 'K'], desc: 'Open quick search (546 tools & categories)' },
  { keys: ['⌘', 'O'], desc: 'Open a file from your device' },
  { keys: ['⌘', 'V'], desc: 'Paste image, text, JSON, or CSV directly' },
  { keys: ['⇧', '?'], desc: 'Show keyboard shortcuts' },
  { keys: ['ESC'], desc: 'Close modal or popover' },
];

export const ShortcutsModal: React.FC = () => {
  const { shortcutsOpen, setShortcutsOpen } = useApp();

  return (
    <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard shortcuts">
      <div className="space-y-2.5">
        {SHORTCUTS.map((s) => (
          <div
            key={s.desc}
            className="flex items-center justify-between rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] px-3 py-2"
          >
            <span className="text-sm font-medium text-[var(--ink)]">{s.desc}</span>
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
