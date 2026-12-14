"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRouter = void 0;
const express_1 = require("express");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.authRouter = (0, express_1.Router)();
exports.authRouter.get('/me', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const uid = req.auth.uid;
        const snap = await firebase_1.adminDb.collection('users').doc(uid).get();
        res.json({
            uid,
            email: req.auth.email,
            isAdmin: req.auth.isAdmin,
            role: req.auth.role,
            account: snap.exists ? snap.data() : null,
        });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.authRouter.post('/onboarding', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const uid = req.auth.uid;
        const parsed = schemas_1.onboardingUpdateSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new errors_1.AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid input.');
        }
        const userRef = firebase_1.adminDb.collection('users').doc(uid);
        const snap = await userRef.get();
        if (!snap.exists) {
            await userRef.set({
                uid,
                firstName: parsed.data.firstName || 'Membre',
                lastName: parsed.data.lastName || 'AlliancePro',
                email: req.auth.email || '',
                phone: parsed.data.phone || '',
                preferredLanguage: parsed.data.preferredLanguage || 'fr',
                accountStatus: 'active',
                profileTypes: parsed.data.profileTypes || ['professional'],
                onboardingStep: parsed.data.onboardingStep || 1,
                onboardingCompleted: parsed.data.onboardingCompleted || false,
                termsAccepted: true,
                createdAt: firestore_1.FieldValue.serverTimestamp(),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        else {
            await userRef.update({
                ...parsed.data,
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
        }
        // Sync Firebase Custom Claims based on profileTypes (never trusting client claim escalation)
        const types = parsed.data.profileTypes || snap.data()?.profileTypes || ['professional'];
        const claimRole = req.auth.email === firebase_1.BOOTSTRAP_ADMIN_EMAIL
            ? 'SUPER_ADMIN'
            : types.includes('company')
                ? 'COMPANY'
                : types.includes('entrepreneur')
                    ? 'ENTREPRENEUR'
                    : 'APPLICANT';
        await firebase_1.adminAuth.setCustomUserClaims(uid, { role: claimRole });
        res.json({ ok: true, role: claimRole });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=authFunctions.js.map