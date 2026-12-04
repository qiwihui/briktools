import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FilePlus2,
  ImagePlus,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Download,
} from 'lucide-react';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import type { ToolEngineProps } from '../../types/tool';
import { useApp } from '../../store/AppContext';
import { loadProject, saveProject } from '../../store/db';
import {
  BrutalButton,
  BrutalCard,
  BrutalInput,
  BrutalSelect,
  BrutalToggle,
  triggerBlobDownload,
} from '../../components/ui';

interface CurrencyDef {
  code: string;
  symbol: string;
  pdfSymbol: string;
  name: string;
  decimals: number;
}

const CURRENCIES: CurrencyDef[] = [
  { code: 'USD', symbol: '$', pdfSymbol: '$', name: 'US Dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', pdfSymbol: 'EUR ', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', pdfSymbol: '£', name: 'British Pound', decimals: 2 },
  { code: 'JPY', symbol: '¥', pdfSymbol: 'JPY ', name: 'Japanese Yen', decimals: 0 },
  { code: 'CNY', symbol: '¥', pdfSymbol: 'CNY ', name: 'Chinese Yuan', decimals: 2 },
  { code: 'CAD', symbol: 'CA$', pdfSymbol: 'CA$', name: 'Canadian Dollar', decimals: 2 },
  { code: 'AUD', symbol: 'A$', pdfSymbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  { code: 'CHF', symbol: 'CHF ', pdfSymbol: 'CHF ', name: 'Swiss Franc', decimals: 2 },
  { code: 'INR', symbol: '₹', pdfSymbol: 'INR ', name: 'Indian Rupee', decimals: 2 },
  { code: 'KRW', symbol: '₩', pdfSymbol: 'KRW ', name: 'South Korean Won', decimals: 0 },
  { code: 'SGD', symbol: 'S$', pdfSymbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
  { code: 'HKD', symbol: 'HK$', pdfSymbol: 'HK$', name: 'Hong Kong Dollar', decimals: 2 },
  { code: 'BRL', symbol: 'R$', pdfSymbol: 'R$', name: 'Brazilian Real', decimals: 2 },
  { code: 'MXN', symbol: 'MX$', pdfSymbol: 'MX$', name: 'Mexican Peso', decimals: 2 },
  { code: 'SEK', symbol: 'kr ', pdfSymbol: 'SEK ', name: 'Swedish Krona', decimals: 2 },
  { code: 'AED', symbol: 'AED ', pdfSymbol: 'AED ', name: 'UAE Dirham', decimals: 2 },
];

interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

interface BusinessDocState {
  docTitle: string;
  docNumber: string;
  issueDate: string;
  dueDate: string;
  poNumber: string;
  paperSize: 'letter' | 'a4';
  currencyCode: string;
  accentColor: string;
  logoDataUrl: string;
  fromName: string;
  fromDetails: string;
  toLabel: string;
  toName: string;
  toDetails: string;
  showQuantity: boolean;
  qtyLabel: string;
  rateLabel: string;
  showPrices: boolean;
  items: LineItem[];
  taxPercent: number;
  discountValue: number;
  discountMode: 'percent' | 'fixed';
  shipping: number;
  amountPaid: number;
  notes: string;
  terms: string;
}

interface DocTypePreset {
  docTitle: string;
  prefix: string;
  toLabel: string;
  qtyLabel: string;
  rateLabel: string;
  showQuantity: boolean;
  showPrices: boolean;
  defaultNotes: string;
  defaultTerms: string;
  defaultItems: Omit<LineItem, 'id'>[];
}

const DOC_PRESETS: Record<string, DocTypePreset> = {
  'invoice-generator': {
    docTitle: 'INVOICE',
    prefix: 'INV',
    toLabel: 'Bill To',
    qtyLabel: 'Qty',
    rateLabel: 'Rate',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Thank you for your business.',
    defaultTerms: 'Payment due within 30 days of invoice date.',
    defaultItems: [
      { description: 'Product Design & Architecture', quantity: 1, unitPrice: 1200 },
      { description: 'Frontend Implementation Sprint', quantity: 2, unitPrice: 850 },
    ],
  },
  'receipt-generator': {
    docTitle: 'PAYMENT RECEIPT',
    prefix: 'RCPT',
    toLabel: 'Received From',
    qtyLabel: 'Qty',
    rateLabel: 'Amount',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Payment received in full. Thank you!',
    defaultTerms: 'Paid via bank transfer.',
    defaultItems: [{ description: 'Consulting Retainer — Monthly', quantity: 1, unitPrice: 1500 }],
  },
  'quote-generator': {
    docTitle: 'QUOTE',
    prefix: 'QTE',
    toLabel: 'Prepared For',
    qtyLabel: 'Qty',
    rateLabel: 'Unit Price',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'This quotation covers the proposed scope outlined above.',
    defaultTerms: 'Quote valid for 30 days from issue date.',
    defaultItems: [
      { description: 'Discovery & Technical Specification', quantity: 1, unitPrice: 900 },
      { description: 'Custom Integration Package', quantity: 1, unitPrice: 2400 },
    ],
  },
  'bill-generator': {
    docTitle: 'BILL',
    prefix: 'BILL',
    toLabel: 'Billed To',
    qtyLabel: 'Qty',
    rateLabel: 'Price',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Please remit payment referencing the bill number.',
    defaultTerms: 'Net 15 days.',
    defaultItems: [{ description: 'Monthly Service & Hosting Fee', quantity: 1, unitPrice: 320 }],
  },
  'expense-report': {
    docTitle: 'EXPENSE REPORT',
    prefix: 'EXP',
    toLabel: 'Submitted By / Dept',
    qtyLabel: 'Units',
    rateLabel: 'Cost',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'All receipts attached for reimbursement review.',
    defaultTerms: 'Reimbursement requested per company travel policy.',
    defaultItems: [
      { description: 'Flight & Rail Travel', quantity: 1, unitPrice: 480 },
      { description: 'Hotel Accommodation (2 nights)', quantity: 2, unitPrice: 175 },
      { description: 'Client Dinner & Meals', quantity: 1, unitPrice: 95 },
    ],
  },
  'packing-slip': {
    docTitle: 'PACKING SLIP',
    prefix: 'PKG',
    toLabel: 'Ship To',
    qtyLabel: 'Qty Shipped',
    rateLabel: 'Unit Value',
    showQuantity: true,
    showPrices: false,
    defaultNotes: 'Inspect contents upon arrival and report discrepancies within 48 hours.',
    defaultTerms: 'Carrier: Express Ground · Box 1 of 1',
    defaultItems: [
      { description: 'SKU-1042 · Mechanical Keyboard (Space Gray)', quantity: 4, unitPrice: 140 },
      { description: 'SKU-2091 · Braided USB-C Cable (2m)', quantity: 8, unitPrice: 18 },
    ],
  },
  'purchase-order': {
    docTitle: 'PURCHASE ORDER',
    prefix: 'PO',
    toLabel: 'Vendor',
    qtyLabel: 'Order Qty',
    rateLabel: 'Unit Cost',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Please confirm expected ship date upon receipt of this PO.',
    defaultTerms: 'Deliver to warehouse loading dock B. Reference PO# on all packages.',
    defaultItems: [
      { description: 'Aluminum Enclosures — Batch A', quantity: 50, unitPrice: 24 },
      { description: 'Packaging Inserts & Labels', quantity: 100, unitPrice: 2.5 },
    ],
  },
  'proforma-invoice': {
    docTitle: 'PROFORMA INVOICE',
    prefix: 'PI',
    toLabel: 'Buyer / Importer',
    qtyLabel: 'Qty',
    rateLabel: 'Unit Price',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Proforma invoice issued for customs clearance and advance payment.',
    defaultTerms: 'Incoterms: FOB · Lead time: 14 business days after deposit.',
    defaultItems: [
      { description: 'Industrial Sensor Assembly Model S4', quantity: 10, unitPrice: 310 },
      { description: 'Export Crating & Documentation', quantity: 1, unitPrice: 150 },
    ],
  },
  'credit-note': {
    docTitle: 'CREDIT NOTE',
    prefix: 'CN',
    toLabel: 'Credited To',
    qtyLabel: 'Qty',
    rateLabel: 'Credit Amount',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Credit applied against prior invoice balance.',
    defaultTerms: 'This credit note may be applied to future invoices or refunded.',
    defaultItems: [{ description: 'Returned / Adjusted Line Item Credit', quantity: 1, unitPrice: 250 }],
  },
  'invoice-hours': {
    docTitle: 'TIMESHEET INVOICE',
    prefix: 'HRS',
    toLabel: 'Bill To',
    qtyLabel: 'Hours',
    rateLabel: 'Hourly Rate',
    showQuantity: true,
    showPrices: true,
    defaultNotes: 'Breakdown of billable hours for the current period.',
    defaultTerms: 'Payment due within 14 days.',
    defaultItems: [
      { description: 'Senior Engineering & Code Review', quantity: 24.5, unitPrice: 150 },
      { description: 'System Architecture Workshop', quantity: 6, unitPrice: 175 },
    ],
  },
};

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function createInitialState(docType: string, initialText?: string | null): BusinessDocState {
  const preset = DOC_PRESETS[docType] ?? DOC_PRESETS['invoice-generator'];
  const today = new Date().toISOString().slice(0, 10);
  return {
    docTitle: preset.docTitle,
    docNumber: `${preset.prefix}-${new Date().getFullYear()}-001`,
    issueDate: today,
    dueDate: addDaysIso(today, 30),
    poNumber: '',
    paperSize: 'letter',
    currencyCode: 'USD',
    accentColor: '#2b2a27',
    logoDataUrl: '',
    fromName: 'Northstar Studio LLC',
    fromDetails: '420 Market Street, Suite 300\nSan Francisco, CA 94105\nbilling@northstar.example',
    toLabel: preset.toLabel,
    toName: 'Acme Corporation',
    toDetails: '100 Innovation Way\nAustin, TX 78701\nap@acme.example',
    showQuantity: preset.showQuantity,
    qtyLabel: preset.qtyLabel,
    rateLabel: preset.rateLabel,
    showPrices: preset.showPrices,
    items: preset.defaultItems.map((it) => ({ ...it, id: uid() })),
    taxPercent: docType === 'packing-slip' ? 0 : 8.5,
    discountValue: 0,
    discountMode: 'percent',
    shipping: 0,
    amountPaid: docType === 'receipt-generator' ? 1500 : 0,
    notes: initialText?.trim() ? initialText.trim() : preset.defaultNotes,
    terms: preset.defaultTerms,
  };
}

function safePdfAscii(s: string): string {
  return s
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '--')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7e\xa0-\xff\u20ac]/g, '?');
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').padEnd(6, '0').slice(0, 6);
  return rgb(
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255
  );
}

const InvoiceDocumentEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
  onRegisterActions,
}) => {
  const docType = String(tool.preset.docType ?? tool.slug);
  const { showToast } = useApp();

  const [doc, setDoc] = useState<BusinessDocState>(() => createInitialState(docType, initialText));
  const [hydrated, setHydrated] = useState(false);
  const [exporting, setExporting] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const consumedFileRef = useRef<File | null>(null);

  const currency = useMemo(
    () => CURRENCIES.find((c) => c.code === doc.currencyCode) ?? CURRENCIES[0],
    [doc.currencyCode]
  );

  const fmtMoney = useCallback(
    (amount: number, forPdf = false) => {
      const sign = amount < 0 ? '-' : '';
      const abs = Math.abs(amount);
      const formatted = abs.toLocaleString('en-US', {
        minimumFractionDigits: currency.decimals,
        maximumFractionDigits: currency.decimals,
      });
      const sym = forPdf ? currency.pdfSymbol : currency.symbol;
      return `${sign}${sym}${formatted}`;
    },
    [currency]
  );

  const totals = useMemo(() => {
    const subtotal = doc.items.reduce(
      (sum, it) => sum + (doc.showQuantity ? it.quantity : 1) * it.unitPrice,
      0
    );
    const discount =
      doc.discountMode === 'percent'
        ? subtotal * (Math.max(0, doc.discountValue) / 100)
        : Math.max(0, doc.discountValue);
    const taxable = Math.max(0, subtotal - discount);
    const tax = taxable * (Math.max(0, doc.taxPercent) / 100);
    const shipping = Math.max(0, doc.shipping);
    const total = taxable + tax + shipping;
    const balanceDue = Math.max(0, total - Math.max(0, doc.amountPaid));
    return { subtotal, discount, tax, shipping, total, balanceDue };
  }, [doc.amountPaid, doc.discountMode, doc.discountValue, doc.items, doc.shipping, doc.showQuantity, doc.taxPercent]);

  // Load autosaved project on mount
  useEffect(() => {
    let active = true;
    const key = `business:${tool.slug}`;
    loadProject<BusinessDocState>(key).then((saved) => {
      if (!active) return;
      if (saved?.data && typeof saved.data === 'object') {
        setDoc((prev) => ({ ...prev, ...saved.data }));
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [tool.slug]);

  // Debounced autosave
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveProject(`business:${tool.slug}`, tool.slug, doc.docNumber || doc.docTitle, doc);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [doc, hydrated, tool.slug]);

  // Handle initialFile (logo image or saved JSON)
  useEffect(() => {
    if (!initialFile || consumedFileRef.current === initialFile) return;
    consumedFileRef.current = initialFile;
    if (initialFile.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setDoc((d) => ({ ...d, logoDataUrl: String(reader.result || '') }));
      reader.readAsDataURL(initialFile);
    } else if (/\.json$/i.test(initialFile.name)) {
      initialFile.text().then((txt) => {
        try {
          const parsed = JSON.parse(txt) as Partial<BusinessDocState>;
          setDoc((d) => ({ ...d, ...parsed }));
        } catch {
          // ignore
        }
      });
    }
  }, [initialFile]);

  // Update status bar
  useEffect(() => {
    const status = doc.showPrices
      ? `${doc.docTitle} #${doc.docNumber} · Total ${fmtMoney(totals.total)} · Autosaved locally`
      : `${doc.docTitle} #${doc.docNumber} · ${doc.items.length} items · Autosaved locally`;
    onStatusChange?.(status);
  }, [doc.docNumber, doc.docTitle, doc.items.length, doc.showPrices, fmtMoney, onStatusChange, totals.total]);

  const handleResetNew = useCallback(() => {
    const fresh = createInitialState(docType);
    setDoc(fresh);
    void saveProject(`business:${tool.slug}`, tool.slug, fresh.docNumber, fresh);
    showToast(`Started new ${fresh.docTitle.toLowerCase()}`);
  }, [docType, showToast, tool.slug]);

  const handleLogoUpload = (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file (PNG, JPG, WebP)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDoc((prev) => ({ ...prev, logoDataUrl: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  // Vector PDF Generation via pdf-lib
  const handleDownloadPdf = useCallback(async () => {
    setExporting(true);
    try {
      const pdfDoc = await PDFDocument.create();
      const pageW = doc.paperSize === 'a4' ? 595.28 : 612;
      const pageH = doc.paperSize === 'a4' ? 841.89 : 792;
      const margin = 44;
      const contentW = pageW - margin * 2;

      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const accent = hexToRgb(doc.accentColor || '#2b2a27');
      const ink = rgb(0.14, 0.14, 0.13);
      const muted = rgb(0.42, 0.4, 0.37);
      const lineCol = rgb(0.84, 0.82, 0.78);

      let page = pdfDoc.addPage([pageW, pageH]);
      // Top accent bar
      page.drawRectangle({ x: 0, y: pageH - 12, width: pageW, height: 12, color: accent });

      let y = pageH - 42;

      // Logo or From Name
      if (doc.logoDataUrl) {
        try {
          const match = doc.logoDataUrl.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
          if (match) {
            const raw = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
            const img =
              match[1].toLowerCase() === 'png'
                ? await pdfDoc.embedPng(raw)
                : await pdfDoc.embedJpg(raw);
            const scale = Math.min(120 / img.width, 46 / img.height);
            page.drawImage(img, {
              x: margin,
              y: y - img.height * scale + 10,
              width: img.width * scale,
              height: img.height * scale,
            });
          }
        } catch {
          // skip invalid image
        }
      }

      // Title on right
      const titleStr = safePdfAscii(doc.docTitle || 'DOCUMENT');
      const titleW = bold.widthOfTextAtSize(titleStr, 22);
      page.drawText(titleStr, {
        x: pageW - margin - titleW,
        y: y - 4,
        size: 22,
        font: bold,
        color: accent,
      });

      const numStr = safePdfAscii(`#${doc.docNumber}`);
      const numW = bold.widthOfTextAtSize(numStr, 10.5);
      page.drawText(numStr, {
        x: pageW - margin - numW,
        y: y - 22,
        size: 10.5,
        font: bold,
        color: muted,
      });

      // From details
      let leftY = doc.logoDataUrl ? y - 54 : y - 4;
      page.drawText(safePdfAscii(doc.fromName), {
        x: margin,
        y: leftY,
        size: 12,
        font: bold,
        color: ink,
      });
      leftY -= 15;
      for (const ln of doc.fromDetails.split('\n')) {
        if (!ln.trim()) continue;
        page.drawText(safePdfAscii(ln), { x: margin, y: leftY, size: 9.5, font, color: muted });
        leftY -= 13;
      }

      // Metadata block on right
      let rightY = y - 44;
      const metaRows: [string, string][] = [
        ['Issue Date', doc.issueDate],
        ['Due / Valid', doc.dueDate],
      ];
      if (doc.poNumber.trim()) metaRows.push(['Reference / PO', doc.poNumber]);
      for (const [k, v] of metaRows) {
        const line = safePdfAscii(`${k}: ${v}`);
        const lw = font.widthOfTextAtSize(line, 9.5);
        page.drawText(line, { x: pageW - margin - lw, y: rightY, size: 9.5, font, color: muted });
        rightY -= 14;
      }

      y = Math.min(leftY, rightY) - 18;
      page.drawLine({
        start: { x: margin, y },
        end: { x: pageW - margin, y },
        thickness: 1,
        color: lineCol,
      });
      y -= 18;

      // Bill To / Ship To block
      page.drawText(safePdfAscii(doc.toLabel.toUpperCase()), {
        x: margin,
        y,
        size: 8.5,
        font: bold,
        color: accent,
      });
      y -= 14;
      page.drawText(safePdfAscii(doc.toName), { x: margin, y, size: 11.5, font: bold, color: ink });
      y -= 14;
      for (const ln of doc.toDetails.split('\n')) {
        if (!ln.trim()) continue;
        page.drawText(safePdfAscii(ln), { x: margin, y, size: 9.5, font, color: muted });
        y -= 13;
      }
      y -= 16;

      // Table Header
      const drawTableHeader = (curY: number) => {
        page.drawRectangle({
          x: margin,
          y: curY - 22,
          width: contentW,
          height: 22,
          color: accent,
        });
        page.drawText('DESCRIPTION', {
          x: margin + 8,
          y: curY - 15,
          size: 8.5,
          font: bold,
          color: rgb(1, 1, 1),
        });
        if (doc.showQuantity) {
          const qLbl = safePdfAscii(doc.qtyLabel.toUpperCase());
          const qx = doc.showPrices ? margin + contentW - 195 : margin + contentW - 55;
          page.drawText(qLbl, { x: qx, y: curY - 15, size: 8.5, font: bold, color: rgb(1, 1, 1) });
        }
        if (doc.showPrices) {
          const rLbl = safePdfAscii(doc.rateLabel.toUpperCase());
          page.drawText(rLbl, {
            x: margin + contentW - 135,
            y: curY - 15,
            size: 8.5,
            font: bold,
            color: rgb(1, 1, 1),
          });
          const aLbl = 'AMOUNT';
          const aw = bold.widthOfTextAtSize(aLbl, 8.5);
          page.drawText(aLbl, {
            x: pageW - margin - 8 - aw,
            y: curY - 15,
            size: 8.5,
            font: bold,
            color: rgb(1, 1, 1),
          });
        }
        return curY - 22;
      };

      y = drawTableHeader(y);

      for (let i = 0; i < doc.items.length; i++) {
        const item = doc.items[i];
        if (y < 140) {
          page = pdfDoc.addPage([pageW, pageH]);
          y = drawTableHeader(pageH - margin);
        }
        const rowH = 24;
        if (i % 2 === 1) {
          page.drawRectangle({
            x: margin,
            y: y - rowH,
            width: contentW,
            height: rowH,
            color: rgb(0.97, 0.96, 0.94),
          });
        }
        page.drawLine({
          start: { x: margin, y: y - rowH },
          end: { x: pageW - margin, y: y - rowH },
          thickness: 0.5,
          color: lineCol,
        });

        const descMax = doc.showPrices ? contentW - 215 : contentW - 75;
        let desc = safePdfAscii(item.description || 'Item');
        while (desc.length > 3 && font.widthOfTextAtSize(desc, 9.5) > descMax) {
          desc = desc.slice(0, -4) + '...';
        }
        page.drawText(desc, { x: margin + 8, y: y - 16, size: 9.5, font, color: ink });

        if (doc.showQuantity) {
          const qStr = String(item.quantity);
          const qx = doc.showPrices ? margin + contentW - 195 : margin + contentW - 55;
          page.drawText(qStr, { x: qx, y: y - 16, size: 9.5, font, color: ink });
        }

        if (doc.showPrices) {
          const rateStr = safePdfAscii(fmtMoney(item.unitPrice, true));
          page.drawText(rateStr, {
            x: margin + contentW - 135,
            y: y - 16,
            size: 9.5,
            font,
            color: ink,
          });
          const lineAmt = (doc.showQuantity ? item.quantity : 1) * item.unitPrice;
          const amtStr = safePdfAscii(fmtMoney(lineAmt, true));
          const amtW = bold.widthOfTextAtSize(amtStr, 9.5);
          page.drawText(amtStr, {
            x: pageW - margin - 8 - amtW,
            y: y - 16,
            size: 9.5,
            font: bold,
            color: ink,
          });
        }
        y -= rowH;
      }

      y -= 16;

      if (doc.showPrices) {
        if (y < 140) {
          page = pdfDoc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
        const sumX = pageW - margin - 210;
        const drawSummaryRow = (label: string, value: string, isTotal = false) => {
          const sz = isTotal ? 12 : 9.5;
          const f = isTotal ? bold : font;
          page.drawText(safePdfAscii(label), {
            x: sumX,
            y,
            size: sz,
            font: f,
            color: isTotal ? accent : muted,
          });
          const vw = f.widthOfTextAtSize(safePdfAscii(value), sz);
          page.drawText(safePdfAscii(value), {
            x: pageW - margin - vw,
            y,
            size: sz,
            font: f,
            color: isTotal ? accent : ink,
          });
          y -= isTotal ? 20 : 15;
        };

        drawSummaryRow('Subtotal', fmtMoney(totals.subtotal, true));
        if (totals.discount > 0) drawSummaryRow('Discount', `-${fmtMoney(totals.discount, true)}`);
        if (doc.taxPercent > 0) drawSummaryRow(`Tax (${doc.taxPercent}%)`, fmtMoney(totals.tax, true));
        if (totals.shipping > 0) drawSummaryRow('Shipping', fmtMoney(totals.shipping, true));
        page.drawLine({
          start: { x: sumX, y: y + 6 },
          end: { x: pageW - margin, y: y + 6 },
          thickness: 1,
          color: accent,
        });
        y -= 4;
        drawSummaryRow('Total', fmtMoney(totals.total, true), true);
        if (doc.amountPaid > 0) {
          drawSummaryRow('Amount Paid', fmtMoney(doc.amountPaid, true));
          drawSummaryRow('Balance Due', fmtMoney(totals.balanceDue, true), true);
        }
      }

      // Notes & Terms
      y = Math.min(y - 14, 150);
      if (doc.notes.trim()) {
        page.drawText('NOTES', { x: margin, y, size: 8.5, font: bold, color: accent });
        y -= 13;
        for (const ln of doc.notes.split('\n')) {
          page.drawText(safePdfAscii(ln), { x: margin, y, size: 9, font, color: muted });
          y -= 12;
        }
        y -= 8;
      }
      if (doc.terms.trim()) {
        page.drawText('TERMS', { x: margin, y, size: 8.5, font: bold, color: accent });
        y -= 13;
        for (const ln of doc.terms.split('\n')) {
          page.drawText(safePdfAscii(ln), { x: margin, y, size: 9, font, color: muted });
          y -= 12;
        }
      }

      const outBytes = await pdfDoc.save({ useObjectStreams: true });
      const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
      const filename = `${(doc.docNumber || docType).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      triggerBlobDownload(blob, filename);
      showToast(`Saved ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setExporting(false);
    }
  }, [doc, docType, fmtMoney, showToast, totals]);

  useEffect(() => {
    if (!onRegisterActions) return;
    onRegisterActions(
      <div className="flex items-center gap-1.5">
        <BrutalButton size="sm" onClick={handleResetNew}>
          <FilePlus2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New</span>
        </BrutalButton>
        <BrutalButton size="sm" onClick={() => window.print()}>
          <Printer className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Print</span>
        </BrutalButton>
        <BrutalButton size="sm" variant="primary" disabled={exporting} onClick={() => void handleDownloadPdf()}>
          <Download className="h-3.5 w-3.5" />
          <span>{exporting ? 'Saving…' : 'PDF'}</span>
        </BrutalButton>
      </div>
    );
  }, [exporting, handleDownloadPdf, handleResetNew, onRegisterActions]);

  const updateItem = (id: string, patch: Partial<LineItem>) => {
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  return (
    <div className="space-y-4">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLogoUpload(f);
          e.target.value = '';
        }}
      />

      {/* Action Toolbar */}
      <BrutalCard className="no-print flex flex-wrap items-center justify-between gap-3 bg-[var(--cat-tint)] p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <BrutalSelect
            label="Currency"
            value={doc.currencyCode}
            onChange={(e) => setDoc((d) => ({ ...d, currencyCode: e.target.value }))}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol.trim()}) — {c.name}
              </option>
            ))}
          </BrutalSelect>
          <BrutalSelect
            label="Paper"
            value={doc.paperSize}
            onChange={(e) => setDoc((d) => ({ ...d, paperSize: e.target.value as 'letter' | 'a4' }))}
          >
            <option value="letter">US Letter (8.5 × 11 in)</option>
            <option value="a4">A4 (210 × 297 mm)</option>
          </BrutalSelect>
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-[var(--ink-2)]">Accent</span>
            <input
              type="color"
              value={doc.accentColor}
              onChange={(e) => setDoc((d) => ({ ...d, accentColor: e.target.value }))}
              className="h-9 w-12 cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--surface)]"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <BrutalButton size="sm" onClick={() => logoInputRef.current?.click()}>
            <ImagePlus className="h-3.5 w-3.5" />
            <span>{doc.logoDataUrl ? 'Change Logo' : 'Add Logo'}</span>
          </BrutalButton>
          {doc.logoDataUrl && (
            <BrutalButton size="sm" variant="ghost" onClick={() => setDoc((d) => ({ ...d, logoDataUrl: '' }))}>
              Remove Logo
            </BrutalButton>
          )}
          <BrutalButton size="sm" onClick={handleResetNew}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>New</span>
          </BrutalButton>
          <BrutalButton size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </BrutalButton>
          <BrutalButton size="sm" variant="primary" disabled={exporting} onClick={() => void handleDownloadPdf()}>
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Generating…' : 'Download PDF'}</span>
          </BrutalButton>
        </div>
      </BrutalCard>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left Editor Panel */}
        <div className="no-print space-y-4 xl:col-span-5">
          <BrutalCard className="space-y-3 p-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <BrutalInput
                label="Document Heading"
                value={doc.docTitle}
                onChange={(e) => setDoc((d) => ({ ...d, docTitle: e.target.value }))}
              />
              <BrutalInput
                label="Document #"
                value={doc.docNumber}
                onChange={(e) => setDoc((d) => ({ ...d, docNumber: e.target.value }))}
              />
              <BrutalInput
                label="Issue Date"
                type="date"
                value={doc.issueDate}
                onChange={(e) => setDoc((d) => ({ ...d, issueDate: e.target.value }))}
              />
              <BrutalInput
                label="Due / Valid Date"
                type="date"
                value={doc.dueDate}
                onChange={(e) => setDoc((d) => ({ ...d, dueDate: e.target.value }))}
              />
              <BrutalInput
                label="PO / Reference #"
                value={doc.poNumber}
                onChange={(e) => setDoc((d) => ({ ...d, poNumber: e.target.value }))}
                placeholder="Optional"
              />
            </div>

            <div className="grid gap-3 border-t border-[var(--line-soft)] pt-3 sm:grid-cols-2">
              <div className="space-y-2">
                <BrutalInput
                  label="From (Sender)"
                  value={doc.fromName}
                  onChange={(e) => setDoc((d) => ({ ...d, fromName: e.target.value }))}
                />
                <textarea
                  rows={3}
                  value={doc.fromDetails}
                  onChange={(e) => setDoc((d) => ({ ...d, fromDetails: e.target.value }))}
                  className="brutal-textarea w-full text-xs"
                  placeholder="Address, email, tax ID"
                />
              </div>
              <div className="space-y-2">
                <BrutalInput
                  label={doc.toLabel}
                  value={doc.toName}
                  onChange={(e) => setDoc((d) => ({ ...d, toName: e.target.value }))}
                />
                <textarea
                  rows={3}
                  value={doc.toDetails}
                  onChange={(e) => setDoc((d) => ({ ...d, toDetails: e.target.value }))}
                  className="brutal-textarea w-full text-xs"
                  placeholder="Recipient address, email"
                />
              </div>
            </div>
          </BrutalCard>

          <BrutalCard className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="mono-label text-[var(--ink-2)]">Line Items ({doc.items.length})</span>
              <div className="flex flex-wrap items-center gap-3">
                <BrutalToggle
                  label="Quantity"
                  checked={doc.showQuantity}
                  onChange={(v) => setDoc((d) => ({ ...d, showQuantity: v }))}
                />
                {docType === 'packing-slip' && (
                  <BrutalToggle
                    label="Show Prices"
                    checked={doc.showPrices}
                    onChange={(v) => setDoc((d) => ({ ...d, showPrices: v }))}
                  />
                )}
              </div>
            </div>

            <div className="space-y-2">
              {doc.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-end gap-2 rounded border-[1.5px] border-[var(--line-mid)] bg-[var(--field)] p-2 sm:flex-nowrap"
                >
                  <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                    <BrutalInput
                      label="Description"
                      value={item.description}
                      onChange={(e) => updateItem(item.id, { description: e.target.value })}
                    />
                  </div>
                  {doc.showQuantity && (
                    <div className="w-20 shrink-0">
                      <BrutalInput
                        label={doc.qtyLabel}
                        type="number"
                        step="any"
                        min={0}
                        value={item.quantity}
                        onChange={(e) => updateItem(item.id, { quantity: Number(e.target.value) || 0 })}
                      />
                    </div>
                  )}
                  {doc.showPrices && (
                    <div className="w-28 shrink-0">
                      <BrutalInput
                        label={doc.rateLabel}
                        type="number"
                        step="any"
                        min={0}
                        value={item.unitPrice}
                        onChange={(e) => updateItem(item.id, { unitPrice: Number(e.target.value) || 0 })}
                      />
                    </div>
                  )}
                  <div className="shrink-0">
                    <BrutalButton
                      size="sm"
                      variant="danger"
                      disabled={doc.items.length <= 1}
                      onClick={() =>
                        setDoc((d) => ({ ...d, items: d.items.filter((x) => x.id !== item.id) }))
                      }
                      title="Remove item"
                      className="h-9 px-2.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </BrutalButton>
                  </div>
                </div>
              ))}
            </div>

            <BrutalButton
              size="sm"
              onClick={() =>
                setDoc((d) => ({
                  ...d,
                  items: [...d.items, { id: uid(), description: 'New line item', quantity: 1, unitPrice: 100 }],
                }))
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Add Line Item
            </BrutalButton>

            {doc.showPrices && (
              <div className="grid gap-2.5 border-t border-[var(--line-soft)] pt-3 sm:grid-cols-2">
                <BrutalInput
                  label="Tax (%)"
                  type="number"
                  step="any"
                  min={0}
                  value={doc.taxPercent}
                  onChange={(e) => setDoc((d) => ({ ...d, taxPercent: Number(e.target.value) || 0 }))}
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <BrutalInput
                    label="Discount"
                    type="number"
                    step="any"
                    min={0}
                    value={doc.discountValue}
                    onChange={(e) => setDoc((d) => ({ ...d, discountValue: Number(e.target.value) || 0 }))}
                  />
                  <BrutalSelect
                    label="Type"
                    value={doc.discountMode}
                    onChange={(e) =>
                      setDoc((d) => ({ ...d, discountMode: e.target.value as 'percent' | 'fixed' }))
                    }
                  >
                    <option value="percent">%</option>
                    <option value="fixed">Flat</option>
                  </BrutalSelect>
                </div>
                <BrutalInput
                  label="Shipping"
                  type="number"
                  step="any"
                  min={0}
                  value={doc.shipping}
                  onChange={(e) => setDoc((d) => ({ ...d, shipping: Number(e.target.value) || 0 }))}
                />
                <BrutalInput
                  label="Amount Paid"
                  type="number"
                  step="any"
                  min={0}
                  value={doc.amountPaid}
                  onChange={(e) => setDoc((d) => ({ ...d, amountPaid: Number(e.target.value) || 0 }))}
                />
              </div>
            )}

            <div className="grid gap-2.5 border-t border-[var(--line-soft)] pt-3">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Notes</span>
                <textarea
                  rows={2}
                  value={doc.notes}
                  onChange={(e) => setDoc((d) => ({ ...d, notes: e.target.value }))}
                  className="brutal-textarea w-full text-xs"
                />
              </label>
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">Terms</span>
                <textarea
                  rows={2}
                  value={doc.terms}
                  onChange={(e) => setDoc((d) => ({ ...d, terms: e.target.value }))}
                  className="brutal-textarea w-full text-xs"
                />
              </label>
            </div>
          </BrutalCard>
        </div>

        {/* Right Live Sheet Preview (also Print Target) */}
        <div className="xl:col-span-7">
          <div className="brutal-card overflow-hidden bg-white text-neutral-900">
            <div className="h-3 w-full" style={{ backgroundColor: doc.accentColor }} />
            <div className="space-y-6 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  {doc.logoDataUrl && (
                    <img
                      src={doc.logoDataUrl}
                      alt="Company logo"
                      className="max-h-14 max-w-[180px] object-contain"
                    />
                  )}
                  <div className="text-base font-black text-neutral-900">{doc.fromName}</div>
                  <div className="whitespace-pre-line text-xs leading-relaxed text-neutral-600">
                    {doc.fromDetails}
                  </div>
                </div>

                <div className="text-right">
                  <div
                    className="text-2xl font-black tracking-tight uppercase"
                    style={{ color: doc.accentColor }}
                  >
                    {doc.docTitle}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-neutral-600">
                    #{doc.docNumber}
                  </div>
                  <div className="mt-3 space-y-0.5 text-xs text-neutral-600">
                    <div>
                      <span className="font-semibold">Issue Date:</span> {doc.issueDate}
                    </div>
                    <div>
                      <span className="font-semibold">Due / Valid:</span> {doc.dueDate}
                    </div>
                    {doc.poNumber.trim() && (
                      <div>
                        <span className="font-semibold">Ref / PO:</span> {doc.poNumber}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="border-t border-neutral-200 pt-4">
                <div
                  className="text-[11px] font-black tracking-wider uppercase"
                  style={{ color: doc.accentColor }}
                >
                  {doc.toLabel}
                </div>
                <div className="mt-1 text-sm font-bold text-neutral-900">{doc.toName}</div>
                <div className="whitespace-pre-line text-xs leading-relaxed text-neutral-600">
                  {doc.toDetails}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="text-white" style={{ backgroundColor: doc.accentColor }}>
                      <th className="px-3 py-2 font-bold uppercase">Description</th>
                      {doc.showQuantity && (
                        <th className="px-3 py-2 text-right font-bold uppercase">{doc.qtyLabel}</th>
                      )}
                      {doc.showPrices && (
                        <>
                          <th className="px-3 py-2 text-right font-bold uppercase">{doc.rateLabel}</th>
                          <th className="px-3 py-2 text-right font-bold uppercase">Amount</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {doc.items.map((item, idx) => {
                      const lineTotal = (doc.showQuantity ? item.quantity : 1) * item.unitPrice;
                      return (
                        <tr
                          key={item.id}
                          className={`border-b border-neutral-200 ${idx % 2 === 1 ? 'bg-neutral-50' : ''}`}
                        >
                          <td className="px-3 py-2.5 font-medium text-neutral-900">
                            {item.description || '—'}
                          </td>
                          {doc.showQuantity && (
                            <td className="px-3 py-2.5 text-right font-mono text-neutral-700">
                              {item.quantity}
                            </td>
                          )}
                          {doc.showPrices && (
                            <>
                              <td className="px-3 py-2.5 text-right font-mono text-neutral-700">
                                {fmtMoney(item.unitPrice)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-neutral-900">
                                {fmtMoney(lineTotal)}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {doc.showPrices && (
                <div className="flex justify-end">
                  <div className="w-full max-w-xs space-y-1.5 text-xs">
                    <div className="flex justify-between text-neutral-600">
                      <span>Subtotal</span>
                      <span className="font-mono">{fmtMoney(totals.subtotal)}</span>
                    </div>
                    {totals.discount > 0 && (
                      <div className="flex justify-between text-neutral-600">
                        <span>Discount</span>
                        <span className="font-mono">-{fmtMoney(totals.discount)}</span>
                      </div>
                    )}
                    {doc.taxPercent > 0 && (
                      <div className="flex justify-between text-neutral-600">
                        <span>Tax ({doc.taxPercent}%)</span>
                        <span className="font-mono">{fmtMoney(totals.tax)}</span>
                      </div>
                    )}
                    {totals.shipping > 0 && (
                      <div className="flex justify-between text-neutral-600">
                        <span>Shipping</span>
                        <span className="font-mono">{fmtMoney(totals.shipping)}</span>
                      </div>
                    )}
                    <div
                      className="flex justify-between border-t-2 pt-2 text-base font-black"
                      style={{ borderColor: doc.accentColor, color: doc.accentColor }}
                    >
                      <span>Total</span>
                      <span className="font-mono">{fmtMoney(totals.total)}</span>
                    </div>
                    {doc.amountPaid > 0 && (
                      <>
                        <div className="flex justify-between text-neutral-600">
                          <span>Amount Paid</span>
                          <span className="font-mono">{fmtMoney(doc.amountPaid)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-neutral-900">
                          <span>Balance Due</span>
                          <span className="font-mono">{fmtMoney(totals.balanceDue)}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {(doc.notes.trim() || doc.terms.trim()) && (
                <div className="space-y-3 border-t border-neutral-200 pt-4 text-xs text-neutral-600">
                  {doc.notes.trim() && (
                    <div>
                      <div
                        className="text-[10px] font-black tracking-wider uppercase"
                        style={{ color: doc.accentColor }}
                      >
                        Notes
                      </div>
                      <div className="mt-0.5 whitespace-pre-line">{doc.notes}</div>
                    </div>
                  )}
                  {doc.terms.trim() && (
                    <div>
                      <div
                        className="text-[10px] font-black tracking-wider uppercase"
                        style={{ color: doc.accentColor }}
                      >
                        Terms & Conditions
                      </div>
                      <div className="mt-0.5 whitespace-pre-line">{doc.terms}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default InvoiceDocumentEngine;
