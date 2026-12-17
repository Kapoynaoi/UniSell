import express, { type Request, type Response } from 'express';
import {
  attachOptionalStudent,
  hashPasswordScrypt,
  requireActiveStudent,
  signSessionToken,
  verifyStudentPassword,
  type AuthenticatedRequest,
} from './authUtils';
import {
  mutateDb,
  nextId,
  readDb,
  toSafeUser,
  type ListingRecord,
  type ReportRecord,
  type UserRecord,
} from './dbStore';
import {
  getGoogleClientId,
  GoogleAuthError,
  isDorsuStudentEmail,
  verifyGoogleIdToken,
} from './googleAuth';

const RESERVED_QUERY_KEYS = new Set(['_sort', '_order', '_limit', '_page']);

function applyQueryFilters<T extends Record<string, unknown>>(
  items: T[],
  query: Request['query'],
): T[] {
  let result = [...items];
  for (const [key, rawVal] of Object.entries(query)) {
    if (RESERVED_QUERY_KEYS.has(key) || rawVal === undefined) continue;
    const values = Array.isArray(rawVal) ? rawVal.map(String) : [String(rawVal)];
    result = result.filter((item) => {
      const field = item[key];
      if (field === undefined || field === null) return false;
      const strVal = typeof field === 'string' ? field.toLowerCase() : String(field).toLowerCase();
      return values.some((v) => strVal === v.toLowerCase());
    });
  }

  const sortField = typeof query._sort === 'string' ? query._sort : null;
  if (sortField) {
    const order = String(query._order || 'asc').toLowerCase() === 'desc' ? -1 : 1;
    result.sort((a, b) => {
      const av = a[sortField];
      const bv = b[sortField];
      if (av === bv) return 0;
      if (av === undefined || av === null) return 1;
      if (bv === undefined || bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * order;
      }
      return String(av).localeCompare(String(bv)) * order;
    });
  }

  return result;
}

