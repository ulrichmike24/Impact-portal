"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationsRouter = void 0;
const express_1 = require("express");
const firebase_1 = require("../config/firebase");
const authMiddleware_1 = require("../middleware/authMiddleware");
const schemas_1 = require("../validators/schemas");
const errors_1 = require("../utils/errors");
exports.notificationsRouter = (0, express_1.Router)();
exports.notificationsRouter.get('/', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const snap = await firebase_1.adminDb
            .collection('notifications')
            .where('recipientUid', '==', req.auth.uid)
            .limit(50)
            .get();
        res.json({ items: snap.docs.map((d) => d.data()) });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.notificationsRouter.patch('/:notificationId/read', authMiddleware_1.requireVerifiedAuth, async (req, res) => {
    try {
        const idCheck = schemas_1.idSchema.safeParse(req.params.notificationId);
        if (!idCheck.success)
            throw new errors_1.AppError(400, 'INVALID_ID', 'Invalid notification ID.');
        const ref = firebase_1.adminDb.collection('notifications').doc(idCheck.data);
        const snap = await ref.get();
        if (!snap.exists)
            throw new errors_1.AppError(404, 'NOT_FOUND', 'Notification not found.');
        if (snap.data()?.recipientUid !== req.auth.uid) {
            throw new errors_1.AppError(403, 'FORBIDDEN', 'Cannot modify another user notification.');
        }
        await ref.update({ read: true });
        res.json({ ok: true });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=notificationFunctions.js.map