import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { adminAuth, adminDb } from '../config/firebase';
import {
  requireVerifiedAuth,
  requireAdmin,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware';
import { idSchema } from '../validators/schemas';
import { writeAuditLog } from '../utils/audit';
import { AppError, handleHttpError } from '../utils/errors';

export const adminRouter = Router();

adminRouter.use(requireVerifiedAuth, requireAdmin);

adminRouter.get('/overview', async (_req, res) => {
  try {
    const [users, profiles, companies, jobs, verifs, reports] = await Promise.all([
      adminDb.collection('users').limit(100).get(),
      adminDb.collection('profiles').limit(100).get(),
      adminDb.collection('companies').limit(100).get(),
      adminDb.collection('jobs').limit(100).get(),
      adminDb.collection('verificationRequests').limit(100).get(),
      adminDb.collection('reports').limit(100).get(),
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
  } catch (err) {
    handleHttpError(res, err);
  }
});

adminRouter.post('/users/:uid/status', async (req: AuthenticatedRequest, res) => {
  try {
    const uidCheck = idSchema.safeParse(req.params.uid);
    const bodyCheck = z.object({ accountStatus: z.enum(['active', 'suspended']) }).safeParse(req.body);
    if (!uidCheck.success || !bodyCheck.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid parameters.');
    }

    await adminDb.collection('users').doc(uidCheck.data).update({
      accountStatus: bodyCheck.data.accountStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await adminAuth.updateUser(uidCheck.data, {
      disabled: bodyCheck.data.accountStatus === 'suspended',
    });

    await writeAuditLog({
      actorUid: req.auth!.uid,
      action: bodyCheck.data.accountStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
      targetType: 'user',
      targetId: uidCheck.data,
      summary: `User account status set to ${bodyCheck.data.accountStatus}`,
    });

    res.json({ ok: true });
  } catch (err) {
    handleHttpError(res, err);
  }
});

adminRouter.post('/verifications/:requestId', async (req: AuthenticatedRequest, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.requestId);
    const bodyCheck = z.object({ decision: z.enum(['approved', 'rejected']) }).safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid verification decision.');
    }

    const reqRef = adminDb.collection('verificationRequests').doc(idCheck.data);
    const snap = await reqRef.get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Verification request not found.');
    const reqData = snap.data()!;

    await reqRef.update({
      status: bodyCheck.data.decision,
      reviewedBy: req.auth!.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (bodyCheck.data.decision === 'approved') {
      const targetCol = reqData.targetType === 'profile' ? 'profiles' : 'companies';
      await adminDb.collection(targetCol).doc(reqData.targetId).update({
        verified: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await writeAuditLog({
      actorUid: req.auth!.uid,
      action: `VERIFICATION_${bodyCheck.data.decision.toUpperCase()}`,
      targetType: reqData.targetType,
      targetId: reqData.targetId,
      summary: `${reqData.targetName}: ${bodyCheck.data.decision}`,
    });

    res.json({ ok: true });
  } catch (err) {
    handleHttpError(res, err);
  }
});
