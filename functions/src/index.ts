import express from 'express';
import cors from 'cors';
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './config/firebase';
import { rateLimit } from './middleware/authMiddleware';
import { authRouter } from './auth/authFunctions';
import { profilesRouter } from './profiles/profileFunctions';
import { companiesRouter } from './companies/companyFunctions';
import { projectsRouter } from './projects/projectFunctions';
import { servicesRouter } from './services/serviceFunctions';
import { searchRouter } from './skills/searchFunctions';
import { jobsRouter } from './jobs/jobFunctions';
import { applicationsRouter } from './applications/applicationFunctions';
import { adminRouter } from './admin/adminFunctions';
import { notificationsRouter } from './notifications/notificationFunctions';

const app = express();

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origin not allowed by CORS'));
      }
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(rateLimit(90, 60_000));

const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'impact-connect-functions' });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/profiles', profilesRouter);
apiRouter.use('/companies', companiesRouter);
apiRouter.use('/projects', projectsRouter);
apiRouter.use('/services', servicesRouter);
apiRouter.use('/search', searchRouter);
apiRouter.use('/jobs', jobsRouter);
apiRouter.use('/applications', applicationsRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/notifications', notificationsRouter);

app.use('/api/platform', apiRouter);
app.use('/', apiRouter);

export default app;

export const api = onRequest(
  {
    region: 'us-central1',
    memory: '256MiB',
    timeoutSeconds: 60,
    maxInstances: 10,
  },
  app,
);

export const incrementEntityView = onCall(
  {
    region: 'us-central1',
  },
  async (request) => {
    const targetType = request.data?.targetType;
    const targetId = request.data?.targetId;
    if (
      typeof targetId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(targetId) ||
      !['profiles', 'companies', 'projects', 'jobs'].includes(targetType)
    ) {
      throw new HttpsError('invalid-argument', 'Valid targetType and targetId required.');
    }

    const ref = adminDb.collection(targetType).doc(targetId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Target document not found.');
    }
    await ref.update({
      viewsCount: FieldValue.increment(1),
    });
    return { ok: true };
  },
);
