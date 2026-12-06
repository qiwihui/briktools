import seoContent from '../config/seo-content.json';
import type { CategoryId, LocaleCode, ToolDefinition } from '../types/tool';
import { getCategoryMeta, t } from './translations';

type LocalizedEntry = { title: string; description: string };
type NonEnLocale = Exclude<LocaleCode, 'en'>;
type FlagshipTable = Record<string, Partial<Record<NonEnLocale, LocalizedEntry>>>;

const FLAGSHIP_TOOLS: FlagshipTable = {
  'photo-editor': {
    zh: { title: '照片编辑器', description: '裁剪、调色、滤镜、标注与图层修图，全部在浏览器本地完成' },
    ja: { title: '写真エディター', description: '切り抜き、色調補正、フィルター、注釈をブラウザ内で編集' },
    es: { title: 'Editor de fotos', description: 'Recorta, ajusta color, aplica filtros y anota imágenes localmente' },
    fr: { title: 'Éditeur photo', description: 'Recadrez, retouchez, filtrez et annotez vos photos localement' },
    de: { title: 'Foto-Editor', description: 'Fotos lokal zuschneiden, anpassen, filtern und beschriften' },
    hi: { title: 'फ़ोटो संपादक', description: 'क्रॉप, रंग सुधार, फ़िल्टर और लेयर संपादन सीधे ब्राउज़र में' },
    ar: { title: 'محرر الصور', description: 'قص الصور وتعديل الألوان والفلاتر وإضافة الشروحات محلياً' },
    he: { title: 'עורך תמונות', description: 'חיתוך, התאמת צבעים, פילטרים והוספת הערות לתמונות מקומית בדפדפן' },
    tr: { title: 'Fotoğraf Düzenleyici', description: 'Kırpma, renk ayarı, filtreler ve katman düzenlemeyi tarayıcıda yerelde yapın' },
  },
  'screenshot-studio': {
    zh: { title: '截图美化工作室', description: '为截图添加系统窗口外框、阴影与背景渐变' },
    ja: { title: 'スクショスタジオ', description: 'スクリーンショットに背景・影・ウィンドウ枠を追加' },
    es: { title: 'Estudio de capturas', description: 'Enmarca capturas con fondos, sombras y marcos de ventana' },
    fr: { title: 'Studio captures', description: 'Encadrez vos captures avec fonds, ombres et fenêtres' },
    de: { title: 'Screenshot-Studio', description: 'Screenshots mit Rahmen, Schatten und Hintergründen versehen' },
    hi: { title: 'स्क्रीनशॉट स्टूडियो', description: 'बैकग्राउंड, शैडो और विंडो फ़्रेम के साथ स्क्रीनशॉट सजाएँ' },
    ar: { title: 'استوديو لقطات الشاشة', description: 'تأطير لقطات الشاشة بخلفيات وظلال وإطارات احترافية' },
    he: { title: 'סטודיו צילומי מסך', description: 'מסגור צילומי מסך עם רקעים, צלליות ומסגרות חלון מקצועיות' },
    tr: { title: 'Ekran Görüntüsü Stüdyosu', description: 'Ekran görüntülerini arka planlar, gölgeler ve pencere çerçeveleriyle süsleyin' },
  },
  'image-compress': {
    zh: { title: '图片压缩', description: '在浏览器内用 Canvas 2D 无损/有损压缩图片，文件零上传' },
    ja: { title: '画像圧縮', description: 'Canvas 2D を使ってブラウザ内で画像をローカル圧縮' },
    es: { title: 'Comprimir imagen', description: 'Comprime imágenes localmente en tu navegador sin subirlas' },
    fr: { title: 'Compresser image', description: 'Compressez vos images localement via Canvas 2D sans envoi' },
    de: { title: 'Bild komprimieren', description: 'Bilder lokal im Browser per Canvas 2D komprimieren' },
    hi: { title: 'इमेज कंप्रेसर', description: 'बिना अपलोड के ब्राउज़र में Canvas 2D से इमेज साइज घटाएँ' },
    ar: { title: 'ضغط الصور', description: 'ضغط الصور محلياً عبر Canvas 2D دون رفع أي ملف' },
    he: { title: 'דחיסת תמונות', description: 'דחיסת תמונות מקומית בדפדפן דרך Canvas 2D ללא העלאות' },
    tr: { title: 'Görsel Sıkıştırma', description: 'Görselleri Canvas 2D ile yüklemesiz olarak tarayıcıda yerelde sıkıştırın' },
  },
  'pdf-studio': {
    zh: { title: 'PDF 全能工作台', description: '一站式整理页面、批注、签名与添加水印，PDF 不离设备' },
    ja: { title: 'PDF スタジオ', description: 'ページ整理・注釈・署名・透かし入れをブラウザ内で完結' },
    es: { title: 'Estudio PDF', description: 'Organiza páginas, anota, firma y añade marcas de agua en local' },
    fr: { title: 'Studio PDF', description: 'Organisez, annotez, signez et filigranez vos PDF localement' },
    de: { title: 'PDF-Studio', description: 'PDF-Seiten lokal sortieren, kommentieren und signieren' },
    hi: { title: 'PDF स्टूडियो', description: 'पेज क्रम बदलें, हस्ताक्षर करें और वॉटरमार्क जोड़ें' },
    ar: { title: 'استوديو PDF', description: 'تنظيم صفحات PDF والتعليق والتوقيع وإضافة العلامات المائية محلياً' },
    he: { title: 'סטודיו PDF', description: 'ארגון עמודים, הערות, חתימה והוספת סימני מים ל-PDF מקומית' },
    tr: { title: 'PDF Stüdyosu', description: 'PDF sayfalarını düzenleyin, not ekleyin, imzalayın ve filigran ekleyin' },
  },
  'pdf-merge': {
    zh: { title: 'PDF 合并', description: '将多个 PDF 文档本地合并为一个完整文件，绝不上传' },
    ja: { title: 'PDF 結合', description: '複数の PDF を端末内で安全に 1 つへ結合' },
    es: { title: 'Unir PDF', description: 'Combina varios PDF localmente sin subir documentos' },
    fr: { title: 'Fusionner PDF', description: 'Assemblez plusieurs PDF en un seul document localement' },
    de: { title: 'PDF zusammenfügen', description: 'Mehrere PDFs lokal zu einem Dokument verbinden' },
    hi: { title: 'PDF मर्ज करें', description: 'कई PDF फ़ाइलों को ब्राउज़र में सुरक्षित जोड़ें' },
    ar: { title: 'دمج PDF', description: 'دمج عدة ملفات PDF في ملف واحد محلياً بأمان' },
    he: { title: 'מיזוג PDF', description: 'איחוד מספר קובצי PDF למסמך אחד מקומית וללא העלאות' },
    tr: { title: 'PDF Birleştirme', description: 'Birden fazla PDF dosyasını yüklemesiz olarak yerelde tek dosyada birleştirin' },
  },
  'pdf-compress': {
    zh: { title: 'PDF 压缩', description: '直接在浏览器本地减小 PDF 文件体积，文档留在本机' },
    ja: { title: 'PDF 圧縮', description: 'PDF ファイルを端末内でローカル圧縮' },
    es: { title: 'Comprimir PDF', description: 'Reduce el tamaño de tus PDF directamente en tu navegador' },
    fr: { title: 'Compresser PDF', description: 'Réduisez le poids de vos PDF localement dans le navigateur' },
    de: { title: 'PDF komprimieren', description: 'PDF-Dateigröße direkt im Browser verringern' },
    hi: { title: 'PDF कंप्रेस', description: 'ब्राउज़र में सुरक्षित रूप से PDF फ़ाइल का आकार घटाएँ' },
    ar: { title: 'ضغط PDF', description: 'تقليل حجم ملفات PDF محلياً داخل متصفحك' },
    he: { title: 'דחיסת PDF', description: 'הקטנת גודל קובצי PDF ישירות בדפדפן ללא שליחה לשרת' },
    tr: { title: 'PDF Sıkıştırma', description: 'PDF dosyalarının boyutunu doğrudan tarayıcınızda yerelde küçültün' },
  },
  'json-studio': {
    zh: { title: 'JSON 工作台', description: '格式化、校验、JSONPath 查询以及转换 YAML 与 TypeScript' },
    ja: { title: 'JSON スタジオ', description: 'JSON の整形・検証・検索・YAML/TypeScript 変換' },
    es: { title: 'Estudio JSON', description: 'Formatea, valida, consulta JSONPath y convierte JSON/YAML/TS' },
    fr: { title: 'Studio JSON', description: 'Formatez, validez, interrogez et convertissez JSON/YAML/TS' },
    de: { title: 'JSON-Studio', description: 'JSON lokal formatieren, prüfen, abfragen und umwandeln' },
    hi: { title: 'JSON स्टूडियो', description: 'JSON फ़ॉर्मेट, सत्यापन, JSONPath और YAML/TS रूपांतरण' },
    ar: { title: 'استوديو JSON', description: 'تنسيق وفحص واستعلام JSON وتحويله إلى YAML و TypeScript' },
    he: { title: 'סטודיו JSON', description: 'עיצוב, אימות, שאילתות JSONPath והמרת JSON ל-YAML ו-TypeScript' },
    tr: { title: 'JSON Stüdyosu', description: 'JSON verisini biçimlendirin, doğrulayın, JSONPath ile sorgulayın ve YAML/TS’ye dönüştürün' },
  },
  'json-formatter': {
    zh: { title: 'JSON 格式化', description: '按指定缩进美化或压缩 JSON 数据并高亮语法错误' },
    ja: { title: 'JSON フォーマッタ', description: '指定インデントで JSON を整形・圧縮・構文チェック' },
    es: { title: 'Formateador JSON', description: 'Embellece o minifica JSON con indentación personalizada' },
    fr: { title: 'Formateur JSON', description: 'Indentez ou minifiez du JSON instantanément' },
    de: { title: 'JSON-Formatter', description: 'JSON mit Wunsch-Einrückung formatieren oder minimieren' },
    hi: { title: 'JSON फ़ॉर्मेटर', description: 'सही इंडेंटेशन के साथ JSON को सुंदर या संक्षिप्त बनाएँ' },
    ar: { title: 'منسق JSON', description: 'تنسيق أو ضغط بيانات JSON مع إبراز أخطاء الصياغة' },
    he: { title: 'מעצב JSON', description: 'סידור או מזעור JSON עם הזחה מותאמת וזיהוי שגיאות תחביר' },
    tr: { title: 'JSON Biçimlendirici', description: 'Özel girintiyle JSON verisini düzenleyin veya küçültün ve sözdizimini doğrulayın' },
  },
  'csv-studio': {
    zh: { title: 'CSV 工作台', description: '探索、去重清洗、统计可视化并导出 JSON / SQL 表格数据' },
    ja: { title: 'CSV スタジオ', description: 'CSV のクレンジング・重複削除・集計・グラフ化と変換' },
    es: { title: 'Estudio CSV', description: 'Explora, limpia duplicados, grafica y exporta tablas CSV' },
    fr: { title: 'Studio CSV', description: 'Nettoyez, dédupliquez, visualisez et convertissez vos CSV' },
    de: { title: 'CSV-Studio', description: 'CSV-Tabellen bereinigen, analysieren und in JSON/SQL exportieren' },
    hi: { title: 'CSV स्टूडियो', description: 'CSV डेटा साफ़ करें, चार्ट बनाएँ और JSON/SQL में बदलें' },
    ar: { title: 'استوديو CSV', description: 'تنظيف وتحليل ورسم وتصدير جداول CSV محلياً' },
    he: { title: 'סטודיו CSV', description: 'חקירה, ניקוי כפילויות, גרפים וייצוא CSV ל-JSON ו-SQL מקומית' },
    tr: { title: 'CSV Stüdyosu', description: 'CSV tablolarını inceleyin, temizleyin, grafikleştirin ve JSON/SQL olarak dışa aktarın' },
  },
  'color-tools': {
    zh: { title: '颜色选择器', description: '取色并实时互转 HEX、RGB、HSL、HSV 与 OKLCH 色值' },
    ja: { title: 'カラーピッカー', description: 'HEX・RGB・HSL・HSV・OKLCH の取得と相互変換' },
    es: { title: 'Selector de color', description: 'Elige y convierte colores HEX, RGB, HSL, HSV y OKLCH' },
    fr: { title: 'Sélecteur couleur', description: 'Choisissez et convertissez HEX, RGB, HSL, HSV et OKLCH' },
    de: { title: 'Farbwähler', description: 'HEX, RGB, HSL, HSV und OKLCH präzise wählen und umrechnen' },
    hi: { title: 'रंग चयनकर्ता', description: 'HEX, RGB, HSL, HSV और OKLCH रंग चुनें व बदलें' },
    ar: { title: 'منتقي الألوان', description: 'اختيار وتحويل ألوان HEX و RGB و HSL و OKLCH بدقة' },
    he: { title: 'בוחר צבעים', description: 'דגימה והמרה בזמן אמת בין HEX, RGB, HSL, HSV ו-OKLCH' },
    tr: { title: 'Renk Seçici', description: 'HEX, RGB, HSL, HSV ve OKLCH renk kodlarını seçin ve anında dönüştürün' },
  },
  'gradient-generator': {
    zh: { title: '渐变生成器', description: '可视化构建线性、径向与锥形 CSS 渐变代码并导出图片' },
    ja: { title: 'グラデーション生成', description: '線形・放射状・扇形 CSS グラデーションをリアルタイム作成' },
    es: { title: 'Generador de degradados', description: 'Crea degradados CSS lineales, radiales y cónicos en vivo' },
    fr: { title: 'Générateur de dégradés', description: 'Créez des dégradés CSS linéaires, radiaux et coniques' },
    de: { title: 'Verlaufs-Generator', description: 'Lineare, radiale und konische CSS-Verläufe erstellen' },
    hi: { title: 'ग्रेडिएंट जनरेटर', description: 'लीनियर, रेडियल और कॉनिक CSS ग्रेडिएंट लाइव बनाएँ' },
    ar: { title: 'مولد التدرجات', description: 'إنشاء تدرجات CSS الخطية والشعاعية والمخروطية مباشرة' },
    he: { title: 'מחולל גרדיאנטים', description: 'בניית גרדיאנטי CSS לינאריים, רדיאליים וקוניים בתצוגה מקדימה' },
    tr: { title: 'Gradyan Oluşturucu', description: 'Canlı önizlemeyle doğrusal, dairesel ve konik CSS gradyanları oluşturun' },
  },
  'css-shadow': {
    zh: { title: 'CSS 阴影生成器', description: '多层 CSS box-shadow 实时调节与代码一键复制' },
    ja: { title: 'CSS シャドウ生成', description: '多層 CSS box-shadow をプレビューしながら作成' },
    es: { title: 'Generador de sombras', description: 'Crea sombras CSS box-shadow multicapa en tiempo real' },
    fr: { title: 'Générateur d’ombres CSS', description: 'Créez des ombres box-shadow multicouches en direct' },
    de: { title: 'Schatten-Generator', description: 'Mehrstufige CSS-Box-Shadows mit Live-Vorschau bauen' },
    hi: { title: 'CSS शैडो जनरेटर', description: 'लाइव प्रीव्यू के साथ मल्टी-लेयर CSS शैडो बनाएँ' },
    ar: { title: 'مولد ظلال CSS', description: 'تصميم ظلال CSS متعددة الطبقات مع معاينة فورية' },
    he: { title: 'מחולל צלליות CSS', description: 'עיצוב צלליות box-shadow מרובות שכבות בזמן אמת והעתקת קוד' },
    tr: { title: 'CSS Gölge Oluşturucu', description: 'Çok katmanlı CSS box-shadow efektlerini canlı önizlemeyle tasarlayın' },
  },
  'qr-generator': {
    zh: { title: '二维码生成器', description: '实时生成高清 SVG/PNG 二维码，支持网址、Wi-Fi 与名片' },
    ja: { title: 'QR コード生成', description: 'URL・Wi-Fi・テキスト向け QR コードを即時生成' },
    es: { title: 'Generador QR', description: 'Crea códigos QR SVG o PNG en tiempo real sin rastreo' },
    fr: { title: 'Générateur QR', description: 'Créez des QR codes SVG/PNG localement sans suivi' },
    de: { title: 'QR-Code-Generator', description: 'SVG- und PNG-QR-Codes lokal und ohne Tracking erzeugen' },
    hi: { title: 'QR कोड जनरेटर', description: 'तुरंत बिना सर्वर के उच्च गुणवत्ता वाले QR कोड बनाएँ' },
    ar: { title: 'مولد رموز QR', description: 'إنشاء رموز QR بصيغ SVG و PNG محلياً وبسرعة' },
    he: { title: 'מחולל קודי QR', description: 'יצירת קודי QR חדים בפורמט SVG ו-PNG לקישורים, Wi-Fi וכרטיסי ביקור' },
    tr: { title: 'QR Kod Oluşturucu', description: 'Bağlantı, Wi-Fi ve metinler için izlemesiz SVG/PNG QR kodları oluşturun' },
  },
  'invoice-generator': {
    zh: { title: '发票生成器', description: '含明细项、税率与折扣的专业发票编辑与 PDF 导出' },
    ja: { title: '請求書ジェネレーター', description: '明細・税率・割引付きの請求書を作成して PDF 保存' },
    es: { title: 'Generador de facturas', description: 'Crea facturas con líneas, impuestos y descuentos en PDF' },
    fr: { title: 'Générateur de factures', description: 'Créez des factures avec TVA et remises en PDF localement' },
    de: { title: 'Rechnungs-Generator', description: 'Professionelle Rechnungen mit Steuern direkt als PDF drucken' },
    hi: { title: 'इनवॉइस जनरेटर', description: 'टैक्स, डिस्काउंट और PDF एक्सपोर्ट के साथ बिल बनाएँ' },
    ar: { title: 'مولد الفواتير', description: 'إنشاء فواتير احترافية مع البنود والضرائب وحفظها كـ PDF' },
    he: { title: 'מחולל חשבוניות', description: 'יצירת חשבוניות מפורטות עם מס והנחות וייצוא לקובץ PDF מקומית' },
    tr: { title: 'Fatura Oluşturucu', description: 'Kalem, vergi ve indirim içeren profesyonel faturalar oluşturup PDF kaydedin' },
  },
  'quote-generator': {
    zh: { title: '报价单生成器', description: '多币种项目报价单本地制作与 PDF 导出，数据不离开设备' },
    ja: { title: '見積書ジェネレーター', description: '多通貨対応の見積書をブラウザ内で作成・PDF出力' },
    es: { title: 'Generador de presupuestos', description: 'Crea presupuestos multimoneda y expórtalos a PDF' },
    fr: { title: 'Générateur de devis', description: 'Créez des devis multidevises exportables en PDF' },
    de: { title: 'Angebots-Generator', description: 'Angebote mit Mehrwährungs-Support lokal als PDF erstellen' },
    hi: { title: 'कोटेशन जनरेटर', description: 'मल्टी-करेंसी कोटेशन बनाएँ और PDF में सेव करें' },
    ar: { title: 'مولد عروض الأسعار', description: 'إعداد عروض أسعار بعملات متعددة وتصديرها كـ PDF محلياً' },
    he: { title: 'מחולל הצעות מחיר', description: 'בניית הצעות מחיר רב-מטבעיות וייצוא ל-PDF ללא יציאה מהמכשיר' },
    tr: { title: 'Teklif Oluşturucu', description: 'Çoklu para birimi destekli teklifler hazırlayıp yerelde PDF dışa aktarın' },
  },
  'profit-margin': {
    zh: { title: '利润率计算器', description: '纯本地毛利率、加成率与收益净额实时测算并导出 PDF' },
    ja: { title: '利益率計算ツール', description: '粗利率・マークアップ率をブラウザ内で即時算出' },
    es: { title: 'Calculadora de margen', description: 'Calcula margen bruto y beneficio neto en tu navegador' },
    fr: { title: 'Calculateur de marge', description: 'Calculez marge brute et taux de marque localement' },
    de: { title: 'Gewinnmargen-Rechner', description: 'Bruttomarge und Aufschlag lokal im Browser berechnen' },
    hi: { title: 'लाभ मार्जिन कैलकुलेटर', description: 'मुनाफ़ा मार्जिन और मार्कअप की सटीक गणना करें' },
    ar: { title: 'حاسبة هامش الربح', description: 'حساب هامش الربح الصافي ونسبة الزيادة محلياً' },
    he: { title: 'מחשבון שולי רווח', description: 'חישוב שולי רווח גולמיים, תוספת מחיר ורווח נקי מקומית בדפדפן' },
    tr: { title: 'Kâr Marjı Hesaplayıcı', description: 'Brüt kâr marjı, kâr oranı ve net kazancı doğrudan tarayıcıda hesaplayın' },
  },
  'password-generator': {
    zh: { title: '强密码生成器', description: '基于浏览器加密随机源生成高强度密码并估算熵值比特' },
    ja: { title: 'パスワード生成', description: '暗号論的乱数で安全なパスワードとエントロピーを生成' },
    es: { title: 'Generador de contraseñas', description: 'Crea contraseñas aleatorias seguras con cálculo de entropía' },
    fr: { title: 'Générateur de mots de passe', description: 'Générez des mots de passe forts avec calcul d’entropie' },
    de: { title: 'Passwort-Generator', description: 'Sichere Zufallspasswörter mit Entropie-Schätzung erstellen' },
    hi: { title: 'पासवर्ड जनरेटर', description: 'एंट्रॉपी अनुमान के साथ मज़बूत रैंडम पासवर्ड बनाएँ' },
    ar: { title: 'مولد كلمات المرور', description: 'توليد كلمات مرور عشوائية قوية مع قياس الإنتروبيا محلياً' },
    he: { title: 'מחולל סיסמאות', description: 'יצירת סיסמאות אקראיות חזקות בדפדפן עם הערכת אנטרופיה' },
    tr: { title: 'Parola Oluşturucu', description: 'Entropi hesaplamalı kriptografik olarak güvenli rastgele parolalar üretin' },
  },
  'hash-generator': {
    zh: { title: '哈希摘要生成器', description: '浏览器端实时计算 SHA-256/384/512 与 HMAC 校验值' },
    ja: { title: 'ハッシュ生成', description: 'SHA-256/384/512 や HMAC をブラウザ内で即座に計算' },
    es: { title: 'Generador de hash', description: 'Calcula SHA-256/384/512 y HMAC al instante sin subir datos' },
    fr: { title: 'Générateur de hachage', description: 'Calculez SHA-256/384/512 et HMAC côté client' },
    de: { title: 'Hash-Generator', description: 'SHA-256/384/512 und HMAC direkt im Browser berechnen' },
    hi: { title: 'हैश जनरेटर', description: 'क्लाइंट-साइड पर तुरंत SHA-256 और HMAC हैश बनाएँ' },
    ar: { title: 'مولد التجزئة Hash', description: 'حساب قيم SHA-256/384/512 و HMAC فورياً داخل المتصفح' },
    he: { title: 'מחולל האש (Hash)', description: 'חישוב מיידי של SHA-256/384/512 ו-HMAC בדפדפן ללא העלאה' },
    tr: { title: 'Hash Oluşturucu', description: 'Veri yüklemeden tarayıcıda anında SHA-256/384/512 ve HMAC hesaplayın' },
  },
  'encrypt-text': {
    zh: { title: '文本 AES 加密', description: '使用口令将明文在本地加密为带认证的 AES-256-GCM 密文' },
    ja: { title: 'テキスト暗号化', description: 'パスフレーズを使ってブラウザ内で AES-256-GCM 暗号化' },
    es: { title: 'Cifrar texto', description: 'Cifra mensajes con contraseña localmente mediante AES-GCM' },
    fr: { title: 'Chiffrer du texte', description: 'Chiffrez vos messages par mot de passe en AES-256-GCM' },
    de: { title: 'Text verschlüsseln', description: 'Nachrichten mit Passwort lokal via AES-256-GCM schützen' },
    hi: { title: 'टेक्स्ट एन्क्रिप्ट करें', description: 'पासफ़्रेज़ से टेक्स्ट को AES-256-GCM में सुरक्षित बदलें' },
    ar: { title: 'تشفير النصوص', description: 'تشفير الرسائل بكلمة مرور محلياً عبر AES-256-GCM' },
    he: { title: 'הצפנת טקסט AES', description: 'הצפנת הודעות מקומית עם סיסמה באמצעות AES-256-GCM' },
    tr: { title: 'Metin Şifreleme', description: 'Mesajları parolayla AES-256-GCM kullanarak yerelde şifreleyin' },
  },
  'markdown-editor': {
    zh: { title: 'Markdown 编辑器', description: '左侧撰写 Markdown，右侧实时呈现安全清洗后的预览' },
    ja: { title: 'Markdown エディター', description: 'リアルタイムプレビュー付き Markdown 編集ツール' },
    es: { title: 'Editor Markdown', description: 'Escribe Markdown con vista previa en vivo y sanitizada' },
    fr: { title: 'Éditeur Markdown', description: 'Écrivez en Markdown avec aperçu en direct sécurisé' },
    de: { title: 'Markdown-Editor', description: 'Markdown mit sicherer Live-Vorschau im Browser schreiben' },
    hi: { title: 'Markdown संपादक', description: 'सुरक्षित लाइव प्रीव्यू के साथ Markdown लिखें' },
    ar: { title: 'محرر Markdown', description: 'كتابة نصوص Markdown مع معاينة فورية معقمة' },
    he: { title: 'עורך Markdown', description: 'כתיבת Markdown עם תצוגה מקדימה מסוננת בזמן אמת' },
    tr: { title: 'Markdown Düzenleyici', description: 'Canlı ve güvenli önizleme ile tarayıcıda Markdown yazın' },
  },
  'word-counter': {
    zh: { title: '字数与阅读统计', description: '输入或粘贴文本即时统计字数、字符、段落与预计阅读时长' },
    ja: { title: '文字数・単語カウンター', description: '入力や貼り付けと同時に文字数・単語数・読了時間を計測' },
    es: { title: 'Contador de palabras', description: 'Cuenta palabras, caracteres y tiempo de lectura al escribir' },
    fr: { title: 'Compteur de mots', description: 'Comptez mots, caractères et temps de lecture en direct' },
    de: { title: 'Wort- & Zeichenzähler', description: 'Wörter, Zeichen und Lesezeit beim Tippen live zählen' },
    hi: { title: 'शब्द गणक', description: 'टाइप या पेस्ट करते ही शब्द, अक्षर और पढ़ने का समय गिनें' },
    ar: { title: 'عداد الكلمات والحروف', description: 'عد الكلمات والحروف والفقرات ووقت القراءة فورياً' },
    he: { title: 'מונה מילים ותווים', description: 'ספירת מילים, תווים, פסקאות וזמן קריאה משוער בזמן אמת' },
    tr: { title: 'Kelime Sayacı', description: 'Kelime, karakter, paragraf ve okuma süresini anında hesaplayın' },
  },
  'text-cleaner': {
    zh: { title: '文本清洗工具', description: '修剪空白、去除重复行、排序与清理杂乱文本' },
    ja: { title: 'テキストクリーナー', description: '空白整理・重複行削除・並び替えで文章を一括整形' },
    es: { title: 'Limpiador de texto', description: 'Recorta espacios, elimina duplicados, ordena y limpia texto' },
    fr: { title: 'Nettoyeur de texte', description: 'Supprimez doublons, espaces inutiles et triez vos lignes' },
    de: { title: 'Text-Bereiniger', description: 'Leerzeichen trimmen, Duplikate entfernen und Zeilen sortieren' },
    hi: { title: 'टेक्स्ट क्लीनर', description: 'अतिरिक्त स्पेस, डुप्लीकेट पंक्तियाँ हटाएँ और टेक्स्ट साफ़ करें' },
    ar: { title: 'منظف النصوص', description: 'إزالة المسافات الزائدة والأسطر المكررة وترتيب النصوص' },
    he: { title: 'מנקה טקסט', description: 'חיתוך רווחים, הסרת שורות כפולות, מיון וניקוי טקסט' },
    tr: { title: 'Metin Temizleyici', description: 'Fazla boşlukları kırpın, yinelenen satırları silin ve metni sıralayın' },
  },
  'regex-tester': {
    zh: { title: '正则表达式测试', description: '实时匹配高亮、捕获组提取与批量替换' },
    ja: { title: '正規表現テスター', description: 'リアルタイム一致ハイライト・グループ抽出・置換テスト' },
    es: { title: 'Probador de Regex', description: 'Coincidencias en vivo, grupos de captura y reemplazo' },
    fr: { title: 'Testeur Regex', description: 'Correspondances en direct, groupes de capture et remplacement' },
    de: { title: 'Regex-Tester', description: 'Live-Treffer, Capture-Groups und Ersetzungen testen' },
    hi: { title: 'Regex टेस्टर', description: 'लाइव मैचिंग, कैप्चर ग्रुप और रिप्लेस परीक्षण' },
    ar: { title: 'مختبر التعابير النمطية Regex', description: 'اختبار التطابقات والمجموعات والاستبدال فورياً' },
    he: { title: 'בודק ביטויים רגולריים Regex', description: 'הדגשת התאמות בזמן אמת, קבוצות לכידה והחלפה מרוכזת' },
    tr: { title: 'Regex Test Aracı', description: 'Canlı eşleşme vurgulama, yakalama grupları ve toplu değiştirme' },
  },
  'jwt-decoder': {
    zh: { title: 'JWT 解析与验签', description: '解码 JWT Header 与 Claims，在本地验证 HMAC 签名' },
    ja: { title: 'JWT デコーダー', description: 'JWT ヘッダー・ペイロード解析と HMAC 署名検証' },
    es: { title: 'Decodificador JWT', description: 'Decodifica encabezados y claims JWT y verifica firmas HMAC' },
    fr: { title: 'Décodeur JWT', description: 'Décodez en-têtes/claims JWT et vérifiez les signatures HMAC' },
    de: { title: 'JWT-Decoder', description: 'JWT-Header und Claims lokal dekodieren sowie HMAC prüfen' },
    hi: { title: 'JWT डिकोडर', description: 'JWT हेडर, क्लेम और HMAC सिग्नेचर लोकल सत्यापित करें' },
    ar: { title: 'محلل ومفكك JWT', description: 'فك تشفير رأس ومحتوى JWT والتحقق من توقيع HMAC محلياً' },
    he: { title: 'מפענח JWT', description: 'פענוח כותרת ו-Claims של JWT ואימות חתימות HMAC מקומית' },
    tr: { title: 'JWT Çözücü', description: 'JWT başlık ve payload içeriğini çözüp HMAC imzalarını yerelde doğrulayın' },
  },
  'uuid-generator': {
    zh: { title: 'UUID 生成器', description: '批量生成随机 UUID v4 与按时间排序的 UUID v7 标识' },
    ja: { title: 'UUID 生成ツール', description: 'UUID v4 および時系列順の UUID v7 を一括生成' },
    es: { title: 'Generador UUID', description: 'Genera identificadores UUID v4 y UUID v7 ordenables' },
    fr: { title: 'Générateur UUID', description: 'Générez des UUID v4 et UUID v7 ordonnés par temps' },
    de: { title: 'UUID-Generator', description: 'UUID v4 und zeitlich sortierte UUID v7 IDs erzeugen' },
    hi: { title: 'UUID जनरेटर', description: 'UUID v4 और समय-क्रमित UUID v7 आईडी बनाएँ' },
    ar: { title: 'مولد UUID', description: 'توليد معرفات UUID v4 و UUID v7 المرتبة زمنياً' },
    he: { title: 'מחולל UUID', description: 'יצירת מזהי UUID v4 אקראיים ו-UUID v7 מסודרים לפי זמן' },
    tr: { title: 'UUID Oluşturucu', description: 'Rastgele UUID v4 ve zaman sıralı UUID v7 kimlikleri topluca üretin' },
  },
  'unit-converter': {
    zh: { title: '单位换算器', description: '精确换算长度、质量、温度、数据大小、速度与面积' },
    ja: { title: '単位変換ツール', description: '長さ・重さ・温度・データ容量・速度などを正確に換算' },
    es: { title: 'Conversor de unidades', description: 'Convierte longitud, peso, temperatura, datos y velocidad' },
    fr: { title: 'Convertisseur d’unités', description: 'Convertissez longueur, masse, température, octets et vitesse' },
    de: { title: 'Einheitenrechner', description: 'Länge, Masse, Temperatur, Datenmengen und Geschwindigkeit umrechnen' },
    hi: { title: 'इकाई परिवर्तक', description: 'लंबाई, भार, तापमान, डेटा और गति का सटीक रूपांतरण' },
    ar: { title: 'محول الوحدات', description: 'تحويل الطول والوزن والحرارة وحجم البيانات والسرعة بدقة' },
    he: { title: 'ממיר יחידות', description: 'המרה מדויקת של אורך, משקל, טמפרטורה, נפח נתונים ומהירות' },
    tr: { title: 'Birim Dönüştürücü', description: 'Uzunluk, ağırlık, sıcaklık, veri boyutu ve hızı hassas biçimde dönüştürün' },
  },
  'compound-interest': {
    zh: { title: '复利计算器', description: '按年与按期定投复利增长明细及收益曲线' },
    ja: { title: '複利計算ツール', description: '積立投資を含む年次複利シミュレーション' },
    es: { title: 'Interés compuesto', description: 'Simula crecimiento año a año con aportaciones periódicas' },
    fr: { title: 'Intérêts composés', description: 'Simulez la croissance annuelle avec versements réguliers' },
    de: { title: 'Zinseszins-Rechner', description: 'Kapitalwachstum mit Sparraten Jahr für Jahr berechnen' },
    hi: { title: 'चक्रवृद्धि ब्याज', description: 'वार्षिक निवेश के साथ चक्रवृद्धि वृद्धि की गणना करें' },
    ar: { title: 'حاسبة الفائدة المركبة', description: 'حساب نمو الاستثمار سنة بسنة مع الإضافات الدورية' },
    he: { title: 'מחשבון ריבית דריבית', description: 'סימולציית צמיחת השקעה שנתית עם הפקדות תקופתיות' },
    tr: { title: 'Bileşik Faiz Hesaplayıcı', description: 'Düzenli katkılarla yıllık yatırım büyümesini ve kazancı hesaplayın' },
  },
  'zip-tool': {
    zh: { title: 'ZIP 归档工具', description: '直接在浏览器内创建、浏览并解压 ZIP 压缩包，零上传' },
    ja: { title: 'ZIP アーカイブツール', description: 'ブラウザ内で ZIP の作成・中身確認・展開を完結' },
    es: { title: 'Herramienta ZIP', description: 'Crea, explora y extrae archivos ZIP localmente sin subirlos' },
    fr: { title: 'Outil ZIP', description: 'Créez, explorez et extrayez des archives ZIP sans envoi' },
    de: { title: 'ZIP-Archiv-Tool', description: 'ZIP-Archive direkt im Browser erstellen und entpacken' },
    hi: { title: 'ZIP आर्काइव टूल', description: 'बिना अपलोड के ब्राउज़र में ZIP बनाएँ और खोलें' },
    ar: { title: 'أداة أرشفة ZIP', description: 'إنشاء وتصفح وفك ضغط ملفات ZIP محلياً دون رفع' },
    he: { title: 'כלי ארכיון ZIP', description: 'יצירה, עיון וחילוץ קובצי ZIP מקומית בדפדפן ללא העלאות' },
    tr: { title: 'ZIP Arşiv Aracı', description: 'Tarayıcıdan çıkmadan ZIP arşivleri oluşturun, inceleyin ve çıkarın' },
  },
  'file-inspector': {
    zh: { title: '文件深度检查器', description: '检测任意文件的魔数签名、MIME 类型、元数据与十六进制头' },
    ja: { title: 'ファイル検査ツール', description: 'マジックバイト・MIME・メタデータ・先頭バイナリを解析' },
    es: { title: 'Inspector de archivos', description: 'Inspecciona firma mágica, tipo MIME y metadatos locales' },
    fr: { title: 'Inspecteur de fichiers', description: 'Analysez signatures, MIME, métadonnées et octets en local' },
    de: { title: 'Datei-Inspektor', description: 'Dateityp, Magic-Bytes, Metadaten und Hex lokal prüfen' },
    hi: { title: 'फ़ाइल निरीक्षक', description: 'किसी भी फ़ाइल का सिग्नेचर, मेटाडेटा और हेक्स जाँचें' },
    ar: { title: 'فاحص الملفات', description: 'فحص توقيع الملف ونوعه وبياناته الوصفية ومحتواه الست عشري' },
    he: { title: 'בודק קבצים', description: 'בדיקת חתימת Magic Bytes, סוג MIME, מטא-דאטה וכותרת Hex' },
    tr: { title: 'Dosya İnceleyici', description: 'Herhangi bir dosyanın imza, MIME türü, meta veri ve hex başlığını inceleyin' },
  },
  'hex-viewer': {
    zh: { title: '十六进制查看器', description: '以 Hex 与 ASCII 对照视图浏览任意文件原始字节并支持检索' },
    ja: { title: 'バイナリ / Hex ビューアー', description: 'ファイルの生バイト列を Hex と ASCII で表示・検索' },
    es: { title: 'Visor Hexadecimal', description: 'Explora bytes sin procesar en Hex y ASCII con búsqueda' },
    fr: { title: 'Visionneuse Hex', description: 'Inspectez les octets bruts en hexadécimal et ASCII' },
    de: { title: 'Hex-Viewer', description: 'Rohbytes beliebiger Dateien in Hex und ASCII untersuchen' },
    hi: { title: 'हेक्स व्यूअर', description: 'फ़ाइल के कच्चे बाइट्स को Hex और ASCII में देखें' },
    ar: { title: 'عارض الست عشري Hex', description: 'استعراض البايتات الخام لأي ملف بصيغتي Hex و ASCII' },
    he: { title: 'מציג Hex ובינארי', description: 'צפייה וחיפוש בבתים הגולמיים של כל קובץ בתצוגת Hex ו-ASCII' },
    tr: { title: 'Hex Görüntüleyici', description: 'Her dosyanın ham baytlarını aranabilir Hex ve ASCII görünümünde inceleyin' },
  },
  'social-image-maker': {
    zh: { title: '社交平台配图制作', description: '适配各大社交媒体的封面、头像、背景与标题排版工具' },
    ja: { title: 'SNS 画像メーカー', description: '各SNSの投稿サイズに合わせた画像・背景・文字入りバナー作成' },
    es: { title: 'Creador de imagen social', description: 'Diseña gráficos con medidas exactas para cada red social' },
    fr: { title: 'Créateur visuels sociaux', description: 'Créez des visuels aux dimensions exactes des réseaux' },
    de: { title: 'Social-Media-Grafiken', description: 'Beitragsbilder im passenden Format für jede Plattform erstellen' },
    hi: { title: 'सोशल इमेज मेकर', description: 'हर सोशल प्लेटफ़ॉर्म के लिए सही आकार की पोस्ट इमेज बनाएँ' },
    ar: { title: 'صانع صور التواصل', description: 'تصميم صور ومنشورات بمقاسات جميع منصات التواصل' },
    he: { title: 'יוצר תמונות לרשתות חברתיות', description: 'עיצוב תמונות, באנרים ותמונות פרופיל במידות המדויקות לכל רשת' },
    tr: { title: 'Sosyal Medya Görsel Tasarımcısı', description: 'Tüm sosyal platformların tam ölçülerine uygun görseller tasarlayın' },
  },
  'thread-splitter': {
    zh: { title: '长文推文拆分器', description: '将长文本按字数上限智能拆分为带编号的 X / Threads / Bluesky 串推' },
    ja: { title: 'スレッド分割ツール', description: '長文を文字数制限に合わせて番号付き連投ポストへ自動分割' },
    es: { title: 'Divisor de hilos', description: 'Divide textos largos en publicaciones numeradas por límite' },
    fr: { title: 'Découpeur de threads', description: 'Découpez un texte long en posts numérotés pour X ou Threads' },
    de: { title: 'Thread-Splitter', description: 'Lange Texte sauber in nummerierte Kurzbeiträge aufteilen' },
    hi: { title: 'थ्रेड स्प्लिटर', description: 'लंबे टेक्स्ट को क्रमांकित सोशल पोस्ट में विभाजित करें' },
    ar: { title: 'مقسم السلاسل النصية', description: 'تقسيم النصوص الطويلة إلى منشورات مرقمة حسب حد الحروف' },
    he: { title: 'מפצל שרשורים', description: 'פיצול טקסט ארוך לפוסטים ממוספרים עבור X, Threads ו-Bluesky' },
    tr: { title: 'Flood / Zincir Bölücü', description: 'Uzun metinleri X, Threads ve Bluesky için numaralı gönderilere bölün' },
  },
  'social-character-counter': {
    zh: { title: '社交平台字数限制检测', description: '实时对照 X、Instagram、LinkedIn、TikTok 与 SEO 字符上限' },
    ja: { title: 'SNS 文字数チェッカー', description: 'X・Instagram・LinkedIn・TikTok・SEO の上限を一覧チェック' },
    es: { title: 'Contador para redes', description: 'Límites en tiempo real para X, Instagram, LinkedIn y SEO' },
    fr: { title: 'Compteur réseaux sociaux', description: 'Limites en direct pour X, Instagram, LinkedIn et SEO' },
    de: { title: 'Social-Zeichenzähler', description: 'Live-Limits für X, Instagram, LinkedIn, TikTok und SEO' },
    hi: { title: 'सोशल कैरेक्टर काउंटर', description: 'X, Instagram, LinkedIn और SEO की शब्द सीमा लाइव जाँचें' },
    ar: { title: 'عداد حروف المنصات', description: 'التحقق من حدود الحروف لمنصات X و Instagram و LinkedIn و SEO' },
    he: { title: 'מונה תווים לרשתות', description: 'בדיקה בזמן אמת מול מגבלות תווים של X, Instagram, LinkedIn ו-SEO' },
    tr: { title: 'Sosyal Karakter Sayacı', description: 'X, Instagram, LinkedIn, TikTok ve SEO karakter sınırlarını anlık takip edin' },
  },
  'tone-generator': {
    zh: { title: '音频信号发生器', description: '使用 Web Audio 实时合成正弦波、方波、锯齿波与三角波' },
    ja: { title: 'トーンジェネレーター', description: '正弦波・矩形波・ノコギリ波・三角波を任意周波数で生成' },
    es: { title: 'Generador de tonos', description: 'Ondas senoidales, cuadradas y triangulares a cualquier frecuencia' },
    fr: { title: 'Générateur de fréquences', description: 'Signaux sinusoïdaux, carrés et triangulaires Web Audio' },
    de: { title: 'Tongenerator', description: 'Sinus-, Rechteck-, Sägezahn- und Dreieckwellen erzeugen' },
    hi: { title: 'टोन जनरेटर', description: 'किसी भी फ़्रीक्वेंसी पर साइन, स्क्वायर और ट्राएंगल वेव बनाएँ' },
    ar: { title: 'مولد النغمات والترددات', description: 'توليد موجات صوتية بترددات مختلفة عبر Web Audio محلياً' },
    he: { title: 'מחולל צלילים ותדרים', description: 'סינתזה בזמן אמת של גלי סינוס, ריבוע, שן מסור ומשולש ב-Web Audio' },
    tr: { title: 'Ton Üreteci', description: 'Web Audio ile gerçek zamanlı sinüs, kare ve üçgen ses dalgaları üretin' },
  },
  'audio-waveform': {
    zh: { title: '音频波形可视化', description: '直接通过浏览器 Web Audio API 解析音频文件并绘制波形图' },
    ja: { title: '音声波形ビジュアライザー', description: 'Web Audio API で音声ファイルの波形をローカル解析・表示' },
    es: { title: 'Forma de onda de audio', description: 'Visualiza la forma de onda de audios directamente en el navegador' },
    fr: { title: 'Forme d’onde audio', description: 'Visualisez la forme d’onde de vos fichiers audio en local' },
    de: { title: 'Audio-Wellenform', description: 'Audiowellenformen lokal per Web Audio API analysieren' },
    hi: { title: 'ऑडियो वेवफ़ॉर्म', description: 'Web Audio API की मदद से ऑडियो की तरंग आकृति देखें' },
    ar: { title: 'راسم الموجة الصوتية', description: 'تحليل وعرض الموجة الصوتية للملفات عبر Web Audio محلياً' },
    he: { title: 'מציג גל אודיו', description: 'ניתוח והצגת צורת גל של קובצי שמע מקומית עם Web Audio API' },
    tr: { title: 'Ses Dalga Formu', description: 'Web Audio API ile ses dosyalarının dalga formunu tarayıcıda analiz edin' },
  },
  'video-trim': {
    zh: { title: '视频本地裁剪', description: '使用浏览器 Media API 本地截取视频片段，无需上传服务器' },
    ja: { title: '動画トリミング', description: 'サーバー送信なしでブラウザ上で動画をカット編集' },
    es: { title: 'Recortar vídeo', description: 'Recorta clips de vídeo directamente en tu navegador' },
    fr: { title: 'Couper une vidéo', description: 'Découpez vos extraits vidéo localement dans le navigateur' },
    de: { title: 'Video schneiden', description: 'Videoclips direkt im Browser ohne Upload kürzen' },
    hi: { title: 'वीडियो ट्रिम', description: 'बिना अपलोड के ब्राउज़र में वीडियो क्लिप काटें' },
    ar: { title: 'قص الفيديو', description: 'قص مقاطع الفيديو محلياً داخل المتصفح دون رفع' },
    he: { title: 'חיתוך וידאו', description: 'גזירת קטעי וידאו מקומית בדפדפן עם Media API ללא העלאות לשרת' },
    tr: { title: 'Video Kırpıcı', description: 'Sunucuya yüklemeden tarayıcı Media API ile video kliplerini yerelde kesin' },
  },
};

