import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { projectWriteSchema, idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const projectsRouter = Router();

projectsRouter.get('/', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('projects')
      .where('visibility', '==', 'public')
      .where('status', '==', 'published')
      .limit(50)
      .get();
    res.json({ items: snap.docs.map((d) => d.data()) });
  } catch (err) {
    handleHttpError(res, err);
  }
});

projectsRouter.post('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = projectWriteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid project data.');
    }
    const uid = req.auth!.uid;
    const projectId = parsed.data.projectId || `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const ref = adminDb.collection('projects').doc(projectId);
    const existing = await ref.get();

    if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Only project owner can update.');
    }

    if (!existing.exists) {
      await ref.set({
        ...parsed.data,
        projectId,
        ownerUid: uid,
        viewsCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await ref.update({
        ...parsed.data,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    res.status(existing.exists ? 200 : 201).json({ projectId });
  } catch (err) {
    handleHttpError(res, err);
  }
});

projectsRouter.delete('/:projectId', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.projectId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid project ID.');
    const ref = adminDb.collection('projects').doc(idCheck.data);
    const snap = await ref.get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    if (snap.data()?.ownerUid !== req.auth!.uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Ownership required.');
    }
    await ref.delete();
    res.json({ deleted: true });
  } catch (err) {
    handleHttpError(res, err);
  }
});
