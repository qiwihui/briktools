import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CopyPlus,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { CopyButton, DownloadButton, triggerBlobDownload } from '../components/ui/BrutalControls';
import { localePath } from '../i18n/translations';
import {
  CUSTOM_STEP_CATALOG,
  WORKFLOW_TEMPLATES,
  createCustomFromTemplate,
  createStarterCustomPipeline,
  deleteCustomPipeline,
  generatePipelineId,
  getCatalogEntry,
  getCatalogForDomain,
  getWorkflowTemplate,
  importCustomPipelineJson,
  loadSavedCustomPipelines,
  runCustomImagePipeline,
  runCustomTextPipeline,
  saveCustomPipeline,
  serializeCustomPipeline,
  type CustomPipelineDefinition,
  type CustomPipelineStep,
  type CustomPipelineStepType,
  type CustomTextRunResult,
  type ImageStep,
  type PipelineDomain,
  type TextStep,
  type WorkflowTemplateCategory,
  type WorkflowTemplateId,
} from '../lib/customPipelines';
import {
  DEFAULT_JSON_SAMPLE,
  DEFAULT_TEXT_SAMPLE,
  generateSampleHeroImage,
  type ImagePipelineResult,
  type PipelineKpi,
  type PipelineStepTrace,
} from '../lib/pipelines';
import { useApp } from '../store/AppContext';
import type { LocaleCode } from '../types/tool';

export const PipelineKpiStrip: React.FC<{ kpis: PipelineKpi[] }> = ({ kpis }) => (
  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
    {kpis.map((kpi) => (
      <div
        key={kpi.label}
        className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] px-3.5 py-2.5"
      >
        <div
          className={`font-mono text-sm font-bold tabular-nums sm:text-base ${
            kpi.accent === 'success'
              ? 'text-emerald-700 [[data-theme=dark]_&]:text-emerald-300'
              : 'text-[var(--ink)]'
          }`}
        >
          {kpi.value}
        </div>
        <div className="mono-label mt-0.5 text-[var(--ink-3)]">{kpi.label}</div>
      </div>
    ))}
  </div>
);

const ZH_KPI_LABELS: Record<string, string> = {
  'Steps Run': '已执行步骤',
  'Payload Size': '体积变化',
  'Output Lines': '输出行数',
  Uploaded: '服务器上传',
  Dimensions: '尺寸变化',
  'Payload Weight': '文件大小',
  'Size Change': '压缩率',
  'Size Reduction': '压缩率',
};

function localizeCustomKpis(kpis: PipelineKpi[], locale: LocaleCode): PipelineKpi[] {
  if (locale !== 'zh') return kpis;
  return kpis.map((kpi) => ({
    ...kpi,
    label: ZH_KPI_LABELS[kpi.label] ?? kpi.label,
    value: kpi.value === '0 bytes' ? '0 字节' : kpi.value,
  }));
}

function localizeCustomTraces(
  traces: PipelineStepTrace[],
  steps: CustomPipelineStep[],
  stepNames: Record<CustomPipelineStepType, string>
): PipelineStepTrace[] {
  const enabled = steps.filter((s) => s.enabled);
  return traces.map((tr, idx) => {
    const matched = enabled[idx];
    return matched ? { ...tr, title: stepNames[matched.type] ?? tr.title } : tr;
  });
}

export const PipelineTraceList: React.FC<{
  traces: PipelineStepTrace[];
  locale: LocaleCode;
  openSingleToolLabel: string;
}> = ({ traces, locale, openSingleToolLabel }) => (
  <div className="space-y-2">
    {traces.map((tr) => (
      <div
        key={`${tr.index}-${tr.title}`}
        className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--line-mid)] bg-[var(--surface-2)] px-3.5 py-2.5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] font-mono text-[11px] font-bold text-[var(--surface)]">
            {tr.index}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--ink)] sm:text-sm">
              {tr.title}{' '}
              <span className="font-mono text-[11px] font-medium text-[var(--ink-2)]">
                · {tr.summary} ({tr.durationMs} ms)
              </span>
            </div>
          </div>
        </div>
        <Link
          to={localePath(locale, `/tools/${tr.toolSlug}/`)}
          className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-[var(--accent)] hover:underline"
        >
          <span>{openSingleToolLabel}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    ))}
  </div>
);

export type TemplateCategoryFilter = 'all' | WorkflowTemplateCategory;

export interface LocalizedTemplateCopy {
  title: string;
  subtitle: string;
}

export const WORKFLOW_TEMPLATE_CATEGORY_LABELS: Record<
  LocaleCode,
  Record<TemplateCategoryFilter, string>
> = {
  en: { all: 'All (9)', images: 'Images', text: 'Text', data: 'Data', security: 'Security' },
  zh: { all: '全部 (9)', images: '图片处理', text: '文本处理', data: '数据转换', security: '安全脱敏' },
  ja: { all: 'すべて (9)', images: '画像', text: 'テキスト', data: 'データ', security: 'セキュリティ' },
  es: { all: 'Todos (9)', images: 'Imágenes', text: 'Texto', data: 'Datos', security: 'Seguridad' },
  fr: { all: 'Tout (9)', images: 'Images', text: 'Texte', data: 'Données', security: 'Sécurité' },
  de: { all: 'Alle (9)', images: 'Bilder', text: 'Text', data: 'Daten', security: 'Sicherheit' },
  hi: { all: 'सभी (9)', images: 'इमेज', text: 'टेक्स्ट', data: 'डेटा', security: 'सुरक्षा' },
  ar: { all: 'الكل (9)', images: 'الصور', text: 'النصوص', data: 'البيانات', security: 'الأمان' },
  he: { all: 'הכל (9)', images: 'תמונות', text: 'טקסט', data: 'נתונים', security: 'אבטחה' },
  tr: { all: 'Tümü (9)', images: 'Görseller', text: 'Metin', data: 'Veri', security: 'Güvenlik' },
  pt: { all: 'Todos (9)', images: 'Imagens', text: 'Texto', data: 'Dados', security: 'Segurança' },
  ko: { all: '전체 (9)', images: '이미지', text: '텍스트', data: '데이터', security: '보안' },
};

export const WORKFLOW_TEMPLATE_COPY: Record<
  LocaleCode,
  Record<WorkflowTemplateId, LocalizedTemplateCopy>
