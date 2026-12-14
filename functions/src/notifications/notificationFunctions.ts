import { Router } from 'express';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const notificationsRouter = Router();

notificationsRouter.get('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const snap = await adminDb
      .collection('notifications')
      .where('recipientUid', '==', req.auth!.uid)
      .limit(50)
      .get();
    res.json({ items: snap.docs.map((d) => d.data()) });
  } catch (err) {
    handleHttpError(res, err);
  }
});

notificationsRouter.patch('/:notificationId/read', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.notificationId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid notification ID.');
    const ref = adminDb.collection('notifications').doc(idCheck.data);
    const snap = await ref.get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
    if (snap.data()?.recipientUid !== req.auth!.uid) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot modify another user notification.');
    }
    await ref.update({ read: true });
    res.json({ ok: true });
  } catch (err) {
    handleHttpError(res, err);
  }
});
