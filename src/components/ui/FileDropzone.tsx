import React, { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useEngineUi } from '../../i18n/engineUi';
import { useApp } from '../../store/AppContext';
import { BrutalButton } from './BrutalControls';

export const FileDropzone: React.FC<{
  accept?: string;
  multiple?: boolean;
  title?: string;
  subtitle?: string;
  initialFile?: File | null;
  onFiles: (files: File[]) => void;
  compact?: boolean;
  className?: string;
}> = ({
  accept,
  multiple = false,
  title,
  subtitle,
  initialFile,
  onFiles,
  compact = false,
  className = '',
}) => {
  const { registerFile } = useApp();
  const ui = useEngineUi();
  const resolvedTitle = title ?? ui.dropFilesTitle;
  const resolvedSubtitle = subtitle ?? ui.dropFilesSubtitle;
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const consumedRef = useRef<File | null>(null);

  const handleFileList = (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (!arr.length) return;
    arr.slice(0, 5).forEach((f) => void registerFile(f));
    onFiles(multiple ? arr : [arr[0]]);
  };

  useEffect(() => {
    if (initialFile && consumedRef.current !== initialFile) {
      consumedRef.current = initialFile;
      void registerFile(initialFile);
      onFiles([initialFile]);
    }
  }, [initialFile, onFiles, registerFile]);

  return (
    <div
      className={`brutal-dropzone flex flex-col items-center justify-center text-center ${
        compact ? 'p-4' : 'min-h-[220px] p-8'
      } ${dragging ? 'is-dragging' : ''} ${className}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files?.length) {
          handleFileList(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            handleFileList(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[14px] border border-[var(--line-mid)] bg-[var(--surface)] text-[var(--accent)] shadow-[var(--sh-sm)]">
        <Upload className="h-5 w-5" />
      </div>
      <div className="text-base font-bold text-[var(--ink)]">{resolvedTitle}</div>
      <div className="mt-1 text-xs text-[var(--ink-2)]">{resolvedSubtitle}</div>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <BrutalButton type="button" variant="primary" onClick={() => inputRef.current?.click()}>
          {multiple ? ui.chooseFiles : ui.chooseFile}
        </BrutalButton>
      </div>
    </div>
  );
};
