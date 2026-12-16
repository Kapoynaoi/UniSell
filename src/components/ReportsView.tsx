import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { adminApi } from '../adminApiClient';
import type { AdminReport } from '../types';

interface ReportsViewProps {
  reports: AdminReport[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onActionCompleted: () => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ReportsView({
  reports,
  loading,
  error,
  onRefresh,
  onActionCompleted,
}: ReportsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved' | 'dismissed'>(
    'all',
  );
  const [typeFilter, setTypeFilter] = useState<'all' | 'listing' | 'user'>('all');

  const [selectedReport, setSelectedReport] = useState<AdminReport | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [updating, setUpdating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const filtered = useMemo(() => {
    return reports.filter((rep) => {
      if (statusFilter !== 'all' && rep.status !== statusFilter) return false;
      if (typeFilter !== 'all' && rep.targetType !== typeFilter) return false;
      return true;
    });
  }, [reports, statusFilter, typeFilter]);

  async function handleUpdateReport(status: 'resolved' | 'dismissed') {
    if (!selectedReport || updating) return;
    setUpdating(true);
    setFeedback(null);
    try {
      await adminApi.updateReportStatus(
        selectedReport.id,
        status,
        adminNote.trim() || undefined,
      );
      setFeedback({
        type: 'success',
        message: `Report #${selectedReport.id} marked as ${status}.`,
      });
      setSelectedReport(null);
      setAdminNote('');
      onActionCompleted();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update report status.',
      });
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Report Management</h2>
          <p className="text-sm text-slate-500">
            Review student-submitted reports on marketplace products and user accounts.
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback ? (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'pending', 'resolved', 'dismissed'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { key: 'all', label: 'All Targets' },
              { key: 'listing', label: 'Reported Products' },
              { key: 'user', label: 'Reported Users' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setTypeFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                typeFilter === tab.key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reports List / Empty State */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center max-w-md mx-auto">
            <AlertTriangle className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-900">
              {reports.length === 0
                ? 'No reports submitted by students yet'
                : 'No reports match your selected filter'}
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              When students submit reports against prohibited listings or accounts, they appear
              here with full descriptions for review, resolution, or dismissal.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Reported Target</th>
                  <th className="py-3 px-4">Reporter</th>
                  <th className="py-3 px-4">Reason & Description</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-500">#{rep.id}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{rep.targetTitle}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {rep.targetType === 'listing' ? 'Product Listing' : 'Student User'}
                        {rep.targetUserName ? ` · User: ${rep.targetUserName}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className="font-medium text-slate-900">{rep.reporterName}</div>
                      <div className="text-slate-500">{rep.reporterEmail}</div>
                    </td>
                    <td className="py-3 px-4 text-xs max-w-xs">
                      <div className="font-medium text-slate-900">{rep.reason}</div>
                      <p className="text-slate-600 line-clamp-2 mt-0.5">{rep.description}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(rep.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-medium capitalize ${
                          rep.status === 'pending'
                            ? 'text-amber-700'
                            : rep.status === 'resolved'
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {rep.status === 'resolved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : rep.status === 'dismissed' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {rep.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => {
                          setAdminNote(rep.adminNote ?? '');
                          setSelectedReport(rep);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review Report Modal */}
      {selectedReport ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h3 className="text-base font-semibold text-slate-900">
                Review Report #{selectedReport.id}
              </h3>
              <button
                onClick={() => setSelectedReport(null)}
                aria-label="Close report review"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div>
                  <span className="text-slate-500 block">Target Type</span>
                  <span className="font-medium text-slate-900 capitalize">
                    {selectedReport.targetType === 'listing' ? 'Product Listing' : 'Student Account'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Current Status</span>
                  <span className="font-medium text-slate-900 capitalize">
                    {selectedReport.status}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Reported Item / User</span>
                  <span className="font-medium text-slate-900">{selectedReport.targetTitle}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Reported Student</span>
                  <span className="font-medium text-slate-900">
                    {selectedReport.targetUserName || '—'}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block">Submitted By</span>
                  <span className="font-medium text-slate-900">
                    {selectedReport.reporterName} ({selectedReport.reporterEmail})
                  </span>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500 mb-1">Reason</div>
                <div className="text-sm font-medium text-slate-900">{selectedReport.reason}</div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500 mb-1">Full Description</div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700 leading-relaxed">
                  {selectedReport.description}
                </div>
              </div>

              <div>
                <label
                  htmlFor="report-admin-note"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Administrator Resolution Note
                </label>
                <textarea
                  id="report-admin-note"
                  rows={3}
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder="Record decision details or moderation actions taken..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0E6A5F]"
                />
              </div>

              {selectedReport.resolvedAt ? (
                <p className="text-xs text-slate-500">
                  Last reviewed by {selectedReport.resolvedBy || 'Admin'} on{' '}
                  {formatDateTime(selectedReport.resolvedAt)}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => setSelectedReport(null)}
                  disabled={updating}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Close
                </button>
                <button
                  onClick={() => void handleUpdateReport('dismissed')}
                  disabled={updating}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Mark Dismissed
                </button>
                <button
                  onClick={() => void handleUpdateReport('resolved')}
                  disabled={updating}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0E6A5F] hover:bg-[#0B574E] rounded-lg cursor-pointer"
                >
                  Mark Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
