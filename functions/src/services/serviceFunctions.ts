import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { serviceWriteSchema, idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const servicesRouter = Router();

servicesRouter.get('/', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('services')
      .where('visibility', '==', 'public')
      .where('status', '==', 'published')
      .limit(50)
      .get();
    res.json({ items: snap.docs.map((d) => d.data()) });
  } catch (err) {
    handleHttpError(res, err);
  }
});

servicesRouter.post('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = serviceWriteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid service data.');
    }
    const uid = req.auth!.uid;
    const serviceId = parsed.data.serviceId || `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const ref = adminDb.collection('services').doc(serviceId);
    const existing = await ref.get();

    if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Ownership required.');
    }

    if (!existing.exists) {
      await ref.set({
        ...parsed.data,
        serviceId,
        ownerUid: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await ref.update({
        ...parsed.data,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    res.status(existing.exists ? 200 : 201).json({ serviceId });
  } catch (err) {
    handleHttpError(res, err);
  }
});

servicesRouter.delete('/:serviceId', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.serviceId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid service ID.');
    const ref = adminDb.collection('services').doc(idCheck.data);
    const snap = await ref.get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Service not found.');
    if (snap.data()?.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Ownership required.');
    }
    await ref.delete();
    res.json({ deleted: true });
  } catch (err) {
    handleHttpError(res, err);
  }
});
