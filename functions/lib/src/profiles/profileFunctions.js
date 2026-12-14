"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.profilesRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.profilesRouter = (0, express_1.Router)();
exports.profilesRouter.get('/', async (_req, res) => {
    try {
        const snap = await firebase_1.adminDb
            .collection('profiles')
            .where('visibility', '==', 'public')
            .where('status', '==', 'published')
            .limit(50)
            .get();
        res.json({ items: snap.docs.map((d) => d.data()) });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.profilesRouter.get('/:profileId', async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.profileId);
        if (!idCheck.success)
            throw new errors_1.AppError(400, 'INVALID_ID', 'Invalid profile ID.');
        const snap = await firebase_1.adminDb.collection('profiles').doc(idCheck.data).get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Profile not found.');
        const data = snap.data();
        if (data.visibility !== 'public' || data.status !== 'published') {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Profile is private.');
        }
        res.json({ profile: data });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.profilesRouter.post('/', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const parsed = schemas_1.profileWriteSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid profile data.');
        }
        const uid = req.auth.uid;
        const profileId = parsed.data.profileId || `prof_${uid}`;
        const ref = firebase_1.adminDb.collection('profiles').doc(profileId);
        const existing = await ref.get();
        if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth.isAdmin) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Not owner of this profile.');
        }
        const slug = parsed.data.displayName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 100);
        if (!existing.exists) {
            await ref.set({
                ...parsed.data,
                profileId,
                ownerUid: uid,
                slug: slug || profileId,
                verified: false,
                completionScore: 55,
                viewsCount: 0,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        else {
            await ref.update({
                ...parsed.data,
                slug: slug || existing.data()?.slug || profileId,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        res.status(existing.exists ? 200 : 201).json({ profileId });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=profileFunctions.js.map