const DESC_TAIL_TEMPLATES: { enTail: string; map: Record<NonEnLocale, string> }[] = [
  {
    enTail: 'client-side with instant live output and one-click copy.',
    map: {
      zh: '纯浏览器实时计算并支持一键复制结果。',
      ja: 'ブラウザ内で即時計算しワンクリックでコピーできます。',
      es: 'en cliente con salida instantánea y copia con un clic.',
      fr: 'côté client avec résultat en direct et copie en un clic.',
      de: 'im Browser mit Sofortergebnis und Ein-Klick-Kopie.',
      hi: 'ब्राउज़र में तुरंत लाइव परिणाम और एक-क्लिक कॉपी के साथ।',
      ar: 'محلياً في المتصفح مع نتائج فورية ونسخ بنقرة واحدة.',
      he: 'מקומית בצד הלקוח עם פלט מיידי והעתקה בלחיצה אחת.',
      tr: 'istemci tarafında anlık canlı çıktı ve tek tıkla kopyalamayla çalışır.',
    },
  },
  {
    enTail: 'locally in your browser. Your PDF documents stay on your device.',
    map: {
      zh: '在你的浏览器本地处理，PDF 文档始终保留在当前设备。',
      ja: 'ブラウザ内でローカル処理され、PDF は端末から送信されません。',
      es: 'localmente en tu navegador; tus PDF permanecen en tu dispositivo.',
      fr: 'localement dans votre navigateur ; vos PDF restent sur votre appareil.',
      de: 'lokal im Browser; deine PDF-Dokumente bleiben auf deinem Gerät.',
      hi: 'ब्राउज़र में लोकल चलता है; आपकी PDF फ़ाइलें डिवाइस पर ही रहती हैं।',
      ar: 'محلياً داخل متصفحك؛ تبقى مستندات PDF على جهازك فقط.',
      he: 'מקומית בדפדפן; מסמכי ה-PDF שלך נשארים אך ורק במכשיר.',
      tr: 'tarayıcınızda yerelde çalışır; PDF belgeleriniz yalnızca cihazınızda kalır.',
    },
  },
  {
    enTail: 'directly in your browser using Canvas 2D with zero uploads.',
    map: {
      zh: '通过 Canvas 2D 在浏览器本地直接处理，图片零上传。',
      ja: 'Canvas 2D を用いてアップロードなしでブラウザ内で直接処理します。',
      es: 'directamente en el navegador con Canvas 2D y cero subidas.',
      fr: 'directement dans le navigateur via Canvas 2D sans envoi.',
      de: 'direkt im Browser über Canvas 2D und ganz ohne Upload.',
      hi: 'बिना अपलोड के सीधे ब्राउज़र में Canvas 2D से प्रोसेस होता है।',
      ar: 'مباشرة في المتصفح عبر Canvas 2D دون رفع أي ملف.',
      he: 'ישירות בדפדפן באמצעות Canvas 2D וללא שום העלאות.',
      tr: 'sıfır yüklemeyle Canvas 2D kullanarak doğrudan tarayıcınızda çalışır.',
    },
  },
  {
    enTail: 'with accurate real-time browser calculations and copyable results.',
    map: {
      zh: '浏览器端高精度实时计算，结果支持一键复制。',
      ja: '高精度なリアルタイム計算を行い、結果をすぐコピーできます。',
      es: 'con cálculos precisos en tiempo real y resultados copiables.',
      fr: 'avec calculs précis en direct et résultats copiables.',
      de: 'mit präziser Echtzeit-Berechnung und kopierbaren Werten.',
      hi: 'सटीक लाइव गणना और कॉपी करने योग्य परिणामों के साथ।',
      ar: 'بحسابات دقيقة فورية داخل المتصفح مع نتائج قابلة للنسخ.',
      he: 'עם חישובים מדויקים בזמן אמת ותוצאות מוכנות להעתקה.',
      tr: 'hassas gerçek zamanlı hesaplama ve kopyalanabilir sonuçlarla çalışır.',
    },
  },
  {
    enTail: 'directly in your browser using Web Audio and Media APIs.',
    map: {
      zh: '通过浏览器 Web Audio 与 Media API 全程本地处理。',
      ja: 'Web Audio / Media API を使用してブラウザ内でローカル処理します。',
      es: 'directamente en tu navegador con Web Audio y Media APIs.',
      fr: 'directement dans votre navigateur avec Web Audio et Media API.',
      de: 'direkt im Browser über Web Audio- und Media-APIs.',
      hi: 'Web Audio और Media API से सीधे आपके ब्राउज़र में चलता है।',
      ar: 'مباشرة في المتصفح باستخدام واجهات Web Audio و Media.',
      he: 'ישירות בדפדפן בעזרת ממשקי Web Audio ו-Media API.',
      tr: 'Web Audio ve Media API kullanarak doğrudan tarayıcınızda çalışır.',
    },
  },
  {
    enTail: 'offline in your browser with instant preview and export.',
    map: {
      zh: '支持在浏览器离线运行，提供实时预览与导出。',
      ja: 'オフラインでも動作し、即時プレビューと書き出しが可能です。',
      es: 'sin conexión en tu navegador con vista previa y exportación.',
      fr: 'hors ligne dans votre navigateur avec aperçu et export instantanés.',
      de: 'offline im Browser mit Sofortvorschau und Export.',
      hi: 'ऑफ़लाइन भी लाइव प्रीव्यू और एक्सपोर्ट के साथ चलता है।',
      ar: 'يعمل دون اتصال في متصفحك مع معاينة وتصدير فوري.',
      he: 'פועל אופליין בדפדפן עם תצוגה מקדימה וייצוא מיידי.',
      tr: 'anlık önizleme ve dışa aktarımla tarayıcınızda çevrimdışı çalışır.',
    },
  },
  {
    enTail: 'instantly in your browser with real-time statistics and export.',
    map: {
      zh: '浏览器内实时统计处理，结果可即时导出。',
      ja: 'リアルタイム統計とエクスポートをブラウザ内で即実行します。',
      es: 'al instante con estadísticas en tiempo real y exportación.',
      fr: 'instantanément avec statistiques en direct et export.',
      de: 'sofort im Browser mit Echtzeit-Statistiken und Export.',
      hi: 'तुरंत लाइव आँकड़ों और एक्सपोर्ट सुविधा के साथ चलता है।',
      ar: 'فوراً داخل المتصفح مع إحصاءات حية وإمكانية التصدير.',
      he: 'מיידית בדפדפן עם סטטיסטיקה חיה ואפשרות ייצוא.',
      tr: 'gerçek zamanlı istatistikler ve dışa aktarımla tarayıcınızda anında çalışır.',
    },
  },
  {
    enTail: 'privately in your browser with multi-currency support and PDF export.',
    map: {
      zh: '浏览器端私密运行，支持多币种切换与 PDF 导出。',
      ja: '多通貨対応・PDF 出力付きでブラウザ内でプライベート処理します。',
      es: 'en privado en tu navegador con soporte multidivisa y PDF.',
      fr: 'en toute confidentialité avec multidevise et export PDF.',
      de: 'privat im Browser mit Mehrwährungs-Support und PDF-Export.',
      hi: 'मल्टी-करेंसी और PDF एक्सपोर्ट के साथ निजी रूप से चलता है।',
      ar: 'بخصوصية في المتصفح مع دعم العملات المتعددة وتصدير PDF.',
      he: 'בפרטיות בדפדפן עם תמיכה בריבוי מטבעות וייצוא ל-PDF.',
      tr: 'çoklu para birimi desteği ve PDF dışa aktarımla tarayıcınızda gizli çalışır.',
    },
  },
  {
    enTail: 'with live interactive preview and production-ready CSS/SVG export.',
    map: {
      zh: '支持实时交互预览并导出可直接上线的 CSS/SVG 代码。',
      ja: 'インタラクティブ表示と本番用 CSS/SVG エクスポートに対応。',
      es: 'con vista previa interactiva y exportación CSS/SVG lista.',
      fr: 'avec aperçu interactif et export CSS/SVG prêt à l’emploi.',
      de: 'mit interaktiver Vorschau und produktivem CSS/SVG-Export.',
      hi: 'इंटरैक्टिव प्रीव्यू और प्रोडक्शन-रेडी CSS/SVG एक्सपोर्ट के साथ।',
      ar: 'مع معاينة تفاعلية وتصدير CSS و SVG جاهز للإنتاج.',
      he: 'עם תצוגה מקדימה אינטראקטיבית וייצוא CSS/SVG מוכן לייצור.',
      tr: 'etkileşimli canlı önizleme ve üretime hazır CSS/SVG çıktısıyla çalışır.',
    },
  },
  {
    enTail: 'tailored for social platforms with live preview and instant export.',
    map: {
      zh: '针对主流社交平台规格优化，支持实时预览与快捷导出。',
      ja: '主要 SNS の仕様に合わせてリアルタイムプレビュー・書き出し可能。',
      es: 'adaptado a redes sociales con vista previa y exportación rápida.',
      fr: 'adapté aux réseaux sociaux avec aperçu et export immédiat.',
      de: 'optimiert für soziale Plattformen mit Live-Vorschau und Export.',
      hi: 'सोशल प्लेटफ़ॉर्म के लिए लाइव प्रीव्यू और तुरंत एक्सपोर्ट के साथ।',
      ar: 'مخصص لمنصات التواصل مع معاينة وتصدير فوري.',
      he: 'מותאם לפלטפורמות חברתיות עם תצוגה מקדימה וייצוא מיידי.',
      tr: 'sosyal platformlara uygun canlı önizleme ve hızlı dışa aktarımla çalışır.',
    },
  },
  {
    enTail: 'locally in your browser without uploading files to any server.',
    map: {
      zh: '直接在浏览器本地完成处理，无需向服务器上传任何文件。',
      ja: 'サーバーへ送信せずブラウザ内でローカル処理します。',
      es: 'localmente en tu navegador sin subir archivos a servidores.',
      fr: 'localement dans votre navigateur sans envoi vers un serveur.',
      de: 'lokal im Browser ohne jeglichen Datei-Upload.',
      hi: 'किसी सर्वर पर भेजे बिना सीधे ब्राउज़र में लोकल चलता है।',
      ar: 'محلياً في متصفحك دون رفع الملفات إلى أي خادم.',
      he: 'מקומית בדפדפן שלך מבלי להעלות קבצים לאף שרת.',
      tr: 'hiçbir sunucuya dosya yüklemeden tarayıcınızda yerelde çalışır.',
    },
  },
  {
    enTail: 'locally via Web Crypto API with zero network transmission.',
    map: {
      zh: '通过 Web Crypto API 纯本地执行，零网络数据外发。',
      ja: 'Web Crypto API により通信なしでローカル処理します。',
      es: 'localmente vía Web Crypto API sin transmisión en red.',
      fr: 'localement via Web Crypto API sans aucun transfert réseau.',
      de: 'lokal über Web Crypto API ganz ohne Netzwerkübertragung.',
      hi: 'Web Crypto API द्वारा बिना नेटवर्क ट्रांसमिशन के लोकल चलता है।',
      ar: 'محلياً عبر Web Crypto API دون أي إرسال عبر الشبكة.',
      he: 'מקומית דרך Web Crypto API ללא שום תעבורת רשת.',
      tr: 'hiç ağ iletimi olmadan Web Crypto API üzerinden yerelde çalışır.',
    },
  },
];

