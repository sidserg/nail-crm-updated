import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Palette,
  Settings,
  Users,
} from 'lucide-react';
import { api, getToken, setToken } from './lib/api';
import { PageLoading, ToastProvider } from './components/UI';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ThemeProvider } from './context/ThemeContext';
import { ThemeSwitch } from './components/ThemeSwitch';
import { SettingsContext, useSettings } from './context/SettingsContext';
import type { SalonSettings } from './lib/utils';
// Route components are loaded on demand to keep the initial bundle small.
const BookPage = lazy(() => import('./pages/BookPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const OverviewPage = lazy(() => import('./pages/OverviewPage'));
const ClientsPage = lazy(() => import('./pages/ClientsPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const ServicesPage = lazy(() => import('./pages/ServicesPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

const NAV = [
  { to: '/', label: 'Календарь', Icon: Calendar },
  { to: '/overview', label: 'Обзор', Icon: LayoutDashboard },
  { to: '/clients', label: 'Клиенты', Icon: Users },
  { to: '/analytics', label: 'Финансы', Icon: BarChart3 },
  { to: '/services', label: 'Услуги', Icon: Palette },
  { to: '/settings', label: 'Настройки', Icon: Settings },
];

function CrmLayout({ children }: { children: React.ReactNode }) {
  const { settings } = useSettings();
  const nav = useNavigate();

  const logout = () => {
    setToken(null);
    nav('/login');
  };

  const initials = settings.salon_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="h-screen studio-mesh flex overflow-hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-2 focus:left-2 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-surface focus:text-ink focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Перейти к содержимому
      </a>

      {/* Rich Plum-Berry Sidebar */}
      <aside className="hidden lg:flex w-[248px] shrink-0 sticky top-0 h-screen sidebar-gradient flex-col p-3.5 border-r sidebar-divider">
        <div className="px-1.5 pt-1.5 pb-4 flex items-center gap-3 border-b sidebar-divider">
          <div className="w-10 h-10 rounded-xl grid place-items-center shrink-0 sidebar-cta">
            <span className="font-display text-sm font-bold tracking-wide">{initials}</span>
          </div>
          <div className="min-w-0">
            <div className="font-display text-[19px] font-bold leading-tight truncate">
              {settings.salon_name}
            </div>
            <div className="text-[11px] mt-0.5 sidebar-item">{settings.salon_name ? 'Кабинет мастера' : ''}</div>
          </div>
        </div>

        <nav className="flex-1 py-3 space-y-0.5">
          {NAV.map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  isActive ? 'sidebar-item-active' : 'sidebar-item'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] rounded-full brand-gradient transition-all ${
                      isActive ? 'h-5 opacity-100' : 'h-0 opacity-0'
                    }`}
                  />
                  <Icon className="w-[17px] h-[17px] shrink-0" />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="space-y-1.5 pt-3 border-t sidebar-divider">
          <ThemeSwitch />
          <Link
            to="/book"
            className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[12px] font-semibold transition-colors sidebar-cta"
          >
            <span>Онлайн-запись</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </Link>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[12px] font-semibold transition-colors cursor-pointer sidebar-item"
          >
            <LogOut className="w-4 h-4" />
            <span>Выйти</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Compact Mobile Top Header */}
        <header className="lg:hidden sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b hairline px-4 h-14 flex items-center justify-between gap-3">
          <span className="font-display text-lg font-bold text-ink truncate">
            {settings.salon_name}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeSwitch variant="compact" />
            <Link
              to="/book"
              className="text-[11px] font-semibold text-accent-strong px-2.5 py-1.5 rounded-lg bg-accent-soft whitespace-nowrap"
            >
              Запись
            </Link>
            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-lg text-ink-soft hover:bg-accent-soft cursor-pointer"
              aria-label="Выйти"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className="flex-1 w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-8 overflow-y-auto focus:outline-none"
        >
          {children}
        </main>
      </div>

      {/* Compact Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-md border-t hairline px-1.5 pt-1.5 pb-safe-nav flex items-center justify-around">
        {NAV.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 px-2 py-1 rounded-xl text-[10px] font-semibold transition-colors ${
                isActive ? 'text-accent' : 'text-ink-muted'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`grid place-items-center w-8 h-6 rounded-lg transition-colors ${
                    isActive ? 'bg-accent-soft' : ''
                  }`}
                >
                  <Icon className="w-[17px] h-[17px]" />
                </span>
                <span className="truncate max-w-[58px]">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function PrivateRoutes() {
  const [settings, setSettings] = useState<SalonSettings | null>(null);
  const nav = useNavigate();
  const token = getToken();

  const refresh = useCallback(async () => {
    try {
      const data = await api<SalonSettings>('/settings');
      setSettings(data);
    } catch {
      // Handled by api() 401 redirect
    }
  }, []);

  useEffect(() => {
    if (!token) {
      nav('/login', { replace: true });
      return;
    }
    refresh();
  }, [token, nav, refresh]);

  if (!token) return null;
  if (!settings) {
    return (
      <div className="min-h-screen studio-mesh flex items-center justify-center">
        <PageLoading />
      </div>
    );
  }

  return (
    <SettingsContext.Provider value={{ settings, refresh }}>
      <CrmLayout>
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<CalendarPage />} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </CrmLayout>
    </SettingsContext.Provider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={<PageLoading />}>
            <Routes>
              <Route path="/book" element={<BookPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/*" element={<PrivateRoutes />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
