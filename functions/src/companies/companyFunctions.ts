import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '../config/firebase';
import { requireVerifiedAuth, type AuthenticatedRequest } from '../middleware/authMiddleware';
import { companyWriteSchema, idSchema } from '../validators/schemas';
import { AppError, handleHttpError } from '../utils/errors';

export const companiesRouter = Router();

companiesRouter.get('/', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('companies')
      .where('visibility', '==', 'public')
      .where('status', '==', 'published')
      .limit(50)
      .get();
    res.json({ items: snap.docs.map((d) => d.data()) });
  } catch (err) {
    handleHttpError(res, err);
  }
});

companiesRouter.post('/', requireVerifiedAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = companyWriteSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid company data.');
    }
    const uid = req.auth!.uid;
    const companyId = parsed.data.companyId || `comp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const ref = adminDb.collection('companies').doc(companyId);
    const existing = await ref.get();

    if (existing.exists && existing.data()?.ownerUid !== uid && !req.auth!.isAdmin) {
      throw new AppError(403, 'FORBIDDEN', 'Only company owner or admin can update.');
    }

    const slug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100);

    if (!existing.exists) {
      await ref.set({
        ...parsed.data,
        companyId,
        ownerUid: uid,
        slug: slug || companyId,
        verified: false,
        viewsCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      await adminDb.collection('companyMembers').doc(`${companyId}_${uid}`).set({
        membershipId: `${companyId}_${uid}`,
        companyId,
        companyOwnerUid: uid,
        uid,
        role: 'OWNER',
        status: 'active',
        email: req.auth!.email || '',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await ref.update({
        ...parsed.data,
        slug: slug || existing.data()?.slug || companyId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    res.status(existing.exists ? 200 : 201).json({ companyId });
  } catch (err) {
    handleHttpError(res, err);
  }
});

companiesRouter.get('/:companyId', async (req, res) => {
  try {
    const idCheck = idSchema.safeParse(req.params.companyId);
    if (!idCheck.success) throw new AppError(400, 'INVALID_ID', 'Invalid company ID.');
    const snap = await adminDb.collection('companies').doc(idCheck.data).get();
    if (!snap.exists) throw new AppError(404, 'NOT_FOUND', 'Company not found.');
    const data = snap.data()!;
    if (data.visibility !== 'public' || data.status !== 'published') {
      throw new AppError(403, 'FORBIDDEN', 'Company is private.');
    }
    res.json({ company: data });
  } catch (err) {
    handleHttpError(res, err);
  }
});
