import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  Download,
  FileCode2,
  FileText,
  Image as ImageIcon,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Upload,
  Workflow,
} from 'lucide-react';
import { CopyButton, DownloadButton, triggerBlobDownload } from '../components/ui/BrutalControls';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { localePath } from '../i18n/translations';
import {
  WORKFLOW_TEMPLATES,
  createCustomFromPreset,
  isValidTemplateId,
  type CustomPipelineDefinition,
  type WorkflowTemplateId,
} from '../lib/customPipelines';
import {
  DEFAULT_JSON_SAMPLE,
  DEFAULT_TEXT_SAMPLE,
  generateSampleHeroImage,
  isValidPresetId,
  PIPELINE_PRESETS,
  runImagePipeline,
  runJsonPipeline,
  runTextPipeline,
  type ImageMaxWidth,
  type ImagePipelineResult,
  type JsonPipelineResult,
  type JsonTargetFormat,
  type PipelinePresetId,
  type TextInputMode,
  type TextPipelineResult,
} from '../lib/pipelines';
import { useApp } from '../store/AppContext';
import type { LocaleCode } from '../types/tool';
import {
  CustomPipelineBuilder,
  PipelineKpiStrip,
  PipelineTraceList,
  WORKFLOW_TEMPLATE_CATEGORY_LABELS,
  getLocalizedStepName,
  getLocalizedTemplateCopy,
  type TemplateCategoryFilter,
} from './CustomPipelineBuilder';
import { useDocumentMeta } from './useDocumentMeta';

interface PipelinesCopy {
  badge: string;
  heroTitle: string;
  heroSubtitle: string;
  browseTools: string;
  mcpInfo: string;
  choosePreset: string;
  chooseImage: string;
  trySample: string;
  generatingSample: string;
  maxWidthLabel: string;
  qualityLabel: string;
  allowAnimatedLabel: string;
  dropHint: string;
  dropSubhint: string;
  readyPrefix: string;
  downloadBtn: string;
  previewAlt: string;
  uploadFile: string;
  uploadJson: string;
  resetSample: string;
  run4Step: string;
  run3Step: string;
  inputModeLabel: string;
  caseInsensitiveLabel: string;
  targetFormatLabel: string;
  rawTextLabel: string;
  cleanedTextLabel: string;
  rawJsonLabel: string;
  convertedOutputLabel: string;
  openSingleTool: string;
  calloutTitle: string;
  calloutBody: string;
  includedHeading: string;
  templatesHeading: string;
  templatesSubheading: string;
  useTemplateBtn: string;
  faqHeading: string;
  customTabTitle: string;
  customTabSubtitle: string;
  customizePresetBtn: string;
  faqs: Array<{ q: string; a: string }>;
}

const EN_PIPELINES_COPY: PipelinesCopy = {
  badge: 'MULTI-TOOL WORKFLOWS · 0 BYTES UPLOADED',
  heroTitle: 'Multi-Tool Workflow Pipelines',
  heroSubtitle:
    'Drop one file or paste raw input to execute chained multi-step workflows in a single click, 100% locally inside your browser tab.',
  browseTools: 'Browse 271 Tools',
  mcpInfo: 'MCP Server Info',
  choosePreset: 'Choose a workflow pipeline',
  chooseImage: 'Choose Image File',
  trySample: 'Try Sample (2200px PNG)',
  generatingSample: 'Generating 2200px PNG…',
  maxWidthLabel: 'Max Width (px)',
  qualityLabel: 'WebP Quality',
  allowAnimatedLabel: 'Extract first frame as static image (allow animated GIF / WebP / APNG)',
  dropHint: 'Drop 1 PNG, JPG, WebP, or static GIF image here to execute all 3 steps locally in 1 click',
  dropSubhint: 'Resize -> Strip EXIF/GPS -> Convert WebP · 0 bytes uploaded',
  readyPrefix: 'Ready',
  downloadBtn: 'Download',
  previewAlt: 'Optimized Web-Ready preview',
  uploadFile: 'Upload File',
  uploadJson: 'Upload .json',
  resetSample: 'Reset Sample',
  run4Step: 'Run 4-Step Pipeline',
  run3Step: 'Run 3-Step Pipeline',
  inputModeLabel: 'Input Mode',
  caseInsensitiveLabel: 'Case-insensitive line deduplication',
  targetFormatLabel: 'Target output format',
  rawTextLabel: 'Raw HTML / Messy Text Input',
  cleanedTextLabel: 'Cleaned Pipeline Output',
  rawJsonLabel: 'Raw JSON Payload Input',
  convertedOutputLabel: 'Converted Output',
  openSingleTool: 'Open single tool',
  calloutTitle: 'Why chained browser pipelines beat cloud upload sites',
  calloutBody:
    'Every step passes buffers strictly in browser RAM via Canvas 2D, deterministic TypeScript text processors, and local js-yaml. Files and snippets never touch a remote server.',
  includedHeading: 'Included 1-click local pipelines',
  templatesHeading: 'Popular Workflow Templates (9 Ready-to-Use Chains)',
  templatesSubheading: 'Click any curated workflow to load its steps, sample payload, and instant local output.',
  useTemplateBtn: 'Use Template',
  faqHeading: 'Frequently asked questions',
  customTabTitle: 'Custom Pipeline',
  customTabSubtitle: 'Chain 25+ image, text, CSV, Markdown, JSON, YAML & security steps in your own sequence',
  customizePresetBtn: 'Customize',
  faqs: [
    {
      q: 'Do my images, HTML snippets, or JSON payloads ever get uploaded?',
      a: 'No. Every pipeline executes inside your browser tab using HTML5 Canvas 2D, in-memory DOM-free HTML stripping, and js-yaml. Open DevTools -> Network at any point to verify zero upload traffic.',
    },
    {
      q: 'Can I also run each step individually or via AI agents?',
      a: 'Yes. Every step in the trace links directly to its standalone BrikTools utility page, and core text, JSON, CSV, and YAML transforms are also available in @qiwihui/briktools-mcp.',
    },
    {
      q: 'How are animated GIF, WebP, or APNG files handled in the image pipeline?',
      a: 'By default, multi-frame animated headers are rejected so animations are not silently flattened. Enable the first-frame extraction checkbox if you intentionally want a static WebP poster.',
    },
  ],
};

