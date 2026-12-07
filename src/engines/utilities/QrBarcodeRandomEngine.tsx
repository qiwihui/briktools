import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import JsBarcode from 'jsbarcode';
import {
  Camera,
  CameraOff,
  Dices,
  ExternalLink,
  RefreshCw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import {
  BrutalButton,
  BrutalInput,
  BrutalSelect,
  BrutalSlider,
  BrutalTabs,
  BrutalToggle,
  CopyButton,
  DownloadButton,
  FileDropzone,
} from '../../components/ui';
import { fmtUi, useEngineUi } from '../../i18n/engineUi';
import type { ToolEngineProps } from '../../types/tool';

type QrRandomMode =
  | 'qr-generator'
  | 'wifi-qr'
  | 'vcard-qr'
  | 'qr-scanner'
  | 'barcode-generator'
  | 'ean-barcode'
  | 'upc-barcode'
  | 'random-number'
  | 'random-color'
  | 'random-name'
  | 'random-picker'
  | 'dice-roller';

const MODE_TABS: { id: QrRandomMode; label: string }[] = [
  { id: 'qr-generator', label: 'QR Gen' },
  { id: 'wifi-qr', label: 'Wi-Fi QR' },
  { id: 'vcard-qr', label: 'vCard QR' },
  { id: 'qr-scanner', label: 'QR Scanner' },
  { id: 'barcode-generator', label: 'Barcode' },
  { id: 'ean-barcode', label: 'EAN' },
  { id: 'upc-barcode', label: 'UPC' },
  { id: 'random-number', label: 'Random #' },
  { id: 'random-color', label: 'Colors' },
  { id: 'random-name', label: 'Names' },
  { id: 'random-picker', label: 'Picker' },
  { id: 'dice-roller', label: 'Dice' },
];

// ============================================================================
// Crypto RNG Helpers
// ============================================================================

function cryptoInt(min: number, max: number): number {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  const range = hi - lo + 1;
  if (range <= 0x100000000) {
    const maxValid = Math.floor(0x100000000 / range) * range;
    const buf = new Uint32Array(1);
    let r = 0;
    do {
      crypto.getRandomValues(buf);
      r = buf[0];
    } while (r >= maxValid);
    return lo + (r % range);
  }
  const buf = new Uint32Array(2);
  crypto.getRandomValues(buf);
  const frac = ((buf[0] >>> 5) * 67108864 + (buf[1] >>> 6)) / 9007199254740992;
  return lo + Math.floor(frac * range);
}

function cryptoBytes(len: number): Uint8Array {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return arr;
}

function cryptoPick<T>(items: T[]): T {
  return items[cryptoInt(0, items.length - 1)];
}

function cryptoShuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = cryptoInt(0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/.exec(header);
  const mime = mimeMatch?.[1] || 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

// ============================================================================
// Shared QR Renderer Card
// ============================================================================

const QrPreviewCard: React.FC<{
  payload: string;
  filenameBase: string;
  onStatus?: (s: string) => void;
}> = ({ payload, filenameBase, onStatus }) => {
  const ui = useEngineUi();
  const [size, setSize] = useState(280);
  const [margin, setMargin] = useState(2);
  const [ecl, setEcl] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [darkColor, setDarkColor] = useState('#1c1b18');
  const [lightColor, setLightColor] = useState('#ffffff');
  const [pngUrl, setPngUrl] = useState('');
  const [svgText, setSvgText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setPngUrl('');
      setSvgText('');
      setError(ui.qrEmptyError);
      return;
    }
    const opts = {
      width: size,
      margin,
      errorCorrectionLevel: ecl,
      color: { dark: darkColor, light: lightColor },
    };
    Promise.all([
      QRCode.toDataURL(payload, opts),
      QRCode.toString(payload, { ...opts, type: 'svg' }),
    ])
      .then(([url, svg]) => {
        if (cancelled) return;
        setPngUrl(url);
        setSvgText(svg);
        setError('');
        onStatus?.(`QR ready (${payload.length} chars, ECC ${ecl})`);
      })
      .catch((e) => {
        if (cancelled) return;
        setPngUrl('');
        setSvgText('');
        setError(e instanceof Error ? e.message : 'Failed to encode QR code.');
      });
    return () => {
      cancelled = true;
    };
  }, [payload, size, margin, ecl, darkColor, lightColor, onStatus, ui.qrEmptyError]);

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="brutal-card p-4 space-y-4 lg:col-span-5">
        <BrutalSlider label={ui.qrSizePx} value={size} min={128} max={512} step={8} unit="px" onChange={setSize} />
        <BrutalSlider label={ui.qrMargin} value={margin} min={0} max={8} step={1} onChange={setMargin} />
        <BrutalSelect
          label={ui.qrErrorCorrection}
          value={ecl}
          onChange={(e) => setEcl(e.target.value as 'L' | 'M' | 'Q' | 'H')}
        >
          <option value="L">L — Low (7%)</option>
          <option value="M">M — Medium (15%)</option>
          <option value="Q">Q — Quartile (25%)</option>
          <option value="H">H — High (30%)</option>
        </BrutalSelect>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-[var(--ink-2)]">{ui.foregroundLabel}</span>
            <input
              type="color"
              value={darkColor}
              onChange={(e) => setDarkColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-1"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-[var(--ink-2)]">{ui.backgroundLabel}</span>
            <input
              type="color"
              value={lightColor}
              onChange={(e) => setLightColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-1"
            />
          </label>
        </div>
      </div>

      <div className="brutal-card flex flex-col items-center justify-between gap-4 p-5 lg:col-span-7">
        {error ? (
          <div className="w-full rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-4 font-mono text-xs text-[var(--danger)]">
            {error}
          </div>
        ) : pngUrl ? (
          <div className="checker-bg rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] p-4">
            <img src={pngUrl} alt="Generated QR Code" className="max-w-full h-auto block" />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-center gap-2">
          <DownloadButton
            filename={`${filenameBase}.png`}
            label={ui.qrDownloadPng}
            variant="primary"
            disabled={!pngUrl}
            getBlob={() => (pngUrl ? dataUrlToBlob(pngUrl) : null)}
          />
          <DownloadButton
            filename={`${filenameBase}.svg`}
            label={ui.qrDownloadSvg}
            variant="default"
            disabled={!svgText}
            getBlob={() =>
              svgText ? new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }) : null
            }
          />
          <CopyButton text={svgText} label={ui.qrCopySvg} />
          <CopyButton text={payload} label={ui.qrCopyPayload} />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// QR Modes (Generator, WiFi, vCard, Scanner)
// ============================================================================

const QrGeneratorPanel: React.FC<{ initialText?: string | null; onStatus?: (s: string) => void }> = ({
  initialText,
  onStatus,
}) => {
  const ui = useEngineUi();
  const [text, setText] = useState(() => initialText || 'https://briktools.com');

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="mono-label text-[var(--ink-2)]">{ui.qrContentLabel}</span>
          <span className="font-mono text-xs text-[var(--ink-3)]">{text.length}</span>
        </div>
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={ui.qrContentPlaceholder}
          className="brutal-textarea w-full font-mono text-sm"
        />
      </div>
      <QrPreviewCard payload={text} filenameBase="qrcode" onStatus={onStatus} />
    </div>
  );
};

function escapeWifiField(val: string): string {
  return val.replace(/([\\;,":])/g, '\\$1');
}

const WifiQrPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [ssid, setSsid] = useState('StudioGuest');
  const [password, setPassword] = useState('correct-horse-battery');
  const [auth, setAuth] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [hidden, setHidden] = useState(false);

  const payload = useMemo(() => {
    if (!ssid.trim()) return '';
    const passPart = auth === 'nopass' ? '' : `P:${escapeWifiField(password)};`;
    const hidPart = hidden ? 'H:true;' : '';
    return `WIFI:T:${auth};S:${escapeWifiField(ssid)};${passPart}${hidPart};`;
  }, [ssid, password, auth, hidden]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <BrutalInput label="Network Name (SSID)" value={ssid} onChange={(e) => setSsid(e.target.value)} />
          <BrutalSelect
            label="Security"
            value={auth}
            onChange={(e) => setAuth(e.target.value as 'WPA' | 'WEP' | 'nopass')}
          >
            <option value="WPA">WPA / WPA2 / WPA3</option>
            <option value="WEP">WEP</option>
            <option value="nopass">Open (No Password)</option>
          </BrutalSelect>
          <BrutalInput
            label="Password"
            type="text"
            value={password}
            disabled={auth === 'nopass'}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <BrutalToggle label="Hidden SSID Network" checked={hidden} onChange={setHidden} />
      </div>
      <QrPreviewCard payload={payload} filenameBase={`wifi-${ssid || 'qr'}`} onStatus={onStatus} />
    </div>
  );
};

const VcardQrPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [firstName, setFirstName] = useState('Ada');
  const [lastName, setLastName] = useState('Lovelace');
  const [org, setOrg] = useState('Analytical Engine Labs');
  const [title, setTitle] = useState('Lead Programmer');
  const [phone, setPhone] = useState('+1-555-0142');
  const [email, setEmail] = useState('ada@example.com');
  const [url, setUrl] = useState('https://example.com');
  const [address, setAddress] = useState('101 Binary Way, London');

  const payload = useMemo(() => {
    const fullName = `${firstName} ${lastName}`.trim();
    if (!fullName && !email && !phone) return '';
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${lastName};${firstName};;;`,
      `FN:${fullName}`,
      org ? `ORG:${org}` : '',
      title ? `TITLE:${title}` : '',
      phone ? `TEL;TYPE=CELL:${phone}` : '',
      email ? `EMAIL:${email}` : '',
      url ? `URL:${url}` : '',
      address ? `ADR;TYPE=WORK:;;${address};;;;` : '',
      'END:VCARD',
    ].filter(Boolean);
    return lines.join('\n');
  }, [firstName, lastName, org, title, phone, email, url, address]);

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BrutalInput label="First Name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          <BrutalInput label="Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          <BrutalInput label="Organization" value={org} onChange={(e) => setOrg(e.target.value)} />
          <BrutalInput label="Job Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <BrutalInput label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <BrutalInput label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <BrutalInput label="Website" value={url} onChange={(e) => setUrl(e.target.value)} />
          <BrutalInput label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
      </div>
      <QrPreviewCard
        payload={payload}
        filenameBase={`vcard-${firstName || 'contact'}`}
        onStatus={onStatus}
      />
    </div>
  );
};

const QrScannerPanel: React.FC<{ initialFile?: File | null; onStatus?: (s: string) => void }> = ({
  initialFile,
  onStatus,
}) => {
  const ui = useEngineUi();
  const [decoded, setDecoded] = useState('');
  const [error, setError] = useState('');
  const [previewSrc, setPreviewSrc] = useState('');
  const [camActive, setCamActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const previewUrlRef = useRef<string>('');

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, [stopCamera]);

  const decodeImageFile = useCallback(
    (file: File) => {
      stopCamera();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(file);
      previewUrlRef.current = url;
      setPreviewSrc(url);
      setError('');

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setError('Canvas 2D context unavailable.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(imageData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (result) {
          setDecoded(result.data);
          setError('');
          onStatus?.(`Decoded QR (${result.data.length} chars)`);
        } else {
          setDecoded('');
          setError('No QR code detected in this image. Try a clearer or higher-contrast crop.');
          onStatus?.('No QR code found');
        }
      };
      img.onerror = () => {
        setError('Could not load image file.');
      };
      img.src = url;
    },
    [stopCamera, onStatus]
  );

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Webcam API (getUserMedia) is unavailable in this browser context.');
      return;
    }
    try {
      setError('');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCamActive(true);
      window.setTimeout(() => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        const scanFrame = () => {
          if (!streamRef.current || !videoRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, canvas.width, canvas.height, {
              inversionAttempts: 'dontInvert',
            });
            if (code) {
              setDecoded(code.data);
              onStatus?.(`Webcam decoded QR (${code.data.length} chars)`);
              stopCamera();
              return;
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      }, 60);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Camera permission denied.');
      stopCamera();
    }
  };

  const isUrl = /^https?:\/\/\S+$/i.test(decoded.trim());

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <FileDropzone
            accept="image/*"
            title={ui.qrDropScanTitle}
            subtitle={ui.qrDropScanSub}
            initialFile={initialFile}
            onFiles={(files) => {
              if (files[0]) decodeImageFile(files[0]);
            }}
            compact
          />
          <div className="flex flex-wrap items-center gap-2">
            {camActive ? (
              <BrutalButton type="button" variant="danger" onClick={stopCamera}>
                <CameraOff className="h-4 w-4" />
                <span>{ui.qrStopWebcam}</span>
              </BrutalButton>
            ) : (
              <BrutalButton type="button" variant="accent" onClick={startCamera}>
                <Camera className="h-4 w-4" />
                <span>{ui.qrScanWebcam}</span>
              </BrutalButton>
            )}
          </div>
        </div>

        <div className="brutal-card flex min-h-[200px] items-center justify-center p-4 lg:col-span-5">
          {camActive ? (
            <video
              ref={videoRef}
              muted
              playsInline
              className="max-h-60 w-full rounded border-[var(--bw)] border-[var(--ink)] object-cover"
            />
          ) : previewSrc ? (
            <img
              src={previewSrc}
              alt="Scanned QR preview"
              className="max-h-56 max-w-full rounded border border-[var(--line-mid)] object-contain"
            />
          ) : (
            <div className="text-center text-xs text-[var(--ink-3)]">
              Image or live webcam feed preview will appear here
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="brutal-card border-[var(--danger)] p-3 font-mono text-xs text-[var(--danger)]">
          {error}
        </div>
      )}

      {decoded && (
        <div className="brutal-card space-y-3 bg-[var(--cat-tint)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="mono-label text-[var(--ink-3)]">{ui.qrDecodedPayload}</span>
            <div className="flex items-center gap-2">
              {isUrl && (
                <a
                  href={decoded.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="brutal-btn px-2.5 py-1 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{ui.openFile}</span>
                </a>
              )}
              <CopyButton text={decoded} label={ui.copy} variant="primary" />
            </div>
          </div>
          <pre className="m-0 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded border border-[var(--line-mid)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--ink)]">
            {decoded}
          </pre>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Barcode Modes (Code128/Code39/etc, EAN, UPC)
// ============================================================================

type BarcodeFormat = 'CODE128' | 'CODE39' | 'EAN13' | 'EAN8' | 'UPC' | 'ITF14' | 'MSI' | 'codabar';

function computeEanUpcCheckDigit(digits: string): string {
  const arr = digits.split('').map(Number);
  let sum = 0;
  // Standard GS1 weight from right: odd positions * 3, even positions * 1
  for (let i = 0; i < arr.length; i++) {
    const fromRight = arr.length - i;
    sum += arr[i] * (fromRight % 2 === 1 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

const DEFAULT_BARCODE_VALUES: Record<BarcodeFormat, string> = {
  CODE128: 'BRIKTOOLS-2026',
  CODE39: 'BRIK123',
  EAN13: '4006381333931',
  EAN8: '96385074',
  UPC: '036000291452',
  ITF14: '10012345678902',
  MSI: '1234567',
  codabar: 'A123456B',
};

const BarcodePanel: React.FC<{
  mode: 'barcode-generator' | 'ean-barcode' | 'upc-barcode';
  onStatus?: (s: string) => void;
}> = ({ mode, onStatus }) => {
  const ui = useEngineUi();
  const initialFormat: BarcodeFormat =
    mode === 'ean-barcode' ? 'EAN13' : mode === 'upc-barcode' ? 'UPC' : 'CODE128';

  const [format, setFormat] = useState<BarcodeFormat>(initialFormat);
  const [value, setValue] = useState<string>(DEFAULT_BARCODE_VALUES[initialFormat]);
  const [barWidth, setBarWidth] = useState(2);
  const [barHeight, setBarHeight] = useState(90);
  const [displayValue, setDisplayValue] = useState(true);
  const [lineColor, setLineColor] = useState('#1c1b18');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [validError, setValidError] = useState('');
  const [svgMarkup, setSvgMarkup] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const nextFmt: BarcodeFormat =
      mode === 'ean-barcode' ? 'EAN13' : mode === 'upc-barcode' ? 'UPC' : 'CODE128';
    setFormat(nextFmt);
    setValue(DEFAULT_BARCODE_VALUES[nextFmt]);
  }, [mode]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const trimmed = value.trim();
    if (!trimmed) {
      el.innerHTML = '';
      setSvgMarkup('');
      setValidError('Enter barcode value.');
      return;
    }
    try {
      let isValid = true;
      JsBarcode(el, trimmed, {
        format,
        width: barWidth,
        height: barHeight,
        displayValue,
        lineColor,
        background: bgColor,
        margin: 12,
        valid: (v) => {
          isValid = v;
        },
      });
      if (!isValid) {
        setValidError(`"${trimmed}" is not valid for ${format}.`);
        setSvgMarkup('');
        onStatus?.(`Invalid ${format} input`);
      } else {
        setValidError('');
        setSvgMarkup(new XMLSerializer().serializeToString(el));
        onStatus?.(`${format}: ${trimmed}`);
      }
    } catch (e) {
      setValidError(e instanceof Error ? e.message : `Invalid input for ${format}.`);
      setSvgMarkup('');
    }
  }, [value, format, barWidth, barHeight, displayValue, lineColor, bgColor, onStatus]);

  const checkDigitHint = useMemo(() => {
    const digits = value.replace(/\D/g, '');
    if (format === 'EAN13' && (digits.length === 12 || digits.length === 13)) {
      const base = digits.slice(0, 12);
      return { base, check: computeEanUpcCheckDigit(base), expectedLen: 13 };
    }
    if (format === 'EAN8' && (digits.length === 7 || digits.length === 8)) {
      const base = digits.slice(0, 7);
      return { base, check: computeEanUpcCheckDigit(base), expectedLen: 8 };
    }
    if (format === 'UPC' && (digits.length === 11 || digits.length === 12)) {
      const base = digits.slice(0, 11);
      return { base, check: computeEanUpcCheckDigit(base), expectedLen: 12 };
    }
    return null;
  }, [value, format]);

  const getPngBlob = async (): Promise<Blob | null> => {
    if (!svgMarkup) return null;
    const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = url;
      });
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = (img.width || 400) * scale;
      canvas.height = (img.height || 160) * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-7">
            <BrutalInput
              label={fmtUi(ui.qrBarcodeData, { format })}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="font-mono text-base font-bold"
            />
          </div>
          <div className="sm:col-span-5">
            <BrutalSelect
              label={ui.qrSymbology}
              value={format}
              onChange={(e) => {
                const next = e.target.value as BarcodeFormat;
                setFormat(next);
                setValue(DEFAULT_BARCODE_VALUES[next]);
              }}
            >
              <option value="CODE128">CODE128 (General ASCII)</option>
              <option value="CODE39">CODE39 (Alphanumeric)</option>
              <option value="EAN13">EAN-13 (13 digits)</option>
              <option value="EAN8">EAN-8 (8 digits)</option>
              <option value="UPC">UPC-A (12 digits)</option>
              <option value="ITF14">ITF-14 (14 digits)</option>
              <option value="MSI">MSI Plessey</option>
              <option value="codabar">Codabar</option>
            </BrutalSelect>
          </div>
        </div>

        {checkDigitHint && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--line-mid)] bg-[var(--field)] px-3 py-2 text-xs">
            <span className="font-mono text-[var(--ink-2)]">
              GS1 Check Digit for {checkDigitHint.base}: <strong>{checkDigitHint.check}</strong> (full:{' '}
              {checkDigitHint.base}
              {checkDigitHint.check})
            </span>
            <BrutalButton
              type="button"
              size="sm"
              onClick={() => setValue(`${checkDigitHint.base}${checkDigitHint.check}`)}
            >
              Apply Check Digit
            </BrutalButton>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <BrutalSlider label={ui.qrBarWidth} value={barWidth} min={1} max={5} step={0.5} unit="px" onChange={setBarWidth} />
          <BrutalSlider label={ui.qrBarHeight} value={barHeight} min={40} max={180} step={5} unit="px" onChange={setBarHeight} />
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-[var(--ink-2)]">{ui.qrBarColor}</span>
            <input
              type="color"
              value={lineColor}
              onChange={(e) => setLineColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-1"
            />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs font-bold text-[var(--ink-2)]">{ui.backgroundLabel}</span>
            <input
              type="color"
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              className="h-9 w-full cursor-pointer rounded border-[var(--bw)] border-[var(--ink)] bg-[var(--field)] p-1"
            />
          </label>
        </div>
        <BrutalToggle label={ui.qrDisplayText} checked={displayValue} onChange={setDisplayValue} />
      </div>

      <div className="brutal-card flex flex-col items-center justify-center gap-4 p-5">
        {validError && (
          <div className="w-full rounded border-[var(--bw)] border-[var(--danger)] bg-[var(--field)] p-3 font-mono text-xs text-[var(--danger)]">
            {validError}
          </div>
        )}
        <div className={`max-w-full overflow-x-auto rounded border border-[var(--line-mid)] p-3 ${validError ? 'hidden' : ''}`}>
          <svg ref={svgRef} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DownloadButton
            filename={`barcode-${format.toLowerCase()}.png`}
            label={ui.qrDownloadPng}
            variant="primary"
            disabled={!svgMarkup}
            getBlob={getPngBlob}
          />
          <DownloadButton
            filename={`barcode-${format.toLowerCase()}.svg`}
            label={ui.qrDownloadSvg}
            disabled={!svgMarkup}
            getBlob={() =>
              svgMarkup ? new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' }) : null
            }
          />
          <CopyButton text={svgMarkup} label={ui.qrCopySvg} />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Random Generators (Number, Color, Name, Picker, Dice)
// ============================================================================

const RandomNumberPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [minStr, setMinStr] = useState('1');
  const [maxStr, setMaxStr] = useState('100');
  const [count, setCount] = useState(5);
  const [unique, setUnique] = useState(true);
  const [sorted, setSorted] = useState(false);
  const [results, setResults] = useState<number[]>(() => [7, 23, 42, 68, 91]);

  const roll = useCallback(() => {
    const min = Math.round(Number(minStr));
    const max = Math.round(Number(maxStr));
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return;
    const span = max - min + 1;
    let out: number[] = [];
    if (unique && span >= count) {
      if (span <= 10000) {
        const pool = Array.from({ length: span }, (_, i) => min + i);
        out = cryptoShuffle(pool).slice(0, count);
      } else {
        const set = new Set<number>();
        while (set.size < count) set.add(cryptoInt(min, max));
        out = [...set];
      }
    } else {
      out = Array.from({ length: count }, () => cryptoInt(min, max));
    }
    if (sorted) out.sort((a, b) => a - b);
    setResults(out);
    onStatus?.(`Generated ${out.length} numbers (${min}..${max})`);
  }, [minStr, maxStr, count, unique, sorted, onStatus]);

  const joined = results.join(', ');

  return (
    <div className="brutal-card p-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <BrutalInput label="Minimum" type="number" value={minStr} onChange={(e) => setMinStr(e.target.value)} />
        <BrutalInput label="Maximum" type="number" value={maxStr} onChange={(e) => setMaxStr(e.target.value)} />
        <BrutalSlider label="Count" value={count} min={1} max={100} step={1} onChange={setCount} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-4">
          <BrutalToggle label="Unique (No Duplicates)" checked={unique} onChange={setUnique} />
          <BrutalToggle label="Sort Ascending" checked={sorted} onChange={setSorted} />
        </div>
        <BrutalButton type="button" variant="accent" onClick={roll}>
          <Shuffle className="h-4 w-4" />
          <span>Generate</span>
        </BrutalButton>
      </div>

      <div className="space-y-3 rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-4">
        <div className="flex items-center justify-between">
          <span className="mono-label text-[var(--ink-3)]">Crypto-Random Output</span>
          <CopyButton text={joined} label="Copy All" variant="primary" />
        </div>
        <div className="flex flex-wrap gap-2">
          {results.map((n, idx) => (
            <div
              key={`${n}-${idx}`}
              className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface)] px-3 py-2 font-mono text-lg font-black text-[var(--ink)] shadow-[var(--sh-sm)]"
            >
              {n}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

function rgbToHslString(r: number, g: number, b: number): string {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

function generateCryptoColors(n: number): { r: number; g: number; b: number; hex: string }[] {
  return Array.from({ length: n }, () => {
    const [r, g, b] = cryptoBytes(3);
    const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    return { r, g, b, hex };
  });
}

const RandomColorPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [count, setCount] = useState(6);
  const [format, setFormat] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [colors, setColors] = useState(() => generateCryptoColors(6));

  const regen = () => {
    const next = generateCryptoColors(count);
    setColors(next);
    onStatus?.(`Generated ${next.length} colors`);
  };

  const formatColor = (c: { r: number; g: number; b: number; hex: string }) => {
    if (format === 'rgb') return `rgb(${c.r}, ${c.g}, ${c.b})`;
    if (format === 'hsl') return rgbToHslString(c.r, c.g, c.b);
    return c.hex;
  };

  return (
    <div className="space-y-4">
      <div className="brutal-card flex flex-wrap items-end justify-between gap-4 p-4">
        <div className="w-48">
          <BrutalSlider label="Palette Size" value={count} min={1} max={12} step={1} onChange={setCount} />
        </div>
        <BrutalTabs
          tabs={[
            { id: 'hex', label: 'HEX' },
            { id: 'rgb', label: 'RGB' },
            { id: 'hsl', label: 'HSL' },
          ]}
          active={format}
          onChange={(id) => setFormat(id as 'hex' | 'rgb' | 'hsl')}
        />
        <div className="flex items-center gap-2">
          <BrutalButton type="button" variant="accent" onClick={regen}>
            <RefreshCw className="h-4 w-4" />
            <span>Generate</span>
          </BrutalButton>
          <CopyButton
            text={colors.map(formatColor).join('\n')}
            label="Copy Palette"
            variant="primary"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {colors.map((c, idx) => {
          const lum = (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
          const textColor = lum > 0.58 ? '#181817' : '#faf7f1';
          const label = formatColor(c);
          return (
            <div key={`${c.hex}-${idx}`} className="brutal-card overflow-hidden">
              <div
                className="flex h-24 items-end justify-between p-3 font-mono text-sm font-black"
                style={{ backgroundColor: c.hex, color: textColor }}
              >
                <span>{label}</span>
              </div>
              <div className="flex items-center justify-between bg-[var(--surface)] px-3 py-2">
                <span className="font-mono text-xs text-[var(--ink-2)]">{c.hex}</span>
                <CopyButton text={label} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const FIRST_NAMES = [
  'Ada', 'Alan', 'Amara', 'Aria', 'Arthur', 'Clara', 'Cyrus', 'Dahlia', 'Devon',
  'Elena', 'Elias', 'Freya', 'Gideon', 'Grace', 'Hana', 'Hugo', 'Iris', 'Jasper',
  'Juno', 'Kai', 'Leo', 'Linnea', 'Lucas', 'Maya', 'Milo', 'Nadia', 'Noah',
  'Nora', 'Oliver', 'Ophelia', 'Oscar', 'Quinn', 'Rafael', 'Rowan', 'Soren',
  'Sylvia', 'Theo', 'Vera', 'Wren', 'Zara',
];
const LAST_NAMES = [
  'Alden', 'Bennett', 'Brooks', 'Chen', 'Clarke', 'Cruz', 'Diaz', 'Ellis',
  'Finch', 'Foster', 'Garcia', 'Hale', 'Hayes', 'Hopper', 'Keller', 'Kim',
  'Lovelace', 'Mercer', 'Mitchell', 'Nakamura', 'Novak', 'Patel', 'Reed',
  'Reyes', 'Rivera', 'Rossi', 'Sato', 'Shaw', 'Silva', 'Sterling', 'Turing',
  'Vance', 'Walsh', 'Ward', 'Wu',
];
const CODENAME_ADJ = [
  'Amber', 'Boreal', 'Cobalt', 'Copper', 'Crimson', 'Electric', 'Emerald',
  'Frost', 'Golden', 'Granite', 'Iron', 'Jade', 'Lunar', 'Neon', 'Obsidian',
  'Onyx', 'Polar', 'Quantum', 'Silver', 'Solar', 'Velvet', 'Zenith',
];
const CODENAME_NOUN = [
  'Anchor', 'Beacon', 'Cipher', 'Compass', 'Falcon', 'Forge', 'Glacier',
  'Harbor', 'Horizon', 'Kestrel', 'Lantern', 'Matrix', 'Nebula', 'Orbit',
  'Prism', 'Pulse', 'Quartz', 'Relay', 'Signal', 'Summit', 'Vector', 'Vortex',
];

const RandomNamePanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [style, setStyle] = useState<'full' | 'first' | 'username' | 'codename'>('full');
  const [count, setCount] = useState(8);

  const buildNames = useCallback(
    (s: typeof style, c: number) =>
      Array.from({ length: c }, () => {
        const fn = cryptoPick(FIRST_NAMES);
        const ln = cryptoPick(LAST_NAMES);
        if (s === 'first') return fn;
        if (s === 'username') {
          return `${fn.toLowerCase()}_${ln.toLowerCase()}${cryptoInt(10, 99)}`;
        }
        if (s === 'codename') {
          return `${cryptoPick(CODENAME_ADJ)}-${cryptoPick(CODENAME_NOUN)}`;
        }
        return `${fn} ${ln}`;
      }),
    []
  );

  const [names, setNames] = useState<string[]>(() => buildNames('full', 8));

  const regenerate = (nextStyle = style, nextCount = count) => {
    const out = buildNames(nextStyle, nextCount);
    setNames(out);
    onStatus?.(`Generated ${out.length} names`);
  };

  return (
    <div className="space-y-4">
      <div className="brutal-card flex flex-wrap items-end justify-between gap-3 p-4">
        <BrutalSelect
          label="Name Style"
          value={style}
          onChange={(e) => {
            const next = e.target.value as typeof style;
            setStyle(next);
            regenerate(next, count);
          }}
        >
          <option value="full">Full Names</option>
          <option value="first">First Names Only</option>
          <option value="username">Usernames / Handles</option>
          <option value="codename">Project Codenames</option>
        </BrutalSelect>
        <div className="w-48">
          <BrutalSlider label="Count" value={count} min={1} max={25} step={1} onChange={setCount} />
        </div>
        <div className="flex items-center gap-2">
          <BrutalButton type="button" variant="accent" onClick={() => regenerate()}>
            <Sparkles className="h-4 w-4" />
            <span>Generate</span>
          </BrutalButton>
          <CopyButton text={names.join('\n')} label="Copy All" variant="primary" />
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {names.map((name, idx) => (
          <div
            key={`${name}-${idx}`}
            className="brutal-card flex items-center justify-between px-3 py-2.5"
          >
            <span className="font-mono text-sm font-bold text-[var(--ink)]">{name}</span>
            <CopyButton text={name} />
          </div>
        ))}
      </div>
    </div>
  );
};

const RandomPickerPanel: React.FC<{ initialText?: string | null; onStatus?: (s: string) => void }> = ({
  initialText,
  onStatus,
}) => {
  const [itemsText, setItemsText] = useState(
    () => initialText || 'Tacos\nRamen\nWood-Fired Pizza\nSushi\nMediterranean Bowl\nBurgers'
  );
  const [pickCount, setPickCount] = useState(1);
  const [removePicked, setRemovePicked] = useState(false);
  const [winners, setWinners] = useState<string[]>([]);
  const [history, setHistory] = useState<string[]>([]);

  const items = useMemo(
    () =>
      itemsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [itemsText]
  );

  const pickNow = () => {
    if (items.length === 0) return;
    const n = Math.min(pickCount, items.length);
    const chosen = cryptoShuffle(items).slice(0, n);
    setWinners(chosen);
    setHistory((prev) => [chosen.join(', '), ...prev.slice(0, 9)]);
    onStatus?.(`Picked: ${chosen.join(', ')}`);
    if (removePicked) {
      const chosenSet = new Set(chosen);
      let removedOne = new Map<string, number>();
      chosen.forEach((c) => removedOne.set(c, (removedOne.get(c) ?? 0) + 1));
      const remaining = items.filter((item) => {
        if (!chosenSet.has(item)) return true;
        const left = removedOne.get(item) ?? 0;
        if (left > 0) {
          removedOne.set(item, left - 1);
          return false;
        }
        return true;
      });
      setItemsText(remaining.join('\n'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="brutal-card p-4 space-y-3 lg:col-span-6">
          <div className="flex items-center justify-between">
            <span className="mono-label text-[var(--ink-2)]">
              Choices ({items.length})
            </span>
          </div>
          <textarea
            rows={7}
            value={itemsText}
            onChange={(e) => setItemsText(e.target.value)}
            placeholder="One item per line..."
            className="brutal-textarea w-full font-mono text-sm"
          />
          <BrutalSlider
            label="Winners to Pick"
            value={Math.min(pickCount, Math.max(1, items.length))}
            min={1}
            max={Math.max(1, items.length)}
            step={1}
            onChange={setPickCount}
          />
          <BrutalToggle
            label="Remove Picked Items from List"
            checked={removePicked}
            onChange={setRemovePicked}
          />
          <BrutalButton
            type="button"
            variant="accent"
            size="lg"
            disabled={items.length === 0}
            onClick={pickNow}
            className="w-full"
          >
            <Shuffle className="h-4 w-4" />
            <span>Pick Randomly</span>
          </BrutalButton>
        </div>

        <div className="brutal-card flex flex-col justify-between gap-4 p-4 lg:col-span-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="mono-label text-[var(--ink-3)]">Selected Result</span>
              {winners.length > 0 && <CopyButton text={winners.join('\n')} variant="primary" />}
            </div>
            {winners.length === 0 ? (
              <div className="rounded border border-dashed border-[var(--line-mid)] p-6 text-center text-xs text-[var(--ink-3)]">
                Click "Pick Randomly" to draw from your list
              </div>
            ) : (
              <div className="space-y-2">
                {winners.map((w, i) => (
                  <div
                    key={`${w}-${i}`}
                    className="rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--cat-tint)] p-3 font-mono text-xl font-black text-[var(--ink)]"
                  >
                    {w}
                  </div>
                ))}
              </div>
            )}
          </div>

          {history.length > 0 && (
            <div className="space-y-1 border-t border-[var(--line-soft)] pt-3">
              <div className="mono-label text-[var(--ink-3)]">Recent Picks</div>
              <div className="space-y-1 max-h-32 overflow-auto font-mono text-xs text-[var(--ink-2)]">
                {history.map((h, i) => (
                  <div key={i}>#{history.length - i}: {h}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const DIE_TYPES = [4, 6, 8, 10, 12, 20, 100] as const;

const DiceRollerPanel: React.FC<{ onStatus?: (s: string) => void }> = ({ onStatus }) => {
  const [sides, setSides] = useState<number>(6);
  const [count, setCount] = useState<number>(2);
  const [modifier, setModifier] = useState<number>(0);
  const [rolls, setRolls] = useState<number[]>(() => [cryptoInt(1, 6), cryptoInt(1, 6)]);
  const [history, setHistory] = useState<{ label: string; total: number }[]>([]);

  const rollDice = (nextSides = sides, nextCount = count, nextMod = modifier) => {
    const rolled = Array.from({ length: nextCount }, () => cryptoInt(1, nextSides));
    const sum = rolled.reduce((a, b) => a + b, 0) + nextMod;
    setRolls(rolled);
    const modTxt = nextMod > 0 ? `+${nextMod}` : nextMod < 0 ? `${nextMod}` : '';
    const label = `${nextCount}d${nextSides}${modTxt} → [${rolled.join(', ')}]${modTxt}`;
    setHistory((prev) => [{ label, total: sum }, ...prev.slice(0, 9)]);
    onStatus?.(`Rolled ${nextCount}d${nextSides}${modTxt} = ${sum}`);
  };

  const subtotal = rolls.reduce((a, b) => a + b, 0);
  const total = subtotal + modifier;

  return (
    <div className="space-y-4">
      <div className="brutal-card p-4 space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {DIE_TYPES.map((d) => (
            <BrutalButton
              key={d}
              type="button"
              size="sm"
              variant={sides === d ? 'primary' : 'default'}
              onClick={() => {
                setSides(d);
                rollDice(d, count, modifier);
              }}
            >
              d{d}
            </BrutalButton>
          ))}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <BrutalSlider label="Dice Count" value={count} min={1} max={12} step={1} onChange={setCount} />
          <BrutalSlider label="Modifier" value={modifier} min={-20} max={20} step={1} onChange={setModifier} />
        </div>

        <BrutalButton
          type="button"
          variant="accent"
          size="lg"
          onClick={() => rollDice()}
          className="w-full"
        >
          <Dices className="h-4 w-4" />
          <span>
            Roll {count}d{sides}
            {modifier > 0 ? ` + ${modifier}` : modifier < 0 ? ` − ${Math.abs(modifier)}` : ''}
          </span>
        </BrutalButton>
      </div>

      <div className="brutal-card space-y-4 bg-[var(--cat-tint)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="mono-label text-[var(--ink-3)]">Total Result</div>
            <div className="font-mono text-4xl font-black text-[var(--ink)]">{total}</div>
            <div className="font-mono text-xs text-[var(--ink-2)]">
              Dice sum: {subtotal} {modifier !== 0 ? `(${modifier >= 0 ? `+${modifier}` : modifier} modifier)` : ''}
            </div>
          </div>
          <CopyButton text={String(total)} label="Copy Total" variant="primary" />
        </div>

        <div className="flex flex-wrap gap-2">
          {rolls.map((val, idx) => (
            <div
              key={idx}
              className="flex h-14 min-w-[3.5rem] flex-col items-center justify-center rounded-[var(--r)] border-[var(--bw)] border-[var(--ink)] bg-[var(--surface)] px-3 shadow-[var(--sh-sm)]"
            >
              <span className="font-mono text-xl font-black text-[var(--ink)]">{val}</span>
              <span className="font-mono text-[10px] text-[var(--ink-3)]">d{sides}</span>
            </div>
          ))}
        </div>
      </div>

      {history.length > 0 && (
        <div className="brutal-card p-3 space-y-1.5">
          <div className="mono-label text-[var(--ink-3)]">Roll History</div>
          <div className="space-y-1 font-mono text-xs text-[var(--ink-2)]">
            {history.map((h, i) => (
              <div key={i} className="flex justify-between">
                <span>{h.label}</span>
                <span className="font-bold text-[var(--ink)]">= {h.total}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Main Engine Component
// ============================================================================

function resolveMode(raw?: unknown, fallbackSlug?: string): QrRandomMode {
  const candidate = (typeof raw === 'string' && raw) || fallbackSlug || 'qr-generator';
  if (MODE_TABS.some((t) => t.id === candidate)) return candidate as QrRandomMode;
  return 'qr-generator';
}

const QrBarcodeRandomEngine: React.FC<ToolEngineProps> = ({
  tool,
  initialFile,
  initialText,
  onStatusChange,
}) => {
  const ui = useEngineUi();
  const [mode, setMode] = useState<QrRandomMode>(() =>
    resolveMode(tool.preset?.mode, tool.slug)
  );

  useEffect(() => {
    setMode(resolveMode(tool.preset?.mode, tool.slug));
  }, [tool.slug, tool.preset?.mode]);

  const localizedTabs: { id: QrRandomMode; label: string }[] = [
    { id: 'qr-generator', label: ui.qrTabGen },
    { id: 'wifi-qr', label: ui.qrTabWifi },
    { id: 'vcard-qr', label: ui.qrTabVcard },
    { id: 'qr-scanner', label: ui.qrTabScanner },
    { id: 'barcode-generator', label: ui.qrTabBarcode },
    { id: 'ean-barcode', label: ui.qrTabEan },
    { id: 'upc-barcode', label: ui.qrTabUpc },
    { id: 'random-number', label: ui.qrTabNumber },
    { id: 'random-color', label: ui.qrTabColor },
    { id: 'random-name', label: ui.qrTabName },
    { id: 'random-picker', label: ui.qrTabPicker },
    { id: 'dice-roller', label: ui.qrTabDice },
  ];

  return (
    <div className="space-y-4">
      <BrutalTabs
        tabs={localizedTabs}
        active={mode}
        onChange={(id) => setMode(id as QrRandomMode)}
      />

      {mode === 'qr-generator' && (
        <QrGeneratorPanel initialText={initialText} onStatus={onStatusChange} />
      )}
      {mode === 'wifi-qr' && <WifiQrPanel onStatus={onStatusChange} />}
      {mode === 'vcard-qr' && <VcardQrPanel onStatus={onStatusChange} />}
      {mode === 'qr-scanner' && (
        <QrScannerPanel initialFile={initialFile} onStatus={onStatusChange} />
      )}
      {(mode === 'barcode-generator' || mode === 'ean-barcode' || mode === 'upc-barcode') && (
        <BarcodePanel mode={mode} onStatus={onStatusChange} />
      )}
      {mode === 'random-number' && <RandomNumberPanel onStatus={onStatusChange} />}
      {mode === 'random-color' && <RandomColorPanel onStatus={onStatusChange} />}
      {mode === 'random-name' && <RandomNamePanel onStatus={onStatusChange} />}
      {mode === 'random-picker' && (
        <RandomPickerPanel initialText={initialText} onStatus={onStatusChange} />
      )}
      {mode === 'dice-roller' && <DiceRollerPanel onStatus={onStatusChange} />}
    </div>
  );
};

export default QrBarcodeRandomEngine;
