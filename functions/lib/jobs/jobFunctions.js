"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.jobsRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.jobsRouter = (0, express_1.Router)();
exports.jobsRouter.get('/', async (_req, res) => {
    try {
        const snap = await firebase_1.adminDb
            .collection('jobs')
            .where('status', '==', 'published')
            .limit(60)
            .get();
        res.json({ items: snap.docs.map((d) => d.data()) });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.jobsRouter.post('/', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const parsed = schemas_1.jobWriteSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid job data.');
        }
        const uid = req.auth.uid;
        const companySnap = await firebase_1.adminDb.collection('companies').doc(parsed.data.companyId).get();
        if (!companySnap.exists) {
            throw new errors_1.AppError(404, 'COMPANY_NOT_FOUND', 'Target company does not exist.');
        }
        const companyData = companySnap.data();
        const memberSnap = await firebase_1.adminDb
            .collection('companyMembers')
            .doc(`${parsed.data.companyId}_${uid}`)
            .get();
        const memberRole = memberSnap.exists ? memberSnap.data()?.role : null;
        const isAllowed = req.auth.isAdmin ||
            companyData.ownerUid === uid ||
            (memberSnap.exists &&
                memberSnap.data()?.status === 'active' &&
                ['OWNER', 'ADMIN', 'RECRUITER'].includes(memberRole));
        if (!isAllowed) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Not authorized to publish jobs for this company.');
        }
        const jobId = parsed.data.jobId || `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const jobRef = firebase_1.adminDb.collection('jobs').doc(jobId);
        const existing = await jobRef.get();
        if (!existing.exists) {
            await jobRef.set({
                ...parsed.data,
                jobId,
                ownerUid: companyData.ownerUid,
                companyName: companyData.name,
                viewsCount: 0,
                applicationsCount: 0,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        else {
            await jobRef.update({
                ...parsed.data,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        res.status(existing.exists ? 200 : 201).json({ jobId });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.jobsRouter.delete('/:jobId', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.jobId);
        if (!idCheck.success)
            throw new errors_1.AppError(400, 'INVALID_ID', 'Invalid job ID.');
        const jobRef = firebase_1.adminDb.collection('jobs').doc(idCheck.data);
        const snap = await jobRef.get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Job not found.');
        if (snap.data()?.ownerUid !== req.auth.uid && !req.auth.isAdmin) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Only company owner or admin can delete job.');
        }
        await jobRef.delete();
        res.json({ deleted: true });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=jobFunctions.js.map