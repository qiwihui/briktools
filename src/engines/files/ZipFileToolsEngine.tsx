import React, { useEffect } from 'react';
import type { ToolEngineProps } from '../../types/tool';
import { type FileToolMode } from './fileUtils';
import { ZipBrowserView, ZipCreateView } from './ZipArchiveModes';
import {
  FileCompareView,
  FileInspectorView,
  FileTypeDetectorView,
  HexViewerView,
} from './InspectDetectCompareModes';
import {
  BatchRenameView,
  DuplicateFilesView,
  FileSizeAnalyzerView,
  FolderInspectorView,
} from './BatchFolderModes';

const VALID_MODES = new Set<FileToolMode>([
  'zip-tool',
  'zip-browser',
  'zip-create',
  'file-inspector',
  'file-type-detector',
  'file-size-analyzer',
  'batch-rename',
  'duplicate-files',
  'file-compare',
  'folder-inspector',
  'hex-viewer',
]);

function resolveFileToolMode(modeCandidate: unknown, slug: string): FileToolMode {
  if (typeof modeCandidate === 'string' && VALID_MODES.has(modeCandidate as FileToolMode)) {
    return modeCandidate as FileToolMode;
  }
  if (VALID_MODES.has(slug as FileToolMode)) {
    return slug as FileToolMode;
  }
  return 'zip-tool';
}

const ZipFileToolsEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = resolveFileToolMode(tool.preset?.mode, tool.slug);

  useEffect(() => {
    onRegisterActions?.(null);
    return () => onRegisterActions?.(null);
  }, [onRegisterActions]);

  switch (mode) {
    case 'zip-tool':
    case 'zip-browser':
      return <ZipBrowserView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'zip-create':
      return <ZipCreateView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'file-inspector':
      return <FileInspectorView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'file-type-detector':
      return <FileTypeDetectorView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'file-size-analyzer':
      return <FileSizeAnalyzerView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'batch-rename':
      return <BatchRenameView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'duplicate-files':
      return <DuplicateFilesView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'file-compare':
      return <FileCompareView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'folder-inspector':
      return <FolderInspectorView initialFile={initialFile} onStatusChange={onStatusChange} />;
    case 'hex-viewer':
      return <HexViewerView initialFile={initialFile} onStatusChange={onStatusChange} />;
    default:
      return <ZipBrowserView initialFile={initialFile} onStatusChange={onStatusChange} />;
  }
};

export default ZipFileToolsEngine;
