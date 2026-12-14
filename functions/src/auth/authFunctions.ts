import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb, BOOTSTRAP_ADMIN_EMAIL } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { onboardingUpdateSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const authRouter = Router();

authRouter.get('/me', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.auth!.uid;
    const snap = await adminDb.collection('users').doc(uid).get();
    res.json({
      uid,
      email: req.auth!.email,
      isAdmin: req.auth!.isAdmin,
      role: req.auth!.role,
      account: snap.exists ? snap.data() : null,
    });
  } catch (err) {
    handleHttpError(res, err);
  }
});

authRouter.post('/onboarding', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.auth!.uid;
    const parsed = onboardingUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid input.');
    }

    const userRef = adminDb.collection('users').doc(uid);
    const snap = await userRef.get();

    if (!snap.exists) {
      await userRef.set({
        uid,
        firstName: parsed.data.firstName || 'Membre',
        lastName: parsed.data.lastName || 'AlliancePro',
        email: req.auth!.email || '',
        phone: parsed.data.phone || '',
        preferredLanguage: parsed.data.preferredLanguage || 'fr',
        accountStatus: 'active',
        profileTypes: parsed.data.profileTypes || ['professional'],
        onboardingStep: parsed.data.onboardingStep || 1,
        onboardingCompleted: parsed.data.onboardingCompleted || false,
        termsAccepted: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await userRef.update({
        ...parsed.data,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Sync Firebase Custom Claims based on profileTypes (never trusting client claim escalation)
    const types = parsed.data.profileTypes || (snap.data()?.profileTypes as string[]) || ['professional'];
    const claimRole =
      req.auth!.email === BOOTSTRAP_ADMIN_EMAIL
        ? 'SUPER_ADMIN'
        : types.includes('company')
        ? 'COMPANY'
        : types.includes('entrepreneur')
        ? 'ENTREPRENEUR'
        : 'APPLICANT';
    await adminAuth.setCustomUserClaims(uid, { role: claimRole });

    res.json({ ok: true, role: claimRole });
  } catch (err) {
    handleHttpError(res, err);
  }
});
