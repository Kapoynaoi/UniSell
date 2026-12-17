export interface AdminIdentity {
  email: string;
  name: string;
  role: 'admin';
}

export interface AdminAuthStatus {
  configured: boolean;
  requiresSetup: boolean;
  envManaged: boolean;
  adminEmail: string | null;
  googleEnabled: boolean;
  googleClientId: string | null;
  allowlistConfigured: boolean;
}

export interface OverviewStats {
  totalStudents: number;
  activeStudents: number;
  deactivatedStudents: number;
  totalListings: number;
  activeListings: number;
  availableListings: number;
  reservedListings: number;
  soldListings: number;
  totalReservations: number;
  pendingReservations: number;
  acceptedReservations: number;
  completedReservations: number;
  totalReports: number;
  pendingReports: number;
  resolvedReports: number;
  dismissedReports: number;
  totalMessages: number;
  totalReviews: number;
}

export interface AdminListing {
  id: number;
  title: string;
  description: string;
  price: number;
  category: string;
  condition: string;
  status: 'available' | 'reserved' | 'sold';
  image?: string;
  images?: string[];
  sellerId: number;
  sellerName: string;
  sellerCourse: string;
  sellerYearLevel: string;
  sellerEmail?: string | null;
  sellerActive?: boolean;
  meetupSpot: string;
  createdAt: string;
  soldAt?: string;
  reservationCount?: number;
  pendingReportsCount?: number;
}

export interface AdminStudent {
  id: number;
  name: string;
  email: string;
  course: string;
  yearLevel: string;
  studentId?: string;
  photo?: string | null;
  isActive: boolean;
  deactivatedAt?: string | null;
  deactivatedReason?: string | null;
  listingsCount: number;
  activeListingsCount: number;
  soldListingsCount: number;
  reservationsCount: number;
  reviewsCount: number;
  averageRating: number | null;
  pendingReportsCount: number;
}

export interface AdminReservation {
  id: number;
  listingId: number;
  buyerId: number;
  sellerId: number;
  buyerName: string;
  buyerCourse: string;
  buyerYearLevel: string;
  listingTitle: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'completed';
  meetupSpot: string;
  meetupAt: string;
  note?: string;
  createdAt: string;
}

export interface AdminReview {
  id: number;
  listingId: number;
  reservationId: number;
  reviewerId: number;
  reviewerName: string;
  revieweeId: number;
  revieweeName: string;
  rating: number;
  tags: string[];
  comment: string;
  createdAt: string;
}

export interface AdminReport {
  id: number;
  reporterId: number;
  reporterName: string;
  reporterEmail: string;
  targetType: 'listing' | 'user';
  targetId: number;
  targetTitle: string;
  targetUserId: number | null;
  targetUserName: string | null;
  reason: string;
  description: string;
  status: 'pending' | 'resolved' | 'dismissed';
  adminNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  listingExists?: boolean;
  listingStatus?: string | null;
  targetUserActive?: boolean | null;
}

export interface OverviewResponse {
  stats: OverviewStats;
  recentListings: AdminListing[];
  recentReports: AdminReport[];
}

export interface StudentDetailResponse {
  student: {
    id: number;
    name: string;
    email: string;
    course: string;
    yearLevel: string;
    studentId?: string;
    photo?: string | null;
    isActive: boolean;
    deactivatedAt?: string | null;
    deactivatedReason?: string | null;
  };
  listings: AdminListing[];
  reservations: AdminReservation[];
  reviews: AdminReview[];
  reports: AdminReport[];
}

export interface ListingDetailResponse {
  listing: AdminListing;
  seller: {
    id: number;
    name: string;
    email: string;
    course: string;
    yearLevel: string;
    studentId?: string;
    isActive: boolean;
  } | null;
  reservations: AdminReservation[];
  reports: AdminReport[];
}

export interface AnalyticsResponse {
  dateRange: {
    from: string | null;
    to: string | null;
  };
  generatedAt: string;
  summary: {
    totalStudents: number;
    activeStudents: number;
    listingsCount: number;
    availableListings: number;
    reservedListings: number;
    soldListings: number;
    reservationsCount: number;
    completedReservations: number;
    reportsCount: number;
    pendingReports: number;
    totalListedValue: number;
    totalSoldValue: number;
  };
  monthlyActivity: Array<{
    month: string;
    listingsCreated: number;
    listingsSold: number;
    reservationsCount: number;
    reportsCount: number;
    soldVolume: number;
  }>;
  categoryStats: Array<{
    category: string;
    total: number;
    available: number;
    reserved: number;
    sold: number;
    totalValue: number;
    soldValue: number;
    avgPrice: number;
    sharePercent: number;
  }>;
  meetupSpots: Array<{
    spot: string;
    count: number;
  }>;
  sellerStats: Array<{
    id: number;
    name: string;
    course: string;
    yearLevel: string;
    isActive: boolean;
    listingsCount: number;
    soldCount: number;
    soldVolume: number;
    averageRating: number | null;
  }>;
}
