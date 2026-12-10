import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Coffee, ExternalLink, FileText, HardDrive, ShieldCheck, Star, Trash2 } from 'lucide-react';
import { BrutalButton, BrutalToggle } from '../components/ui';
import { BRAND } from '../config/brand';
import seoContent from '../config/seo-content.json';
import { localePath, t } from '../i18n/translations';
import type { LocaleCode } from '../types/tool';
import { getToolDescription, getToolTitle } from '../i18n/toolsI18n';
import { TOOL_BY_SLUG } from '../registry';
import { useApp } from '../store/AppContext';
import { estimateLocalStorageUsage } from '../store/db';
import { formatBytes } from '../store/fileDetector';
import { ToolIconBadge } from './ToolIcon';
import { useDocumentMeta } from './useDocumentMeta';

export const RecentPage: React.FC = () => {
  const { settings, recentTools, recentFiles, clearRecentTools, clearRecentFiles, setPendingFile } = useApp();
  const locale = settings.locale;
  const pageMeta = seoContent.locales[locale]?.staticPages?.recent ?? seoContent.locales.en.staticPages.recent;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/recent/',
    locale,
    robots: 'noindex, follow',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="display-heading text-3xl">{t(locale, 'recent')}</h1>
          <p className="mt-1 text-sm text-[var(--ink-2)]">{t(locale, 'recentSubtitle')}</p>
        </div>
        <div className="flex gap-2">
          <BrutalButton size="sm" onClick={() => void clearRecentFiles()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t(locale, 'clearFiles')}</span>
          </BrutalButton>
          <BrutalButton size="sm" onClick={() => void clearRecentTools()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>{t(locale, 'clearHistory')}</span>
          </BrutalButton>
        </div>
      </div>

      <section className="space-y-2.5">
        <h2 className="mono-label text-[var(--ink-3)]">
          {t(locale, 'recentFilesHeading')} ({recentFiles.length})
        </h2>
        {recentFiles.length === 0 ? (
          <div className="brutal-card p-5 text-sm text-[var(--ink-3)]">{t(locale, 'noRecentFiles')}</div>
        ) : (
          <div className="space-y-2">
            {recentFiles.map((f) => (
              <div key={f.id} className="brutal-card flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{f.name}</div>
                  <div className="font-mono text-xs text-[var(--ink-3)]">
                    {f.kind.toUpperCase()} · {formatBytes(f.size)} · {new Date(f.usedAt).toLocaleString(locale)}
                  </div>
                </div>
                {f.blob ? (
                  <Link
                    to={localePath(locale, f.kind === 'pdf' ? '/tools/pdf-studio/' : '/tools/photo-editor/')}
                    onClick={() => {
                      if (f.blob instanceof File) setPendingFile(f.blob);
                      else if (f.blob) setPendingFile(new File([f.blob], f.name, { type: f.type }));
                    }}
                    className="brutal-btn px-3 py-1 text-xs"
                  >
                    {t(locale, 'reopen')}
                  </Link>
                ) : (
                  <span className="font-mono text-[11px] text-[var(--ink-3)]">{t(locale, 'metadataOnly')}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="mono-label text-[var(--ink-3)]">
          {t(locale, 'recentlyUsedHeading')} ({recentTools.length})
        </h2>
        {recentTools.length === 0 ? (
          <div className="brutal-card p-5 text-sm text-[var(--ink-3)]">{t(locale, 'noRecentTools')}</div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recentTools.map((r) => {
              const tool = TOOL_BY_SLUG[r.slug];
              if (!tool) return null;
              return (
                <Link
                  key={r.slug}
                  to={localePath(locale, `/tools/${tool.slug}/`)}
                  data-cat={tool.primaryCategory}
                  className="brutal-card brutal-card-interactive flex items-center gap-3 p-3.5"
                >
                  <ToolIconBadge tool={tool} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-[var(--ink)]">
                      {getToolTitle(tool, locale)}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-3)]">
                      <Clock className="h-3 w-3" />
                      <span>{new Date(r.usedAt).toLocaleTimeString(locale)}</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export const FavoritesPage: React.FC = () => {
  const { settings, favorites, toggleFavorite } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.favorites ?? seoContent.locales.en.staticPages.favorites;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/favorites/',
    locale,
    robots: 'noindex, follow',
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="display-heading text-3xl">{t(locale, 'favorites')}</h1>
        <p className="mt-1 text-sm text-[var(--ink-2)]">{t(locale, 'favoritesSubtitle')}</p>
      </div>

      {favorites.length === 0 ? (
        <div className="brutal-card p-6 text-sm text-[var(--ink-2)]">{t(locale, 'noFavorites')}</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {favorites.map((slug) => {
            const tool = TOOL_BY_SLUG[slug];
            if (!tool) return null;
            return (
              <div
                key={slug}
                data-cat={tool.primaryCategory}
                className="brutal-card brutal-card-interactive relative flex items-center justify-between p-4"
              >
                <Link to={localePath(locale, `/tools/${slug}/`)} className="flex min-w-0 flex-1 items-start gap-3 pe-8">
                  <ToolIconBadge tool={tool} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-[var(--ink)]">{getToolTitle(tool, locale)}</div>
                    <div className="mt-1 text-xs text-[var(--ink-2)]">{getToolDescription(tool, locale)}</div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => void toggleFavorite(slug)}
                  aria-label={t(locale, 'unstar')}
                  className="cursor-pointer p-1"
                >
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    settings,
    setTheme,
    setTrackRecentFiles,
    setKeepFileCopies,
    toggleSidebar,
    clearRecentFiles,
    clearRecentTools,
    eraseAllData,
  } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.settings ?? seoContent.locales.en.staticPages.settings;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/settings/',
    locale,
    robots: 'noindex, follow',
  });
  const [usage, setUsage] = useState<{
    totalBytes: number;
    favoritesCount: number;
    recentToolsCount: number;
    recentFilesCount: number;
    savedProjectsCount: number;
  } | null>(null);

  const refreshUsage = () => {
    void estimateLocalStorageUsage().then(setUsage);
  };

  useEffect(() => {
    refreshUsage();
  }, [settings]);

  const themeLabels: Record<'light' | 'dark' | 'system', string> = {
    light: t(locale, 'themeLight'),
    dark: t(locale, 'themeDark'),
    system: t(locale, 'themeSystem'),
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <h1 className="display-heading text-3xl">{t(locale, 'settings')}</h1>
        <p className="mt-1 text-sm text-[var(--ink-2)]">{t(locale, 'settingsSubtitle')}</p>
      </div>

      {/* Appearance */}
      <div className="brutal-card space-y-4 p-5">
        <div className="text-sm font-bold tracking-tight text-[var(--ink)]">{t(locale, 'appearance')}</div>
        <div className="flex flex-wrap gap-2">
          {(['light', 'dark', 'system'] as const).map((th) => (
            <button
              key={th}
              type="button"
              onClick={() => setTheme(th)}
              className={`brutal-btn capitalize ${
                settings.theme === th ? 'brutal-btn-primary' : ''
              }`}
            >
              {themeLabels[th]}
            </button>
          ))}
        </div>
        <BrutalToggle
          label={t(locale, 'sidebarExpanded')}
          description={t(locale, 'sidebarExpandedDesc')}
          checked={!settings.sidebarCollapsed}
          onChange={() => toggleSidebar()}
        />
      </div>

      {/* History & Copies */}
      <div className="brutal-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold tracking-tight text-[var(--ink)]">
            {t(locale, 'recentFilesHistory')}
          </div>
          <div className="flex gap-2">
            <BrutalButton size="sm" onClick={() => void clearRecentFiles().then(refreshUsage)}>
              {t(locale, 'clearFiles')}
            </BrutalButton>
            <BrutalButton size="sm" onClick={() => void clearRecentTools().then(refreshUsage)}>
              {t(locale, 'clearHistory')}
            </BrutalButton>
          </div>
        </div>
        <BrutalToggle
          label={t(locale, 'recentFilesHeading')}
          description={t(locale, 'recentFilesToggleDesc')}
          checked={settings.trackRecentFiles}
          onChange={setTrackRecentFiles}
        />
        <BrutalToggle
          label={t(locale, 'keepCopies')}
          description={t(locale, 'keepCopiesDesc')}
          checked={settings.keepFileCopies}
          onChange={setKeepFileCopies}
        />
      </div>

      {/* Storage Meter */}
      <div className="brutal-card space-y-4 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold tracking-tight text-[var(--ink)]">
            <HardDrive className="h-4 w-4 text-[var(--accent)]" />
            <span>{t(locale, 'localDataStorage')}</span>
          </div>
          <span className="font-mono text-xs font-semibold text-[var(--ink-2)]">
            {usage ? `${formatBytes(usage.totalBytes)} ${t(locale, 'usedSuffix')}` : t(locale, 'calculating')}
          </span>
        </div>
        {usage && (
          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statFavorites')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.favoritesCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statRecentTools')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.recentToolsCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statRecentFiles')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.recentFilesCount}</div>
            </div>
            <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-2.5">
              <div className="font-mono text-[10px] text-[var(--ink-3)]">{t(locale, 'statProjects')}</div>
              <div className="mt-0.5 text-base font-bold text-[var(--ink)]">{usage.savedProjectsCount}</div>
            </div>
          </div>
        )}
        <BrutalButton
          variant="danger"
          onClick={() => void eraseAllData().then(refreshUsage)}
        >
          <Trash2 className="h-4 w-4" />
          <span>{t(locale, 'eraseAllData')}</span>
        </BrutalButton>
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC = () => {
  const { settings, eraseAllData } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.privacy ?? seoContent.locales.en.staticPages.privacy;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/privacy/',
    locale,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  const [usage, setUsage] = useState<{ totalBytes: number; quotaBytes?: number | null } | null>(null);

  useEffect(() => {
    void estimateLocalStorageUsage().then((u) => {
      setUsage({ totalBytes: u.totalBytes, quotaBytes: u.quotaBytes });
    });
  }, []);

  const usageText = usage
    ? `${formatBytes(usage.totalBytes)} ${t(locale, 'usedSuffix')}${usage.quotaBytes ? ` / ${formatBytes(usage.quotaBytes)}` : ''}`
    : t(locale, 'checking');

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="brutal-card border-emerald-500/30 bg-emerald-500/10 p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-bold uppercase text-emerald-700 [[data-theme=dark]_&]:text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t(locale, 'zeroUploadArch')}</span>
        </div>
        <h1 className="display-heading mt-3 text-3xl text-[var(--ink)]">{t(locale, 'privacy')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">{t(locale, 'privacyHeroDesc')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="brutal-card p-5">
          <h2 className="text-sm font-bold text-[var(--ink)]">{t(locale, 'inBrowserProcessing')}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
            {t(locale, 'inBrowserProcessingDesc')}
          </p>
        </div>
        <div className="brutal-card p-5">
          <h2 className="text-sm font-bold text-[var(--ink)]">{t(locale, 'sanitizedRendering')}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">
            {t(locale, 'sanitizedRenderingDesc')}
          </p>
        </div>
      </div>

      <div className="brutal-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="mono-label text-[var(--ink-3)]">{t(locale, 'eeatBadge')}</div>
            <h2 className="mt-1 text-base font-bold text-[var(--ink)]">{t(locale, 'eeatTitle')}</h2>
          </div>
          <a
            href={BRAND.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="brutal-btn px-3 py-1.5 text-xs"
          >
            <span>{t(locale, 'openGithub')}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
        <p className="text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'eeatDesc')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3.5">
            <div className="font-mono text-[11px] font-bold text-[var(--accent)]">01</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'eeatStep1')}</p>
          </div>
          <div className="rounded-[12px] border border-[var(--line-mid)] bg-[var(--field)] p-3.5">
            <div className="font-mono text-[11px] font-bold text-[var(--accent)]">02</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'eeatStep2')}</p>
          </div>
        </div>
      </div>

      <div className="brutal-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="text-sm font-bold text-[var(--ink)]">{t(locale, 'browserStorageInventory')}</div>
          <div className="mt-1 font-mono text-xs text-[var(--ink-2)]">{usageText}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={localePath(locale, '/terms/')} className="brutal-btn px-3 py-1.5 text-xs">
            <FileText className="h-3.5 w-3.5" />
            <span>{t(locale, 'terms')}</span>
          </Link>
          <BrutalButton
            variant="danger"
            onClick={() => void eraseAllData().then(() => setUsage({ totalBytes: 0 }))}
          >
            {t(locale, 'eraseLocalData')}
          </BrutalButton>
        </div>
      </div>
    </div>
  );
};

interface TermsCopy {
  badge: string;
  intro: string;
  sections: Array<{ title: string; body: string }>;
  updated: string;
}

const TERMS_COPY: Record<LocaleCode, TermsCopy> = {
  en: {
    badge: 'MIT OPEN SOURCE · NO ACCOUNT REQUIRED',
    intro:
      'These Terms of Service govern your use of BrikTools web utilities at https://briktools.com and the @qiwihui/briktools-mcp server (local stdio and stateless Streamable HTTP at https://mcp.briktools.com/mcp).',
    updated: 'Last updated: 2026-12-04',
    sections: [
      {
        title: '1. Service Scope & Free Access',
        body: 'BrikTools provides 271 free client-side browser utilities and 24 read-only MCP tools for developer, data, security, text, design, and unit workflows without user registration or usage quotas.',
      },
      {
        title: '2. Client-Side & Stateless MCP Processing',
        body: 'All web utilities execute locally in your browser tab via Web APIs and IndexedDB. The hosted Streamable HTTP MCP endpoint is stateless, logs no user tool payloads, and enforces no server-side storage; for sensitive secrets or private keys, run locally in the browser or via npx -y @qiwihui/briktools-mcp over stdio.',
      },
      {
        title: '3. Acceptable Use',
        body: 'You agree not to abuse, flood, probe, or disrupt the hosted https://mcp.briktools.com/mcp endpoint or use the tools for unlawful activity, malware distribution, or automated denial-of-service traffic.',
      },
      {
        title: '4. MIT License & No Warranty',
        body: 'The software is provided under the MIT License "AS IS", without warranty of any kind, express or implied. Verify critical cryptographic, financial, legal, or production outputs independently.',
      },
      {
        title: '5. Changes & Contact',
        body: 'These terms may be updated as new tools or endpoints are added. Questions or abuse reports can be sent to hi@qiwihui.com or via the GitHub repository.',
      },
    ],
  },
  zh: {
    badge: 'MIT 开源 · 无需注册账号',
    intro:
      '本服务条款适用于 https://briktools.com 网页端纯本地工具以及 @qiwihui/briktools-mcp 服务端（含本地 stdio 与位于 https://mcp.briktools.com/mcp 的无状态 Streamable HTTP 端点）。',
    updated: '最近更新：2026-12-04',
    sections: [
      {
        title: '1. 服务范围与免费使用',
        body: 'BrikTools 免费提供 271 款浏览器本地工具与 24 个只读 MCP 工具，覆盖开发、数据、安全、文本、设计与换算场景，无需注册或订阅。',
      },
      {
        title: '2. 本地执行与无状态 MCP 处理',
        body: '网页工具全部通过浏览器 Web API 与 IndexedDB 在本地标签页内完成计算。托管 Streamable HTTP 端点完全无状态且不持久化用户请求载荷；涉及私钥、口令等高敏感数据时，建议直接使用浏览器本地页面或本地运行 npx -y @qiwihui/briktools-mcp。',
      },
      {
        title: '3. 合理使用规范',
        body: '禁止对 https://mcp.briktools.com/mcp 发起恶意压测、高频爬虫轰炸、漏洞扫描或其他影响服务可用性的行为，也不得将工具用于违法用途。',
      },
      {
        title: '4. MIT 开源许可与免责声明',
        body: '本项目源码以 MIT 协议开源，按“现状（AS IS）”提供，不作任何明示或默示担保。用于生产加密、财务核算或合规用途的结果请自行二次核验。',
      },
      {
        title: '5. 条款变更与联系方式',
        body: '条款可能随功能或端点调整而更新。如有疑问或反馈，可发送邮件至 hi@qiwihui.com 或通过 GitHub 仓库联系维护者。',
      },
    ],
  },
  ja: {
    badge: 'MIT オープンソース · アカウント不要',
    intro:
      '本利用規約は https://briktools.com のブラウザツールおよび @qiwihui/briktools-mcp（ローカル stdio および https://mcp.briktools.com/mcp のステートレス Streamable HTTP）の利用に適用されます。',
    updated: '最終更新日：2026-12-04',
    sections: [
      {
        title: '1. 提供範囲と無料利用',
        body: 'BrikTools は登録不要で 271 種類のローカルブラウザツールと 24 種類の読み取り専用 MCP ツールを無料で提供します。',
      },
      {
        title: '2. クライアント処理とステートレス MCP',
        body: 'Web ツールはすべてブラウザ内で完結します。ホスト型 MCP エンドポイントはステートレスであり入力データを保存しません。機密鍵やパスワードはローカルブラウザまたは stdio での利用を推奨します。',
      },
      {
        title: '3. 禁止事項',
        body: 'https://mcp.briktools.com/mcp への過度な負荷、攻撃、不正アクセス、違法目的での利用を禁止します。',
      },
      {
        title: '4. MIT ライセンスおよび無保証',
        body: '本ソフトウェアは MIT ライセンスのもと「現状有姿（AS IS）」で提供され、いかなる保証も行いません。重要な出力結果は各自で検証してください。',
      },
      {
        title: '5. 改定とお問い合わせ',
        body: '規約は機能更新に伴い改定される場合があります。お問い合わせは hi@qiwihui.com または GitHub リポジトリまでご連絡ください。',
      },
    ],
  },
  es: {
    badge: 'LICENCIA MIT · SIN CUENTA',
    intro:
      'Estos Términos de servicio regulan el uso de https://briktools.com y del servidor @qiwihui/briktools-mcp (stdio local y Streamable HTTP sin estado en https://mcp.briktools.com/mcp).',
    updated: 'Última actualización: 2026-12-04',
    sections: [
      {
        title: '1. Alcance y acceso gratuito',
        body: 'BrikTools ofrece 271 utilidades locales en navegador y 24 herramientas MCP de solo lectura sin registro.',
      },
      {
        title: '2. Ejecución local y MCP sin estado',
        body: 'Las herramientas web se ejecutan íntegramente en su navegador. El punto HTTP alojado no almacena datos enviados; para secretos sensibles utilice el navegador o npx -y @qiwihui/briktools-mcp en local.',
      },
      {
        title: '3. Uso aceptable',
        body: 'No está permitido sobrecargar, atacar ni interrumpir https://mcp.briktools.com/mcp ni utilizar el servicio para fines ilícitos.',
      },
      {
        title: '4. Licencia MIT y exclusión de garantías',
        body: 'El software se ofrece bajo licencia MIT "TAL CUAL", sin garantías de ningún tipo. Verifique por su cuenta resultados críticos.',
      },
      {
        title: '5. Cambios y contacto',
        body: 'Podemos actualizar estos términos conforme evolucione el proyecto. Contacto: hi@qiwihui.com o GitHub.',
      },
    ],
  },
  fr: {
    badge: 'OPEN SOURCE MIT · SANS COMPTE',
    intro:
      'Les présentes Conditions d’utilisation régissent l’accès à https://briktools.com et au serveur @qiwihui/briktools-mcp (stdio local et Streamable HTTP sans état sur https://mcp.briktools.com/mcp).',
    updated: 'Dernière mise à jour : 2026-12-04',
    sections: [
      {
        title: '1. Périmètre et gratuité',
        body: 'BrikTools met gratuitement à disposition 271 outils locaux dans le navigateur et 24 outils MCP en lecture seule sans inscription.',
      },
      {
        title: '2. Traitement local et MCP sans état',
        body: 'Tous les outils Web s’exécutent localement dans votre onglet. Le point HTTP hébergé ne conserve aucune charge utile ; pour des secrets sensibles, privilégiez l’exécution locale via stdio.',
      },
      {
        title: '3. Usage acceptable',
        body: 'Il est interdit de saturer, sonder ou perturber https://mcp.briktools.com/mcp ou d’utiliser le service à des fins illicites.',
      },
      {
        title: '4. Licence MIT et absence de garantie',
        body: 'Le logiciel est fourni sous licence MIT « EN L’ÉTAT », sans garantie. Vérifiez vos résultats critiques de manière indépendante.',
      },
      {
        title: '5. Évolutions et contact',
        body: 'Ces conditions peuvent évoluer avec les fonctionnalités. Contact : hi@qiwihui.com ou dépôt GitHub.',
      },
    ],
  },
  de: {
    badge: 'MIT OPEN SOURCE · OHNE KONTO',
    intro:
      'Diese Nutzungsbedingungen gelten für die Web-Tools auf https://briktools.com sowie den @qiwihui/briktools-mcp Server (lokales stdio und zustandsloses Streamable HTTP unter https://mcp.briktools.com/mcp).',
    updated: 'Stand: 2026-12-04',
    sections: [
      {
        title: '1. Leistungsumfang & kostenlose Nutzung',
        body: 'BrikTools bietet 271 lokale Browser-Tools und 24 schreibgeschützte MCP-Tools ohne Registrierung kostenfrei an.',
      },
      {
        title: '2. Lokale Verarbeitung & zustandsloses MCP',
        body: 'Alle Web-Werkzeuge laufen ausschließlich lokal im Browser. Der gehostete HTTP-Endpunkt speichert keine Nutzdaten; vertrauliche Schlüssel sollten lokal im Browser oder per stdio verarbeitet werden.',
      },
      {
        title: '3. Zulässige Nutzung',
        body: 'Überlastung, Missbrauch, automatisiertes Flooding oder Störungen von https://mcp.briktools.com/mcp sowie rechtswidrige Nutzung sind untersagt.',
      },
      {
        title: '4. MIT-Lizenz & Gewährleistungsausschluss',
        body: 'Die Bereitstellung erfolgt unter der MIT-Lizenz "WIE BESEHEN" ohne Gewährleistung. Kritische Ergebnisse bitte eigenständig prüfen.',
      },
      {
        title: '5. Änderungen & Kontakt',
        body: 'Diese Bedingungen können bei neuen Funktionen angepasst werden. Kontakt: hi@qiwihui.com oder GitHub.',
      },
    ],
  },
  hi: {
    badge: 'MIT ओपन सोर्स · खाता आवश्यक नहीं',
    intro:
      'ये सेवा की शर्तें https://briktools.com वेब टूल्स और @qiwihui/briktools-mcp सर्वर (स्थानीय stdio और https://mcp.briktools.com/mcp पर स्टेटलेस Streamable HTTP) के उपयोग पर लागू होती हैं।',
    updated: 'अंतिम अपडेट: 2026-12-04',
    sections: [
      {
        title: '1. सेवा का दायरा और निःशुल्क उपयोग',
        body: 'BrikTools बिना पंजीकरण के 271 क्लाइंट-साइड ब्राउज़र टूल और 24 रीड-ओनली MCP टूल निःशुल्क प्रदान करता है।',
      },
      {
        title: '2. लोकल प्रोसेसिंग और स्टेटलेस MCP',
        body: 'सभी वेब टूल आपके ब्राउज़र में चलते हैं। होस्टेड HTTP एंडपॉइंट कोई पेलोड संग्रहीत नहीं करता; संवेदनशील कुंजियों के लिए ब्राउज़र या लोकल stdio का उपयोग करें।',
      },
      {
        title: '3. स्वीकार्य उपयोग',
        body: 'https://mcp.briktools.com/mcp को बाधित करने, दुरुपयोग करने या अवैध गतिविधियों के लिए उपयोग करने की अनुमति नहीं है।',
      },
      {
        title: '4. MIT लाइसेंस और कोई वारंटी नहीं',
        body: 'सॉफ़्टवेयर MIT लाइसेंस के तहत "AS IS" प्रदान किया जाता है। महत्वपूर्ण परिणामों को स्वयं सत्यापित करें।',
      },
      {
        title: '5. परिवर्तन और संपर्क',
        body: 'नई सुविधाओं के साथ शर्तें अपडेट हो सकती हैं। संपर्क: hi@qiwihui.com या GitHub।',
      },
    ],
  },
  ar: {
    badge: 'مصدر مفتيح MIT · بدون حساب',
    intro:
      'تنطبق شروط الخدمة هذه على استخدام أدوات الويب على https://briktools.com وخادم @qiwihui/briktools-mcp (عبر stdio المحلي وStreamable HTTP عديم الحالة على https://mcp.briktools.com/mcp).',
    updated: 'آخر تحديث: 2026-12-04',
    sections: [
      {
        title: '1. نطاق الخدمة والاستخدام المجاني',
        body: 'يوفر BrikTools عدد 271 أداة متصفح محلية و24 أداة MCP للقراءة فقط مجاناً ودون تسجيل.',
      },
      {
        title: '2. المعالجة المحلية وMCP عديم الحالة',
        body: 'تعمل جميع أدوات الويب محلياً داخل متصفحك. نقطة HTTP المستضافة عديمة الحالة ولا تحفظ حمولات المستخدمين؛ للبيانات الحساسة استخدم المتصفح أو التشغيل المحلي عبر stdio.',
      },
      {
        title: '3. الاستخدام المقبول',
        body: 'يُحظر إغراق أو تعطيل https://mcp.briktools.com/mcp أو استخدام الخدمة في أنشطة غير قانونية.',
      },
      {
        title: '4. رخصة MIT وإخلاء المسؤولية',
        body: 'يُقدَّم البرنامج بموجب رخصة MIT "كما هو" دون أي ضمانات. يُرجى التحقق من المخرجات الحرجة بشكل مستقل.',
      },
      {
        title: '5. التحديثات والتواصل',
        body: 'قد يتم تحديث هذه الشروط مع إضافة ميزات جديدة. للتواصل: hi@qiwihui.com أو مستودع GitHub.',
      },
    ],
  },
  he: {
    badge: 'קוד פתוח MIT · ללא הרשמה',
    intro:
      'תנאי שימוש אלה חלים על השימוש בכלי הדפדפן בכתובת https://briktools.com ובשרת @qiwihui/briktools-mcp (הן ב-stdio מקומי והן ב-Streamable HTTP ללא שמירת מצב בכתובת https://mcp.briktools.com/mcp).',
    updated: 'עדכון אחרון: 2026-12-04',
    sections: [
      {
        title: '1. היקף השירות ושימוש חינמי',
        body: 'BrikTools מספק 271 כלי דפדפן מקומיים ו-24 כלי MCP לקריאה בלבד בחינם וללא הרשמה או מכסות שימוש.',
      },
      {
        title: '2. עיבוד מקומי בדפדפן ו-MCP ללא מצב',
        body: 'כל כלי האינטרנט רצים מקומית בלשונית הדפדפן. נקודת הקצה המתארחת היא חסרת מצב ואינה שומרת נתוני משתמש; עבור סודות או מפתחות רגישים מומלץ להשתמש בדפדפן או להפעיל מקומית דרך npx -y @qiwihui/briktools-mcp.',
      },
      {
        title: '3. שימוש הוגן ומותר',
        body: 'אין להעמיס, לסרוק, לשבש או לפגוע בזמינות של https://mcp.briktools.com/mcp או להשתמש בכלים למטרות בלתי חוקיות.',
      },
      {
        title: '4. רישיון MIT והיעדר אחריות',
        body: 'התוכנה מסופקת תחת רישיון MIT כמות שהיא ("AS IS") ללא כל אחריות. יש לאמת באופן עצמאי תוצאות קריטיות.',
      },
      {
        title: '5. שינויים ויצירת קשר',
        body: 'התנאים עשויים להתעדכן עם הוספת כלים חדשים. ליצירת קשר: hi@qiwihui.com או דרך מאגר GitHub.',
      },
    ],
  },
  tr: {
    badge: 'MIT AÇIK KAYNAK · HESAP GEREKMEZ',
    intro:
      'Bu Kullanım Koşulları, https://briktools.com adresindeki tarayıcı araçlarının ve @qiwihui/briktools-mcp sunucusunun (yerel stdio ve https://mcp.briktools.com/mcp üzerindeki durumsuz Streamable HTTP) kullanımını kapsar.',
    updated: 'Son güncelleme: 2026-12-04',
    sections: [
      {
        title: '1. Hizmet Kapsamı ve Ücretsiz Erişim',
        body: 'BrikTools, kayıt veya kullanım kotası olmadan 271 istemci tarafı tarayıcı aracı ve 24 salt okunur MCP aracı sunar.',
      },
      {
        title: '2. Tarayıcı İçi Yerel ve Durumsuz MCP İşleme',
        body: 'Tüm web araçları yerel olarak tarayıcı sekmenizde çalışır. Barındırılan Streamable HTTP uç noktası durumsuzdur ve kullanıcı verisi saklamaz; hassas anahtarlar için tarayıcıyı veya yerel stdio kipini (npx -y @qiwihui/briktools-mcp) tercih edin.',
      },
      {
        title: '3. Kabul Edilebilir Kullanım',
        body: 'https://mcp.briktools.com/mcp uç noktasını aşırı yüklemek, taramak, kesintiye uğratmak veya hizmeti yasa dışı amaçlarla kullanmak yasaktır.',
      },
      {
        title: '4. MIT Lisansı ve Garanti Reddi',
        body: 'Yazılım MIT Lisansı kapsamında "OLDUĞU GİBİ" (AS IS), açık veya zımni hiçbir garanti olmaksızın sunulur. Kritik çıktıları bağımsız olarak doğrulayın.',
      },
      {
        title: '5. Değişiklikler ve İletişim',
        body: 'Yeni özellikler eklendikçe bu koşullar güncellenebilir. Sorularınız için hi@qiwihui.com veya GitHub üzerinden ulaşabilirsiniz.',
      },
    ],
  },
  pt: {
    badge: 'CÓDIGO ABERTO MIT · SEM CONTA',
    intro:
      'Estes Termos de Serviço regem o uso dos utilitários web do BrikTools em https://briktools.com e do servidor @qiwihui/briktools-mcp (stdio local e Streamable HTTP sem estado em https://mcp.briktools.com/mcp).',
    updated: 'Última atualização: 2026-12-04',
    sections: [
      {
        title: '1. Escopo do serviço e acesso gratuito',
        body: 'O BrikTools disponibiliza gratuitamente 271 utilitários locais no navegador e 24 ferramentas MCP somente leitura para fluxos de desenvolvimento, dados, segurança, texto, design e conversões, sem registro nem cotas.',
      },
      {
        title: '2. Execução no cliente e MCP sem estado',
        body: 'Todas as ferramentas web rodam localmente na aba do seu navegador via Web APIs e IndexedDB. O endpoint HTTP hospedado é sem estado e não armazena cargas enviadas; para segredos ou chaves privadas, use o navegador ou execute npx -y @qiwihui/briktools-mcp localmente via stdio.',
      },
      {
        title: '3. Uso aceitável',
        body: 'Você concorda em não sobrecarregar, varrer, abusar ou interromper o endpoint https://mcp.briktools.com/mcp nem utilizar o serviço para atividades ilícitas ou tráfego automatizado de negação de serviço.',
      },
      {
        title: '4. Licença MIT e ausência de garantias',
        body: 'O software é fornecido sob a Licença MIT "NO ESTADO EM QUE SE ENCONTRA" ("AS IS"), sem garantias expressas ou implícitas. Valide resultados criptográficos, financeiros, jurídicos ou de produção de forma independente.',
      },
      {
        title: '5. Alterações e contato',
        body: 'Estes termos podem ser atualizados conforme novas ferramentas ou endpoints forem adicionados. Dúvidas ou relatos de abuso podem ser enviados para hi@qiwihui.com ou pelo repositório no GitHub.',
      },
    ],
  },
  ko: {
    badge: 'MIT 오픈소스 · 가입 불필요',
    intro:
      '본 이용약관은 https://briktools.com의 BrikTools 웹 유틸리티와 @qiwihui/briktools-mcp 서버(로컬 stdio 및 https://mcp.briktools.com/mcp의 무상태 Streamable HTTP) 이용에 적용됩니다.',
    updated: '최종 업데이트: 2026-12-04',
    sections: [
      {
        title: '1. 서비스 범위 및 무료 이용',
        body: 'BrikTools는 회원가입이나 사용량 제한 없이 개발, 데이터, 보안, 텍스트, 디자인 및 단위 변환 작업을 위한 271개 로컬 브라우저 유틸리티와 24개 읽기 전용 MCP 도구를 무료로 제공합니다.',
      },
      {
        title: '2. 클라이언트 로컬 실행 및 무상태 MCP',
        body: '모든 웹 도구는 Web API와 IndexedDB를 통해 브라우저 탭 내부에서 로컬로 실행됩니다. 호스팅된 Streamable HTTP 엔드포인트는 무상태이며 요청 페이로드를 저장하지 않습니다. 민감한 비밀 키는 브라우저 로컬 도구 또는 로컬 stdio(npx -y @qiwihui/briktools-mcp)로 처리하세요.',
      },
      {
        title: '3. 허용되는 이용 범위',
        body: 'https://mcp.briktools.com/mcp 엔드포인트에 과도한 부하, 무단 스캔, 서비스 방해를 일으키거나 불법 행위 및 자동화된 서비스 거부 공격에 도구를 사용할 수 없습니다.',
      },
      {
        title: '4. MIT 라이선스 및 보증 부인',
        body: '본 소프트웨어는 MIT 라이선스에 따라 명시적 또는 묵시적 보증 없이 "있는 그대로(AS IS)" 제공됩니다. 중요한 암호화, 재무, 법률 또는 운영 환경 출력은 별도로 검증해 주세요.',
      },
      {
        title: '5. 약관 변경 및 문의',
        body: '새로운 도구나 엔드포인트가 추가됨에 따라 본 약관은 업데이트될 수 있습니다. 문의 및 악용 신고는 hi@qiwihui.com 또는 GitHub 저장소로 연락해 주세요.',
      },
    ],
  },
};

export const TermsPage: React.FC = () => {
  const { settings } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.terms ?? seoContent.locales.en.staticPages.terms;
  const copy = TERMS_COPY[locale] ?? TERMS_COPY.en;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/terms/',
    locale,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="brutal-card border-[var(--accent)]/25 bg-[var(--accent-soft)] p-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/30 bg-[var(--surface)] px-3 py-1 font-mono text-[11px] font-bold uppercase text-[var(--accent)]">
          <FileText className="h-3.5 w-3.5" />
          <span>{copy.badge}</span>
        </div>
        <h1 className="display-heading mt-3 text-3xl text-[var(--ink)]">{t(locale, 'terms')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">{copy.intro}</p>
        <div className="mt-3 font-mono text-[11px] text-[var(--ink-3)]">{copy.updated}</div>
      </div>

      <div className="space-y-3">
        {copy.sections.map((section) => (
          <div key={section.title} className="brutal-card p-5">
            <h2 className="text-sm font-bold text-[var(--ink)]">{section.title}</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-2)]">{section.body}</p>
          </div>
        ))}
      </div>

      <div className="brutal-card flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex flex-wrap gap-2">
          <Link to={localePath(locale, '/privacy/')} className="brutal-btn px-3 py-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t(locale, 'privacy')}</span>
          </Link>
          <Link to={localePath(locale, '/contact/')} className="brutal-btn px-3 py-1.5 text-xs">
            <span>{t(locale, 'contact')}</span>
          </Link>
        </div>
        <a
          href={`${BRAND.githubUrl}/blob/main/LICENSE`}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-btn px-3 py-1.5 text-xs"
        >
          <span>MIT LICENSE</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { settings } = useApp();
  const locale = settings.locale;
  const pageMeta =
    seoContent.locales[locale]?.staticPages?.contact ?? seoContent.locales.en.staticPages.contact;

  useDocumentMeta({
    title: pageMeta.title,
    description: pageMeta.description,
    pathWithoutLocale: '/contact/',
    locale,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <div className="mono-label text-[var(--ink-3)]">{BRAND.shortName}</div>
        <h1 className="display-heading mt-1 text-3xl">{t(locale, 'contactTitle')}</h1>
        <p className="mt-1.5 text-sm text-[var(--ink-2)]">{t(locale, 'contactSubtitle')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <a
          href={BRAND.xUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-card brutal-card-interactive flex flex-col justify-between p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[var(--accent)]">X / TWITTER</span>
              <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <div className="mt-2.5 text-base font-bold text-[var(--ink)]">{BRAND.authorHandle}</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'xCardDesc')}</p>
          </div>
          <span className="mt-4 font-mono text-xs font-semibold text-[var(--accent)]">{t(locale, 'openX')}</span>
        </a>

        <a
          href={BRAND.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-card brutal-card-interactive flex flex-col justify-between p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-[var(--accent)]">GITHUB</span>
              <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <div className="mt-2.5 text-base font-bold text-[var(--ink)]">{BRAND.authorName}</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'githubCardDesc')}</p>
          </div>
          <span className="mt-4 font-mono text-xs font-semibold text-[var(--accent)]">
            {t(locale, 'openGithub')}
          </span>
        </a>

        <a
          href={BRAND.buyMeACoffeeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-card brutal-card-interactive flex flex-col justify-between border-amber-500/35 bg-amber-500/8 p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-amber-700 [[data-theme=dark]_&]:text-amber-300">
                <Coffee className="h-3.5 w-3.5" />
                <span>{t(locale, 'supportBadge')}</span>
              </span>
              <ExternalLink className="h-4 w-4 text-[var(--ink-3)]" />
            </div>
            <div className="mt-2.5 text-base font-bold text-[var(--ink)]">{t(locale, 'buyCoffee')}</div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-2)]">{t(locale, 'supportCardDesc')}</p>
          </div>
          <span className="mt-4 font-mono text-xs font-semibold text-amber-700 [[data-theme=dark]_&]:text-amber-300">
            {t(locale, 'supportAuthor')}
          </span>
        </a>
      </div>
    </div>
  );
};
