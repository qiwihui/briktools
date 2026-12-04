import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
  type PDFObject,
} from 'pdf-lib';
import { loadPdfJsDoc, matchPaperName, pdfjsLib } from './pdfCore';

export interface PdfPageDimInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  widthMm: number;
  heightMm: number;
  widthIn: number;
  heightIn: number;
  orientation: 'Portrait' | 'Landscape' | 'Square';
  paperMatch: string;
  rotation: number;
}

export interface PdfFontInfo {
  name: string;
  subtype: string;
  encoding: string;
  embedded: boolean;
  pages: number[];
}

export interface PdfColorSpaceInfo {
  pageNumber: number;
  colorSpaces: string[];
  imageColorSpaces: string[];
}

export interface PdfSizeCategory {
  category: string;
  bytes: number;
  count: number;
  percent: number;
}

export interface PdfAttachmentInfo {
  name: string;
  size: number;
  mime: string;
  bytes: Uint8Array;
}

export interface PdfExtractedImage {
  id: string;
  pageNumber: number;
  width: number;
  height: number;
  format: 'jpg' | 'png';
  bytes: Uint8Array;
  dataUrl: string;
  colorSpace: string;
}

export interface PdfFullInspection {
  fileSize: number;
  headerVersion: string;
  catalogVersion: string | null;
  pageCount: number;
  isEncrypted: boolean;
  isLinearized: boolean;
  hasObjectStreams: boolean;
  hasAcroForm: boolean;
  metadata: {
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    creator?: string;
    producer?: string;
    creationDate?: string;
    modificationDate?: string;
    xmpMetadataBytes: number;
  };
  pageDimensions: PdfPageDimInfo[];
  fonts: PdfFontInfo[];
  colorSpaces: PdfColorSpaceInfo[];
  sizeBreakdown: PdfSizeCategory[];
  largestObjects: { ref: string; type: string; bytes: number }[];
  catalogKeys: string[];
  totalIndirectObjects: number;
  attachments: PdfAttachmentInfo[];
}

async function inflateDeflate(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') return raw;
  const attempts: CompressionFormat[] = ['deflate', 'deflate-raw'];
  for (const fmt of attempts) {
    try {
      const ds = new DecompressionStream(fmt);
      const stream = new Blob([new Uint8Array(raw)]).stream().pipeThrough(ds);
      const ab = await new Response(stream).arrayBuffer();
      return new Uint8Array(ab);
    } catch {
      // try next format
    }
  }
  return raw;
}

function readStreamFilterNames(dict: PDFDict): string[] {
  const f = dict.get(PDFName.of('Filter'));
  if (!f) return [];
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) {
    const out: string[] = [];
    for (let i = 0; i < f.size(); i++) {
      const item = f.get(i);
      if (item instanceof PDFName) out.push(item.decodeText());
    }
    return out;
  }
  return [];
}

function decodePdfString(obj: PDFObject | undefined): string {
  if (obj instanceof PDFString || obj instanceof PDFHexString) return obj.decodeText();
  return '';
}

