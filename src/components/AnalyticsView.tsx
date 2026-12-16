import { useState } from 'react';
import { Calendar, Download, Printer, RefreshCw } from 'lucide-react';
import type { AdminIdentity, AnalyticsResponse } from '../types';

interface AnalyticsViewProps {
  data: AnalyticsResponse | null;
  loading: boolean;
  error: string | null;
  admin: AdminIdentity;
  fromDate: string;
  toDate: string;
  onApplyDateFilter: (from: string, to: string) => void;
}

function formatPeso(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('en-PH', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function AnalyticsView({
  data,
  loading,
  error,
  admin,
  fromDate,
  toDate,
  onApplyDateFilter,
}: AnalyticsViewProps) {
  const [draftFrom, setDraftFrom] = useState(fromDate);
  const [draftTo, setDraftTo] = useState(toDate);

  function applyPreset(from: string, to: string) {
    setDraftFrom(from);
    setDraftTo(to);
    onApplyDateFilter(from, to);
  }

  function handlePrintReport() {
    window.print();
  }

  function handleDownloadCsv() {
    if (!data) return;
    const lines: string[] = [
      'UniSell DOrSU Marketplace Analytics Report',
      `Generated At,${data.generatedAt}`,
      `Date Filter,"${data.dateRange.from || 'Beginning'} to ${data.dateRange.to || 'Present'}"`,
      '',
      'Summary Metric,Value',
      `Total Registered Students,${data.summary.totalStudents}`,
      `Active Students,${data.summary.activeStudents}`,
      `Listings in Range,${data.summary.listingsCount}`,
      `Available Listings,${data.summary.availableListings}`,
      `Reserved Listings,${data.summary.reservedListings}`,
      `Sold Listings,${data.summary.soldListings}`,
      `Reservations in Range,${data.summary.reservationsCount}`,
      `Completed Reservations,${data.summary.completedReservations}`,
      `Total Listed Value (PHP),${data.summary.totalListedValue}`,
      `Completed Sold Volume (PHP),${data.summary.totalSoldValue}`,
      '',
      'Monthly Activity',
      'Month,Listings Created,Listings Sold,Reservations,Reports,Sold Volume (PHP)',
      ...data.monthlyActivity.map(
        (m) =>
          `${m.month},${m.listingsCreated},${m.listingsSold},${m.reservationsCount},${m.reportsCount},${m.soldVolume}`,
      ),
      '',
      'Category Statistics',
      'Category,Total,Share %,Available,Reserved,Sold,Avg Price (PHP),Sold Volume (PHP)',
      ...data.categoryStats.map(
        (c) =>
          `"${c.category.replace(/"/g, '""')}",${c.total},${c.sharePercent},${c.available},${c.reserved},${c.sold},${c.avgPrice},${c.soldValue}`,
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `unisell-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const maxMonthlyCount = data
    ? Math.max(
        1,
        ...data.monthlyActivity.map((m) =>
          Math.max(m.listingsCreated, m.reservationsCount, m.listingsSold),
        ),
      )
    : 1;

  return (
    <div className="space-y-6 print-container">
      {/* Formal Header for Printed / PDF Reports */}
      <div className="hidden print-only border-b border-slate-300 pb-4 mb-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              UniSell DOrSU Student Marketplace — Administrative Report
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Davao Oriental State University · Official Marketplace Analytics & Moderation Summary
            </p>
          </div>
          <div className="text-right text-xs text-slate-600 font-mono-num">
            <div>Prepared by: {admin.name}</div>
            <div>
              Range: {data?.dateRange.from || 'All Time'} to {data?.dateRange.to || 'Present'}
            </div>
            <div>
              Generated: {data ? new Date(data.generatedAt).toLocaleString('en-PH') : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Screen Header & Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Reports & Analytics</h2>
          <p className="text-sm text-slate-500">
            Monthly marketplace activity, category performance, and printable administrative reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleDownloadCsv}
            disabled={!data}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={handlePrintReport}
            disabled={!data}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0E6A5F] hover:bg-[#0B574E] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Date Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-4 no-print">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="analytics-from"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              From Date
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="analytics-from"
                type="date"
                value={draftFrom}
                onChange={(e) => setDraftFrom(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0E6A5F]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="analytics-to" className="block text-xs font-medium text-slate-600 mb-1">
              To Date
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="analytics-to"
                type="date"
                value={draftTo}
                onChange={(e) => setDraftTo(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0E6A5F]"
              />
            </div>
          </div>

          <button
            onClick={() => onApplyDateFilter(draftFrom, draftTo)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Apply Filter
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => applyPreset('', '')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !fromDate && !toDate
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Time
          </button>
          <button
            onClick={() => applyPreset(daysAgoIso(30), daysAgoIso(0))}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              fromDate === daysAgoIso(30)
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Last 30 Days
          </button>
          <button
            onClick={() => applyPreset(daysAgoIso(90), daysAgoIso(0))}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              fromDate === daysAgoIso(90)
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Last 90 Days
          </button>
          <button
            onClick={() => applyPreset(`${new Date().getUTCFullYear()}-01-01`, '')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              fromDate === `${new Date().getUTCFullYear()}-01-01` && !toDate
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            This Year
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : data ? (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Listings in Period</div>
              <div className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
                {data.summary.listingsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {data.summary.availableListings} avail · {data.summary.reservedListings} res
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Sold Items</div>
              <div className="text-2xl font-semibold text-[#0E6A5F] font-mono-num mt-1">
                {data.summary.soldListings}
              </div>
              <div className="text-xs text-slate-500 mt-1">Completed sales</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Reservations</div>
              <div className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
                {data.summary.reservationsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {data.summary.completedReservations} completed
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Total Listed Value</div>
              <div className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
                {formatPeso(data.summary.totalListedValue)}
              </div>
              <div className="text-xs text-slate-500 mt-1">Catalog value</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">Sold Volume</div>
              <div className="text-2xl font-semibold text-emerald-700 font-mono-num mt-1">
                {formatPeso(data.summary.totalSoldValue)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {data.summary.reportsCount} reports filed
              </div>
            </div>
          </div>

          {/* Monthly Activity Visualization & Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Monthly Activity</h3>
                <p className="text-xs text-slate-500">
                  Listings posted, reservations requested, and items marked sold per month
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0E6A5F]" />
                  Listings Created
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                  Reservations
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-800" />
                  Sold Items
                </span>
              </div>
            </div>

            {data.monthlyActivity.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No marketplace activity recorded in the selected date range.
              </div>
            ) : (
              <>
                {/* Crisp Inline SVG Bar Chart */}
                <div className="w-full overflow-x-auto">
                  <div className="min-w-[520px]">
                    <div className="grid gap-4 items-end h-52 border-b border-slate-200 pb-2 px-2"
                      style={{
                        gridTemplateColumns: `repeat(${data.monthlyActivity.length}, minmax(72px, 1fr))`,
                      }}
                    >
                      {data.monthlyActivity.map((bucket) => {
                        const hListings = Math.max(
                          4,
                          Math.round((bucket.listingsCreated / maxMonthlyCount) * 160),
                        );
                        const hRes = Math.max(
                          4,
                          Math.round((bucket.reservationsCount / maxMonthlyCount) * 160),
                        );
                        const hSold = Math.max(
                          4,
                          Math.round((bucket.listingsSold / maxMonthlyCount) * 160),
                        );
                        return (
                          <div
                            key={bucket.month}
                            className="flex flex-col items-center justify-end h-full gap-2"
                          >
                            <div className="flex items-end gap-1.5 h-44">
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-[11px] font-mono-num text-slate-600">
                                  {bucket.listingsCreated}
                                </span>
                                <div
                                  style={{ height: `${hListings}px` }}
                                  className="w-4 rounded-t bg-[#0E6A5F]"
                                  title={`Listings Created: ${bucket.listingsCreated}`}
                                />
                              </div>
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-[11px] font-mono-num text-slate-600">
                                  {bucket.reservationsCount}
                                </span>
                                <div
                                  style={{ height: `${hRes}px` }}
                                  className="w-4 rounded-t bg-amber-500"
                                  title={`Reservations: ${bucket.reservationsCount}`}
                                />
                              </div>
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-[11px] font-mono-num text-slate-600">
                                  {bucket.listingsSold}
                                </span>
                                <div
                                  style={{ height: `${hSold}px` }}
                                  className="w-4 rounded-t bg-slate-800"
                                  title={`Sold: ${bucket.listingsSold}`}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div
                      className="grid gap-4 pt-2 px-2 text-center"
                      style={{
                        gridTemplateColumns: `repeat(${data.monthlyActivity.length}, minmax(72px, 1fr))`,
                      }}
                    >
                      {data.monthlyActivity.map((bucket) => (
                        <div
                          key={bucket.month}
                          className="text-xs font-medium text-slate-600 font-mono-num"
                        >
                          {formatMonthLabel(bucket.month)}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Monthly Data Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                        <th className="py-2.5 px-4">Month</th>
                        <th className="py-2.5 px-4 text-right">Listings Created</th>
                        <th className="py-2.5 px-4 text-right">Reservations</th>
                        <th className="py-2.5 px-4 text-right">Sold Items</th>
                        <th className="py-2.5 px-4 text-right">Reports</th>
                        <th className="py-2.5 px-4 text-right">Sold Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {data.monthlyActivity.map((row) => (
                        <tr key={row.month}>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {formatMonthLabel(row.month)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                            {row.listingsCreated}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                            {row.reservationsCount}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                            {row.listingsSold}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                            {row.reportsCount}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-medium text-slate-900">
                            {formatPeso(row.soldVolume)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Product Category Statistics */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Product Category Statistics
              </h3>
              <p className="text-xs text-slate-500">
                Distribution, listing statuses, average price, and sales volume across categories
              </p>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4 w-44">Catalog Share</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Available</th>
                    <th className="py-2.5 px-4 text-right">Reserved</th>
                    <th className="py-2.5 px-4 text-right">Sold</th>
                    <th className="py-2.5 px-4 text-right">Avg Price</th>
                    <th className="py-2.5 px-4 text-right">Sold Volume</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.categoryStats.map((cat) => (
                    <tr key={cat.category}>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{cat.category}</td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#0E6A5F] rounded-full"
                              style={{ width: `${Math.min(100, cat.sharePercent)}%` }}
                            />
                          </div>
                          <span className="font-mono-num text-slate-600 w-10 text-right">
                            {cat.sharePercent}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-medium text-slate-900">
                        {cat.total}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">
                        {cat.available}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">
                        {cat.reserved}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                        {cat.sold}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-700">
                        {formatPeso(cat.avgPrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-medium text-slate-900">
                        {formatPeso(cat.soldValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Meetup Spots & Top Sellers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">Campus Meetup Spots</h3>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {data.meetupSpots.map((spot) => (
                  <div
                    key={spot.spot}
                    className="px-4 py-2.5 flex items-center justify-between text-xs"
                  >
                    <span className="font-medium text-slate-800">{spot.spot}</span>
                    <span className="font-mono-num text-slate-600">{spot.count} listings</span>
                  </div>
                ))}
                {data.meetupSpots.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No meetup spot records in this date range.
                  </div>
                ) : null}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-base font-semibold text-slate-900">Top Student Sellers</h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3 text-right">Listings</th>
                      <th className="py-2.5 px-3 text-right">Sold</th>
                      <th className="py-2.5 px-3 text-right">Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {data.sellerStats.map((seller) => (
                      <tr key={seller.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{seller.name}</div>
                          <div className="text-slate-500">
                            {seller.course} · {seller.yearLevel}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">
                          {seller.listingsCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{seller.soldCount}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-medium">
                          {formatPeso(seller.soldVolume)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