> = {
  en: {
    'social-cover-16x9': {
      title: 'Social Cover 16:9 WebP',
      subtitle: 'Crop 16:9 -> Resize 1600px -> Strip EXIF -> Convert WebP',
    },
    'square-avatar-pack': {
      title: 'Square Avatar 512px',
      subtitle: 'Crop 1:1 -> Resize 512px -> Strip EXIF -> Convert WebP',
    },
    'watermarked-preview-jpg': {
      title: 'Watermarked Client Proof JPG',
      subtitle: 'Resize 1400px -> Tiled Watermark -> Strip EXIF -> Convert JPEG',
    },
    'extract-contacts-urls': {
      title: 'Extract Unique Contacts',
      subtitle: 'Strip HTML -> Extract Emails -> Lowercase -> Sort A-Z',
    },
    'markdown-to-clean-html': {
      title: 'Markdown to Clean HTML',
      subtitle: 'Normalize Whitespace -> Render GFM HTML',
    },
    'csv-clean-to-json': {
      title: 'CSV Clean to Sorted JSON',
      subtitle: 'Normalize -> Deduplicate Rows -> CSV to JSON -> Sort Keys',
    },
    'yaml-to-minified-json': {
      title: 'YAML to Canonical JSON',
      subtitle: 'YAML to JSON -> Deep Sort Keys -> Format JSON',
    },
    'redact-logs-pii': {
      title: 'Redact Server Logs PII',
      subtitle: 'Normalize -> Redact Emails/Phones/IPv4/Tokens -> Dedupe',
    },
    'canonical-json-sha256': {
      title: 'Canonical JSON SHA-256',
      subtitle: 'Sort Keys -> Minify JSON -> Compute SHA-256 Digest',
    },
  },
  zh: {
    'social-cover-16x9': {
      title: '16:9 社交封面图 WebP',
      subtitle: '16:9 居中裁剪 -> 限宽 1600px -> 抹除 EXIF -> 转码 WebP',
    },
    'square-avatar-pack': {
      title: '512px 正方形头像包',
      subtitle: '1:1 居中裁剪 -> 限宽 512px -> 抹除 EXIF -> 转码 WebP',
    },
    'watermarked-preview-jpg': {
      title: '客户预览水印样图 JPG',
      subtitle: '限宽 1400px -> 斜向平铺水印 -> 抹除 EXIF -> 转码 JPEG',
    },
    'extract-contacts-urls': {
      title: '网页联系人邮箱提取与清洗',
      subtitle: '剥离 HTML -> 提取去重邮箱 -> 转小写 -> A-Z 排序',
    },
    'markdown-to-clean-html': {
      title: 'Markdown 转洁净 HTML',
      subtitle: '空白规范化 -> 渲染 GFM HTML 文档',
    },
    'csv-clean-to-json': {
      title: 'CSV 去重清洗转规范 JSON',
      subtitle: '空白规范化 -> 行去重 -> CSV 转 JSON -> 键名递归排序',
    },
    'yaml-to-minified-json': {
      title: 'YAML 转规范排序 JSON',
      subtitle: 'YAML 转 JSON -> 键名递归排序 -> 美化输出 JSON',
    },
    'redact-logs-pii': {
      title: '服务器日志敏感信息脱敏',
      subtitle: '空白规范化 -> 脱敏邮箱/电话/IPv4/密钥 -> 日志行去重',
    },
    'canonical-json-sha256': {
      title: '规范 JSON 指纹 SHA-256',
      subtitle: '键名递归排序 -> 压缩单行 JSON -> 计算 SHA-256 摘要',
    },
  },
  ja: {
    'social-cover-16x9': {
      title: '16:9 SNS カバー WebP',
      subtitle: '16:9 切り抜き -> 幅1600px -> EXIF削除 -> WebP変換',
    },
    'square-avatar-pack': {
      title: '512px 正方形アイコン',
      subtitle: '1:1 切り抜き -> 幅512px -> EXIF削除 -> WebP変換',
    },
    'watermarked-preview-jpg': {
      title: '透かし入り確認用 JPG',
      subtitle: '幅1400px -> 斜め透かし -> EXIF削除 -> JPEG変換',
    },
    'extract-contacts-urls': {
      title: '連絡先メール抽出・整形',
      subtitle: 'HTML除去 -> メール抽出 -> 小文字化 -> 昇順ソート',
    },
    'markdown-to-clean-html': {
      title: 'Markdown から HTML 変換',
      subtitle: '空白正規化 -> GFM HTML レンダリング',
    },
    'csv-clean-to-json': {
      title: 'CSV 重複除去 & JSON 変換',
      subtitle: '空白正規化 -> 重複行削除 -> CSV→JSON -> キーソート',
    },
    'yaml-to-minified-json': {
      title: 'YAML から正規 JSON 変換',
      subtitle: 'YAML→JSON -> キー再帰ソート -> JSON整形',
    },
    'redact-logs-pii': {
      title: 'サーバーログ PII 秘匿化',
      subtitle: '空白正規化 -> メール/電話/IP/トークン秘匿 -> 重複削除',
    },
    'canonical-json-sha256': {
      title: '正規化 JSON SHA-256',
      subtitle: 'キーソート -> JSON圧縮 -> SHA-256 計算',
    },
  },
  es: {
    'social-cover-16x9': {
      title: 'Portada social 16:9 WebP',
      subtitle: 'Recorte 16:9 -> 1600px -> Quitar EXIF -> WebP',
    },
    'square-avatar-pack': {
      title: 'Avatar cuadrado 512px',
      subtitle: 'Recorte 1:1 -> 512px -> Quitar EXIF -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'Prueba JPG con marca de agua',
      subtitle: '1400px -> Marca diagonal -> Quitar EXIF -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'Extraer correos únicos',
      subtitle: 'Quitar HTML -> Extraer correos -> Minúsculas -> Orden A-Z',
    },
    'markdown-to-clean-html': {
      title: 'Markdown a HTML limpio',
      subtitle: 'Normalizar espacios -> Renderizar HTML GFM',
    },
    'csv-clean-to-json': {
      title: 'CSV limpio a JSON ordenado',
      subtitle: 'Normalizar -> Deduplicar -> CSV a JSON -> Ordenar claves',
    },
    'yaml-to-minified-json': {
      title: 'YAML a JSON canónico',
      subtitle: 'YAML a JSON -> Ordenar claves -> Formatear JSON',
    },
    'redact-logs-pii': {
      title: 'Censurar PII en registros',
      subtitle: 'Normalizar -> Censurar correos/tel/IPv4/tokens -> Deduplicar',
    },
    'canonical-json-sha256': {
      title: 'JSON canónico SHA-256',
      subtitle: 'Ordenar claves -> Minificar JSON -> Resumen SHA-256',
    },
  },
  fr: {
    'social-cover-16x9': {
      title: 'Couverture 16:9 WebP',
      subtitle: 'Recadrer 16:9 -> 1600px -> Sans EXIF -> WebP',
    },
    'square-avatar-pack': {
      title: 'Avatar carré 512px',
      subtitle: 'Recadrer 1:1 -> 512px -> Sans EXIF -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'Aperçu client JPG filigrané',
      subtitle: '1400px -> Filigrane mosaïque -> Sans EXIF -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'Extraire contacts uniques',
      subtitle: 'Retirer HTML -> Extraire e-mails -> Minuscules -> Trier A-Z',
    },
    'markdown-to-clean-html': {
      title: 'Markdown vers HTML propre',
      subtitle: 'Normaliser espaces -> Rendu HTML GFM',
    },
    'csv-clean-to-json': {
      title: 'CSV nettoyé vers JSON trié',
      subtitle: 'Normaliser -> Dédupliquer -> CSV vers JSON -> Trier clés',
    },
    'yaml-to-minified-json': {
      title: 'YAML vers JSON canonique',
      subtitle: 'YAML vers JSON -> Trier clés -> Formater JSON',
    },
    'redact-logs-pii': {
      title: 'Masquer PII des journaux',
      subtitle: 'Normaliser -> Masquer e-mails/tél/IPv4/jetons -> Dédupliquer',
    },
    'canonical-json-sha256': {
      title: 'Empreinte SHA-256 JSON',
      subtitle: 'Trier clés -> Minifier JSON -> Calculer SHA-256',
    },
  },
  de: {
    'social-cover-16x9': {
      title: 'Social Cover 16:9 WebP',
      subtitle: '16:9 Zuschnitt -> 1600px -> EXIF entfernen -> WebP',
    },
    'square-avatar-pack': {
      title: 'Quadrat-Avatar 512px',
      subtitle: '1:1 Zuschnitt -> 512px -> EXIF entfernen -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'Vorschau JPG mit Wasserzeichen',
      subtitle: '1400px -> Kachel-Wasserzeichen -> EXIF weg -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'Eindeutige Kontakte extrahieren',
      subtitle: 'HTML entfernen -> E-Mails extrahieren -> Kleinschrift -> A-Z',
    },
    'markdown-to-clean-html': {
      title: 'Markdown zu sauberem HTML',
      subtitle: 'Leerzeichen normalisieren -> GFM-HTML rendern',
    },
    'csv-clean-to-json': {
      title: 'CSV bereinigen zu JSON',
      subtitle: 'Normalisieren -> Deduplizieren -> CSV zu JSON -> Schlüssel sortieren',
    },
    'yaml-to-minified-json': {
      title: 'YAML zu kanonischem JSON',
      subtitle: 'YAML zu JSON -> Schlüssel sortieren -> JSON formatieren',
    },
    'redact-logs-pii': {
      title: 'Server-Logs PII schwärzen',
      subtitle: 'Normalisieren -> E-Mail/Tel/IPv4/Tokens schwärzen -> Deduplizieren',
    },
    'canonical-json-sha256': {
      title: 'Kanonisches JSON SHA-256',
      subtitle: 'Schlüssel sortieren -> JSON minimieren -> SHA-256 Hash',
    },
  },
  hi: {
    'social-cover-16x9': {
      title: '16:9 सोशल कवर WebP',
      subtitle: '16:9 क्रॉप -> 1600px -> EXIF हटाएं -> WebP',
    },
    'square-avatar-pack': {
      title: '512px स्क्वेयर अवतार',
      subtitle: '1:1 क्रॉप -> 512px -> EXIF हटाएं -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'वॉटरमार्क प्रूफ़ JPG',
      subtitle: '1400px -> टाइल वॉटरमार्क -> EXIF हटाएं -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'यूनिक ईमेल निकालें',
      subtitle: 'HTML हटाएं -> ईमेल निकालें -> लोअरकेस -> A-Z क्रम',
    },
    'markdown-to-clean-html': {
      title: 'Markdown से साफ़ HTML',
      subtitle: 'व्हाइटस्पेस सामान्य करें -> GFM HTML बनाएं',
    },
    'csv-clean-to-json': {
      title: 'CSV से सॉर्टेड JSON',
      subtitle: 'सामान्य करें -> डुप्लिकेट हटाएं -> CSV से JSON -> कुंजियाँ सॉर्ट',
    },
    'yaml-to-minified-json': {
      title: 'YAML से कैनोनिकल JSON',
      subtitle: 'YAML से JSON -> कुंजियाँ सॉर्ट -> JSON फ़ॉर्मैट',
    },
    'redact-logs-pii': {
      title: 'लॉग्स से PII छिपाएं',
      subtitle: 'सामान्य करें -> ईमेल/फ़ोन/IPv4/टोकन छिपाएं -> डुप्लिकेट हटाएं',
    },
    'canonical-json-sha256': {
      title: 'कैनोनिकल JSON SHA-256',
      subtitle: 'कुंजियाँ सॉर्ट -> JSON मिनिफ़ाई -> SHA-256 हैश',
    },
  },
  ar: {
    'social-cover-16x9': {
      title: 'غلاف 16:9 بصيغة WebP',
      subtitle: 'قص 16:9 -> 1600px -> إزالة EXIF -> تحويل WebP',
    },
    'square-avatar-pack': {
      title: 'صورة شخصية مربعة 512px',
      subtitle: 'قص 1:1 -> 512px -> إزالة EXIF -> تحويل WebP',
    },
    'watermarked-preview-jpg': {
      title: 'معاينة JPG بعلامة مائية',
      subtitle: '1400px -> علامة مائية مكررة -> إزالة EXIF -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'استخراج جهات الاتصال الفريدة',
      subtitle: 'إزالة HTML -> استخراج البريد -> أحرف صغيرة -> فرز',
    },
    'markdown-to-clean-html': {
      title: 'Markdown إلى HTML نظيف',
      subtitle: 'توحيد المسافات -> تحويل GFM إلى HTML',
    },
    'csv-clean-to-json': {
      title: 'CSV منظّف إلى JSON مرتب',
      subtitle: 'توحيد -> إزالة التكرار -> CSV إلى JSON -> فرز المفاتيح',
    },
    'yaml-to-minified-json': {
      title: 'YAML إلى JSON قياسي',
      subtitle: 'YAML إلى JSON -> فرز المفاتيح -> تنسيق JSON',
    },
    'redact-logs-pii': {
      title: 'تنقيح سجلات الخادم من البيانات الحساسة',
      subtitle: 'توحيد -> إخفاء البريد/الهاتف/IPv4/الرموز -> إزالة التكرار',
    },
    'canonical-json-sha256': {
      title: 'بصمة SHA-256 لـ JSON القياسي',
      subtitle: 'فرز المفاتيح -> ضغط JSON -> حساب SHA-256',
    },
  },
  he: {
    'social-cover-16x9': {
      title: 'תמונת נושא 16:9 WebP',
      subtitle: 'חיתוך 16:9 -> 1600px -> הסרת EXIF -> WebP',
    },
    'square-avatar-pack': {
      title: 'אווטאר מרובע 512px',
      subtitle: 'חיתוך 1:1 -> 512px -> הסרת EXIF -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'תצוגת לקוח JPG עם סימן מים',
      subtitle: '1400px -> סימן מים פרוס -> הסרת EXIF -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'חילוץ אנשי קשר ייחודיים',
      subtitle: 'הסרת HTML -> חילוץ מיילים -> אותיות קטנות -> מיון',
    },
    'markdown-to-clean-html': {
      title: 'Markdown ל־HTML נקי',
      subtitle: 'נרמול רווחים -> המרת GFM ל־HTML',
    },
    'csv-clean-to-json': {
      title: 'CSV נקי ל־JSON ממוין',
      subtitle: 'נרמול -> הסרת כפילויות -> CSV ל־JSON -> מיון מפתחות',
    },
    'yaml-to-minified-json': {
      title: 'YAML ל־JSON קנוני',
      subtitle: 'YAML ל־JSON -> מיון מפתחות -> עיצוב JSON',
    },
    'redact-logs-pii': {
      title: 'השחרת מידע רגיש ביומני שרת',
      subtitle: 'נרמול -> השחרת מיילים/טלפון/IPv4/טוקנים -> הסרת כפילויות',
    },
    'canonical-json-sha256': {
      title: 'גיבוב SHA-256 ל־JSON קנוני',
      subtitle: 'מיון מפתחות -> כיווץ JSON -> חישוב SHA-256',
    },
  },
  tr: {
    'social-cover-16x9': {
      title: '16:9 Sosyal Kapak WebP',
      subtitle: '16:9 Kırp -> 1600px -> EXIF Sil -> WebP',
    },
    'square-avatar-pack': {
      title: '512px Kare Avatar',
      subtitle: '1:1 Kırp -> 512px -> EXIF Sil -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'Filigranlı Önizleme JPG',
      subtitle: '1400px -> Çapraz Filigran -> EXIF Sil -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'Benzersiz E-postaları Çıkar',
      subtitle: 'HTML Temizle -> E-posta Çıkar -> Küçük Harf -> Sırala',
    },
    'markdown-to-clean-html': {
      title: 'Markdown’dan Temiz HTML’e',
      subtitle: 'Boşlukları Normalleştir -> GFM HTML Oluştur',
    },
    'csv-clean-to-json': {
      title: 'Temiz CSV’den Sıralı JSON’a',
      subtitle: 'Normalleştir -> Tekilleri Al -> CSV→JSON -> Anahtar Sırala',
    },
    'yaml-to-minified-json': {
      title: 'YAML’dan Kurallı JSON’a',
      subtitle: 'YAML→JSON -> Anahtar Sırala -> JSON Biçimlendir',
    },
    'redact-logs-pii': {
      title: 'Sunucu Günlüklerinde PII Maskele',
      subtitle: 'Normalleştir -> E-posta/Tel/IPv4/Token Gizle -> Tekilleştir',
    },
    'canonical-json-sha256': {
      title: 'Kurallı JSON SHA-256',
      subtitle: 'Anahtar Sırala -> JSON Küçült -> SHA-256 Özeti',
    },
  },
  pt: {
    'social-cover-16x9': {
      title: 'Capa Social 16:9 WebP',
      subtitle: 'Recorte 16:9 -> 1600px -> Remover EXIF -> WebP',
    },
    'square-avatar-pack': {
      title: 'Avatar Quadrado 512px',
      subtitle: 'Recorte 1:1 -> 512px -> Remover EXIF -> WebP',
    },
    'watermarked-preview-jpg': {
      title: 'Prova JPG com Marca d’Água',
      subtitle: '1400px -> Marca em mosaico -> Remover EXIF -> JPEG',
    },
    'extract-contacts-urls': {
      title: 'Extrair Contatos Únicos',
      subtitle: 'Remover HTML -> Extrair e-mails -> Minúsculas -> Ordenar A-Z',
    },
    'markdown-to-clean-html': {
      title: 'Markdown para HTML Limpo',
      subtitle: 'Normalizar espaços -> Renderizar HTML GFM',
    },
    'csv-clean-to-json': {
      title: 'CSV Limpo para JSON Ordenado',
      subtitle: 'Normalizar -> Deduplicar -> CSV para JSON -> Ordenar chaves',
    },
    'yaml-to-minified-json': {
      title: 'YAML para JSON Canônico',
      subtitle: 'YAML para JSON -> Ordenar chaves -> Formatar JSON',
    },
    'redact-logs-pii': {
      title: 'Mascarar PII em Logs',
      subtitle: 'Normalizar -> Mascarar e-mails/tel/IPv4/tokens -> Deduplicar',
    },
    'canonical-json-sha256': {
      title: 'JSON Canônico SHA-256',
      subtitle: 'Ordenar chaves -> Minificar JSON -> Resumo SHA-256',
    },
  },
  ko: {
    'social-cover-16x9': {
      title: '16:9 소셜 커버 WebP',
      subtitle: '16:9 자르기 -> 1600px -> EXIF 제거 -> WebP',
    },
    'square-avatar-pack': {
      title: '512px 정사각형 아바타',
      subtitle: '1:1 자르기 -> 512px -> EXIF 제거 -> WebP',
    },
    'watermarked-preview-jpg': {
      title: '워터마크 미리보기 JPG',
      subtitle: '1400px -> 대각선 워터마크 -> EXIF 제거 -> JPEG',
    },
    'extract-contacts-urls': {
      title: '고유 연락처 이메일 추출',
      subtitle: 'HTML 제거 -> 이메일 추출 -> 소문자 -> A-Z 정렬',
    },
    'markdown-to-clean-html': {
      title: 'Markdown을 깔끔한 HTML로',
      subtitle: '공백 정규화 -> GFM HTML 변환',
    },
    'csv-clean-to-json': {
      title: 'CSV 정제 및 정렬된 JSON 변환',
      subtitle: '정규화 -> 중복 제거 -> CSV→JSON -> 키 정렬',
    },
    'yaml-to-minified-json': {
      title: 'YAML을 정규 JSON으로',
      subtitle: 'YAML→JSON -> 키 재귀 정렬 -> JSON 정렬',
    },
    'redact-logs-pii': {
      title: '서버 로그 PII 마스킹',
      subtitle: '정규화 -> 이메일/전화/IPv4/토큰 가리기 -> 중복 제거',
    },
    'canonical-json-sha256': {
      title: '정규 JSON SHA-256 해시',
      subtitle: '키 정렬 -> JSON 축소 -> SHA-256 계산',
    },
  },
};

export function getLocalizedTemplateCopy(
  locale: LocaleCode,
  id: WorkflowTemplateId
): LocalizedTemplateCopy {
  return WORKFLOW_TEMPLATE_COPY[locale]?.[id] ?? WORKFLOW_TEMPLATE_COPY.en[id];
}

export function getLocalizedStepName(
  locale: LocaleCode,
  type: CustomPipelineStepType
): string {
  return (BUILDER_COPY[locale] ?? EN_BUILDER_COPY).stepNames[type] ?? EN_STEP_NAMES[type];
}

