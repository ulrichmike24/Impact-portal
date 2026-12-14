import { Router } from 'express';
import { adminDb } from '../config/firebase';
import { handleHttpError } from '../utils/errors';

export const searchRouter = Router();

searchRouter.get('/taxonomy', async (_req, res) => {
  try {
    const [categoriesSnap, skillsSnap] = await Promise.all([
      adminDb.collection('categories').where('active', '==', true).limit(50).get(),
      adminDb.collection('skills').where('active', '==', true).limit(100).get(),
    ]);
    res.json({
      categories: categoriesSnap.docs.map((d) => d.data()),
      skills: skillsSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    handleHttpError(res, err);
  }
});

searchRouter.get('/', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const country = String(req.query.country || '').trim().toLowerCase();
    const snap = await adminDb
      .collection('profiles')
      .where('visibility', '==', 'public')
      .where('status', '==', 'published')
      .limit(80)
      .get();

    const matches = snap.docs
      .map((d) => d.data())
      .filter((p) => {
        if (country && String(p.country || '').toLowerCase() !== country) return false;
        if (!q) return true;
        const haystack = [
          p.displayName,
          p.headline,
          p.profession,
          p.industry,
          p.city,
          p.country,
          ...(Array.isArray(p.skillsList) ? p.skillsList : []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });

    res.json({ items: matches });
  } catch (err) {
    handleHttpError(res, err);
  }
});
