import fs from 'node:fs';
import path from 'node:path';
import { cert, getApp, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export const BOOTSTRAP_ADMIN_EMAIL = 'ngassaulrich17@gmail.com';
const DEFAULT_PROJECT_ID = 'impact-connect-icc';
const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-5de75995-0a78-4698-9022-8d660227c962';

interface AppletFirebaseConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

export class FirebaseAdminConfigError extends Error {
  readonly code = 'FIREBASE_ADMIN_NOT_CONFIGURED';
  constructor(message: string) {
    super(message);
    this.name = 'FirebaseAdminConfigError';
  }
}

let cachedAppletConfig: AppletFirebaseConfig | null = null;
let cachedDb: Firestore | null = null;

function readAppletConfig(): AppletFirebaseConfig {
  if (cachedAppletConfig) return cachedAppletConfig;
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as AppletFirebaseConfig;
        cachedAppletConfig = parsed;
        return parsed;
      }
    } catch {
      // Ignore unreadable optional config file
    }
  }
  cachedAppletConfig = {};
  return cachedAppletConfig;
}

function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (rawJson) {
    let decoded = rawJson;
    if (!decoded.startsWith('{')) {
      try {
        decoded = Buffer.from(decoded, 'base64').toString('utf8');
      } catch {
        throw new FirebaseAdminConfigError('Invalid base64 FIREBASE_SERVICE_ACCOUNT_KEY.');
      }
    }
    try {
      const parsed = JSON.parse(decoded) as {
        project_id?: string;
        projectId?: string;
        client_email?: string;
        clientEmail?: string;
        private_key?: string;
        privateKey?: string;
      };
      const projectId = parsed.project_id || parsed.projectId;
      const clientEmail = parsed.client_email || parsed.clientEmail;
      const privateKey = parsed.private_key || parsed.privateKey;
      if (!projectId || !clientEmail || !privateKey) {
        throw new FirebaseAdminConfigError('FIREBASE_SERVICE_ACCOUNT_KEY is missing required fields.');
      }
      return {
        projectId,
        clientEmail,
        privateKey: normalizePrivateKey(privateKey),
      };
    } catch (err) {
      if (err instanceof FirebaseAdminConfigError) throw err;
      throw new FirebaseAdminConfigError('Malformed FIREBASE_SERVICE_ACCOUNT_KEY JSON.');
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();
  if (clientEmail && privateKey) {
    return {
      projectId: getFirebaseProjectId(),
      clientEmail,
      privateKey: normalizePrivateKey(privateKey),
    };
  }

  return null;
}

export function getFirebaseProjectId(): string {
  const cfg = readAppletConfig();
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    cfg.projectId ||
    DEFAULT_PROJECT_ID
  );
}

export function getFirestoreDatabaseId(): string {
  const cfg = readAppletConfig();
  return (
    process.env.FIRESTORE_DATABASE_ID?.trim() ||
    cfg.firestoreDatabaseId ||
    DEFAULT_FIRESTORE_DATABASE_ID
  );
}

export function getFirebaseWebApiKey(): string | null {
  const cfg = readAppletConfig();
  const key =
    process.env.FIREBASE_WEB_API_KEY?.trim() ||
    process.env.VITE_FIREBASE_API_KEY?.trim() ||
    cfg.apiKey?.trim() ||
    '';
  return key || null;
}

export function isFirebaseAdminConfigured(): boolean {
  try {
    if (parseServiceAccountFromEnv()) {
      return true;
    }
  } catch {
    return false;
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) return true;
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || process.env.FIRESTORE_EMULATOR_HOST?.trim()) {
    return true;
  }
  return false;
}

function getOrInitializeAdminApp(): App {
  if (getApps().length > 0) {
    return getApp();
  }

  const projectId = getFirebaseProjectId();
  const serviceAccount = parseServiceAccountFromEnv();

  if (serviceAccount) {
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId || projectId,
    });
  }

  const hasAdcOrEmulator = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() ||
      process.env.FIRESTORE_EMULATOR_HOST?.trim() ||
      process.env.GOOGLE_CLOUD_PROJECT?.trim() === projectId,
  );

  if (!hasAdcOrEmulator) {
    throw new FirebaseAdminConfigError(
      'Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.',
    );
  }

  return initializeApp({ projectId });
}

export function getFirebaseAdmin(): {
  app: App;
  auth: Auth;
  db: Firestore;
  projectId: string;
  databaseId: string;
} {
  const app = getOrInitializeAdminApp();
  const auth = getAuth(app);
  const databaseId = getFirestoreDatabaseId();
  if (!cachedDb) {
    cachedDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
  return {
    app,
    auth,
    db: cachedDb,
    projectId: getFirebaseProjectId(),
    databaseId,
  };
}
