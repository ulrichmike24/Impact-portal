import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';

export async function writeAuditLog(params: {
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const logId = `audit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await adminDb.collection('auditLogs').doc(logId).set({
    logId,
    actorUid: params.actorUid,
    action: params.action.slice(0, 120),
    targetType: params.targetType.slice(0, 80),
    targetId: params.targetId.slice(0, 128),
    summary: params.summary.slice(0, 500),
    createdAt: FieldValue.serverTimestamp(),
  });
}