const TOKEN_GLOSSARY: Record<string, Record<NonEnLocale, string>> = {
  compress: { zh: '压缩', ja: '圧縮', es: 'Comprimir', fr: 'Compresser', de: 'Komprimieren', hi: 'कंप्रेस', ar: 'ضغط', he: 'דחיסה', tr: 'Sıkıştır' },
  convert: { zh: '转换', ja: '変換', es: 'Convertir', fr: 'Convertir', de: 'Konvertieren', hi: 'कन्वर्ट', ar: 'تحويل', he: 'המרה', tr: 'Dönüştür' },
  converter: { zh: '转换器', ja: '変換ツール', es: 'Conversor', fr: 'Convertisseur', de: 'Konverter', hi: 'कन्वर्टर', ar: 'محول', he: 'ממיר', tr: 'Dönüştürücü' },
  generator: { zh: '生成器', ja: '生成ツール', es: 'Generador', fr: 'Générateur', de: 'Generator', hi: 'जनरेटर', ar: 'مولد', he: 'מחולל', tr: 'Oluşturucu' },
  calculator: { zh: '计算器', ja: '計算ツール', es: 'Calculadora', fr: 'Calculateur', de: 'Rechner', hi: 'कैलकुलेटर', ar: 'حاسبة', he: 'מחשבון', tr: 'Hesaplayıcı' },
  editor: { zh: '编辑器', ja: 'エディター', es: 'Editor', fr: 'Éditeur', de: 'Editor', hi: 'संपादक', ar: 'محرر', he: 'עורך', tr: 'Düzenleyici' },
  viewer: { zh: '查看器', ja: 'ビューアー', es: 'Visor', fr: 'Visionneuse', de: 'Viewer', hi: 'व्यूअर', ar: 'عارض', he: 'מציג', tr: 'Görüntüleyici' },
  inspector: { zh: '检查器', ja: 'インスペクター', es: 'Inspector', fr: 'Inspecteur', de: 'Inspektor', hi: 'निरीक्षक', ar: 'فاحص', he: 'בודק', tr: 'İnceleyici' },
  formatter: { zh: '格式化', ja: 'フォーマッタ', es: 'Formateador', fr: 'Formateur', de: 'Formatter', hi: 'फ़ॉर्मेटर', ar: 'منسق', he: 'מעצב', tr: 'Biçimlendirici' },
  validator: { zh: '校验器', ja: '検証ツール', es: 'Validador', fr: 'Validateur', de: 'Validator', hi: 'सत्यापनकर्ता', ar: 'مدقق', he: 'מאמת', tr: 'Doğrulayıcı' },
  encoder: { zh: '编码器', ja: 'エンコーダ', es: 'Codificador', fr: 'Encodeur', de: 'Encoder', hi: 'एनकोडर', ar: 'مرمز', he: 'מקודד', tr: 'Kodlayıcı' },
  decoder: { zh: '解码器', ja: 'デコーダ', es: 'Decodificador', fr: 'Décodeur', de: 'Decoder', hi: 'डिकोडर', ar: 'مفكك', he: 'מפענח', tr: 'Çözücü' },
  extractor: { zh: '提取器', ja: '抽出ツール', es: 'Extractor', fr: 'Extracteur', de: 'Extraktor', hi: 'एक्सट्रैक्टर', ar: 'مستخرج', he: 'מחלץ', tr: 'Çıkarıcı' },
  cleaner: { zh: '清洗工具', ja: 'クリーナー', es: 'Limpiador', fr: 'Nettoyeur', de: 'Bereiniger', hi: 'क्लीनर', ar: 'منظف', he: 'מנקה', tr: 'Temizleyici' },
  counter: { zh: '计数器', ja: 'カウンター', es: 'Contador', fr: 'Compteur', de: 'Zähler', hi: 'गणक', ar: 'عداد', he: 'מונה', tr: 'Sayaç' },
  splitter: { zh: '拆分器', ja: '分割ツール', es: 'Divisor', fr: 'Découpeur', de: 'Splitter', hi: 'स्प्लिटर', ar: 'مقسم', he: 'מפצל', tr: 'Bölücü' },
  merge: { zh: '合并', ja: '結合', es: 'Unir', fr: 'Fusionner', de: 'Verbinden', hi: 'मर्ज', ar: 'دمج', he: 'מיזוג', tr: 'Birleştir' },
  split: { zh: '拆分', ja: '分割', es: 'Dividir', fr: 'Diviser', de: 'Teilen', hi: 'स्प्लिट', ar: 'تقسيم', he: 'פיצול', tr: 'Böl' },
  rotate: { zh: '旋转', ja: '回転', es: 'Rotar', fr: 'Pivoter', de: 'Drehen', hi: 'घुमाएँ', ar: 'تدوير', he: 'סיבוב', tr: 'Döndür' },
  crop: { zh: '裁剪', ja: '切り抜き', es: 'Recortar', fr: 'Recadrer', de: 'Zuschneiden', hi: 'क्रॉप', ar: 'قص', he: 'חיתוך', tr: 'Kırp' },
  resize: { zh: '调整尺寸', ja: 'リサイズ', es: 'Redimensionar', fr: 'Redimensionner', de: 'Größe ändern', hi: 'रीसाइज़', ar: 'تغيير المقاس', he: 'שינוי גודל', tr: 'Boyutlandır' },
  remove: { zh: '移除', ja: '削除', es: 'Eliminar', fr: 'Supprimer', de: 'Entfernen', hi: 'हटाएँ', ar: 'إزالة', he: 'הסר', tr: 'Kaldır' },
  image: { zh: '图片', ja: '画像', es: 'Imagen', fr: 'Image', de: 'Bild', hi: 'इमेज', ar: 'صورة', he: 'תמונה', tr: 'Görsel' },
  images: { zh: '图片', ja: '画像', es: 'Imágenes', fr: 'Images', de: 'Bilder', hi: 'इमेज', ar: 'صور', he: 'תמונות', tr: 'Görseller' },
  text: { zh: '文本', ja: 'テキスト', es: 'Texto', fr: 'Texte', de: 'Text', hi: 'टेक्स्ट', ar: 'نص', he: 'טקסט', tr: 'Metin' },
  file: { zh: '文件', ja: 'ファイル', es: 'Archivo', fr: 'Fichier', de: 'Datei', hi: 'फ़ाइल', ar: 'ملف', he: 'קובץ', tr: 'Dosya' },
  files: { zh: '文件', ja: 'ファイル', es: 'Archivos', fr: 'Fichiers', de: 'Dateien', hi: 'फ़ाइलें', ar: 'ملفات', he: 'קבצים', tr: 'Dosyalar' },
  audio: { zh: '音频', ja: '音声', es: 'Audio', fr: 'Audio', de: 'Audio', hi: 'ऑडियो', ar: 'صوت', he: 'אודיו', tr: 'Ses' },
  video: { zh: '视频', ja: '動画', es: 'Vídeo', fr: 'Vidéo', de: 'Video', hi: 'वीडियो', ar: 'فيديو', he: 'וידאו', tr: 'Video' },
  watermark: { zh: '水印', ja: '透かし', es: 'Marca de agua', fr: 'Filigrane', de: 'Wasserzeichen', hi: 'वॉटरमार्क', ar: 'علامة مائية', he: 'סימן מים', tr: 'Filigran' },
  redact: { zh: '涂黑脱敏', ja: '墨消し', es: 'Censurar', fr: 'Biffer', de: 'Schwärzen', hi: 'छुपाएँ', ar: 'طمس', he: 'הסתרה', tr: 'Sansürle' },
  batch: { zh: '批量', ja: '一括', es: 'Por lotes', fr: 'Par lot', de: 'Stapel', hi: 'बैच', ar: 'دفعة', he: 'קבוצתי', tr: 'Toplu' },
  encrypt: { zh: '加密', ja: '暗号化', es: 'Cifrar', fr: 'Chiffrer', de: 'Verschlüsseln', hi: 'एन्क्रिप्ट', ar: 'تشفير', he: 'הצפנה', tr: 'Şifrele' },
  decrypt: { zh: '解密', ja: '復号', es: 'Descifrar', fr: 'Déchiffrer', de: 'Entschlüsseln', hi: 'डिक्रिप्ट', ar: 'فك تشفير', he: 'פענוח', tr: 'Şifre Çöz' },
  compare: { zh: '对比', ja: '比較', es: 'Comparar', fr: 'Comparer', de: 'Vergleichen', hi: 'तुलना', ar: 'مقارنة', he: 'השוואה', tr: 'Karşılaştır' },
  metadata: { zh: '元数据', ja: 'メタデータ', es: 'Metadatos', fr: 'Métadonnées', de: 'Metadaten', hi: 'मेटाडेटा', ar: 'بيانات وصفية', he: 'מטא-דאטה', tr: 'Meta Veri' },
  sign: { zh: '签名', ja: '署名', es: 'Firmar', fr: 'Signer', de: 'Signieren', hi: 'हस्ताक्षर', ar: 'توقيع', he: 'חתימה', tr: 'İmzala' },
  unlock: { zh: '解锁', ja: 'ロック解除', es: 'Desbloquear', fr: 'Déverrouiller', de: 'Entsperren', hi: 'अनलॉक', ar: 'فتح قفل', he: 'פתיחת נעילה', tr: 'Kilidi Aç' },
  protect: { zh: '加密保护', ja: '保護', es: 'Proteger', fr: 'Protéger', de: 'Schützen', hi: 'सुरक्षा', ar: 'حماية', he: 'הגנה', tr: 'Koru' },
  to: { zh: '转', ja: '→', es: 'a', fr: 'vers', de: 'zu', hi: 'से', ar: 'إلى', he: 'ל-', tr: '→' },
};

