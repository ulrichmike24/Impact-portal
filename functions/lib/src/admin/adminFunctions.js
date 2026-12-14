"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const zod_1 = require("zod");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const audit_1 = require("../utils/audit");
const errors_1 = require("../utils/errors");
exports.adminRouter = (0, express_1.Router)();
exports.adminRouter.use(authMiddleware_1.requireVerifiedAuth, authMiddleware_1.requireAdmin);
exports.adminRouter.get('/overview', async (_req, res) => {
    try {
        const [users, profiles, companies, jobs, verifs, reports] = await Promise.all([
            firebase_1.adminDb.collection('users').limit(100).get(),
            firebase_1.adminDb.collection('profiles').limit(100).get(),
            firebase_1.adminDb.collection('companies').limit(100).get(),
            firebase_1.adminDb.collection('jobs').limit(100).get(),
            firebase_1.adminDb.collection('verificationRequests').limit(100).get(),
            firebase_1.adminDb.collection('reports').limit(100).get(),
        ]);
        res.json({
            counts: {
                users: users.size,
                profiles: profiles.size,
                companies: companies.size,
                jobs: jobs.size,
                verificationRequests: verifs.size,
                reports: reports.size,
            },
        });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.adminRouter.post('/users/:uid/status', async (req, res) => {
    try {
        const uidCheck = schemas_1.idSchema.safeParse(req.params.uid);
        const bodyCheck = zod_1.z.object({ accountStatus: zod_1.z.enum(['active', 'suspended']) }).safeParse(req.body);
        if (!uidCheck.success || !bodyCheck.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', 'Invalid parameters.');
        }
        await firebase_1.adminDb.collection('users').doc(uidCheck.data).update({
            accountStatus: bodyCheck.data.accountStatus,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        await firebase_1.adminAuth.updateUser(uidCheck.data, {
            disabled: bodyCheck.data.accountStatus === 'suspended',
        });
        await (0, audit_1.writeAuditLog)({
            actorUid: req.auth.uid,
            action: bodyCheck.data.accountStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
            targetType: 'user',
            targetId: uidCheck.data,
            summary: `User account status set to ${bodyCheck.data.accountStatus}`,
        });
        res.json({ ok: true });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.adminRouter.post('/verifications/:requestId', async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.requestId);
        const bodyCheck = zod_1.z.object({ decision: zod_1.z.enum(['approved', 'rejected']) }).safeParse(req.body);
        if (!idCheck.success || !bodyCheck.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', 'Invalid verification decision.');
        }
        const reqRef = firebase_1.adminDb.collection('verificationRequests').doc(idCheck.data);
        const snap = await reqRef.get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Verification request not found.');
        const reqData = snap.data();
        await reqRef.update({
            status: bodyCheck.data.decision,
            reviewedBy: req.auth.uid,
            updatedAt: firestore_1.FieldValue.serverTimestamp(),
        });
        if (bodyCheck.data.decision === 'approved') {
            const targetCol = reqData.targetType === 'profile' ? 'profiles' : 'companies';
            await firebase_1.adminDb.collection(targetCol).doc(reqData.targetId).update({
                verified: true,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        await (0, audit_1.writeAuditLog)({
            actorUid: req.auth.uid,
            action: `VERIFICATION_${bodyCheck.data.decision.toUpperCase()}`,
            targetType: reqData.targetType,
            targetId: reqData.targetId,
            summary: `${reqData.targetName}: ${bodyCheck.data.decision}`,
        });
        res.json({ ok: true });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=adminFunctions.js.map