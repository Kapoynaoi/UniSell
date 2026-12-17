import type {
  AdminAuthStatus,
  AdminIdentity,
  AdminListing,
  AdminReport,
  AdminStudent,
  AnalyticsResponse,
  ListingDetailResponse,
  OverviewResponse,
  StudentDetailResponse,
} from './types';

// Keep Admin Bearer token strictly in memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setAdminToken(token: string | null) {
  memoryToken = token;
}

export function getAdminToken(): string | null {
  return memoryToken;
}

export class AdminApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(memoryToken ? { Authorization: `Bearer ${memoryToken}` } : {}),
  };

  const response = await fetch(`/api/admin${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new AdminApiError(errMsg, response.status);
  }

  return data as T;
}

export const adminApi = {
  getAuthStatus: () => apiRequest<AdminAuthStatus>('/auth/status'),
  setupAdmin: (payload: { email: string; name: string; password: string }) =>
    apiRequest<{ admin: AdminIdentity; token: string; expiresIn: number }>('/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<{ admin: AdminIdentity; token: string; expiresIn: number }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  loginWithGoogle: (idToken: string) =>
    apiRequest<{ admin: AdminIdentity; token: string; expiresIn: number }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  me: () => apiRequest<AdminIdentity>('/auth/me'),
  logout: () => apiRequest<void>('/auth/logout', { method: 'POST' }),

  getOverview: () => apiRequest<OverviewResponse>('/overview'),

  getStudents: () => apiRequest<AdminStudent[]>('/students'),
  getStudentDetail: (id: number) => apiRequest<StudentDetailResponse>(`/students/${id}`),
  updateStudentStatus: (id: number, isActive: boolean, reason?: string) =>
    apiRequest<{ id: number; isActive: boolean }>(`/students/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive, reason }),
    }),

  getListings: () => apiRequest<AdminListing[]>('/listings'),
  getListingDetail: (id: number) => apiRequest<ListingDetailResponse>(`/listings/${id}`),
  updateListingStatus: (id: number, status: 'available' | 'reserved' | 'sold') =>
    apiRequest<AdminListing>(`/listings/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  removeListing: (id: number, reason?: string) =>
    apiRequest<{ removed: boolean; id: number; title: string }>(`/listings/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason }),
    }),

  getReports: (status = 'all', targetType = 'all') =>
    apiRequest<AdminReport[]>(
      `/reports?status=${encodeURIComponent(status)}&targetType=${encodeURIComponent(targetType)}`,
    ),
  updateReportStatus: (
    id: number,
    status: 'resolved' | 'dismissed' | 'pending',
    adminNote?: string,
  ) =>
    apiRequest<AdminReport>(`/reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNote }),
    }),

  getAnalytics: (from?: string, to?: string) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    return apiRequest<AnalyticsResponse>(`/analytics${qs ? `?${qs}` : ''}`);
  },
};
