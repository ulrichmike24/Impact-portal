"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.incrementEntityView = exports.api = void 0;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const https_1 = require("firebase-functions/v2/https");
const firestore_1 = require("firebase-admin/firestore");
const firebase_1 = require("./config/firebase");
const authMiddleware_1 = require("./middleware/authMiddleware");
const authFunctions_1 = require("./auth/authFunctions");
const profileFunctions_1 = require("./profiles/profileFunctions");
const companyFunctions_1 = require("./companies/companyFunctions");
const projectFunctions_1 = require("./projects/projectFunctions");
const serviceFunctions_1 = require("./services/serviceFunctions");
const searchFunctions_1 = require("./skills/searchFunctions");
const jobFunctions_1 = require("./jobs/jobFunctions");
const applicationFunctions_1 = require("./applications/applicationFunctions");
const adminFunctions_1 = require("./admin/adminFunctions");
const notificationFunctions_1 = require("./notifications/notificationFunctions");
const app = (0, express_1.default)();
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
app.use((0, cors_1.default)({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
            callback(null, true);
        }
        else {
            callback(new Error('Origin not allowed by CORS'));
        }
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(express_1.default.json({ limit: '1mb' }));
app.use((0, authMiddleware_1.rateLimit)(90, 60_000));
const apiRouter = express_1.default.Router();
apiRouter.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'impact-connect-functions' });
});
apiRouter.use('/auth', authFunctions_1.authRouter);
apiRouter.use('/profiles', profileFunctions_1.profilesRouter);
apiRouter.use('/companies', companyFunctions_1.companiesRouter);
apiRouter.use('/projects', projectFunctions_1.projectsRouter);
apiRouter.use('/services', serviceFunctions_1.servicesRouter);
apiRouter.use('/search', searchFunctions_1.searchRouter);
apiRouter.use('/jobs', jobFunctions_1.jobsRouter);
apiRouter.use('/applications', applicationFunctions_1.applicationsRouter);
apiRouter.use('/admin', adminFunctions_1.adminRouter);
apiRouter.use('/notifications', notificationFunctions_1.notificationsRouter);
app.use('/api/platform', apiRouter);
app.use('/', apiRouter);
exports.default = app;
exports.api = (0, https_1.onRequest)({
    region: 'us-central1',
    memory: '256MiB',
    timeoutSeconds: 60,
    maxInstances: 10,
}, app);
exports.incrementEntityView = (0, https_1.onCall)({
    region: 'us-central1',
}, async (request) => {
    const targetType = request.data?.targetType;
    const targetId = request.data?.targetId;
    if (typeof targetId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(targetId) ||
        !['profiles', 'companies', 'projects', 'jobs'].includes(targetType)) {
        throw new https_1.HttpsError('invalid-argument', 'Valid targetType and targetId required.');
    }
    const ref = firebase_1.adminDb.collection(targetType).doc(targetId);
    const snap = await ref.get();
    if (!snap.exists) {
        throw new https_1.HttpsError('not-found', 'Target document not found.');
    }
    await ref.update({
        viewsCount: firestore_1.FieldValue.increment(1),
    });
    return { ok: true };
});
//# sourceMappingURL=index.js.map