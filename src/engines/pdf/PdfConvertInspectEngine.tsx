import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FilePlus2,
  Paperclip,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { diffLines } from 'diff';
import { PDFDocument, PDFName } from 'pdf-lib';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  CodeOutput,
  FileDropzone,
  triggerBlobDownload,
} from '../../components/ui';
import {
  canvasToBlob,
  embedImageFileInPdf,
  formatBytes,
  loadPdfJsDoc,
  PDF_PAGE_PRESETS,
  renderPdfPageToCanvas,
} from './pdfCore';
import {
  htmlToBlocks,
  markdownToBlocks,
  plainTextToBlocks,
  pptxToSlidesAndPdf,
  renderDocBlocksToPdf,
  type PptxSlideData,
} from './docToPdf';
import {
  extractEmbeddedImagesFromPdf,
  inspectPdfBytes,
  type PdfExtractedImage,
  type PdfFullInspection,
} from './pdfInspectHelpers';

interface RenderedImagePage {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
  blob: Blob;
}

interface ImageInputItem {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  size: number;
}

interface CounterFileItem {
  id: string;
  name: string;
  size: number;
  pages: number;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

const SAMPLE_MD = `# Quarterly Project Report

This PDF was generated **100% locally** in your browser from Markdown.

## Key Highlights

- Zero server uploads or external API calls
- Automatic pagination and margin control
- Clean tables, code blocks, and headings

| Metric | Value | Status |
| --- | --- | --- |
| Throughput | 1,420 req/s | Healthy |
| Latency P95 | 18 ms | Optimal |

\`\`\`ts
export function greet(name: string) {
  return \`Hello, \${name}!\`;
}
\`\`\`
`;

const SAMPLE_HTML = `<h1>Product Release Brief</h1>
<p>This HTML document is sanitized locally with <strong>DOMPurify</strong> and converted to a multi-page vector PDF.</p>
<h2>Checklist</h2>
<ul>
  <li>Client-side rendering only</li>
  <li>Clean typography and structured blocks</li>
  <li>Instant download</li>
</ul>
<blockquote>Everything stays on your device.</blockquote>`;

const PdfConvertInspectEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const mode = String(tool.preset.mode ?? tool.slug);
  const { showToast, registerFile } = useApp();

  const [busy, setBusy] = useState(false);

  // Common PDF file state
  const [pdfFile, setPdfFile] = useState<{ name: string; bytes: Uint8Array; size: number } | null>(null);
  const [secondaryPdf, setSecondaryPdf] = useState<{ name: string; bytes: Uint8Array; size: number } | null>(null);

  // PDF -> Images state
  const defaultImgFmt =
    mode === 'pdf-to-jpg' ? 'jpeg' : mode === 'pdf-to-webp' ? 'webp' : 'png';
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg' | 'webp'>(defaultImgFmt);
  const [imgScale, setImgScale] = useState(2);
  const [imgQuality, setImgQuality] = useState(90);
  const [renderedImages, setRenderedImages] = useState<RenderedImagePage[]>([]);

  // Images -> PDF state
  const [inputImages, setInputImages] = useState<ImageInputItem[]>([]);
  const [imgPageSize, setImgPageSize] = useState<'fit' | 'a4' | 'letter'>('a4');
  const [imgOrientation, setImgOrientation] = useState<'auto' | 'portrait' | 'landscape'>('auto');
  const [imgMargin, setImgMargin] = useState(24);

  // Text / Word Counter / HTML extraction
  const [extractedPages, setExtractedPages] = useState<{ pageNumber: number; text: string; words: number; chars: number }[]>([]);
  const [includePageHeaders, setIncludePageHeaders] = useState(true);
  const [extractedHtml, setExtractedHtml] = useState('');

  // Embedded images
  const [embeddedImages, setEmbeddedImages] = useState<PdfExtractedImage[]>([]);

  // Compare state
  const [comparePage, setComparePage] = useState(1);
  const [compareResult, setCompareResult] = useState<{
    pagesA: number;
    pagesB: number;
    urlA: string;
    urlB: string;
    urlDiff: string;
    diffPercent: number;
    textChanges: { added?: boolean; removed?: boolean; value: string }[];
  } | null>(null);

  // Inspection state
  const [inspection, setInspection] = useState<PdfFullInspection | null>(null);
  const [inspectorTab, setInspectorTab] = useState<string>('overview');
  const [counterFiles, setCounterFiles] = useState<CounterFileItem[]>([]);
  const [scrubbedInfo, setScrubbedInfo] = useState<{ name: string; size: number } | null>(null);

  // Docs -> PDF state
  const [docText, setDocText] = useState(() => {
    if (mode === 'markdown-to-pdf') return SAMPLE_MD;
    if (mode === 'html-to-pdf') return SAMPLE_HTML;
    return 'Jelly Tools Local Document\n\nPaste or upload plain text to generate a clean, paginated PDF directly in your browser.';
  });
  const [docPagePreset, setDocPagePreset] = useState('a4');
  const [docFont, setDocFont] = useState<'sans' | 'serif' | 'mono'>('sans');
  const [docFontSize, setDocFontSize] = useState(11);
  const [docMargin, setDocMargin] = useState(48);
  const [docxHtml, setDocxHtml] = useState('');
  const [docxName, setDocxName] = useState('');
  const [pptxSlides, setPptxSlides] = useState<PptxSlideData[]>([]);
  const [pptxPdfBytes, setPptxPdfBytes] = useState<Uint8Array | null>(null);
  const [pptxName, setPptxName] = useState('');

  const inputImagesRef = useRef<ImageInputItem[]>([]);
  inputImagesRef.current = inputImages;