interface BuilderCopy {
  heading: string;
  subheading: string;
  savedLabel: string;
  unsavedOption: string;
  newBtn: string;
  saveBtn: string;
  duplicateBtn: string;
  deleteBtn: string;
  exportJsonBtn: string;
  importJsonBtn: string;
  nameLabel: string;
  namePlaceholder: string;
  domainLabel: string;
  domainImage: string;
  domainText: string;
  stepsHeading: string;
  noStepsHint: string;
  addStepLabel: string;
  addStepBtn: string;
  enableStepAria: string;
  moveUpAria: string;
  moveDownAria: string;
  removeStepAria: string;
  openSingleTool: string;
  runPipeline: string;
  running: string;
  // Image workspace
  chooseImage: string;
  trySample: string;
  generatingSample: string;
  allowAnimated: string;
  dropHint: string;
  dropSubhint: string;
  readyPrefix: string;
  downloadBtn: string;
  previewAlt: string;
  // Text workspace
  uploadTextFile: string;
  loadTextSample: string;
  loadJsonSample: string;
  inputLabel: string;
  outputLabel: string;
  copyLabel: string;
  // Parameter labels
  maxWidth: string;
  rotate: string;
  flipH: string;
  flipV: string;
  filterPreset: string;
  strength: string;
  watermarkText: string;
  opacity: string;
  position: string;
  posBottomRight: string;
  posCenter: string;
  posTile: string;
  exifNote: string;
  outputFormat: string;
  quality: string;
  pngLosslessNote: string;
  stripHtmlNote: string;
  removeEmptyLines: string;
  findText: string;
  replaceText: string;
  useRegex: string;
  caseSensitive: string;
  caseMode: string;
  caseLower: string;
  caseUpper: string;
  caseTitle: string;
  caseTrim: string;
  caseInsensitive: string;
  sortDirection: string;
  sortAsc: string;
  sortDesc: string;
  sortReverse: string;
  prefix: string;
  suffix: string;
  codecMode: string;
  encodeOpt: string;
  decodeOpt: string;
  jsonMode: string;
  prettyOpt: string;
  minifyOpt: string;
  indent: string;
  sortKeysNote: string;
  convertTarget: string;
  sha256Note: string;
  filterGrayscale: string;
  filterSepia: string;
  filterInvert: string;
  filterContrast: string;
  // Toasts & errors
  toastSaved: string;
  toastDeleted: string;
  toastImported: string;
  importError: string;
  quickTemplatesHeading: string;
  quickTemplatesSubheading: string;
  useTemplateBtn: string;
  aspectRatio: string;
  ratioSquare: string;
  ratioWidescreen: string;
  ratioStandard: string;
  ratioVertical: string;
  extractTarget: string;
  extractEmails: string;
  extractUrls: string;
  extractPhones: string;
  extractNumbers: string;
  uniqueOnly: string;
  redactEmails: string;
  redactPhones: string;
  redactIpv4: string;
  redactTokens: string;
  redactMask: string;
  mdBreaks: string;
  stepNames: Record<CustomPipelineStepType, string>;
}

const EN_STEP_NAMES: Record<CustomPipelineStepType, string> = {
  'img-crop-aspect': 'Crop Aspect Ratio',
  'img-resize': 'Resize Max Width',
  'img-rotate-flip': 'Rotate & Flip',
  'img-filter': 'Color Filter',
  'img-watermark': 'Text Watermark',
  'img-strip-exif': 'Strip EXIF & GPS Metadata',
  'img-convert': 'Convert & Compress Output',
  'txt-strip-html': 'Strip HTML Tags & Entities',
  'txt-normalize-ws': 'Normalize Whitespace',
  'txt-find-replace': 'Find & Replace',
  'txt-extract': 'Extract Emails / URLs / Phones / Numbers',
  'txt-redact': 'Redact PII & API Tokens',
  'txt-case': 'Case & Trim Transform',
  'txt-dedupe-lines': 'Deduplicate Lines',
  'txt-sort-lines': 'Sort / Reverse Lines',
  'txt-prefix-suffix': 'Add Line Prefix / Suffix',
  'txt-base64': 'Base64 Encode / Decode',
  'txt-url-encode': 'URL Encode / Decode',
  'csv-to-json': 'Convert CSV to JSON',
  'md-to-html': 'Convert Markdown to HTML',
  'json-format': 'Format / Minify JSON',
  'json-sort-keys': 'Deep Sort JSON Keys',
  'json-convert': 'Convert JSON to YAML / CSV',
  'yaml-to-json': 'Convert YAML to JSON',
  'txt-sha256': 'SHA-256 Digest',
};

const EN_BUILDER_COPY: BuilderCopy = {
  heading: 'Custom Workflow Builder',
  subheading: 'Chain any sequence of browser-local steps, save workflows in this browser, and export or share JSON recipes.',
  savedLabel: 'Saved Workflows',
  unsavedOption: 'Current Draft (Unsaved)',
  newBtn: 'New',
  saveBtn: 'Save',
  duplicateBtn: 'Duplicate',
  deleteBtn: 'Delete',
  exportJsonBtn: 'Export .json',
  importJsonBtn: 'Import .json',
  nameLabel: 'Workflow Name',
  namePlaceholder: 'My custom pipeline',
  domainLabel: 'Pipeline Domain',
  domainImage: 'Image',
  domainText: 'Text & Data',
  stepsHeading: 'Step Chain',
  noStepsHint: 'Add at least 1 step below to execute this pipeline.',
  addStepLabel: 'Add Step',
  addStepBtn: 'Add Step',
  enableStepAria: 'Enable step',
  moveUpAria: 'Move step up',
  moveDownAria: 'Move step down',
  removeStepAria: 'Remove step',
  openSingleTool: 'Open tool',
  runPipeline: 'Run Pipeline',
  running: 'Running…',
  chooseImage: 'Choose Image File',
  trySample: 'Try Sample (2200px PNG)',
  generatingSample: 'Generating 2200px PNG…',
  allowAnimated: 'Extract first frame as static image (allow animated GIF / WebP / APNG)',
  dropHint: 'Drop an image here or click to execute your custom image pipeline locally',
  dropSubhint: '100% Canvas 2D in memory · 0 bytes uploaded',
  readyPrefix: 'Ready',
  downloadBtn: 'Download',
  previewAlt: 'Custom pipeline output preview',
  uploadTextFile: 'Upload File',
  loadTextSample: 'Load Text Sample',
  loadJsonSample: 'Load JSON Sample',
  inputLabel: 'Input',
  outputLabel: 'Pipeline Output',
  copyLabel: 'Copy',
  maxWidth: 'Max Width (px)',
  rotate: 'Rotate',
  flipH: 'Flip Horizontal',
  flipV: 'Flip Vertical',
  filterPreset: 'Filter',
  strength: 'Strength',
  watermarkText: 'Watermark Text',
  opacity: 'Opacity',
  position: 'Position',
  posBottomRight: 'Bottom Right',
  posCenter: 'Center',
  posTile: 'Tiled Diagonal',
  exifNote: 'Re-renders clean RGBA pixel buffer, removing camera EXIF, GPS, and embedded tags.',
  outputFormat: 'Format',
  quality: 'Quality',
  pngLosslessNote: 'Lossless PNG output',
  stripHtmlNote: 'Removes HTML tags, scripts, styles, comments, and decodes common entities.',
  removeEmptyLines: 'Remove empty lines',
  findText: 'Find',
  replaceText: 'Replace with',
  useRegex: 'Use RegExp',
  caseSensitive: 'Case sensitive',
  caseMode: 'Transform',
  caseLower: 'lowercase',
  caseUpper: 'UPPERCASE',
  caseTitle: 'Title Case',
  caseTrim: 'Trim lines & edges',
  caseInsensitive: 'Ignore case when deduplicating',
  sortDirection: 'Order',
  sortAsc: 'A -> Z (Ascending)',
  sortDesc: 'Z -> A (Descending)',
  sortReverse: 'Reverse line order',
  prefix: 'Line Prefix',
  suffix: 'Line Suffix',
  codecMode: 'Direction',
  encodeOpt: 'Encode',
  decodeOpt: 'Decode',
  jsonMode: 'Format Mode',
  prettyOpt: 'Pretty Print',
  minifyOpt: 'Minify',
  indent: 'Indent',
  sortKeysNote: 'Recursively sorts all nested object keys A-Z for deterministic diffs.',
  convertTarget: 'Target Format',
  sha256Note: 'Computes UTF-8 SHA-256 hex digest using local Web Crypto.',
  filterGrayscale: 'Grayscale',
  filterSepia: 'Sepia',
  filterInvert: 'Invert',
  filterContrast: 'Contrast Boost',
  toastSaved: 'Saved workflow locally',
  toastDeleted: 'Deleted saved workflow',
  toastImported: 'Imported workflow',
  importError: 'Invalid custom pipeline JSON file.',
  quickTemplatesHeading: 'Quick Workflow Templates',
  quickTemplatesSubheading: 'Load a ready-to-run workflow in 1 click (text & data chains execute immediately).',
  useTemplateBtn: 'Use Template',
  aspectRatio: 'Aspect Ratio',
  ratioSquare: '1:1 (Square)',
  ratioWidescreen: '16:9 (Widescreen)',
  ratioStandard: '4:3 (Standard)',
  ratioVertical: '9:16 (Vertical)',
  extractTarget: 'Extract',
  extractEmails: 'Emails',
  extractUrls: 'URLs',
  extractPhones: 'Phone Numbers',
  extractNumbers: 'Numbers',
  uniqueOnly: 'Unique only (preserve order)',
  redactEmails: 'Emails',
  redactPhones: 'Phones',
  redactIpv4: 'IPv4',
  redactTokens: 'API / Bearer Tokens',
  redactMask: 'Replacement Mask',
  mdBreaks: 'Convert single line breaks to <br>',
  stepNames: EN_STEP_NAMES,
};

