import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { applicationCreateSchema, applicationStatusSchema, idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const applicationsRouter = Router();

applicationsRouter.post('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = applicationCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid application.');
    }
    const uid = req.auth!.uid;
    const { jobId, profileId, coverLetter, cvUrl } = parsed.data;

    const jobSnap = await adminDb.collection('jobs').doc(jobId).get();
    if (!jobSnap.exists || jobSnap.data()?.status !== 'published') {
      throw new AppError(404, 'JOB_NOT_OPEN', 'Job listing is not open for applications.');
    }
    const jobData = jobSnap.data()!;

    const profileSnap = await adminDb.collection('profiles').doc(profileId).get();
    if (!profileSnap.exists || profileSnap.data()?.ownerUid !== uid) {
      throw new AppError(403, 'INVALID_PROFILE', 'Applicant must own the submitted profile.');
    }

    const applicationId = `${jobId}_${uid}`;
    const appRef = adminDb.collection('applications').doc(applicationId);
    const dup = await appRef.get();
    if (dup.exists) {
      throw new AppError(409, 'DUPLICATE_APPLICATION', 'You have already applied to this job.');
    }

    await adminDb.runTransaction(async (tx) => {
      tx.set(appRef, {
        applicationId,
        jobId,
        companyId: jobData.companyId,
        companyOwnerUid: jobData.ownerUid,
        applicantUid: uid,
        profileId,
        applicantName: profileSnap.data()!.displayName,
        jobTitle: jobData.title,
        companyName: jobData.companyName,
        coverLetter,
        cvUrl: cvUrl || '',
        status: 'received',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(jobSnap.ref, {
        applicationsCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    res.status(201).json({ applicationId });
  } catch (err) {
    handleHttpError(res, err);
  }
});

applicationsRouter.patch('/:applicationId/status', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.applicationId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid application ID.');
    const bodyCheck = applicationStatusSchema.safeParse(req.body);
    if (!bodyCheck.success) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status.');

    const uid = req.auth!.uid;
    const appRef = adminDb.collection('applications').doc(idCheck.data);
    const snap = await appRef.get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Application not found.');
    const data = snap.data()!;

    if (['accepted', 'rejected', 'withdrawn'].includes(data.status)) {
      throw new AppError(409, 'IMMUTABLE_STATE', 'Finalized applications cannot be modified.');
    }

    const nextStatus = bodyCheck.data.status;
    if (nextStatus === 'withdrawn') {
      if (data.applicantUid !== uid && !req.auth!.isAdmin) {
        throw new AppError(403, 'FORBIDDEN', 'Only applicant can withdraw.');
      }
    } else if (data.companyOwnerUid !== uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Only authorized company reviewer can update status.');
    }

    await appRef.update({
      status: nextStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });
    res.json({ ok: true, status: nextStatus });
  } catch (err) {
    handleHttpError(res, err);
  }
});
