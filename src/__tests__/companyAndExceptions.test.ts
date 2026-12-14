import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import {
  AppException,
  AdminAccessException,
  AuthenticationException,
  ConflictException,
  MediaUploadException,
  NetworkException,
  PermissionDeniedException,
  QuotaExceededException,
  ResourceNotFoundException,
  ValidationException,
  getUserErrorMessage,
  isAppException,
  isTechnicalLeakMessage,
  toAppException,
} from '../utils/exceptions';

const {
  mockBatchSet,
  mockBatchCommit,
  mockWriteBatch,
  mockUpdateDoc,
  mockDoc,
  mockServerTimestamp,
  mockAuthState,
} = vi.hoisted(() => {
  const batchSet = vi.fn();
  const batchCommit = vi.fn();
  const writeBatchFn = vi.fn(() => ({
    set: batchSet,
    commit: batchCommit,
  }));
  const updateDocFn = vi.fn();
  const docFn = vi.fn((_db: unknown, collectionName: string, id: string) => ({
    path: `${collectionName}/${id}`,
    id,
    collectionName,
  }));
  const serverTimestampFn = vi.fn(() => ({ _type: 'serverTimestamp' }));
  const authState: {
    currentUser: null | {
      uid: string;
      email: string;
      emailVerified: boolean;
      isAnonymous?: boolean;
      tenantId?: string | null;
      providerData?: Array<{ providerId: string; email: string | null }>;
      reload?: () => Promise<void>;
      getIdTokenResult?: () => Promise<{ claims: Record<string, unknown> }>;
      getIdToken?: (forceRefresh?: boolean) => Promise<string>;
    };
  } = {
    currentUser: null,
  };

  return {
    mockBatchSet: batchSet,
    mockBatchCommit: batchCommit,
    mockWriteBatch: writeBatchFn,
    mockUpdateDoc: updateDocFn,
    mockDoc: docFn,
    mockServerTimestamp: serverTimestampFn,
    mockAuthState: authState,
  };
});

vi.mock('firebase/app', () => ({
  getApps: () => [{ name: '[DEFAULT]' }],
  getApp: () => ({ name: '[DEFAULT]' }),
  initializeApp: () => ({ name: '[DEFAULT]' }),
}));

vi.mock('firebase/auth', () => ({
  getAuth: () => mockAuthState,
  connectAuthEmulator: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({ _type: 'firestore' }),
  initializeFirestore: () => ({ _type: 'firestore' }),
  connectFirestoreEmulator: vi.fn(),
  collection: vi.fn(),
  doc: (dbArg: unknown, col: string, id: string) => mockDoc(dbArg, col, id),
  getDoc: vi.fn(),
  getDocFromServer: vi.fn().mockResolvedValue({ exists: () => false }),
  getDocs: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: (ref: unknown, data: unknown) => mockUpdateDoc(ref, data),
  deleteDoc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  serverTimestamp: () => mockServerTimestamp(),
  writeBatch: () => mockWriteBatch(),
}));

vi.mock('firebase/storage', () => ({
  getStorage: () => ({ maxUploadRetryTime: 0, maxOperationRetryTime: 0 }),
  connectStorageEmulator: vi.fn(),
}));

import { saveCompany } from '../services/companies/companyService';
import { companySchema } from '../schemas/validation';
import {
  isServerAuthAvailable,
  registerWithPasswordApi,
  resetServerAuthAvailabilityCache,
} from '../services/auth/jwtAuthService';

