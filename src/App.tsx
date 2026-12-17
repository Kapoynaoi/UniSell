/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { adminApi, AdminApiError, setAdminToken } from './adminApiClient';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { AnalyticsView } from './components/AnalyticsView';
import { OverviewView, type AdminSection } from './components/OverviewView';
import { ProductsView } from './components/ProductsView';
import { ReportsView } from './components/ReportsView';
import { StudentsView } from './components/StudentsView';
import type {
  AdminAuthStatus,
  AdminIdentity,
  AdminListing,
  AdminReport,
  AdminStudent,
  AnalyticsResponse,
  OverviewResponse,
} from './types';

const NAV_ITEMS: Array<{
  key: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'students', label: 'Students', icon: Users },
  { key: 'products', label: 'Products', icon: Package },
  { key: 'reports', label: 'Reports', icon: AlertTriangle },
  { key: 'analytics', label: 'Analytics & PDF', icon: BarChart3 },
];

export default function App() {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminIdentity | null>(null);
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [students, setStudents] = useState<AdminStudent[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);

  const [listings, setListings] = useState<AdminListing[]>([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const refreshAuthStatus = useCallback(async () => {
    setAuthError(null);
    try {
      const status = await adminApi.getAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to reach the admin API.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const handleAuthError = useCallback((err: unknown): boolean => {
    if (err instanceof AdminApiError && (err.status === 401 || err.status === 403)) {
      setAdminToken(null);
      setAdmin(null);
      return true;
    }
    return false;
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await adminApi.getOverview();
      setOverview(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setOverviewError(err instanceof Error ? err.message : 'Could not load overview.');
      }
    } finally {
      setOverviewLoading(false);
    }
  }, [handleAuthError]);

  const loadStudents = useCallback(async () => {
    setStudentsLoading(true);
    setStudentsError(null);
    try {
      const data = await adminApi.getStudents();
      setStudents(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setStudentsError(err instanceof Error ? err.message : 'Could not load students.');
      }
    } finally {
      setStudentsLoading(false);
    }
  }, [handleAuthError]);

  const loadListings = useCallback(async () => {
    setListingsLoading(true);
    setListingsError(null);
    try {
      const data = await adminApi.getListings();
      setListings(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setListingsError(err instanceof Error ? err.message : 'Could not load listings.');
      }
    } finally {
      setListingsLoading(false);
    }
  }, [handleAuthError]);

  const loadReports = useCallback(async () => {
    setReportsLoading(true);
    setReportsError(null);
    try {
      const data = await adminApi.getReports('all', 'all');
      setReports(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setReportsError(err instanceof Error ? err.message : 'Could not load reports.');
      }
    } finally {
      setReportsLoading(false);
    }
  }, [handleAuthError]);

  const loadAnalytics = useCallback(
    async (from = fromDate, to = toDate) => {
      setAnalyticsLoading(true);
      setAnalyticsError(null);
      try {
        const data = await adminApi.getAnalytics(from || undefined, to || undefined);
        setAnalytics(data);
      } catch (err) {
        if (!handleAuthError(err)) {
          setAnalyticsError(err instanceof Error ? err.message : 'Could not load analytics.');
        }
      } finally {
        setAnalyticsLoading(false);
      }
    },
    [fromDate, toDate, handleAuthError],
  );

  const loadAllData = useCallback(() => {
    void loadOverview();
    void loadStudents();
    void loadListings();
    void loadReports();
    void loadAnalytics(fromDate, toDate);
  }, [loadOverview, loadStudents, loadListings, loadReports, loadAnalytics, fromDate, toDate]);

  useEffect(() => {
    if (admin) {
      loadAllData();
    }
  }, [admin, loadAllData]);

  async function handleSignOut() {
    await adminApi.logout().catch(() => undefined);
    setAdminToken(null);
    setAdmin(null);
    setOverview(null);
    setStudents([]);
    setListings([]);
    setReports([]);
    setAnalytics(null);
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading administrator console...</div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <div className="text-sm font-medium text-slate-900">
            Could not connect to administrator service
          </div>
          <p className="text-xs text-slate-500">{authError ?? 'Please try again.'}</p>
          <button
            onClick={() => {
              setAuthLoading(true);
              void refreshAuthStatus();
            }}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-medium text-white bg-[#0E6A5F] hover:bg-[#0B574E] rounded-lg transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!admin) {
    return (
      <AdminLoginScreen
        authStatus={authStatus}
        onAuthenticated={(identity) => setAdmin(identity)}
        onRefreshStatus={refreshAuthStatus}
      />
    );
  }

  const currentNav = NAV_ITEMS.find((item) => item.key === section)!;
  const pendingReportsCount = overview?.stats.pendingReports ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Navigation (Desktop) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 no-print">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0E6A5F] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">UniSell Admin</div>
            <div className="text-xs text-slate-500 truncate">DOrSU Marketplace</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                onClick={() => setSection(item.key)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0E6A5F]/10 text-[#0E6A5F]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.key === 'reports' && pendingReportsCount > 0 ? (
                  <span className="font-mono-num text-xs font-semibold text-red-700">
                    {pendingReportsCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <a
            href="/"
            className="w-full inline-flex items-center justify-between px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
          >
            <span>Open Student Marketplace</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </a>

          <div className="px-1">
            <div className="text-xs font-medium text-slate-900 truncate">{admin.name}</div>
            <div className="text-xs text-slate-500 truncate">{admin.email}</div>
          </div>

          <button
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden bg-slate-900/40 flex no-print">
          <div className="w-64 bg-white h-full flex flex-col border-r border-slate-200">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">UniSell Admin</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      setSection(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active
                        ? 'bg-[#0E6A5F]/10 text-[#0E6A5F]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 space-y-2">
              <a
                href="/"
                className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg"
              >
                <span>Student Marketplace</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                onClick={() => void handleSignOut()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>UniSell Admin</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-medium text-slate-900">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <a
              href="/"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Student Marketplace
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              onClick={() => void handleSignOut()}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {section === 'overview' ? (
            <OverviewView
              data={overview}
              loading={overviewLoading}
              error={overviewError}
              onRefresh={() => void loadOverview()}
              onNavigate={(target) => setSection(target)}
            />
          ) : null}

          {section === 'students' ? (
            <StudentsView
              students={students}
              loading={studentsLoading}
              error={studentsError}
              onRefresh={() => void loadStudents()}
              onActionCompleted={loadAllData}
            />
          ) : null}

          {section === 'products' ? (
            <ProductsView
              listings={listings}
              loading={listingsLoading}
              error={listingsError}
              onRefresh={() => void loadListings()}
              onActionCompleted={loadAllData}
            />
          ) : null}

          {section === 'reports' ? (
            <ReportsView
              reports={reports}
              loading={reportsLoading}
              error={reportsError}
              onRefresh={() => void loadReports()}
              onActionCompleted={loadAllData}
            />
          ) : null}

          {section === 'analytics' ? (
            <AnalyticsView
              data={analytics}
              loading={analyticsLoading}
              error={analyticsError}
              admin={admin}
              fromDate={fromDate}
              toDate={toDate}
              onApplyDateFilter={(from, to) => {
                setFromDate(from);
                setToDate(to);
                void loadAnalytics(from, to);
              }}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}
