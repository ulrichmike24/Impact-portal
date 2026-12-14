"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.companiesRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.companiesRouter = (0, express_1.Router)();
exports.companiesRouter.get('/', async (_req, res) => {
    try {
        const snap = await firebase_1.adminDb
            .collection('companies')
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
exports.companiesRouter.post('/', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const parsed = schemas_1.companyWriteSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid company data.');
        }
        const uid = req.auth.uid;
        const companyId = parsed.data.companyId || `comp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const ref = firebase_1.adminDb.collection('companies').doc(companyId);
        const existing = await ref.get();
        if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth.isAdmin) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Only company owner or admin can update.');
        }
        const slug = parsed.data.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 100);
        if (!existing.exists) {
            await ref.set({
                ...parsed.data,
                companyId,
                ownerUid: uid,
                slug: slug || companyId,
                verified: false,
                viewsCount: 0,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            await firebase_1.adminDb.collection('companyMembers').doc(`${companyId}_${uid}`).set({
                membershipId: `${companyId}_${uid}`,
                companyId,
                companyOwnerUid: uid,
                uid,
                role: 'OWNER',
                status: 'active',
                email: req.auth.email || '',
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        else {
            await ref.update({
                ...parsed.data,
                slug: slug || existing.data()?.slug || companyId,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        res.status(existing.exists ? 200 : 201).json({ companyId });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.companiesRouter.get('/:companyId', async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.companyId);
        if (!idCheck.success)
            throw new errors_1.AppError(400, 'INVALID_ID', 'Invalid company ID.');
        const snap = await firebase_1.adminDb.collection('companies').doc(idCheck.data).get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Company not found.');
        const data = snap.data();
        if (data.visibility !== 'public' || data.status !== 'published') {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Company is private.');
        }
        res.json({ company: data });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=companyFunctions.js.map