export async function inspectPdfBytes(bytes: Uint8Array): Promise<PdfFullInspection> {
  // Read header %PDF-1.x from first 64 bytes
  const headStr = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(1024, bytes.length)));
  const headerMatch = headStr.match(/%PDF-(\d+\.\d+)/);
  const headerVersion = headerMatch ? headerMatch[1] : 'Unknown';
  const isLinearized = headStr.includes('/Linearized');

  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const catalog = doc.catalog;
  const catalogVersionObj = catalog.get(PDFName.of('Version'));
  const catalogVersion = catalogVersionObj instanceof PDFName ? catalogVersionObj.decodeText() : null;
  const catalogKeys = catalog.keys().map((k) => k.decodeText());
  const hasAcroForm = catalog.has(PDFName.of('AcroForm'));

  const xmpRef = catalog.get(PDFName.of('Metadata'));
  const xmpObj = doc.context.lookup(xmpRef);
  const xmpMetadataBytes = xmpObj instanceof PDFStream ? xmpObj.getContentsSize() : 0;

  let hasObjectStreams = false;
  const catTotals: Record<string, { bytes: number; count: number }> = {
    Images: { bytes: 0, count: 0 },
    'Content Streams': { bytes: 0, count: 0 },
    Fonts: { bytes: 0, count: 0 },
    'Metadata & XMP': { bytes: 0, count: 0 },
    'Pages & Catalog': { bytes: 0, count: 0 },
    Other: { bytes: 0, count: 0 },
  };
  const largestObjects: { ref: string; type: string; bytes: number }[] = [];

  const indirect = doc.context.enumerateIndirectObjects();
  for (const [ref, obj] of indirect) {
    const sz = obj.sizeInBytes();
    let kind = 'Other';
    let typeLabel = obj.constructor.name;

    if (obj instanceof PDFStream) {
      const sub = obj.dict.get(PDFName.of('Subtype'));
      const typ = obj.dict.get(PDFName.of('Type'));
      const subName = sub instanceof PDFName ? sub.decodeText() : '';
      const typName = typ instanceof PDFName ? typ.decodeText() : '';
      if (typName === 'ObjStm') hasObjectStreams = true;
      if (subName === 'Image') {
        kind = 'Images';
        typeLabel = 'Image Stream';
      } else if (typName === 'Metadata' || subName === 'XML') {
        kind = 'Metadata & XMP';
        typeLabel = 'Metadata Stream';
      } else if (obj.dict.has(PDFName.of('Length1')) || typName === 'FontFile') {
        kind = 'Fonts';
        typeLabel = 'Font Program';
      } else {
        kind = 'Content Streams';
        typeLabel = 'Stream';
      }
    } else if (obj instanceof PDFDict) {
      const typ = obj.get(PDFName.of('Type'));
      const typName = typ instanceof PDFName ? typ.decodeText() : '';
      if (typName === 'Font' || typName === 'FontDescriptor') {
        kind = 'Fonts';
        typeLabel = typName;
      } else if (typName === 'Catalog' || typName === 'Pages' || typName === 'Page') {
        kind = 'Pages & Catalog';
        typeLabel = typName;
      } else if (typName) {
        typeLabel = typName;
      }
    }

    catTotals[kind].bytes += sz;
    catTotals[kind].count += 1;
    largestObjects.push({ ref: ref.toString(), type: typeLabel, bytes: sz });
  }

  largestObjects.sort((a, b) => b.bytes - a.bytes);
  const totalMeasured = Math.max(
    1,
    Object.values(catTotals).reduce((acc, v) => acc + v.bytes, 0)
  );
  const sizeBreakdown: PdfSizeCategory[] = Object.entries(catTotals)
    .map(([category, v]) => ({
      category,
      bytes: v.bytes,
      count: v.count,
      percent: Math.round((v.bytes / totalMeasured) * 1000) / 10,
    }))
    .sort((a, b) => b.bytes - a.bytes);

  // Pages, dimensions, fonts, color spaces
  const pageDimensions: PdfPageDimInfo[] = [];
  const fontMap = new Map<string, PdfFontInfo>();
  const colorSpaces: PdfColorSpaceInfo[] = [];

  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const { width, height } = page.getSize();
    const rot = page.getRotation().angle;
    const isQuarter = rot === 90 || rot === 270;
    const effW = isQuarter ? height : width;
    const effH = isQuarter ? width : height;
    const orientation: PdfPageDimInfo['orientation'] =
      Math.abs(effW - effH) < 2 ? 'Square' : effW > effH ? 'Landscape' : 'Portrait';

    pageDimensions.push({
      pageNumber: i + 1,
      widthPt: Math.round(effW * 10) / 10,
      heightPt: Math.round(effH * 10) / 10,
      widthMm: Math.round((effW * 25.4) / 72 * 10) / 10,
      heightMm: Math.round((effH * 25.4) / 72 * 10) / 10,
      widthIn: Math.round((effW / 72) * 100) / 100,
      heightIn: Math.round((effH / 72) * 100) / 100,
      orientation,
      paperMatch: matchPaperName(effW, effH),
      rotation: rot,
    });

    const resources = doc.context.lookupMaybe(page.node.get(PDFName.of('Resources')), PDFDict);
    const pageCs = new Set<string>();
    const imgCs = new Set<string>();

    if (resources) {
      // Fonts
      const fontDict = doc.context.lookupMaybe(resources.get(PDFName.of('Font')), PDFDict);
      if (fontDict) {
        for (const [, fVal] of fontDict.entries()) {
          const fObj = doc.context.lookupMaybe(fVal, PDFDict);
          if (!fObj) continue;
          const baseObj = fObj.get(PDFName.of('BaseFont'));
          const baseName =
            baseObj instanceof PDFName ? baseObj.decodeText().replace(/^[A-Z]{6}\+/, '') : 'Unnamed';
          const subtypeObj = fObj.get(PDFName.of('Subtype'));
          const subtype = subtypeObj instanceof PDFName ? subtypeObj.decodeText() : 'Unknown';
          const encObj = fObj.get(PDFName.of('Encoding'));
          const encoding =
            encObj instanceof PDFName
              ? encObj.decodeText()
              : encObj instanceof PDFDict
              ? 'Custom Dict'
              : 'Built-in';

          let embedded = false;
          const fd = doc.context.lookupMaybe(fObj.get(PDFName.of('FontDescriptor')), PDFDict);
          if (fd && (fd.has(PDFName.of('FontFile')) || fd.has(PDFName.of('FontFile2')) || fd.has(PDFName.of('FontFile3')))) {
            embedded = true;
          }
          // Check DescendantFonts for Type0
          const descArr = doc.context.lookupMaybe(fObj.get(PDFName.of('DescendantFonts')), PDFArray);
          if (descArr && descArr.size() > 0) {
            const descDict = doc.context.lookupMaybe(descArr.get(0), PDFDict);
            const dfd = descDict ? doc.context.lookupMaybe(descDict.get(PDFName.of('FontDescriptor')), PDFDict) : undefined;
            if (dfd && (dfd.has(PDFName.of('FontFile')) || dfd.has(PDFName.of('FontFile2')) || dfd.has(PDFName.of('FontFile3')))) {
              embedded = true;
            }
          }

          const key = `${baseName}|${subtype}|${embedded}`;
          const existing = fontMap.get(key);
          if (existing) {
            if (!existing.pages.includes(i + 1)) existing.pages.push(i + 1);
          } else {
            fontMap.set(key, {
              name: baseName,
              subtype,
              encoding,
              embedded,
              pages: [i + 1],
            });
          }
        }
      }

      // ColorSpaces
      const csDict = doc.context.lookupMaybe(resources.get(PDFName.of('ColorSpace')), PDFDict);
      if (csDict) {
        for (const [, csVal] of csDict.entries()) {
          const resolved = doc.context.lookup(csVal);
          if (resolved instanceof PDFName) pageCs.add(resolved.decodeText());
          else if (resolved instanceof PDFArray && resolved.size() > 0) {
            const first = resolved.get(0);
            if (first instanceof PDFName) pageCs.add(first.decodeText());
          }
        }
      }

      // XObject Images color spaces
      const xobjDict = doc.context.lookupMaybe(resources.get(PDFName.of('XObject')), PDFDict);
      if (xobjDict) {
        for (const [, xVal] of xobjDict.entries()) {
          const xStream = doc.context.lookup(xVal);
          if (xStream instanceof PDFStream) {
            const sub = xStream.dict.get(PDFName.of('Subtype'));
            if (sub instanceof PDFName && sub.decodeText() === 'Image') {
              const cs = doc.context.lookup(xStream.dict.get(PDFName.of('ColorSpace')));
              if (cs instanceof PDFName) imgCs.add(cs.decodeText());
              else if (cs instanceof PDFArray && cs.size() > 0) {
                const first = cs.get(0);
                if (first instanceof PDFName) imgCs.add(first.decodeText());
              }
            }
          }
        }
      }
    }

    if (pageCs.size === 0 && imgCs.size === 0) {
      pageCs.add('DeviceRGB / DeviceGray (implicit)');
    }
    colorSpaces.push({
      pageNumber: i + 1,
      colorSpaces: Array.from(pageCs),
      imageColorSpaces: Array.from(imgCs),
    });
  }

  // Attachments via Catalog /Names /EmbeddedFiles
  const attachments: PdfAttachmentInfo[] = [];
  const collectFileSpec = async (specObj: PDFObject | undefined) => {
    const spec = doc.context.lookupMaybe(specObj, PDFDict);
    if (!spec) return;
    const fname =
      decodePdfString(doc.context.lookup(spec.get(PDFName.of('UF')))) ||
      decodePdfString(doc.context.lookup(spec.get(PDFName.of('F')))) ||
      'attachment.bin';
    const ef = doc.context.lookupMaybe(spec.get(PDFName.of('EF')), PDFDict);
    if (!ef) return;
    const streamRef = ef.get(PDFName.of('UF')) ?? ef.get(PDFName.of('F'));
    const stream = doc.context.lookup(streamRef);
    if (!(stream instanceof PDFStream)) return;
    let fileBytes = stream.getContents();
    const filters = readStreamFilterNames(stream.dict);
    if (filters.includes('FlateDecode')) {
      fileBytes = await inflateDeflate(fileBytes);
    }
    const subObj = stream.dict.get(PDFName.of('Subtype'));
    const mime = subObj instanceof PDFName ? subObj.decodeText().replace('#2F', '/') : 'application/octet-stream';
    attachments.push({ name: fname, size: fileBytes.length, mime, bytes: fileBytes });
  };

  const namesDict = doc.context.lookupMaybe(catalog.get(PDFName.of('Names')), PDFDict);
  const embeddedFilesTree = namesDict
    ? doc.context.lookupMaybe(namesDict.get(PDFName.of('EmbeddedFiles')), PDFDict)
    : undefined;

  const walkNameTree = async (node: PDFDict | undefined) => {
    if (!node) return;
    const namesArr = doc.context.lookupMaybe(node.get(PDFName.of('Names')), PDFArray);
    if (namesArr) {
      for (let i = 1; i < namesArr.size(); i += 2) {
        await collectFileSpec(namesArr.get(i));
      }
    }
    const kidsArr = doc.context.lookupMaybe(node.get(PDFName.of('Kids')), PDFArray);
    if (kidsArr) {
      for (let i = 0; i < kidsArr.size(); i++) {
        await walkNameTree(doc.context.lookupMaybe(kidsArr.get(i), PDFDict));
      }
    }
  };
  await walkNameTree(embeddedFilesTree);

  const kw = doc.getKeywords();
  return {
    fileSize: bytes.length,
    headerVersion,
    catalogVersion,
    pageCount: doc.getPageCount(),
    isEncrypted: doc.isEncrypted,
    isLinearized,
    hasObjectStreams,
    hasAcroForm,
    metadata: {
      title: doc.getTitle(),
      author: doc.getAuthor(),
      subject: doc.getSubject(),
      keywords: Array.isArray(kw) ? kw.join(', ') : kw,
      creator: doc.getCreator(),
      producer: doc.getProducer(),
      creationDate: doc.getCreationDate()?.toISOString(),
      modificationDate: doc.getModificationDate()?.toISOString(),
      xmpMetadataBytes,
    },
    pageDimensions,
    fonts: Array.from(fontMap.values()),
    colorSpaces,
    sizeBreakdown,
    largestObjects: largestObjects.slice(0, 15),
    catalogKeys,
    totalIndirectObjects: indirect.length,
    attachments,
  };
}