  // Revoke any image Object URLs on unmount
  useEffect(() => {
    return () => {
      inputImagesRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const consumedFileRef = useRef<File | null>(null);
  const consumedTextRef = useRef<string | null>(null);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const docUploadRef = useRef<HTMLInputElement>(null);

  const isDocInputMode = ['text-to-pdf', 'markdown-to-pdf', 'docx-to-pdf', 'pptx-to-pdf', 'html-to-pdf'].includes(mode);
  const isPdfToImages = ['pdf-to-images', 'pdf-to-jpg', 'pdf-to-png', 'pdf-to-webp'].includes(mode);
  const isInspectMode = [
    'pdf-inspector',
    'pdf-remove-metadata',
    'pdf-size-analyzer',
    'pdf-structure',
    'pdf-page-dimensions',
    'pdf-version',
    'pdf-fonts',
    'pdf-attachments',
    'pdf-color-space',
  ].includes(mode);

  const updateStatus = useCallback((s: string) => onStatusChange?.(s), [onStatusChange]);

  // --- Handlers per family ---
  const renderPdfToImages = useCallback(
    async (bytes: Uint8Array, fmt: 'png' | 'jpeg' | 'webp', scale: number, quality: number) => {
      setBusy(true);
      updateStatus(`Rendering pages as ${fmt.toUpperCase()}…`);
      try {
        const jsDoc = await loadPdfJsDoc(bytes);
        const out: RenderedImagePage[] = [];
        try {
          const mime =
            fmt === 'jpeg' ? 'image/jpeg' : fmt === 'webp' ? 'image/webp' : 'image/png';
          for (let i = 1; i <= jsDoc.numPages; i++) {
            const page = await jsDoc.getPage(i);
            const { canvas, width, height } = await renderPdfPageToCanvas(page, scale);
            const blob = await canvasToBlob(canvas, mime, quality / 100);
            const dataUrl = canvas.toDataURL(mime, quality / 100);
            out.push({ pageNumber: i, width, height, dataUrl, blob });
          }
        } finally {
          await jsDoc.destroy();
        }
        setRenderedImages(out);
        updateStatus(`Rendered ${out.length} ${fmt.toUpperCase()} images`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Render failed');
      } finally {
        setBusy(false);
      }
    },
    [showToast, updateStatus]
  );

  const extractTextAndHtml = useCallback(
    async (bytes: Uint8Array) => {
      setBusy(true);
      updateStatus('Extracting text from PDF…');
      try {
        const jsDoc = await loadPdfJsDoc(bytes);
        const pagesOut: { pageNumber: number; text: string; words: number; chars: number }[] = [];
        const htmlChunks: string[] = [];

        try {
          for (let p = 1; p <= jsDoc.numPages; p++) {
            const page = await jsDoc.getPage(p);
            const content = await page.getTextContent();

            // Group text items into lines by Y coordinate
            const linesMap: { y: number; h: number; items: { x: number; str: string }[] }[] = [];
            for (const item of content.items) {
              if (!('str' in item)) continue;
              const str = item.str;
              if (!str) continue;
              const y = Math.round(item.transform[5] / 3) * 3;
              const x = item.transform[4];
              const h = Math.abs(item.transform[3]) || item.height || 11;
              let line = linesMap.find((l) => Math.abs(l.y - y) <= 4);
              if (!line) {
                line = { y, h, items: [] };
                linesMap.push(line);
              }
              line.h = Math.max(line.h, h);
              line.items.push({ x, str });
            }
            linesMap.sort((a, b) => b.y - a.y);

            const lineStrings = linesMap.map((l) =>
              l.items
                .sort((a, b) => a.x - b.x)
                .map((i) => i.str)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim()
            );
            const text = lineStrings.filter(Boolean).join('\n');
            const words = text.trim() ? text.trim().split(/\s+/).length : 0;
            pagesOut.push({ pageNumber: p, text, words, chars: text.length });

            htmlChunks.push(`<section data-page="${p}">`);
            for (const l of linesMap) {
              const lineTxt = l.items
                .sort((a, b) => a.x - b.x)
                .map((i) => i.str)
                .join(' ')
                .replace(/\s+/g, ' ')
                .trim();
              if (!lineTxt) continue;
              const escaped = lineTxt
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
              if (l.h >= 20) htmlChunks.push(`<h1>${escaped}</h1>`);
              else if (l.h >= 15) htmlChunks.push(`<h2>${escaped}</h2>`);
              else htmlChunks.push(`<p>${escaped}</p>`);
            }
            htmlChunks.push(`</section>`);
          }
        } finally {
          await jsDoc.destroy();
        }

        setExtractedPages(pagesOut);
        setExtractedHtml(DOMPurify.sanitize(htmlChunks.join('\n')));
        const totalWords = pagesOut.reduce((a, x) => a + x.words, 0);
        updateStatus(`${pagesOut.length} pages · ${totalWords.toLocaleString()} words extracted`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Text extraction failed');
      } finally {
        setBusy(false);
      }
    },
    [showToast, updateStatus]
  );

  const ingestSinglePdf = useCallback(
    async (file: File) => {
      void registerFile(file);
      const bytes = new Uint8Array(await file.arrayBuffer());
      setPdfFile({ name: file.name, bytes, size: file.size });
      setScrubbedInfo(null);

      if (isPdfToImages) {
        await renderPdfToImages(bytes, imgFormat, imgScale, imgQuality);
      } else if (mode === 'pdf-to-text' || mode === 'pdf-word-counter' || mode === 'pdf-to-html') {
        await extractTextAndHtml(bytes);
      } else if (mode === 'pdf-images') {
        setBusy(true);
        updateStatus('Scanning PDF for embedded images…');
        try {
          const imgs = await extractEmbeddedImagesFromPdf(bytes);
          setEmbeddedImages(imgs);
          updateStatus(`Found ${imgs.length} embedded image${imgs.length === 1 ? '' : 's'}`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Image scan failed');
        } finally {
          setBusy(false);
        }
      } else if (isInspectMode) {
        setBusy(true);
        updateStatus('Inspecting PDF internals…');
        try {
          const info = await inspectPdfBytes(bytes);
          setInspection(info);
          updateStatus(`${file.name} · PDF ${info.headerVersion} · ${info.pageCount} pages`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Inspection failed');
        } finally {
          setBusy(false);
        }
      }
    },
    [extractTextAndHtml, imgFormat, imgQuality, imgScale, isInspectMode, isPdfToImages, mode, registerFile, renderPdfToImages, showToast, updateStatus]
  );

  const ingestMultiplePdfsForCounter = useCallback(
    async (files: File[]) => {
      setBusy(true);
      try {
        const added: CounterFileItem[] = [];
        for (const f of files) {
          void registerFile(f);
          const bytes = new Uint8Array(await f.arrayBuffer());
          let pages = 0;
          try {
            const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
            pages = doc.getPageCount();
          } catch {
            const jsDoc = await loadPdfJsDoc(bytes);
            pages = jsDoc.numPages;
            await jsDoc.destroy();
          }
          added.push({ id: uid(), name: f.name, size: f.size, pages });
        }
        setCounterFiles((prev) => [...prev, ...added]);
        updateStatus(`Counted ${added.length} PDF file${added.length === 1 ? '' : 's'}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to count PDF pages');
      } finally {
        setBusy(false);
      }
    },
    [registerFile, showToast, updateStatus]
  );

  const ingestImagesForPdf = useCallback(
    (files: File[]) => {
      const valid = files.filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name)
      );
      if (!valid.length) {
        showToast('Please choose image files (PNG, JPG, WebP, SVG)');
        return;
      }
      valid.forEach((f) => void registerFile(f));
      const added: ImageInputItem[] = valid.map((f) => ({
        id: uid(),
        file: f,
        previewUrl: URL.createObjectURL(f),
        name: f.name,
        size: f.size,
      }));
      setInputImages((prev) => [...prev, ...added]);
      updateStatus(`${inputImagesRef.current.length + added.length} images ready`);
    },
    [registerFile, showToast, updateStatus]
  );

  const ingestDocFile = useCallback(
    async (file: File) => {
      void registerFile(file);
      if (mode === 'docx-to-pdf') {
        setBusy(true);
        updateStatus(`Converting ${file.name}…`);
        try {
          const ab = await file.arrayBuffer();
          const res = await mammoth.convertToHtml({ arrayBuffer: ab });
          setDocxHtml(DOMPurify.sanitize(res.value));
          setDocxName(file.name);
          updateStatus(`Loaded ${file.name} · ready to export PDF`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to parse DOCX');
        } finally {
          setBusy(false);
        }
        return;
      }
      if (mode === 'pptx-to-pdf') {
        setBusy(true);
        updateStatus(`Parsing slides in ${file.name}…`);
        try {
          const { slides, pdfBytes } = await pptxToSlidesAndPdf(file);
          setPptxSlides(slides);
          setPptxPdfBytes(pdfBytes);
          setPptxName(file.name);
          updateStatus(`Parsed ${slides.length} slides from ${file.name}`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Failed to parse PPTX');
        } finally {
          setBusy(false);
        }
        return;
      }
      const txt = await file.text();
      setDocText(txt);
      updateStatus(`Loaded ${file.name} (${formatBytes(file.size)})`);
    },
    [mode, registerFile, showToast, updateStatus]
  );

  // Handle initialFile & initialText on mount
  useEffect(() => {
    if (initialText && consumedTextRef.current !== initialText && isDocInputMode) {
      consumedTextRef.current = initialText;
      setDocText(initialText);
    }
  }, [initialText, isDocInputMode]);

  useEffect(() => {
    if (!initialFile || consumedFileRef.current === initialFile) return;
    consumedFileRef.current = initialFile;
    if (mode === 'images-to-pdf') {
      ingestImagesForPdf([initialFile]);
    } else if (mode === 'pdf-page-counter') {
      void ingestMultiplePdfsForCounter([initialFile]);
    } else if (isDocInputMode) {
      void ingestDocFile(initialFile);
    } else {
      void ingestSinglePdf(initialFile);
    }
  }, [ingestDocFile, ingestImagesForPdf, ingestMultiplePdfsForCounter, ingestSinglePdf, initialFile, isDocInputMode, mode]);

  // Compare PDFs effect
  useEffect(() => {
    if (mode !== 'pdf-compare' || !pdfFile || !secondaryPdf) {
      setCompareResult(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setBusy(true);
      updateStatus(`Comparing page ${comparePage}…`);
      try {
        const [docA, docB] = await Promise.all([
          loadPdfJsDoc(pdfFile.bytes),
          loadPdfJsDoc(secondaryPdf.bytes),
        ]);
        try {
          const pagesA = docA.numPages;
          const pagesB = docB.numPages;
          const pIdx = Math.max(1, Math.min(comparePage, Math.max(pagesA, pagesB)));

          const getCanvasAndText = async (doc: Awaited<ReturnType<typeof loadPdfJsDoc>>, num: number) => {
            if (num > doc.numPages) return { canvas: null, text: '' };
            const p = await doc.getPage(num);
            const { canvas } = await renderPdfPageToCanvas(p, 1.4);
            const tc = await p.getTextContent();
            const text = tc.items
              .map((it) => ('str' in it ? it.str : ''))
              .join(' ')
              .replace(/\s+/g, '\n');
            return { canvas, text };
          };

          const [resA, resB] = await Promise.all([
            getCanvasAndText(docA, pIdx),
            getCanvasAndText(docB, pIdx),
          ]);

          const w = Math.max(resA.canvas?.width ?? 100, resB.canvas?.width ?? 100);
          const h = Math.max(resA.canvas?.height ?? 100, resB.canvas?.height ?? 100);
          const diffCanvas = document.createElement('canvas');
          diffCanvas.width = w;
          diffCanvas.height = h;
          const dCtx = diffCanvas.getContext('2d')!;

          const normA = document.createElement('canvas');
          normA.width = w;
          normA.height = h;
          const ctxA = normA.getContext('2d')!;
          ctxA.fillStyle = '#ffffff';
          ctxA.fillRect(0, 0, w, h);
          if (resA.canvas) ctxA.drawImage(resA.canvas, 0, 0);

          const normB = document.createElement('canvas');
          normB.width = w;
          normB.height = h;
          const ctxB = normB.getContext('2d')!;
          ctxB.fillStyle = '#ffffff';
          ctxB.fillRect(0, 0, w, h);
          if (resB.canvas) ctxB.drawImage(resB.canvas, 0, 0);

          const dataA = ctxA.getImageData(0, 0, w, h).data;
          const dataB = ctxB.getImageData(0, 0, w, h).data;
          const outImg = dCtx.createImageData(w, h);
          let changed = 0;

          for (let i = 0; i < dataA.length; i += 4) {
            const dr = Math.abs(dataA[i] - dataB[i]);
            const dg = Math.abs(dataA[i + 1] - dataB[i + 1]);
            const db = Math.abs(dataA[i + 2] - dataB[i + 2]);
            if (dr + dg + db > 36) {
              changed++;
              outImg.data[i] = 220;
              outImg.data[i + 1] = 38;
              outImg.data[i + 2] = 38;
              outImg.data[i + 3] = 255;
            } else {
              const gray = Math.round((dataA[i] + dataA[i + 1] + dataA[i + 2]) / 3);
              const faded = Math.min(255, gray + 70);
              outImg.data[i] = faded;
              outImg.data[i + 1] = faded;
              outImg.data[i + 2] = faded;
              outImg.data[i + 3] = 255;
            }
          }
          dCtx.putImageData(outImg, 0, 0);

          const diffPercent = Math.round((changed / Math.max(1, w * h)) * 10000) / 100;
          const textChanges = diffLines(resA.text, resB.text);

          if (!cancelled) {
            setCompareResult({
              pagesA,
              pagesB,
              urlA: resA.canvas ? resA.canvas.toDataURL('image/png') : '',
              urlB: resB.canvas ? resB.canvas.toDataURL('image/png') : '',
              urlDiff: diffCanvas.toDataURL('image/png'),
              diffPercent,
              textChanges,
            });
            updateStatus(`Page ${pIdx}: ${diffPercent}% visual pixel difference`);
          }
        } finally {
          await docA.destroy();
          await docB.destroy();
        }
      } catch (err) {
        if (!cancelled) showToast(err instanceof Error ? err.message : 'Comparison failed');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [comparePage, mode, pdfFile, secondaryPdf, showToast, updateStatus]);

  // Actions
  const downloadAllImagesZip = useCallback(async () => {
    if (!renderedImages.length) return;
    const zip = new JSZip();
    const ext = imgFormat === 'jpeg' ? 'jpg' : imgFormat;
    renderedImages.forEach((img) => {
      zip.file(`page-${String(img.pageNumber).padStart(3, '0')}.${ext}`, img.blob);
    });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const base = (pdfFile?.name || 'pages').replace(/\.pdf$/i, '');
    triggerBlobDownload(zipBlob, `${base}-${ext}.zip`);
    showToast(`Downloaded ${renderedImages.length} images in ZIP`);
  }, [imgFormat, pdfFile?.name, renderedImages, showToast]);

  const buildImagesPdf = useCallback(async () => {
    if (!inputImages.length) return;
    setBusy(true);
    updateStatus(`Building PDF from ${inputImages.length} images…`);
    try {
      const outDoc = await PDFDocument.create();
      const preset = PDF_PAGE_PRESETS.find((p) => p.id === imgPageSize);

      for (const item of inputImages) {
        const { image, width, height } = await embedImageFileInPdf(outDoc, item.file);
        if (imgPageSize === 'fit' || !preset) {
          const page = outDoc.addPage([width + imgMargin * 2, height + imgMargin * 2]);
          page.drawImage(image, { x: imgMargin, y: imgMargin, width, height });
        } else {
          const landscape =
            imgOrientation === 'landscape' ||
            (imgOrientation === 'auto' && width > height);
          const pw = landscape ? Math.max(preset.width, preset.height) : Math.min(preset.width, preset.height);
          const ph = landscape ? Math.min(preset.width, preset.height) : Math.max(preset.width, preset.height);
          const page = outDoc.addPage([pw, ph]);
          const availW = Math.max(36, pw - imgMargin * 2);
          const availH = Math.max(36, ph - imgMargin * 2);
          const scale = Math.min(availW / width, availH / height);
          const dw = width * scale;
          const dh = height * scale;
          page.drawImage(image, {
            x: (pw - dw) / 2,
            y: (ph - dh) / 2,
            width: dw,
            height: dh,
          });
        }
      }
      const bytes = await outDoc.save({ useObjectStreams: true });
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      triggerBlobDownload(blob, 'images-combined.pdf');
      showToast(`Saved images-combined.pdf (${formatBytes(blob.size)})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image to PDF failed');
    } finally {
      setBusy(false);
    }
  }, [imgMargin, imgOrientation, imgPageSize, inputImages, showToast, updateStatus]);

  const handleScrubMetadata = useCallback(async () => {
    if (!pdfFile) return;
    setBusy(true);
    try {
      const doc = await PDFDocument.load(pdfFile.bytes, { ignoreEncryption: true });
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setKeywords([]);
      doc.setProducer('');
      doc.setCreator('');
      doc.catalog.delete(PDFName.of('Metadata'));
      delete doc.context.trailerInfo.Info;
      const outBytes = await doc.save({ useObjectStreams: true });
      const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
      const outName = `${pdfFile.name.replace(/\.pdf$/i, '')}-cleaned.pdf`;
      triggerBlobDownload(blob, outName);
      setScrubbedInfo({ name: outName, size: blob.size });
      const nextInspect = await inspectPdfBytes(outBytes);
      setInspection(nextInspect);
      showToast(`Metadata stripped · saved ${outName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to strip metadata');
    } finally {
      setBusy(false);
    }
  }, [pdfFile, showToast]);

  const handleAttachFileToPdf = async (file: File) => {
    if (!pdfFile) return;
    setBusy(true);
    try {
      const doc = await PDFDocument.load(pdfFile.bytes, { ignoreEncryption: true });
      const bytes = new Uint8Array(await file.arrayBuffer());
      await doc.attach(bytes, file.name, {
        mimeType: file.type || 'application/octet-stream',
        description: 'Attached via Jelly Tools',
        creationDate: new Date(),
        modificationDate: new Date(),
      });
      const outBytes = await doc.save({ useObjectStreams: true });
      const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
      const outName = `${pdfFile.name.replace(/\.pdf$/i, '')}-attached.pdf`;
      triggerBlobDownload(blob, outName);
      setPdfFile({ name: outName, bytes: outBytes, size: outBytes.length });
      setInspection(await inspectPdfBytes(outBytes));
      showToast(`Embedded "${file.name}" into ${outName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Attach failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDocExportPdf = useCallback(async () => {
    setBusy(true);
    try {
      if (mode === 'pptx-to-pdf') {
        if (!pptxPdfBytes) return;
        const blob = new Blob([new Uint8Array(pptxPdfBytes)], { type: 'application/pdf' });
        const outName = `${(pptxName || 'slides').replace(/\.[^.]+$/, '')}.pdf`;
        triggerBlobDownload(blob, outName);
        showToast(`Saved ${outName}`);
        return;
      }

      let blocks;
      let outName = 'document.pdf';
      if (mode === 'markdown-to-pdf') {
        blocks = markdownToBlocks(docText);
        outName = 'markdown-export.pdf';
      } else if (mode === 'html-to-pdf') {
        blocks = htmlToBlocks(docText).blocks;
        outName = 'html-export.pdf';
      } else if (mode === 'docx-to-pdf') {
        blocks = htmlToBlocks(docxHtml).blocks;
        outName = `${(docxName || 'document').replace(/\.[^.]+$/, '')}.pdf`;
      } else {
        blocks = plainTextToBlocks(docText);
        outName = 'text-export.pdf';
      }

      const bytes = await renderDocBlocksToPdf(blocks, {
        presetId: docPagePreset,
        fontFamily: docFont,
        fontSize: docFontSize,
        margin: docMargin,
      });
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      triggerBlobDownload(blob, outName);
      showToast(`Exported ${outName} (${formatBytes(blob.size)})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF generation failed');
    } finally {
      setBusy(false);
    }
  }, [docFont, docFontSize, docMargin, docPagePreset, docText, docxHtml, docxName, mode, pptxName, pptxPdfBytes, showToast]);

  // Register quick header actions
  useEffect(() => {
    if (!onRegisterActions) return;
    if (isPdfToImages && renderedImages.length > 0) {
      onRegisterActions(
        <BrutalButton size="sm" variant="primary" onClick={() => void downloadAllImagesZip()}>
          <FileArchive className="h-3.5 w-3.5" />
          <span>Download ZIP</span>
        </BrutalButton>
      );
    } else if (mode === 'images-to-pdf' && inputImages.length > 0) {
      onRegisterActions(
        <BrutalButton size="sm" variant="primary" disabled={busy} onClick={() => void buildImagesPdf()}>
          <Download className="h-3.5 w-3.5" />
          <span>Create PDF</span>
        </BrutalButton>
      );
    } else if (isDocInputMode && (mode !== 'docx-to-pdf' || docxHtml) && (mode !== 'pptx-to-pdf' || pptxPdfBytes)) {
      onRegisterActions(
        <BrutalButton size="sm" variant="primary" disabled={busy} onClick={() => void handleDocExportPdf()}>
          <Download className="h-3.5 w-3.5" />
          <span>Export PDF</span>
        </BrutalButton>
      );
    } else {
      onRegisterActions(null);
    }
  }, [buildImagesPdf, busy, docxHtml, downloadAllImagesZip, handleDocExportPdf, inputImages.length, isDocInputMode, isPdfToImages, mode, onRegisterActions, pptxPdfBytes, renderedImages.length]);

  // Combined text & word counter stats
  const combinedText = useMemo(() => {
    if (!extractedPages.length) return '';
    return extractedPages
      .map((p) => (includePageHeaders ? `--- Page ${p.pageNumber} ---\n${p.text}` : p.text))
      .join('\n\n');
  }, [extractedPages, includePageHeaders]);

  const wordStats = useMemo(() => {
    const raw = extractedPages.map((p) => p.text).join('\n');
    const words = raw.trim() ? raw.trim().split(/\s+/).length : 0;
    const chars = raw.length;
    const charsNoSpaces = raw.replace(/\s+/g, '').length;
    const lines = raw ? raw.split(/\n/).length : 0;
    const readMin = Math.max(1, Math.ceil(words / 220));
    return { words, chars, charsNoSpaces, lines, readMin };
  }, [extractedPages]);

  const mdPreviewHtml = useMemo(() => {
    if (mode !== 'markdown-to-pdf') return '';
    const parsed = marked.parse(docText, { async: false });
    return DOMPurify.sanitize(typeof parsed === 'string' ? parsed : '');
  }, [docText, mode]);

  const htmlPreviewSafe = useMemo(() => {
    if (mode !== 'html-to-pdf') return '';
    return DOMPurify.sanitize(docText);
  }, [docText, mode]);

  // --- UI Rendering ---
  // 1. Images -> PDF
  if (mode === 'images-to-pdf') {
    return (
      <div className="space-y-4">
        <FileDropzone
          accept="image/*"
          multiple
          compact={inputImages.length > 0}
          title="Drop images (PNG, JPG, WebP, SVG) to combine into a PDF"
          onFiles={ingestImagesForPdf}
        />

        {inputImages.length > 0 && (
          <>
            <BrutalCard className="grid gap-3 p-4 sm:grid-cols-4">
              <BrutalSelect
                label="Page Size"
                value={imgPageSize}
                onChange={(e) => setImgPageSize(e.target.value as 'fit' | 'a4' | 'letter')}
              >
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
                <option value="fit">Fit to Image Size</option>
              </BrutalSelect>
              <BrutalSelect
                label="Orientation"
                value={imgOrientation}
                onChange={(e) =>
                  setImgOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')
                }
              >
                <option value="auto">Auto (match image)</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </BrutalSelect>
              <BrutalSlider
                label="Margin"
                value={imgMargin}
                min={0}
                max={72}
                unit="pt"
                onChange={setImgMargin}
              />
              <div className="flex items-end justify-end gap-2">
                <BrutalButton
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    inputImages.forEach((i) => URL.revokeObjectURL(i.previewUrl));
                    setInputImages([]);
                  }}
                >
                  Clear
                </BrutalButton>
                <BrutalButton variant="primary" disabled={busy} onClick={() => void buildImagesPdf()}>
                  <Download className="h-4 w-4" />
                  Create PDF
                </BrutalButton>
              </div>
            </BrutalCard>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {inputImages.map((img, idx) => (
                <BrutalCard key={img.id} className="flex flex-col p-2">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                    <span className="font-mono">#{idx + 1}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setInputImages((prev) => {
                            const n = [...prev];
                            [n[idx - 1], n[idx]] = [n[idx], n[idx - 1]];
                            return n;
                          })
                        }
                        className="cursor-pointer rounded p-0.5 hover:bg-[var(--surface-2)] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === inputImages.length - 1}
                        onClick={() =>
                          setInputImages((prev) => {
                            const n = [...prev];
                            [n[idx], n[idx + 1]] = [n[idx + 1], n[idx]];
                            return n;
                          })
                        }
                        className="cursor-pointer rounded p-0.5 hover:bg-[var(--surface-2)] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(img.previewUrl);
                          setInputImages((prev) => prev.filter((x) => x.id !== img.id));
                        }}
                        className="cursor-pointer rounded p-0.5 text-[var(--danger)] hover:bg-[var(--surface-2)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded border border-[var(--line-mid)] bg-white p-1">
                    <img src={img.previewUrl} alt={img.name} className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-[var(--ink-3)]">{img.name}</div>
                </BrutalCard>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  // 2. Document -> PDF (text, markdown, html, docx, pptx)
  if (isDocInputMode) {
    return (
      <div className="space-y-4">
        <input
          ref={docUploadRef}
          type="file"
          accept={
            mode === 'docx-to-pdf'
              ? '.docx'
              : mode === 'pptx-to-pdf'
              ? '.pptx'
              : mode === 'markdown-to-pdf'
              ? '.md,.markdown,.txt'
              : mode === 'html-to-pdf'
              ? '.html,.htm,.txt'
              : '.txt,.log,.md,.csv'
          }
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void ingestDocFile(f);
            e.target.value = '';
          }}
        />

        {(mode === 'docx-to-pdf' || mode === 'pptx-to-pdf') &&
        ((mode === 'docx-to-pdf' && !docxHtml) || (mode === 'pptx-to-pdf' && pptxSlides.length === 0)) ? (
          <FileDropzone
            accept={mode === 'docx-to-pdf' ? '.docx' : '.pptx'}
            title={
              busy
                ? 'Converting document…'
                : mode === 'docx-to-pdf'
                ? 'Drop a Word (.docx) file to convert to PDF'
                : 'Drop a PowerPoint (.pptx) file to convert to PDF'
            }
            onFiles={(f) => {
              if (f[0]) void ingestDocFile(f[0]);
            }}
          />
        ) : (
          <>
            <BrutalCard className="flex flex-wrap items-end justify-between gap-3 p-3.5">
              <div className="flex flex-wrap items-end gap-3">
                {mode !== 'pptx-to-pdf' && (
                  <>
                    <BrutalSelect
                      label="Page Size"
                      value={docPagePreset}
                      onChange={(e) => setDocPagePreset(e.target.value)}
                    >
                      <option value="a4">A4</option>
                      <option value="letter">Letter</option>
                      <option value="legal">Legal</option>
                    </BrutalSelect>
                    <BrutalSelect
                      label="Font"
                      value={docFont}
                      onChange={(e) => setDocFont(e.target.value as 'sans' | 'serif' | 'mono')}
                    >
                      <option value="sans">Helvetica (Sans)</option>
                      <option value="serif">Times Roman (Serif)</option>
                      <option value="mono">Courier (Mono)</option>
                    </BrutalSelect>
                    <div className="w-32">
                      <BrutalSlider
                        label="Size"
                        value={docFontSize}
                        min={8}
                        max={18}
                        unit="pt"
                        onChange={setDocFontSize}
                      />
                    </div>
                    <div className="w-32">
                      <BrutalSlider
                        label="Margin"
                        value={docMargin}
                        min={20}
                        max={80}
                        unit="pt"
                        onChange={setDocMargin}
                      />
                    </div>
                  </>
                )}
                {mode === 'pptx-to-pdf' && (
                  <div className="text-xs font-bold">
                    {pptxName} · {pptxSlides.length} slides (16:9 widescreen PDF)
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <BrutalButton size="sm" onClick={() => docUploadRef.current?.click()}>
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Load File
                </BrutalButton>
                <BrutalButton variant="primary" disabled={busy} onClick={() => void handleDocExportPdf()}>
                  <Download className="h-4 w-4" />
                  Export PDF
                </BrutalButton>
              </div>
            </BrutalCard>

            {mode === 'pptx-to-pdf' ? (
              <div className="grid gap-3 md:grid-cols-2">
                {pptxSlides.map((s) => (
                  <BrutalCard key={s.index} className="overflow-hidden">
                    <div className="flex items-center justify-between bg-[#2b2a27] px-3 py-2 text-white">
                      <span className="truncate text-sm font-black">{s.title}</span>
                      <span className="font-mono text-xs opacity-75">
                        {s.index}/{pptxSlides.length}
                      </span>
                    </div>
                    <div className="grid gap-3 p-3 sm:grid-cols-3">
                      <div className={s.images.length ? 'sm:col-span-2' : 'sm:col-span-3'}>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--ink-2)]">
                          {s.paragraphs.slice(0, 8).map((p, idx) => (
                            <li key={idx}>{p}</li>
                          ))}
                        </ul>
                      </div>
                      {s.images[0] && (
                        <div className="flex items-center justify-center rounded border border-[var(--line-soft)] bg-white p-1">
                          <img src={s.images[0].dataUrl} alt="" className="max-h-32 object-contain" />
                        </div>
                      )}
                    </div>
                  </BrutalCard>
                ))}
              </div>
            ) : mode === 'docx-to-pdf' ? (
              <BrutalCard className="p-5">
                <div className="mb-2 font-mono text-xs font-bold text-[var(--ink-3)]">
                  DOCX Preview · {docxName}
                </div>
                <div
                  className="prose prose-sm max-w-none rounded border border-[var(--line-mid)] bg-white p-5 text-neutral-900"
                  dangerouslySetInnerHTML={{ __html: docxHtml }}
                />
              </BrutalCard>
            ) : mode === 'text-to-pdf' ? (
              <BrutalCard className="p-3">
                <textarea
                  value={docText}
                  onChange={(e) => setDocText(e.target.value)}
                  rows={16}
                  className="brutal-textarea w-full font-mono text-xs leading-relaxed"
                  placeholder="Type or paste plain text…"
                />
              </BrutalCard>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <BrutalCard className="p-3">
                  <div className="mono-label mb-2 text-[var(--ink-3)]">
                    {mode === 'markdown-to-pdf' ? 'Markdown Source' : 'HTML Source'}
                  </div>
                  <textarea
                    value={docText}
                    onChange={(e) => setDocText(e.target.value)}
                    rows={18}
                    className="brutal-textarea w-full font-mono text-xs leading-relaxed"
                  />
                </BrutalCard>
                <BrutalCard className="p-4">
                  <div className="mono-label mb-2 text-[var(--ink-3)]">Sanitized Preview</div>
                  <div
                    className="max-h-[420px] overflow-auto rounded border border-[var(--line-mid)] bg-white p-4 text-sm text-neutral-900 [&_h1]:text-xl [&_h1]:font-black [&_h2]:mt-3 [&_h2]:text-base [&_h2]:font-bold [&_ul]:list-disc [&_ul]:pl-5 [&_blockquote]:border-l-4 [&_blockquote]:pl-3 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:p-1.5 [&_td]:border [&_td]:p-1.5"
                    dangerouslySetInnerHTML={{
                      __html: mode === 'markdown-to-pdf' ? mdPreviewHtml : htmlPreviewSafe,
                    }}
                  />
                </BrutalCard>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // 3. Multi-PDF Page Counter
  if (mode === 'pdf-page-counter') {
    const totalPages = counterFiles.reduce((a, f) => a + f.pages, 0);
    const totalBytes = counterFiles.reduce((a, f) => a + f.size, 0);
    const csv = ['Filename,Pages,Size Bytes', ...counterFiles.map((f) => `"${f.name}",${f.pages},${f.size}`)].join('\n');

    return (
      <div className="space-y-4">
        <FileDropzone
          accept=".pdf,application/pdf"
          multiple
          compact={counterFiles.length > 0}
          title="Drop one or more PDFs to count pages"
          onFiles={(f) => void ingestMultiplePdfsForCounter(f)}
        />
        {counterFiles.length > 0 && (
          <BrutalCard className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-4 font-mono text-sm font-black">
                <span>Files: {counterFiles.length}</span>
                <span>Total Pages: {totalPages}</span>
                <span>Total Size: {formatBytes(totalBytes)}</span>
              </div>
              <BrutalButton size="sm" variant="ghost" onClick={() => setCounterFiles([])}>
                Clear
              </BrutalButton>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-[var(--bw)] border-[var(--ink)] font-mono uppercase">
                    <th className="py-2 pr-3">Filename</th>
                    <th className="py-2 pr-3">Pages</th>
                    <th className="py-2 pr-3">File Size</th>
                    <th className="py-2">Avg / Page</th>
                  </tr>
                </thead>
                <tbody>
                  {counterFiles.map((f) => (
                    <tr key={f.id} className="border-b border-[var(--line-soft)]">
                      <td className="py-2 pr-3 font-bold">{f.name}</td>
                      <td className="py-2 pr-3 font-mono font-black">{f.pages}</td>
                      <td className="py-2 pr-3 font-mono">{formatBytes(f.size)}</td>
                      <td className="py-2 font-mono">{formatBytes(Math.round(f.size / Math.max(1, f.pages)))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <CodeOutput code={csv} title="CSV Summary" filename="pdf-page-counts.csv" maxHeight="160px" />
          </BrutalCard>
        )}
      </div>
    );
  }

  // 4. PDF Compare
  if (mode === 'pdf-compare') {
    const maxPages = compareResult ? Math.max(compareResult.pagesA, compareResult.pagesB) : 1;
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <BrutalCard className="p-3">
            <div className="mono-label mb-2 text-[var(--ink-2)]">Original PDF (A)</div>
            {!pdfFile ? (
              <FileDropzone compact accept=".pdf,application/pdf" title="Drop PDF A" onFiles={(f) => f[0] && void ingestSinglePdf(f[0])} />
            ) : (
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{pdfFile.name} ({formatBytes(pdfFile.size)})</span>
                <BrutalButton size="sm" variant="danger" onClick={() => setPdfFile(null)}>Replace</BrutalButton>
              </div>
            )}
          </BrutalCard>
          <BrutalCard className="p-3">
            <div className="mono-label mb-2 text-[var(--ink-2)]">Revised PDF (B)</div>
            {!secondaryPdf ? (
              <FileDropzone
                compact
                accept=".pdf,application/pdf"
                title="Drop PDF B"
                onFiles={async (f) => {
                  if (!f[0]) return;
                  void registerFile(f[0]);
                  setSecondaryPdf({ name: f[0].name, bytes: new Uint8Array(await f[0].arrayBuffer()), size: f[0].size });
                }}
              />
            ) : (
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{secondaryPdf.name} ({formatBytes(secondaryPdf.size)})</span>
                <BrutalButton size="sm" variant="danger" onClick={() => setSecondaryPdf(null)}>Replace</BrutalButton>
              </div>
            )}
          </BrutalCard>
        </div>

        {compareResult && (
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs font-bold">
                <span>
                  Page {comparePage} / {maxPages}
                </span>
                <span className="rounded bg-[var(--cat)] px-2 py-0.5 font-mono text-[#1f1e1a]">
                  Visual Pixel Diff: {compareResult.diffPercent}%
                </span>
              </div>
              <div className="flex items-center gap-1">
                <BrutalButton size="sm" disabled={comparePage <= 1} onClick={() => setComparePage((p) => p - 1)}>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </BrutalButton>
                <BrutalButton size="sm" disabled={comparePage >= maxPages} onClick={() => setComparePage((p) => p + 1)}>
                  <ChevronRight className="h-3.5 w-3.5" />
                </BrutalButton>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-1 text-center">
                <div className="mono-label text-[var(--ink-3)]">PDF A ({compareResult.pagesA}p)</div>
                {compareResult.urlA ? (
                  <img src={compareResult.urlA} alt="PDF A" className="mx-auto max-h-96 border border-[var(--ink)] bg-white" />
                ) : (
                  <div className="p-8 text-xs text-[var(--ink-3)]">No page {comparePage}</div>
                )}
              </div>
              <div className="space-y-1 text-center">
                <div className="mono-label text-[var(--ink-3)]">PDF B ({compareResult.pagesB}p)</div>
                {compareResult.urlB ? (
                  <img src={compareResult.urlB} alt="PDF B" className="mx-auto max-h-96 border border-[var(--ink)] bg-white" />
                ) : (
                  <div className="p-8 text-xs text-[var(--ink-3)]">No page {comparePage}</div>
                )}
              </div>
              <div className="space-y-1 text-center">
                <div className="mono-label text-[var(--danger)]">Visual Diff Overlay</div>
                <img src={compareResult.urlDiff} alt="Diff" className="mx-auto max-h-96 border border-[var(--ink)] bg-white" />
              </div>
            </div>

            <div className="rounded border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs max-h-56 overflow-auto">
              <div className="mono-label mb-1 text-[var(--ink-3)]">Text Diff (Page {comparePage})</div>
              {compareResult.textChanges.map((part, idx) => (
                <div
                  key={idx}
                  className={
                    part.added
                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                      : part.removed
                      ? 'bg-red-500/20 text-red-800 dark:text-red-200'
                      : 'text-[var(--ink-2)]'
                  }
                >
                  {part.added ? '+ ' : part.removed ? '- ' : '  '}
                  {part.value}
                </div>
              ))}
            </div>
          </BrutalCard>
        )}
      </div>
    );
  }

  // 5. Single PDF Input Required for remaining modes
  if (!pdfFile) {
    return (
      <FileDropzone
        accept=".pdf,application/pdf"
        title={busy ? 'Loading PDF…' : `Drop a PDF into ${tool.title}`}
        onFiles={(f) => {
          if (f[0]) void ingestSinglePdf(f[0]);
        }}
      />
    );
  }

  // 5a. PDF -> Images
  if (isPdfToImages) {
    const ext = imgFormat === 'jpeg' ? 'jpg' : imgFormat;
    return (
      <div className="space-y-4">
        <BrutalCard className="grid gap-3 p-4 sm:grid-cols-4">
          <BrutalSelect
            label="Output Format"
            value={imgFormat}
            onChange={(e) => {
              const fmt = e.target.value as 'png' | 'jpeg' | 'webp';
              setImgFormat(fmt);
              void renderPdfToImages(pdfFile.bytes, fmt, imgScale, imgQuality);
            }}
          >
            <option value="png">PNG (Lossless)</option>
            <option value="jpeg">JPEG (Compact)</option>
            <option value="webp">WebP</option>
          </BrutalSelect>
          <BrutalSlider
            label="Resolution Scale"
            value={imgScale}
            min={1}
            max={3}
            step={0.5}
            unit="x"
            onChange={setImgScale}
          />
          <BrutalSlider
            label="Quality"
            value={imgQuality}
            min={40}
            max={100}
            unit="%"
            onChange={setImgQuality}
          />
          <div className="flex items-end justify-end gap-2">
            <BrutalButton
              size="sm"
              disabled={busy}
              onClick={() => void renderPdfToImages(pdfFile.bytes, imgFormat, imgScale, imgQuality)}
            >
              Re-render
            </BrutalButton>
            <BrutalButton
              size="sm"
              variant="primary"
              disabled={!renderedImages.length}
              onClick={() => void downloadAllImagesZip()}
            >
              <FileArchive className="h-3.5 w-3.5" />
              ZIP All
            </BrutalButton>
          </div>
        </BrutalCard>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {renderedImages.map((img) => (
            <BrutalCard key={img.pageNumber} className="space-y-2 p-2.5">
              <div className="flex items-center justify-between font-mono text-xs font-bold">
                <span>Page {img.pageNumber}</span>
                <span className="text-[10px] text-[var(--ink-3)]">
                  {img.width}×{img.height}
                </span>
              </div>
              <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded border border-[var(--line-mid)] bg-white">
                <img src={img.dataUrl} alt={`Page ${img.pageNumber}`} className="max-h-full max-w-full object-contain" />
              </div>
              <BrutalButton
                size="sm"
                className="w-full"
                onClick={() => triggerBlobDownload(img.blob, `page-${img.pageNumber}.${ext}`)}
              >
                <Download className="h-3.5 w-3.5" />
                Save .{ext} ({formatBytes(img.blob.size)})
              </BrutalButton>
            </BrutalCard>
          ))}
        </div>
      </div>
    );
  }

  // 5b. Embedded Images Extractor
  if (mode === 'pdf-images') {
    const downloadZip = async () => {
      const zip = new JSZip();
      embeddedImages.forEach((img, idx) => {
        zip.file(`image-${idx + 1}-p${img.pageNumber}.${img.format}`, img.bytes);
      });
      const zBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(zBlob, `${pdfFile.name.replace(/\.pdf$/i, '')}-images.zip`);
    };

    return (
      <div className="space-y-4">
        <BrutalCard className="flex flex-wrap items-center justify-between gap-2 p-3.5">
          <div className="text-xs font-bold">
            {pdfFile.name} · Found <strong>{embeddedImages.length}</strong> embedded images
          </div>
          <div className="flex items-center gap-2">
            <BrutalButton size="sm" variant="ghost" onClick={() => setPdfFile(null)}>
              Another PDF
            </BrutalButton>
            <BrutalButton
              size="sm"
              variant="primary"
              disabled={!embeddedImages.length}
              onClick={() => void downloadZip()}
            >
              <FileArchive className="h-3.5 w-3.5" />
              Download All ZIP
            </BrutalButton>
          </div>
        </BrutalCard>

        {embeddedImages.length === 0 ? (
          <BrutalCard className="p-6 text-center text-sm text-[var(--ink-2)]">
            No embedded bitmap images detected inside this PDF. (To render pages as images, use PDF to Images.)
          </BrutalCard>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {embeddedImages.map((img, i) => (
              <BrutalCard key={img.id} className="space-y-2 p-2.5">
                <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                  <span>#{i + 1} · {img.format.toUpperCase()}</span>
                  <span>{img.width}×{img.height}</span>
                </div>
                <div className="checker-bg flex aspect-square items-center justify-center overflow-hidden rounded border border-[var(--line-mid)] p-1">
                  <img src={img.dataUrl} alt="" className="max-h-full max-w-full object-contain" />
                </div>
                <BrutalButton
                  size="sm"
                  className="w-full"
                  onClick={() =>
                    triggerBlobDownload(
                      new Blob([new Uint8Array(img.bytes)], {
                        type: img.format === 'jpg' ? 'image/jpeg' : 'image/png',
                      }),
                      `image-${i + 1}.${img.format}`
                    )
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  Save ({formatBytes(img.bytes.length)})
                </BrutalButton>
              </BrutalCard>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 5c. Text / Word Counter / HTML
  if (mode === 'pdf-to-text' || mode === 'pdf-word-counter' || mode === 'pdf-to-html') {
    return (
      <div className="space-y-4">
        <BrutalCard className="flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="flex flex-wrap items-center gap-4 font-mono text-xs font-bold">
            <span>{pdfFile.name}</span>
            <span>Pages: {extractedPages.length}</span>
            <span>Words: {wordStats.words.toLocaleString()}</span>
            <span>Chars: {wordStats.chars.toLocaleString()}</span>
            <span>~{wordStats.readMin} min read</span>
          </div>
          <div className="flex items-center gap-3">
            {mode === 'pdf-to-text' && (
              <BrutalToggle
                label="Page dividers"
                checked={includePageHeaders}
                onChange={setIncludePageHeaders}
              />
            )}
            <BrutalButton size="sm" variant="ghost" onClick={() => setPdfFile(null)}>
              Change PDF
            </BrutalButton>
          </div>
        </BrutalCard>

        {mode === 'pdf-word-counter' && (
          <BrutalCard className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ['Words', wordStats.words.toLocaleString()],
                ['Characters', wordStats.chars.toLocaleString()],
                ['No Spaces', wordStats.charsNoSpaces.toLocaleString()],
                ['Lines', wordStats.lines.toLocaleString()],
                ['Reading Time', `${wordStats.readMin} min`],
              ].map(([lbl, val]) => (
                <div key={lbl} className="rounded border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-3">
                  <div className="mono-label text-[var(--ink-3)]">{lbl}</div>
                  <div className="mt-1 font-mono text-lg font-black">{val}</div>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-[var(--bw)] border-[var(--ink)] font-mono uppercase">
                    <th className="py-2 pr-3">Page</th>
                    <th className="py-2 pr-3">Words</th>
                    <th className="py-2 pr-3">Characters</th>
                    <th className="py-2">Snippet</th>
                  </tr>
                </thead>
                <tbody>
                  {extractedPages.map((p) => (
                    <tr key={p.pageNumber} className="border-b border-[var(--line-soft)]">
                      <td className="py-1.5 pr-3 font-mono font-bold">#{p.pageNumber}</td>
                      <td className="py-1.5 pr-3 font-mono">{p.words}</td>
                      <td className="py-1.5 pr-3 font-mono">{p.chars}</td>
                      <td className="max-w-md truncate py-1.5 text-[var(--ink-2)]">{p.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BrutalCard>
        )}

        {mode === 'pdf-to-html' && (
          <div className="grid gap-4 lg:grid-cols-2">
            <BrutalCard className="p-4">
              <div className="mono-label mb-2 text-[var(--ink-3)]">Rendered HTML Preview</div>
              <div
                className="max-h-[420px] overflow-auto rounded border border-[var(--line-mid)] bg-white p-4 text-sm text-neutral-900 [&_h1]:text-lg [&_h1]:font-black [&_h2]:mt-2 [&_h2]:text-base [&_h2]:font-bold [&_section]:mb-4"
                dangerouslySetInnerHTML={{ __html: extractedHtml }}
              />
            </BrutalCard>
            <CodeOutput
              code={extractedHtml}
              title="Extracted HTML"
              filename={`${pdfFile.name.replace(/\.pdf$/i, '')}.html`}
              maxHeight="420px"
            />
          </div>
        )}

        {mode === 'pdf-to-text' && (
          <CodeOutput
            code={combinedText}
            title="Extracted Plain Text"
            filename={`${pdfFile.name.replace(/\.pdf$/i, '')}.txt`}
            maxHeight="460px"
          />
        )}
      </div>
    );
  }

  // 5d. Inspection / Metadata / Size / Structure / Dimensions / Version / Fonts / Attachments / Color Space
  if (isInspectMode && inspection) {
    const dimCsv = [
      'Page,Width(pt),Height(pt),Width(mm),Height(mm),Orientation,Paper,Rotation',
      ...inspection.pageDimensions.map(
        (d) =>
          `${d.pageNumber},${d.widthPt},${d.heightPt},${d.widthMm},${d.heightMm},${d.orientation},${d.paperMatch},${d.rotation}`
      ),
    ].join('\n');

    return (
      <div className="space-y-4">
        <input
          ref={attachInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleAttachFileToPdf(f);
            e.target.value = '';
          }}
        />

        <BrutalCard className="flex flex-wrap items-center justify-between gap-2 p-3.5">
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs font-bold">
            <span>{pdfFile.name}</span>
            <span>PDF {inspection.headerVersion}</span>
            <span>{inspection.pageCount} pages</span>
            <span>{formatBytes(inspection.fileSize)}</span>
            {inspection.isEncrypted && (
              <span className="rounded bg-[var(--yellow)] px-1.5 py-0.5 text-[#1f1e1a]">ENCRYPTED</span>
            )}
          </div>
          <BrutalButton size="sm" variant="ghost" onClick={() => setPdfFile(null)}>
            Inspect Another PDF
          </BrutalButton>
        </BrutalCard>

        {mode === 'pdf-inspector' && (
          <BrutalTabs
            active={inspectorTab}
            onChange={setInspectorTab}
            tabs={[
              { id: 'overview', label: 'Overview & Metadata' },
              { id: 'dimensions', label: 'Page Dimensions', badge: String(inspection.pageCount) },
              { id: 'fonts', label: 'Fonts', badge: String(inspection.fonts.length) },
              { id: 'size', label: 'Size Analyzer' },
              { id: 'structure', label: 'Structure' },
              { id: 'attachments', label: 'Attachments', badge: String(inspection.attachments.length) },
            ]}
          />
        )}

        {(mode === 'pdf-version' || (mode === 'pdf-inspector' && inspectorTab === 'overview')) && (
          <BrutalCard className="space-y-4 p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Header Version', `PDF ${inspection.headerVersion}`],
                ['Catalog Version', inspection.catalogVersion || 'Inherits header'],
                ['Pages', String(inspection.pageCount)],
                ['File Size', formatBytes(inspection.fileSize)],
                ['Encrypted', inspection.isEncrypted ? 'Yes' : 'No'],
                ['Linearized (Fast Web)', inspection.isLinearized ? 'Yes' : 'No'],
                ['Object Streams', inspection.hasObjectStreams ? 'Yes' : 'No'],
                ['Interactive Forms', inspection.hasAcroForm ? 'Yes (AcroForm)' : 'No'],
              ].map(([k, v]) => (
                <div key={k} className="rounded border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-3">
                  <div className="mono-label text-[var(--ink-3)]">{k}</div>
                  <div className="mt-1 font-mono text-sm font-black">{v}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="mono-label text-[var(--ink-2)]">Document Metadata</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['Title', inspection.metadata.title],
                    ['Author', inspection.metadata.author],
                    ['Subject', inspection.metadata.subject],
                    ['Keywords', inspection.metadata.keywords],
                    ['Creator', inspection.metadata.creator],
                    ['Producer', inspection.metadata.producer],
                    ['Created', inspection.metadata.creationDate],
                    ['Modified', inspection.metadata.modificationDate],
                    [
                      'XMP Metadata Stream',
                      inspection.metadata.xmpMetadataBytes > 0
                        ? formatBytes(inspection.metadata.xmpMetadataBytes)
                        : 'None',
                    ],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2 rounded border border-[var(--line-soft)] bg-[var(--field)] px-3 py-2 text-xs">
                    <span className="font-bold text-[var(--ink-2)]">{k}</span>
                    <span className="truncate font-mono text-[var(--ink)]">{v || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          </BrutalCard>
        )}

        {mode === 'pdf-remove-metadata' && (
          <BrutalCard className="space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-black">Detected Metadata & XMP Stream</div>
                <p className="text-xs text-[var(--ink-2)]">
                  Scrubs Title, Author, Subject, Keywords, Creator, Producer, Dates, Trailer /Info, and Catalog /Metadata XMP XML.
                </p>
              </div>
              <BrutalButton variant="primary" disabled={busy} onClick={() => void handleScrubMetadata()}>
                <ShieldAlert className="h-4 w-4" />
                Scrub Metadata & Download
              </BrutalButton>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['Title', inspection.metadata.title],
                  ['Author', inspection.metadata.author],
                  ['Subject', inspection.metadata.subject],
                  ['Keywords', inspection.metadata.keywords],
                  ['Creator', inspection.metadata.creator],
                  ['Producer', inspection.metadata.producer],
                  ['Created', inspection.metadata.creationDate],
                  ['Modified', inspection.metadata.modificationDate],
                  ['XMP Stream Size', formatBytes(inspection.metadata.xmpMetadataBytes)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 rounded border border-[var(--line-mid)] bg-[var(--field)] px-3 py-2 text-xs">
                  <span className="font-bold">{k}</span>
                  <span className="truncate font-mono">{v || 'Empty'}</span>
                </div>
              ))}
            </div>
            {scrubbedInfo && (
              <div className="rounded border-[var(--bw)] border-[var(--success)] bg-[var(--cat-tint)] p-3 text-xs font-bold text-[var(--success)]">
                Verified cleaned PDF saved as {scrubbedInfo.name} ({formatBytes(scrubbedInfo.size)})
              </div>
            )}
          </BrutalCard>
        )}

        {(mode === 'pdf-page-dimensions' || (mode === 'pdf-inspector' && inspectorTab === 'dimensions')) && (
          <BrutalCard className="space-y-3 p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-[var(--bw)] border-[var(--ink)] font-mono uppercase">
                    <th className="py-2 pr-3">Page</th>
                    <th className="py-2 pr-3">Size (pt)</th>
                    <th className="py-2 pr-3">Size (mm)</th>
                    <th className="py-2 pr-3">Size (in)</th>
                    <th className="py-2 pr-3">Orientation</th>
                    <th className="py-2 pr-3">Standard Match</th>
                    <th className="py-2">Rotation</th>
                  </tr>
                </thead>
                <tbody>
                  {inspection.pageDimensions.map((d) => (
                    <tr key={d.pageNumber} className="border-b border-[var(--line-soft)]">
                      <td className="py-1.5 pr-3 font-mono font-bold">#{d.pageNumber}</td>
                      <td className="py-1.5 pr-3 font-mono">{d.widthPt} × {d.heightPt}</td>
                      <td className="py-1.5 pr-3 font-mono">{d.widthMm} × {d.heightMm}</td>
                      <td className="py-1.5 pr-3 font-mono">{d.widthIn} × {d.heightIn}</td>
                      <td className="py-1.5 pr-3">{d.orientation}</td>
                      <td className="py-1.5 pr-3 font-mono font-bold">{d.paperMatch}</td>
                      <td className="py-1.5 font-mono">{d.rotation}°</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <CodeOutput code={dimCsv} title="CSV Export" filename="page-dimensions.csv" maxHeight="160px" />
          </BrutalCard>
        )}

        {(mode === 'pdf-fonts' || (mode === 'pdf-inspector' && inspectorTab === 'fonts')) && (
          <BrutalCard className="p-4">
            <div className="mb-2 font-mono text-xs font-bold text-[var(--ink-2)]">
              {inspection.fonts.length} Font Resource{inspection.fonts.length === 1 ? '' : 's'} Found
            </div>
            {inspection.fonts.length === 0 ? (
              <div className="text-xs text-[var(--ink-3)]">No font dictionaries found (PDF may contain only raster images or outlined vector paths).</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b-[var(--bw)] border-[var(--ink)] font-mono uppercase">
                      <th className="py-2 pr-3">Font Name</th>
                      <th className="py-2 pr-3">Subtype</th>
                      <th className="py-2 pr-3">Encoding</th>
                      <th className="py-2 pr-3">Embedded</th>
                      <th className="py-2">Pages</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspection.fonts.map((f, i) => (
                      <tr key={i} className="border-b border-[var(--line-soft)]">
                        <td className="py-1.5 pr-3 font-bold">{f.name}</td>
                        <td className="py-1.5 pr-3 font-mono">{f.subtype}</td>
                        <td className="py-1.5 pr-3 font-mono">{f.encoding}</td>
                        <td className="py-1.5 pr-3">
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${f.embedded ? 'bg-[var(--mint)] text-[#15241c]' : 'bg-[var(--yellow)] text-[#1f1e1a]'}`}>
                            {f.embedded ? 'EMBEDDED' : 'SYSTEM'}
                          </span>
                        </td>
                        <td className="py-1.5 font-mono">{f.pages.slice(0, 12).join(', ')}{f.pages.length > 12 ? '…' : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </BrutalCard>
        )}

        {(mode === 'pdf-size-analyzer' || (mode === 'pdf-inspector' && inspectorTab === 'size')) && (
          <BrutalCard className="space-y-4 p-4">
            <div className="space-y-2">
              <div className="mono-label text-[var(--ink-2)]">Byte Distribution by Object Category</div>
              {inspection.sizeBreakdown.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold">
                    <span>{cat.category} ({cat.count} objects)</span>
                    <span className="font-mono">{formatBytes(cat.bytes)} ({cat.percent}%)</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded border border-[var(--ink)] bg-[var(--field)]">
                    <div
                      className="h-full bg-[var(--cat)]"
                      style={{ width: `${Math.min(100, Math.max(1, cat.percent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div>
              <div className="mono-label mb-2 text-[var(--ink-2)]">Top Largest Indirect Objects</div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b-[var(--bw)] border-[var(--ink)] font-mono uppercase">
                      <th className="py-1.5 pr-3">Object Ref</th>
                      <th className="py-1.5 pr-3">Type</th>
                      <th className="py-1.5">Size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspection.largestObjects.map((o) => (
                      <tr key={o.ref} className="border-b border-[var(--line-soft)]">
                        <td className="py-1.5 pr-3 font-mono font-bold">{o.ref}</td>
                        <td className="py-1.5 pr-3">{o.type}</td>
                        <td className="py-1.5 font-mono">{formatBytes(o.bytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </BrutalCard>
        )}

        {(mode === 'pdf-structure' || (mode === 'pdf-inspector' && inspectorTab === 'structure')) && (
          <BrutalCard className="space-y-3 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded border border-[var(--ink)] bg-[var(--field)] p-3">
                <div className="mono-label text-[var(--ink-3)]">Indirect Objects</div>
                <div className="mt-1 font-mono text-lg font-black">{inspection.totalIndirectObjects}</div>
              </div>
              <div className="rounded border border-[var(--ink)] bg-[var(--field)] p-3 sm:col-span-2">
                <div className="mono-label text-[var(--ink-3)]">Root Catalog Keys</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {inspection.catalogKeys.map((k) => (
                    <span key={k} className="rounded border border-[var(--ink)] bg-[var(--surface)] px-2 py-0.5 font-mono text-xs font-bold">
                      /{k}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </BrutalCard>
        )}

        {mode === 'pdf-color-space' && (
          <BrutalCard className="p-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-[var(--bw)] border-[var(--ink)] font-mono uppercase">
                    <th className="py-2 pr-3">Page</th>
                    <th className="py-2 pr-3">Page Resource Color Spaces</th>
                    <th className="py-2">Image Color Spaces</th>
                  </tr>
                </thead>
                <tbody>
                  {inspection.colorSpaces.map((c) => (
                    <tr key={c.pageNumber} className="border-b border-[var(--line-soft)]">
                      <td className="py-1.5 pr-3 font-mono font-bold">#{c.pageNumber}</td>
                      <td className="py-1.5 pr-3 font-mono">{c.colorSpaces.join(', ') || '—'}</td>
                      <td className="py-1.5 font-mono">{c.imageColorSpaces.join(', ') || 'None'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BrutalCard>
        )}

        {(mode === 'pdf-attachments' || (mode === 'pdf-inspector' && inspectorTab === 'attachments')) && (
          <BrutalCard className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="mono-label text-[var(--ink-2)]">
                Embedded Files ({inspection.attachments.length})
              </div>
              <BrutalButton size="sm" onClick={() => attachInputRef.current?.click()}>
                <Paperclip className="h-3.5 w-3.5" />
                Embed New Attachment
              </BrutalButton>
            </div>
            {inspection.attachments.length === 0 ? (
              <div className="rounded border border-dashed border-[var(--line-mid)] p-4 text-center text-xs text-[var(--ink-3)]">
                No embedded file attachments in this PDF. Click &ldquo;Embed New Attachment&rdquo; to attach any file inside the PDF.
              </div>
            ) : (
              <div className="space-y-2">
                {inspection.attachments.map((att, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 rounded border-[1.5px] border-[var(--ink)] bg-[var(--field)] p-2.5 text-xs">
                    <div>
                      <div className="font-bold">{att.name}</div>
                      <div className="font-mono text-[11px] text-[var(--ink-3)]">
                        {att.mime} · {formatBytes(att.size)}
                      </div>
                    </div>
                    <BrutalButton
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        triggerBlobDownload(
                          new Blob([new Uint8Array(att.bytes)], { type: att.mime }),
                          att.name
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Extract
                    </BrutalButton>
                  </div>
                ))}
              </div>
            )}
          </BrutalCard>
        )}
      </div>
    );
  }

  return (
    <BrutalCard className="p-6 text-center text-sm text-[var(--ink-2)]">
      {busy ? 'Processing PDF…' : 'Ready'}
    </BrutalCard>
  );
};

export default PdfConvertInspectEngine;
