import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { profileWriteSchema, idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const profilesRouter = Router();

profilesRouter.get('/', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('profiles')
      .where('visibility', '==', 'public')
      .where('status', '==', 'published')
      .limit(50)
      .get();
    res.json({ items: snap.docs.map((d) => d.data()) });
  } catch (err) {
    handleHttpError(res, err);
  }
});

profilesRouter.get('/:profileId', async (req, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.profileId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid profile ID.');
    const snap = await adminDb.collection('profiles').doc(idCheck.data).get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Profile not found.');
    const data = snap.data()!;
    if (data.visibility !== 'public' || data.status !== 'published') {
      throw new AppError(403, 'FORBIDDEN', 'Profile is private.');
    }
    res.json({ profile: data });
  } catch (err) {
    handleHttpError(res, err);
  }
});

profilesRouter.post('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = profileWriteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid profile data.');
    }
    const uid = req.auth!.uid;
    const profileId = parsed.data.profileId || `prof_${uid}`;
    const ref = adminDb.collection('profiles').doc(profileId);
    const existing = await ref.get();

    if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Not owner of this profile.');
    }

    const slug = parsed.data.displayName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100);

    if (!existing.exists) {
      await ref.set({
        ...parsed.data,
        profileId,
        ownerUid: uid,
        slug: slug || profileId,
        verified: false,
        completionScore: 55,
        viewsCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await ref.update({
        ...parsed.data,
        slug: slug || existing.data()?.slug || profileId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    res.status(existing.exists ? 200 : 201).json({ profileId });
  } catch (err) {
    handleHttpError(res, err);
  }
});