describe('Typed Exception Hierarchy & Sanitization', () => {
  it('maps Firebase permission-denied errors and raw FirestoreErrorInfo JSON to PermissionDeniedException without leaking technical details', () => {
    const firebasePermError = Object.assign(new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.'), {
      code: 'permission-denied',
    });
    const ex1 = toAppException(firebasePermError);
    expect(isAppException(ex1)).toBe(true);
    expect(ex1).toBeInstanceOf(PermissionDeniedException);
    expect(ex1.code).toBe('PERMISSION_DENIED');

    const rawJson = JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'create',
      path: 'companyMembers/comp_1_user_1',
      authInfo: { userId: 'user_1', emailVerified: true },
    });
    const ex2 = toAppException(new Error(rawJson));
    expect(ex2).toBeInstanceOf(PermissionDeniedException);

    const msgFr = getUserErrorMessage(new Error(rawJson), 'fr');
    const msgEn = getUserErrorMessage(firebasePermError, 'en');
    expect(isTechnicalLeakMessage(msgFr)).toBe(false);
    expect(isTechnicalLeakMessage(msgEn)).toBe(false);
    expect(msgFr).not.toContain('Missing or insufficient permissions');
    expect(msgFr).not.toContain('{');
    expect(msgEn).not.toContain('permission-denied');
  });

  it('maps ZodError, auth errors, media errors, conflict errors, network/quota, and admin errors cleanly', () => {
    const schema = z.object({ website: z.string().max(10) });
    const parsed = schema.safeParse({ website: 'https://example.com/too-long' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const zodEx = toAppException(parsed.error);
      expect(zodEx).toBeInstanceOf(ValidationException);
      expect(zodEx.getUserMessage('fr')).toContain('website');
    }

    expect(toAppException({ code: 'auth/popup-closed-by-user' })).toBeInstanceOf(AuthenticationException);
    expect(toAppException({ code: 'auth/popup-closed-by-user' }).code).toBe('POPUP_CLOSED');
    expect(toAppException({ code: 'auth/popup-blocked' }).code).toBe('POPUP_BLOCKED');
    expect(toAppException({ code: 'auth/unauthorized-domain' }).code).toBe('UNAUTHORIZED_DOMAIN');
    expect(toAppException({ code: 'auth/account-exists-with-different-credential' }).code).toBe(
      'ACCOUNT_EXISTS_DIFFERENT_CREDENTIAL',
    );
    expect(toAppException({ code: 'auth/invalid-credential' }).code).toBe('INVALID_CREDENTIALS');
    expect(toAppException({ code: 'auth/invalid-login-credentials' }).code).toBe('INVALID_CREDENTIALS');
    expect(toAppException({ code: 'auth/operation-not-allowed' }).code).toBe('EMAIL_AUTH_DISABLED');
    expect(toAppException({ code: 'auth/credential-already-in-use' }).code).toBe('GOOGLE_ALREADY_LINKED');

    expect(toAppException(new Error('IMAGE_FILE_TOO_LARGE'))).toBeInstanceOf(MediaUploadException);
    expect(toAppException(new Error('DUPLICATE_APPLICATION'))).toBeInstanceOf(ConflictException);
    expect(toAppException(new Error('CANNOT_MESSAGE_SELF')).code).toBe('CANNOT_MESSAGE_SELF');
    expect(toAppException({ code: 'not-found' })).toBeInstanceOf(ResourceNotFoundException);
    expect(toAppException({ code: 'resource-exhausted' })).toBeInstanceOf(QuotaExceededException);
    expect(toAppException({ code: 'unavailable' })).toBeInstanceOf(NetworkException);
    expect(toAppException({ code: 'FIREBASE_ADMIN_NOT_CONFIGURED' })).toBeInstanceOf(NetworkException);
    expect(toAppException({ code: 'HTTP_503' })).toBeInstanceOf(NetworkException);
    expect(toAppException(new Error('ADMIN_AUTH_REQUIRED'))).toBeInstanceOf(AdminAccessException);
  });

  it('detects and suppresses technical leak strings in getUserErrorMessage', () => {
    expect(isTechnicalLeakMessage('{"error":"Missing or insufficient permissions."}')).toBe(true);
    expect(isTechnicalLeakMessage('FirebaseError: auth/internal-error')).toBe(true);
    expect(isTechnicalLeakMessage('firestore/permission-denied')).toBe(true);
    expect(isTechnicalLeakMessage('Votre profil entreprise a été enregistré.')).toBe(false);

    const leakedFallback = getUserErrorMessage(
      new AppException({
        code: 'FIRESTORE_ERROR',
        userMessageFr: 'FirebaseError: permission-denied at companies/123',
        userMessageEn: 'Missing or insufficient permissions.',
      }),
      'fr',
      'Action impossible pour le moment.',
      'Action unavailable right now.',
    );
    expect(leakedFallback).toBe('Action impossible pour le moment.');
  });
});