const BUILDER_COPY: Record<LocaleCode, BuilderCopy> = {
  en: EN_BUILDER_COPY,
  zh: {
    heading: '自定义工作流编排器',
    subheading: '自由串联多个本地处理步骤，保存在当前浏览器中，并支持导出或导入 .json 工作流配置。',
    savedLabel: '已保存工作流',
    unsavedOption: '当前草稿（未保存）',
    newBtn: '新建',
    saveBtn: '保存',
    duplicateBtn: '复制',
    deleteBtn: '删除',
    exportJsonBtn: '导出 .json',
    importJsonBtn: '导入 .json',
    nameLabel: '工作流名称',
    namePlaceholder: '我的自定义工作流',
    domainLabel: '处理域',
    domainImage: '图片处理',
    domainText: '文本与数据',
    stepsHeading: '步骤链路',
    noStepsHint: '请至少添加 1 个启用步骤后再运行。',
    addStepLabel: '添加步骤',
    addStepBtn: '添加步骤',
    enableStepAria: '启用此步骤',
    moveUpAria: '上移步骤',
    moveDownAria: '下移步骤',
    removeStepAria: '删除步骤',
    openSingleTool: '打开单工具',
    runPipeline: '运行工作流',
    running: '处理中…',
    chooseImage: '选择图片文件',
    trySample: '试用示例图 (2200px PNG)',
    generatingSample: '正在生成 2200px 示例图…',
    allowAnimated: '提取首帧为静态图（允许动图 GIF / WebP / APNG）',
    dropHint: '拖入图片或点击选择文件，在本地按序执行上方图片步骤',
    dropSubhint: '100% 浏览器 Canvas 2D 本地处理 · 0 字节上传',
    readyPrefix: '已就绪',
    downloadBtn: '下载',
    previewAlt: '自定义工作流输出预览',
    uploadTextFile: '上传文本/JSON',
    loadTextSample: '加载文本示例',
    loadJsonSample: '加载 JSON 示例',
    inputLabel: '原始输入',
    outputLabel: '处理结果',
    copyLabel: '复制',
    maxWidth: '最大宽度 (px)',
    rotate: '旋转角度',
    flipH: '水平翻转',
    flipV: '垂直翻转',
    filterPreset: '滤镜效果',
    strength: '强度',
    watermarkText: '水印文字',
    opacity: '不透明度',
    position: '水印位置',
    posBottomRight: '右下角',
    posCenter: '居中',
    posTile: '斜向平铺',
    exifNote: '重绘纯净 RGBA 像素缓冲，彻底移除相机 EXIF、GPS 与内嵌元数据。',
    outputFormat: '输出格式',
    quality: '压缩质量',
    pngLosslessNote: 'PNG 为无损格式',
    stripHtmlNote: '移除 HTML 标签、脚本、样式与注释，并解码常见 HTML 实体。',
    removeEmptyLines: '移除空行',
    findText: '查找内容',
    replaceText: '替换为',
    useRegex: '使用正则表达式',
    caseSensitive: '区分大小写',
    caseMode: '转换模式',
    caseLower: '全部小写 (lowercase)',
    caseUpper: '全部大写 (UPPERCASE)',
    caseTitle: '首字母大写 (Title Case)',
    caseTrim: '去除首尾空白',
    caseInsensitive: '去重时忽略大小写',
    sortDirection: '排序方式',
    sortAsc: '升序 A -> Z',
    sortDesc: '降序 Z -> A',
    sortReverse: '反转行序',
    prefix: '行前缀',
    suffix: '行后缀',
    codecMode: '处理方向',
    encodeOpt: '编码 (Encode)',
    decodeOpt: '解码 (Decode)',
    jsonMode: '格式化模式',
    prettyOpt: '美化缩进',
    minifyOpt: '压缩单行',
    indent: '缩进空格',
    sortKeysNote: '递归按 A-Z 排序所有嵌套对象键名，便于稳定比对 diff。',
    convertTarget: '目标格式',
    sha256Note: '使用本地 Web Crypto 计算 UTF-8 SHA-256 十六进制摘要。',
    filterGrayscale: '灰度',
    filterSepia: '复古棕褐',
    filterInvert: '反色',
    filterContrast: '对比度增强',
    toastSaved: '已保存工作流到本地',
    toastDeleted: '已删除已保存工作流',
    toastImported: '已导入工作流',
    importError: '自定义工作流 JSON 文件格式无效。',
    quickTemplatesHeading: '常用工作流模板',
    quickTemplatesSubheading: '一键载入常用串联链路，文本与数据模板会立即执行输出结果。',
    useTemplateBtn: '使用模板',
    aspectRatio: '目标比例',
    ratioSquare: '1:1 (正方形)',
    ratioWidescreen: '16:9 (宽屏封面)',
    ratioStandard: '4:3 (标准)',
    ratioVertical: '9:16 (竖屏)',
    extractTarget: '提取目标',
    extractEmails: '邮箱地址',
    extractUrls: '网址链接',
    extractPhones: '电话号码',
    extractNumbers: '数字',
    uniqueOnly: '仅保留唯一项（保持顺序）',
    redactEmails: '邮箱',
    redactPhones: '电话',
    redactIpv4: 'IPv4 地址',
    redactTokens: 'API / Bearer 令牌',
    redactMask: '脱敏替换文本',
    mdBreaks: '将单个换行符转为 <br>',
    stepNames: {
      'img-crop-aspect': '按比例居中裁剪',
      'img-resize': '限制最大宽度缩放',
      'img-rotate-flip': '旋转与翻转',
      'img-filter': '色彩滤镜',
      'img-watermark': '文字水印',
      'img-strip-exif': '抹除 EXIF / GPS 元数据',
      'img-convert': '格式转换与压缩',
      'txt-strip-html': '剥离 HTML 标签与实体',
      'txt-normalize-ws': '空白字符规范化',
      'txt-find-replace': '查找与替换',
      'txt-extract': '提取邮箱 / 网址 / 电话 / 数字',
      'txt-redact': '敏感信息与密钥脱敏',
      'txt-case': '大小写与首尾修剪',
      'txt-dedupe-lines': '按行去重',
      'txt-sort-lines': '行排序 / 反转',
      'txt-prefix-suffix': '添加行前缀 / 后缀',
      'txt-base64': 'Base64 编解码',
      'txt-url-encode': 'URL 编解码',
      'csv-to-json': 'CSV 转 JSON',
      'md-to-html': 'Markdown 转 HTML',
      'json-format': 'JSON 格式化 / 压缩',
      'json-sort-keys': 'JSON 键名递归排序',
      'json-convert': 'JSON 转 YAML / CSV',
      'yaml-to-json': 'YAML 转 JSON',
      'txt-sha256': 'SHA-256 哈希摘要',
    },
  },
  ja: {
    ...EN_BUILDER_COPY,
    heading: 'カスタムワークフロー作成',
    subheading: 'ブラウザ内で複数の処理を自由に連結し、保存や JSON の書き出し・読み込みが行えます。',
    savedLabel: '保存済みワークフロー',
    unsavedOption: '現在の下書き（未保存）',
    newBtn: '新規',
    saveBtn: '保存',
    duplicateBtn: '複製',
    deleteBtn: '削除',
    exportJsonBtn: 'JSON 書き出し',
    importJsonBtn: 'JSON 読み込み',
    nameLabel: 'ワークフロー名',
    namePlaceholder: 'カスタムパイプライン',
    domainLabel: '処理タイプ',
    domainImage: '画像',
    domainText: 'テキスト・データ',
    stepsHeading: 'ステップ構成',
    noStepsHint: '実行するには有効なステップを1つ以上追加してください。',
    addStepLabel: 'ステップを追加',
    addStepBtn: 'ステップ追加',
    openSingleTool: '単体ツール',
    runPipeline: 'パイプライン実行',
    running: '実行中…',
    chooseImage: '画像を選択',
    trySample: 'サンプル試用 (2200px PNG)',
    generatingSample: 'サンプル生成中…',
    allowAnimated: 'アニメーション画像の1フレーム目を静止画として抽出',
    dropHint: '画像をドロップまたはクリックしてローカルで実行',
    dropSubhint: 'ブラウザメモリ内で完結 · 0バイト送信',
    readyPrefix: '完了',
    downloadBtn: 'ダウンロード',
    uploadTextFile: 'ファイル読込',
    loadTextSample: 'テキスト例',
    loadJsonSample: 'JSON 例',
    inputLabel: '入力',
    outputLabel: '出力結果',
    copyLabel: 'コピー',
    maxWidth: '最大幅 (px)',
    rotate: '回転',
    flipH: '左右反転',
    flipV: '上下反転',
    filterPreset: 'フィルター',
    strength: '強さ',
    watermarkText: '透かし文字',
    opacity: '不透明度',
    position: '配置',
    outputFormat: '形式',
    quality: '品質',
    findText: '検索',
    replaceText: '置換後',
    useRegex: '正規表現',
    caseSensitive: '大文字小文字を区別',
    quickTemplatesHeading: 'よく使うワークフローテンプレート',
    quickTemplatesSubheading: 'ワンクリックでテンプレートを読み込み、テキスト処理は即時実行します。',
    useTemplateBtn: 'テンプレートを使う',
    stepNames: {
      'img-crop-aspect': 'アスペクト比で中央切り抜き',
      'img-resize': '最大幅でリサイズ',
      'img-rotate-flip': '回転・反転',
      'img-filter': 'カラーフィルター',
      'img-watermark': 'テキスト透かし',
      'img-strip-exif': 'EXIF / GPS メタデータ削除',
      'img-convert': '形式変換・圧縮',
      'txt-strip-html': 'HTML タグ除去',
      'txt-normalize-ws': '空白の正規化',
      'txt-find-replace': '検索と置換',
      'txt-extract': 'メール / URL / 電話 / 数値を抽出',
      'txt-redact': 'PII・API トークンをマスク',
      'txt-case': '大文字・小文字変換',
      'txt-dedupe-lines': '重複行を削除',
      'txt-sort-lines': '行の並び替え・反転',
      'txt-prefix-suffix': '行頭・行末に文字追加',
      'txt-base64': 'Base64 エンコード / デコード',
      'txt-url-encode': 'URL エンコード / デコード',
      'csv-to-json': 'CSV を JSON に変換',
      'md-to-html': 'Markdown を HTML に変換',
      'json-format': 'JSON 整形 / 圧縮',
      'json-sort-keys': 'JSON キー再帰ソート',
      'json-convert': 'JSON を YAML / CSV に変換',
      'yaml-to-json': 'YAML を JSON に変換',
      'txt-sha256': 'SHA-256 ハッシュ',
    },
  },
  es: {
    ...EN_BUILDER_COPY,
    heading: 'Constructor de Flujos Personalizados',
    subheading: 'Encadena pasos locales en tu navegador, guárdalos localmente y exporta o importa recetas JSON.',
    savedLabel: 'Flujos guardados',
    unsavedOption: 'Borrador actual (sin guardar)',
    newBtn: 'Nuevo',
    saveBtn: 'Guardar',
    duplicateBtn: 'Duplicar',
    deleteBtn: 'Eliminar',
    exportJsonBtn: 'Exportar .json',
    importJsonBtn: 'Importar .json',
    nameLabel: 'Nombre del flujo',
    domainLabel: 'Dominio',
    domainImage: 'Imagen',
    domainText: 'Texto y datos',
    stepsHeading: 'Cadena de pasos',
    addStepLabel: 'Añadir paso',
    addStepBtn: 'Añadir paso',
    openSingleTool: 'Abrir herramienta',
    runPipeline: 'Ejecutar flujo',
    chooseImage: 'Elegir imagen',
    trySample: 'Probar muestra (2200px PNG)',
    downloadBtn: 'Descargar',
    uploadTextFile: 'Subir archivo',
    loadTextSample: 'Ejemplo texto',
    loadJsonSample: 'Ejemplo JSON',
    inputLabel: 'Entrada',
    outputLabel: 'Resultado',
    copyLabel: 'Copiar',
    quickTemplatesHeading: 'Plantillas de flujo rápido',
    quickTemplatesSubheading: 'Carga una cadena lista en 1 clic (las de texto y datos se ejecutan al instante).',
    useTemplateBtn: 'Usar plantilla',
    stepNames: {
      'img-crop-aspect': 'Recortar relación de aspecto',
      'img-resize': 'Redimensionar ancho máximo',
      'img-rotate-flip': 'Rotar y voltear',
      'img-filter': 'Filtro de color',
      'img-watermark': 'Marca de agua de texto',
      'img-strip-exif': 'Eliminar metadatos EXIF/GPS',
      'img-convert': 'Convertir y comprimir salida',
      'txt-strip-html': 'Eliminar etiquetas HTML',
      'txt-normalize-ws': 'Normalizar espacios',
      'txt-find-replace': 'Buscar y reemplazar',
      'txt-extract': 'Extraer correos / URLs / teléfonos / números',
      'txt-redact': 'Censurar PII y tokens API',
      'txt-case': 'Mayúsculas / minúsculas / trim',
      'txt-dedupe-lines': 'Eliminar líneas duplicadas',
      'txt-sort-lines': 'Ordenar / invertir líneas',
      'txt-prefix-suffix': 'Prefijo / sufijo por línea',
      'txt-base64': 'Base64 codificar / decodificar',
      'txt-url-encode': 'URL codificar / decodificar',
      'csv-to-json': 'Convertir CSV a JSON',
      'md-to-html': 'Convertir Markdown a HTML',
      'json-format': 'Formatear / minificar JSON',
      'json-sort-keys': 'Ordenar claves JSON',
      'json-convert': 'Convertir JSON a YAML / CSV',
      'yaml-to-json': 'Convertir YAML a JSON',
      'txt-sha256': 'Resumen SHA-256',
    },
  },
  fr: {
    ...EN_BUILDER_COPY,
    heading: 'Éditeur de pipeline personnalisé',
    subheading: 'Enchaînez des étapes locales dans votre navigateur, enregistrez-les et exportez vos recettes JSON.',
    savedLabel: 'Pipelines enregistrés',
    unsavedOption: 'Brouillon actuel (non enregistré)',
    newBtn: 'Nouveau',
    saveBtn: 'Enregistrer',
    duplicateBtn: 'Dupliquer',
    deleteBtn: 'Supprimer',
    exportJsonBtn: 'Exporter .json',
    importJsonBtn: 'Importer .json',
    nameLabel: 'Nom du pipeline',
    domainLabel: 'Domaine',
    domainImage: 'Image',
    domainText: 'Texte & données',
    stepsHeading: 'Chaîne d’étapes',
    addStepLabel: 'Ajouter une étape',
    addStepBtn: 'Ajouter',
    openSingleTool: 'Ouvrir l’outil',
    runPipeline: 'Exécuter',
    chooseImage: 'Choisir une image',
    trySample: 'Essayer l’exemple (2200px PNG)',
    downloadBtn: 'Télécharger',
    uploadTextFile: 'Charger un fichier',
    loadTextSample: 'Exemple texte',
    loadJsonSample: 'Exemple JSON',
    inputLabel: 'Entrée',
    outputLabel: 'Sortie',
    copyLabel: 'Copier',
    quickTemplatesHeading: 'Modèles de workflows rapides',
    quickTemplatesSubheading: 'Chargez une chaîne prête en 1 clic (les flux texte s’exécutent immédiatement).',
    useTemplateBtn: 'Utiliser',
    stepNames: {
      'img-crop-aspect': 'Recadrer au ratio',
      'img-resize': 'Redimensionner (largeur max)',
      'img-rotate-flip': 'Pivoter & retourner',
      'img-filter': 'Filtre couleur',
      'img-watermark': 'Filigrane texte',
      'img-strip-exif': 'Supprimer métadonnées EXIF/GPS',
      'img-convert': 'Convertir & compresser',
      'txt-strip-html': 'Supprimer balises HTML',
      'txt-normalize-ws': 'Normaliser les espaces',
      'txt-find-replace': 'Rechercher & remplacer',
      'txt-extract': 'Extraire e-mails / URL / tél / nombres',
      'txt-redact': 'Masquer PII et jetons API',
      'txt-case': 'Casse & suppression espaces',
      'txt-dedupe-lines': 'Supprimer lignes en double',
      'txt-sort-lines': 'Trier / inverser les lignes',
      'txt-prefix-suffix': 'Préfixe / suffixe de ligne',
      'txt-base64': 'Base64 encoder / décoder',
      'txt-url-encode': 'URL encoder / décoder',
      'csv-to-json': 'Convertir CSV vers JSON',
      'md-to-html': 'Convertir Markdown vers HTML',
      'json-format': 'Formater / minifier JSON',
      'json-sort-keys': 'Trier clés JSON',
      'json-convert': 'Convertir JSON vers YAML / CSV',
      'yaml-to-json': 'Convertir YAML vers JSON',
      'txt-sha256': 'Empreinte SHA-256',
    },
  },
  de: {
    ...EN_BUILDER_COPY,
    heading: 'Eigene Workflow-Pipeline',
    subheading: 'Beliebige Browser-Schritte verketten, lokal speichern und als JSON exportieren oder importieren.',
    savedLabel: 'Gespeicherte Workflows',
    unsavedOption: 'Aktueller Entwurf (ungespeichert)',
    newBtn: 'Neu',
    saveBtn: 'Speichern',
    duplicateBtn: 'Duplizieren',
    deleteBtn: 'Löschen',
    exportJsonBtn: 'Export .json',
    importJsonBtn: 'Import .json',
    nameLabel: 'Workflow-Name',
    domainLabel: 'Bereich',
    domainImage: 'Bild',
    domainText: 'Text & Daten',
    stepsHeading: 'Schrittkette',
    addStepLabel: 'Schritt hinzufügen',
    addStepBtn: 'Hinzufügen',
    openSingleTool: 'Einzeltool',
    runPipeline: 'Pipeline starten',
    chooseImage: 'Bild wählen',
    trySample: 'Beispiel laden (2200px PNG)',
    downloadBtn: 'Herunterladen',
    uploadTextFile: 'Datei laden',
    loadTextSample: 'Textbeispiel',
    loadJsonSample: 'JSON-Beispiel',
    inputLabel: 'Eingabe',
    outputLabel: 'Ausgabe',
    copyLabel: 'Kopieren',
    quickTemplatesHeading: 'Schnell-Vorlagen',
    quickTemplatesSubheading: 'Fertigen Workflow mit 1 Klick laden (Text- & Datenketten laufen sofort).',
    useTemplateBtn: 'Vorlage nutzen',
    stepNames: {
      'img-crop-aspect': 'Seitenverhältnis zuschneiden',
      'img-resize': 'Maximale Breite skalieren',
      'img-rotate-flip': 'Drehen & Spiegeln',
      'img-filter': 'Farbfilter',
      'img-watermark': 'Text-Wasserzeichen',
      'img-strip-exif': 'EXIF / GPS entfernen',
      'img-convert': 'Konvertieren & Komprimieren',
      'txt-strip-html': 'HTML-Tags entfernen',
      'txt-normalize-ws': 'Leerzeichen normalisieren',
      'txt-find-replace': 'Suchen & Ersetzen',
      'txt-extract': 'E-Mails / URLs / Telefon / Zahlen extrahieren',
      'txt-redact': 'PII & API-Tokens schwärzen',
      'txt-case': 'Groß-/Kleinschreibung & Trim',
      'txt-dedupe-lines': 'Doppelte Zeilen entfernen',
      'txt-sort-lines': 'Zeilen sortieren / umkehren',
      'txt-prefix-suffix': 'Zeilen-Präfix / -Suffix',
      'txt-base64': 'Base64 kodieren / dekodieren',
      'txt-url-encode': 'URL kodieren / dekodieren',
      'csv-to-json': 'CSV nach JSON konvertieren',
      'md-to-html': 'Markdown nach HTML rendern',
      'json-format': 'JSON formatieren / minimieren',
      'json-sort-keys': 'JSON-Schlüssel sortieren',
      'json-convert': 'JSON nach YAML / CSV',
      'yaml-to-json': 'YAML nach JSON',
      'txt-sha256': 'SHA-256 Prüfsumme',
    },
  },
  hi: {
    ...EN_BUILDER_COPY,
    heading: 'कस्टम वर्कफ़्लो बिल्डर',
    subheading: 'ब्राउज़र में लोकल चरणों को जोड़ें, उन्हें सहेजें और JSON के रूप में एक्सपोर्ट या इम्पोर्ट करें।',
    savedLabel: 'सहेजे गए वर्कफ़्लो',
    unsavedOption: 'वर्तमान ड्राफ्ट (असहेजा)',
    newBtn: 'नया',
    saveBtn: 'सहेजें',
    duplicateBtn: 'डुप्लिकेट',
    deleteBtn: 'हटाएं',
    exportJsonBtn: '.json एक्सपोर्ट',
    importJsonBtn: '.json इम्पोर्ट',
    nameLabel: 'वर्कफ़्लो नाम',
    domainLabel: 'डोमेन',
    domainImage: 'इमेज',
    domainText: 'टेक्स्ट और डेटा',
    stepsHeading: 'चरण श्रृंखला',
    addStepLabel: 'चरण जोड़ें',
    addStepBtn: 'जोड़ें',
    openSingleTool: 'टूल खोलें',
    runPipeline: 'पाइपलाइन चलाएं',
    chooseImage: 'इमेज चुनें',
    trySample: 'सैंपल आज़माएं (2200px PNG)',
    downloadBtn: 'डाउनलोड',
    uploadTextFile: 'फ़ाइल अपलोड',
    loadTextSample: 'टेक्स्ट सैंपल',
    loadJsonSample: 'JSON सैंपल',
    inputLabel: 'इनपुट',
    outputLabel: 'आउटपुट',
    copyLabel: 'कॉपी',
    quickTemplatesHeading: 'त्वरित वर्कफ़्लो टेम्पलेट्स',
    quickTemplatesSubheading: 'एक क्लिक में तैयार वर्कफ़्लो लोड करें (टेक्स्ट और डेटा तुरंत चलते हैं)।',
    useTemplateBtn: 'टेम्पलेट उपयोग करें',
    stepNames: {
      'img-crop-aspect': 'अनुपात के अनुसार क्रॉप',
      'img-resize': 'अधिकतम चौड़ाई रीसाइज़',
      'img-rotate-flip': 'रोटेट और फ़्लिप',
      'img-filter': 'रंग फ़िल्टर',
      'img-watermark': 'टेक्स्ट वॉटरमार्क',
      'img-strip-exif': 'EXIF / GPS मेटाडेटा हटाएं',
      'img-convert': 'आउटपुट फ़ॉर्मैट और कंप्रेस',
      'txt-strip-html': 'HTML टैग हटाएं',
      'txt-normalize-ws': 'व्हाइटस्पेस सामान्य करें',
      'txt-find-replace': 'खोजें और बदलें',
      'txt-extract': 'ईमेल / URL / फ़ोन / संख्या निकालें',
      'txt-redact': 'PII और API टोकन छिपाएं',
      'txt-case': 'केस और ट्रिम बदलें',
      'txt-dedupe-lines': 'डुप्लिकेट पंक्तियाँ हटाएं',
      'txt-sort-lines': 'पंक्तियाँ क्रमबद्ध / उलटें',
      'txt-prefix-suffix': 'पंक्ति उपसर्ग / प्रत्यय जोड़ें',
      'txt-base64': 'Base64 एन्कोड / डिकोड',
      'txt-url-encode': 'URL एन्कोड / डिकोड',
      'csv-to-json': 'CSV को JSON में बदलें',
      'md-to-html': 'Markdown को HTML में बदलें',
      'json-format': 'JSON फ़ॉर्मैट / मिनिफ़ाई',
      'json-sort-keys': 'JSON कुंजियाँ सॉर्ट करें',
      'json-convert': 'JSON को YAML / CSV में बदलें',
      'yaml-to-json': 'YAML को JSON में बदलें',
      'txt-sha256': 'SHA-256 डाइजेस्ट',
    },
  },
  ar: {
    ...EN_BUILDER_COPY,
    heading: 'منشئ مسارات العمل المخصصة',
    subheading: 'اربط خطوات المعالجة المحلية بالمتصفح واحفظها محلياً أو صدّرها واستوردها كملف JSON.',
    savedLabel: 'المسارات المحفوظة',
    unsavedOption: 'مسودة حالية (غير محفوظة)',
    newBtn: 'جديد',
    saveBtn: 'حفظ',
    duplicateBtn: 'تكرار',
    deleteBtn: 'حذف',
    exportJsonBtn: 'تصدير .json',
    importJsonBtn: 'استيراد .json',
    nameLabel: 'اسم المسار',
    domainLabel: 'النطاق',
    domainImage: 'الصور',
    domainText: 'النصوص والبيانات',
    stepsHeading: 'سلسلة الخطوات',
    addStepLabel: 'إضافة خطوة',
    addStepBtn: 'إضافة',
    openSingleTool: 'فتح الأداة',
    runPipeline: 'تشغيل المسار',
    chooseImage: 'اختر صورة',
    trySample: 'جرّب صورة تجريبية (2200px)',
    downloadBtn: 'تنزيل',
    uploadTextFile: 'رفع ملف',
    loadTextSample: 'مثال نصي',
    loadJsonSample: 'مثال JSON',
    inputLabel: 'الإدخال',
    outputLabel: 'النتيجة',
    copyLabel: 'نسخ',
    quickTemplatesHeading: 'قوالب مسارات عمل سريعة',
    quickTemplatesSubheading: 'حمّل قالباً جاهزاً بنقرة واحدة (تُنفَّذ مسارات النصوص والبيانات فوراً).',
    useTemplateBtn: 'استخدام القالب',
    stepNames: {
      'img-crop-aspect': 'قص حسب نسبة العرض',
      'img-resize': 'تغيير العرض الأقصى',
      'img-rotate-flip': 'تدوير وقلب',
      'img-filter': 'مرشح الألوان',
      'img-watermark': 'علامة مائية نصية',
      'img-strip-exif': 'إزالة بيانات EXIF و GPS',
      'img-convert': 'تحويل وضغط المخرجات',
      'txt-strip-html': 'إزالة وسوم HTML',
      'txt-normalize-ws': 'توحيد المسافات',
      'txt-find-replace': 'بحث واستبدال',
      'txt-extract': 'استخراج البريد / الروابط / الهواتف / الأرقام',
      'txt-redact': 'إخفاء البيانات الشخصية ومفاتيح API',
      'txt-case': 'تحويل حالة الأحرف',
      'txt-dedupe-lines': 'إزالة الأسطر المكررة',
      'txt-sort-lines': 'فرز / عكس الأسطر',
      'txt-prefix-suffix': 'بادئة ولاحقة الأسطر',
      'txt-base64': 'ترميز / فك Base64',
      'txt-url-encode': 'ترميز / فك URL',
      'csv-to-json': 'تحويل CSV إلى JSON',
      'md-to-html': 'تحويل Markdown إلى HTML',
      'json-format': 'تنسيق / ضغط JSON',
      'json-sort-keys': 'فرز مفاتيح JSON',
      'json-convert': 'تحويل JSON إلى YAML / CSV',
      'yaml-to-json': 'تحويل YAML إلى JSON',
      'txt-sha256': 'تجزئة SHA-256',
    },
  },
  he: {
    ...EN_BUILDER_COPY,
    heading: 'בונה תהליכי עבודה מותאמים',
    subheading: 'שרשרו שלבים מקומיים בדפדפן, שמרו אותם מקומית וייצאו או ייבאו קובצי JSON.',
    savedLabel: 'תהליכים שמורים',
    unsavedOption: 'טיוטה נוכחית (לא שמורה)',
    newBtn: 'חדש',
    saveBtn: 'שמירה',
    duplicateBtn: 'שכפול',
    deleteBtn: 'מחיקה',
    exportJsonBtn: 'ייצוא .json',
    importJsonBtn: 'ייבוא .json',
    nameLabel: 'שם התהליך',
    domainLabel: 'תחום',
    domainImage: 'תמונות',
    domainText: 'טקסט ונתונים',
    stepsHeading: 'שרשרת שלבים',
    addStepLabel: 'הוספת שלב',
    addStepBtn: 'הוסף',
    openSingleTool: 'פתיחת כלי',
    runPipeline: 'הרצת תהליך',
    chooseImage: 'בחירת תמונה',
    trySample: 'טעינת דוגמה (2200px PNG)',
    downloadBtn: 'הורדה',
    uploadTextFile: 'העלאת קובץ',
    loadTextSample: 'דוגמת טקסט',
    loadJsonSample: 'דוגמת JSON',
    inputLabel: 'קלט',
    outputLabel: 'פלט',
    copyLabel: 'העתקה',
    quickTemplatesHeading: 'תבניות תהליכים מהירות',
    quickTemplatesSubheading: 'טענו תבנית מוכנה בלחיצה אחת (תהליכי טקסט ונתונים מורצים מיידית).',
    useTemplateBtn: 'טען תבנית',
    stepNames: {
      'img-crop-aspect': 'חיתוך לפי יחס גובה-רוחב',
      'img-resize': 'שינוי רוחב מרבי',
      'img-rotate-flip': 'סיבוב והיפוך',
      'img-filter': 'מסנן צבע',
      'img-watermark': 'סימן מים טקסטואלי',
      'img-strip-exif': 'הסרת מטא־דאטה EXIF/GPS',
      'img-convert': 'המרה ודחיסת פלט',
      'txt-strip-html': 'הסרת תגיות HTML',
      'txt-normalize-ws': 'נרמול רווחים',
      'txt-find-replace': 'חיפוש והחלפה',
      'txt-extract': 'חילוץ מיילים / קישורים / טלפונים / מספרים',
      'txt-redact': 'השחרת מידע רגיש וטוקנים',
      'txt-case': 'המרת אותיות וחיתוך',
      'txt-dedupe-lines': 'הסרת שורות כפולות',
      'txt-sort-lines': 'מיון / היפוך שורות',
      'txt-prefix-suffix': 'קידומת וסיומת לשורות',
      'txt-base64': 'קידוד / פענוח Base64',
      'txt-url-encode': 'קידוד / פענוח URL',
      'csv-to-json': 'המרת CSV ל־JSON',
      'md-to-html': 'המרת Markdown ל־HTML',
      'json-format': 'עיצוב / כיווץ JSON',
      'json-sort-keys': 'מיון מפתחות JSON',
      'json-convert': 'המרת JSON ל־YAML / CSV',
      'yaml-to-json': 'המרת YAML ל־JSON',
      'txt-sha256': 'גיבוב SHA-256',
    },
  },
  tr: {
    ...EN_BUILDER_COPY,
    heading: 'Özel İş Akışı Oluşturucu',
    subheading: 'Tarayıcı içi adımları zincirleyin, yerel olarak kaydedin ve JSON tarifleri dışa veya içe aktarın.',
    savedLabel: 'Kayıtlı İş Akışları',
    unsavedOption: 'Geçerli Taslak (Kaydedilmedi)',
    newBtn: 'Yeni',
    saveBtn: 'Kaydet',
    duplicateBtn: 'Çoğalt',
    deleteBtn: 'Sil',
    exportJsonBtn: '.json Dışa Aktar',
    importJsonBtn: '.json İçe Aktar',
    nameLabel: 'İş Akışı Adı',
    domainLabel: 'Alan',
    domainImage: 'Görsel',
    domainText: 'Metin ve Veri',
    stepsHeading: 'Adım Zinciri',
    addStepLabel: 'Adım Ekle',
    addStepBtn: 'Ekle',
    openSingleTool: 'Aracı aç',
    runPipeline: 'Akışı Çalıştır',
    chooseImage: 'Görsel Seç',
    trySample: 'Örnek Dene (2200px PNG)',
    downloadBtn: 'İndir',
    uploadTextFile: 'Dosya Yükle',
    loadTextSample: 'Metin Örneği',
    loadJsonSample: 'JSON Örneği',
    inputLabel: 'Girdi',
    outputLabel: 'Çıktı',
    copyLabel: 'Kopyala',
    quickTemplatesHeading: 'Hızlı İş Akışı Şablonları',
    quickTemplatesSubheading: 'Tek tıkla hazır akış yükleyin (metin ve veri zincirleri anında çalışır).',
    useTemplateBtn: 'Şablonu Kullan',
    stepNames: {
      'img-crop-aspect': 'En-Boy Oranına Kırp',
      'img-resize': 'Maksimum Genişliği Yeniden Boyutlandır',
      'img-rotate-flip': 'Döndür ve Çevir',
      'img-filter': 'Renk Filtresi',
      'img-watermark': 'Metin Filigranı',
      'img-strip-exif': 'EXIF / GPS Verisini Sil',
      'img-convert': 'Dönüştür ve Sıkıştır',
      'txt-strip-html': 'HTML Etiketlerini Temizle',
      'txt-normalize-ws': 'Boşlukları Normalleştir',
      'txt-find-replace': 'Bul ve Değiştir',
      'txt-extract': 'E-posta / URL / Telefon / Sayı Çıkar',
      'txt-redact': 'PII ve API Anahtarlarını Maskele',
      'txt-case': 'Büyük/Küçük Harf ve Kırpma',
      'txt-dedupe-lines': 'Yinelenen Satırları Sil',
      'txt-sort-lines': 'Satırları Sırala / Ters Çevir',
      'txt-prefix-suffix': 'Satır Ön Eki / Son Eki',
      'txt-base64': 'Base64 Kodla / Çöz',
      'txt-url-encode': 'URL Kodla / Çöz',
      'csv-to-json': 'CSV -> JSON Dönüştür',
      'md-to-html': 'Markdown -> HTML Dönüştür',
      'json-format': 'JSON Biçimlendir / Küçült',
      'json-sort-keys': 'JSON Anahtarlarını Sırala',
      'json-convert': 'JSON -> YAML / CSV Dönüştür',
      'yaml-to-json': 'YAML -> JSON Dönüştür',
      'txt-sha256': 'SHA-256 Özeti',
    },
  },
  pt: {
    ...EN_BUILDER_COPY,
    heading: 'Construtor de Fluxo Personalizado',
    subheading: 'Encadeie etapas locais no navegador, salve fluxos localmente e exporte ou importe receitas JSON.',
    savedLabel: 'Fluxos salvos',
    unsavedOption: 'Rascunho atual (não salvo)',
    newBtn: 'Novo',
    saveBtn: 'Salvar',
    duplicateBtn: 'Duplicar',
    deleteBtn: 'Excluir',
    exportJsonBtn: 'Exportar .json',
    importJsonBtn: 'Importar .json',
    nameLabel: 'Nome do fluxo',
    domainLabel: 'Domínio',
    domainImage: 'Imagem',
    domainText: 'Texto e Dados',
    stepsHeading: 'Cadeia de etapas',
    addStepLabel: 'Adicionar etapa',
    addStepBtn: 'Adicionar',
    openSingleTool: 'Abrir ferramenta',
    runPipeline: 'Executar fluxo',
    chooseImage: 'Escolher imagem',
    trySample: 'Testar exemplo (2200px PNG)',
    downloadBtn: 'Baixar',
    uploadTextFile: 'Carregar arquivo',
    loadTextSample: 'Exemplo de texto',
    loadJsonSample: 'Exemplo JSON',
    inputLabel: 'Entrada',
    outputLabel: 'Saída',
    copyLabel: 'Copiar',
    quickTemplatesHeading: 'Modelos de Fluxo Rápido',
    quickTemplatesSubheading: 'Carregue um fluxo pronto em 1 clique (fluxos de texto executam na hora).',
    useTemplateBtn: 'Usar modelo',
    stepNames: {
      'img-crop-aspect': 'Recortar proporção',
      'img-resize': 'Redimensionar largura máxima',
      'img-rotate-flip': 'Girar e inverter',
      'img-filter': 'Filtro de cor',
      'img-watermark': 'Marca d’água de texto',
      'img-strip-exif': 'Remover metadados EXIF/GPS',
      'img-convert': 'Converter e comprimir',
      'txt-strip-html': 'Remover tags HTML',
      'txt-normalize-ws': 'Normalizar espaços',
      'txt-find-replace': 'Localizar e substituir',
      'txt-extract': 'Extrair e-mails / URLs / telefones / números',
      'txt-redact': 'Mascarar PII e tokens de API',
      'txt-case': 'Maiúsculas / minúsculas / trim',
      'txt-dedupe-lines': 'Remover linhas duplicadas',
      'txt-sort-lines': 'Ordenar / inverter linhas',
      'txt-prefix-suffix': 'Prefixo / sufixo de linha',
      'txt-base64': 'Codificar / decodificar Base64',
      'txt-url-encode': 'Codificar / decodificar URL',
      'csv-to-json': 'Converter CSV para JSON',
      'md-to-html': 'Converter Markdown para HTML',
      'json-format': 'Formatar / minificar JSON',
      'json-sort-keys': 'Ordenar chaves JSON',
      'json-convert': 'Converter JSON para YAML / CSV',
      'yaml-to-json': 'Converter YAML para JSON',
      'txt-sha256': 'Resumo SHA-256',
    },
  },
  ko: {
    ...EN_BUILDER_COPY,
    heading: '사용자 정의 워크플로우 빌더',
    subheading: '브라우저 내 로컬 단계를 자유롭게 연결하고 저장하며 JSON으로 내보내거나 가져올 수 있습니다.',
    savedLabel: '저장된 워크플로우',
    unsavedOption: '현재 초안 (저장 안 됨)',
    newBtn: '새로 만들기',
    saveBtn: '저장',
    duplicateBtn: '복제',
    deleteBtn: '삭제',
    exportJsonBtn: '.json 내보내기',
    importJsonBtn: '.json 가져오기',
    nameLabel: '워크플로우 이름',
    domainLabel: '처리 영역',
    domainImage: '이미지',
    domainText: '텍스트 및 데이터',
    stepsHeading: '단계 체인',
    addStepLabel: '단계 추가',
    addStepBtn: '추가',
    openSingleTool: '도구 열기',
    runPipeline: '파이프라인 실행',
    chooseImage: '이미지 선택',
    trySample: '샘플 테스트 (2200px PNG)',
    downloadBtn: '다운로드',
    uploadTextFile: '파일 불러오기',
    loadTextSample: '텍스트 샘플',
    loadJsonSample: 'JSON 샘플',
    inputLabel: '입력',
    outputLabel: '출력 결과',
    copyLabel: '복사',
    quickTemplatesHeading: '빠른 워크플로우 템플릿',
    quickTemplatesSubheading: '클릭 한 번으로 준비된 체인을 불러오고 텍스트 흐름은 즉시 실행됩니다.',
    useTemplateBtn: '템플릿 사용',
    stepNames: {
      'img-crop-aspect': '비율로 중앙 자르기',
      'img-resize': '최대 너비 크기 조정',
      'img-rotate-flip': '회전 및 뒤집기',
      'img-filter': '색상 필터',
      'img-watermark': '텍스트 워터마크',
      'img-strip-exif': 'EXIF / GPS 메타데이터 제거',
      'img-convert': '변환 및 압축 출력',
      'txt-strip-html': 'HTML 태그 제거',
      'txt-normalize-ws': '공백 정규화',
      'txt-find-replace': '찾기 및 바꾸기',
      'txt-extract': '이메일 / URL / 전화번호 / 숫자 추출',
      'txt-redact': 'PII 및 API 토큰 마스킹',
      'txt-case': '대소문자 및 공백 정리',
      'txt-dedupe-lines': '중복 줄 제거',
      'txt-sort-lines': '줄 정렬 / 역순',
      'txt-prefix-suffix': '줄 접두사 / 접미사 추가',
      'txt-base64': 'Base64 인코딩 / 디코딩',
      'txt-url-encode': 'URL 인코딩 / 디코딩',
      'csv-to-json': 'CSV를 JSON으로 변환',
      'md-to-html': 'Markdown을 HTML로 변환',
      'json-format': 'JSON 정렬 / 축소',
      'json-sort-keys': 'JSON 키 재귀 정렬',
      'json-convert': 'JSON을 YAML / CSV로 변환',
      'yaml-to-json': 'YAML을 JSON으로 변환',
      'txt-sha256': 'SHA-256 해시',
    },
  },
};