function translateTitleWithGlossary(englishTitle: string, locale: NonEnLocale): string {
  const tokens = englishTitle.split(/\s+/);
  const joiner = locale === 'zh' || locale === 'ja' ? '' : ' ';
  let replaced = false;
  const out = tokens.map((tok) => {
    const clean = tok.toLowerCase();
    const mapped = TOKEN_GLOSSARY[clean]?.[locale];
    if (mapped) {
      replaced = true;
      return mapped;
    }
    return tok;
  });
  return replaced ? out.join(joiner) : englishTitle;
}

export function getToolTitle(tool: ToolDefinition, locale: LocaleCode): string {
  if (locale === 'en') return tool.title;
  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  if (flagship) return flagship.title;
  return translateTitleWithGlossary(tool.title, locale);
}

export function getToolDescription(tool: ToolDefinition, locale: LocaleCode): string {
  if (locale === 'en') return tool.description;
  const flagship = FLAGSHIP_TOOLS[tool.slug]?.[locale];
  if (flagship) return flagship.description;

  const localizedTitle = getToolTitle(tool, locale);
  for (const tpl of DESC_TAIL_TEMPLATES) {
    if (tool.description.endsWith(tpl.enTail)) {
      const locTail = tpl.map[locale];
      return locale === 'zh' || locale === 'ja'
        ? `${localizedTitle}：${locTail}`
        : `${localizedTitle} — ${locTail}`;
    }
  }

  const catMeta = getCategoryMeta(locale, tool.primaryCategory);
  return `${localizedTitle} (${catMeta.name}) · ${t(locale, 'runsInBrowser')}`;
}

