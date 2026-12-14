import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { jobWriteSchema, idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const jobsRouter = Router();

jobsRouter.get('/', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('jobs')
      .where('status', '==', 'published')
      .limit(60)
      .get();
    res.json({ items: snap.docs.map((d) => d.data()) });
  } catch (err) {
    handleHttpError(res, err);
  }
});

jobsRouter.post('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = jobWriteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid job data.');
    }
    const uid = req.auth!.uid;
    const companySnap = await adminDb.collection('companies').doc(parsed.data.companyId).get();
    if (!companySnap.exists) {
      throw new AppError(404, 'COMPANY_NOT_FOUND', 'Target company does not exist.');
    }
    const companyData = companySnap.data()!;
    const memberSnap = await adminDb
      .collection('companyMembers')
      .doc(`${parsed.data.companyId}_${uid}`)
      .get();
    const memberRole = memberSnap.exists ? memberSnap.data()?.role : null;

    const isAllowed =
      req.auth!.isAdmin ||
      companyData.ownerUid === uid ||
      (memberSnap.exists &&
        memberSnap.data()?.status === 'active' &&
        ['OWNER', 'ADMIN', 'RECRUITER'].includes(memberRole));

    if (!isAllowed) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to publish jobs for this company.');
    }

    const jobId = parsed.data.jobId || `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const jobRef = adminDb.collection('jobs').doc(jobId);
    const existing = await jobRef.get();

    if (!existing.exists) {
      await jobRef.set({
        ...parsed.data,
        jobId,
        ownerUid: companyData.ownerUid,
        companyName: companyData.name,
        viewsCount: 0,
        applicationsCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await jobRef.update({
        ...parsed.data,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    res.status(existing.exists ? 200 : 201).json({ jobId });
  } catch (err) {
    handleHttpError(res, err);
  }
});

jobsRouter.delete('/:jobId', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.jobId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid job ID.');
    const jobRef = adminDb.collection('jobs').doc(idCheck.data);
    const snap = await jobRef.get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
    if (snap.data()?.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Only company owner or admin can delete job.');
    }
    await jobRef.delete();
    res.json({ deleted: true });
  } catch (err) {
    handleHttpError(res, err);
  }
});
