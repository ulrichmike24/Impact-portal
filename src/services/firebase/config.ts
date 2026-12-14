import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import firebaseConfig from '../../../firebase-applet-config.json';
import {
  AuthenticationException,
  toAppException,
} from '../../utils/exceptions';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreClient() {
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';

  if (isBrowser && !useEmulators) {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
          ignoreUndefinedProperties: true,
        },
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }

  return getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const auth = getAuth(app);
export const db = createFirestoreClient();
export const storage = getStorage(app);
storage.maxUploadRetryTime = 2000;
storage.maxOperationRetryTime = 2000;

if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  const runProbe = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  };
  try {
    return await runProbe();
  } catch (firstError) {
    if (firstError instanceof Error && firstError.message.includes('the client is offline')) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        return await runProbe();
      } catch (secondError) {
        if (secondError instanceof Error && secondError.message.includes('the client is offline')) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
    return false;
  }
}

void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export async function ensureFreshVerifiedSession(): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new AuthenticationException(
      'UNAUTHENTICATED',
      'Votre session a expiré. Veuillez vous reconnecter.',
      'Your session has expired. Please sign in again.',
    );
  }
  if (!user.emailVerified && typeof user.reload === 'function') {
    try {
      await user.reload();
    } catch {
      // Ignore transient reload issues and proceed with active authenticated session
    }
  }
  if (user.emailVerified && typeof user.getIdTokenResult === 'function' && typeof user.getIdToken === 'function') {
    try {
      const tokenResult = await user.getIdTokenResult();
      if (!tokenResult?.claims?.email_verified) {
        await user.getIdToken(true);
      }
    } catch {
      // If token refresh fails due to offline cache, Firestore call will surface the proper network/auth exception
    }
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw toAppException(error, {
    operation: operationType,
    path: path ?? undefined,
    technicalDetails: errInfo,
  });
}
