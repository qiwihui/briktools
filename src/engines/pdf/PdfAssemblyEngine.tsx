import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FilePlus2,
  Lock,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import JSZip from 'jszip';
import { PDFDocument, rgb } from 'pdf-lib';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalToggle,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import {
  canvasToBlob,
  drawWatermarkOnPage,
  formatBytes,
  getStandardFont,
  hexToRgbColor,
  loadPdfJsDoc,
  parsePageRange,
  parsePageRangeGroups,
  PDF_PAGE_PRESETS,
  renderPdfPageToCanvas,
  renderRasterizedPdf,
  safeWinAnsi,
} from './pdfCore';
import {
  DEFAULT_PERMISSIONS,
  encryptPdfBytes,
  type PdfPermissionFlags,
} from './pdfCrypto';

interface LoadedPdfFile {
  id: string;
  name: string;
  size: number;
  bytes: Uint8Array;
  pageCount: number;
  rangeSpec: string;
}

interface RedactRect {
  id: string;
  pageIndex: number; // 0-based
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized (top-left origin)
  w: number;
  h: number;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

type PlacementCorner =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

function computeTextXY(
  placement: PlacementCorner,
  pageW: number,
  pageH: number,
  textW: number,
  fontSize: number,
  margin: number
): { x: number; y: number } {
  let x = margin;
  if (placement.endsWith('center')) x = (pageW - textW) / 2;
  else if (placement.endsWith('right')) x = pageW - margin - textW;

  const y = placement.startsWith('top') ? pageH - margin - fontSize : margin;
  return { x: Math.max(8, x), y: Math.max(8, y) };
}

const ASSEMBLY_LABELS: Record<string, { badge: string; desc: string }> = {
  'pdf-merge': { badge: 'MERGE PDF', desc: 'Combine multiple PDFs in any order with optional per-file page ranges.' },
  'pdf-split': { badge: 'SPLIT PDF', desc: 'Split a PDF by page ranges, fixed chunk size, or extract individual pages.' },
  'pdf-compress': { badge: 'COMPRESS PDF', desc: 'Reduce PDF size structurally or via configurable page rasterization.' },
  'pdf-redact': { badge: 'REDACT PDF', desc: 'Draw redaction boxes or search text to permanently black out sensitive data.' },
  'pdf-watermark': { badge: 'WATERMARK', desc: 'Stamp custom text watermarks across pages with angle, opacity, and tiling.' },
  'pdf-page-numbers': { badge: 'PAGE NUMBERS', desc: 'Add formatted page numbers to corners or centers with custom start index.' },
  'pdf-header-footer': { badge: 'HEADER & FOOTER', desc: 'Add left/center/right headers and footers with {page}, {total}, {date}.' },
  'pdf-add-date': { badge: 'DATE STAMP', desc: 'Stamp today’s date or a custom timestamp onto selected PDF pages.' },
  'pdf-bates': { badge: 'BATES NUMBERING', desc: 'Apply sequential legal Bates numbers with prefix, padding, and suffix.' },
  'pdf-flatten': { badge: 'FLATTEN PDF', desc: 'Flatten interactive AcroForm fields and optionally rasterize layers.' },
  'pdf-n-up': { badge: 'N-UP IMPOSITION', desc: 'Arrange 2, 4, 6, or 9 pages onto each output sheet.' },
  'pdf-booklet': { badge: 'BOOKLET', desc: 'Impose pages into saddle-stitch 2-up booklet print order.' },
  'pdf-crop': { badge: 'CROP PAGES', desc: 'Trim margins visually with Top/Right/Bottom/Left crop controls.' },
  'pdf-resize': { badge: 'RESIZE PAGES', desc: 'Scale pages to A4, Letter, Legal, A3, A5, or custom dimensions.' },
  'pdf-margins': { badge: 'ADD MARGINS', desc: 'Add outer margins or pad pages inward with custom spacing.' },
  'pdf-interleave': { badge: 'INTERLEAVE', desc: 'Merge two PDFs alternating A1, B1, A2, B2 (supports reverse duplex B).' },
  'pdf-protect': { badge: 'PROTECT PDF', desc: 'Encrypt PDF with RC4-128 password protection and usage permissions.' },
  'pdf-unlock': { badge: 'UNLOCK PDF', desc: 'Remove password protection or owner restrictions from a PDF.' },
  'pdf-change-password': { badge: 'CHANGE PASSWORD', desc: 'Unlock an encrypted PDF and re-encrypt it with a new password.' },
  'pdf-restrict': { badge: 'RESTRICT PDF', desc: 'Lock printing, copying, editing, and form permissions with an owner password.' },
};

const PdfAssemblyEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset.mode ?? tool.slug);
  const { showToast, registerFile } = useApp();

  const [files, setFiles] = useState<LoadedPdfFile[]>([]);
  const [secondaryFile, setSecondaryFile] = useState<LoadedPdfFile | null>(null);
  const [processing, setProcessing] = useState(false);
  const [resultInfo, setResultInfo] = useState<{ name: string; size: number; pages?: number; note?: string } | null>(null);

  // Preview state
  const [previewPage, setPreviewPage] = useState(1);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [previewDims, setPreviewDims] = useState<{ w: number; h: number }>({ w: 595, h: 842 });

  // Split options
  const [splitMethod, setSplitMethod] = useState<'ranges' | 'every' | 'each'>('ranges');
  const [splitRanges, setSplitRanges] = useState('1-2; 3-4');
  const [splitEveryN, setSplitEveryN] = useState(2);

  // Compress options
  const [compressMode, setCompressMode] = useState<'raster' | 'structural'>('raster');
  const [compressScale, setCompressScale] = useState(1.2);
  const [compressQuality, setCompressQuality] = useState(72);

  // Redact state
  const [redactions, setRedactions] = useState<RedactRect[]>([]);
  const [redactSearch, setRedactSearch] = useState('');
  const [redactFlatten, setRedactFlatten] = useState(true);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);

  // Watermark / Stamp / Header-Footer / Bates / Date
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmAngle, setWmAngle] = useState(-35);
  const [wmSize, setWmSize] = useState(48);
  const [wmColor, setWmColor] = useState('#d4291b');
  const [wmTiled, setWmTiled] = useState(false);

  const [placement, setPlacement] = useState<PlacementCorner>('bottom-center');
  const [stampRange, setStampRange] = useState('');
  const [stampFontSize, setStampFontSize] = useState(11);
  const [stampMargin, setStampMargin] = useState(24);
  const [stampColor, setStampColor] = useState('#2b2a27');

  // Page numbers
  const [numFormat, setNumFormat] = useState<'n' | 'n/total' | 'page-n-of-total'>('page-n-of-total');
  const [numStart, setNumStart] = useState(1);

  // Header/Footer
  const [hdrLeft, setHdrLeft] = useState('');
  const [hdrCenter, setHdrCenter] = useState('');
  const [hdrRight, setHdrRight] = useState('{date}');
  const [ftrLeft, setFtrLeft] = useState('');
  const [ftrCenter, setFtrCenter] = useState('Page {page} of {total}');
  const [ftrRight, setFtrRight] = useState('');

  // Date stamp
  const [dateText, setDateText] = useState(() => new Date().toISOString().slice(0, 10));
  const [datePrefix, setDatePrefix] = useState('Date: ');

  // Bates
  const [batesPrefix, setBatesPrefix] = useState('DOC-');
  const [batesSuffix, setBatesSuffix] = useState('');
  const [batesStart, setBatesStart] = useState(1);
  const [batesDigits, setBatesDigits] = useState(5);

  // Flatten
  const [flattenRasterize, setFlattenRasterize] = useState(false);
  const [formFieldCount, setFormFieldCount] = useState<number | null>(null);

  // N-Up & Booklet
  const [nUpCount, setNUpCount] = useState<2 | 4 | 6 | 9>(2);
  const [sheetPreset, setSheetPreset] = useState('a4');
  const [sheetLandscape, setSheetLandscape] = useState(mode === 'pdf-booklet' || mode === 'pdf-n-up');
  const [nUpBorder, setNUpBorder] = useState(true);
  const [nUpGap, setNUpGap] = useState(12);

  // Crop / Resize / Margins
  const [cropTop, setCropTop] = useState(20);
  const [cropRight, setCropRight] = useState(20);
  const [cropBottom, setCropBottom] = useState(20);
  const [cropLeft, setCropLeft] = useState(20);
  const [resizeFit, setResizeFit] = useState<'fit' | 'fill' | 'stretch'>('fit');
  const [customW, setCustomW] = useState(595);
  const [customH, setCustomH] = useState(842);
  const [marginMode, setMarginMode] = useState<'expand' | 'shrink'>('expand');

  // Interleave
  const [reverseB, setReverseB] = useState(false);

  // Security
  const [userPassword, setUserPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [perms, setPerms] = useState<PdfPermissionFlags>({ ...DEFAULT_PERMISSIONS });

  const consumedInitialRef = useRef<File | null>(null);
  const extraInputRef = useRef<HTMLInputElement>(null);

  const primary = files[0] ?? null;
  const isMultiFile = mode === 'pdf-merge';

  const updateStatus = useCallback(
    (s: string) => onStatusChange?.(s),
    [onStatusChange]
  );

  useEffect(() => {
    if (!primary) {
      updateStatus('Drop a PDF file to configure and run');
    } else if (isMultiFile) {
      const totalP = files.reduce((acc, f) => acc + f.pageCount, 0);
      updateStatus(`${files.length} PDF files · ${totalP} total pages`);
    } else {
      updateStatus(`${primary.name} · ${primary.pageCount} pages · ${formatBytes(primary.size)}`);
    }
  }, [files, isMultiFile, primary, updateStatus]);

  const parseLoadedPdf = useCallback(async (file: File): Promise<LoadedPdfFile> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pageCount = 0;
    let fields = 0;
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      pageCount = doc.getPageCount();
      try {
        fields = doc.getForm().getFields().length;
      } catch {
        fields = 0;
      }
    } catch {
      const jsDoc = await loadPdfJsDoc(bytes);
      pageCount = jsDoc.numPages;
      await jsDoc.destroy();
    }
    setFormFieldCount(fields);
    return {
      id: uid(),
      name: file.name,
      size: file.size,
      bytes,
      pageCount,
      rangeSpec: '',
    };
  }, []);

  const ingestPrimaryFiles = useCallback(
    async (incoming: File[]) => {
      const pdfs = incoming.filter(
        (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
      );
      if (!pdfs.length) {
        showToast('Please select valid PDF files');
        return;
      }
      setProcessing(true);
      try {
        const parsed: LoadedPdfFile[] = [];
        for (const f of pdfs) {
          void registerFile(f);
          parsed.push(await parseLoadedPdf(f));
        }
        if (isMultiFile) {
          setFiles((prev) => [...prev, ...parsed]);
        } else {
          setFiles([parsed[0]]);
          setPreviewPage(1);
          setRedactions([]);
          setResultInfo(null);
          if (parsed[0].pageCount >= 2) {
            const half = Math.ceil(parsed[0].pageCount / 2);
            setSplitRanges(`1-${half}; ${half + 1}-${parsed[0].pageCount}`);
          } else {
            setSplitRanges('1');
          }
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to read PDF');
      } finally {
        setProcessing(false);
      }
    },
    [isMultiFile, parseLoadedPdf, registerFile, showToast]
  );

  const ingestSecondaryFile = useCallback(
    async (incoming: File[]) => {
      const f = incoming[0];
      if (!f) return;
      try {
        void registerFile(f);
        const parsed = await parseLoadedPdf(f);
        setSecondaryFile(parsed);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to read second PDF');
      }
    },
    [parseLoadedPdf, registerFile, showToast]
  );

  useEffect(() => {
    if (initialFile && consumedInitialRef.current !== initialFile) {
      consumedInitialRef.current = initialFile;
      void ingestPrimaryFiles([initialFile]);
    }
  }, [initialFile, ingestPrimaryFiles]);

  // Render preview page for visual modes (redact, crop, watermark, page-numbers, etc.)
  const needsVisualPreview = useMemo(
    () =>
      [
        'pdf-redact',
        'pdf-crop',
        'pdf-watermark',
        'pdf-page-numbers',
        'pdf-header-footer',
        'pdf-add-date',
        'pdf-bates',
      ].includes(mode),
    [mode]
  );

  useEffect(() => {
    if (!primary || !needsVisualPreview) {
      setPreviewUrl('');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const jsDoc = await loadPdfJsDoc(primary.bytes, currentPassword || undefined);
        try {
          const safeIdx = Math.min(Math.max(1, previewPage), jsDoc.numPages);
          const page = await jsDoc.getPage(safeIdx);
          const baseVp = page.getViewport({ scale: 1 });
          const { canvas } = await renderPdfPageToCanvas(page, 1.5);
          if (!cancelled) {
            setPreviewDims({ w: baseVp.width, h: baseVp.height });
            setPreviewUrl(canvas.toDataURL('image/png'));
          }
        } finally {
          await jsDoc.destroy();
        }
      } catch {
        if (!cancelled) setPreviewUrl('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentPassword, needsVisualPreview, previewPage, primary]);

  // Redact text search helper
  const handleFindAndRedactText = async () => {
    if (!primary || !redactSearch.trim()) return;
    const needle = redactSearch.trim().toLowerCase();
    setProcessing(true);
    try {
      const jsDoc = await loadPdfJsDoc(primary.bytes);
      const found: RedactRect[] = [];
      try {
        for (let p = 1; p <= jsDoc.numPages; p++) {
          const page = await jsDoc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          for (const item of content.items) {
            if (!('str' in item) || !item.str) continue;
            if (item.str.toLowerCase().includes(needle)) {
              const tx = item.transform; // [a, b, c, d, e, f]
              const xPt = tx[4];
              const yPt = tx[5];
              const itemW = Math.max(10, item.width);
              const itemH = Math.max(10, item.height || Math.abs(tx[3]) || 12);
              const [vx1, vy1] = vp.convertToViewportPoint(xPt, yPt + itemH);
              const [vx2, vy2] = vp.convertToViewportPoint(xPt + itemW, yPt - 2);
              const left = Math.min(vx1, vx2) / vp.width;
              const top = Math.min(vy1, vy2) / vp.height;
              const w = Math.abs(vx2 - vx1) / vp.width;
              const h = Math.abs(vy2 - vy1) / vp.height;
              found.push({
                id: uid(),
                pageIndex: p - 1,
                x: Math.max(0, left),
                y: Math.max(0, top),
                w: Math.min(1 - Math.max(0, left), w),
                h: Math.min(1 - Math.max(0, top), h),
              });
            }
          }
        }
      } finally {
        await jsDoc.destroy();
      }
      if (found.length) {
        setRedactions((prev) => [...prev, ...found]);
        showToast(`Marked ${found.length} match${found.length === 1 ? '' : 'es'} for redaction`);
      } else {
        showToast(`No matches found for "${redactSearch}"`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Text search failed');
    } finally {
      setProcessing(false);
    }
  };

  // Main execution handler across all 20 modes
  const runOperation = useCallback(async () => {
    if (!primary) return;
    setProcessing(true);
    setResultInfo(null);
    const baseName = primary.name.replace(/\.pdf$/i, '');
    updateStatus(`Processing ${tool.title}…`);

    try {
      if (mode === 'pdf-merge') {
        const outDoc = await PDFDocument.create();
        for (const f of files) {
          const src = await PDFDocument.load(f.bytes, { ignoreEncryption: true });
          const indices = parsePageRange(f.rangeSpec, src.getPageCount()).map((n) => n - 1);
          const copied = await outDoc.copyPages(src, indices);
          copied.forEach((p) => outDoc.addPage(p));
        }
        const bytes = await outDoc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `merged-${files.length}-files.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: outDoc.getPageCount() });
        showToast(`Merged ${outDoc.getPageCount()} pages`);
        return;
      }

      if (mode === 'pdf-split') {
        const src = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const total = src.getPageCount();
        let groups: number[][] = [];
        if (splitMethod === 'each') {
          groups = Array.from({ length: total }, (_, i) => [i + 1]);
        } else if (splitMethod === 'every') {
          const step = Math.max(1, splitEveryN);
          for (let i = 1; i <= total; i += step) {
            const grp: number[] = [];
            for (let k = i; k < i + step && k <= total; k++) grp.push(k);
            groups.push(grp);
          }
        } else {
          groups = parsePageRangeGroups(splitRanges, total);
        }
        if (!groups.length) throw new Error('No valid pages specified to split');

        if (groups.length === 1) {
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, groups[0].map((n) => n - 1));
          copied.forEach((p) => out.addPage(p));
          const bytes = await out.save({ useObjectStreams: true });
          const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
          const outName = `${baseName}-split.pdf`;
          triggerBlobDownload(blob, outName);
          setResultInfo({ name: outName, size: blob.size, pages: out.getPageCount() });
        } else {
          const zip = new JSZip();
          for (let g = 0; g < groups.length; g++) {
            const out = await PDFDocument.create();
            const copied = await out.copyPages(src, groups[g].map((n) => n - 1));
            copied.forEach((p) => out.addPage(p));
            const bytes = await out.save({ useObjectStreams: true });
            zip.file(`${baseName}-part-${String(g + 1).padStart(2, '0')}.pdf`, bytes);
          }
          const zipBlob = await zip.generateAsync({ type: 'blob' });
          const outName = `${baseName}-split-${groups.length}-parts.zip`;
          triggerBlobDownload(zipBlob, outName);
          setResultInfo({ name: outName, size: zipBlob.size, note: `${groups.length} PDFs in ZIP` });
        }
        showToast(`Split into ${groups.length} PDF${groups.length === 1 ? '' : 's'}`);
        return;
      }

      if (mode === 'pdf-compress') {
        let outBytes: Uint8Array;
        if (compressMode === 'structural') {
          const doc = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
          doc.setTitle('');
          doc.setAuthor('');
          doc.setSubject('');
          doc.setKeywords([]);
          doc.setProducer('');
          doc.setCreator('');
          outBytes = await doc.save({ useObjectStreams: true });
        } else {
          outBytes = await renderRasterizedPdf(primary.bytes, {
            scale: compressScale,
            jpegQuality: compressQuality / 100,
          });
        }
        const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
        const outName = `${baseName}-compressed.pdf`;
        triggerBlobDownload(blob, outName);
        const pct = Math.round(((primary.size - blob.size) / Math.max(1, primary.size)) * 100);
        setResultInfo({
          name: outName,
          size: blob.size,
          pages: primary.pageCount,
          note: pct >= 0 ? `Reduced by ${pct}% (${formatBytes(primary.size)} → ${formatBytes(blob.size)})` : `Output ${formatBytes(blob.size)} (original was ${formatBytes(primary.size)})`,
        });
        showToast(`Saved ${outName}`);
        return;
      }

      if (mode === 'pdf-redact') {
        if (!redactions.length) throw new Error('Draw or search at least one redaction box first');
        const outDoc = await PDFDocument.create();
        const affectedPages = new Set(redactions.map((r) => r.pageIndex));

        if (redactFlatten) {
          const jsDoc = await loadPdfJsDoc(primary.bytes);
          const srcPdf = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
          try {
            for (let i = 0; i < jsDoc.numPages; i++) {
              if (affectedPages.has(i)) {
                const jsPage = await jsDoc.getPage(i + 1);
                const origVp = jsPage.getViewport({ scale: 1 });
                const { canvas } = await renderPdfPageToCanvas(jsPage, 2);
                const ctx = canvas.getContext('2d')!;
                ctx.fillStyle = '#000000';
                for (const rect of redactions.filter((r) => r.pageIndex === i)) {
                  ctx.fillRect(
                    rect.x * canvas.width,
                    rect.y * canvas.height,
                    rect.w * canvas.width,
                    rect.h * canvas.height
                  );
                }
                const blob = await canvasToBlob(canvas, 'image/png');
                const img = await outDoc.embedPng(new Uint8Array(await blob.arrayBuffer()));
                const page = outDoc.addPage([origVp.width, origVp.height]);
                page.drawImage(img, { x: 0, y: 0, width: origVp.width, height: origVp.height });
              } else {
                const [copied] = await outDoc.copyPages(srcPdf, [i]);
                outDoc.addPage(copied);
              }
            }
          } finally {
            await jsDoc.destroy();
          }
        } else {
          const srcPdf = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
          const copied = await outDoc.copyPages(srcPdf, srcPdf.getPageIndices());
          copied.forEach((page, i) => {
            outDoc.addPage(page);
            const { width, height } = page.getSize();
            for (const rect of redactions.filter((r) => r.pageIndex === i)) {
              page.drawRectangle({
                x: rect.x * width,
                y: (1 - rect.y - rect.h) * height,
                width: rect.w * width,
                height: rect.h * height,
                color: rgb(0, 0, 0),
              });
            }
          });
        }
        const bytes = await outDoc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-redacted.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: outDoc.getPageCount(), note: `${redactions.length} redaction boxes burned` });
        showToast(`Redacted ${redactions.length} regions`);
        return;
      }

      if (
        mode === 'pdf-watermark' ||
        mode === 'pdf-page-numbers' ||
        mode === 'pdf-header-footer' ||
        mode === 'pdf-add-date' ||
        mode === 'pdf-bates'
      ) {
        const doc = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const font = await getStandardFont(doc, 'sans');
        const boldFont = await getStandardFont(doc, 'bold');
        const total = doc.getPageCount();
        const targetSet = new Set(parsePageRange(stampRange, total));
        const todayStr = new Date().toISOString().slice(0, 10);

        for (let i = 0; i < total; i++) {
          const pageNum = i + 1;
          if (!targetSet.has(pageNum)) continue;
          const page = doc.getPage(i);
          const { width, height } = page.getSize();

          if (mode === 'pdf-watermark') {
            await drawWatermarkOnPage(page, boldFont, {
              text: wmText,
              opacity: wmOpacity,
              fontSize: wmSize,
              rotationDeg: wmAngle,
              colorHex: wmColor,
              tiled: wmTiled,
            });
          } else if (mode === 'pdf-page-numbers') {
            const displayNum = numStart + i;
            const totalDisp = numStart + total - 1;
            const label =
              numFormat === 'n'
                ? `${displayNum}`
                : numFormat === 'n/total'
                ? `${displayNum} / ${totalDisp}`
                : `Page ${displayNum} of ${totalDisp}`;
            const tw = font.widthOfTextAtSize(label, stampFontSize);
            const pos = computeTextXY(placement, width, height, tw, stampFontSize, stampMargin);
            page.drawText(label, {
              x: pos.x,
              y: pos.y,
              size: stampFontSize,
              font,
              color: hexToRgbColor(stampColor),
            });
          } else if (mode === 'pdf-add-date') {
            const label = safeWinAnsi(`${datePrefix}${dateText}`);
            const tw = font.widthOfTextAtSize(label, stampFontSize);
            const pos = computeTextXY(placement, width, height, tw, stampFontSize, stampMargin);
            page.drawText(label, {
              x: pos.x,
              y: pos.y,
              size: stampFontSize,
              font,
              color: hexToRgbColor(stampColor),
            });
          } else if (mode === 'pdf-bates') {
            const num = batesStart + i;
            const padded = String(num).padStart(batesDigits, '0');
            const label = safeWinAnsi(`${batesPrefix}${padded}${batesSuffix}`);
            const tw = boldFont.widthOfTextAtSize(label, stampFontSize);
            const pos = computeTextXY(placement, width, height, tw, stampFontSize, stampMargin);
            page.drawText(label, {
              x: pos.x,
              y: pos.y,
              size: stampFontSize,
              font: boldFont,
              color: hexToRgbColor(stampColor),
            });
          } else if (mode === 'pdf-header-footer') {
            const sub = (tpl: string) =>
              safeWinAnsi(
                tpl
                  .replace(/\{page\}/gi, String(pageNum))
                  .replace(/\{total\}/gi, String(total))
                  .replace(/\{date\}/gi, todayStr)
              );
            const slots: { text: string; corner: PlacementCorner }[] = [
              { text: sub(hdrLeft), corner: 'top-left' },
              { text: sub(hdrCenter), corner: 'top-center' },
              { text: sub(hdrRight), corner: 'top-right' },
              { text: sub(ftrLeft), corner: 'bottom-left' },
              { text: sub(ftrCenter), corner: 'bottom-center' },
              { text: sub(ftrRight), corner: 'bottom-right' },
            ];
            for (const s of slots) {
              if (!s.text.trim()) continue;
              const tw = font.widthOfTextAtSize(s.text, stampFontSize);
              const pos = computeTextXY(s.corner, width, height, tw, stampFontSize, stampMargin);
              page.drawText(s.text, {
                x: pos.x,
                y: pos.y,
                size: stampFontSize,
                font,
                color: hexToRgbColor(stampColor),
              });
            }
          }
        }
        const bytes = await doc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-${mode.replace('pdf-', '')}.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: total });
        showToast(`Saved ${outName}`);
        return;
      }

      if (mode === 'pdf-flatten') {
        let outBytes: Uint8Array;
        if (flattenRasterize) {
          outBytes = await renderRasterizedPdf(primary.bytes, { scale: 2, jpegQuality: 0.92 });
        } else {
          const doc = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
          try {
            doc.getForm().flatten();
          } catch {
            // Document may have no AcroForm
          }
          outBytes = await doc.save({ useObjectStreams: true });
        }
        const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
        const outName = `${baseName}-flattened.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({
          name: outName,
          size: blob.size,
          pages: primary.pageCount,
          note: flattenRasterize ? 'Rasterized all layers to flat pages' : 'Flattened interactive form fields',
        });
        showToast(`Saved ${outName}`);
        return;
      }

      if (mode === 'pdf-n-up' || mode === 'pdf-booklet') {
        const src = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();
        const preset = PDF_PAGE_PRESETS.find((p) => p.id === sheetPreset) ?? PDF_PAGE_PRESETS[0];
        const sheetW = sheetLandscape ? Math.max(preset.width, preset.height) : Math.min(preset.width, preset.height);
        const sheetH = sheetLandscape ? Math.min(preset.width, preset.height) : Math.max(preset.width, preset.height);

        const embeddedPages = await outDoc.embedPdf(src, src.getPageIndices());

        if (mode === 'pdf-booklet') {
          // Pad to multiple of 4
          const total = embeddedPages.length;
          const paddedTotal = Math.ceil(total / 4) * 4;
          const sheets = paddedTotal / 4;
          const margin = 16;
          const gap = 12;
          const cellW = (sheetW - margin * 2 - gap) / 2;
          const cellH = sheetH - margin * 2;

          const drawSlot = (pageIdx1Based: number, sheet: ReturnType<PDFDocument['addPage']>, col: 0 | 1) => {
            if (pageIdx1Based < 1 || pageIdx1Based > total) return;
            const ep = embeddedPages[pageIdx1Based - 1];
            const scale = Math.min(cellW / ep.width, cellH / ep.height);
            const dw = ep.width * scale;
            const dh = ep.height * scale;
            const cx = margin + col * (cellW + gap) + (cellW - dw) / 2;
            const cy = margin + (cellH - dh) / 2;
            sheet.drawPage(ep, { x: cx, y: cy, width: dw, height: dh });
          };

          for (let s = 0; s < sheets; s++) {
            // Front of sheet: [paddedTotal - 2*s, 1 + 2*s]
            const front = outDoc.addPage([sheetW, sheetH]);
            drawSlot(paddedTotal - 2 * s, front, 0);
            drawSlot(1 + 2 * s, front, 1);
            // Back of sheet: [2 + 2*s, paddedTotal - 1 - 2*s]
            const back = outDoc.addPage([sheetW, sheetH]);
            drawSlot(2 + 2 * s, back, 0);
            drawSlot(paddedTotal - 1 - 2 * s, back, 1);
          }
        } else {
          const cols = nUpCount === 2 ? (sheetLandscape ? 2 : 1) : nUpCount === 4 ? 2 : nUpCount === 6 ? (sheetLandscape ? 3 : 2) : 3;
          const rows = Math.ceil(nUpCount / cols);
          const margin = 18;
          const cellW = (sheetW - margin * 2 - nUpGap * (cols - 1)) / cols;
          const cellH = (sheetH - margin * 2 - nUpGap * (rows - 1)) / rows;

          for (let i = 0; i < embeddedPages.length; i += nUpCount) {
            const sheet = outDoc.addPage([sheetW, sheetH]);
            for (let k = 0; k < nUpCount && i + k < embeddedPages.length; k++) {
              const ep = embeddedPages[i + k];
              const col = k % cols;
              const row = Math.floor(k / cols);
              const boxX = margin + col * (cellW + nUpGap);
              const boxY = sheetH - margin - (row + 1) * cellH - row * nUpGap;
              const scale = Math.min(cellW / ep.width, cellH / ep.height);
              const dw = ep.width * scale;
              const dh = ep.height * scale;
              sheet.drawPage(ep, {
                x: boxX + (cellW - dw) / 2,
                y: boxY + (cellH - dh) / 2,
                width: dw,
                height: dh,
              });
              if (nUpBorder) {
                sheet.drawRectangle({
                  x: boxX,
                  y: boxY,
                  width: cellW,
                  height: cellH,
                  borderWidth: 0.75,
                  borderColor: rgb(0.65, 0.65, 0.65),
                });
              }
            }
          }
        }
        const bytes = await outDoc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-${mode === 'pdf-booklet' ? 'booklet' : `${nUpCount}up`}.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: outDoc.getPageCount() });
        showToast(`Created ${outDoc.getPageCount()} imposed sheets`);
        return;
      }

      if (mode === 'pdf-crop') {
        const doc = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const targetSet = new Set(parsePageRange(stampRange, doc.getPageCount()));
        for (let i = 0; i < doc.getPageCount(); i++) {
          if (!targetSet.has(i + 1)) continue;
          const page = doc.getPage(i);
          const { width, height } = page.getSize();
          const newW = Math.max(36, width - cropLeft - cropRight);
          const newH = Math.max(36, height - cropBottom - cropTop);
          page.setCropBox(cropLeft, cropBottom, newW, newH);
          page.setMediaBox(cropLeft, cropBottom, newW, newH);
        }
        const bytes = await doc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-cropped.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: doc.getPageCount() });
        showToast(`Cropped ${targetSet.size} pages`);
        return;
      }

      if (mode === 'pdf-resize') {
        const src = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();
        const preset = PDF_PAGE_PRESETS.find((p) => p.id === sheetPreset);
        const rawW = preset ? preset.width : Math.max(72, customW);
        const rawH = preset ? preset.height : Math.max(72, customH);
        const targetW = sheetLandscape ? Math.max(rawW, rawH) : Math.min(rawW, rawH);
        const targetH = sheetLandscape ? Math.min(rawW, rawH) : Math.max(rawW, rawH);

        const embeddedPages = await outDoc.embedPdf(src, src.getPageIndices());
        for (const ep of embeddedPages) {
          const page = outDoc.addPage([targetW, targetH]);
          let dw = targetW;
          let dh = targetH;
          if (resizeFit === 'fit') {
            const s = Math.min(targetW / ep.width, targetH / ep.height);
            dw = ep.width * s;
            dh = ep.height * s;
          } else if (resizeFit === 'fill') {
            const s = Math.max(targetW / ep.width, targetH / ep.height);
            dw = ep.width * s;
            dh = ep.height * s;
          }
          page.drawPage(ep, {
            x: (targetW - dw) / 2,
            y: (targetH - dh) / 2,
            width: dw,
            height: dh,
          });
        }
        const bytes = await outDoc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-resized.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: outDoc.getPageCount() });
        showToast(`Resized ${outDoc.getPageCount()} pages`);
        return;
      }

      if (mode === 'pdf-margins') {
        const src = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();
        const embeddedPages = await outDoc.embedPdf(src, src.getPageIndices());
        for (const ep of embeddedPages) {
          if (marginMode === 'expand') {
            const nw = ep.width + cropLeft + cropRight;
            const nh = ep.height + cropTop + cropBottom;
            const page = outDoc.addPage([nw, nh]);
            page.drawPage(ep, { x: cropLeft, y: cropBottom, width: ep.width, height: ep.height });
          } else {
            const page = outDoc.addPage([ep.width, ep.height]);
            const innerW = Math.max(36, ep.width - cropLeft - cropRight);
            const innerH = Math.max(36, ep.height - cropTop - cropBottom);
            const s = Math.min(innerW / ep.width, innerH / ep.height);
            const dw = ep.width * s;
            const dh = ep.height * s;
            page.drawPage(ep, {
              x: cropLeft + (innerW - dw) / 2,
              y: cropBottom + (innerH - dh) / 2,
              width: dw,
              height: dh,
            });
          }
        }
        const bytes = await outDoc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-margins.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: outDoc.getPageCount() });
        showToast(`Updated margins on ${outDoc.getPageCount()} pages`);
        return;
      }

      if (mode === 'pdf-interleave') {
        if (!secondaryFile) throw new Error('Upload a second PDF (PDF B) to interleave');
        const docA = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
        const docB = await PDFDocument.load(secondaryFile.bytes, { ignoreEncryption: true });
        const outDoc = await PDFDocument.create();
        const countA = docA.getPageCount();
        const countB = docB.getPageCount();
        const maxLen = Math.max(countA, countB);

        for (let i = 0; i < maxLen; i++) {
          if (i < countA) {
            const [pa] = await outDoc.copyPages(docA, [i]);
            outDoc.addPage(pa);
          }
          if (i < countB) {
            const bIdx = reverseB ? countB - 1 - i : i;
            const [pb] = await outDoc.copyPages(docB, [bIdx]);
            outDoc.addPage(pb);
          }
        }
        const bytes = await outDoc.save({ useObjectStreams: true });
        const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
        const outName = `${baseName}-interleaved.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({ name: outName, size: blob.size, pages: outDoc.getPageCount() });
        showToast(`Interleaved ${outDoc.getPageCount()} pages`);
        return;
      }

      if (mode === 'pdf-protect' || mode === 'pdf-restrict') {
        if (mode === 'pdf-protect' && !userPassword && !ownerPassword) {
          throw new Error('Enter a user password or owner password');
        }
        if (mode === 'pdf-restrict' && !ownerPassword) {
          throw new Error('Enter an owner password to enforce permissions');
        }
        const encBytes = await encryptPdfBytes(primary.bytes, {
          userPassword: mode === 'pdf-protect' ? userPassword : '',
          ownerPassword: ownerPassword || userPassword,
          permissions: perms,
        });
        const blob = new Blob([new Uint8Array(encBytes)], { type: 'application/pdf' });
        const outName = `${baseName}-${mode === 'pdf-protect' ? 'protected' : 'restricted'}.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({
          name: outName,
          size: blob.size,
          pages: primary.pageCount,
          note: 'Encrypted with PDF Standard RC4-128 security handler',
        });
        showToast(`Saved ${outName}`);
        return;
      }

      if (mode === 'pdf-unlock') {
        let outBytes: Uint8Array;
        let isStreamEncrypted = false;
        try {
          const check = await PDFDocument.load(primary.bytes, { ignoreEncryption: false });
          void check;
        } catch {
          isStreamEncrypted = true;
        }

        if (!isStreamEncrypted) {
          const doc = await PDFDocument.load(primary.bytes, { ignoreEncryption: true });
          outBytes = await doc.save({ useObjectStreams: true });
        } else {
          // Try pdf-lib ignoreEncryption first only if unencrypted streams; otherwise decrypt cleanly via pdfjs-dist with password
          outBytes = await renderRasterizedPdf(primary.bytes, {
            scale: 2,
            jpegQuality: 0.92,
            password: currentPassword || undefined,
          });
        }
        const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
        const outName = `${baseName}-unlocked.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({
          name: outName,
          size: blob.size,
          pages: primary.pageCount,
          note: 'Encryption & restrictions removed',
        });
        showToast(`Unlocked ${outName}`);
        return;
      }

      if (mode === 'pdf-change-password') {
        if (!userPassword && !ownerPassword) {
          throw new Error('Enter a new user or owner password');
        }
        let unlockedBytes: Uint8Array;
        let isStreamEncrypted = false;
        try {
          await PDFDocument.load(primary.bytes, { ignoreEncryption: false });
        } catch {
          isStreamEncrypted = true;
        }
        if (!isStreamEncrypted) {
          unlockedBytes = primary.bytes;
        } else {
          unlockedBytes = await renderRasterizedPdf(primary.bytes, {
            scale: 2,
            jpegQuality: 0.92,
            password: currentPassword || undefined,
          });
        }
        const encBytes = await encryptPdfBytes(unlockedBytes, {
          userPassword,
          ownerPassword: ownerPassword || userPassword,
          permissions: perms,
        });
        const blob = new Blob([new Uint8Array(encBytes)], { type: 'application/pdf' });
        const outName = `${baseName}-rekeyed.pdf`;
        triggerBlobDownload(blob, outName);
        setResultInfo({
          name: outName,
          size: blob.size,
          pages: primary.pageCount,
          note: 'Password updated with RC4-128 encryption',
        });
        showToast(`Saved ${outName}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Operation failed';
      showToast(msg);
      updateStatus(`Error: ${msg}`);
    } finally {
      setProcessing(false);
    }
  }, [
    batesDigits,
    batesPrefix,
    batesStart,
    batesSuffix,
    compressMode,
    compressQuality,
    compressScale,
    cropBottom,
    cropLeft,
    cropRight,
    cropTop,
    currentPassword,
    customH,
    customW,
    datePrefix,
    dateText,
    files,
    flattenRasterize,
    ftrCenter,
    ftrLeft,
    ftrRight,
    hdrCenter,
    hdrLeft,
    hdrRight,
    marginMode,
    mode,
    nUpBorder,
    nUpCount,
    nUpGap,
    numFormat,
    numStart,
    ownerPassword,
    perms,
    placement,
    primary,
    redactFlatten,
    redactions,
    resizeFit,
    reverseB,
    secondaryFile,
    sheetLandscape,
    sheetPreset,
    showToast,
    splitEveryN,
    splitMethod,
    splitRanges,
    stampColor,
    stampFontSize,
    stampMargin,
    stampRange,
    tool.title,
    updateStatus,
    userPassword,
    wmAngle,
    wmColor,
    wmOpacity,
    wmSize,
    wmText,
    wmTiled,
  ]);

  useEffect(() => {
    if (!onRegisterActions) return;
    if (!primary) {
      onRegisterActions(null);
      return;
    }
    onRegisterActions(
      <BrutalButton
        size="sm"
        variant="primary"
        disabled={processing}
        onClick={() => void runOperation()}
      >
        <Download className="h-3.5 w-3.5" />
        <span>{processing ? 'Working…' : 'Run & Download'}</span>
      </BrutalButton>
    );
  }, [onRegisterActions, primary, processing, runOperation]);

  const meta = ASSEMBLY_LABELS[mode] ?? { badge: mode.toUpperCase(), desc: tool.description };

  return (
    <div className="space-y-4">
      <input
        ref={extraInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple={isMultiFile}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void ingestPrimaryFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
      />

      <BrutalCard className="flex flex-wrap items-center justify-between gap-3 bg-[var(--cat-tint)] p-3.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="rounded bg-[var(--ink)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--surface)]">
              {meta.badge}
            </span>
            {primary && (
              <span className="font-mono text-xs font-bold text-[var(--ink-2)]">
                {isMultiFile
                  ? `${files.length} files (${files.reduce((a, f) => a + f.pageCount, 0)} pages)`
                  : `${primary.name} · ${primary.pageCount}p · ${formatBytes(primary.size)}`}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--ink-2)]">{meta.desc}</p>
        </div>
        {primary && (
          <div className="flex items-center gap-2">
            <BrutalButton size="sm" onClick={() => extraInputRef.current?.click()}>
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{isMultiFile ? 'Add PDFs' : 'Replace PDF'}</span>
            </BrutalButton>
            <BrutalButton
              size="sm"
              variant="primary"
              disabled={processing}
              onClick={() => void runOperation()}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{processing ? 'Processing…' : 'Process & Download'}</span>
            </BrutalButton>
          </div>
        )}
      </BrutalCard>

      {!primary ? (
        <FileDropzone
          accept=".pdf,application/pdf"
          multiple={isMultiFile}
          title={isMultiFile ? 'Drop PDF files to merge' : 'Drop your PDF file here'}
          subtitle="Processed locally in your browser · nothing uploaded"
          onFiles={(f) => void ingestPrimaryFiles(f)}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Controls Column */}
          <div className={needsVisualPreview ? 'space-y-4 lg:col-span-5' : 'space-y-4 lg:col-span-12'}>
            <BrutalCard className="space-y-4 p-4">
              {mode === 'pdf-merge' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="mono-label text-[var(--ink-2)]">PDF Queue ({files.length})</span>
                    <BrutalButton size="sm" onClick={() => extraInputRef.current?.click()}>
                      <FilePlus2 className="h-3.5 w-3.5" />
                      Add More PDFs
                    </BrutalButton>
                  </div>
                  <div className="space-y-2">
                    {files.map((f, idx) => (
                      <div
                        key={f.id}
                        className="flex flex-wrap items-center gap-2 rounded-[var(--r)] border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-2.5"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--ink)] font-mono text-xs font-black text-[var(--surface)]">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold">{f.name}</div>
                          <div className="font-mono text-[11px] text-[var(--ink-3)]">
                            {f.pageCount} pages · {formatBytes(f.size)}
                          </div>
                        </div>
                        <input
                          type="text"
                          value={f.rangeSpec}
                          onChange={(e) =>
                            setFiles((prev) =>
                              prev.map((x) => (x.id === f.id ? { ...x, rangeSpec: e.target.value } : x))
                            )
                          }
                          placeholder="All pages (e.g. 1-3,5)"
                          className="brutal-input w-36 text-xs"
                        />
                        <div className="flex items-center gap-1">
                          <BrutalButton
                            size="sm"
                            disabled={idx === 0}
                            onClick={() =>
                              setFiles((prev) => {
                                const next = [...prev];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                return next;
                              })
                            }
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </BrutalButton>
                          <BrutalButton
                            size="sm"
                            disabled={idx === files.length - 1}
                            onClick={() =>
                              setFiles((prev) => {
                                const next = [...prev];
                                [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                return next;
                              })
                            }
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </BrutalButton>
                          <BrutalButton
                            size="sm"
                            variant="danger"
                            onClick={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </BrutalButton>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {mode === 'pdf-split' && (
                <div className="space-y-3">
                  <BrutalSelect
                    label="Split Strategy"
                    value={splitMethod}
                    onChange={(e) => setSplitMethod(e.target.value as 'ranges' | 'every' | 'each')}
                  >
                    <option value="ranges">By page range groups (semicolon-separated)</option>
                    <option value="every">Every N pages into chunks</option>
                    <option value="each">Every single page into separate PDFs (ZIP)</option>
                  </BrutalSelect>
                  {splitMethod === 'ranges' && (
                    <BrutalInput
                      label={`Range groups (1–${primary.pageCount}, separate output PDFs with ";")`}
                      value={splitRanges}
                      onChange={(e) => setSplitRanges(e.target.value)}
                      placeholder="1-3; 4-6; 7"
                    />
                  )}
                  {splitMethod === 'every' && (
                    <BrutalSlider
                      label="Pages per output file"
                      value={splitEveryN}
                      min={1}
                      max={Math.max(1, primary.pageCount)}
                      onChange={setSplitEveryN}
                    />
                  )}
                </div>
              )}

              {mode === 'pdf-compress' && (
                <div className="space-y-3">
                  <BrutalSelect
                    label="Compression Mode"
                    value={compressMode}
                    onChange={(e) => setCompressMode(e.target.value as 'raster' | 'structural')}
                  >
                    <option value="raster">Rasterize & Re-compress Images (Maximum size savings)</option>
                    <option value="structural">Lossless Structural Clean + Object Streams (Preserves vectors)</option>
                  </BrutalSelect>
                  {compressMode === 'raster' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <BrutalSlider
                        label="Resolution Scale"
                        value={compressScale}
                        min={0.5}
                        max={2.0}
                        step={0.1}
                        unit="x"
                        onChange={setCompressScale}
                      />
                      <BrutalSlider
                        label="JPEG Quality"
                        value={compressQuality}
                        min={30}
                        max={95}
                        unit="%"
                        onChange={setCompressQuality}
                      />
                    </div>
                  )}
                </div>
              )}

              {mode === 'pdf-redact' && (
                <div className="space-y-3">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <BrutalInput
                        label="Search & Auto-Mark Text"
                        value={redactSearch}
                        onChange={(e) => setRedactSearch(e.target.value)}
                        placeholder="e.g. SSN, Confidential, email"
                      />
                    </div>
                    <BrutalButton size="md" onClick={() => void handleFindAndRedactText()}>
                      <Search className="h-4 w-4" />
                      Find
                    </BrutalButton>
                  </div>
                  <BrutalToggle
                    label="Flatten redacted pages to images"
                    description="Destroys underlying text streams on redacted pages so text cannot be copied."
                    checked={redactFlatten}
                    onChange={setRedactFlatten}
                  />
                  <div className="flex items-center justify-between border-t border-[var(--line-soft)] pt-2 text-xs">
                    <span className="font-mono font-bold">
                      {redactions.length} redaction box{redactions.length === 1 ? '' : 'es'} total
                    </span>
                    <BrutalButton
                      size="sm"
                      variant="danger"
                      disabled={redactions.length === 0}
                      onClick={() => setRedactions([])}
                    >
                      Clear Boxes
                    </BrutalButton>
                  </div>
                </div>
              )}

              {mode === 'pdf-watermark' && (
                <div className="space-y-3">
                  <BrutalInput label="Watermark Text" value={wmText} onChange={(e) => setWmText(e.target.value)} />
                  <BrutalSlider
                    label="Opacity"
                    value={Math.round(wmOpacity * 100)}
                    min={5}
                    max={95}
                    unit="%"
                    onChange={(v) => setWmOpacity(v / 100)}
                  />
                  <BrutalSlider label="Angle" value={wmAngle} min={-90} max={90} unit="°" onChange={setWmAngle} />
                  <BrutalSlider label="Font Size" value={wmSize} min={14} max={120} unit="pt" onChange={setWmSize} />
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <span>Color</span>
                      <input
                        type="color"
                        value={wmColor}
                        onChange={(e) => setWmColor(e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                      />
                    </label>
                    <BrutalToggle label="Tile across page" checked={wmTiled} onChange={setWmTiled} />
                  </div>
                  <BrutalInput
                    label="Page Range (optional)"
                    value={stampRange}
                    onChange={(e) => setStampRange(e.target.value)}
                    placeholder="All pages (or e.g. 1-3, 5)"
                  />
                </div>
              )}

              {(mode === 'pdf-page-numbers' ||
                mode === 'pdf-add-date' ||
                mode === 'pdf-bates' ||
                mode === 'pdf-header-footer') && (
                <div className="space-y-3">
                  {mode === 'pdf-page-numbers' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <BrutalSelect
                        label="Number Format"
                        value={numFormat}
                        onChange={(e) =>
                          setNumFormat(e.target.value as 'n' | 'n/total' | 'page-n-of-total')
                        }
                      >
                        <option value="page-n-of-total">Page 1 of N</option>
                        <option value="n/total">1 / N</option>
                        <option value="n">1</option>
                      </BrutalSelect>
                      <BrutalInput
                        label="Start Number"
                        type="number"
                        value={numStart}
                        onChange={(e) => setNumStart(Number(e.target.value) || 1)}
                      />
                    </div>
                  )}

                  {mode === 'pdf-add-date' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <BrutalInput
                        label="Prefix"
                        value={datePrefix}
                        onChange={(e) => setDatePrefix(e.target.value)}
                      />
                      <BrutalInput
                        label="Date Text"
                        value={dateText}
                        onChange={(e) => setDateText(e.target.value)}
                      />
                    </div>
                  )}

                  {mode === 'pdf-bates' && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <BrutalInput label="Prefix" value={batesPrefix} onChange={(e) => setBatesPrefix(e.target.value)} />
                      <BrutalInput label="Suffix" value={batesSuffix} onChange={(e) => setBatesSuffix(e.target.value)} />
                      <BrutalInput
                        label="Start Number"
                        type="number"
                        value={batesStart}
                        onChange={(e) => setBatesStart(Math.max(0, Number(e.target.value) || 0))}
                      />
                      <BrutalSlider label="Zero-Pad Digits" value={batesDigits} min={3} max={9} onChange={setBatesDigits} />
                    </div>
                  )}

                  {mode === 'pdf-header-footer' && (
                    <div className="space-y-2">
                      <div className="text-xs text-[var(--ink-3)]">
                        Placeholders: <code>{'{page}'}</code>, <code>{'{total}'}</code>, <code>{'{date}'}</code>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <BrutalInput label="Header Left" value={hdrLeft} onChange={(e) => setHdrLeft(e.target.value)} />
                        <BrutalInput label="Header Center" value={hdrCenter} onChange={(e) => setHdrCenter(e.target.value)} />
                        <BrutalInput label="Header Right" value={hdrRight} onChange={(e) => setHdrRight(e.target.value)} />
                        <BrutalInput label="Footer Left" value={ftrLeft} onChange={(e) => setFtrLeft(e.target.value)} />
                        <BrutalInput label="Footer Center" value={ftrCenter} onChange={(e) => setFtrCenter(e.target.value)} />
                        <BrutalInput label="Footer Right" value={ftrRight} onChange={(e) => setFtrRight(e.target.value)} />
                      </div>
                    </div>
                  )}

                  {mode !== 'pdf-header-footer' && (
                    <BrutalSelect
                      label="Placement"
                      value={placement}
                      onChange={(e) => setPlacement(e.target.value as PlacementCorner)}
                    >
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-center">Top Center</option>
                      <option value="top-right">Top Right</option>
                      <option value="top-left">Top Left</option>
                    </BrutalSelect>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <BrutalSlider
                      label="Font Size"
                      value={stampFontSize}
                      min={7}
                      max={32}
                      unit="pt"
                      onChange={setStampFontSize}
                    />
                    <BrutalSlider
                      label="Margin"
                      value={stampMargin}
                      min={8}
                      max={72}
                      unit="pt"
                      onChange={setStampMargin}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <span>Color</span>
                      <input
                        type="color"
                        value={stampColor}
                        onChange={(e) => setStampColor(e.target.value)}
                        className="h-8 w-10 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)]"
                      />
                    </label>
                    <div className="flex-1">
                      <BrutalInput
                        label="Page Range (optional)"
                        value={stampRange}
                        onChange={(e) => setStampRange(e.target.value)}
                        placeholder="All pages"
                      />
                    </div>
                  </div>
                </div>
              )}

              {mode === 'pdf-flatten' && (
                <div className="space-y-3">
                  <div className="rounded border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-3 text-xs">
                    Detected interactive form fields: <strong>{formFieldCount ?? 0}</strong>
                  </div>
                  <BrutalToggle
                    label="Rasterize all pages (deep flatten)"
                    description="Converts every page into a non-editable image so annotations, layers, and hidden vectors are locked."
                    checked={flattenRasterize}
                    onChange={setFlattenRasterize}
                  />
                </div>
              )}

              {(mode === 'pdf-n-up' || mode === 'pdf-booklet') && (
                <div className="space-y-3">
                  {mode === 'pdf-n-up' && (
                    <BrutalSelect
                      label="Pages per Sheet"
                      value={nUpCount}
                      onChange={(e) => setNUpCount(Number(e.target.value) as 2 | 4 | 6 | 9)}
                    >
                      <option value={2}>2-Up (2 pages per sheet)</option>
                      <option value={4}>4-Up (2 × 2 grid)</option>
                      <option value={6}>6-Up (6 pages per sheet)</option>
                      <option value={9}>9-Up (3 × 3 grid)</option>
                    </BrutalSelect>
                  )}
                  <BrutalSelect
                    label="Output Sheet Size"
                    value={sheetPreset}
                    onChange={(e) => setSheetPreset(e.target.value)}
                  >
                    {PDF_PAGE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </BrutalSelect>
                  <BrutalToggle
                    label="Landscape sheet orientation"
                    checked={sheetLandscape}
                    onChange={setSheetLandscape}
                  />
                  {mode === 'pdf-n-up' && (
                    <>
                      <BrutalSlider label="Cell Gap" value={nUpGap} min={0} max={36} unit="pt" onChange={setNUpGap} />
                      <BrutalToggle label="Draw cell border lines" checked={nUpBorder} onChange={setNUpBorder} />
                    </>
                  )}
                </div>
              )}

              {(mode === 'pdf-crop' || mode === 'pdf-margins') && (
                <div className="space-y-3">
                  {mode === 'pdf-margins' && (
                    <BrutalSelect
                      label="Margin Mode"
                      value={marginMode}
                      onChange={(e) => setMarginMode(e.target.value as 'expand' | 'shrink')}
                    >
                      <option value="expand">Expand page size outward by margins</option>
                      <option value="shrink">Keep page size and scale content inside margins</option>
                    </BrutalSelect>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <BrutalSlider label="Top" value={cropTop} min={0} max={180} unit="pt" onChange={setCropTop} />
                    <BrutalSlider label="Bottom" value={cropBottom} min={0} max={180} unit="pt" onChange={setCropBottom} />
                    <BrutalSlider label="Left" value={cropLeft} min={0} max={180} unit="pt" onChange={setCropLeft} />
                    <BrutalSlider label="Right" value={cropRight} min={0} max={180} unit="pt" onChange={setCropRight} />
                  </div>
                  {mode === 'pdf-crop' && (
                    <BrutalInput
                      label="Apply to Page Range (optional)"
                      value={stampRange}
                      onChange={(e) => setStampRange(e.target.value)}
                      placeholder="All pages"
                    />
                  )}
                </div>
              )}

              {mode === 'pdf-resize' && (
                <div className="space-y-3">
                  <BrutalSelect
                    label="Target Page Size"
                    value={sheetPreset}
                    onChange={(e) => setSheetPreset(e.target.value)}
                  >
                    {PDF_PAGE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                    <option value="custom">Custom Dimensions (pt)</option>
                  </BrutalSelect>
                  {sheetPreset === 'custom' && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <BrutalInput
                        label="Width (pt)"
                        type="number"
                        value={customW}
                        onChange={(e) => setCustomW(Number(e.target.value) || 595)}
                      />
                      <BrutalInput
                        label="Height (pt)"
                        type="number"
                        value={customH}
                        onChange={(e) => setCustomH(Number(e.target.value) || 842)}
                      />
                    </div>
                  )}
                  <BrutalSelect
                    label="Content Scaling"
                    value={resizeFit}
                    onChange={(e) => setResizeFit(e.target.value as 'fit' | 'fill' | 'stretch')}
                  >
                    <option value="fit">Fit (preserve aspect ratio, center)</option>
                    <option value="fill">Fill (cover page, crop overflow)</option>
                    <option value="stretch">Stretch to exact bounds</option>
                  </BrutalSelect>
                  <BrutalToggle label="Landscape orientation" checked={sheetLandscape} onChange={setSheetLandscape} />
                </div>
              )}

              {mode === 'pdf-interleave' && (
                <div className="space-y-3">
                  <div className="rounded border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-3 text-xs">
                    <strong>PDF A:</strong> {primary.name} ({primary.pageCount} pages)
                  </div>
                  {!secondaryFile ? (
                    <FileDropzone
                      compact
                      accept=".pdf,application/pdf"
                      title="Drop PDF B (even / back pages)"
                      onFiles={(f) => void ingestSecondaryFile(f)}
                    />
                  ) : (
                    <div className="flex items-center justify-between rounded border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-3 text-xs">
                      <div>
                        <strong>PDF B:</strong> {secondaryFile.name} ({secondaryFile.pageCount} pages)
                      </div>
                      <BrutalButton size="sm" variant="danger" onClick={() => setSecondaryFile(null)}>
                        Change
                      </BrutalButton>
                    </div>
                  )}
                  <BrutalToggle
                    label="Reverse PDF B page order"
                    description="Enable when scanning a stack back-to-front in duplex workflows."
                    checked={reverseB}
                    onChange={setReverseB}
                  />
                </div>
              )}

              {(mode === 'pdf-protect' ||
                mode === 'pdf-unlock' ||
                mode === 'pdf-change-password' ||
                mode === 'pdf-restrict') && (
                <div className="space-y-3">
                  {(mode === 'pdf-unlock' || mode === 'pdf-change-password') && (
                    <BrutalInput
                      label="Current Password (if document requires password to open)"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Leave blank if only owner-restricted"
                    />
                  )}
                  {(mode === 'pdf-protect' || mode === 'pdf-change-password') && (
                    <BrutalInput
                      label={mode === 'pdf-change-password' ? 'New Open (User) Password' : 'Open (User) Password'}
                      type="password"
                      value={userPassword}
                      onChange={(e) => setUserPassword(e.target.value)}
                      placeholder="Password required to open PDF"
                    />
                  )}
                  {mode !== 'pdf-unlock' && (
                    <>
                      <BrutalInput
                        label={mode === 'pdf-change-password' ? 'New Owner (Permissions) Password' : 'Owner (Permissions) Password'}
                        type="password"
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder={mode === 'pdf-restrict' ? 'Required to protect restrictions' : 'Optional (defaults to user password)'}
                      />
                      <div className="space-y-2 rounded-[var(--r)] border-[1.5px] border-[var(--line-mid)] bg-[var(--field)] p-3">
                        <div className="mono-label text-[var(--ink-2)] flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Allowed Permissions
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <BrutalToggle label="Print" checked={perms.print} onChange={(v) => setPerms((p) => ({ ...p, print: v }))} />
                          <BrutalToggle label="High-Res Print" checked={perms.printHighRes} onChange={(v) => setPerms((p) => ({ ...p, printHighRes: v }))} />
                          <BrutalToggle label="Copy Text & Images" checked={perms.copy} onChange={(v) => setPerms((p) => ({ ...p, copy: v }))} />
                          <BrutalToggle label="Modify Document" checked={perms.modify} onChange={(v) => setPerms((p) => ({ ...p, modify: v }))} />
                          <BrutalToggle label="Annotate & Comment" checked={perms.annotate} onChange={(v) => setPerms((p) => ({ ...p, annotate: v }))} />
                          <BrutalToggle label="Fill Form Fields" checked={perms.fillForms} onChange={(v) => setPerms((p) => ({ ...p, fillForms: v }))} />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line-soft)] pt-3">
                <BrutalButton
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setFiles([]);
                    setSecondaryFile(null);
                    setResultInfo(null);
                    setRedactions([]);
                  }}
                >
                  Reset
                </BrutalButton>
                <BrutalButton variant="primary" disabled={processing} onClick={() => void runOperation()}>
                  {mode === 'pdf-protect' || mode === 'pdf-restrict' ? (
                    <Lock className="h-4 w-4" />
                  ) : mode === 'pdf-unlock' ? (
                    <Unlock className="h-4 w-4" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>{processing ? 'Processing…' : 'Process & Download'}</span>
                </BrutalButton>
              </div>
            </BrutalCard>

            {resultInfo && (
              <BrutalCard className="border-[var(--success)] bg-[var(--cat-tint)] p-3.5">
                <div className="text-xs font-black uppercase text-[var(--success)]">Export Complete</div>
                <div className="mt-1 font-mono text-xs font-bold">
                  {resultInfo.name} · {formatBytes(resultInfo.size)}
                  {resultInfo.pages ? ` · ${resultInfo.pages} pages` : ''}
                </div>
                {resultInfo.note && <div className="mt-0.5 text-xs text-[var(--ink-2)]">{resultInfo.note}</div>}
              </BrutalCard>
            )}
          </div>

          {/* Interactive Visual Preview Column */}
          {needsVisualPreview && (
            <div className="lg:col-span-7">
              <BrutalCard className="space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Eye className="h-4 w-4" />
                    <span>
                      Live Preview · Page {previewPage} / {primary.pageCount}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <BrutalButton
                      size="sm"
                      disabled={previewPage <= 1}
                      onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </BrutalButton>
                    <BrutalButton
                      size="sm"
                      disabled={previewPage >= primary.pageCount}
                      onClick={() => setPreviewPage((p) => Math.min(primary.pageCount, p + 1))}
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </BrutalButton>
                  </div>
                </div>

                {mode === 'pdf-redact' && (
                  <div className="text-xs text-[var(--ink-2)]">
                    Click and drag across the page preview below to add black redaction boxes. Click a box to remove it.
                  </div>
                )}

                <div className="flex justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-3">
                  <div
                    className={`relative inline-block select-none shadow-[var(--sh)] ${
                      mode === 'pdf-redact' ? 'cursor-crosshair' : ''
                    }`}
                    onPointerDown={(e) => {
                      if (mode !== 'pdf-redact') return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pt = {
                        x: Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))),
                        y: Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height))),
                      };
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragStart(pt);
                      setDragCurrent(pt);
                    }}
                    onPointerMove={(e) => {
                      if (!dragStart || mode !== 'pdf-redact') return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      setDragCurrent({
                        x: Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))),
                        y: Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height))),
                      });
                    }}
                    onPointerUp={() => {
                      if (!dragStart || !dragCurrent || mode !== 'pdf-redact') {
                        setDragStart(null);
                        setDragCurrent(null);
                        return;
                      }
                      const x = Math.min(dragStart.x, dragCurrent.x);
                      const y = Math.min(dragStart.y, dragCurrent.y);
                      const w = Math.abs(dragCurrent.x - dragStart.x);
                      const h = Math.abs(dragCurrent.y - dragStart.y);
                      if (w > 0.01 && h > 0.01) {
                        setRedactions((prev) => [
                          ...prev,
                          { id: uid(), pageIndex: previewPage - 1, x, y, w, h },
                        ]);
                      }
                      setDragStart(null);
                      setDragCurrent(null);
                    }}
                  >
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="PDF preview"
                        className="block max-h-[60vh] w-auto bg-white"
                        draggable={false}
                      />
                    ) : (
                      <div className="flex h-72 w-52 items-center justify-center bg-white text-xs text-neutral-500">
                        Rendering preview…
                      </div>
                    )}

                    {/* Crop overlay */}
                    {mode === 'pdf-crop' && previewUrl && (
                      <div
                        className="pointer-events-none absolute border-2 border-dashed border-red-600 bg-red-500/10"
                        style={{
                          top: `${(cropTop / Math.max(1, previewDims.h)) * 100}%`,
                          right: `${(cropRight / Math.max(1, previewDims.w)) * 100}%`,
                          bottom: `${(cropBottom / Math.max(1, previewDims.h)) * 100}%`,
                          left: `${(cropLeft / Math.max(1, previewDims.w)) * 100}%`,
                        }}
                      />
                    )}

                    {/* Watermark live preview */}
                    {mode === 'pdf-watermark' && previewUrl && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                        <span
                          className="font-black whitespace-nowrap select-none"
                          style={{
                            color: wmColor,
                            opacity: wmOpacity,
                            transform: `rotate(${-wmAngle}deg)`,
                            fontSize: `${Math.max(12, wmSize * 0.55)}px`,
                          }}
                        >
                          {wmText || 'CONFIDENTIAL'}
                        </span>
                      </div>
                    )}

                    {/* Redaction boxes */}
                    {mode === 'pdf-redact' &&
                      redactions
                        .filter((r) => r.pageIndex === previewPage - 1)
                        .map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            title="Click to remove redaction"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => setRedactions((prev) => prev.filter((x) => x.id !== r.id))}
                            className="absolute cursor-pointer border border-red-500 bg-black/90 hover:bg-red-900/90"
                            style={{
                              left: `${r.x * 100}%`,
                              top: `${r.y * 100}%`,
                              width: `${r.w * 100}%`,
                              height: `${r.h * 100}%`,
                            }}
                          />
                        ))}

                    {mode === 'pdf-redact' && dragStart && dragCurrent && (
                      <div
                        className="pointer-events-none absolute border-2 border-red-500 bg-black/50"
                        style={{
                          left: `${Math.min(dragStart.x, dragCurrent.x) * 100}%`,
                          top: `${Math.min(dragStart.y, dragCurrent.y) * 100}%`,
                          width: `${Math.abs(dragCurrent.x - dragStart.x) * 100}%`,
                          height: `${Math.abs(dragCurrent.y - dragStart.y) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                </div>
              </BrutalCard>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PdfAssemblyEngine;
