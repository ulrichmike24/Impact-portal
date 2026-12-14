"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rateLimit = rateLimit;
exports.requireVerifiedAuth = requireVerifiedAuth;
exports.requireAdmin = requireAdmin;
const firebase_1 = require("../config/firebase");
const errors_1 = require("../utils/errors");
const rateBuckets = new Map();
function rateLimit(maxRequests = 90, windowMs = 60_000) {
    return (req, res, next) => {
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
async function requireVerifiedAuth(req, res, next) {
    try {
        const header = req.headers.authorization || '';
        if (!header.startsWith('Bearer ')) {
            throw new errors_1.AppError(401, 'UNAUTHORIZED', 'Missing Bearer token.');
        }
        const idToken = header.slice(7).trim();
        const decoded = await firebase_1.adminAuth.verifyIdToken(idToken, true);
        if (!decoded.email_verified) {
            throw new errors_1.AppError(403, 'EMAIL_NOT_VERIFIED', 'Verified email is required.');
        }
        const userSnap = await firebase_1.adminDb.collection('users').doc(decoded.uid).get();
        if (userSnap.exists && userSnap.data()?.accountStatus === 'suspended') {
            throw new errors_1.AppError(403, 'ACCOUNT_SUSPENDED', 'Account is suspended.');
        }
        const claimRole = typeof decoded.role === 'string' ? decoded.role : 'APPLICANT';
        const adminSnap = await firebase_1.adminDb.collection('admins').doc(decoded.uid).get();
        const isAdmin = decoded.email === firebase_1.BOOTSTRAP_ADMIN_EMAIL ||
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
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
}
function requireAdmin(req, res, next) {
    if (!req.auth?.isAdmin) {
        res.status(403).json({ error: 'FORBIDDEN', message: 'Super Admin privileges required.' });
        return;
    }
    next();
}
//# sourceMappingURL=authMiddleware.js.map