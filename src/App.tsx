import React, { Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { extractLocaleFromPathname, LOCALES } from './i18n/translations';
import { trackVirtualPageView } from './lib/analytics';
import { CATEGORIES } from './registry';
import { AppLayout } from './shell/AppLayout';
import { CategoryPage } from './shell/CategoryPage';
import { DashboardPage } from './shell/DashboardPage';
import {
  ContactPage,
  FavoritesPage,
  PrivacyPage,
  RecentPage,
  SettingsPage,
  TermsPage,
} from './shell/LibraryPages';
import { McpPage } from './shell/McpPage';
import { ToolPage } from './shell/ToolPage';
import { AppProvider, useApp } from './store/AppContext';

const PipelinesPage = React.lazy(() => import('./shell/PipelinesPage'));

const LocaleUrlSync: React.FC = () => {
  const { pathname } = useLocation();
  const { setLocale } = useApp();

  useEffect(() => {
    const target = extractLocaleFromPathname(pathname);
    setLocale(target);
  }, [pathname, setLocale]);

  return null;
};

const AnalyticsRouteTracker: React.FC = () => {
  const { pathname } = useLocation();
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      trackVirtualPageView(pathname, document.title);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname]);

  return null;
};

const renderInnerRoutes = (prefix = '') => (
  <>
    <Route path={`${prefix}/`} element={<DashboardPage />} />
    <Route path={`${prefix}/recent/`} element={<RecentPage />} />
    <Route path={`${prefix}/favorites/`} element={<FavoritesPage />} />
    <Route path={`${prefix}/settings/`} element={<SettingsPage />} />
    <Route path={`${prefix}/privacy/`} element={<PrivacyPage />} />
    <Route path={`${prefix}/terms/`} element={<TermsPage />} />
    <Route path={`${prefix}/terms`} element={<TermsPage />} />
    <Route path={`${prefix}/contact/`} element={<ContactPage />} />
    <Route path={`${prefix}/career/`} element={<Navigate to="/" replace />} />
    <Route path={`${prefix}/mcp/`} element={<McpPage />} />
    <Route path={`${prefix}/mcp`} element={<McpPage />} />
    <Route
      path={`${prefix}/pipelines/`}
      element={
        <Suspense fallback={<div className="mx-auto max-w-6xl p-8 text-sm font-bold text-[var(--ink-2)]">Loading…</div>}>
          <PipelinesPage />
        </Suspense>
      }
    />
    <Route
      path={`${prefix}/pipelines`}
      element={
        <Suspense fallback={<div className="mx-auto max-w-6xl p-8 text-sm font-bold text-[var(--ink-2)]">Loading…</div>}>
          <PipelinesPage />
        </Suspense>
      }
    />
    {CATEGORIES.map((c) => (
      <Route
        key={`${prefix}-${c.id}`}
        path={`${prefix}/${c.id}/`}
        element={<CategoryPage forcedCategory={c.id} />}
      />
    ))}
    <Route path={`${prefix}/tools/:slug/`} element={<ToolPage />} />
    <Route path={`${prefix}/tools/:slug`} element={<ToolPage />} />
  </>
);

export const App: React.FC = () => (
  <BrowserRouter>
    <AppProvider>
      <LocaleUrlSync />
      <AnalyticsRouteTracker />
      <AppLayout>
        <Routes>
          {renderInnerRoutes('')}
          {LOCALES.filter((l) => l.code !== 'en').map((l) => (
            <Route
              key={l.code}
              path={`/${l.code}/*`}
              element={
                <Routes>
                  {renderInnerRoutes('')}
                  <Route path="*" element={<Navigate to={`/${l.code}/`} replace />} />
                </Routes>
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppLayout>
    </AppProvider>
  </BrowserRouter>
);

export default App;