const PIPELINES_COPY: Partial<Record<LocaleCode, Partial<PipelinesCopy>>> = {
  en: EN_PIPELINES_COPY,
  zh: {
    badge: '多工具串联工作流 · 0 字节上传',
    heroTitle: '多工具串联工作流 Pipelines',
    heroSubtitle: '拖入一个文件或粘贴原始数据，一键在本地浏览器内存连续完成多步处理，数据全程不离开设备。',
    browseTools: '浏览 271 款工具',
    mcpInfo: 'MCP Server 说明',
    choosePreset: '选择预设工作流',
    chooseImage: '选择图片文件',
    trySample: '试用示例图 (2200px PNG)',
    generatingSample: '正在生成 2200px 示例图…',
    maxWidthLabel: '最大宽度 (px)',
    qualityLabel: 'WebP 质量',
    allowAnimatedLabel: '提取首帧为静态图（允许动图 GIF / WebP / APNG）',
    dropHint: '拖入 1 张 PNG、JPG、WebP 或静态 GIF，即刻在本地连续完成 3 步优化',
    dropSubhint: '缩放尺寸 -> 抹除 EXIF/GPS -> 转码 WebP · 零上传',
    readyPrefix: '已就绪',
    downloadBtn: '下载',
    uploadFile: '上传文件',
    uploadJson: '上传 .json',
    resetSample: '恢复示例',
    run4Step: '运行 4 步清洗',
    run3Step: '运行 3 步转换',
    inputModeLabel: '输入识别模式',
    caseInsensitiveLabel: '去重时忽略大小写',
    targetFormatLabel: '目标输出格式',
    rawTextLabel: '原始 HTML / 杂乱文本输入',
    cleanedTextLabel: '清洗后输出',
    rawJsonLabel: '原始 JSON 输入',
    convertedOutputLabel: '转换后输出',
    openSingleTool: '打开单工具',
    calloutTitle: '为什么纯浏览器串联管线优于云端工具站',
    calloutBody: '所有中间结果直接在浏览器内存传递（Canvas 2D、纯本地文本清洗与 js-yaml），图片和敏感配置无需重复上传下载。',
    includedHeading: '内置 3 条一键本地工作流',
    templatesHeading: '常用工作流模板（9 条即用串联链路）',
    templatesSubheading: '点击任意模板即可一键载入步骤链路与示例数据，文本与数据类模板会立即运行并输出结果。',
    useTemplateBtn: '使用模板',
    faqHeading: '常见问题',
    customTabTitle: '自定义工作流',
    customTabSubtitle: '自由编排 25 种图片、文本、CSV、Markdown、JSON、YAML 与安全脱敏步骤',
    customizePresetBtn: '基于此预设自定义',
  },
  ja: {
    heroTitle: 'マルチツール・ワークフロー Pipelines',
    heroSubtitle: 'ファイル1つまたはテキストを入力するだけで、複数ツールをブラウザ内メモリで連続実行します。',
    browseTools: '271ツールを見る',
    mcpInfo: 'MCP サーバー情報',
    chooseImage: '画像を選択',
    trySample: 'サンプル試用 (2200px PNG)',
    run4Step: '4ステップを実行',
    run3Step: '3ステップを実行',
    openSingleTool: '単体ツールを開く',
    includedHeading: '収録パイプライン',
    templatesHeading: 'よく使うワークフローテンプレート（9選）',
    templatesSubheading: 'クリックするだけで手順とサンプルを読み込み、テキスト処理は即座に実行します。',
    useTemplateBtn: 'テンプレートを使う',
    faqHeading: 'よくある質問',
    customTabTitle: 'カスタムワークフロー',
    customTabSubtitle: '25種類の画像・テキスト・CSV・Markdown・JSON・YAML・セキュリティ処理を連結',
    customizePresetBtn: 'カスタマイズ',
  },
  es: {
    heroTitle: 'Flujos de Trabajo Pipelines',
    heroSubtitle: 'Arrastra un archivo o pega datos para encadenar múltiples herramientas en un solo clic dentro de tu navegador.',
    browseTools: 'Explorar 271 herramientas',
    mcpInfo: 'Servidor MCP',
    chooseImage: 'Elegir imagen',
    trySample: 'Probar muestra (2200px PNG)',
    run4Step: 'Ejecutar 4 pasos',
    run3Step: 'Ejecutar 3 pasos',
    openSingleTool: 'Abrir herramienta',
    templatesHeading: 'Plantillas de flujo populares (9 listas para usar)',
    templatesSubheading: 'Haz clic para cargar pasos y datos de ejemplo en el constructor.',
    useTemplateBtn: 'Usar plantilla',
    customTabTitle: 'Flujo personalizado',
    customTabSubtitle: 'Encadena 25+ pasos de imagen, texto, CSV, Markdown, JSON, YAML y seguridad',
    customizePresetBtn: 'Personalizar',
  },
  fr: {
    heroTitle: 'Pipelines multi-outils locaux',
    heroSubtitle: 'Déposez un fichier ou collez vos données pour enchaîner plusieurs traitements en un clic dans votre navigateur.',
    browseTools: 'Parcourir 271 outils',
    mcpInfo: 'Serveur MCP',
    chooseImage: 'Choisir une image',
    trySample: 'Essayer l’exemple (2200px PNG)',
    run4Step: 'Exécuter 4 étapes',
    run3Step: 'Exécuter 3 étapes',
    openSingleTool: 'Ouvrir l’outil',
    templatesHeading: 'Modèles de pipelines populaires (9 prêts à l’emploi)',
    templatesSubheading: 'Cliquez pour charger les étapes et un exemple dans l’éditeur.',
    useTemplateBtn: 'Utiliser ce modèle',
    customTabTitle: 'Pipeline personnalisé',
    customTabSubtitle: 'Enchaînez 25+ étapes image, texte, CSV, Markdown, JSON, YAML et sécurité',
    customizePresetBtn: 'Personnaliser',
  },
  de: {
    heroTitle: 'Multi-Tool-Workflow-Pipelines',
    heroSubtitle: 'Datei ablegen oder Text einfügen und mehrstufige Abläufe mit einem Klick lokal im Browser ausführen.',
    browseTools: '271 Tools ansehen',
    mcpInfo: 'MCP-Server-Info',
    chooseImage: 'Bild wählen',
    trySample: 'Beispiel laden (2200px PNG)',
    run4Step: '4 Schritte ausführen',
    run3Step: '3 Schritte ausführen',
    openSingleTool: 'Einzeltool öffnen',
    templatesHeading: 'Beliebte Workflow-Vorlagen (9 sofort nutzbare Ketten)',
    templatesSubheading: 'Klicken, um Schritte samt Beispieldaten direkt im Builder zu laden.',
    useTemplateBtn: 'Vorlage nutzen',
    customTabTitle: 'Eigene Pipeline',
    customTabSubtitle: '25+ Bild-, Text-, CSV-, Markdown-, JSON-, YAML- & Security-Schritte verketten',
    customizePresetBtn: 'Anpassen',
  },
  hi: {
    heroTitle: 'मल्टी-टूल वर्कफ़्लो Pipelines',
    heroSubtitle: 'ब्राउज़र मेमोरी में एक क्लिक में कई लोकल टूल्स को क्रम से चलाएं, बिना किसी अपलोड के।',
    browseTools: '271 टूल देखें',
    mcpInfo: 'MCP सर्वर जानकारी',
    chooseImage: 'इमेज चुनें',
    trySample: 'सैंपल आज़माएं (2200px PNG)',
    openSingleTool: 'सिंगल टूल खोलें',
    templatesHeading: 'लोकप्रिय वर्कफ़्लो टेम्पलेट्स (9 तैयार श्रृंखलाएं)',
    templatesSubheading: 'बिल्डर में चरण और सैंपल डेटा तुरंत लोड करने के लिए किसी भी कार्ड पर क्लिक करें।',
    useTemplateBtn: 'टेम्पलेट उपयोग करें',
    customTabTitle: 'कस्टम पाइपलाइन',
    customTabSubtitle: '25+ इमेज, टेक्स्ट, CSV, Markdown, JSON, YAML और सुरक्षा चरणों को जोड़ें',
    customizePresetBtn: 'कस्टमाइज़ करें',
  },
  ar: {
    badge: 'مسارات عمل متعددة · 0 بايت مرفوعة',
    heroTitle: 'مسارات العمل المتسلسلة Pipelines',
    heroSubtitle: 'اسحب ملفاً أو الصق النص لتنفيذ عدة أدوات متتالية بنقرة واحدة محلياً داخل متصفحك دون رفع.',
    browseTools: 'تصفح 271 أداة',
    mcpInfo: 'معلومات خادم MCP',
    choosePreset: 'اختر مسار عمل جاهزاً',
    chooseImage: 'اختر صورة',
    trySample: 'جرّب صورة تجريبية (2200px)',
    downloadBtn: 'تنزيل',
    uploadFile: 'رفع ملف',
    uploadJson: 'رفع JSON',
    resetSample: 'استعادة المثال',
    run4Step: 'تشغيل المسار (4 خطوات)',
    run3Step: 'تشغيل المسار (3 خطوات)',
    openSingleTool: 'فتح الأداة المفردة',
    includedHeading: 'المسارات المحلية المضمنة',
    templatesHeading: 'قوالب مسارات العمل الشائعة (9 مسارات جاهزة)',
    templatesSubheading: 'انقر على أي قالب لتحميل الخطوات والنموذج التجريبي وتشغيله فوراً.',
    useTemplateBtn: 'استخدام القالب',
    faqHeading: 'الأسئلة الشائعة',
    customTabTitle: 'مسار مخصص',
    customTabSubtitle: 'رتّب أكثر من 25 خطوة للصور والنصوص وCSV وMarkdown وJSON وYAML والأمان',
    customizePresetBtn: 'تخصيص',
  },
  he: {
    badge: 'תהליכי עבודה מקומיים · 0 העלאות',
    heroTitle: 'צינורות עבודה מרובי־כלים (Pipelines)',
    heroSubtitle: 'גררו קובץ או הדביקו טקסט להרצת שרשרת עיבודים מקומית בדפדפן בלחיצה אחת וללא העלאה לשרת.',
    browseTools: 'לכל 271 הכלים',
    mcpInfo: 'מידע על שרת MCP',
    choosePreset: 'בחרו תבנית עבודה',
    chooseImage: 'בחירת תמונה',
    trySample: 'טעינת דוגמה (2200px PNG)',
    downloadBtn: 'הורדה',
    uploadFile: 'העלאת קובץ',
    uploadJson: 'העלאת JSON',
    resetSample: 'איפוס לדוגמה',
    run4Step: 'הרצת 4 שלבים',
    run3Step: 'הרצת 3 שלבים',
    openSingleTool: 'פתיחת כלי בודד',
    includedHeading: 'תהליכי עבודה מקומיים כלולים',
    templatesHeading: 'תבניות עבודה פופולריות (9 שרשראות מוכנות)',
    templatesSubheading: 'לחצו על כל תבנית כדי לטעון את השלבים ונתוני הדוגמה ישירות לבונה.',
    useTemplateBtn: 'טען תבנית',
    faqHeading: 'שאלות נפוצות',
    customTabTitle: 'תהליך מותאם',
    customTabSubtitle: 'שרשרו מעל 25 שלבי תמונה, טקסט, CSV, Markdown, JSON, YAML ואבטחה',
    customizePresetBtn: 'התאמה אישית',
  },
  tr: {
    badge: 'ÇOKLU ARAÇ İŞ AKIŞLARI · 0 BAYT YÜKLEME',
    heroTitle: 'Çoklu Araç İş Akışı Pipelines',
    heroSubtitle: 'Tek bir dosya bırakın veya ham veri yapıştırın; çok adımlı işlemleri tek tıklamayla tamamen tarayıcınızda çalıştırın.',
    browseTools: '271 Aracı Keşfet',
    mcpInfo: 'MCP Sunucu Bilgisi',
    choosePreset: 'Bir iş akışı seçin',
    chooseImage: 'Görsel Seç',
    trySample: 'Örnek Dene (2200px PNG)',
    downloadBtn: 'İndir',
    uploadFile: 'Dosya Yükle',
    uploadJson: 'JSON Yükle',
    resetSample: 'Örneğe Sıfırla',
    run4Step: '4 Adımı Çalıştır',
    run3Step: '3 Adımı Çalıştır',
    openSingleTool: 'Tekli aracı aç',
    includedHeading: 'Yerleşik yerel iş akışları',
    templatesHeading: 'Popüler İş Akışı Şablonları (9 Hazır Zincir)',
    templatesSubheading: 'Adımları ve örnek veriyi tek tıkla düzenleyiciye yükleyip anında çalıştırın.',
    useTemplateBtn: 'Şablonu Kullan',
    faqHeading: 'Sık sorulan sorular',
    customTabTitle: 'Özel İş Akışı',
    customTabSubtitle: '25+ görsel, metin, CSV, Markdown, JSON, YAML ve güvenlik adımını zincirleyin',
    customizePresetBtn: 'Özelleştir',
  },
  pt: {
    badge: 'FLUXOS MULTI-FERRAMENTA · 0 BYTES ENVIADOS',
    heroTitle: 'Fluxos de Trabalho Pipelines',
    heroSubtitle: 'Solte um arquivo ou cole seus dados para encadear várias ferramentas na memória local do navegador em um único clique.',
    browseTools: 'Explorar 271 ferramentas',
    mcpInfo: 'Info do Servidor MCP',
    choosePreset: 'Escolher fluxo predefinido',
    chooseImage: 'Escolher imagem',
    trySample: 'Testar exemplo (2200px PNG)',
    generatingSample: 'Gerando imagem de exemplo 2200px…',
    maxWidthLabel: 'Largura máxima (px)',
    qualityLabel: 'Qualidade WebP',
    allowAnimatedLabel: 'Extrair primeiro quadro como estático (permitir GIF / WebP / APNG animado)',
    dropHint: 'Solte 1 PNG, JPG, WebP ou GIF estático para otimizar em 3 etapas locais',
    dropSubhint: 'Redimensionar -> Remover EXIF/GPS -> WebP · Zero uploads',
    readyPrefix: 'Pronto',
    downloadBtn: 'Baixar',
    uploadFile: 'Carregar arquivo',
    uploadJson: 'Carregar .json',
    resetSample: 'Restaurar exemplo',
    run4Step: 'Executar limpeza em 4 etapas',
    run3Step: 'Executar conversão em 3 etapas',
    inputModeLabel: 'Modo de entrada',
    caseInsensitiveLabel: 'Ignorar maiúsculas ao deduplicar',
    targetFormatLabel: 'Formato de saída',
    rawTextLabel: 'Entrada de HTML / texto bruto',
    cleanedTextLabel: 'Saída limpa',
    rawJsonLabel: 'Entrada JSON bruta',
    convertedOutputLabel: 'Saída convertida',
    openSingleTool: 'Abrir ferramenta',
    calloutTitle: 'Por que encadear no navegador supera ferramentas na nuvem',
    calloutBody: 'Cada etapa passa os dados diretamente pela memória (Canvas 2D, limpeza sem DOM e js-yaml), sem reenviar imagens ou configurações sensíveis.',
    includedHeading: '3 fluxos locais integrados',
    templatesHeading: 'Modelos Populares de Fluxo (9 Cadeias Prontas)',
    templatesSubheading: 'Clique em qualquer modelo para carregar as etapas e dados de exemplo no construtor.',
    useTemplateBtn: 'Usar modelo',
    faqHeading: 'Perguntas frequentes',
    customTabTitle: 'Fluxo personalizado',
    customTabSubtitle: 'Encadeie 25+ etapas de imagem, texto, CSV, Markdown, JSON, YAML e segurança',
    customizePresetBtn: 'Personalizar',
  },
  ko: {
    badge: '다중 도구 워크플로우 · 0바이트 업로드',
    heroTitle: '다중 도구 워크플로우 Pipelines',
    heroSubtitle: '파일 하나를 놓거나 원본 데이터를 붙여넣어 브라우저 메모리 안에서 클릭 한 번으로 여러 단계를 연속 처리하세요.',
    browseTools: '271개 도구 둘러보기',
    mcpInfo: 'MCP 서버 안내',
    choosePreset: '프리셋 워크플로우 선택',
    chooseImage: '이미지 파일 선택',
    trySample: '샘플 이미지 테스트 (2200px PNG)',
    generatingSample: '2200px 샘플 생성 중…',
    maxWidthLabel: '최대 너비 (px)',
    qualityLabel: 'WebP 품질',
    allowAnimatedLabel: '첫 프레임을 정적 이미지로 추출 (애니메이션 GIF / WebP / APNG 허용)',
    dropHint: 'PNG, JPG, WebP 또는 정적 GIF 파일 1개를 놓아 3단계 로컬 최적화 실행',
    dropSubhint: '크기 조정 -> EXIF/GPS 제거 -> WebP 변환 · 업로드 없음',
    readyPrefix: '준비됨',
    downloadBtn: '다운로드',
    uploadFile: '파일 불러오기',
    uploadJson: '.json 불러오기',
    resetSample: '샘플로 초기화',
    run4Step: '4단계 정리 실행',
    run3Step: '3단계 변환 실행',
    inputModeLabel: '입력 감지 모드',
    caseInsensitiveLabel: '중복 제거 시 대소문자 무시',
    targetFormatLabel: '대상 출력 형식',
    rawTextLabel: '원본 HTML / 비정형 텍스트 입력',
    cleanedTextLabel: '정리된 출력',
    rawJsonLabel: '원본 JSON 입력',
    convertedOutputLabel: '변환된 출력',
    openSingleTool: '단일 도구 열기',
    calloutTitle: '브라우저 내 로컬 파이프라인이 클라우드 도구보다 나은 이유',
    calloutBody: '모든 중간 결과가 메모리(Canvas 2D, 로컬 텍스트 정제, js-yaml)에서 바로 전달되어 이미지나 민감한 설정을 반복 업로드할 필요가 없습니다.',
    includedHeading: '내장된 3가지 원클릭 로컬 파이프라인',
    templatesHeading: '자주 쓰는 워크플로우 템플릿 (9개 즉시 실행 체인)',
    templatesSubheading: '카드를 클릭하면 단계와 샘플 데이터가 빌더에 로드되며 텍스트/데이터 흐름은 바로 실행됩니다.',
    useTemplateBtn: '템플릿 사용',
    faqHeading: '자주 묻는 질문',
    customTabTitle: '사용자 정의 워크플로우',
    customTabSubtitle: '25개 이상의 이미지, 텍스트, CSV, Markdown, JSON, YAML 및 보안 단계 연결',
    customizePresetBtn: '맞춤 편집',
  },
};

