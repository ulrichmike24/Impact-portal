"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.searchRouter = void 0;
const express_1 = require("express");
const firebase_1 = require("../config/firebase");
const errors_1 = require("../utils/errors");
exports.searchRouter = (0, express_1.Router)();
exports.searchRouter.get('/taxonomy', async (_req, res) => {
    try {
        const [categoriesSnap, skillsSnap] = await Promise.all([
            firebase_1.adminDb.collection('categories').where('active', '==', true).limit(50).get(),
            firebase_1.adminDb.collection('skills').where('active', '==', true).limit(100).get(),
        ]);
        res.json({
            categories: categoriesSnap.docs.map((d) => d.data()),
            skills: skillsSnap.docs.map((d) => d.data()),
        });
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
exports.searchRouter.get('/', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().toLowerCase();
        const country = String(req.query.country || '').trim().toLowerCase();
        const snap = await firebase_1.adminDb
            .collection('profiles')
            .where('visibility', '==', 'public')
            .where('status', '==', 'published')
            .limit(80)
            .get();
        const matches = snap.docs
            .map((d) => d.data())
            .filter((p) => {
            if (country && String(p.country || '').toLowerCase() !== country)
                return false;
            if (!q)
                return true;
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
    }
    catch (err) {
        (0, errors_1.handleHttpError)(res, err);
    }
});
//# sourceMappingURL=searchFunctions.js.map