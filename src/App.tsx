import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { LOCALES } from './i18n/translations';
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
} from './shell/LibraryPages';
import { McpPage } from './shell/McpPage';
import { ToolPage } from './shell/ToolPage';
import { AppProvider, useApp } from './store/AppContext';
import type { LocaleCode } from './types/tool';

const NON_EN_LOCALES = LOCALES.filter((l) => l.code !== 'en').map((l) => l.code);

const LocaleUrlSync: React.FC = () => {
  const { pathname } = useLocation();
  const { settings, setLocale } = useApp();

  useEffect(() => {
    const seg = pathname.split('/').filter(Boolean)[0];
    const target: LocaleCode =
      seg && NON_EN_LOCALES.includes(seg as LocaleCode) ? (seg as LocaleCode) : 'en';
    if (settings.locale !== target) {
      setLocale(target);
    }
  }, [pathname, settings.locale, setLocale]);

  return null;
};

const renderInnerRoutes = (prefix = '') => (
  <>
    <Route path={`${prefix}/`} element={<DashboardPage />} />
    <Route path={`${prefix}/recent/`} element={<RecentPage />} />
    <Route path={`${prefix}/favorites/`} element={<FavoritesPage />} />
    <Route path={`${prefix}/settings/`} element={<SettingsPage />} />
    <Route path={`${prefix}/privacy/`} element={<PrivacyPage />} />
    <Route path={`${prefix}/contact/`} element={<ContactPage />} />
    <Route path={`${prefix}/career/`} element={<Navigate to="/" replace />} />
    <Route path={`${prefix}/mcp/`} element={<McpPage />} />
    <Route path={`${prefix}/mcp`} element={<McpPage />} />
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
