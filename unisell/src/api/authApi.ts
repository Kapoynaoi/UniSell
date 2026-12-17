import { apiClient, ApiError } from './apiClient';
import fallbackUsers from '../data/users.json';
import type {
  PasswordChangeInput,
  ProfileUpdateInput,
  User,
} from '../types';
import { updateUserListingsSellerFields } from './listingsApi';
import {
  NOT_SIGNED_IN_ERROR,
  PROFILE_OWNERSHIP_ERROR,
} from '../utils/permissions';
import {
  clearAuthToken,
  loadSession,
  saveAuthToken,
} from '../utils/storage';
import {
  isDorsuEmail,
  validateFullName,
  validateNewPassword,
  validatePassword,
} from '../utils/validators';

/**
 * Auth data access.
 *
 * Preferred path: the PHP + MySQL backend (`POST /auth/login`,
 * `/auth/signup`, `/auth/password`). It hashes passwords, returns a signed
 * Bearer token, and enforces ownership server-side.
 *
 * Fallback path: the bundled json-server demo still stores a plain-text
 * `password` field so the offline demo can compare credentials without a
 * backend. That fallback is prototype-only and never used when the PHP API is
 * reachable.
 */

interface UserRecord extends User {
  password: string;
}

interface AuthResponse {
  user: User;
  token: string;
  expiresIn?: number;
}

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === undefined;
}

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
  course: string;
  yearLevel: string;
  studentId: string;
}

/** Read-only copy of the seeded users, used when json-server is unreachable. */
const FALLBACK_USERS = fallbackUsers as UserRecord[];

