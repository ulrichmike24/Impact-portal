import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AuthenticationException,
  MediaUploadException,
  NetworkException,
  PermissionDeniedException,
  QuotaExceededException,
  getUserErrorMessage,
  isTechnicalLeakMessage,
  toAppException,
} from '../utils/exceptions';
import { isRasterImageFile, isSafeImageUrl } from '../utils/helpers';

const {
  mockUploadBytes,
  mockGetDownloadURL,
  mockStorageRef,
  mockUpdateDoc,
  mockDoc,
  mockServerTimestamp,
  mockAuthState,
} = vi.hoisted(() => {
  const uploadBytesFn = vi.fn();
  const getDownloadUrlFn = vi.fn();
  const storageRefFn = vi.fn((_storage: unknown, path: string) => ({ fullPath: path }));
  const updateDocFn = vi.fn();
  const docFn = vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}`, id, col }));
  const serverTimestampFn = vi.fn(() => ({ _type: 'serverTimestamp' }));
  const authState = {
    currentUser: {
      uid: 'user_upload_1',
      email: 'user@impact.cg',
      emailVerified: true,
      reload: vi.fn().mockResolvedValue(undefined),
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { email_verified: true } }),
      getIdToken: vi.fn().mockResolvedValue('token'),
    },
  };
  return {
    mockUploadBytes: uploadBytesFn,
    mockGetDownloadURL: getDownloadUrlFn,
    mockStorageRef: storageRefFn,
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
  writeBatch: vi.fn(),
}));

vi.mock('firebase/storage', () => ({
  getStorage: () => ({ maxUploadRetryTime: 2000, maxOperationRetryTime: 2000 }),
  connectStorageEmulator: vi.fn(),
  ref: (storageArg: unknown, path: string) => mockStorageRef(storageArg, path),
  uploadBytes: (refArg: unknown, data: unknown, meta?: unknown) => mockUploadBytes(refArg, data, meta),
  getDownloadURL: (refArg: unknown) => mockGetDownloadURL(refArg),
}));

import {
  resetStorageAvailabilityCache,
  updateProfilePhoto,
  uploadCompanyLogo,
  uploadPrivateCv,
  uploadProfileAvatar,
  uploadProjectImage,
} from '../services/profiles/profileService';
import { updateCompanyLogoUrl } from '../services/companies/companyService';

const FAKE_JPEG_DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';

function installCanvasAndWindowStubs() {
  const ctxStub = {
    fillStyle: '#FFFFFF',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  };
  const canvasStub = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ctxStub),
    toDataURL: vi.fn(() => FAKE_JPEG_DATA_URL),
    toBlob: vi.fn((cb: (blob: Blob | null) => void) => cb(new Blob(['jpeg'], { type: 'image/jpeg' }))),
  };

  vi.stubGlobal('window', {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  });
  vi.stubGlobal('document', {
    createElement: vi.fn(() => canvasStub),
  });
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({
      width: 1200,
      height: 800,
      close: vi.fn(),
    })),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), { status: 200 })),
  );
}

describe('Storage Error Mapping & Media File Guards', () => {
  it('maps Firebase Storage error codes cleanly and blocks storage/ technical leaks', () => {
    expect(toAppException({ code: 'storage/unauthorized' })).toBeInstanceOf(PermissionDeniedException);
    expect(toAppException({ code: 'storage/unauthenticated' })).toBeInstanceOf(AuthenticationException);
    expect(toAppException({ code: 'storage/quota-exceeded' })).toBeInstanceOf(QuotaExceededException);
    expect(toAppException({ code: 'storage/retry-limit-exceeded' })).toBeInstanceOf(NetworkException);
    expect(toAppException({ code: 'storage/bucket-not-found' })).toBeInstanceOf(MediaUploadException);
    expect(toAppException({ code: 'storage/project-not-found' })).toBeInstanceOf(MediaUploadException);

    expect(isTechnicalLeakMessage('FirebaseError: storage/unauthorized')).toBe(true);
    const msg = getUserErrorMessage({ code: 'storage/unauthorized', message: 'storage/unauthorized' }, 'fr');
    expect(isTechnicalLeakMessage(msg)).toBe(false);
    expect(msg).not.toContain('storage/');
  });

  it('validates raster image files and safe image URLs strictly', () => {
    expect(isRasterImageFile(new File(['a'], 'avatar.jpg', { type: 'image/jpeg' }))).toBe(true);
    expect(isRasterImageFile(new File(['a'], 'avatar.png', { type: '' }))).toBe(true);
    expect(isRasterImageFile(new File(['a'], 'IMG_1024.HEIC', { type: '' }))).toBe(true);
    expect(isRasterImageFile(new File(['a'], 'anim.gif', { type: 'image/gif' }))).toBe(true);
    expect(isRasterImageFile(new File(['<svg/>'], 'icon.svg', { type: 'image/svg+xml' }))).toBe(false);
    expect(isRasterImageFile(new File(['<svg/>'], 'icon.svg', { type: '' }))).toBe(false);
    expect(isRasterImageFile(new File(['a'], 'doc.pdf', { type: 'application/pdf' }))).toBe(false);

    expect(isSafeImageUrl(FAKE_JPEG_DATA_URL)).toBe(true);
    expect(isSafeImageUrl('https://firebasestorage.googleapis.com/v0/b/app/o/avatar.jpg')).toBe(true);
    expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('Photo, Logo, and CV Uploads + Session Fallback Caching', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStorageAvailabilityCache();
    installCanvasAndWindowStubs();
    mockUpdateDoc.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects oversized images (> 25 MB) and SVG files before processing', async () => {
    const huge = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(huge, 'size', { value: 26 * 1024 * 1024 });
    await expect(uploadProfileAvatar('user_upload_1', huge)).rejects.toMatchObject({
      code: 'MEDIA_FILE_TOO_LARGE',
    });

    const svg = new File(['<svg></svg>'], 'logo.svg', { type: '' });
    await expect(uploadCompanyLogo('user_upload_1', svg)).rejects.toMatchObject({
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });
  });

  it('uploads to Storage when available and falls back immediately on cached permanent Storage failures', async () => {
    mockUploadBytes.mockResolvedValueOnce(undefined);
    mockGetDownloadURL.mockResolvedValueOnce('https://firebasestorage.googleapis.com/v0/b/bucket/o/avatar.jpg');

    const imgFile = new File(['img'], 'photo.png', { type: 'image/png' });
    const url = await uploadProfileAvatar('user_upload_1', imgFile);
    expect(url).toBe('https://firebasestorage.googleapis.com/v0/b/bucket/o/avatar.jpg');
    expect(mockUploadBytes).toHaveBeenCalledTimes(1);

    // Simulate bucket-not-found: returns compressed data URL fallback and caches unavailability for session
    mockUploadBytes.mockRejectedValueOnce(Object.assign(new Error('Bucket missing'), { code: 'storage/bucket-not-found' }));
    const logoFallback = await uploadCompanyLogo('user_upload_1', imgFile);
    expect(logoFallback).toBe(FAKE_JPEG_DATA_URL);
    expect(mockUploadBytes).toHaveBeenCalledTimes(2);

    // Subsequent project upload skips Storage attempt completely (instant fallback)
    const projFallback = await uploadProjectImage('user_upload_1', 'proj_1', imgFile);
    expect(projFallback).toBe(FAKE_JPEG_DATA_URL);
    expect(mockUploadBytes).toHaveBeenCalledTimes(2);

    // Resetting cache allows trying Storage again
    resetStorageAvailabilityCache();
    mockUploadBytes.mockResolvedValueOnce(undefined);
    mockGetDownloadURL.mockResolvedValueOnce('https://firebasestorage.googleapis.com/v0/b/bucket/o/proj.jpg');
    const retried = await uploadProjectImage('user_upload_1', 'proj_1', imgFile);
    expect(retried).toBe('https://firebasestorage.googleapis.com/v0/b/bucket/o/proj.jpg');
    expect(mockUploadBytes).toHaveBeenCalledTimes(3);
  });

  it('validates CV types, obtains HTTPS download URLs, and maps Storage failure to MediaUploadException', async () => {
    const badFile = new File(['img'], 'photo.png', { type: 'image/png' });
    await expect(uploadPrivateCv('user_upload_1', badFile)).rejects.toMatchObject({
      code: 'UNSUPPORTED_MEDIA_TYPE',
    });

    const pdf = new File(['%PDF-1.4'], 'cv_jean.pdf', { type: 'application/pdf' });
    mockUploadBytes.mockResolvedValueOnce(undefined);
    mockGetDownloadURL.mockResolvedValueOnce('https://firebasestorage.googleapis.com/v0/b/bucket/o/cv.pdf?token=abc');
    await expect(uploadPrivateCv('user_upload_1', pdf)).resolves.toBe(
      'https://firebasestorage.googleapis.com/v0/b/bucket/o/cv.pdf?token=abc',
    );

    mockUploadBytes.mockRejectedValueOnce(Object.assign(new Error('No bucket'), { code: 'storage/bucket-not-found' }));
    await expect(uploadPrivateCv('user_upload_1', pdf)).rejects.toBeInstanceOf(MediaUploadException);
  });

  it('persists targeted profile photo and company logo updates cleanly within 200k rule limits', async () => {
    await expect(updateProfilePhoto('prof_1', 'x'.repeat(200_001))).rejects.toBeInstanceOf(MediaUploadException);
    await expect(updateCompanyLogoUrl('comp_1', 'x'.repeat(200_001))).rejects.toBeInstanceOf(MediaUploadException);

    await updateProfilePhoto('prof_1', FAKE_JPEG_DATA_URL);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'profiles/prof_1' }),
      expect.objectContaining({ photoUrl: FAKE_JPEG_DATA_URL }),
    );

    await updateCompanyLogoUrl('comp_1', FAKE_JPEG_DATA_URL);
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'companies/comp_1' }),
      expect.objectContaining({ logoUrl: FAKE_JPEG_DATA_URL }),
    );
  });
});
