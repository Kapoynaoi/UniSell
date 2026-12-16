import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Package,
  RefreshCw,
  ShoppingBag,
  Users,
} from 'lucide-react';
import type { OverviewResponse } from '../types';

export type AdminSection = 'overview' | 'students' | 'products' | 'reports' | 'analytics';

interface OverviewViewProps {
  data: OverviewResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onNavigate: (section: AdminSection) => void;
}

function formatPeso(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function OverviewView({
  data,
  loading,
  error,
  onRefresh,
  onNavigate,
}: OverviewViewProps) {
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 bg-white border border-slate-200 rounded-xl p-5 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-700 flex items-center justify-between gap-4">
        <span>{error}</span>
        <button
          onClick={onRefresh}
          className="px-4 py-2 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { stats, recentListings, recentReports } = data;

  const statCards = [
    {
      label: 'Total Registered Students',
      value: stats.totalStudents,
      detail: `${stats.activeStudents} active · ${stats.deactivatedStudents} deactivated`,
      icon: Users,
      target: 'students' as AdminSection,
      accent: 'text-[#0E6A5F]',
    },
    {
      label: 'Total Product Listings',
      value: stats.totalListings,
      detail: `${stats.availableListings} available · ${stats.reservedListings} reserved`,
      icon: Package,
      target: 'products' as AdminSection,
      accent: 'text-slate-700',
    },
    {
      label: 'Active Listings',
      value: stats.activeListings,
      detail: 'Available & currently reserved items',
      icon: ShoppingBag,
      target: 'products' as AdminSection,
      accent: 'text-emerald-700',
    },
    {
      label: 'Sold Products',
      value: stats.soldListings,
      detail: `${stats.totalReviews} verified buyer/seller reviews`,
      icon: CheckCircle2,
      target: 'analytics' as AdminSection,
      accent: 'text-[#0E6A5F]',
    },
    {
      label: 'Total Reservations',
      value: stats.totalReservations,
      detail: `${stats.pendingReservations} pending · ${stats.acceptedReservations} accepted · ${stats.completedReservations} completed`,
      icon: CalendarCheck,
      target: 'analytics' as AdminSection,
      accent: 'text-amber-700',
    },
    {
      label: 'Pending User Reports',
      value: stats.pendingReports,
      detail: `${stats.totalReports} total · ${stats.resolvedReports} resolved · ${stats.dismissedReports} dismissed`,
      icon: AlertTriangle,
      target: 'reports' as AdminSection,
      accent: stats.pendingReports > 0 ? 'text-red-600' : 'text-slate-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Marketplace Overview</h2>
          <p className="text-sm text-slate-500">
            Live metrics read directly from the UniSell DOrSU database.
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Data
        </button>
      </div>

      {/* 6 Primary KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              onClick={() => onNavigate(card.target)}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-sm font-medium text-slate-600">{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.accent}`} />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <span className="text-3xl font-semibold text-slate-900 font-mono-num">
                  {card.value}
                </span>
                <span className="text-xs font-medium text-[#0E6A5F] opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1">
                  Manage <ArrowRight className="w-3 h-3" />
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500">{card.detail}</p>
            </button>
          );
        })}
      </div>

      {/* Two-Column Recent Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Listings */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Recent Product Listings</h3>
              <p className="text-xs text-slate-500">Latest items posted by DOrSU students</p>
            </div>
            <button
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-[#0E6A5F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              View All Listings
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Item</th>
                  <th className="py-2.5 px-4">Seller</th>
                  <th className="py-2.5 px-4 text-right">Price</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentListings.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 truncate max-w-[190px]">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.category} · {formatShortDate(item.createdAt)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {item.sellerName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-xs font-medium text-slate-900 whitespace-nowrap">
                      {formatPeso(item.price)}
                    </td>
                    <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                      <span
                        className={`font-medium capitalize ${
                          item.status === 'available'
                            ? 'text-emerald-700'
                            : item.status === 'reserved'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {recentListings.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-slate-500">
                      No product listings found in the database.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent User Reports */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Student Reports Queue</h3>
              <p className="text-xs text-slate-500">Submitted product and user reports</p>
            </div>
            <button
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#0E6A5F] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Reports
            </button>
          </div>
          {recentReports.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No student reports yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Reports submitted by students against listings or accounts will appear here for
                moderation.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentReports.map((rep) => (
                <div key={rep.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {rep.targetTitle}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {rep.targetType === 'listing' ? 'Product Report' : 'User Report'} ·{' '}
                      {rep.reason} · by {rep.reporterName}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium capitalize shrink-0 ${
                      rep.status === 'pending'
                        ? 'text-amber-700'
                        : rep.status === 'resolved'
                          ? 'text-emerald-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {rep.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