describe('Company Profile Creation & Atomic Batch Persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBatchCommit.mockResolvedValue(undefined);
    mockUpdateDoc.mockResolvedValue(undefined);
    mockAuthState.currentUser = {
      uid: 'owner_123',
      email: 'founder@impact.cg',
      emailVerified: true,
      reload: vi.fn().mockResolvedValue(undefined),
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { email_verified: true } }),
      getIdToken: vi.fn().mockResolvedValue('fresh-token'),
    };
  });

  it('validates website max length (300) aligned with Firestore security rules', () => {
    const valid = companySchema.safeParse({
      name: 'Impact Tech',
      industry: 'Technologies',
      country: 'Congo',
      city: 'Brazzaville',
      description: 'Une entreprise innovante spécialisée dans les services numériques.',
      website: 'https://impact-tech.cg',
      visibility: 'public',
      status: 'published',
    });
    expect(valid.success).toBe(true);

    const tooLongWebsite = companySchema.safeParse({
      name: 'Impact Tech',
      industry: 'Technologies',
      country: 'Congo',
      city: 'Brazzaville',
      description: 'Une entreprise innovante spécialisée dans les services numériques.',
      website: `https://example.com/${'a'.repeat(300)}`,
      visibility: 'public',
      status: 'published',
    });
    expect(tooLongWebsite.success).toBe(false);
  });

  it('creates company and owner membership atomically via writeBatch with valid slug fallback and token refresh', async () => {
    const getIdTokenMock = vi.fn().mockResolvedValue('refreshed-jwt');
    mockAuthState.currentUser = {
      uid: 'owner_123',
      email: 'founder@impact.cg',
      emailVerified: true,
      reload: vi.fn().mockResolvedValue(undefined),
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { email_verified: false } }),
      getIdToken: getIdTokenMock,
    };

    await saveCompany(
      'comp_9988',
      {
        ownerUid: 'owner_123',
        name: 'A+',
        slug: '',
        logoUrl: '',
        industry: 'IT',
        size: '1-10',
        country: 'Congo',
        city: 'Brazzaville',
        description: 'Atelier logiciel',
        website: 'https://aplus.cg',
        publicEmail: 'contact@aplus.cg',
        visibility: 'public',
        status: 'published',
      },
      true,
      'Alice Founder',
      'founder@impact.cg',
    );

    expect(getIdTokenMock).toHaveBeenCalledWith(true);
    expect(mockWriteBatch).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    const [companyRef, companyPayload] = mockBatchSet.mock.calls[0];
    expect(companyRef.path).toBe('companies/comp_9988');
    expect(companyPayload).toMatchObject({
      companyId: 'comp_9988',
      ownerUid: 'owner_123',
      name: 'A+',
      industry: 'IT',
      country: 'Congo',
      city: 'Brazzaville',
      verified: false,
      viewsCount: 0,
      visibility: 'public',
      status: 'published',
    });
    expect(companyPayload.slug.length).toBeGreaterThanOrEqual(2);
    expect(companyPayload.slug).toContain('9988');

    const [memberRef, memberPayload] = mockBatchSet.mock.calls[1];
    expect(memberRef.path).toBe('companyMembers/comp_9988_owner_123');
    expect(memberPayload).toEqual(
      expect.objectContaining({
        membershipId: 'comp_9988_owner_123',
        companyId: 'comp_9988',
        companyOwnerUid: 'owner_123',
        uid: 'owner_123',
        role: 'OWNER',
        status: 'active',
        displayName: 'Alice Founder',
        email: 'founder@impact.cg',
      }),
    );
  });

  it('rejects unauthenticated sessions and allows signed-in users without emailVerified to create companies atomically', async () => {
    mockAuthState.currentUser = null;
    await expect(
      saveCompany(
        'comp_1001',
        {
          ownerUid: 'owner_123',
          name: 'Horizon',
          slug: 'horizon',
          logoUrl: '',
          industry: 'Conseil',
          size: '1-10',
          country: 'Congo',
          city: 'Pointe-Noire',
          description: '',
          website: '',
          publicEmail: '',
          visibility: 'public',
          status: 'draft',
        },
        true,
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(mockBatchCommit).not.toHaveBeenCalled();

    mockAuthState.currentUser = {
      uid: 'owner_123',
      email: 'founder@impact.cg',
      emailVerified: false,
      reload: vi.fn().mockResolvedValue(undefined),
    };
    await expect(
      saveCompany(
        'comp_1001',
        {
          ownerUid: 'owner_123',
          name: 'Horizon',
          slug: 'horizon',
          logoUrl: '',
          industry: 'Conseil',
          size: '1-10',
          country: 'Congo',
          city: 'Pointe-Noire',
          description: '',
          website: '',
          publicEmail: '',
          visibility: 'public',
          status: 'draft',
        },
        true,
      ),
    ).resolves.toBeUndefined();
    expect(mockBatchSet).toHaveBeenCalledTimes(2);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('throws MediaUploadException when logoUrl exceeds Firestore 200k limit and converts permission-denied cleanly', async () => {
    await expect(
      saveCompany(
        'comp_1002',
        {
          ownerUid: 'owner_123',
          name: 'Horizon',
          slug: 'horizon',
          logoUrl: 'x'.repeat(200_001),
          industry: 'Conseil',
          size: '1-10',
          country: 'Congo',
          city: 'Pointe-Noire',
          description: '',
          website: '',
          publicEmail: '',
          visibility: 'public',
          status: 'draft',
        },
        true,
      ),
    ).rejects.toBeInstanceOf(MediaUploadException);

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBatchCommit.mockRejectedValueOnce(
      Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }),
    );

    try {
      await saveCompany(
        'comp_1003',
        {
          ownerUid: 'owner_123',
          name: 'Horizon Tech',
          slug: 'horizon-tech',
          logoUrl: '',
          industry: 'Technologie',
          size: '11-50',
          country: 'Congo',
          city: 'Brazzaville',
          description: 'Description valide',
          website: '',
          publicEmail: '',
          visibility: 'public',
          status: 'published',
        },
        true,
      );
      expect.unreachable('Expected PermissionDeniedException');
    } catch (error) {
      expect(error).toBeInstanceOf(PermissionDeniedException);
      const userMsg = getUserErrorMessage(error, 'fr');
      expect(isTechnicalLeakMessage(userMsg)).toBe(false);
      expect(userMsg).not.toContain('Missing or insufficient permissions');
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

describe('Auth API Health Check & 503 Fallback Metadata', () => {
  beforeEach(() => {
    resetServerAuthAvailabilityCache();
    vi.restoreAllMocks();
  });

  it('returns false from isServerAuthAvailable when /api/health reports firebaseAdminConfigured: false', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, firebaseAdminConfigured: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const available = await isServerAuthAvailable();
    expect(available).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Subsequent call uses cached result without re-fetching
    expect(await isServerAuthAvailable()).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns true from isServerAuthAvailable when /api/health reports firebaseAdminConfigured: true', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, firebaseAdminConfigured: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(isServerAuthAvailable()).resolves.toBe(true);
  });

  it('preserves 503 status and FIREBASE_ADMIN_NOT_CONFIGURED error code on NetworkException for client fallback', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'FIREBASE_ADMIN_NOT_CONFIGURED' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    try {
      await registerWithPasswordApi({
        firstName: 'Jean',
        lastName: 'Dupont',
        email: 'jean@impact.cg',
        password: 'StrongPassword123!',
        termsAccepted: true,
      });
      expect.unreachable('Expected NetworkException');
    } catch (err) {
      expect(err).toBeInstanceOf(NetworkException);
      expect((err as NetworkException).code).toBe('NETWORK_UNAVAILABLE');
      expect((err as NetworkException).technicalDetails).toMatchObject({
        error: 'FIREBASE_ADMIN_NOT_CONFIGURED',
        status: 503,
      });
    }
  });
});
