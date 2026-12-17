import express, { type Request, type Response } from 'express';
import {
  hashPasswordScrypt,
  requireAdmin,
  signSessionToken,
  timingSafeStringEqual,
  verifyPasswordScrypt,
  type AuthenticatedRequest,
} from './authUtils';
import {
  mutateDb,
  nextId,
  readDb,
  toSafeUser,
} from './dbStore';
import {
  getAdminAllowedEmails,
  getGoogleClientId,
  GoogleAuthError,
  isAllowedAdminEmail,
  verifyGoogleIdToken,
} from './googleAuth';

function getEnvAdminConfig(): { email: string; password: string } | null {
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  if (!envPassword) return null;
  const envEmail = (process.env.ADMIN_EMAIL?.trim() || 'admin@dorsu.edu.ph').toLowerCase();
  return { email: envEmail, password: envPassword };
}

function parseId(raw: string | string[]): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  const parsed = Number(val);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function isWithinDateRange(isoDate: string | undefined, from?: string, to?: string): boolean {
  if (!isoDate) return !from && !to;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return false;
  if (from) {
    const fromTs = new Date(`${from}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(fromTs) && ts < fromTs) return false;
  }
  if (to) {
    const toTs = new Date(`${to}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(toTs) && ts > toTs) return false;
  }
  return true;
}