type ActivePipelineTab = PipelinePresetId | 'custom';

function getPresetIcon(id: PipelinePresetId) {
  if (id === 'web-ready-image-pack') return ImageIcon;
  if (id === 'clean-text-pipeline') return FileText;
  return FileCode2;
}

export const PipelinesPage: React.FC = () => {
  const { settings, showToast } = useApp();
  const locale = settings.locale;
  const copy: PipelinesCopy = { ...EN_PIPELINES_COPY, ...(PIPELINES_COPY[locale] ?? {}) };
  const [searchParams, setSearchParams] = useSearchParams();

  const rawPreset = searchParams.get('preset');
  const rawTemplate = searchParams.get('template');
  const validTemplateId = isValidTemplateId(rawTemplate) ? rawTemplate : null;
  const activePreset: ActivePipelineTab =
    rawPreset === 'custom' || validTemplateId !== null
      ? 'custom'
      : isValidPresetId(rawPreset)
        ? rawPreset
        : 'web-ready-image-pack';

  const [forkedCustom, setForkedCustom] = useState<{
    definition: CustomPipelineDefinition;
    nonce: number;
  } | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<{
    id: WorkflowTemplateId;
    nonce: number;
  } | null>(() => (validTemplateId ? { id: validTemplateId, nonce: 1 } : null));
  const [galleryCategory, setGalleryCategory] = useState<TemplateCategoryFilter>('all');
  const lastHandledUrlTemplateRef = useRef<WorkflowTemplateId | null>(validTemplateId);

  useEffect(() => {
    if (validTemplateId && validTemplateId !== lastHandledUrlTemplateRef.current) {
      lastHandledUrlTemplateRef.current = validTemplateId;
      setForkedCustom(null);
      setSelectedTemplate((prev) => ({
        id: validTemplateId,
        nonce: (prev?.nonce ?? 0) + 1,
      }));
    } else if (!validTemplateId) {
      lastHandledUrlTemplateRef.current = null;
    }
  }, [validTemplateId]);

  const pageMeta =
    seoContent.locales[locale]?.staticPages?.pipelines ??
    seoContent.locales.en.staticPages.pipelines;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/pipelines/',
    locale,
    ogImage: '/og/default.png',
  });

  // --------------------------------------------------------------------------
  // Preset 1 state: Web-Ready Image Pack
  // --------------------------------------------------------------------------
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [maxWidth, setMaxWidth] = useState<ImageMaxWidth>(1600);
  const [quality, setQuality] = useState<number>(82);
  const [allowAnimatedFirstFrame, setAllowAnimatedFirstFrame] = useState<boolean>(false);
  const [imageDragging, setImageDragging] = useState<boolean>(false);
  const [sampleGenerating, setSampleGenerating] = useState<boolean>(false);
  const [imageResult, setImageResult] = useState<ImagePipelineResult | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imageRunSeqRef = useRef<number>(0);
  const notifyNextImageRunRef = useRef<boolean>(false);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!imageFile) return;
    const seq = ++imageRunSeqRef.current;
    const shouldToast = notifyNextImageRunRef.current;
    notifyNextImageRunRef.current = false;

    void runImagePipeline(imageFile, { maxWidth, quality, allowAnimatedFirstFrame })
      .then((res) => {
        if (seq !== imageRunSeqRef.current) return;
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const nextUrl = URL.createObjectURL(res.outputBlob);
        previewUrlRef.current = nextUrl;
        setImagePreviewUrl(nextUrl);
        setImageResult(res);
        setImageError(null);
        if (shouldToast) {
          showToast(`Executed 3-step image pipeline on ${imageFile.name}`);
        }
      })
      .catch((err) => {
        if (seq !== imageRunSeqRef.current) return;
        setImageError(err instanceof Error ? err.message : String(err));
      });
  }, [imageFile, maxWidth, quality, allowAnimatedFirstFrame, showToast]);

  const handleLoadImageFile = (file: File) => {
    notifyNextImageRunRef.current = true;
    setImageError(null);
    setImageFile(file);
  };

  const handleTrySampleImage = async () => {
    try {
      setSampleGenerating(true);
      const sample = await generateSampleHeroImage();
      notifyNextImageRunRef.current = true;
      setImageError(null);
      setImageFile(sample);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : String(err));
    } finally {
      setSampleGenerating(false);
    }
  };

  // --------------------------------------------------------------------------
  // Preset 2 state: Clean Text Pipeline
  // --------------------------------------------------------------------------
  const [textInput, setTextInput] = useState<string>(DEFAULT_TEXT_SAMPLE);
  const [textMode, setTextMode] = useState<TextInputMode>('auto');
  const [caseInsensitiveDedup, setCaseInsensitiveDedup] = useState<boolean>(false);
  const [textResult, setTextResult] = useState<TextPipelineResult>(() =>
    runTextPipeline(DEFAULT_TEXT_SAMPLE, { inputMode: 'auto', caseInsensitiveDedup: false })
  );
  const textUploadRef = useRef<HTMLInputElement>(null);

  const executeText = useCallback(
    (input: string, mode: TextInputMode, dedupCI: boolean, notify = false) => {
      const res = runTextPipeline(input, { inputMode: mode, caseInsensitiveDedup: dedupCI });
      setTextResult(res);
      if (notify) showToast('4-step Clean Text Pipeline complete');
    },
    [showToast]
  );

  // --------------------------------------------------------------------------
  // Preset 3 state: Dev JSON Pipeline
  // --------------------------------------------------------------------------
  const [jsonInput, setJsonInput] = useState<string>(DEFAULT_JSON_SAMPLE);
  const [jsonTargetFormat, setJsonTargetFormat] = useState<JsonTargetFormat>('yaml');
  const [jsonResult, setJsonResult] = useState<JsonPipelineResult | null>(() => {
    try {
      return runJsonPipeline(DEFAULT_JSON_SAMPLE, { targetFormat: 'yaml' });
    } catch {
      return null;
    }
  });
  const [jsonError, setJsonError] = useState<string | null>(null);
  const jsonUploadRef = useRef<HTMLInputElement>(null);

  const executeJson = useCallback(
    (raw: string, fmt: JsonTargetFormat, notify = false) => {
      try {
        const res = runJsonPipeline(raw, { targetFormat: fmt });
        setJsonResult(res);
        setJsonError(null);
        if (notify) showToast(`Converted JSON -> ${res.formatLabel}`);
      } catch (err) {
        setJsonResult(null);
        setJsonError(err instanceof Error ? err.message : String(err));
      }
    },
    [showToast]
  );

  const selectPreset = (id: ActivePipelineTab) => {
    if (id !== 'custom') {
      setForkedCustom(null);
      setSelectedTemplate(null);
      lastHandledUrlTemplateRef.current = null;
    }
    if (id === 'web-ready-image-pack') {
      setSearchParams({}, { replace: false });
    } else {
      setSearchParams({ preset: id }, { replace: false });
    }
  };

  const handleCustomizePreset = (presetId: PipelinePresetId) => {
    const forked = createCustomFromPreset(presetId);
    setSelectedTemplate(null);
    lastHandledUrlTemplateRef.current = null;
    setForkedCustom((prev) => ({
      definition: forked,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    selectPreset('custom');
  };

  const handleSelectTemplate = (templateId: WorkflowTemplateId) => {
    lastHandledUrlTemplateRef.current = templateId;
    setForkedCustom(null);
    setSelectedTemplate((prev) => ({
      id: templateId,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    setSearchParams({ preset: 'custom', template: templateId }, { replace: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBuilderTemplateApplied = useCallback(
    (templateId: WorkflowTemplateId) => {
      lastHandledUrlTemplateRef.current = templateId;
      setSearchParams({ preset: 'custom', template: templateId }, { replace: false });
    },
    [setSearchParams]
  );

  const galleryCategoryLabels =
    WORKFLOW_TEMPLATE_CATEGORY_LABELS[locale] ?? WORKFLOW_TEMPLATE_CATEGORY_LABELS.en;

  const activePresetMeta = PIPELINE_PRESETS.find((p) => p.id === activePreset) ?? PIPELINE_PRESETS[0];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero Header */}
      <section className="brutal-card space-y-4 p-6 sm:p-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] px-3 py-1 font-mono text-[11px] font-bold uppercase text-[var(--accent)]">
            <Workflow className="h-3.5 w-3.5" />
            <span>{copy.badge}</span>
          </span>
        </div>
        <h1 className="display-heading text-3xl text-[var(--ink)] sm:text-4xl">{copy.heroTitle}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-[var(--ink-2)] sm:text-[15px]">
          {copy.heroSubtitle}
        </p>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Link to={localePath(locale, '/')} className="brutal-btn text-xs">
            <span>{copy.browseTools}</span>
          </Link>
          <Link to={localePath(locale, '/mcp/')} className="brutal-btn text-xs">
            <Terminal className="h-3.5 w-3.5" />
            <span>{copy.mcpInfo}</span>
          </Link>
        </div>
      </section>

      {/* Preset Selector Tabs */}
      <section className="space-y-3">
        <div className="mono-label text-[var(--ink-3)]">{copy.choosePreset}</div>
        <div
          role="tablist"
          aria-label={copy.choosePreset}
          className="grid gap-3 md:grid-cols-2 lg:grid-cols-4"
        >
          {PIPELINE_PRESETS.map((preset) => {
            const Icon = getPresetIcon(preset.id);
            const selected = preset.id === activePreset;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectPreset(preset.id)}
                className={`cursor-pointer rounded-[16px] border p-4 text-start transition-all ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--sh)]'
                    : 'border-[var(--line-mid)] bg-[var(--surface)] shadow-[var(--sh-sm)] hover:-translate-y-0.5 hover:border-[var(--accent)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border ${
                      selected
                        ? 'border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink-2)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm font-bold text-[var(--ink)]">{preset.title}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">{preset.subtitle}</p>
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={activePreset === 'custom'}
            onClick={() => selectPreset('custom')}
            className={`cursor-pointer rounded-[16px] border p-4 text-start transition-all ${
              activePreset === 'custom'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-[var(--sh)]'
                : 'border-[var(--line-mid)] bg-[var(--surface)] shadow-[var(--sh-sm)] hover:-translate-y-0.5 hover:border-[var(--accent)]'
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] border ${
                  activePreset === 'custom'
                    ? 'border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink-2)]'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold text-[var(--ink)]">{copy.customTabTitle}</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
              {copy.customTabSubtitle}
            </p>
          </button>
        </div>
      </section>

      {/* Active Workspace Card */}
      <section className="brutal-card space-y-5 p-5 sm:p-6">
        {/* Preset 1: Web-Ready Image Pack */}
        {activePreset === 'web-ready-image-pack' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                  {activePresetMeta.title}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-2)]">{activePresetMeta.subtitle}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLoadImageFile(f);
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
                  onClick={() => handleCustomizePreset('web-ready-image-pack')}
                  className="brutal-btn text-xs"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{copy.customizePresetBtn}</span>
                </button>
              </div>
            </div>

            {/* Image Options */}
            <div className="grid gap-4 rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">
                  {copy.maxWidthLabel}
                </span>
                <select
                  aria-label={copy.maxWidthLabel}
                  value={maxWidth}
                  onChange={(e) => setMaxWidth(Number(e.target.value) as ImageMaxWidth)}
                  className="brutal-select w-full"
                >
                  <option value={1600}>1600 px (Hero / Blog)</option>
                  <option value={1200}>1200 px (Article / OG)</option>
                  <option value={800}>800 px (Thumbnails)</option>
                  <option value={2400}>2400 px (High-DPI)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">
                  {copy.qualityLabel}: {quality}%
                </span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={1}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--accent)]"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[var(--ink-2)] sm:col-span-2 lg:col-span-1">
                <input
                  type="checkbox"
                  checked={allowAnimatedFirstFrame}
                  onChange={(e) => setAllowAnimatedFirstFrame(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>{copy.allowAnimatedLabel}</span>
              </label>
            </div>

            {/* Image Dropzone */}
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
                if (f) handleLoadImageFile(f);
              }}
              className={`cursor-pointer rounded-[14px] border-2 border-dashed px-4 py-8 text-center transition-colors ${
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
                <PipelineKpiStrip kpis={imageResult.kpis} />
                <PipelineTraceList
                  traces={imageResult.traces}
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
                        showToast(`Saved ${imageResult.outputFilename}`);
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
          </>
        )}

        {/* Preset 2: Clean Text Pipeline */}
        {activePreset === 'clean-text-pipeline' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                  {activePresetMeta.title}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-2)]">{activePresetMeta.subtitle}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={textUploadRef}
                  type="file"
                  accept=".txt,.html,.htm,.md,.xml,.csv,.log"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const raw = await f.text();
                      setTextInput(raw);
                      executeText(raw, textMode, caseInsensitiveDedup, true);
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
                  <span>{copy.uploadFile}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTextInput(DEFAULT_TEXT_SAMPLE);
                    executeText(DEFAULT_TEXT_SAMPLE, textMode, caseInsensitiveDedup, true);
                  }}
                  className="brutal-btn text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{copy.resetSample}</span>
                </button>
                <button
                  type="button"
                  onClick={() => executeText(textInput, textMode, caseInsensitiveDedup, true)}
                  className="brutal-btn brutal-btn-primary text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{copy.run4Step}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCustomizePreset('clean-text-pipeline')}
                  className="brutal-btn text-xs"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{copy.customizePresetBtn}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-4">
              <label className="block min-w-[220px] flex-1 space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">
                  {copy.inputModeLabel}
                </span>
                <select
                  aria-label={copy.inputModeLabel}
                  value={textMode}
                  onChange={(e) => {
                    const nextMode = e.target.value as TextInputMode;
                    setTextMode(nextMode);
                    executeText(textInput, nextMode, caseInsensitiveDedup);
                  }}
                  className="brutal-select w-full"
                >
                  <option value="auto">Auto-detect (HTML / Plain Text)</option>
                  <option value="plain">Plain Text (preserve &lt; &gt; &amp; tags)</option>
                  <option value="html">Strip HTML &amp; Decode Entities</option>
                </select>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 pt-4 text-xs font-semibold text-[var(--ink-2)]">
                <input
                  type="checkbox"
                  checked={caseInsensitiveDedup}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCaseInsensitiveDedup(checked);
                    executeText(textInput, textMode, checked);
                  }}
                  className="h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>{copy.caseInsensitiveLabel}</span>
              </label>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="pipeline-text-input"
                  className="block font-mono text-xs font-bold text-[var(--ink-2)]"
                >
                  {copy.rawTextLabel}
                </label>
                <textarea
                  id="pipeline-text-input"
                  rows={10}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  className="brutal-input w-full font-mono text-xs leading-relaxed"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pipeline-text-output"
                    className="block font-mono text-xs font-bold text-[var(--ink-2)]"
                  >
                    {copy.cleanedTextLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <CopyButton text={textResult.outputText} />
                    <DownloadButton
                      getBlob={() =>
                        textResult.outputText
                          ? new Blob([textResult.outputText], { type: 'text/plain;charset=utf-8' })
                          : null
                      }
                      filename="cleaned-pipeline.txt"
                      disabled={!textResult.outputText}
                    />
                  </div>
                </div>
                <textarea
                  id="pipeline-text-output"
                  rows={10}
                  readOnly
                  value={textResult.outputText}
                  className="brutal-input w-full bg-[var(--surface-2)] font-mono text-xs leading-relaxed"
                />
              </div>
            </div>

            <PipelineKpiStrip kpis={textResult.kpis} />
            <PipelineTraceList
              traces={textResult.traces}
              locale={locale}
              openSingleToolLabel={copy.openSingleTool}
            />
          </>
        )}

        {/* Preset 3: Dev JSON Pipeline */}
        {activePreset === 'dev-json-pipeline' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                  {activePresetMeta.title}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-2)]">{activePresetMeta.subtitle}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={jsonUploadRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const raw = await f.text();
                      setJsonInput(raw);
                      executeJson(raw, jsonTargetFormat, true);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => jsonUploadRef.current?.click()}
                  className="brutal-btn text-xs"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{copy.uploadJson}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJsonInput(DEFAULT_JSON_SAMPLE);
                    executeJson(DEFAULT_JSON_SAMPLE, jsonTargetFormat, true);
                  }}
                  className="brutal-btn text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{copy.resetSample}</span>
                </button>
                <button
                  type="button"
                  onClick={() => executeJson(jsonInput, jsonTargetFormat, true)}
                  className="brutal-btn brutal-btn-primary text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{copy.run3Step}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCustomizePreset('dev-json-pipeline')}
                  className="brutal-btn text-xs"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{copy.customizePresetBtn}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-4">
              <label className="block min-w-[240px] max-w-sm flex-1 space-y-1">
                <span className="block text-xs font-bold text-[var(--ink-2)]">
                  {copy.targetFormatLabel}
                </span>
                <select
                  aria-label={copy.targetFormatLabel}
                  value={jsonTargetFormat}
                  onChange={(e) => {
                    const nextFmt = e.target.value as JsonTargetFormat;
                    setJsonTargetFormat(nextFmt);
                    executeJson(jsonInput, nextFmt, true);
                  }}
                  className="brutal-select w-full"
                >
                  <option value="yaml">Convert to YAML</option>
                  <option value="csv">Convert to CSV</option>
                  <option value="json">Canonical Sorted JSON</option>
                </select>
              </label>
            </div>

            {jsonError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] border border-[var(--danger)] bg-rose-500/10 p-3.5 text-xs font-semibold text-[var(--danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{jsonError}</span>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="pipeline-json-input"
                  className="block font-mono text-xs font-bold text-[var(--ink-2)]"
                >
                  {copy.rawJsonLabel}
                </label>
                <textarea
                  id="pipeline-json-input"
                  rows={11}
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  className="brutal-input w-full font-mono text-xs leading-relaxed"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="pipeline-json-output"
                    className="block font-mono text-xs font-bold text-[var(--ink-2)]"
                  >
                    {copy.convertedOutputLabel}
                  </label>
                  <div className="flex items-center gap-2">
                    <CopyButton text={jsonResult?.outputText ?? ''} />
                    <DownloadButton
                      getBlob={() =>
                        jsonResult?.outputText
                          ? new Blob([jsonResult.outputText], { type: jsonResult.outputMime })
                          : null
                      }
                      filename={jsonResult?.outputFilename ?? 'briktools-pipeline.txt'}
                      disabled={!jsonResult?.outputText || Boolean(jsonError)}
                    />
                  </div>
                </div>
                <textarea
                  id="pipeline-json-output"
                  rows={11}
                  readOnly
                  value={jsonResult?.outputText ?? ''}
                  className="brutal-input w-full bg-[var(--surface-2)] font-mono text-xs leading-relaxed"
                />
              </div>
            </div>

            {jsonResult && !jsonError && (
              <>
                <PipelineKpiStrip kpis={jsonResult.kpis} />
                <PipelineTraceList
                  traces={jsonResult.traces}
                  locale={locale}
                  openSingleToolLabel={copy.openSingleTool}
                />
              </>
            )}
          </>
        )}

        {/* Custom Pipeline Builder */}
        {activePreset === 'custom' && (
          <CustomPipelineBuilder
            locale={locale}
            externalFork={forkedCustom}
            externalTemplate={selectedTemplate}
            onTemplateApplied={handleBuilderTemplateApplied}
          />
        )}
      </section>

      {/* Educational Callout */}
      <section className="brutal-card border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[var(--accent-soft)] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" />
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-[var(--ink)]">{copy.calloutTitle}</h2>
            <p className="text-xs leading-relaxed text-[var(--ink-2)] sm:text-sm">
              {copy.calloutBody}
            </p>
            <div className="font-mono text-[11px] font-semibold text-[var(--ink-3)]">
              {BRAND.name} Engineering · 100% Client-Side
            </div>
          </div>
        </div>
      </section>

      {/* Included 1-click Local Pipelines Overview */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">
          {copy.includedHeading}
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {PIPELINE_PRESETS.map((preset) => (
            <div key={preset.id} className="brutal-card flex flex-col justify-between gap-4 p-4">
              <div className="space-y-2.5">
                <div>
                  <h3 className="text-sm font-bold text-[var(--ink)]">{preset.title}</h3>
                  <p className="mt-0.5 text-xs text-[var(--ink-2)]">{preset.subtitle}</p>
                </div>
                <ol className="space-y-2">
                  {preset.steps.map((st, idx) => (
                    <li
                      key={`${preset.id}-${idx}`}
                      className="rounded-[10px] border border-[var(--line-soft)] bg-[var(--field)] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[var(--ink)]">
                          {idx + 1}. {st.title}
                        </span>
                        <Link
                          to={localePath(locale, `/tools/${st.toolSlug}/`)}
                          className="font-mono text-[11px] font-semibold text-[var(--accent)] hover:underline"
                        >
                          {st.toolSlug}
                        </Link>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--ink-2)]">{st.description}</p>
                    </li>
                  ))}
                </ol>
              </div>
              <button
                type="button"
                onClick={() => {
                  selectPreset(preset.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="brutal-btn w-full justify-center text-xs"
              >
                <span>{preset.title}</span>
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Popular Workflow Templates Gallery (9 Ready-to-Use Chains) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">
              {copy.templatesHeading}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-2)]">{copy.templatesSubheading}</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'images', 'text', 'data', 'security'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setGalleryCategory(cat)}
                className={`cursor-pointer rounded-full border px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                  galleryCategory === cat
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--line-mid)] bg-[var(--field)] text-[var(--ink-2)] hover:border-[var(--accent)]'
                }`}
              >
                {galleryCategoryLabels[cat]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WORKFLOW_TEMPLATES.filter(
            (tpl) => galleryCategory === 'all' || tpl.category === galleryCategory
          ).map((tpl) => {
            const tplCopy = getLocalizedTemplateCopy(locale, tpl.id);
            return (
              <div key={tpl.id} className="brutal-card flex flex-col justify-between gap-4 p-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--ink)]">{tplCopy.title}</h3>
                    <span className="shrink-0 rounded-full border border-[var(--line-mid)] bg-[var(--field)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-2)]">
                      {galleryCategoryLabels[tpl.category]}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--ink-2)]">{tplCopy.subtitle}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {tpl.steps.map((st, idx) => (
                      <span
                        key={`${tpl.id}-chip-${idx}`}
                        className="rounded-[8px] border border-[var(--line-soft)] bg-[var(--field)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--ink-2)]"
                      >
                        {idx + 1}. {getLocalizedStepName(locale, st.type)}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectTemplate(tpl.id)}
                  className="brutal-btn brutal-btn-primary w-full justify-center text-xs"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{copy.useTemplateBtn}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-[var(--ink)]">{copy.faqHeading}</h2>
        <div className="space-y-2">
          {copy.faqs.map((item) => (
            <details
              key={item.q}
              className="group brutal-card overflow-hidden p-4 [&_summary::-webkit-details-marker]:hidden"
            >
              <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-bold text-[var(--ink)]">
                <span>{item.q}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-[var(--ink-3)] transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-2)]">{item.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
};

export default PipelinesPage;