export function getToolGuide(
  tool: ToolDefinition,
  locale: LocaleCode
): {
  summary: string;
  steps: [string, string, string];
  faqs: { q: string; a: string }[];
} {
  if (locale === 'en') {
    return {
      summary: tool.answerSummary || tool.description,
      steps: tool.howToSteps,
      faqs: tool.faqs,
    };
  }

  const title = getToolTitle(tool, locale);
  const desc = getToolDescription(tool, locale);
  const catName = getCategoryMeta(locale, tool.primaryCategory).name;
  const formats = tool.supportedFormats?.length ? tool.supportedFormats.join(' / ') : 'Browser';
  const mcpNote = tool.mcpTool ? ` (MCP: ${tool.mcpTool})` : '';

  const GUIDE_TEMPLATES: Record<
    NonEnLocale,
    {
      summary: string;
      steps: [string, string, string];
      faqs: { q: string; a: string }[];
    }
  > = {
    zh: {
      summary: `${title}属于 Jelly Tools「${catName}」分类，支持 ${formats}。${desc}${mcpNote}`,
      steps: [
        `将本地文件或内容拖入、粘贴或选择加载到「${title}」工作区。`,
        `在界面中调整所需参数并实时预览输出效果，支持格式包括 ${formats}。`,
        `直接在当前浏览器内完成处理并下载导出或一键复制，全程零上传。`,
      ],
      faqs: [
        {
          q: `${title} 会上传我的文件或内容到服务器吗？`,
          a: `不会。所有解析、计算与导出均在你的浏览器标签页内存完成，不向任何后端发送数据。`,
        },
        {
          q: `${title} 支持哪些输入与输出格式？`,
          a: `支持 ${formats}，同时可直接通过主页通用拖放区或全局搜索（⌘K）唤醒使用。`,
        },
        {
          q: `是否免费且可离线使用？`,
          a: `全部 546 个工具均完全免费、免注册、无水印；页面加载后即可在本地浏览器直接执行。`,
        },
      ],
    },
    ja: {
      summary: `${title} は Jelly Tools の「${catName}」カテゴリーのツールです（対応形式: ${formats}）。${desc}${mcpNote}`,
      steps: [
        `ローカルファイルまたはテキストを「${title}」にドロップ・貼り付け・選択します。`,
        `必要に応じて設定を調整し、リアルタイムプレビューを確認します（${formats}）。`,
        `ブラウザ内で処理を完了し、サーバーへ送信せずそのままダウンロードまたはコピーします。`,
      ],
      faqs: [
        {
          q: `${title} はファイルを外部サーバーに送信しますか？`,
          a: `いいえ。すべての変換・解析・出力はブラウザタブ内のメモリのみで完結します。`,
        },
        {
          q: `${title} の対応フォーマットは何ですか？`,
          a: `主に ${formats} に対応しています。`,
        },
        {
          q: `アカウント登録や料金は必要ですか？`,
          a: `不要です。全 546 ツールを無料・透かしなし・ログイン不要で利用できます。`,
        },
      ],
    },
    es: {
      summary: `${title} pertenece a la categoría ${catName} de Jelly Tools (${formats}). ${desc}${mcpNote}`,
      steps: [
        `Suelta, pega o selecciona tu archivo o texto en ${title}.`,
        `Ajusta las opciones necesarias y revisa la vista previa en vivo (${formats}).`,
        `Descarga o copia el resultado generado directamente en tu navegador sin subidas.`,
      ],
      faqs: [
        {
          q: `¿${title} sube mis archivos a algún servidor?`,
          a: `No. Todo se procesa dentro de la memoria de tu pestaña del navegador.`,
        },
        {
          q: `¿Qué formatos admite ${title}?`,
          a: `Admite ${formats} de forma directa en local.`,
        },
        {
          q: `¿Es gratis y sin registro?`,
          a: `Sí. Las 546 herramientas son gratuitas, sin marcas de agua ni cuenta.`,
        },
      ],
    },
    fr: {
      summary: `${title} fait partie de la catégorie ${catName} de Jelly Tools (${formats}). ${desc}${mcpNote}`,
      steps: [
        `Déposez, collez ou sélectionnez votre fichier ou contenu dans ${title}.`,
        `Réglez les paramètres et vérifiez le résultat en direct (${formats}).`,
        `Téléchargez ou copiez la sortie localement sans aucun envoi vers un serveur.`,
      ],
      faqs: [
        {
          q: `${title} envoie-t-il mes fichiers sur un serveur ?`,
          a: `Non. Tout est exécuté localement dans la mémoire de votre navigateur.`,
        },
        {
          q: `Quels formats sont pris en charge ?`,
          a: `${title} gère ${formats} directement côté client.`,
        },
        {
          q: `Est-ce gratuit et sans compte ?`,
          a: `Oui, les 546 outils sont gratuits, sans filigrane ni inscription.`,
        },
      ],
    },
    de: {
      summary: `${title} gehört zur Kategorie ${catName} bei Jelly Tools (${formats}). ${desc}${mcpNote}`,
      steps: [
        `Datei oder Eingabe direkt in ${title} ablegen, einfügen oder auswählen.`,
        `Parameter einstellen und die Live-Vorschau prüfen (${formats}).`,
        `Ergebnis lokal im Browser herunterladen oder kopieren, ganz ohne Upload.`,
      ],
      faqs: [
        {
          q: `Lädt ${title} Dateien auf einen Server hoch?`,
          a: `Nein. Die gesamte Verarbeitung läuft lokal im Arbeitsspeicher deines Browsers.`,
        },
        {
          q: `Welche Formate unterstützt ${title}?`,
          a: `Unterstützt werden unter anderem ${formats}.`,
        },
        {
          q: `Ist die Nutzung kostenlos und ohne Anmeldung?`,
          a: `Ja. Alle 546 Tools sind kostenlos, ohne Wasserzeichen und ohne Konto nutzbar.`,
        },
      ],
    },
    hi: {
      summary: `${title} Jelly Tools की «${catName}» श्रेणी में आता है (${formats})। ${desc}${mcpNote}`,
      steps: [
        `${title} में अपनी फ़ाइल या सामग्री ड्रॉप करें, पेस्ट करें या चुनें।`,
        `आवश्यक विकल्प बदलें और तुरंत लाइव प्रीव्यू देखें (${formats})।`,
        `बिना किसी सर्वर अपलोड के सीधे ब्राउज़र से परिणाम कॉपी या डाउनलोड करें।`,
      ],
      faqs: [
        {
          q: `क्या ${title} मेरी फ़ाइलें किसी सर्वर पर भेजता है?`,
          a: `नहीं। पूरी प्रोसेसिंग केवल आपके ब्राउज़र टैब की मेमोरी में होती है।`,
        },
        {
          q: `यह कौन-कौन से फ़ॉर्मेट सपोर्ट करता है?`,
          a: `यह ${formats} फ़ॉर्मेट के साथ लोकल रूप से काम करता है।`,
        },
        {
          q: `क्या यह मुफ़्त और बिना लॉगिन उपलब्ध है?`,
          a: `हाँ। सभी 546 टूल पूरी तरह मुफ़्त और बिना अकाउंट के उपलब्ध हैं।`,
        },
      ],
    },
    ar: {
      summary: `${title} ضمن تصنيف «${catName}» في Jelly Tools (${formats}). ${desc}${mcpNote}`,
      steps: [
        `اسحب ملفك أو الصق المحتوى أو اختره من جهازك داخل ${title}.`,
        `اضبط الإعدادات وعاين النتيجة مباشرة (${formats}).`,
        `حمّل المخرجات أو انسخها محلياً من متصفحك دون رفع أي بيانات.`,
      ],
      faqs: [
        {
          q: `هل يرفع ${title} ملفاتي إلى أي خادم؟`,
          a: `لا. تتم المعالجة بالكامل داخل ذاكرة تبويب المتصفح على جهازك فقط.`,
        },
        {
          q: `ما الصيغ التي يدعمها ${title}؟`,
          a: `يدعم صيغ ${formats} مباشرة في المتصفح.`,
        },
        {
          q: `هل الأداة مجانية وبدون حساب؟`,
          a: `نعم، جميع الأدوات الـ 546 مجانية دون علامة مائية ودون تسجيل دخول.`,
        },
      ],
    },
    he: {
      summary: `${title} הוא כלי בקטגוריית «${catName}» של Jelly Tools (${formats}). ${desc}${mcpNote}`,
      steps: [
        `גרור, הדבק או בחר קובץ או תוכן מהמכשיר לתוך ${title}.`,
        `התאם את ההגדרות וצפה בתצוגה המקדימה בזמן אמת (${formats}).`,
        `הורד או העתק את הפלט מקומית ישירות מהדפדפן ללא העלאת נתונים.`,
      ],
      faqs: [
        {
          q: `האם ${title} מעלה את הקבצים שלי לשרת?`,
          a: `לא. כל העיבוד מתבצע בלעדית בזיכרון לשונית הדפדפן במכשיר שלך.`,
        },
        {
          q: `אילו פורמטים ${title} תומך?`,
          a: `תומך ישירות בפורמטים ${formats} מקומית בדפדפן.`,
        },
        {
          q: `האם הכלי חינמי וללא הרשמה?`,
          a: `כן, כל 546 הכלים חינמיים לחלוטין ללא סימן מים וללא צורך בחשבון.`,
        },
      ],
    },
    tr: {
      summary: `${title}, Jelly Tools’un «${catName}» kategorisinde yer alır (${formats}). ${desc}${mcpNote}`,
      steps: [
        `${title} içine cihazınızdan dosya sürükleyin, yapıştırın veya seçin.`,
        `Parametreleri ayarlayıp canlı önizlemeyi kontrol edin (${formats}).`,
        `Hiçbir veri yüklemeden sonucu doğrudan tarayıcınızdan kopyalayın veya indirin.`,
      ],
      faqs: [
        {
          q: `${title} dosyalarımı sunucuya yükler mi?`,
          a: `Hayır. Tüm işlemler yalnızca cihazınızdaki tarayıcı sekmesi belleğinde çalışır.`,
        },
        {
          q: `${title} hangi formatları destekler?`,
          a: `Tarayıcıda doğrudan ${formats} formatlarını yerel olarak destekler.`,
        },
        {
          q: `Ücretsiz ve kayıtsız mı?`,
          a: `Evet, 546 aracın tamamı ücretsiz, filigransız ve hesap gerektirmeden kullanılabilir.`,
        },
      ],
    },
  };

  return GUIDE_TEMPLATES[locale];
}

