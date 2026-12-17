import fs from 'node:fs/promises';
import path from 'node:path';

export interface UserRecord {
  id: number;
  name: string;
  email: string;
  password?: string;
  passwordHash?: string;
  googleSub?: string | null;
  authProvider?: 'local' | 'google' | 'hybrid';
  emailVerified?: boolean;
  role?: 'student';
  course: string;
  yearLevel: string;
  studentId?: string | null;
  photo?: string | null;
  isActive?: boolean;
  deactivatedAt?: string | null;
  deactivatedReason?: string | null;
  createdAt?: string;
}

export interface CategoryRecord {
  id: number;
  name: string;
  icon: string;
}

export interface ListingRecord {
  id: number;
  title: string;
  description: string;
  price: number;
  category: string;
  condition: string;
  status: 'available' | 'reserved' | 'sold';
  image?: string;
  images?: string[];
  imageSources?: string[];
  imageType?: string;
  sellerId: number;
  sellerName: string;
  sellerCourse: string;
  sellerYearLevel: string;
  meetupSpot: string;
  createdAt: string;
  soldAt?: string;
  updatedAt?: string;
}

export interface ReservationRecord {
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
  sample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: number;
  userId: number;
  title: string;
  detail: string;
  tone?: string;
  target?: string;
  listingId?: number | null;
  reservationId?: number | null;
  isRead?: boolean;
  createdAt: string;
}

export interface ReviewRecord {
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
  sample?: boolean;
}

export interface ChatRecord {
  id: number;
  listingId: number;
  buyerId: number;
  sellerId: number;
  buyerName: string;
  sellerName: string;
  listingTitle: string;
  listingPrice: number;
  listingImage?: string;
  listingStatus?: string;
  category?: string;
  sample?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: number;
  chatId: number;
  senderId: number;
  text: string;
  isRead: boolean;
  createdAt: string;
  sample?: boolean;
}

export interface ReportRecord {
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
}

export interface AdminCredentialRecord {
  email: string;
  name: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface UniSellDatabase {
  users: UserRecord[];
  categories: CategoryRecord[];
  listings: ListingRecord[];
  reservations: ReservationRecord[];
  notifications: NotificationRecord[];
  reviews: ReviewRecord[];
  chats: ChatRecord[];
  chatMessages: ChatMessageRecord[];
  reports?: ReportRecord[];
  adminCredential?: AdminCredentialRecord | null;
}

export const DB_FILE_PATH = path.resolve(process.cwd(), 'unisell/server/db.json');

let writeQueue: Promise<unknown> = Promise.resolve();

export async function readDb(): Promise<UniSellDatabase> {
  const raw = await fs.readFile(DB_FILE_PATH, 'utf-8');
  const parsed = JSON.parse(raw) as UniSellDatabase;
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    categories: Array.isArray(parsed.categories) ? parsed.categories : [],
    listings: Array.isArray(parsed.listings) ? parsed.listings : [],
    reservations: Array.isArray(parsed.reservations) ? parsed.reservations : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
    chats: Array.isArray(parsed.chats) ? parsed.chats : [],
    chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    adminCredential: parsed.adminCredential ?? null,
  };
}

export function mutateDb<T>(mutator: (db: UniSellDatabase) => Promise<T> | T): Promise<T> {
  const task = writeQueue.then(async () => {
    const db = await readDb();
    const result = await mutator(db);
    const tmpPath = `${DB_FILE_PATH}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    await fs.rename(tmpPath, DB_FILE_PATH);
    return result;
  });
  writeQueue = task.catch(() => undefined);
  return task;
}

export function nextId(items: Array<{ id: number }>): number {
  let max = 0;
  for (const item of items) {
    if (typeof item.id === 'number' && Number.isFinite(item.id) && item.id > max) {
      max = item.id;
    }
  }
  return max + 1;
}

export function toSafeUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    course: user.course,
    yearLevel: user.yearLevel,
    studentId: user.studentId ?? undefined,
    photo: user.photo ?? null,
    isActive: user.isActive !== false,
    role: 'student' as const,
    authProvider: user.authProvider ?? 'local',
  };
}

