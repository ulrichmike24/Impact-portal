"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeAuditLog = writeAuditLog;
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("../config/firebase");
async function writeAuditLog(params) {
    const logId = `audit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    await firebase_1.adminDb.collection('auditLogs').doc(logId).set({
        logId,
        actorUid: params.actorUid,
        action: params.action.slice(0, 120),
        targetType: params.targetType.slice(0, 80),
        targetId: params.targetId.slice(0, 128),
        summary: params.summary.slice(0, 500),
        createdAt: firestore_1.FieldValue.serverTimestamp(),
    });
}
//# sourceMappingURL=audit.js.map