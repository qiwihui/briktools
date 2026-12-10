import seoContent from '../config/seo-content.json';
import type { CategoryId, LocaleCode, ToolDefinition } from '../types/tool';
import toolsI18nData from './toolsI18nData.json';
import { getCategoryMeta, t } from './translations';

type LocalizedEntry = { title: string; description: string };
type NonEnLocale = Exclude<LocaleCode, 'en'>;
type FlagshipTable = Record<string, Partial<Record<NonEnLocale, LocalizedEntry>>>;
type GuideTemplate = {
  summary: string;
  steps: [string, string, string];
  faqs: { q: string; a: string }[];
};

const FLAGSHIP_TOOLS = toolsI18nData.flagshipTools as FlagshipTable;
const DESC_TAIL_TEMPLATES = toolsI18nData.descTailTemplates as {
  enTail: string;
  map: Record<NonEnLocale, string>;
}[];
const TOKEN_GLOSSARY = toolsI18nData.tokenGlossary as Record<string, Record<NonEnLocale, string>>;
const GUIDE_TEMPLATES = toolsI18nData.guideTemplates as Record<NonEnLocale, GuideTemplate>;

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

function interpolateTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(title|catName|formats|desc|mcpNote)\}/g, (_, k) => vars[k] ?? '');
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
  const vars = { title, catName, formats, desc, mcpNote };
  const tpl = GUIDE_TEMPLATES[locale];

  return {
    summary: interpolateTemplate(tpl.summary, vars),
    steps: [
      interpolateTemplate(tpl.steps[0], vars),
      interpolateTemplate(tpl.steps[1], vars),
      interpolateTemplate(tpl.steps[2], vars),
    ],
    faqs: tpl.faqs.map((f) => ({
      q: interpolateTemplate(f.q, vars),
      a: interpolateTemplate(f.a, vars),
    })),
  };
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
        a: `可参考上方表格中的 MCP 标识，使用 @qiwihui/briktools-mcp 在本地或自托管环境中调用。`,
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
        a: `表内の MCP 列に対応するツールは @qiwihui/briktools-mcp から呼び出せます。`,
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
        a: `Las herramientas marcadas en la columna MCP están disponibles en @qiwihui/briktools-mcp.`,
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
        a: `Les outils marqués dans la colonne MCP sont exposés par @qiwihui/briktools-mcp.`,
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
        a: `Einträge mit MCP-Badge lassen sich direkt über @qiwihui/briktools-mcp aufrufen.`,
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
        a: `तालिका में MCP कॉलम वाले टूल @qiwihui/briktools-mcp में उपलब्ध हैं।`,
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
        a: `الأدوات الموضحة في عمود MCP متوفرة داخل حزمة @qiwihui/briktools-mcp.`,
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
        a: `כלים המסומנים בעמודת MCP זמינים בחבילה @qiwihui/briktools-mcp לשימוש מקומי או מתארח.`,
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
        a: `Yukarıdaki tabloda MCP sütununda belirtilen araçlar @qiwihui/briktools-mcp üzerinden çağrılabilir.`,
      },
    ],
    pt: [
      {
        q: `As ferramentas de ${catMeta.name} enviam arquivos para algum servidor?`,
        a: `Não. Todas as operações rodam localmente na memória da aba do seu navegador sem sair do dispositivo.`,
      },
      {
        q: `As ferramentas são gratuitas e aceitam lotes?`,
        a: `Sim, todas são totalmente gratuitas, sem cadastro nem marca d’água, com exportação imediata.`,
      },
      {
        q: `Posso acionar esses recursos com agentes de IA via MCP?`,
        a: `As ferramentas marcadas na coluna MCP estão disponíveis em @qiwihui/briktools-mcp para uso local ou auto-hospedado.`,
      },
    ],
    ko: [
      {
        q: `${catMeta.name} 도구는 파일을 서버로 업로드하나요?`,
        a: `아니요. 모든 작업은 브라우저 탭 메모리 내부에서 로컬로 실행되며 파일이 기기를 떠나지 않습니다.`,
      },
      {
        q: `도구는 무료이며 일괄 처리를 지원하나요?`,
        a: `네. 모든 도구는 완전히 무료이며 가입이나 워터마크 없이 즉시 내보낼 수 있습니다.`,
      },
      {
        q: `AI 에이전트가 MCP를 통해 이 기능을 호출할 수 있나요?`,
        a: `표의 MCP 열에 표시된 도구는 @qiwihui/briktools-mcp를 통해 로컬 또는 자체 호스팅 환경에서 호출할 수 있습니다.`,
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