export function getCategoryGeoLocalized(catId: CategoryId, locale: LocaleCode, toolBySlug: Record<string, ToolDefinition>) {
  const geo = seoContent.categoryGeo[catId];
  if (!geo) return undefined;
  if (locale === 'en') return geo;

  const catMeta = getCategoryMeta(locale, catId);
  const localizedRows = geo.comparisonRows.map((row) => {
    const tool = toolBySlug[row.toolSlug];
    return {
      ...row,
      toolTitle: tool ? getToolTitle(tool, locale) : row.toolTitle,
      task: tool ? getToolDescription(tool, locale) : row.task,
    };
  });

  const FAQ_BY_LOCALE: Record<NonEnLocale, { q: string; a: string }[]> = {
    zh: [
      {
        q: `${catMeta.name}工具如何保证文件隐私安全？`,
        a: `所有操作均在当前浏览器标签页内存中执行，文件绝不上传至任何服务器。`,
      },
      {
        q: `${catMeta.name}工具是否免费且支持批量处理？`,
        a: `全部工具完全免费、免注册、无水印；支持浏览器内批量处理与即时导出。`,
      },
      {
        q: `是否可以通过 AI Agent / MCP 调用相关能力？`,
        a: `可参考上方表格中的 MCP 标识，使用 @qiwihui/jellytools-mcp 在本地或自托管环境中调用。`,
      },
    ],
    ja: [
      {
        q: `${catMeta.name}ツールはファイルを外部へ送信しますか？`,
        a: `いいえ。すべてブラウザタブ内のローカルメモリで処理され、端末から送信されません。`,
      },
      {
        q: `無料で制限なく利用できますか？`,
        a: `はい。アカウント登録や透かしなしでそのままご利用いただけます。`,
      },
      {
        q: `AI エージェントから MCP 経由で利用できますか？`,
        a: `表内の MCP 列に対応するツールは @qiwihui/jellytools-mcp から呼び出せます。`,
      },
    ],
    es: [
      {
        q: `¿Las herramientas de ${catMeta.name} suben archivos?`,
        a: `No. Todo se ejecuta localmente en tu navegador sin transferencias a servidores.`,
      },
      {
        q: `¿Son gratuitas y sin marcas de agua?`,
        a: `Sí, 100% gratuitas y listas para usar sin registro.`,
      },
      {
        q: `¿Se pueden usar mediante MCP con agentes IA?`,
        a: `Las herramientas marcadas en la columna MCP están disponibles en @qiwihui/jellytools-mcp.`,
      },
    ],
    fr: [
      {
        q: `Les outils ${catMeta.name} envoient-ils des fichiers ?`,
        a: `Non. Tous les traitements restent strictement dans la mémoire du navigateur.`,
      },
      {
        q: `Sont-ils gratuits et sans filigrane ?`,
        a: `Oui, sans compte ni limite d’export.`,
      },
      {
        q: `Sont-ils accessibles via MCP ?`,
        a: `Les outils marqués dans la colonne MCP sont exposés par @qiwihui/jellytools-mcp.`,
      },
    ],
    de: [
      {
        q: `Werden Dateien in ${catMeta.name}-Tools hochgeladen?`,
        a: `Nein. Alle Schritte laufen lokal im Arbeitsspeicher deines Browsers.`,
      },
      {
        q: `Sind alle Tools kostenlos nutzbar?`,
        a: `Ja, ohne Konto, ohne Wasserzeichen und ohne Server-Upload.`,
      },
      {
        q: `Gibt es eine MCP-Integration für KI-Agenten?`,
        a: `Einträge mit MCP-Badge lassen sich direkt über @qiwihui/jellytools-mcp aufrufen.`,
      },
    ],
    hi: [
      {
        q: `क्या ${catMeta.name} टूल फ़ाइलें अपलोड करते हैं?`,
        a: `नहीं। सभी कार्य सीधे आपके ब्राउज़र में बिना सर्वर अपलोड के चलते हैं।`,
      },
      {
        q: `क्या यह मुफ़्त और बिना लॉगिन उपलब्ध है?`,
        a: `हाँ, सभी टूल मुफ़्त और बिना वॉटरमार्क के हैं।`,
      },
      {
        q: `क्या AI एजेंट MCP के ज़रिए इन्हें उपयोग कर सकते हैं?`,
        a: `तालिका में MCP कॉलम वाले टूल @qiwihui/jellytools-mcp में उपलब्ध हैं।`,
      },
    ],
    ar: [
      {
        q: `هل ترفع أدوات ${catMeta.name} الملفات إلى خادم؟`,
        a: `لا. جميع العمليات تتم محلياً داخل متصفحك دون مغادرة الجهاز.`,
      },
      {
        q: `هل الأدوات مجانية وبدون قيود؟`,
        a: `نعم، مجانية بالكامل دون تسجيل أو علامة مائية.`,
      },
      {
        q: `هل يمكن تشغيلها عبر MCP للوكلاء؟`,
        a: `الأدوات الموضحة في عمود MCP متوفرة داخل حزمة @qiwihui/jellytools-mcp.`,
      },
    ],
    he: [
      {
        q: `האם כלי ${catMeta.name} מעלים קבצים לשרת?`,
        a: `לא. כל הפעולות רצות מקומית בזיכרון לשונית הדפדפן מבלי לצאת מהמכשיר.`,
      },
      {
        q: `האם הכלים חינמיים ומתאימים לעיבוד קבוצתי?`,
        a: `כל הכלים חינמיים לחלוטין, ללא הרשמה וללא סימן מים, עם ייצוא מיידי.`,
      },
      {
        q: `האם ניתן להפעיל את היכולות דרך AI Agent / MCP?`,
        a: `כלים המסומנים בעמודת MCP זמינים בחבילה @qiwihui/jellytools-mcp לשימוש מקומי או מתארח.`,
      },
    ],
    tr: [
      {
        q: `${catMeta.name} araçları dosyaları sunucuya yükler mi?`,
        a: `Hayır. Tüm işlemler tarayıcı sekmenizin belleğinde yerelde gerçekleşir.`,
      },
      {
        q: `Araçlar ücretsiz ve toplu işleme uygun mu?`,
        a: `Tüm araçlar tamamen ücretsiz, kayıtsız, filigransız ve anlık dışa aktarım desteklidir.`,
      },
      {
        q: `Yapay zekâ ajanları bu yetenekleri MCP ile çağırabilir mi?`,
        a: `Yukarıdaki tabloda MCP sütununda belirtilen araçlar @qiwihui/jellytools-mcp üzerinden çağrılabilir.`,
      },
    ],
  };

  return {
    ...geo,
    summary: catMeta.description,
    comparisonRows: localizedRows,
    faqs: FAQ_BY_LOCALE[locale],
  };
}

export function matchesToolQuery(tool: ToolDefinition, rawQuery: string, locale: LocaleCode): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (
    tool.title.toLowerCase().includes(q) ||
    tool.slug.toLowerCase().includes(q) ||
    tool.description.toLowerCase().includes(q)
  ) {
    return true;
  }
  if (locale !== 'en') {
    const locTitle = getToolTitle(tool, locale).toLowerCase();
    const locDesc = getToolDescription(tool, locale).toLowerCase();
    const catName = getCategoryMeta(locale, tool.primaryCategory).name.toLowerCase();
    if (locTitle.includes(q) || locDesc.includes(q) || catName.includes(q)) {
      return true;
    }
  }
  return false;
}