export function createAdminApiRouter() {
  const router = express.Router();

  // ---------------------------------------------------------------------------
  // Admin Auth (Public endpoints for status / initial claim / login)
  // ---------------------------------------------------------------------------
  router.get('/auth/status', async (_req: Request, res: Response) => {
    const envAdmin = getEnvAdminConfig();
    const googleClientId = getGoogleClientId();
    const allowlist = getAdminAllowedEmails();
    const db = await readDb();
    const claimed = Boolean(db.adminCredential?.hash);

    res.json({
      configured: Boolean(envAdmin) || claimed || allowlist.size > 0,
      requiresSetup: !envAdmin && !claimed && allowlist.size === 0,
      envManaged: Boolean(envAdmin),
      adminEmail: null,
      googleEnabled: Boolean(googleClientId),
      googleClientId,
      allowlistConfigured: allowlist.size > 0,
    });
  });

  router.post('/auth/setup', async (req: Request, res: Response) => {
    if (getEnvAdminConfig()) {
      res.status(409).json({
        error: 'Administrator credentials are already managed by server configuration.',
      });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'UniSell Administrator';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Enter a valid administrator email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
      return;
    }

    try {
      const credential = await mutateDb((db) => {
        if (db.adminCredential?.hash) {
          const err = new Error('Administrator account has already been set up.') as Error & { status?: number };
          err.status = 409;
          throw err;
        }
        // Prevent claiming an ordinary student email as admin
        if (db.users.some((u) => u.email.toLowerCase() === email)) {
          const err = new Error(
            'Choose a dedicated administrator email address, not an ordinary student account.',
          ) as Error & { status?: number };
          err.status = 400;
          throw err;
        }
        const { salt, hash } = hashPasswordScrypt(password);
        const record = {
          email,
          name: name || 'UniSell Administrator',
          salt,
          hash,
          createdAt: new Date().toISOString(),
        };
        db.adminCredential = record;
        return record;
      });

      const { token, expiresIn } = signSessionToken({
        sub: 'admin',
        email: credential.email,
        name: credential.name,
        role: 'admin',
      });

      res.status(201).json({
        admin: { email: credential.email, name: credential.name, role: 'admin' },
        token,
        expiresIn,
      });
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Administrator email and password are required.' });
      return;
    }

    const envAdmin = getEnvAdminConfig();
    if (envAdmin) {
      const emailMatches = timingSafeStringEqual(email, envAdmin.email);
      const passwordMatches = timingSafeStringEqual(password, envAdmin.password);
      if (!emailMatches || !passwordMatches) {
        res.status(401).json({ error: 'Invalid administrator credentials.' });
        return;
      }
      const { token, expiresIn } = signSessionToken({
        sub: 'admin',
        email: envAdmin.email,
        name: 'UniSell Administrator',
        role: 'admin',
      });
      res.json({
        admin: { email: envAdmin.email, name: 'UniSell Administrator', role: 'admin' },
        token,
        expiresIn,
      });
      return;
    }

    const db = await readDb();
    const cred = db.adminCredential;
    if (!cred?.hash) {
      res.status(403).json({ error: 'Administrator account has not been initialized yet.' });
      return;
    }

    // Explicitly block ordinary student accounts from admin login
    const isStudentAccount = db.users.some((u) => u.email.toLowerCase() === email);
    if (isStudentAccount && email !== cred.email.toLowerCase()) {
      res.status(403).json({
        error: 'Ordinary student accounts cannot access administrator privileges.',
      });
      return;
    }

    const emailMatches = timingSafeStringEqual(email, cred.email.toLowerCase());
    const passwordMatches = verifyPasswordScrypt(password, cred.salt, cred.hash);
    if (!emailMatches || !passwordMatches) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    const { token, expiresIn } = signSessionToken({
      sub: 'admin',
      email: cred.email,
      name: cred.name || 'UniSell Administrator',
      role: 'admin',
    });

    res.json({
      admin: { email: cred.email, name: cred.name || 'UniSell Administrator', role: 'admin' },
      token,
      expiresIn,
    });
  });

  router.post('/auth/google', async (req: Request, res: Response) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
    try {
      const verified = await verifyGoogleIdToken(idToken);
      const allowlist = getAdminAllowedEmails();
      if (allowlist.size === 0) {
        res.status(403).json({
          error:
            'Administrator Google Sign-In is not enabled until ADMIN_ALLOWED_EMAILS is configured on the server.',
        });
        return;
      }

      if (!isAllowedAdminEmail(verified.email)) {
        res.status(403).json({
          error:
            'Access denied. Your Google account is not on the authorized administrator allowlist.',
        });
        return;
      }

      const { token, expiresIn } = signSessionToken({
        sub: 'admin',
        email: verified.email,
        name: verified.name || 'UniSell Administrator',
        role: 'admin',
      });

      res.json({
        admin: {
          email: verified.email,
          name: verified.name || 'UniSell Administrator',
          role: 'admin',
        },
        token,
        expiresIn,
      });
    } catch (err) {
      if (err instanceof GoogleAuthError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Administrator Google Sign-In failed.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // All routes below require verified Admin role on the server
  // ---------------------------------------------------------------------------
  router.use(requireAdmin);

  router.get('/auth/me', (req: AuthenticatedRequest, res: Response) => {
    res.json({
      email: req.auth!.email,
      name: req.auth!.name,
      role: 'admin',
    });
  });

  router.post('/auth/logout', (_req: Request, res: Response) => {
    res.status(204).end();
  });

  // ---------------------------------------------------------------------------
  // 2. Admin Overview (Real-time stats from existing db.json)
  // ---------------------------------------------------------------------------
  router.get('/overview', async (_req: Request, res: Response) => {
    const db = await readDb();
    const reports = db.reports ?? [];

    const totalStudents = db.users.length;
    const activeStudents = db.users.filter((u) => u.isActive !== false).length;
    const deactivatedStudents = totalStudents - activeStudents;

    const totalListings = db.listings.length;
    const availableListings = db.listings.filter((l) => l.status === 'available').length;
    const reservedListings = db.listings.filter((l) => l.status === 'reserved').length;
    const activeListings = availableListings + reservedListings;
    const soldListings = db.listings.filter((l) => l.status === 'sold').length;

    const totalReservations = db.reservations.length;
    const pendingReservations = db.reservations.filter((r) => r.status === 'pending').length;
    const acceptedReservations = db.reservations.filter((r) => r.status === 'accepted').length;
    const completedReservations = db.reservations.filter((r) => r.status === 'completed').length;

    const totalReports = reports.length;
    const pendingReports = reports.filter((r) => r.status === 'pending').length;
    const resolvedReports = reports.filter((r) => r.status === 'resolved').length;
    const dismissedReports = reports.filter((r) => r.status === 'dismissed').length;

    const recentListings = [...db.listings]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);

    const recentReports = [...reports]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);

    res.json({
      stats: {
        totalStudents,
        activeStudents,
        deactivatedStudents,
        totalListings,
        activeListings,
        availableListings,
        reservedListings,
        soldListings,
        totalReservations,
        pendingReservations,
        acceptedReservations,
        completedReservations,
        totalReports,
        pendingReports,
        resolvedReports,
        dismissedReports,
        totalMessages: db.chatMessages.length,
        totalReviews: db.reviews.length,
      },
      recentListings,
      recentReports,
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Student Management
  // ---------------------------------------------------------------------------
  router.get('/students', async (_req: Request, res: Response) => {
    const db = await readDb();
    const reports = db.reports ?? [];

    const students = db.users.map((u) => {
      const userListings = db.listings.filter((l) => l.sellerId === u.id);
      const activeListings = userListings.filter((l) => l.status !== 'sold').length;
      const soldListings = userListings.filter((l) => l.status === 'sold').length;
      const buyerReservations = db.reservations.filter((r) => r.buyerId === u.id).length;
      const sellerReservations = db.reservations.filter((r) => r.sellerId === u.id).length;
      const receivedReviews = db.reviews.filter((rev) => rev.revieweeId === u.id);
      const avgRating =
        receivedReviews.length > 0
          ? Number(
              (
                receivedReviews.reduce((acc, r) => acc + r.rating, 0) / receivedReviews.length
              ).toFixed(2),
            )
          : null;
      const reportsAgainst = reports.filter(
        (rep) => rep.targetUserId === u.id && rep.status === 'pending',
      ).length;

      return {
        ...toSafeUser(u),
        deactivatedAt: u.deactivatedAt ?? null,
        deactivatedReason: u.deactivatedReason ?? null,
        listingsCount: userListings.length,
        activeListingsCount: activeListings,
        soldListingsCount: soldListings,
        reservationsCount: buyerReservations + sellerReservations,
        reviewsCount: receivedReviews.length,
        averageRating: avgRating,
        pendingReportsCount: reportsAgainst,
      };
    });

    res.json(students);
  });

  router.get('/students/:id', async (req: Request, res: Response) => {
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

    const listings = db.listings
      .filter((l) => l.sellerId === id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const reservations = db.reservations
      .filter((r) => r.buyerId === id || r.sellerId === id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const reviews = db.reviews.filter((r) => r.revieweeId === id);
    const reports = (db.reports ?? []).filter(
      (rep) => rep.targetUserId === id || rep.reporterId === id,
    );

    res.json({
      student: {
        ...toSafeUser(user),
        deactivatedAt: user.deactivatedAt ?? null,
        deactivatedReason: user.deactivatedReason ?? null,
      },
      listings,
      reservations,
      reviews,
      reports,
    });
  });

  router.patch('/students/:id/status', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    if (typeof req.body?.isActive !== 'boolean') {
      res.status(400).json({ error: 'isActive boolean is required.' });
      return;
    }
    const nextActive = req.body.isActive;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    const updated = await mutateDb((db) => {
      const user = db.users.find((u) => u.id === id);
      if (!user) return null;
      user.isActive = nextActive;
      if (!nextActive) {
        user.deactivatedAt = new Date().toISOString();
        user.deactivatedReason = reason || 'Deactivated by marketplace administrator.';
      } else {
        user.deactivatedAt = null;
        user.deactivatedReason = null;
      }

      db.notifications.push({
        id: nextId(db.notifications),
        userId: user.id,
        title: nextActive ? 'Account reactivated' : 'Account deactivated',
        detail: nextActive
          ? 'Your UniSell student account has been reactivated by an administrator.'
          : `Your UniSell account was deactivated.${reason ? ` Reason: ${reason}` : ''}`,
        tone: nextActive ? 'teal' : 'amber',
        target: 'profile',
        isRead: false,
        createdAt: new Date().toISOString(),
      });

      return toSafeUser(user);
    });

    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json(updated);
  });

  // ---------------------------------------------------------------------------
  // 4. Product Management
  // ---------------------------------------------------------------------------
  router.get('/listings', async (_req: Request, res: Response) => {
    const db = await readDb();
    const reports = db.reports ?? [];
    const userMap = new Map(db.users.map((u) => [u.id, u]));

    const enriched = [...db.listings]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((listing) => {
        const seller = userMap.get(listing.sellerId);
        const reservationCount = db.reservations.filter((r) => r.listingId === listing.id).length;
        const pendingReports = reports.filter(
          (rep) => rep.targetType === 'listing' && rep.targetId === listing.id && rep.status === 'pending',
        ).length;
        return {
          ...listing,
          sellerEmail: seller?.email ?? null,
          sellerActive: seller ? seller.isActive !== false : true,
          reservationCount,
          pendingReportsCount: pendingReports,
        };
      });

    res.json(enriched);
  });

  router.get('/listings/:id', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const db = await readDb();
    const listing = db.listings.find((l) => l.id === id);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const seller = db.users.find((u) => u.id === listing.sellerId);
    const reservations = db.reservations.filter((r) => r.listingId === id);
    const reports = (db.reports ?? []).filter(
      (rep) => rep.targetType === 'listing' && rep.targetId === id,
    );
    res.json({
      listing,
      seller: seller ? toSafeUser(seller) : null,
      reservations,
      reports,
    });
  });

  router.patch('/listings/:id/status', async (req: Request, res: Response) => {
    const id = parseId(req.params.id);
    const status = req.body?.status;
    if (!id) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    if (status !== 'available' && status !== 'reserved' && status !== 'sold') {
      res.status(400).json({ error: 'Invalid listing status.' });
      return;
    }

    const updated = await mutateDb((db) => {
      const listing = db.listings.find((l) => l.id === id);
      if (!listing) return null;
      listing.status = status;
      if (status === 'sold' && !listing.soldAt) {
        listing.soldAt = new Date().toISOString();
      } else if (status !== 'sold') {
        delete listing.soldAt;
      }
      listing.updatedAt = new Date().toISOString();
      return listing;
    });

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
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    const removed = await mutateDb((db) => {
      const idx = db.listings.findIndex((l) => l.id === id);
      if (idx === -1) return null;
      const listing = db.listings[idx];
      db.listings.splice(idx, 1);

      const now = new Date().toISOString();
      // Cancel pending/accepted reservations for the removed listing so buyer feeds stay consistent
      for (const r of db.reservations) {
        if (r.listingId === id && (r.status === 'pending' || r.status === 'accepted')) {
          r.status = 'cancelled';
          r.updatedAt = now;
        }
      }

      // Notify seller
      db.notifications.push({
        id: nextId(db.notifications),
        userId: listing.sellerId,
        title: 'Listing removed by admin',
        detail: `Your listing "${listing.title}" was removed by an administrator.${reason ? ` Reason: ${reason}` : ''}`,
        tone: 'amber',
        target: 'shop',
        listingId: null,
        isRead: false,
        createdAt: now,
      });

      // Mark any pending reports on this listing as resolved if requested or add note
      if (Array.isArray(db.reports)) {
        for (const rep of db.reports) {
          if (rep.targetType === 'listing' && rep.targetId === id && rep.status === 'pending') {
            rep.status = 'resolved';
            rep.adminNote = reason
              ? `Listing removed by administrator (${reason}).`
              : 'Listing removed by administrator.';
            rep.resolvedBy = req.auth!.email;
            rep.resolvedAt = now;
            rep.updatedAt = now;
          }
        }
      }

      return listing;
    });

    if (!removed) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    res.json({ removed: true, id: removed.id, title: removed.title });
  });

  // ---------------------------------------------------------------------------
  // 5. Report Management
  // ---------------------------------------------------------------------------
  router.get('/reports', async (req: Request, res: Response) => {
    const db = await readDb();
    const reports = db.reports ?? [];
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const typeFilter = typeof req.query.targetType === 'string' ? req.query.targetType : 'all';

    const filtered = [...reports]
      .filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter))
      .filter((r) => (typeFilter === 'all' ? true : r.targetType === typeFilter))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => {
        const liveListing =
          r.targetType === 'listing' ? db.listings.find((l) => l.id === r.targetId) ?? null : null;
        const liveTargetUser =
          r.targetUserId !== null ? db.users.find((u) => u.id === r.targetUserId) ?? null : null;
        return {
          ...r,
          listingExists: Boolean(liveListing),
          listingStatus: liveListing?.status ?? null,
          targetUserActive: liveTargetUser ? liveTargetUser.isActive !== false : null,
        };
      });

    res.json(filtered);
  });

  router.patch('/reports/:id', async (req: AuthenticatedRequest, res: Response) => {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'resolved' && status !== 'dismissed' && status !== 'pending') {
      res.status(400).json({ error: 'Status must be resolved, dismissed, or pending.' });
      return;
    }
    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim() : null;

    const updated = await mutateDb((db) => {
      if (!Array.isArray(db.reports)) db.reports = [];
      const report = db.reports.find((r) => r.id === id);
      if (!report) return null;
      const now = new Date().toISOString();
      report.status = status;
      report.adminNote = adminNote;
      report.resolvedBy = status === 'pending' ? null : req.auth!.email;
      report.resolvedAt = status === 'pending' ? null : now;
      report.updatedAt = now;
      return report;
    });

    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json(updated);
  });

  // ---------------------------------------------------------------------------
  // 6. Admin Reports and Analytics (Date-filtered actual marketplace statistics)
  // ---------------------------------------------------------------------------
  router.get('/analytics', async (req: Request, res: Response) => {
    const from = typeof req.query.from === 'string' && req.query.from.trim() ? req.query.from.trim() : undefined;
    const to = typeof req.query.to === 'string' && req.query.to.trim() ? req.query.to.trim() : undefined;

    const db = await readDb();
    const reports = db.reports ?? [];

    const filteredListings = db.listings.filter((l) => isWithinDateRange(l.createdAt, from, to));
    const filteredReservations = db.reservations.filter((r) => isWithinDateRange(r.createdAt, from, to));
    const filteredReports = reports.filter((r) => isWithinDateRange(r.createdAt, from, to));

    // Monthly activity aggregation
    const monthlyMap = new Map<
      string,
      {
        month: string;
        listingsCreated: number;
        listingsSold: number;
        reservationsCount: number;
        reportsCount: number;
        soldVolume: number;
      }
    >();

    const ensureMonth = (isoDate: string) => {
      const d = new Date(isoDate);
      if (Number.isNaN(d.getTime())) return null;
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      if (!monthlyMap.has(key)) {
        monthlyMap.set(key, {
          month: key,
          listingsCreated: 0,
          listingsSold: 0,
          reservationsCount: 0,
          reportsCount: 0,
          soldVolume: 0,
        });
      }
      return monthlyMap.get(key)!;
    };

    for (const listing of filteredListings) {
      const bucket = ensureMonth(listing.createdAt);
      if (bucket) {
        bucket.listingsCreated += 1;
        if (listing.status === 'sold') {
          bucket.listingsSold += 1;
          bucket.soldVolume += Number(listing.price || 0);
        }
      }
    }

    for (const reservation of filteredReservations) {
      const bucket = ensureMonth(reservation.createdAt);
      if (bucket) {
        bucket.reservationsCount += 1;
      }
    }

    for (const report of filteredReports) {
      const bucket = ensureMonth(report.createdAt);
      if (bucket) {
        bucket.reportsCount += 1;
      }
    }

    const monthlyActivity = Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month),
    );

    // Product category statistics
    const categoryNames = Array.from(
      new Set([
        ...db.categories.map((c) => c.name),
        ...filteredListings.map((l) => l.category),
      ]),
    );

    const categoryStats = categoryNames.map((catName) => {
      const items = filteredListings.filter((l) => l.category === catName);
      const total = items.length;
      const available = items.filter((l) => l.status === 'available').length;
      const reserved = items.filter((l) => l.status === 'reserved').length;
      const sold = items.filter((l) => l.status === 'sold').length;
      const totalValue = items.reduce((sum, l) => sum + Number(l.price || 0), 0);
      const soldValue = items
        .filter((l) => l.status === 'sold')
        .reduce((sum, l) => sum + Number(l.price || 0), 0);
      const avgPrice = total > 0 ? Math.round(totalValue / total) : 0;
      const sharePercent =
        filteredListings.length > 0
          ? Number(((total / filteredListings.length) * 100).toFixed(1))
          : 0;
      return {
        category: catName,
        total,
        available,
        reserved,
        sold,
        totalValue,
        soldValue,
        avgPrice,
        sharePercent,
      };
    });

    // Meetup spot breakdown
    const meetupMap = new Map<string, number>();
    for (const listing of filteredListings) {
      const spot = listing.meetupSpot || 'Unspecified';
      meetupMap.set(spot, (meetupMap.get(spot) ?? 0) + 1);
    }
    const meetupSpots = Array.from(meetupMap.entries())
      .map(([spot, count]) => ({ spot, count }))
      .sort((a, b) => b.count - a.count);

    // Top sellers
    const sellerStats = db.users
      .map((u) => {
        const items = filteredListings.filter((l) => l.sellerId === u.id);
        const soldItems = items.filter((l) => l.status === 'sold');
        const reviews = db.reviews.filter((r) => r.revieweeId === u.id);
        const avgRating =
          reviews.length > 0
            ? Number((reviews.reduce((a, r) => a + r.rating, 0) / reviews.length).toFixed(2))
            : null;
        return {
          id: u.id,
          name: u.name,
          course: u.course,
          yearLevel: u.yearLevel,
          isActive: u.isActive !== false,
          listingsCount: items.length,
          soldCount: soldItems.length,
          soldVolume: soldItems.reduce((sum, l) => sum + Number(l.price || 0), 0),
          averageRating: avgRating,
        };
      })
      .sort((a, b) => b.listingsCount - a.listingsCount || b.soldCount - a.soldCount);

    const totalListedValue = filteredListings.reduce((sum, l) => sum + Number(l.price || 0), 0);
    const totalSoldValue = filteredListings
      .filter((l) => l.status === 'sold')
      .reduce((sum, l) => sum + Number(l.price || 0), 0);

    res.json({
      dateRange: { from: from ?? null, to: to ?? null },
      generatedAt: new Date().toISOString(),
      summary: {
        totalStudents: db.users.length,
        activeStudents: db.users.filter((u) => u.isActive !== false).length,
        listingsCount: filteredListings.length,
        availableListings: filteredListings.filter((l) => l.status === 'available').length,
        reservedListings: filteredListings.filter((l) => l.status === 'reserved').length,
        soldListings: filteredListings.filter((l) => l.status === 'sold').length,
        reservationsCount: filteredReservations.length,
        completedReservations: filteredReservations.filter((r) => r.status === 'completed').length,
        reportsCount: filteredReports.length,
        pendingReports: filteredReports.filter((r) => r.status === 'pending').length,
        totalListedValue,
        totalSoldValue,
      },
      monthlyActivity,
      categoryStats,
      meetupSpots,
      sellerStats,
    });
  });

  return router;
}
