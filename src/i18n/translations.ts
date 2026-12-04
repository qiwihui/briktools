import type { LocaleCode } from '../types/tool';

export const LOCALES: { code: LocaleCode; label: string; native: string }[] = [
  { code: 'en', label: 'EN', native: 'English' },
  { code: 'zh', label: 'ZH', native: '中文' },
  { code: 'ja', label: 'JA', native: '日本語' },
  { code: 'es', label: 'ES', native: 'Español' },
  { code: 'fr', label: 'FR', native: 'Français' },
  { code: 'de', label: 'DE', native: 'Deutsch' },
  { code: 'hi', label: 'HI', native: 'हिन्दी' },
  { code: 'ar', label: 'AR', native: 'العربية' },
];

type TranslationDict = {
  dashboard: string;
  heroEyebrow: string;
  heroTitle1: string;
  heroTitle2: string;
  heroHighlight: string;
  heroSubtitle: string;
  dropTitle: string;
  dropSubtitle: string;
  chooseFile: string;
  nothingLeaves: string;
  toolsCountLabel: string;
  categoriesCountLabel: string;
  uploadsCountLabel: string;
  quickActions: string;
  yourWorkspace: string;
  mostUsed: string;
  browseAll: string;
  localBadge: string;
  localTitle: string;
  localDesc: string;
  howItWorks: string;
  searchPlaceholder: string;
  home: string;
  browse: string;
  recent: string;
  favorites: string;
  settings: string;
  privacy: string;
  contact: string;
  career: string;
  buyCoffee: string;
  related: string;
  runsInBrowser: string;
  allTools: string;
  recommended: string;
  popular: string;
  recentlyUsed: string;
  az: string;
  howToUse: string;
  faqTitle: string;
  openWith: string;
};

const EN: TranslationDict = {
  dashboard: 'Dashboard',
  heroEyebrow: 'JELLY TOOLS · RUNS IN YOUR BROWSER',
  heroTitle1: 'EVERYTHING',
  heroTitle2: 'YOU NEED.',
  heroHighlight: 'RIGHT IN YOUR BROWSER.',
  heroSubtitle: 'Images. PDFs. Data. Code. Files. All processed directly inside your browser, your files never leave this device.',
  dropTitle: 'DROP ANYTHING',
  dropSubtitle: "We'll figure out what it is.",
  chooseFile: 'Choose file',
  nothingLeaves: 'NOTHING LEAVES THIS DEVICE',
  toolsCountLabel: 'TOOLS',
  categoriesCountLabel: 'CATEGORIES',
  uploadsCountLabel: 'UPLOADS',
  quickActions: 'Quick actions',
  yourWorkspace: 'Your workspace',
  mostUsed: 'Most used',
  browseAll: 'Browse 546 tools',
  localBadge: 'LOCAL',
  localTitle: 'Processing locally',
  localDesc: 'This operation runs inside your browser. Your file is not uploaded. No account, no server, no analytics tracking your files.',
  howItWorks: 'How it works →',
  searchPlaceholder: 'Search tools, categories, recent files…',
  home: 'Home',
  browse: 'Browse',
  recent: 'Recent',
  favorites: 'Favorites',
  settings: 'Settings',
  privacy: 'Privacy Center',
  contact: 'Contact',
  career: 'Career',
  buyCoffee: 'Buy me a coffee',
  related: 'Related',
  runsInBrowser: 'Runs in this browser · nothing uploaded',
  allTools: 'All tools',
  recommended: 'Recommended',
  popular: 'Popular',
  recentlyUsed: 'Recently used',
  az: 'A–Z',
  howToUse: 'How to use',
  faqTitle: 'Frequently asked questions',
  openWith: 'OPEN WITH',
};

