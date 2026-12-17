import { OAuth2Client } from 'google-auth-library';

export class GoogleAuthError extends Error {
  readonly status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = 'GoogleAuthError';
    this.status = status;
  }
}

export interface VerifiedGoogleAccount {
  sub: string;
  email: string;
  emailVerified: true;
  name: string;
  picture: string | null;
}

const oauthClient = new OAuth2Client();

export function getGoogleClientId(): string | null {
  const value = process.env.GOOGLE_CLIENT_ID?.trim();
  return value ? value : null;
}

export function isDorsuStudentEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@dorsu\.edu\.ph$/.test(normalized);
}

export function getAdminAllowedEmails(): Set<string> {
  const allowed = new Set<string>();
  const rawList = process.env.ADMIN_ALLOWED_EMAILS ?? '';
  for (const part of rawList.split(/[,;\n]+/)) {
    const normalized = part.trim().toLowerCase();
    if (normalized) {
      allowed.add(normalized);
    }
  }
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (envAdminEmail) {
    allowed.add(envAdminEmail);
  }
  return allowed;
}

export function isAllowedAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAdminAllowedEmails().has(normalized);
}

export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleAccount> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new GoogleAuthError(
      'Google Sign-In is not configured on the server. Set GOOGLE_CLIENT_ID first.',
      503,
    );
  }

  const trimmedToken = typeof idToken === 'string' ? idToken.trim() : '';
  if (!trimmedToken) {
    throw new GoogleAuthError('A Google ID token is required.', 400);
  }

  let payload;
  try {
    const ticket = await oauthClient.verifyIdToken({
      idToken: trimmedToken,
      audience: clientId,
    });
    payload = ticket.getPayload();
  } catch {
    throw new GoogleAuthError('Invalid or expired Google Sign-In token.', 401);
  }

  if (!payload || !payload.sub || !payload.email) {
    throw new GoogleAuthError('Google token is missing required account details.', 401);
  }

  if (payload.email_verified !== true) {
    throw new GoogleAuthError('Your Google account email address is not verified.', 403);
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const displayName =
    typeof payload.name === 'string' && payload.name.trim()
      ? payload.name.trim()
      : normalizedEmail.split('@')[0];

  return {
    sub: payload.sub,
    email: normalizedEmail,
    emailVerified: true,
    name: displayName,
    picture: typeof payload.picture === 'string' && payload.picture.trim() ? payload.picture.trim() : null,
  };
}