export async function extractEmbeddedImagesFromPdf(bytes: Uint8Array): Promise<PdfExtractedImage[]> {
  const results: PdfExtractedImage[] = [];
  const seenKeys = new Set<string>();

  // 1. Extract native DCTDecode JPEGs cleanly from pdf-lib streams
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
      if (!(obj instanceof PDFRawStream)) continue;
      const sub = obj.dict.get(PDFName.of('Subtype'));
      if (!(sub instanceof PDFName) || sub.decodeText() !== 'Image') continue;
      const filters = readStreamFilterNames(obj.dict);
      if (filters.length === 1 && filters[0] === 'DCTDecode') {
        const wObj = obj.dict.get(PDFName.of('Width'));
        const hObj = obj.dict.get(PDFName.of('Height'));
        const w = wObj instanceof PDFNumber ? wObj.asNumber() : 0;
        const h = hObj instanceof PDFNumber ? hObj.asNumber() : 0;
        const csObj = obj.dict.get(PDFName.of('ColorSpace'));
        const cs = csObj instanceof PDFName ? csObj.decodeText() : 'DeviceRGB';
        const jpgBytes = obj.contents.slice();
        const blob = new Blob([jpgBytes], { type: 'image/jpeg' });
        const dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(blob);
        });
        seenKeys.add(`${w}x${h}-${jpgBytes.length}`);
        results.push({
          id: ref.toString(),
          pageNumber: 1,
          width: w,
          height: h,
          format: 'jpg',
          bytes: jpgBytes,
          dataUrl,
          colorSpace: cs,
        });
      }
    }
  } catch {
    // fallback to pdfjs extraction
  }

  // 2. Also extract decoded bitmap images via pdfjs-dist operator lists (catches FlateDecode, JPX, etc.)
  const jsDoc = await loadPdfJsDoc(bytes);
  try {
    for (let p = 1; p <= jsDoc.numPages; p++) {
      const page = await jsDoc.getPage(p);
      // Trigger render on tiny offscreen canvas so page.objs populates all image resources
      const vp = page.getViewport({ scale: 0.2 });
      const tmp = document.createElement('canvas');
      tmp.width = Math.max(1, Math.round(vp.width));
      tmp.height = Math.max(1, Math.round(vp.height));
      await page.render({ canvas: tmp, viewport: vp }).promise;

      const ops = await page.getOperatorList();
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        if (
          fn === pdfjsLib.OPS.paintImageXObject ||
          fn === pdfjsLib.OPS.paintImageMaskXObject
        ) {
          const objId = ops.argsArray[i]?.[0];
          if (!objId || typeof objId !== 'string') continue;
          if (seenKeys.has(`pdfjs:${objId}`)) continue;
          seenKeys.add(`pdfjs:${objId}`);

          let imgData: unknown = null;
          try {
            if (page.objs.has(objId)) imgData = page.objs.get(objId);
          } catch {
            imgData = null;
          }
          if (!imgData || typeof imgData !== 'object') continue;
          const d = imgData as {
            width?: number;
            height?: number;
            data?: Uint8ClampedArray | Uint8Array;
            bitmap?: ImageBitmap;
            kind?: number;
          };
          const w = d.width ?? 0;
          const h = d.height ?? 0;
          if (w < 8 || h < 8) continue;

          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (!ctx) continue;

          if (d.bitmap) {
            ctx.drawImage(d.bitmap, 0, 0);
          } else if (d.data) {
            const rgba = new Uint8ClampedArray(w * h * 4);
            if (d.data.length === w * h * 4) {
              rgba.set(d.data);
            } else if (d.data.length === w * h * 3) {
              for (let px = 0, q = 0; px < w * h; px++, q += 3) {
                rgba[px * 4] = d.data[q];
                rgba[px * 4 + 1] = d.data[q + 1];
                rgba[px * 4 + 2] = d.data[q + 2];
                rgba[px * 4 + 3] = 255;
              }
            } else if (d.data.length === w * h) {
              for (let px = 0; px < w * h; px++) {
                const v = d.data[px];
                rgba[px * 4] = v;
                rgba[px * 4 + 1] = v;
                rgba[px * 4 + 2] = v;
                rgba[px * 4 + 3] = 255;
              }
            } else {
              continue;
            }
            ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
          } else {
            continue;
          }

          const pngBlob = await new Promise<Blob | null>((resolve) =>
            c.toBlob((b) => resolve(b), 'image/png')
          );
          if (!pngBlob) continue;
          const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
          // Avoid duplicate if same dims were already captured as raw JPG
          const approxKey = `${w}x${h}`;
          const alreadyJpg = results.some((r) => r.format === 'jpg' && `${r.width}x${r.height}` === approxKey);
          if (alreadyJpg) continue;

          results.push({
            id: `${p}-${objId}`,
            pageNumber: p,
            width: w,
            height: h,
            format: 'png',
            bytes: pngBytes,
            dataUrl: c.toDataURL('image/png'),
            colorSpace: 'Decoded RGBA',
          });
        }
      }
    }
  } finally {
    await jsDoc.destroy();
  }

  return results;
}