function parseId(raw: string | string[]): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(val);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function createStudentApiRouter() {
  const router = express.Router();

  router.use(attachOptionalStudent);

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'unisell-api', time: new Date().toISOString() });
  });

  // ---------------------------------------------------------------------------
  // Student Auth
  // ---------------------------------------------------------------------------
  router.post('/auth/login', async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const db = await readDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyStudentPassword(user, password)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    if (user.isActive === false) {
      res.status(403).json({
        error: 'Your student account has been deactivated by an administrator.',
      });
      return;
    }

    const { token, expiresIn } = signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: 'student',
    });

    res.json({
      user: toSafeUser(user),
      token,
      expiresIn,
    });
  });

  router.get('/auth/google/config', (_req: Request, res: Response) => {
    const clientId = getGoogleClientId();
    res.json({
      enabled: Boolean(clientId),
      clientId,
    });
  });

  router.post('/auth/google', async (req: Request, res: Response) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    try {
      const verified = await verifyGoogleIdToken(idToken);

      if (!isDorsuStudentEmail(verified.email)) {
        res.status(403).json({
          error: 'Only verified @dorsu.edu.ph Google accounts can access the UniSell student marketplace.',
        });
        return;
      }

      const result = await mutateDb((db) => {
        const existing = db.users.find(
          (u) =>
            (u.googleSub && u.googleSub === verified.sub) ||
            u.email.toLowerCase() === verified.email,
        );

        if (existing) {
          if (existing.isActive === false) {
            const err = new Error(
              'Your student account has been deactivated by an administrator.',
            ) as Error & { status?: number };
            err.status = 403;
            throw err;
          }

          existing.googleSub = verified.sub;
          existing.emailVerified = true;
          existing.role = 'student';
          existing.authProvider =
            existing.passwordHash || existing.password ? 'hybrid' : 'google';
          if (!existing.photo && verified.picture) {
            existing.photo = verified.picture;
          }
          return { user: existing, isNewUser: false };
        }

        const newUser: UserRecord = {
          id: nextId(db.users),
          name: verified.name,
          email: verified.email,
          googleSub: verified.sub,
          authProvider: 'google',
          emailVerified: true,
          role: 'student',
          course: 'DOrSU Student',
          yearLevel: 'Verified',
          photo: verified.picture,
          isActive: true,
          createdAt: new Date().toISOString(),
        };
        db.users.push(newUser);
        return { user: newUser, isNewUser: true };
      });

      const { token, expiresIn } = signSessionToken({
        sub: result.user.id,
        email: result.user.email,
        name: result.user.name,
        role: 'student',
      });

      res.status(result.isNewUser ? 201 : 200).json({
        user: toSafeUser(result.user),
        token,
        expiresIn,
        isNewUser: result.isNewUser,
      });
    } catch (err) {
      if (err instanceof GoogleAuthError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Google Sign-In failed.',
      });
    }
  });

  async function handleStudentSignup(req: Request, res: Response) {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const course = typeof req.body?.course === 'string' ? req.body.course.trim() : '';
    const yearLevel = typeof req.body?.yearLevel === 'string' ? req.body.yearLevel.trim() : '';
    const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Enter your full name.' });
      return;
    }
    if (!email.endsWith('@dorsu.edu.ph')) {
      res.status(400).json({ error: 'Use your official @dorsu.edu.ph email.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    try {
      const created = await mutateDb((db) => {
        if (db.users.some((u) => u.email.toLowerCase() === email)) {
          const err = new Error('An account with this school email already exists.') as Error & { status?: number };
          err.status = 409;
          throw err;
        }
        if (studentId && db.users.some((u) => u.studentId === studentId)) {
          const err = new Error('That student ID is already registered.') as Error & { status?: number };
          err.status = 409;
          throw err;
        }

        const { salt, hash } = hashPasswordScrypt(password);
        const newUser = {
          id: nextId(db.users),
          name,
          email,
          passwordHash: `scrypt:${salt}:${hash}`,
          course,
          yearLevel,
          studentId: studentId || undefined,
          photo: null,
          isActive: true,
          createdAt: new Date().toISOString(),
        };
        db.users.push(newUser);
        return newUser;
      });

      const { token, expiresIn } = signSessionToken({
        sub: created.id,
        email: created.email,
        name: created.name,
        role: 'student',
      });

      res.status(201).json({
        user: toSafeUser(created),
        token,
        expiresIn,
      });
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ error: (err as Error).message });
    }
  }

  router.post('/auth/signup', handleStudentSignup);
  router.post('/users', handleStudentSignup);

  router.post('/auth/logout', (_req: Request, res: Response) => {
    res.status(204).end();
  });

  router.get('/auth/me', requireActiveStudent, (req: AuthenticatedRequest, res: Response) => {
    res.json(toSafeUser(req.studentUser!));
  });

  router.post('/auth/password', requireActiveStudent, async (req: AuthenticatedRequest, res: Response) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Valid current and new passwords are required.' });
      return;
    }

    try {
      await mutateDb((db) => {
        const user = db.users.find((u) => u.id === req.studentUser!.id);
        if (!user) {
          const err = new Error('Student account not found.') as Error & { status?: number };
          err.status = 404;
          throw err;
        }
        if (user.authProvider === 'google' && !user.passwordHash && !user.password) {
          const err = new Error(
            'This account uses Google Sign-In and does not have a password.',
          ) as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        if (!verifyStudentPassword(user, currentPassword)) {
          const err = new Error('Current password is incorrect.') as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        const { salt, hash } = hashPasswordScrypt(newPassword);
        user.passwordHash = `scrypt:${salt}:${hash}`;
        delete user.password;
      });
      res.status(204).end();
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // ---------------------------------------------------------------------------
  // Users
  // ---------------------------------------------------------------------------
  router.get('/users', async (req: Request, res: Response) => {
    const db = await readDb();
    const filtered = applyQueryFilters(
      db.users.map((u) => toSafeUser(u)),
      req.query,
    );
    res.json(filtered);
  });

  router.get('/users/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const db = await readDb();
    const user = db.users.find((u) => u.id === id);
    if (!user) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json(toSafeUser(user));
  });

  router.patch('/users/:id', requireActiveStudent, async (req: AuthenticatedRequest, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (req.studentUser!.id !== id) {
      res.status(403).json({ error: 'You can only edit your own profile.' });
      return;
    }

    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
    if (rawName !== undefined && (rawName.length < 2 || rawName.length > 100)) {
      res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
      return;
    }

    const rawCourse = typeof req.body?.course === 'string' ? req.body.course.trim() : undefined;
    if (rawCourse !== undefined && (!rawCourse || rawCourse.length > 50)) {
      res.status(400).json({ error: 'Choose a valid course.' });
      return;
    }

    const rawYearLevel =
      typeof req.body?.yearLevel === 'string' ? req.body.yearLevel.trim() : undefined;
    if (rawYearLevel !== undefined && (!rawYearLevel || rawYearLevel.length > 20)) {
      res.status(400).json({ error: 'Choose a valid year level.' });
      return;
    }

    const hasStudentId = req.body !== null && typeof req.body === 'object' && 'studentId' in req.body;
    const rawStudentId =
      hasStudentId && typeof req.body.studentId === 'string'
        ? req.body.studentId.trim()
        : hasStudentId && req.body.studentId === null
          ? ''
          : undefined;
    if (rawStudentId !== undefined && rawStudentId.length > 30) {
      res.status(400).json({ error: 'Student ID must be 30 characters or fewer.' });
      return;
    }

    const hasPhoto = req.body !== null && typeof req.body === 'object' && 'photo' in req.body;
    let nextPhoto: string | null | undefined;
    if (hasPhoto) {
      if (req.body.photo === null || req.body.photo === '') {
        nextPhoto = null;
      } else if (typeof req.body.photo === 'string') {
        const trimmedPhoto = req.body.photo.trim();
        const isSafeImageData = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(
          trimmedPhoto,
        );
        const isSafeHttpUrl = /^https?:\/\//i.test(trimmedPhoto);
        if (!isSafeImageData && !isSafeHttpUrl) {
          res.status(400).json({ error: 'Invalid profile photo format.' });
          return;
        }
        nextPhoto = trimmedPhoto;
      } else {
        res.status(400).json({ error: 'Invalid profile photo value.' });
        return;
      }
    }

    try {
      const updated = await mutateDb((db) => {
        const user = db.users.find((u) => u.id === id);
        if (!user) return null;

        if (
          rawStudentId &&
          db.users.some(
            (u) => u.id !== id && u.studentId && u.studentId.toLowerCase() === rawStudentId.toLowerCase(),
          )
        ) {
          const err = new Error('That student ID is already registered.') as Error & { status?: number };
          err.status = 409;
          throw err;
        }

        if (rawName !== undefined) user.name = rawName;
        if (rawCourse !== undefined) user.course = rawCourse;
        if (rawYearLevel !== undefined) user.yearLevel = rawYearLevel;
        if (hasStudentId) {
          user.studentId = rawStudentId || undefined;
        }
        if (hasPhoto) {
          user.photo = nextPhoto ?? null;
        }
        return toSafeUser(user);
      });

      if (!updated) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      res.json(updated);
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // ---------------------------------------------------------------------------
  // Categories
  // ---------------------------------------------------------------------------
  router.get('/categories', async (_req: Request, res: Response) => {
    const db = await readDb();
    res.json(db.categories);
  });

  // ---------------------------------------------------------------------------
  // Listings
  // ---------------------------------------------------------------------------
  router.get('/listings', async (req: Request, res: Response) => {
    const db = await readDb();
    res.json(applyQueryFilters(db.listings as unknown as Record<string, unknown>[], req.query));
  });

  router.get('/listings/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const db = await readDb();
    const listing = id ? db.listings.find((l) => l.id === id) : undefined;
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    res.json(listing);
  });

  router.post('/listings', async (req: AuthenticatedRequest, res: Response) => {
    const sellerId = req.studentUser?.id ?? Number(req.body?.sellerId);
    const dbSnapshot = await readDb();
    const seller = dbSnapshot.users.find((u) => u.id === sellerId);
    if (!seller || seller.isActive === false) {
      res.status(403).json({ error: 'Your account is deactivated or unauthorized.' });
      return;
    }

    const created = await mutateDb((db) => {
      const now = new Date().toISOString();
      const listing: ListingRecord = {
        id: nextId(db.listings),
        title: String(req.body?.title ?? '').trim(),
        description: String(req.body?.description ?? '').trim(),
        price: Number(req.body?.price ?? 0),
        category: String(req.body?.category ?? 'Others'),
        condition: String(req.body?.condition ?? 'Used'),
        status: 'available',
        image: req.body?.image ?? '',
        images: Array.isArray(req.body?.images) ? req.body.images : undefined,
        imageSources: Array.isArray(req.body?.imageSources) ? req.body.imageSources : undefined,
        imageType: req.body?.imageType ?? undefined,
        sellerId: seller.id,
        sellerName: String(req.body?.sellerName ?? seller.name),
        sellerCourse: String(req.body?.sellerCourse ?? seller.course),
        sellerYearLevel: String(req.body?.sellerYearLevel ?? seller.yearLevel),
        meetupSpot: String(req.body?.meetupSpot ?? 'Main Gate'),
        createdAt: req.body?.createdAt ?? now,
        updatedAt: now,
      };
      db.listings.push(listing);
      return listing;
    });
    res.status(201).json(created);
  });

  router.patch('/listings/:id', async (req: AuthenticatedRequest, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const updated = await mutateDb((db) => {
      const listing = db.listings.find((l) => l.id === id);
      if (!listing) return null;
      if (req.studentUser) {
        const isAllowedStatusSync =
          req.body &&
          Object.keys(req.body).every((k) => k === 'status' || k === 'soldAt' || k === 'updatedAt');
        if (listing.sellerId !== req.studentUser.id && !isAllowedStatusSync) {
          const err = new Error('You can only edit your own listing.') as Error & { status?: number };
          err.status = 403;
          throw err;
        }
      }
      const allowedFields = [
        'title',
        'description',
        'price',
        'category',
        'condition',
        'status',
        'meetupSpot',
        'image',
        'images',
        'imageSources',
        'imageType',
        'sellerName',
        'sellerCourse',
        'sellerYearLevel',
        'soldAt',
      ] as const;
      for (const field of allowedFields) {
        if (req.body && field in req.body) {
          (listing as unknown as Record<string, unknown>)[field] = req.body[field];
        }
      }
      listing.updatedAt = new Date().toISOString();
      return listing;
    }).catch((err: Error & { status?: number }) => {
      res.status(err.status ?? 500).json({ error: err.message });
      return 'HANDLED' as const;
    });

    if (updated === 'HANDLED') return;
    if (!updated) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    res.json(updated);
  });

  router.delete('/listings/:id', async (req: AuthenticatedRequest, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const deleted = await mutateDb((db) => {
      const idx = db.listings.findIndex((l) => l.id === id);
      if (idx === -1) return false;
      if (req.studentUser && db.listings[idx].sellerId !== req.studentUser.id) {
        const err = new Error('You can only delete your own listing.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      db.listings.splice(idx, 1);
      return true;
    }).catch((err: Error & { status?: number }) => {
      res.status(err.status ?? 500).json({ error: err.message });
      return 'HANDLED' as const;
    });

    if (deleted === 'HANDLED') return;
    if (!deleted) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // Reservations
  // ---------------------------------------------------------------------------
  router.get('/reservations', async (req: Request, res: Response) => {
    const db = await readDb();
    res.json(applyQueryFilters(db.reservations as unknown as Record<string, unknown>[], req.query));
  });

  router.get('/reservations/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const db = await readDb();
    const row = id ? db.reservations.find((r) => r.id === id) : undefined;
    if (!row) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }
    res.json(row);
  });

  router.post('/reservations', async (req: AuthenticatedRequest, res: Response) => {
    const buyerId = req.studentUser?.id ?? Number(req.body?.buyerId);
    const dbSnapshot = await readDb();
    const buyer = dbSnapshot.users.find((u) => u.id === buyerId);
    if (!buyer || buyer.isActive === false) {
      res.status(403).json({ error: 'Your account is deactivated or unauthorized.' });
      return;
    }

    const created = await mutateDb((db) => {
      const now = new Date().toISOString();
      const row = {
        ...req.body,
        id: nextId(db.reservations),
        createdAt: req.body?.createdAt ?? now,
        updatedAt: req.body?.updatedAt ?? now,
      };
      db.reservations.push(row);
      return row;
    });
    res.status(201).json(created);
  });

  router.patch('/reservations/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }
    const updated = await mutateDb((db) => {
      const row = db.reservations.find((r) => r.id === id);
      if (!row) return null;
      Object.assign(row, req.body, { id: row.id, updatedAt: new Date().toISOString() });
      return row;
    });
    if (!updated) {
      res.status(404).json({ error: 'Reservation not found.' });
      return;
    }
    res.json(updated);
  });

  // ---------------------------------------------------------------------------
  // Chats & Messages
  // ---------------------------------------------------------------------------
  router.get('/chats', async (req: Request, res: Response) => {
    const db = await readDb();
    res.json(applyQueryFilters(db.chats as unknown as Record<string, unknown>[], req.query));
  });

  router.get('/chats/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const db = await readDb();
    const row = id ? db.chats.find((c) => c.id === id) : undefined;
    if (!row) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    res.json(row);
  });

  router.post('/chats', async (req: Request, res: Response) => {
    const created = await mutateDb((db) => {
      const now = new Date().toISOString();
      const row = {
        ...req.body,
        id: nextId(db.chats),
        createdAt: req.body?.createdAt ?? now,
        updatedAt: req.body?.updatedAt ?? now,
      };
      db.chats.push(row);
      return row;
    });
    res.status(201).json(created);
  });

  router.patch('/chats/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const updated = id
      ? await mutateDb((db) => {
          const row = db.chats.find((c) => c.id === id);
          if (!row) return null;
          Object.assign(row, req.body, { id: row.id });
          return row;
        })
      : null;
    if (!updated) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    res.json(updated);
  });

  router.get('/chatMessages', async (req: Request, res: Response) => {
    const db = await readDb();
    res.json(applyQueryFilters(db.chatMessages as unknown as Record<string, unknown>[], req.query));
  });

  router.post('/chatMessages', async (req: Request, res: Response) => {
    const created = await mutateDb((db) => {
      const row = {
        ...req.body,
        id: nextId(db.chatMessages),
        createdAt: req.body?.createdAt ?? new Date().toISOString(),
      };
      db.chatMessages.push(row);
      return row;
    });
    res.status(201).json(created);
  });

  router.patch('/chatMessages/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const updated = id
      ? await mutateDb((db) => {
          const row = db.chatMessages.find((m) => m.id === id);
          if (!row) return null;
          Object.assign(row, req.body, { id: row.id });
          return row;
        })
      : null;
    if (!updated) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    res.json(updated);
  });

  // ---------------------------------------------------------------------------
  // Notifications
  // ---------------------------------------------------------------------------
  router.get('/notifications', async (req: Request, res: Response) => {
    const db = await readDb();
    res.json(applyQueryFilters(db.notifications as unknown as Record<string, unknown>[], req.query));
  });

  router.get('/notifications/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const db = await readDb();
    const row = id ? db.notifications.find((n) => n.id === id) : undefined;
    if (!row) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json(row);
  });

  router.post('/notifications', async (req: Request, res: Response) => {
    const created = await mutateDb((db) => {
      const row = {
        ...req.body,
        id: nextId(db.notifications),
        createdAt: req.body?.createdAt ?? new Date().toISOString(),
      };
      db.notifications.push(row);
      return row;
    });
    res.status(201).json(created);
  });

  router.patch('/notifications/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const updated = id
      ? await mutateDb((db) => {
          const row = db.notifications.find((n) => n.id === id);
          if (!row) return null;
          Object.assign(row, req.body, { id: row.id });
          return row;
        })
      : null;
    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json(updated);
  });

  // ---------------------------------------------------------------------------
  // Reviews
  // ---------------------------------------------------------------------------
  router.get('/reviews', async (req: Request, res: Response) => {
    const db = await readDb();
    res.json(applyQueryFilters(db.reviews as unknown as Record<string, unknown>[], req.query));
  });

  router.post('/reviews', async (req: Request, res: Response) => {
    const created = await mutateDb((db) => {
      const row = {
        ...req.body,
        id: nextId(db.reviews),
        createdAt: req.body?.createdAt ?? new Date().toISOString(),
      };
      db.reviews.push(row);
      return row;
    });
    res.status(201).json(created);
  });

  // ---------------------------------------------------------------------------
  // Student Reports Submission (for Admin Report Management)
  // ---------------------------------------------------------------------------
  router.post('/reports', requireActiveStudent, async (req: AuthenticatedRequest, res: Response) => {
    const targetType = req.body?.targetType === 'user' ? 'user' : req.body?.targetType === 'listing' ? 'listing' : null;
    const targetId = Number(req.body?.targetId);
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    if (!targetType || !Number.isInteger(targetId) || targetId <= 0) {
      res.status(400).json({ error: 'Select a valid product or user to report.' });
      return;
    }
    if (!reason || description.length < 5) {
      res.status(400).json({ error: 'Provide a report reason and description (minimum 5 characters).' });
      return;
    }

    try {
      const created = await mutateDb((db) => {
        if (!Array.isArray(db.reports)) db.reports = [];
        let targetTitle = '';
        let targetUserId: number | null = null;
        let targetUserName: string | null = null;

        if (targetType === 'listing') {
          const listing = db.listings.find((l) => l.id === targetId);
          if (!listing) {
            const err = new Error('Reported listing not found.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          targetTitle = listing.title;
          targetUserId = listing.sellerId;
          targetUserName = listing.sellerName;
        } else {
          const targetUser = db.users.find((u) => u.id === targetId);
          if (!targetUser) {
            const err = new Error('Reported student not found.') as Error & { status?: number };
            err.status = 404;
            throw err;
          }
          targetTitle = targetUser.name;
          targetUserId = targetUser.id;
          targetUserName = targetUser.name;
        }

        const now = new Date().toISOString();
        const report: ReportRecord = {
          id: nextId(db.reports),
          reporterId: req.studentUser!.id,
          reporterName: req.studentUser!.name,
          reporterEmail: req.studentUser!.email,
          targetType,
          targetId,
          targetTitle,
          targetUserId,
          targetUserName,
          reason: reason.slice(0, 120),
          description: description.slice(0, 1000),
          status: 'pending',
          adminNote: null,
          resolvedBy: null,
          resolvedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        db.reports.push(report);
        return report;
      });
      res.status(201).json(created);
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  return router;
}
