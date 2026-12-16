import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  Package,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { adminApi } from '../adminApiClient';
import type { AdminListing, ListingDetailResponse } from '../types';

interface ProductsViewProps {
  listings: AdminListing[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onActionCompleted: () => void;
}

function resolveListingImg(value?: string): string | null {
  if (!value || !value.trim()) return null;
  if (value.startsWith('data:') || value.startsWith('http://') || value.startsWith('https://')) {
    return value;
  }
  return value.startsWith('/') ? value : `/${value}`;
}

function ProductThumb({ listing }: { listing: AdminListing }) {
  const [failed, setFailed] = useState(false);
  const src = resolveListingImg(listing.images?.[0] || listing.image);
  if (!src || failed) {
    return (
      <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
        <Package className="w-4 h-4" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={listing.title}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
    />
  );
}

export function ProductsView({
  listings,
  loading,
  error,
  onRefresh,
  onActionCompleted,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'reserved' | 'sold'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [detail, setDetail] = useState<ListingDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = useState<AdminListing | null>(null);
  const [removeReason, setRemoveReason] = useState('');
  const [removing, setRemoving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const categories = useMemo(() => {
    return Array.from(new Set(listings.map((l) => l.category).filter(Boolean))).sort();
  }, [listings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sellerName.toLowerCase().includes(q) ||
        item.meetupSpot.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [listings, search, statusFilter, categoryFilter]);

  async function openDetail(id: number) {
    setDetailLoading(true);
    setDetailError(null);
    setDetail(null);
    try {
      const data = await adminApi.getListingDetail(id);
      setDetail(data);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Failed to load product details.');
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleStatusUpdate(id: number, status: 'available' | 'reserved' | 'sold') {
    setUpdatingStatusId(id);
    setFeedback(null);
    try {
      await adminApi.updateListingStatus(id, status);
      setFeedback({ type: 'success', message: `Listing #${id} status updated to ${status}.` });
      if (detail && detail.listing.id === id) {
        void openDetail(id);
      }
      onActionCompleted();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not update listing status.',
      });
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleConfirmRemove() {
    if (!removeTarget || removing) return;
    setRemoving(true);
    setFeedback(null);
    try {
      await adminApi.removeListing(removeTarget.id, removeReason.trim() || undefined);
      setFeedback({
        type: 'success',
        message: `Removed listing "${removeTarget.title}" and notified the seller.`,
      });
      if (detail && detail.listing.id === removeTarget.id) {
        setDetail(null);
      }
      setRemoveTarget(null);
      setRemoveReason('');
      onActionCompleted();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to remove listing.',
      });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Product Management</h2>
          <p className="text-sm text-slate-500">
            Monitor all campus listings, review item details, and remove prohibited products.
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
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search listings by title, seller, or meetup spot..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0E6A5F]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'available', 'reserved', 'sold'] as const).map((tab) => (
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
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#0E6A5F]"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Listings Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Seller</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Requests</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <ProductThumb listing={item} />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate max-w-[230px]">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {item.meetupSpot} · {item.condition}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                    {item.category}
                  </td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    <div className="font-medium text-slate-900">{item.sellerName}</div>
                    <div className="text-slate-500">
                      {item.sellerCourse} · {item.sellerYearLevel}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs font-medium text-slate-900 whitespace-nowrap">
                    ₱{Number(item.price || 0).toLocaleString('en-PH')}
                  </td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 font-medium capitalize ${
                        item.status === 'available'
                          ? 'text-emerald-700'
                          : item.status === 'reserved'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {item.status === 'available' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : item.status === 'reserved' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : null}
                      {item.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-xs text-slate-700">
                    {item.reservationCount ?? 0}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        onClick={() => void openDetail(item.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Review
                      </button>
                      <button
                        onClick={() => {
                          setRemoveReason('');
                          setRemoveTarget(item);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    No product listings match your current filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Detail Modal */}
      {detailLoading || detailError || detail ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 bg-white">
              <h3 className="text-base font-semibold text-slate-900">Review Product Listing</h3>
              <button
                onClick={() => {
                  setDetail(null);
                  setDetailError(null);
                }}
                aria-label="Close product review"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              {detailLoading ? (
                <p className="text-sm text-slate-500">Loading product information...</p>
              ) : detailError ? (
                <p className="text-sm text-red-700">{detailError}</p>
              ) : detail ? (
                <>
                  <div className="flex flex-col sm:flex-row gap-5">
                    {resolveListingImg(detail.listing.images?.[0] || detail.listing.image) ? (
                      <img
                        src={resolveListingImg(detail.listing.images?.[0] || detail.listing.image)!}
                        alt={detail.listing.title}
                        referrerPolicy="no-referrer"
                        className="w-full sm:w-44 h-44 object-cover rounded-lg border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-full sm:w-44 h-44 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                        <Package className="w-8 h-8" />
                      </div>
                    )}
                    <div className="flex-1 space-y-2">
                      <div className="text-xs text-slate-500">
                        Listing #{detail.listing.id} · {detail.listing.category} ·{' '}
                        {detail.listing.condition}
                      </div>
                      <h4 className="text-lg font-semibold text-slate-900">
                        {detail.listing.title}
                      </h4>
                      <div className="text-xl font-semibold text-[#0E6A5F] font-mono-num">
                        ₱{Number(detail.listing.price || 0).toLocaleString('en-PH')}
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {detail.listing.description}
                      </p>
                      <div className="pt-1 text-xs text-slate-500">
                        Meetup spot: <span className="text-slate-800">{detail.listing.meetupSpot}</span> · Seller:{' '}
                        <span className="text-slate-800">{detail.listing.sellerName}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="listing-status-select"
                        className="text-xs font-medium text-slate-700"
                      >
                        Monitor / Update Status:
                      </label>
                      <select
                        id="listing-status-select"
                        value={detail.listing.status}
                        disabled={updatingStatusId === detail.listing.id}
                        onChange={(e) =>
                          void handleStatusUpdate(
                            detail.listing.id,
                            e.target.value as 'available' | 'reserved' | 'sold',
                          )
                        }
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
                      >
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="sold">Sold</option>
                      </select>
                    </div>
                    <button
                      onClick={() => {
                        setRemoveReason('');
                        setRemoveTarget(detail.listing);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove Prohibited Listing
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Remove Listing Modal */}
      {removeTarget ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Remove Marketplace Listing</h3>
            <p className="text-sm text-slate-600">
              Remove <span className="font-medium text-slate-900">"{removeTarget.title}"</span> by{' '}
              {removeTarget.sellerName}? Open reservations will be cancelled and the seller will
              receive a notification.
            </p>
            <div>
              <label
                htmlFor="remove-listing-reason"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Removal reason (sent to seller)
              </label>
              <input
                id="remove-listing-reason"
                type="text"
                value={removeReason}
                onChange={(e) => setRemoveReason(e.target.value)}
                placeholder="e.g., Prohibited item or misleading product description"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0E6A5F]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setRemoveTarget(null)}
                disabled={removing}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleConfirmRemove()}
                disabled={removing}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                {removing ? 'Removing...' : 'Confirm Removal'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