/** Remove the password before the user object reaches the UI. */
function toSafeUser(record: UserRecord): User {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    course: record.course,
    yearLevel: record.yearLevel,
    studentId: record.studentId,
    photo: record.photo ?? null,
    authProvider: record.authProvider,
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Find a user by email.
 * If the mock server is down, fall back to the bundled demo users so the app
 * can still be demonstrated offline. HTTP errors (401, 500, ...) are rethrown.
 */
async function findUserRecords(email: string): Promise<UserRecord[]> {
  try {
    return await apiClient.get<UserRecord[]>(`/users?email=${encodeURIComponent(email)}`);
  } catch (error) {
    const isNetworkError = error instanceof ApiError && error.status === undefined;
    if (isNetworkError) {
      return FALLBACK_USERS.filter((user) => user.email === email);
    }
    throw error;
  }
}

export async function loginWithEmail(
  email: string,
  password: string,
  remember = false,
): Promise<User> {
  const normalized = normalizeEmail(email);

  // PHP API first. A 404 means this is the json-server demo, and a network
  // error means no server is reachable, so both fall through to the offline
  // path below. A real 401/422 must not be hidden by the fallback.
  try {
    const response = await apiClient.post<AuthResponse>('/auth/login', {
      email: normalized,
      password,
      remember,
    });
    await saveAuthToken(response.token);
    return response.user;
  } catch (error) {
    if (!isNotFound(error) && !isNetworkError(error)) throw error;
  }

  await clearAuthToken();
  const matches = await findUserRecords(normalized);
  const user = matches[0];

  if (!user || user.password !== password) {
    throw new ApiError('Incorrect email or password.', 401);
  }

  return toSafeUser(user);
}

export interface GoogleAuthConfig {
  enabled: boolean;
  clientId: string | null;
}

export async function getGoogleAuthConfig(): Promise<GoogleAuthConfig> {
  return apiClient.get<GoogleAuthConfig>('/auth/google/config');
}

export async function loginWithGoogle(idToken: string): Promise<User> {
  const response = await apiClient.post<AuthResponse>('/auth/google', {
    idToken,
  });
  await saveAuthToken(response.token);
  return response.user;
}

export async function signUpWithEmail(input: SignUpInput): Promise<User> {
  const email = normalizeEmail(input.email);

  // Defence in depth: the screen validates too, but the API should never
  // accept a non-DOrSU address or a weak password.
  if (!isDorsuEmail(email)) {
    throw new ApiError('Use your official @dorsu.edu.ph email.', 400);
  }
  const passwordError = validatePassword(input.password);
  if (passwordError) {
    throw new ApiError(passwordError, 400);
  }

  // PHP API first. A 404 means json-server is serving the request instead.
  try {
    const response = await apiClient.post<AuthResponse>('/auth/signup', {
      name: input.name.trim(),
      email,
      password: input.password,
      course: input.course,
      yearLevel: input.yearLevel,
      studentId: input.studentId.trim(),
    });
    await saveAuthToken(response.token);
    return response.user;
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }

  await clearAuthToken();
  const existing = await apiClient.get<UserRecord[]>(
    `/users?email=${encodeURIComponent(email)}`,
  );

  if (existing.length > 0) {
    throw new ApiError('An account with this school email already exists.', 409);
  }

  const created = await apiClient.post<UserRecord>('/users', {
    name: input.name.trim(),
    email,
    password: input.password,
    course: input.course,
    yearLevel: input.yearLevel,
    studentId: input.studentId.trim(),
  });

  return toSafeUser(created);
}

/**
 * Update the signed-in student's profile.
 *
 * The id is checked against the persisted session, so a screen cannot edit a
 * different student by passing another id. The denormalized seller snapshot on
 * every listing is refreshed so Home, Search and Listing Details show the new
 * name/course/year immediately without a join.
 */
export async function updateProfile(
  userId: number,
  input: ProfileUpdateInput,
): Promise<User> {
  const session = await loadSession();
  if (!session) throw new ApiError(NOT_SIGNED_IN_ERROR, 401);
  if (session.id !== userId) {
    throw new ApiError(PROFILE_OWNERSHIP_ERROR, 403);
  }

  const nameError = validateFullName(input.name);
  if (nameError) throw new ApiError(nameError, 400);
  if (!input.course.trim()) throw new ApiError('Choose your course.', 400);
  if (!input.yearLevel.trim()) throw new ApiError('Choose your year level.', 400);
  const trimmedStudentId =
    typeof input.studentId === 'string' ? input.studentId.trim() : input.studentId;
  if (typeof trimmedStudentId === 'string' && trimmedStudentId.length > 30) {
    throw new ApiError('Student ID must be 30 characters or fewer.', 400);
  }

  const updated = await apiClient.patch<UserRecord>(`/users/${userId}`, {
    name: input.name.trim(),
    course: input.course,
    yearLevel: input.yearLevel,
    ...(trimmedStudentId !== undefined ? { studentId: trimmedStudentId || null } : {}),
    photo: input.photo ?? null,
  });

  // Best effort: the profile is already saved, so a listing refresh failure
  // should not make the student think the whole save failed.
  try {
    await updateUserListingsSellerFields(userId, {
      sellerName: updated.name,
      sellerCourse: updated.course,
      sellerYearLevel: updated.yearLevel,
    });
  } catch (error) {
    console.warn(
      'UniSell: profile saved, but listing seller cards could not be refreshed.',
      error,
    );
  }

  return toSafeUser(updated);
}

/**
 * Change the signed-in student's password.
 *
 * The PHP backend verifies the current password and stores a fresh hash. The
 * json-server fallback still compares/stores plain text for the offline demo.
 */
export async function changePassword(
  userId: number,
  input: PasswordChangeInput,
): Promise<void> {
  const session = await loadSession();
  if (!session) throw new ApiError(NOT_SIGNED_IN_ERROR, 401);
  if (session.id !== userId) {
    throw new ApiError(PROFILE_OWNERSHIP_ERROR, 403);
  }

  const newPasswordError = validateNewPassword(
    input.newPassword,
    input.currentPassword,
  );
  if (newPasswordError) throw new ApiError(newPasswordError, 400);

  // The PHP backend verifies the current password and stores a fresh hash.
  try {
    await apiClient.post<void>('/auth/password', {
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
    });
    return;
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }

  // json-server fallback: prototype-only plain-text comparison.
  const record = await apiClient.get<UserRecord>(`/users/${userId}`);

  if (record.password !== input.currentPassword) {
    throw new ApiError('Current password is incorrect.', 400);
  }

  await apiClient.patch<UserRecord>(`/users/${userId}`, {
    password: input.newPassword,
  });
}

/**
 * Clear the PHP session/remember-me cookie and forget the local Bearer token.
 * json-server has no logout route, so a 404 is expected in the offline demo.
 */
export async function logoutFromApi(): Promise<void> {
  try {
    await apiClient.post<void>('/auth/logout', {});
  } catch (error) {
    if (!isNotFound(error)) {
      console.warn('UniSell: the API logout call failed.', error);
    }
  } finally {
    await clearAuthToken();
  }
}