export interface CustomPipelineBuilderProps {
  locale: LocaleCode;
  externalFork?: { definition: CustomPipelineDefinition; nonce: number } | null;
  externalTemplate?: { id: WorkflowTemplateId; nonce: number } | null;
  onTemplateApplied?: (id: WorkflowTemplateId) => void;
}

export const CustomPipelineBuilder: React.FC<CustomPipelineBuilderProps> = ({
  locale,
  externalFork,
  externalTemplate,
  onTemplateApplied,
}) => {
  const { showToast } = useApp();
  const copy = BUILDER_COPY[locale] ?? EN_BUILDER_COPY;
  const categoryLabels =
    WORKFLOW_TEMPLATE_CATEGORY_LABELS[locale] ?? WORKFLOW_TEMPLATE_CATEGORY_LABELS.en;

  const [savedList, setSavedList] = useState<CustomPipelineDefinition[]>(() =>
    loadSavedCustomPipelines()
  );
  const [pipeline, setPipeline] = useState<CustomPipelineDefinition>(() => {
    const starter = createStarterCustomPipeline('text');
    return locale === 'en' ? starter : { ...starter, name: copy.namePlaceholder };
  });
  const [selectedAddType, setSelectedAddType] = useState<CustomPipelineStepType>('txt-case');
  const [templateCategory, setTemplateCategory] = useState<TemplateCategoryFilter>('all');
  const [activeTemplateId, setActiveTemplateId] = useState<WorkflowTemplateId | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  // Text domain workspace state
  const [textInput, setTextInput] = useState<string>(DEFAULT_TEXT_SAMPLE);
  const [textResult, setTextResult] = useState<CustomTextRunResult | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const textUploadRef = useRef<HTMLInputElement>(null);
  const textRunSeqRef = useRef<number>(0);
  const lastExternalTemplateNonceRef = useRef<number | null>(null);

  // Image domain workspace state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [allowAnimatedFirstFrame, setAllowAnimatedFirstFrame] = useState<boolean>(false);
  const [imageDragging, setImageDragging] = useState<boolean>(false);
  const [sampleGenerating, setSampleGenerating] = useState<boolean>(false);
  const [imageResult, setImageResult] = useState<ImagePipelineResult | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const importJsonRef = useRef<HTMLInputElement>(null);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImagePreviewUrl(null);
  }, []);

  const clearOutputs = useCallback(() => {
    setTextResult(null);
    setTextError(null);
    setImageResult(null);
    setImageError(null);
    revokePreviewUrl();
  }, [revokePreviewUrl]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  // Sync default add-step selector whenever domain changes
  useEffect(() => {
    const compatible = getCatalogForDomain(pipeline.domain);
    if (!compatible.some((entry) => entry.type === selectedAddType) && compatible[0]) {
      setSelectedAddType(compatible[0].type);
    }
  }, [pipeline.domain, selectedAddType]);

  // Apply forked preset when requested from PipelinesPage
  useEffect(() => {
    if (!externalFork) return;
    const def = externalFork.definition;
    setPipeline(def);
    setActiveTemplateId(null);
    clearOutputs();
    if (def.domain === 'text') {
      const hasJsonStep = def.steps.some(
        (s) => s.type === 'json-format' || s.type === 'json-sort-keys' || s.type === 'json-convert'
      );
      setTextInput(hasJsonStep ? DEFAULT_JSON_SAMPLE : DEFAULT_TEXT_SAMPLE);
    }
  }, [clearOutputs, externalFork]);

  const applyTemplate = useCallback(
    (templateId: WorkflowTemplateId, notifyParent = false) => {
      const tpl = getWorkflowTemplate(templateId);
      const tplCopy = getLocalizedTemplateCopy(locale, templateId);
      const def = createCustomFromTemplate(templateId, tplCopy.title);
      setPipeline(def);
      setActiveTemplateId(templateId);
      setTextError(null);
      setImageResult(null);
      setImageError(null);
      revokePreviewUrl();

      if (def.domain === 'text') {
        const nextInput = tpl.sampleInput ?? DEFAULT_TEXT_SAMPLE;
        setTextInput(nextInput);
        const textSteps = def.steps.filter(
          (s): s is TextStep => getCatalogEntry(s.type).domain === 'text'
        );
        const seq = ++textRunSeqRef.current;
        setIsRunning(true);
        void runCustomTextPipeline(nextInput, textSteps)
          .then((res) => {
            if (seq !== textRunSeqRef.current) return;
            setTextResult(res);
            setTextError(null);
          })
          .catch((err) => {
            if (seq !== textRunSeqRef.current) return;
            setTextResult(null);
            setTextError(err instanceof Error ? err.message : String(err));
          })
          .finally(() => {
            if (seq === textRunSeqRef.current) {
              setIsRunning(false);
            }
          });
      } else {
        setTextResult(null);
      }

      if (notifyParent) {
        onTemplateApplied?.(templateId);
      }
    },
    [locale, onTemplateApplied, revokePreviewUrl]
  );

  // Apply external template from URL query or PipelinesPage gallery
  useEffect(() => {
    if (!externalTemplate) return;
    if (lastExternalTemplateNonceRef.current === externalTemplate.nonce) return;
    lastExternalTemplateNonceRef.current = externalTemplate.nonce;
    applyTemplate(externalTemplate.id, false);
  }, [applyTemplate, externalTemplate]);

  const isSavedId = savedList.some((item) => item.id === pipeline.id);

  const handleSelectSaved = (id: string) => {
    if (!id) return;
    const found = savedList.find((item) => item.id === id);
    if (!found) return;
    setPipeline(found);
    setActiveTemplateId(null);
    clearOutputs();
  };

  const handleDomainSwitch = (nextDomain: PipelineDomain) => {
    if (nextDomain === pipeline.domain) return;
    const starter = createStarterCustomPipeline(nextDomain);
    setPipeline((prev) => ({
      ...prev,
      domain: nextDomain,
      steps: starter.steps,
      updatedAt: Date.now(),
    }));
    setActiveTemplateId(null);
    clearOutputs();
  };

  const handleNew = () => {
    const starter = createStarterCustomPipeline(pipeline.domain);
    setPipeline(locale === 'en' ? starter : { ...starter, name: copy.namePlaceholder });
    setActiveTemplateId(null);
    clearOutputs();
  };

  const handleSave = () => {
    const trimmedName = pipeline.name.trim() || copy.namePlaceholder;
    const nextList = saveCustomPipeline({ ...pipeline, name: trimmedName });
    setSavedList(nextList);
    setPipeline((prev) => ({ ...prev, name: trimmedName }));
    showToast(copy.toastSaved);
  };

  const handleDuplicate = () => {
    const cloned: CustomPipelineDefinition = {
      ...pipeline,
      id: generatePipelineId(),
      name: `${pipeline.name.trim() || copy.namePlaceholder} (Copy)`,
      updatedAt: Date.now(),
      steps: pipeline.steps.map((s) => ({
        ...s,
        id: `${s.type}-${Math.random().toString(36).slice(2, 7)}`,
      })),
    };
    setPipeline(cloned);
  };

  const handleDelete = () => {
    if (!isSavedId) return;
    const nextList = deleteCustomPipeline(pipeline.id);
    setSavedList(nextList);
    const starter = createStarterCustomPipeline(pipeline.domain);
    setPipeline(locale === 'en' ? starter : { ...starter, name: copy.namePlaceholder });
    setActiveTemplateId(null);
    clearOutputs();
    showToast(copy.toastDeleted);
  };

  const handleExportJson = () => {
    const safeName =
      (pipeline.name.trim() || 'custom-pipeline')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'custom-pipeline';
    const blob = new Blob([serializeCustomPipeline(pipeline)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, `${safeName}.pipeline.json`);
  };

  const handleImportJson = async (file: File) => {
    const text = await file.text();
    const parsed = importCustomPipelineJson(text);
    if (!parsed) {
      showToast(copy.importError);
      return;
    }
    const nextList = saveCustomPipeline(parsed);
    setSavedList(nextList);
    setPipeline(parsed);
    setActiveTemplateId(null);
    clearOutputs();
    showToast(`${copy.toastImported}: ${parsed.name}`);
  };

  const handleAddStep = (stepType: CustomPipelineStepType = selectedAddType) => {
    const entry = getCatalogEntry(stepType);
    if (entry.domain !== pipeline.domain) return;
    const newStep = entry.createDefaultStep();
    setPipeline((prev) => ({
      ...prev,
      steps: [...prev.steps, newStep],
    }));
  };

  const handleUpdateStep = (index: number, updater: (step: CustomPipelineStep) => CustomPipelineStep) => {
    setPipeline((prev) => ({
      ...prev,
      steps: prev.steps.map((s, idx) => (idx === index ? updater(s) : s)),
    }));
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pipeline.steps.length) return;
    setPipeline((prev) => {
      const next = [...prev.steps];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, steps: next };
    });
  };

  const handleRemoveStep = (index: number) => {
    setPipeline((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, idx) => idx !== index),
    }));
  };

  const executeText = async () => {
    if (pipeline.domain !== 'text') return;
    setIsRunning(true);
    try {
      const textSteps = pipeline.steps.filter(
        (s): s is TextStep => getCatalogEntry(s.type).domain === 'text'
      );
      const res = await runCustomTextPipeline(textInput, textSteps);
      setTextResult(res);
      setTextError(null);
    } catch (err) {
      setTextResult(null);
      setTextError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsRunning(false);
    }
  };

  const executeImage = useCallback(
    async (fileToRun: File | null = imageFile) => {
      if (!fileToRun || pipeline.domain !== 'image') return;
      setIsRunning(true);
      try {
        const imageSteps = pipeline.steps.filter(
          (s): s is ImageStep => getCatalogEntry(s.type).domain === 'image'
        );
        const res = await runCustomImagePipeline(fileToRun, imageSteps, {
          allowAnimatedFirstFrame,
        });
        revokePreviewUrl();
        const nextUrl = URL.createObjectURL(res.outputBlob);
        previewUrlRef.current = nextUrl;
        setImagePreviewUrl(nextUrl);
        setImageResult(res);
        setImageError(null);
      } catch (err) {
        setImageError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsRunning(false);
      }
    },
    [allowAnimatedFirstFrame, imageFile, pipeline.domain, pipeline.steps, revokePreviewUrl]
  );

  const handleTrySampleImage = async () => {
    try {
      setSampleGenerating(true);
      const sample = await generateSampleHeroImage();
      setImageFile(sample);
      setImageError(null);
      await executeImage(sample);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : String(err));
    } finally {
      setSampleGenerating(false);
    }
  };

  const compatibleCatalog = getCatalogForDomain(pipeline.domain);

  const renderStepParams = (step: CustomPipelineStep, index: number) => {
    switch (step.type) {
      case 'img-crop-aspect':
        return (
          <label className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.aspectRatio}</span>
            <select
              value={step.params.ratio}
              onChange={(e) => {
                const ratio = e.target.value as typeof step.params.ratio;
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { ratio },
                }));
              }}
              className="brutal-select py-1 text-xs"
            >
              <option value="1:1">{copy.ratioSquare}</option>
              <option value="16:9">{copy.ratioWidescreen}</option>
              <option value="4:3">{copy.ratioStandard}</option>
              <option value="9:16">{copy.ratioVertical}</option>
            </select>
          </label>
        );
      case 'img-resize':
        return (
          <label className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.maxWidth}</span>
            <input
              type="number"
              min={64}
              max={8000}
              value={step.params.maxWidth}
              onChange={(e) => {
                const val = Number(e.target.value) || 64;
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { maxWidth: val },
                }));
              }}
              className="brutal-input w-28 py-1 text-xs"
            />
          </label>
        );
      case 'img-rotate-flip':
        return (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--ink-2)]">{copy.rotate}</span>
              <select
                value={step.params.rotate}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const rotate = raw === 90 || raw === 180 || raw === 270 ? raw : 0;
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, rotate },
                  }));
                }}
                className="brutal-select py-1 text-xs"
              >
                <option value={0}>0°</option>
                <option value={90}>90°</option>
                <option value={180}>180°</option>
                <option value={270}>270°</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-2)]">
              <input
                type="checkbox"
                checked={step.params.flipH}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, flipH: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>{copy.flipH}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-2)]">
              <input
                type="checkbox"
                checked={step.params.flipV}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, flipV: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>{copy.flipV}</span>
            </label>
          </div>
        );
      case 'img-filter':
        return (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--ink-2)]">{copy.filterPreset}</span>
              <select
                value={step.params.preset}
                onChange={(e) => {
                  const val = e.target.value as typeof step.params.preset;
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, preset: val },
                  }));
                }}
                className="brutal-select py-1 text-xs"
              >
                <option value="grayscale">{copy.filterGrayscale}</option>
                <option value="sepia">{copy.filterSepia}</option>
                <option value="invert">{copy.filterInvert}</option>
                <option value="contrast">{copy.filterContrast}</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="font-semibold text-[var(--ink-2)]">
                {copy.strength}: {step.params.strength}%
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={step.params.strength}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, strength: Number(e.target.value) },
                  }))
                }
                className="w-28 accent-[var(--accent)]"
              />
            </label>
          </div>
        );
      case 'img-watermark':
        return (
          <div className="grid gap-2 sm:grid-cols-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[var(--ink-2)]">{copy.watermarkText}</span>
              <input
                type="text"
                value={step.params.text}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, text: e.target.value },
                  }))
                }
                className="brutal-input py-1 text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[var(--ink-2)]">{copy.position}</span>
              <select
                value={step.params.position}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: {
                      ...step.params,
                      position: e.target.value as typeof step.params.position,
                    },
                  }))
                }
                className="brutal-select py-1 text-xs"
              >
                <option value="bottom-right">{copy.posBottomRight}</option>
                <option value="center">{copy.posCenter}</option>
                <option value="tile">{copy.posTile}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[var(--ink-2)]">
                {copy.opacity}: {step.params.opacity}%
              </span>
              <input
                type="range"
                min={10}
                max={100}
                value={step.params.opacity}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, opacity: Number(e.target.value) },
                  }))
                }
                className="mt-1.5 w-full accent-[var(--accent)]"
              />
            </label>
          </div>
        );
      case 'img-strip-exif':
        return <p className="text-[11px] text-[var(--ink-2)]">{copy.exifNote}</p>;
      case 'img-convert':
        return (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--ink-2)]">{copy.outputFormat}</span>
              <select
                value={step.params.format}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: {
                      ...step.params,
                      format: e.target.value as typeof step.params.format,
                    },
                  }))
                }
                className="brutal-select py-1 text-xs"
              >
                <option value="image/webp">WebP</option>
                <option value="image/jpeg">JPEG</option>
                <option value="image/png">PNG</option>
              </select>
            </label>
            {step.params.format === 'image/png' ? (
              <span className="text-[11px] text-[var(--ink-3)]">{copy.pngLosslessNote}</span>
            ) : (
              <label className="flex items-center gap-2">
                <span className="font-semibold text-[var(--ink-2)]">
                  {copy.quality}: {step.params.quality}%
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={step.params.quality}
                  onChange={(e) =>
                    handleUpdateStep(index, () => ({
                      ...step,
                      params: { ...step.params, quality: Number(e.target.value) },
                    }))
                  }
                  className="w-28 accent-[var(--accent)]"
                />
              </label>
            )}
          </div>
        );
      case 'txt-strip-html':
        return <p className="text-[11px] text-[var(--ink-2)]">{copy.stripHtmlNote}</p>;
      case 'txt-normalize-ws':
        return (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-2)]">
            <input
              type="checkbox"
              checked={step.params.removeEmptyLines}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { removeEmptyLines: e.target.checked },
                }))
              }
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            <span>{copy.removeEmptyLines}</span>
          </label>
        );
      case 'txt-find-replace':
        return (
          <div className="space-y-2 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--ink-2)]">{copy.findText}</span>
                <input
                  type="text"
                  value={step.params.find}
                  onChange={(e) =>
                    handleUpdateStep(index, () => ({
                      ...step,
                      params: { ...step.params, find: e.target.value },
                    }))
                  }
                  className="brutal-input py-1 font-mono text-xs"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--ink-2)]">{copy.replaceText}</span>
                <input
                  type="text"
                  value={step.params.replace}
                  onChange={(e) =>
                    handleUpdateStep(index, () => ({
                      ...step,
                      params: { ...step.params, replace: e.target.value },
                    }))
                  }
                  className="brutal-input py-1 font-mono text-xs"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={step.params.useRegex}
                  onChange={(e) =>
                    handleUpdateStep(index, () => ({
                      ...step,
                      params: { ...step.params, useRegex: e.target.checked },
                    }))
                  }
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span>{copy.useRegex}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={step.params.caseSensitive}
                  onChange={(e) =>
                    handleUpdateStep(index, () => ({
                      ...step,
                      params: { ...step.params, caseSensitive: e.target.checked },
                    }))
                  }
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                <span>{copy.caseSensitive}</span>
              </label>
            </div>
          </div>
        );
      case 'txt-extract':
        return (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--ink-2)]">{copy.extractTarget}</span>
              <select
                value={step.params.target}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: {
                      ...step.params,
                      target: e.target.value as typeof step.params.target,
                    },
                  }))
                }
                className="brutal-select py-1 text-xs"
              >
                <option value="emails">{copy.extractEmails}</option>
                <option value="urls">{copy.extractUrls}</option>
                <option value="phones">{copy.extractPhones}</option>
                <option value="numbers">{copy.extractNumbers}</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-2)]">
              <input
                type="checkbox"
                checked={step.params.uniqueOnly}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, uniqueOnly: e.target.checked },
                  }))
                }
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>{copy.uniqueOnly}</span>
            </label>
          </div>
        );
      case 'txt-redact':
        return (
          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              {(
                [
                  ['emails', copy.redactEmails],
                  ['phones', copy.redactPhones],
                  ['ipv4', copy.redactIpv4],
                  ['tokens', copy.redactTokens],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-2)]"
                >
                  <input
                    type="checkbox"
                    checked={step.params[key]}
                    onChange={(e) =>
                      handleUpdateStep(index, () => ({
                        ...step,
                        params: { ...step.params, [key]: e.target.checked },
                      }))
                    }
                    className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <label className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[var(--ink-2)]">{copy.redactMask}</span>
              <input
                type="text"
                value={step.params.mask}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, mask: e.target.value },
                  }))
                }
                className="brutal-input w-44 py-1 font-mono text-xs"
              />
            </label>
          </div>
        );
      case 'txt-case':
        return (
          <label className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.caseMode}</span>
            <select
              value={step.params.mode}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { mode: e.target.value as typeof step.params.mode },
                }))
              }
              className="brutal-select py-1 text-xs"
            >
              <option value="lower">{copy.caseLower}</option>
              <option value="upper">{copy.caseUpper}</option>
              <option value="title">{copy.caseTitle}</option>
              <option value="trim">{copy.caseTrim}</option>
            </select>
          </label>
        );
      case 'txt-dedupe-lines':
        return (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-2)]">
            <input
              type="checkbox"
              checked={step.params.caseInsensitive}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { caseInsensitive: e.target.checked },
                }))
              }
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            <span>{copy.caseInsensitive}</span>
          </label>
        );
      case 'txt-sort-lines':
        return (
          <label className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.sortDirection}</span>
            <select
              value={step.params.direction}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { direction: e.target.value as typeof step.params.direction },
                }))
              }
              className="brutal-select py-1 text-xs"
            >
              <option value="asc">{copy.sortAsc}</option>
              <option value="desc">{copy.sortDesc}</option>
              <option value="reverse">{copy.sortReverse}</option>
            </select>
          </label>
        );
      case 'txt-prefix-suffix':
        return (
          <div className="grid gap-2 sm:grid-cols-2 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[var(--ink-2)]">{copy.prefix}</span>
              <input
                type="text"
                value={step.params.prefix}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, prefix: e.target.value },
                  }))
                }
                className="brutal-input py-1 font-mono text-xs"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[var(--ink-2)]">{copy.suffix}</span>
              <input
                type="text"
                value={step.params.suffix}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: { ...step.params, suffix: e.target.value },
                  }))
                }
                className="brutal-input py-1 font-mono text-xs"
              />
            </label>
          </div>
        );
      case 'txt-base64':
      case 'txt-url-encode':
        return (
          <label className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.codecMode}</span>
            <select
              value={step.params.mode}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { mode: e.target.value as 'encode' | 'decode' },
                }))
              }
              className="brutal-select py-1 text-xs"
            >
              <option value="encode">{copy.encodeOpt}</option>
              <option value="decode">{copy.decodeOpt}</option>
            </select>
          </label>
        );
      case 'csv-to-json':
        return (
          <label className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.indent}</span>
            <select
              value={step.params.indent}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { indent: Number(e.target.value) === 4 ? 4 : 2 },
                }))
              }
              className="brutal-select py-1 text-xs"
            >
              <option value={2}>2</option>
              <option value={4}>4</option>
            </select>
          </label>
        );
      case 'md-to-html':
        return (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-2)]">
            <input
              type="checkbox"
              checked={step.params.breaks}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { breaks: e.target.checked },
                }))
              }
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            <span>{copy.mdBreaks}</span>
          </label>
        );
      case 'json-format':
        return (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="font-semibold text-[var(--ink-2)]">{copy.jsonMode}</span>
              <select
                value={step.params.mode}
                onChange={(e) =>
                  handleUpdateStep(index, () => ({
                    ...step,
                    params: {
                      ...step.params,
                      mode: e.target.value as typeof step.params.mode,
                    },
                  }))
                }
                className="brutal-select py-1 text-xs"
              >
                <option value="pretty">{copy.prettyOpt}</option>
                <option value="minify">{copy.minifyOpt}</option>
              </select>
            </label>
            {step.params.mode === 'pretty' && (
              <label className="flex items-center gap-1.5">
                <span className="font-semibold text-[var(--ink-2)]">{copy.indent}</span>
                <select
                  value={step.params.indent}
                  onChange={(e) =>
                    handleUpdateStep(index, () => ({
                      ...step,
                      params: {
                        ...step.params,
                        indent: Number(e.target.value) === 4 ? 4 : 2,
                      },
                    }))
                  }
                  className="brutal-select py-1 text-xs"
                >
                  <option value={2}>2</option>
                  <option value={4}>4</option>
                </select>
              </label>
            )}
          </div>
        );
      case 'json-sort-keys':
        return <p className="text-[11px] text-[var(--ink-2)]">{copy.sortKeysNote}</p>;
      case 'json-convert':
        return (
          <label className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.convertTarget}</span>
            <select
              value={step.params.target}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { target: e.target.value as 'yaml' | 'csv' },
                }))
              }
              className="brutal-select py-1 text-xs"
            >
              <option value="yaml">YAML</option>
              <option value="csv">CSV (RFC 4180)</option>
            </select>
          </label>
        );
      case 'yaml-to-json':
        return (
          <label className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--ink-2)]">{copy.indent}</span>
            <select
              value={step.params.indent}
              onChange={(e) =>
                handleUpdateStep(index, () => ({
                  ...step,
                  params: { indent: Number(e.target.value) === 4 ? 4 : 2 },
                }))
              }
              className="brutal-select py-1 text-xs"
            >
              <option value={2}>2</option>
              <option value={4}>4</option>
            </select>
          </label>
        );
      case 'txt-sha256':
        return <p className="text-[11px] text-[var(--ink-2)]">{copy.sha256Note}</p>;
      default: {
        const _exhaustive: never = step;
        return _exhaustive;
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Saved Workflows Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">{copy.heading}</h2>
          <p className="mt-0.5 text-xs text-[var(--ink-2)]">{copy.subheading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importJsonRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) await handleImportJson(f);
              e.target.value = '';
            }}
          />
          <button type="button" onClick={handleNew} className="brutal-btn text-xs">
            <Plus className="h-3.5 w-3.5" />
            <span>{copy.newBtn}</span>
          </button>
          <button type="button" onClick={handleSave} className="brutal-btn brutal-btn-primary text-xs">
            <Save className="h-3.5 w-3.5" />
            <span>{copy.saveBtn}</span>
          </button>
          <button type="button" onClick={handleDuplicate} className="brutal-btn text-xs">
            <CopyPlus className="h-3.5 w-3.5" />
            <span>{copy.duplicateBtn}</span>
          </button>
          <button
            type="button"
            disabled={!isSavedId}
            onClick={handleDelete}
            className="brutal-btn text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>{copy.deleteBtn}</span>
          </button>
          <button type="button" onClick={handleExportJson} className="brutal-btn text-xs">
            <Download className="h-3.5 w-3.5" />
            <span>{copy.exportJsonBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => importJsonRef.current?.click()}
            className="brutal-btn text-xs"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>{copy.importJsonBtn}</span>
          </button>
        </div>
      </div>

      {/* Saved selector + Workflow Name + Domain Switcher */}
      <div className="grid gap-3 rounded-[14px] border border-[var(--line-mid)] bg-[var(--field)] p-4 md:grid-cols-3">
        <label className="block space-y-1">
          <span className="block text-xs font-bold text-[var(--ink-2)]">{copy.savedLabel}</span>
          <select
            aria-label={copy.savedLabel}
            value={isSavedId ? pipeline.id : ''}
            onChange={(e) => handleSelectSaved(e.target.value)}
            className="brutal-select w-full text-xs"
          >
            {!isSavedId && <option value="">{copy.unsavedOption}</option>}
            {savedList.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.domain === 'image' ? copy.domainImage : copy.domainText} ·{' '}
                {item.steps.length})
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="block text-xs font-bold text-[var(--ink-2)]">{copy.nameLabel}</span>
          <input
            type="text"
            aria-label={copy.nameLabel}
            placeholder={copy.namePlaceholder}
            value={pipeline.name}
            onChange={(e) =>
              setPipeline((prev) => ({
                ...prev,
                name: e.target.value,
              }))
            }
            className="brutal-input w-full text-xs"
          />
        </label>

        <div className="space-y-1">
          <span className="block text-xs font-bold text-[var(--ink-2)]">{copy.domainLabel}</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleDomainSwitch('image')}
              className={`brutal-btn justify-center text-xs ${
                pipeline.domain === 'image' ? 'brutal-btn-primary' : ''
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              <span>{copy.domainImage}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDomainSwitch('text')}
              className={`brutal-btn justify-center text-xs ${
                pipeline.domain === 'text' ? 'brutal-btn-primary' : ''
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{copy.domainText}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Workflow Templates Panel */}
      <div className="space-y-3 rounded-[14px] border border-[var(--line-mid)] bg-[var(--surface-2)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[var(--ink)]">{copy.quickTemplatesHeading}</div>
            <div className="text-[11px] text-[var(--ink-2)]">{copy.quickTemplatesSubheading}</div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'images', 'text', 'data', 'security'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTemplateCategory(cat)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  templateCategory === cat
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink-2)] hover:border-[var(--accent)]'
                }`}
              >
                {categoryLabels[cat]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {WORKFLOW_TEMPLATES.filter(
            (tpl) => templateCategory === 'all' || tpl.category === templateCategory
          ).map((tpl) => {
            const tplCopy = getLocalizedTemplateCopy(locale, tpl.id);
            const isSelected = activeTemplateId === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl.id, true)}
                className={`flex cursor-pointer flex-col justify-between gap-2 rounded-[12px] border p-3 text-start transition-all ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--sh-sm)]'
                    : 'border-[var(--line-mid)] bg-[var(--surface)] hover:-translate-y-0.5 hover:border-[var(--accent)]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ink)]">{tplCopy.title}</span>
                    <span className="shrink-0 rounded-full border border-[var(--line-mid)] bg-[var(--field)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-2)]">
                      {tpl.steps.length}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-[var(--ink-2)]">{tplCopy.subtitle}</p>
                </div>
                <div className="font-mono text-[10px] font-semibold text-[var(--accent)]">
                  {copy.useTemplateBtn} -&gt;
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step Chain Builder */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="mono-label text-[var(--ink-3)]">
            {copy.stepsHeading} ({pipeline.steps.length})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={copy.addStepLabel}
              value={selectedAddType}
              onChange={(e) => setSelectedAddType(e.target.value as CustomPipelineStepType)}
              className="brutal-select py-1.5 text-xs"
            >
              {compatibleCatalog.map((entry) => (
                <option key={entry.type} value={entry.type}>
                  {copy.stepNames[entry.type]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleAddStep(selectedAddType)}
              className="brutal-btn text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{copy.addStepBtn}</span>
            </button>
          </div>
        </div>

        {pipeline.steps.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[var(--line-mid)] bg-[var(--surface-2)] p-4 text-center text-xs text-[var(--ink-2)]">
            {copy.noStepsHint}
          </div>
        ) : (
          <div className="space-y-2.5">
            {pipeline.steps.map((step, index) => {
              const entry = CUSTOM_STEP_CATALOG.find((c) => c.type === step.type);
              const toolSlug = entry?.toolSlug ?? 'text-cleaner';
              return (
                <div
                  key={step.id}
                  className={`rounded-[14px] border p-3.5 transition-colors ${
                    step.enabled
                      ? 'border-[var(--line-mid)] bg-[var(--surface-2)]'
                      : 'border-[var(--line-soft)] bg-[var(--field)] opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] font-mono text-[11px] font-bold text-[var(--surface)]">
                        {index + 1}
                      </span>
                      <input
                        type="checkbox"
                        aria-label={`${copy.enableStepAria}: ${copy.stepNames[step.type]}`}
                        checked={step.enabled}
                        onChange={(e) =>
                          handleUpdateStep(index, () => ({
                            ...step,
                            enabled: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded accent-[var(--accent)]"
                      />
                      <span className="text-xs font-bold text-[var(--ink)] sm:text-sm">
                        {copy.stepNames[step.type]}
                      </span>
                      <Link
                        to={localePath(locale, `/tools/${toolSlug}/`)}
                        className="font-mono text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        {toolSlug}
                      </Link>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={copy.moveUpAria}
                        disabled={index === 0}
                        onClick={() => handleMoveStep(index, -1)}
                        className="brutal-btn px-2 py-1 text-xs"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={copy.moveDownAria}
                        disabled={index === pipeline.steps.length - 1}
                        onClick={() => handleMoveStep(index, 1)}
                        className="brutal-btn px-2 py-1 text-xs"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={copy.removeStepAria}
                        onClick={() => handleRemoveStep(index)}
                        className="brutal-btn px-2 py-1 text-xs text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 ps-8">{renderStepParams(step, index)}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Execution Workspace */}
      {pipeline.domain === 'image' ? (
        <div className="space-y-4 border-t border-[var(--line-soft)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setImageFile(f);
                    setImageError(null);
                    void executeImage(f);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="brutal-btn brutal-btn-primary text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{copy.chooseImage}</span>
              </button>
              <button
                type="button"
                disabled={sampleGenerating}
                onClick={() => void handleTrySampleImage()}
                className="brutal-btn text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{sampleGenerating ? copy.generatingSample : copy.trySample}</span>
              </button>
              <button
                type="button"
                disabled={!imageFile || isRunning}
                onClick={() => void executeImage(imageFile)}
                className="brutal-btn text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isRunning ? copy.running : copy.runPipeline}</span>
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ink-2)]">
              <input
                type="checkbox"
                checked={allowAnimatedFirstFrame}
                onChange={(e) => setAllowAnimatedFirstFrame(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--accent)]"
              />
              <span>{copy.allowAnimated}</span>
            </label>
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => imageInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                imageInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setImageDragging(true);
            }}
            onDragLeave={() => setImageDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setImageDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) {
                setImageFile(f);
                setImageError(null);
                void executeImage(f);
              }
            }}
            className={`cursor-pointer rounded-[14px] border-2 border-dashed px-4 py-7 text-center transition-colors ${
              imageDragging
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--line-mid)] bg-[var(--surface-2)] hover:border-[var(--accent)]'
            }`}
          >
            <div className="text-sm font-bold text-[var(--ink)]">{copy.dropHint}</div>
            <div className="mt-1 font-mono text-xs text-[var(--ink-3)]">{copy.dropSubhint}</div>
          </div>

          {imageError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[var(--danger)] bg-rose-500/10 p-3.5 text-xs font-semibold text-[var(--danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{imageError}</span>
            </div>
          )}

          {imageResult && !imageError && (
            <div className="space-y-4">
              <PipelineKpiStrip kpis={localizeCustomKpis(imageResult.kpis, locale)} />
              <PipelineTraceList
                traces={localizeCustomTraces(imageResult.traces, pipeline.steps, copy.stepNames)}
                locale={locale}
                openSingleToolLabel={copy.openSingleTool}
              />

              <div className="space-y-3 rounded-[14px] border border-[var(--line-mid)] bg-[var(--field)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="font-mono text-xs font-semibold text-[var(--ink)]">
                    {copy.readyPrefix}: {imageResult.outputFilename} ({imageResult.outputMime})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerBlobDownload(imageResult.outputBlob, imageResult.outputFilename);
                      showToast(`${copy.downloadBtn} ${imageResult.outputFilename}`);
                    }}
                    className="brutal-btn brutal-btn-primary text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {copy.downloadBtn} {imageResult.outputFilename}
                    </span>
                  </button>
                </div>
                {imagePreviewUrl && (
                  <div className="checker-bg flex max-h-96 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--line-mid)] p-3">
                    <img
                      src={imagePreviewUrl}
                      alt={copy.previewAlt}
                      className="max-h-80 max-w-full rounded-[8px] object-contain shadow-[var(--sh-sm)]"
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 border-t border-[var(--line-soft)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <input
                ref={textUploadRef}
                type="file"
                accept=".txt,.html,.htm,.md,.xml,.csv,.json,.yaml,.yml,.log"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const raw = await f.text();
                    setTextInput(raw);
                    setTextError(null);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => textUploadRef.current?.click()}
                className="brutal-btn text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{copy.uploadTextFile}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTextInput(DEFAULT_TEXT_SAMPLE);
                  setTextError(null);
                }}
                className="brutal-btn text-xs"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{copy.loadTextSample}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTextInput(DEFAULT_JSON_SAMPLE);
                  setTextError(null);
                }}
                className="brutal-btn text-xs"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                <span>{copy.loadJsonSample}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => void executeText()}
              className="brutal-btn brutal-btn-primary text-xs"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isRunning ? copy.running : copy.runPipeline}</span>
            </button>
          </div>

          {textError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-[var(--danger)] bg-rose-500/10 p-3.5 text-xs font-semibold text-[var(--danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{textError}</span>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="custom-pipeline-text-input"
                className="block font-mono text-xs font-bold text-[var(--ink-2)]"
              >
                {copy.inputLabel}
              </label>
              <textarea
                id="custom-pipeline-text-input"
                rows={10}
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                className="brutal-input w-full font-mono text-xs leading-relaxed"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="custom-pipeline-text-output"
                  className="block font-mono text-xs font-bold text-[var(--ink-2)]"
                >
                  {copy.outputLabel}
                </label>
                <div className="flex items-center gap-2">
                  <CopyButton text={textResult?.outputText ?? ''} label={copy.copyLabel} />
                  <DownloadButton
                    getBlob={() =>
                      textResult?.outputText
                        ? new Blob([textResult.outputText], { type: textResult.outputMime })
                        : null
                    }
                    filename={textResult?.outputFilename ?? 'custom-pipeline.txt'}
                    label={copy.downloadBtn}
                    disabled={!textResult?.outputText || Boolean(textError)}
                  />
                </div>
              </div>
              <textarea
                id="custom-pipeline-text-output"
                rows={10}
                readOnly
                value={textResult?.outputText ?? ''}
                className="brutal-input w-full bg-[var(--surface-2)] font-mono text-xs leading-relaxed"
              />
            </div>
          </div>

          {textResult && !textError && (
            <>
              <PipelineKpiStrip kpis={localizeCustomKpis(textResult.kpis, locale)} />
              <PipelineTraceList
                traces={localizeCustomTraces(textResult.traces, pipeline.steps, copy.stepNames)}
                locale={locale}
                openSingleToolLabel={copy.openSingleTool}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default CustomPipelineBuilder;
