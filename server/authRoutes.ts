import express from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { validateStrongPassword } from './authCrypto.ts';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  FirebaseAdminConfigError,
  getFirebaseAdmin,
  getFirebaseWebApiKey,
} from './firebaseAdmin.ts';

interface RateEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateEntry>();

function checkIpRateLimit(ip: string, bucket: string, maxRequests = 30, windowMs = 60_000): boolean {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const current = rateBuckets.get(key);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= maxRequests) {
    return false;
  }
  current.count += 1;
  return true;
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code: unknown }).code);
  }
  return '';
}

function isAdminCredentialError(err: unknown): boolean {
  if (err instanceof FirebaseAdminConfigError) return true;
  const code = getFirebaseErrorCode(err);
  if (code === 'auth/insufficient-permission' || code === 'app/invalid-credential') return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    msg.includes('default credentials') ||
    msg.includes('could not load the default credentials') ||
    msg.includes('failed to determine project id') ||
    msg.includes('credential implementation') ||
    msg.includes('identity toolkit api has not been used') ||
    msg.includes('service_disabled')
  );
}

function handleAuthError(res: express.Response, err: unknown, fallbackCode: string): void {
  if (isAdminCredentialError(err)) {
    res.status(503).json({
      error: 'FIREBASE_ADMIN_NOT_CONFIGURED',
      message:
        'Firebase Admin SDK credentials are missing or invalid on the server. Configure FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY.',
    });
    return;
  }

  const fbCode = getFirebaseErrorCode(err);
  if (fbCode === 'auth/email-already-exists') {
    res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
    return;
  }
  if (fbCode === 'auth/invalid-email') {
    res.status(400).json({ error: 'INVALID_EMAIL' });
    return;
  }
  if (fbCode === 'auth/invalid-password') {
    res.status(400).json({ error: 'WEAK_PASSWORD' });
    return;
  }
  if (fbCode === 'auth/operation-not-allowed') {
    res.status(403).json({ error: 'EMAIL_PASSWORD_AUTH_DISABLED' });
    return;
  }
  if (fbCode === 'auth/too-many-requests') {
    res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
    return;
  }
  if (fbCode === 'auth/id-token-expired' || fbCode === 'auth/id-token-revoked' || fbCode === 'auth/argument-error') {
    res.status(401).json({ error: 'INVALID_SESSION_TOKEN' });
    return;
  }

  const safeMsg = err instanceof Error ? err.message : 'Unknown error';
  console.error(`[auth] ${fallbackCode}:`, safeMsg);
  res.status(500).json({ error: fallbackCode });
}

function splitDisplayName(displayName?: string | null): { firstName: string; lastName: string } {
  const parts = (displayName || '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: (parts[0] || 'Membre').slice(0, 80),
    lastName: (parts.slice(1).join(' ') || 'Impact Connect').slice(0, 80),
  };
}

function buildPublicUserPayload(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  data?: Record<string, unknown> | null;
  displayName?: string | null;
}) {
  const fallbackNames = splitDisplayName(params.displayName);
  const data = params.data || {};
  return {
    uid: params.uid,
    email: typeof data.email === 'string' && data.email ? data.email : params.email,
    firstName: typeof data.firstName === 'string' && data.firstName ? data.firstName : fallbackNames.firstName,
    lastName: typeof data.lastName === 'string' && data.lastName ? data.lastName : fallbackNames.lastName,
    phone: typeof data.phone === 'string' ? data.phone : '',
    preferredLanguage: data.preferredLanguage === 'en' ? 'en' : 'fr',
    accountStatus: typeof data.accountStatus === 'string' ? data.accountStatus : 'active',
    profileTypes: Array.isArray(data.profileTypes) ? data.profileTypes : ['professional'],
    onboardingStep: typeof data.onboardingStep === 'number' ? data.onboardingStep : 1,
    onboardingCompleted: Boolean(data.onboardingCompleted),
    emailVerified: params.emailVerified,
  };
}

async function verifyPasswordWithFirebaseRest(email: string, password: string): Promise<{
  localId: string;
  email: string;
  idToken: string;
}> {
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) {
    throw new FirebaseAdminConfigError('FIREBASE_WEB_API_KEY is not configured.');
  }

  const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      returnSecureToken: true,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    localId?: string;
    email?: string;
    idToken?: string;
    error?: { message?: string };
  };

  if (!response.ok || !payload.localId || !payload.idToken) {
    const restMessage = payload.error?.message || 'INVALID_LOGIN_CREDENTIALS';
    const err = new Error(restMessage) as Error & { code?: string };
    err.code = `rest/${restMessage}`;
    throw err;
  }

  return {
    localId: payload.localId,
    email: payload.email || email,
    idToken: payload.idToken,
  };
}

const registerSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().default(''),
  password: z.string().min(10).max(128),
  preferredLanguage: z.enum(['fr', 'en']).optional().default('fr'),
  termsAccepted: z.literal(true),
});

const loginSchema = z.union([
  z.object({
    firebaseIdToken: z.string().min(20),
  }),
  z.object({
    email: z.string().trim().email().max(160),
    password: z.string().min(1).max(128),
  }),
]);

const googleTokenSchema = z.object({
  firebaseIdToken: z.string().min(20),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(160),
});

export function createAuthRouter(): express.Router {
  const router = express.Router();

  router.post('/register', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'register', 20, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'INVALID_REGISTRATION_DATA',
        details: parsed.error.issues[0]?.message,
      });
      return;
    }

    const strength = validateStrongPassword(parsed.data.password);
    if (!strength.valid) {
      res.status(400).json({ error: 'WEAK_PASSWORD' });
      return;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();

    let createdUid: string | null = null;
    try {
      const { auth: adminAuth, db: adminDb } = getFirebaseAdmin();

      // Prevent duplicates in Firebase Authentication before creating account
      try {
        await adminAuth.getUserByEmail(normalizedEmail);
        res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' });
        return;
      } catch (lookupErr) {
        if (getFirebaseErrorCode(lookupErr) !== 'auth/user-not-found') {
          throw lookupErr;
        }
      }

      const displayName = `${parsed.data.firstName} ${parsed.data.lastName}`.trim().slice(0, 120);
      const createdUser = await adminAuth.createUser({
        email: normalizedEmail,
        password: parsed.data.password,
        displayName,
        emailVerified: false,
        disabled: false,
      });
      createdUid = createdUser.uid;

      const isBootstrapAdmin = normalizedEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
      const claimRole = isBootstrapAdmin ? 'SUPER_ADMIN' : 'APPLICANT';

      try {
        await adminAuth.setCustomUserClaims(createdUser.uid, { role: claimRole });

        // Exact schema matching firestore.rules isValidUserAccount
        const userDoc = {
          uid: createdUser.uid,
          firstName: parsed.data.firstName.slice(0, 80),
          lastName: parsed.data.lastName.slice(0, 80),
          email: normalizedEmail,
          phone: parsed.data.phone.slice(0, 40),
          preferredLanguage: parsed.data.preferredLanguage,
          accountStatus: 'active' as const,
          profileTypes: ['professional'] as const,
          onboardingStep: 1,
          onboardingCompleted: false,
          termsAccepted: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };

        await adminDb.collection('users').doc(createdUser.uid).set(userDoc);

        if (isBootstrapAdmin) {
          const adminRef = adminDb.collection('admins').doc(createdUser.uid);
          const adminSnap = await adminRef.get();
          if (!adminSnap.exists) {
            await adminRef.set({
              uid: createdUser.uid,
              email: normalizedEmail,
              role: 'SUPER_ADMIN',
              createdAt: FieldValue.serverTimestamp(),
            });
          }
        }

        const customToken = await adminAuth.createCustomToken(createdUser.uid, { role: claimRole });

        res.status(201).json({
          ok: true,
          customToken,
          requiresEmailVerification: true,
          user: {
            uid: createdUser.uid,
            email: normalizedEmail,
            firstName: userDoc.firstName,
            lastName: userDoc.lastName,
            phone: userDoc.phone,
            preferredLanguage: userDoc.preferredLanguage,
            accountStatus: userDoc.accountStatus,
            profileTypes: userDoc.profileTypes,
            onboardingStep: userDoc.onboardingStep,
            onboardingCompleted: userDoc.onboardingCompleted,
            emailVerified: false,
          },
        });
      } catch (postAuthError) {
        // Compensating rollback: remove newly created Firebase Auth user if Firestore persistence fails
        if (createdUid) {
          try {
            await adminAuth.deleteUser(createdUid);
          } catch (rollbackErr) {
            console.error(
              '[auth/register] Rollback deleteUser failed:',
              rollbackErr instanceof Error ? rollbackErr.message : 'unknown',
            );
          }
        }
        throw postAuthError;
      }
    } catch (err) {
      handleAuthError(res, err, 'REGISTRATION_FAILED');
    }
  });

  router.post('/login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'login', 25, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_CREDENTIALS_PAYLOAD' });
      return;
    }

    try {
      const { auth: adminAuth, db: adminDb } = getFirebaseAdmin();

      let uid = '';
      let email = '';
      let emailVerified = false;
      let displayName: string | null | undefined;
      let customToken: string | undefined;

      if ('firebaseIdToken' in parsed.data) {
        const decoded = await adminAuth.verifyIdToken(parsed.data.firebaseIdToken, true);
        uid = decoded.uid;
        email = (decoded.email || '').toLowerCase();
        emailVerified = Boolean(decoded.email_verified);
        const userRecord = await adminAuth.getUser(uid);
        displayName = userRecord.displayName;
        if (userRecord.disabled) {
          res.status(403).json({ error: 'ACCOUNT_DISABLED' });
          return;
        }
      } else {
        const normalizedEmail = parsed.data.email.trim().toLowerCase();
        try {
          const restSignIn = await verifyPasswordWithFirebaseRest(normalizedEmail, parsed.data.password);
          uid = restSignIn.localId;
          email = restSignIn.email.toLowerCase();
        } catch (restErr) {
          const restCode = getFirebaseErrorCode(restErr);
          if (
            restCode === 'rest/EMAIL_NOT_FOUND' ||
            restCode === 'rest/INVALID_PASSWORD' ||
            restCode === 'rest/INVALID_LOGIN_CREDENTIALS'
          ) {
            res.status(401).json({ error: 'INVALID_CREDENTIALS' });
            return;
          }
          if (restCode === 'rest/USER_DISABLED') {
            res.status(403).json({ error: 'ACCOUNT_DISABLED' });
            return;
          }
          if (restCode.startsWith('rest/TOO_MANY_ATTEMPTS_TRY_LATER')) {
            res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
            return;
          }
          if (restCode === 'rest/OPERATION_NOT_ALLOWED') {
            res.status(403).json({ error: 'EMAIL_PASSWORD_AUTH_DISABLED' });
            return;
          }
          throw restErr;
        }

        const userRecord = await adminAuth.getUser(uid);
        emailVerified = Boolean(userRecord.emailVerified);
        displayName = userRecord.displayName;
        if (userRecord.disabled) {
          res.status(403).json({ error: 'ACCOUNT_DISABLED' });
          return;
        }
        const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
        const role =
          typeof userRecord.customClaims?.role === 'string'
            ? userRecord.customClaims.role
            : isBootstrapAdmin
            ? 'SUPER_ADMIN'
            : 'APPLICANT';
        customToken = await adminAuth.createCustomToken(uid, { role });
      }

      const userRef = adminDb.collection('users').doc(uid);
      const userSnap = await userRef.get();

      let userData: Record<string, unknown>;
      if (!userSnap.exists) {
        const names = splitDisplayName(displayName);
        userData = {
          uid,
          firstName: names.firstName,
          lastName: names.lastName,
          email,
          phone: '',
          preferredLanguage: 'fr',
          accountStatus: 'active',
          profileTypes: ['professional'],
          onboardingStep: 1,
          onboardingCompleted: false,
          termsAccepted: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        };
        await userRef.set(userData);
      } else {
        userData = userSnap.data() as Record<string, unknown>;
      }

      if (userData.accountStatus === 'suspended') {
        res.status(403).json({ error: 'ACCOUNT_SUSPENDED' });
        return;
      }

      res.json({
        ok: true,
        ...(customToken ? { customToken } : {}),
        emailVerified,
        user: buildPublicUserPayload({
          uid,
          email,
          emailVerified,
          data: userData,
          displayName,
        }),
      });
    } catch (err) {
      handleAuthError(res, err, 'LOGIN_FAILED');
    }
  });

  router.post('/google-login', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'google_login', 30, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = googleTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_GOOGLE_TOKEN' });
      return;
    }

    try {
      const { auth: adminAuth, db: adminDb } = getFirebaseAdmin();
      const decoded = await adminAuth.verifyIdToken(parsed.data.firebaseIdToken, true);
      if (!decoded.email_verified || !decoded.email) {
        res.status(403).json({ error: 'GOOGLE_EMAIL_NOT_VERIFIED' });
        return;
      }

      const normalizedEmail = decoded.email.toLowerCase();
      const isBootstrapAdmin = normalizedEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
      const userRef = adminDb.collection('users').doc(decoded.uid);
      const userSnap = await userRef.get();

      let isNewUser = false;
      if (!userSnap.exists) {
        isNewUser = true;
        const names = splitDisplayName(decoded.name);
        await userRef.set({
          uid: decoded.uid,
          firstName: names.firstName,
          lastName: names.lastName,
          email: normalizedEmail,
          phone: '',
          preferredLanguage: 'fr',
          accountStatus: 'active',
          profileTypes: ['professional'],
          onboardingStep: 2,
          onboardingCompleted: false,
          termsAccepted: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const freshSnap = userSnap.exists ? userSnap : await userRef.get();
      const data = freshSnap.data() as Record<string, unknown> | undefined;
      if (data?.accountStatus === 'suspended') {
        res.status(403).json({ error: 'ACCOUNT_SUSPENDED' });
        return;
      }

      res.json({
        ok: true,
        isNewUser,
        user: buildPublicUserPayload({
          uid: decoded.uid,
          email: normalizedEmail,
          emailVerified: true,
          data,
          displayName: decoded.name,
        }),
      });
    } catch (err) {
      handleAuthError(res, err, 'GOOGLE_LOGIN_FAILED');
    }
  });

  router.post('/link-google', async (req, res) => {
    const parsed = googleTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_GOOGLE_TOKEN' });
      return;
    }

    try {
      const { auth: adminAuth, db: adminDb } = getFirebaseAdmin();
      const decoded = await adminAuth.verifyIdToken(parsed.data.firebaseIdToken, true);
      if (!decoded.email_verified || !decoded.email) {
        res.status(403).json({ error: 'GOOGLE_EMAIL_NOT_VERIFIED' });
        return;
      }

      const userRef = adminDb.collection('users').doc(decoded.uid);
      const snap = await userRef.get();
      if (!snap.exists) {
        const names = splitDisplayName(decoded.name);
        await userRef.set({
          uid: decoded.uid,
          firstName: names.firstName,
          lastName: names.lastName,
          email: decoded.email.toLowerCase(),
          phone: '',
          preferredLanguage: 'fr',
          accountStatus: 'active',
          profileTypes: ['professional'],
          onboardingStep: 1,
          onboardingCompleted: false,
          termsAccepted: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        const existingData = snap.data() as Record<string, unknown>;
        if (existingData.accountStatus === 'suspended') {
          res.status(403).json({ error: 'ACCOUNT_SUSPENDED' });
          return;
        }
      }

      const updatedSnap = await userRef.get();
      res.json({
        ok: true,
        user: buildPublicUserPayload({
          uid: decoded.uid,
          email: decoded.email.toLowerCase(),
          emailVerified: true,
          data: updatedSnap.data() as Record<string, unknown> | undefined,
          displayName: decoded.name,
        }),
      });
    } catch (err) {
      handleAuthError(res, err, 'GOOGLE_LINK_FAILED');
    }
  });

  router.get('/me', async (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }

    try {
      const { auth: adminAuth, db: adminDb } = getFirebaseAdmin();
      const decoded = await adminAuth.verifyIdToken(token, true);
      const userSnap = await adminDb.collection('users').doc(decoded.uid).get();
      const data = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : null;
      if (data?.accountStatus === 'suspended') {
        res.status(403).json({ error: 'ACCOUNT_SUSPENDED' });
        return;
      }

      res.json({
        ok: true,
        user: buildPublicUserPayload({
          uid: decoded.uid,
          email: (decoded.email || '').toLowerCase(),
          emailVerified: Boolean(decoded.email_verified),
          data,
          displayName: decoded.name,
        }),
      });
    } catch (err) {
      handleAuthError(res, err, 'INVALID_SESSION_TOKEN');
    }
  });

  router.post('/logout', async (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      try {
        const { auth: adminAuth } = getFirebaseAdmin();
        const decoded = await adminAuth.verifyIdToken(token);
        await adminAuth.revokeRefreshTokens(decoded.uid);
      } catch {
        // Ignore expired/invalid tokens during logout
      }
    }
    res.json({ ok: true });
  });

  router.post('/forgot-password', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkIpRateLimit(ip, 'forgot_password', 10, 60_000)) {
      res.status(429).json({ error: 'TOO_MANY_REQUESTS' });
      return;
    }

    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_EMAIL' });
      return;
    }

    const apiKey = getFirebaseWebApiKey();
    if (apiKey) {
      try {
        const endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${encodeURIComponent(apiKey)}`;
        await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestType: 'PASSWORD_RESET',
            email: parsed.data.email.trim().toLowerCase(),
          }),
        });
      } catch {
        // Intentionally suppress to avoid leaking account existence
      }
    }

    res.json({ ok: true });
  });

  return router;
}
