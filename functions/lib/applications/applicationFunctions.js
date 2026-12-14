"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applicationsRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.applicationsRouter = (0, express_1.Router)();
exports.applicationsRouter.post('/', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const parsed = schemas_1.applicationCreateSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid application.');
        }
        const uid = req.auth.uid;
        const { jobId, profileId, coverLetter, cvUrl } = parsed.data;
        const jobSnap = await firebase_1.adminDb.collection('jobs').doc(jobId).get();
        if (!jobSnap.exists || jobSnap.data()?.status !== 'published') {
            throw new errors_1.AppError(404, 'JOB_NOT_OPEN', 'Job listing is not open for applications.');
        }
        const jobData = jobSnap.data();
        const profileSnap = await firebase_1.adminDb.collection('profiles').doc(profileId).get();
        if (!profileSnap.exists || profileSnap.data()?.ownerUid !== uid) {
            throw new errors_1.AppError(403, 'INVALID_PROFILE', 'Applicant must own the submitted profile.');
        }
        const applicationId = `${jobId}_${uid}`;
        const appRef = firebase_1.adminDb.collection('applications').doc(applicationId);
        const dup = await appRef.get();
        if (dup.exists) {
            throw new errors_1.AppError(409, 'DUPLICATE_APPLICATION', 'You have already applied to this job.');
        }
        await firebase_1.adminDb.runTransaction(async (tx) => {
            tx.set(appRef, {
                applicationId,
                jobId,
                companyId: jobData.companyId,
                companyOwnerUid: jobData.ownerUid,
                applicantUid: uid,
                profileId,
                applicantName: profileSnap.data().displayName,
                jobTitle: jobData.title,
                companyName: jobData.companyName,
                coverLetter,
                cvUrl: cvUrl || '',
                status: 'received',
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            tx.update(jobSnap.ref, {
                applicationsCount: firestore_1.FieldValue.increment(1),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        });
        res.status(201).json({ applicationId });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.applicationsRouter.patch('/:applicationId/status', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.applicationId);
        if (!idCheck.success)
            throw new errors_1.AppError(400, 'INVALID_ID', 'Invalid application ID.');
        const bodyCheck = schemas_1.applicationStatusSchema.safeParse(req.body);
        if (!bodyCheck.success)
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', 'Invalid status.');
        const uid = req.auth.uid;
        const appRef = firebase_1.adminDb.collection('applications').doc(idCheck.data);
        const snap = await appRef.get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Application not found.');
        const data = snap.data();
        if (['accepted', 'rejected', 'withdrawn'].includes(data.status)) {
            throw new errors_1.AppError(409, 'IMMUTABLE_STATE', 'Finalized applications cannot be modified.');
        }
        const nextStatus = bodyCheck.data.status;
        if (nextStatus === 'withdrawn') {
            if (data.applicantUid !== uid && !req.auth.isAdmin) {
                throw new errors_1.AppError(403, 'FORBIDDEN', 'Only applicant can withdraw.');
            }
        }
        else if (data.companyOwnerUid !== uid && !req.auth.isAdmin) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Only authorized company reviewer can update status.');
        }
        await appRef.update({
            status: nextStatus,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        res.json({ ok: true, status: nextStatus });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=applicationFunctions.js.map