const DICT: Record<LocaleCode, Partial<TranslationDict>> = {
  en: EN,
  zh: {
    dashboard: '工作台',
    heroEyebrow: 'JELLY TOOLS · 纯浏览器本地运行',
    heroTitle1: '你需要的工具',
    heroTitle2: '一应俱全。',
    heroHighlight: '全部在浏览器内完成。',
    heroSubtitle: '图片、PDF、数据、代码与文件处理全部在你的设备本地运行，文件从不离开你的浏览器。',
    dropTitle: '拖入任意文件',
    dropSubtitle: '自动识别文件类型并直达对应工具',
    chooseFile: '选择文件',
    nothingLeaves: '文件不会离开此设备',
    toolsCountLabel: '个工具',
    categoriesCountLabel: '个分类',
    uploadsCountLabel: '次上传',
    quickActions: '快捷入口',
    yourWorkspace: '我的工作区',
    mostUsed: '最常用工具',
    browseAll: '浏览全部 546 个工具',
    localBadge: '本地运行',
    localTitle: '完全本地处理',
    localDesc: '所有计算均在浏览器内完成，文件不会上传至任何服务器，无需账号。',
    howItWorks: '了解原理 →',
    searchPlaceholder: '搜索工具、分类或最近文件…',
    home: '首页',
    browse: '分类',
    recent: '最近',
    favorites: '收藏',
    settings: '设置',
    privacy: '隐私中心',
    contact: '联系',
    career: '职业推荐',
    buyCoffee: '请作者喝杯咖啡',
    related: '相关工具',
    runsInBrowser: '在当前浏览器本地运行 · 零上传',
    allTools: '全部工具',
    recommended: '推荐排序',
    popular: '热门排序',
    recentlyUsed: '最近使用',
    az: 'A–Z 排序',
    howToUse: '使用步骤',
    faqTitle: '常见问题',
    openWith: '打开方式',
  },
  ja: {
    dashboard: 'ダッシュボード',
    heroTitle1: '必要なツールを',
    heroTitle2: 'すべてここに。',
    heroHighlight: 'ブラウザだけで完結。',
    dropTitle: 'ファイルをドロップ',
    chooseFile: 'ファイルを選択',
    nothingLeaves: '端末から送信されません',
    toolsCountLabel: 'ツール',
    categoriesCountLabel: 'カテゴリ',
    uploadsCountLabel: 'アップロード',
    quickActions: 'クイックアクション',
    mostUsed: 'よく使うツール',
    browseAll: '546個のツールを見る',
    localBadge: 'ローカル',
    searchPlaceholder: 'ツール・カテゴリを検索…',
    home: 'ホーム',
    browse: '一覧',
    recent: '履歴',
    favorites: 'お気に入り',
    settings: '設定',
    privacy: 'プライバシー',
    contact: '連絡先',
  },
  es: {
    dashboard: 'Panel',
    heroTitle1: 'TODO LO QUE',
    heroTitle2: 'NECESITAS.',
    heroHighlight: 'DIRECTO EN TU NAVEGADOR.',
    dropTitle: 'SUELTA CUALQUIER ARCHIVO',
    chooseFile: 'Elegir archivo',
    nothingLeaves: 'NADA SALE DE ESTE DISPOSITIVO',
    toolsCountLabel: 'HERRAMIENTAS',
    categoriesCountLabel: 'CATEGORÍAS',
    uploadsCountLabel: 'SUBIDAS',
    localBadge: 'LOCAL',
    home: 'Inicio',
    browse: 'Explorar',
    recent: 'Recientes',
    favorites: 'Favoritos',
    settings: 'Ajustes',
  },
  fr: {
    dashboard: 'Tableau de bord',
    heroTitle1: 'TOUT CE DONT',
    heroTitle2: 'VOUS AVEZ BESOIN.',
    heroHighlight: 'DANS VOTRE NAVIGATEUR.',
    dropTitle: 'DÉPOSEZ N’IMPORTE QUOI',
    chooseFile: 'Choisir un fichier',
    nothingLeaves: 'RIEN NE QUITTE CET APPAREIL',
    localBadge: 'LOCAL',
    home: 'Accueil',
    browse: 'Parcourir',
    recent: 'Récents',
    favorites: 'Favoris',
    settings: 'Paramètres',
  },
  de: {
    dashboard: 'Übersicht',
    heroTitle1: 'ALLES WAS DU',
    heroTitle2: 'BRAUCHST.',
    heroHighlight: 'DIREKT IM BROWSER.',
    dropTitle: 'DATEI HIER ABLEGEN',
    chooseFile: 'Datei wählen',
    nothingLeaves: 'NICHTS VERLÄSST DIESES GERÄT',
    localBadge: 'LOKAL',
    home: 'Start',
    browse: 'Stöbern',
    recent: 'Verlauf',
    favorites: 'Favoriten',
    settings: 'Einstellungen',
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    dropTitle: 'कोई भी फ़ाइल यहाँ छोड़ें',
    chooseFile: 'फ़ाइल चुनें',
    nothingLeaves: 'कोई डेटा अपलोड नहीं होता',
    localBadge: 'लोकल',
    home: 'होम',
    browse: 'ब्राउज़',
    recent: 'हाल ही में',
    favorites: 'पसंदीदा',
    settings: 'सेटिंग्स',
  },
  ar: {
    dashboard: 'لوحة التحكم',
    heroTitle1: 'كل ما تحتاجه',
    heroTitle2: 'في مكان واحد.',
    heroHighlight: 'مباشرة داخل متصفحك.',
    dropTitle: 'اسحب أي ملف هنا',
    chooseFile: 'اختر ملفاً',
    nothingLeaves: 'لا يغادر أي ملف جهازك',
    toolsCountLabel: 'أداة',
    categoriesCountLabel: 'تصنيف',
    uploadsCountLabel: 'رفع',
    localBadge: 'محلي',
    home: 'الرئيسية',
    browse: 'تصفح',
    recent: 'الأخيرة',
    favorites: 'المفضلة',
    settings: 'الإعدادات',
  },
};

export function t(locale: LocaleCode, key: keyof TranslationDict): string {
  return DICT[locale]?.[key] ?? EN[key];
}

export function localePath(locale: LocaleCode, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (locale === 'en') return clean;
  return `/${locale}${clean === '/' ? '/' : clean}`;
}
