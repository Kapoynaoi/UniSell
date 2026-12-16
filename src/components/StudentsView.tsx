import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { adminApi } from '../adminApiClient';
import type { AdminStudent, StudentDetailResponse } from '../types';

interface StudentsViewProps {
  students: AdminStudent[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onActionCompleted: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function StudentsView({
  students,
  loading,
  error,
  onRefresh,
  onActionCompleted,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'deactivated'>('all');
  const [courseFilter, setCourseFilter] = useState('all');

  const [selectedDetail, setSelectedDetail] = useState<StudentDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<{
    student: AdminStudent;
    nextActive: boolean;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [submittingStatus, setSubmittingStatus] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const courses = useMemo(() => {
    return Array.from(new Set(students.map((s) => s.course).filter(Boolean))).sort();
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'active' && !s.isActive) return false;
      if (statusFilter === 'deactivated' && s.isActive) return false;
      if (courseFilter !== 'all' && s.course !== courseFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.studentId ?? '').toLowerCase().includes(q) ||
        s.course.toLowerCase().includes(q)
      );
    });
  }, [students, search, statusFilter, courseFilter]);

  async function openStudentProfile(id: number) {
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const detail = await adminApi.getStudentDetail(id);
      setSelectedDetail(detail);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Could not load student profile.');
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleConfirmStatusChange() {
    if (!confirmTarget || submittingStatus) return;
    setSubmittingStatus(true);
    setActionFeedback(null);
    try {
      await adminApi.updateStudentStatus(
        confirmTarget.student.id,
        confirmTarget.nextActive,
        reason.trim() || undefined,
      );
      setActionFeedback({
        type: 'success',
        message: confirmTarget.nextActive
          ? `${confirmTarget.student.name}'s account has been reactivated.`
          : `${confirmTarget.student.name}'s account has been deactivated.`,
      });
      if (selectedDetail && selectedDetail.student.id === confirmTarget.student.id) {
        void openStudentProfile(confirmTarget.student.id);
      }
      setConfirmTarget(null);
      setReason('');
      onActionCompleted();
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update account status.',
      });
    } finally {
      setSubmittingStatus(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Student Management</h2>
          <p className="text-sm text-slate-500">
            View registered DOrSU student accounts, inspect profiles, and manage account access.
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

      {actionFeedback ? (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{actionFeedback.message}</span>
          <button
            onClick={() => setActionFeedback(null)}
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

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, DOrSU email, or student ID..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0E6A5F]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'active', 'deactivated'] as const).map((tab) => (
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

          <select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0E6A5F]"
          >
            <option value="all">All Courses</option>
            {courses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Students Data Grid */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Student ID</th>
                <th className="py-3 px-4">Course & Year</th>
                <th className="py-3 px-4 text-right">Listings</th>
                <th className="py-3 px-4 text-right">Sold</th>
                <th className="py-3 px-4 text-right">Reservations</th>
                <th className="py-3 px-4">Account Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((student) => (
                <tr key={student.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      {student.photo ? (
                        <img
                          src={student.photo}
                          alt={student.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center shrink-0">
                          {getInitials(student.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{student.name}</div>
                        <div className="text-xs text-slate-500 truncate">{student.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                    {student.studentId || '—'}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                    {student.course || '—'} · {student.yearLevel || '—'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-900">
                    {student.listingsCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-900">
                    {student.soldListingsCount}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-900">
                    {student.reservationsCount}
                  </td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    {student.isActive ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
                        <UserX className="w-3.5 h-3.5" />
                        Deactivated
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        onClick={() => void openStudentProfile(student.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Profile
                      </button>
                      {student.isActive ? (
                        <button
                          onClick={() => {
                            setReason('');
                            setConfirmTarget({ student, nextActive: false });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setReason('');
                            setConfirmTarget({ student, nextActive: true });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Activate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    No student accounts match your current filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Profile Modal */}
      {detailLoading || detailError || selectedDetail ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white">
              <h3 className="text-base font-semibold text-slate-900">Student Profile</h3>
              <button
                onClick={() => {
                  setSelectedDetail(null);
                  setDetailError(null);
                }}
                aria-label="Close profile"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {detailLoading ? (
                <p className="text-sm text-slate-500">Loading student profile...</p>
              ) : detailError ? (
                <p className="text-sm text-red-700">{detailError}</p>
              ) : selectedDetail ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                      {selectedDetail.student.photo ? (
                        <img
                          src={selectedDetail.student.photo}
                          alt={selectedDetail.student.name}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-full object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-full bg-[#0E6A5F]/10 text-[#0E6A5F] text-base font-semibold flex items-center justify-center">
                          {getInitials(selectedDetail.student.name)}
                        </div>
                      )}
                      <div>
                        <h4 className="text-lg font-semibold text-slate-900">
                          {selectedDetail.student.name}
                        </h4>
                        <p className="text-sm text-slate-600">{selectedDetail.student.email}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          ID: <span className="font-mono-num">{selectedDetail.student.studentId || 'N/A'}</span> ·{' '}
                          {selectedDetail.student.course} · {selectedDetail.student.yearLevel}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        selectedDetail.student.isActive ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {selectedDetail.student.isActive ? 'Active Account' : 'Deactivated Account'}
                    </span>
                  </div>

                  {!selectedDetail.student.isActive && selectedDetail.student.deactivatedReason ? (
                    <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                      Deactivation note: {selectedDetail.student.deactivatedReason}
                    </div>
                  ) : null}

                  <div>
                    <h5 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Posted Listings ({selectedDetail.listings.length})
                    </h5>
                    {selectedDetail.listings.length === 0 ? (
                      <p className="text-xs text-slate-500">No listings posted by this student.</p>
                    ) : (
                      <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {selectedDetail.listings.map((item) => (
                          <div
                            key={item.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <span className="font-medium text-slate-900">{item.title}</span>
                              <span className="text-slate-500 ml-2">
                                {item.category} · {item.condition}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono-num font-medium text-slate-900">
                                ₱{item.price}
                              </span>
                              <span className="capitalize text-slate-600">{item.status}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h5 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Reviews Received ({selectedDetail.reviews.length})
                    </h5>
                    {selectedDetail.reviews.length === 0 ? (
                      <p className="text-xs text-slate-500">No reviews received yet.</p>
                    ) : (
                      <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {selectedDetail.reviews.map((rev) => (
                          <div key={rev.id} className="px-4 py-2.5 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-slate-900">{rev.reviewerName}</span>
                              <span className="font-mono-num text-amber-700 font-medium">
                                {rev.rating} / 5
                              </span>
                            </div>
                            {rev.comment ? (
                              <p className="text-slate-600 mt-1">{rev.comment}</p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Activate / Deactivate Confirmation Modal */}
      {confirmTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              {confirmTarget.nextActive
                ? 'Activate Student Account'
                : 'Deactivate Student Account'}
            </h3>
            <p className="text-sm text-slate-600">
              {confirmTarget.nextActive
                ? `Restore marketplace sign-in and selling privileges for ${confirmTarget.student.name}?`
                : `Deactivating ${confirmTarget.student.name} (${confirmTarget.student.email}) prevents them from signing in or posting in the Student Marketplace.`}
            </p>
            {!confirmTarget.nextActive ? (
              <div>
                <label
                  htmlFor="deactivate-reason"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Reason (optional)
                </label>
                <input
                  id="deactivate-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Repeated policy violations"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0E6A5F]"
                />
              </div>
            ) : null}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmTarget(null)}
                disabled={submittingStatus}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleConfirmStatusChange()}
                disabled={submittingStatus}
                className={`px-4 py-2 text-xs font-medium text-white rounded-lg cursor-pointer ${
                  confirmTarget.nextActive
                    ? 'bg-[#0E6A5F] hover:bg-[#0B574E]'
                    : 'bg-red-600 hover:bg-red-700'
                }`}
              >
                {submittingStatus
                  ? 'Updating...'
                  : confirmTarget.nextActive
                    ? 'Confirm Activation'
                    : 'Confirm Deactivation'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
