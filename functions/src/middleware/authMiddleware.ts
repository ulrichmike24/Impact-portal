import type { Request, Response, NextFunction } from 'express';
import { adminAuth, adminDb, BOOTSTRAP_ADMIN_EMAIL } from '../config/firebase';
import { AppError, handleHttpError } from '../utils/errors';

export interface AuthenticatedRequest extends Request {
  auth?: {
    uid: string;
    email?: string;
    emailVerified: boolean;
    role: string;
    isAdmin: boolean;
  };
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests = 90, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

export async function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing Bearer token.');
    }
    const idToken = header.slice(7).trim();
    const decoded = await adminAuth.verifyIdToken(idToken, true);

    if (!decoded.email_verified) {
      throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verified email is required.');
    }

    const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
    if (userSnap.exists && userSnap.data()?.accountStatus === 'suspended') {
      throw new AppError(403, 'ACCOUNT_SUSPENDED', 'Account is suspended.');
    }

    const claimRole = typeof decoded.role === 'string' ? decoded.role : 'APPLICANT';
    const adminSnap = await adminDb.collection('admins').doc(decoded.uid).get();
    const isAdmin =
      decoded.email === BOOTSTRAP_ADMIN_EMAIL ||
      claimRole === 'ADMIN' ||
      claimRole === 'SUPER_ADMIN' ||
      adminSnap.exists;

    req.auth = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: true,
      role: isAdmin ? 'SUPER_ADMIN' : claimRole,
      isAdmin,
    };
    next();
  } catch (err) {
    handleHttpError(res, err);
  }
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.auth?.isAdmin) {
    res.status(403).json({ error: 'FORBIDDEN', message: 'Super Admin privileges required.' });
    return;
  }
  next();
}
