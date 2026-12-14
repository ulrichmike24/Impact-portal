"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.servicesRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.servicesRouter = (0, express_1.Router)();
exports.servicesRouter.get('/', async (_req, res) => {
    try {
        const snap = await firebase_1.adminDb
            .collection('services')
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
exports.servicesRouter.post('/', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const parsed = schemas_1.serviceWriteSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid service data.');
        }
        const uid = req.auth.uid;
        const serviceId = parsed.data.serviceId || `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const ref = firebase_1.adminDb.collection('services').doc(serviceId);
        const existing = await ref.get();
        if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth.isAdmin) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Ownership required.');
        }
        if (!existing.exists) {
            await ref.set({
                ...parsed.data,
                serviceId,
                ownerUid: uid,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        else {
            await ref.update({
                ...parsed.data,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        res.status(existing.exists ? 200 : 201).json({ serviceId });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.servicesRouter.delete('/:serviceId', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.serviceId);
        if (!idCheck.success)
            throw new errors_1.AppError(400, 'INVALID_ID', 'Invalid service ID.');
        const ref = firebase_1.adminDb.collection('services').doc(idCheck.data);
        const snap = await ref.get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Service not found.');
        if (snap.data()?.ownerUid !== req.auth.uid && !req.auth.isAdmin) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Ownership required.');
        }
        await ref.delete();
        res.json({ deleted: true });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=serviceFunctions.js.map