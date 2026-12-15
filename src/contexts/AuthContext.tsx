import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  linkWithPopup,
  linkWithRedirect,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  runTransaction,
  updateDoc,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureFreshVerifiedSession,
  handleFirestoreError,
  OperationType,
} from '../services/firebase/config';
import type { UserAccount, ProfileType } from '../types/domain';
import { BOOTSTRAP_ADMIN_EMAIL } from '../utils/i18n';
import { hashAdminPassphrase, verifyAdminPassphrase } from '../utils/adminCrypto';
import {
  clearMemoryE2eeCache,
  ensureUserMessagingKeys,
} from '../services/messaging/e2eeService';
import {
  evaluatePasswordStrength,
  isServerAuthAvailable,
  linkGoogleApi,
  loginWithGoogleApi,
  loginWithPasswordApi,
  logoutApi,
  registerWithPasswordApi,
  requestPasswordResetApi,
  resetServerAuthAvailabilityCache,
} from '../services/auth/jwtAuthService';
import {
  AdminAccessException,
  AuthenticationException,
  toAppException,
} from '../utils/exceptions';
import { resetStorageAvailabilityCache } from '../services/profiles/profileService';

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  loading: boolean;
  isAdmin: boolean;
  isAdminSessionUnlocked: boolean;
  adminCredentialConfigured: boolean | null;
  isEmailVerified: boolean;
  isAccountVerified: boolean;
  signInWithGoogle: () => Promise<User>;
  registerWithEmailPassword: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
    preferredLanguage?: 'fr' | 'en';
    termsAccepted: true;
  }) => Promise<{ user: User; emailVerificationSent: boolean }>;
  signInWithEmailPassword: (input: {
    email: string;
    password: string;
  }) => Promise<{ user: User; emailVerified: boolean }>;
  resendVerificationEmail: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  linkGoogleToAccount: () => Promise<User>;
  signInWithLinkedGoogle: () => Promise<User>;
  reloadUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  verifyAndUnlockAdmin: (params: { email: string; password: string }) => Promise<void>;
  setupAndUnlockAdminPassphrase: (params: { email: string; passphrase: string }) => Promise<void>;
  changeAdminPassphrase: (params: { currentPassphrase: string; newPassphrase: string }) => Promise<void>;
  resetAndSetAdminPassphrase: (params: { email: string; newPassphrase: string }) => Promise<void>;
  changeFirebaseAuthPassword: (params: { currentPassword: string; newPassword: string }) => Promise<void>;
  resetAdminPassphrase: () => Promise<void>;
  lockAdminSession: () => void;
  ensureUserAccountDoc: (
    user: User,
    overrides?: Partial<Pick<UserAccount, 'firstName' | 'lastName' | 'phone' | 'preferredLanguage' | 'profileTypes'>>,
  ) => Promise<void>;
  updateOnboardingProgress: (step: number, completed: boolean, profileTypes?: ProfileType[]) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [adminDocLoading, setAdminDocLoading] = useState(false);
  const [adminDocData, setAdminDocData] = useState<{
    accessHash?: string;
    accessSalt?: string;
    accessIterations?: number;
  } | null>(null);
  const [adminUnlockedUid, setAdminUnlockedUid] = useState<string | null>(null);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
  const [loading, setLoading] = useState(true);
  const pendingEnsureRef = useRef<Map<string, Promise<void>>>(new Map());
  const pendingEmailProfileRef = useRef<
    Map<string, Partial<Pick<UserAccount, 'firstName' | 'lastName' | 'phone' | 'preferredLanguage' | 'profileTypes'>>>
  >(new Map());

  const ensureUserAccountDoc = useCallback(
    async (
      user: User,
      overrides?: Partial<Pick<UserAccount, 'firstName' | 'lastName' | 'phone' | 'preferredLanguage' | 'profileTypes'>>,
    ) => {
      if (!user) return;

      const inflight = pendingEnsureRef.current.get(user.uid);
      if (inflight) {
        await inflight.catch(() => undefined);
        if (!overrides) return;
      }

      const userPath = `users/${user.uid}`;
      const task = (async () => {
        let pendingOverrides: Partial<
          Pick<UserAccount, 'firstName' | 'lastName' | 'phone' | 'preferredLanguage' | 'profileTypes'>
        > = {};
        const normalizedEmail = (user.email || '').trim().toLowerCase();
        const emailScopedOverrides = normalizedEmail
          ? pendingEmailProfileRef.current.get(normalizedEmail)
          : undefined;
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            const raw = window.localStorage.getItem(`impact_pending_user_${user.uid}`);
            if (raw) {
              pendingOverrides = JSON.parse(raw) as typeof pendingOverrides;
            }
          }
        } catch {
          // Ignore unreadable localStorage cache
        }
        const mergedOverrides = {
          ...pendingOverrides,
          ...emailScopedOverrides,
          ...overrides,
        };

        try {
          const ref = doc(db, 'users', user.uid);
          await runTransaction(db, async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists()) {
              const nameParts = (user.displayName || '').trim().split(/\s+/);
              const firstName = (mergedOverrides?.firstName || nameParts[0] || 'Membre').slice(0, 80);
              const lastName = (mergedOverrides?.lastName || nameParts.slice(1).join(' ') || 'Impact Connect').slice(0, 80);
              tx.set(ref, {
                uid: user.uid,
                firstName,
                lastName,
                email: (user.email || 'user@impactconnect.local').slice(0, 160),
                phone: (mergedOverrides?.phone || '').slice(0, 40),
                preferredLanguage: mergedOverrides?.preferredLanguage || 'fr',
                accountStatus: 'active',
                profileTypes:
                  mergedOverrides?.profileTypes && mergedOverrides.profileTypes.length > 0
                    ? mergedOverrides.profileTypes
                    : ['professional'],
                onboardingStep: 1,
                onboardingCompleted: false,
                termsAccepted: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else if (mergedOverrides?.firstName || mergedOverrides?.lastName || mergedOverrides?.phone) {
              const existing = snap.data() as Partial<UserAccount>;
              const hasPlaceholderNames =
                existing.firstName === 'Membre' && existing.lastName === 'Impact Connect';
              if (hasPlaceholderNames) {
                tx.update(ref, {
                  ...(mergedOverrides.firstName ? { firstName: mergedOverrides.firstName.slice(0, 80) } : {}),
                  ...(mergedOverrides.lastName ? { lastName: mergedOverrides.lastName.slice(0, 80) } : {}),
                  ...(mergedOverrides.phone ? { phone: mergedOverrides.phone.slice(0, 40) } : {}),
                  ...(mergedOverrides.preferredLanguage
                    ? { preferredLanguage: mergedOverrides.preferredLanguage }
                    : {}),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          });
          if (normalizedEmail) {
            pendingEmailProfileRef.current.delete(normalizedEmail);
          }
          try {
            if (typeof window !== 'undefined' && window.localStorage) {
              window.localStorage.removeItem(`impact_pending_user_${user.uid}`);
            }
          } catch {
            // Ignore localStorage cleanup errors
          }

          if (user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
            await ensureFreshVerifiedSession().catch(() => undefined);
            const adminRef = doc(db, 'admins', user.uid);
            const adminSnap = await getDoc(adminRef);
            if (!adminSnap.exists()) {
              await setDoc(adminRef, {
                uid: user.uid,
                email: user.email.slice(0, 160),
                role: 'SUPER_ADMIN',
                createdAt: serverTimestamp(),
              });
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, userPath);
        } finally {
          pendingEnsureRef.current.delete(user.uid);
        }
      })();

      pendingEnsureRef.current.set(user.uid, task);
      return task;
    },
    [],
  );

  const assertAccountActive = useCallback(async (uid: string) => {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists() && (snap.data() as Partial<UserAccount>)?.accountStatus === 'suspended') {
      await firebaseSignOut(auth);
      throw new AuthenticationException(
        'ACCOUNT_SUSPENDED',
        'Votre compte est actuellement suspendu. Contactez un administrateur.',
        'Your account is currently suspended. Please contact an administrator.',
        403,
      );
    }
  }, []);

  useEffect(() => {
    let unsubUserDoc: (() => void) | undefined;
    let unsubAdminDoc: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      resetStorageAvailabilityCache();
      setFirebaseUser(user);
      setEmailVerifiedState(Boolean(user?.emailVerified));
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = undefined;
      }
      if (unsubAdminDoc) {
        unsubAdminDoc();
        unsubAdminDoc = undefined;
      }

      if (!user) {
        clearMemoryE2eeCache();
        setUserAccount(null);
        setIsAdminDoc(false);
        setAdminDocLoading(false);
        setAdminDocData(null);
        setAdminUnlockedUid(null);
        setEmailVerifiedState(false);
        setLoading(false);
        return;
      }

      setAdminUnlockedUid((prev) => (prev === user.uid ? prev : null));
      setAdminDocLoading(true);
      void ensureUserMessagingKeys(user.uid).catch(() => undefined);

      if (user.emailVerified && typeof user.getIdTokenResult === 'function' && typeof user.getIdToken === 'function') {
        try {
          const tokenRes = await user.getIdTokenResult();
          if (!tokenRes?.claims?.email_verified) {
            await user.getIdToken(true);
          }
        } catch {
          // Non-blocking refresh attempt
        }
      }
      try {
        await ensureUserAccountDoc(user);
      } catch {
        // handled inside ensureUserAccountDoc
      }

      unsubUserDoc = onSnapshot(
        doc(db, 'users', user.uid),
        (snapshot) => {
          if (snapshot.exists()) {
            const acct = snapshot.data() as UserAccount;
            if (acct.accountStatus === 'suspended') {
              setUserAccount(null);
              setLoading(false);
              void firebaseSignOut(auth);
              return;
            }
            setUserAccount(acct);
          } else {
            setUserAccount(null);
          }
          setLoading(false);
        },
        (error) => {
          setLoading(false);
          console.error('User account listener error:', error);
        },
      );

      unsubAdminDoc = onSnapshot(
        doc(db, 'admins', user.uid),
        (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data() as {
              accessHash?: string;
              accessSalt?: string;
              accessIterations?: number;
            };
            setIsAdminDoc(true);
            setAdminDocData(data);
          } else {
            setIsAdminDoc(false);
            setAdminDocData(null);
          }
          setAdminDocLoading(false);
        },
        () => {
          setIsAdminDoc(false);
          setAdminDocData(null);
          setAdminDocLoading(false);
        },
      );
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
      if (unsubAdminDoc) unsubAdminDoc();
    };
  }, [ensureUserAccountDoc]);

  const GOOGLE_REDIRECT_PENDING_KEY = 'impact_google_redirect_pending';

  const canAttemptMobileRedirectFallback = (err: unknown): boolean => {
    if (typeof window === 'undefined') return false;
    // Never redirect inside an embedded iframe (preview domains aren't always allowlisted for OAuth redirect)
    try {
      if (window.self !== window.top) return false;
    } catch {
      return false;
    }
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '').toLowerCase()
        : '';
    const isPopupBlocked =
      code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment';
    if (!isPopupBlocked) return false;
    try {
      if (window.sessionStorage?.getItem(GOOGLE_REDIRECT_PENDING_KEY) === '1') {
        return false;
      }
    } catch {
      // Ignore sessionStorage errors
    }
    return true;
  };

  const finalizeGoogleAuthUser = useCallback(
    async (user: User, reloadFirst = false): Promise<User> => {
      if (reloadFirst) {
        await user.reload();
      }
      if (await isServerAuthAvailable()) {
        try {
          const idToken = await user.getIdToken(reloadFirst);
          await (reloadFirst ? linkGoogleApi(idToken) : loginWithGoogleApi(idToken));
        } catch (err) {
          const mapped = toAppException(err);
          if (mapped.code === 'ACCOUNT_SUSPENDED' || mapped.code === 'EMAIL_NOT_VERIFIED') {
            await firebaseSignOut(auth);
            throw mapped;
          }
          resetServerAuthAvailabilityCache();
        }
      }
      await ensureUserAccountDoc(user);
      await assertAccountActive(user.uid);
      setFirebaseUser(user);
      setEmailVerifiedState(Boolean(user.emailVerified));
      return user;
    },
    [assertAccountActive, ensureUserAccountDoc],
  );

  useEffect(() => {
    let active = true;
    const processRedirectResult = async () => {
      let wasPending = false;
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          wasPending = window.sessionStorage.getItem(GOOGLE_REDIRECT_PENDING_KEY) === '1';
        }
      } catch {
        // Ignore sessionStorage read error
      }
      try {
        const res = await getRedirectResult(auth);
        if (!active) return;
        if (res?.user) {
          await finalizeGoogleAuthUser(res.user);
        }
      } catch {
        // Non-blocking: onAuthStateChanged or explicit user retry handles any fallback
      } finally {
        if (wasPending) {
          try {
            window.sessionStorage?.removeItem(GOOGLE_REDIRECT_PENDING_KEY);
          } catch {
            // Ignore sessionStorage cleanup error
          }
        }
      }
    };
    void processRedirectResult();
    return () => {
      active = false;
    };
  }, [finalizeGoogleAuthUser]);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      return await finalizeGoogleAuthUser(cred.user);
    } catch (err) {
      if (canAttemptMobileRedirectFallback(err)) {
        try {
          window.sessionStorage?.setItem(GOOGLE_REDIRECT_PENDING_KEY, '1');
        } catch {
          // Ignore sessionStorage error
        }
        await signInWithRedirect(auth, provider);
        return new Promise<User>(() => undefined);
      }
      throw err;
    }
  };

  const registerWithEmailPassword = async (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
    preferredLanguage?: 'fr' | 'en';
    termsAccepted: true;
  }) => {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (!evaluatePasswordStrength(input.password).valid) {
      throw new AuthenticationException(
        'WEAK_PASSWORD',
        'Le mot de passe ne respecte pas encore tous les critères de sécurité.',
        'Password does not meet all security requirements yet.',
        400,
      );
    }

    let registeredUser: User | null = null;
    const regOverrides = {
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      phone: input.phone?.trim() || '',
      preferredLanguage: input.preferredLanguage || ('fr' as const),
    };
    pendingEmailProfileRef.current.set(normalizedEmail, regOverrides);

    if (await isServerAuthAvailable()) {
      try {
        const res = await registerWithPasswordApi({ ...input, email: normalizedEmail });
        const cred = await signInWithCustomToken(auth, res.customToken);
        registeredUser = cred.user;
      } catch (apiErr) {
        const mapped = toAppException(apiErr);
        const nonFallbackCodes = new Set([
          'EMAIL_ALREADY_EXISTS',
          'WEAK_PASSWORD',
          'INVALID_EMAIL',
          'VALIDATION_ERROR',
          'TOO_MANY_REQUESTS',
          'EMAIL_AUTH_DISABLED',
        ]);
        if (nonFallbackCodes.has(mapped.code)) {
          pendingEmailProfileRef.current.delete(normalizedEmail);
          throw mapped;
        }
        resetServerAuthAvailabilityCache();
      }
    }

    if (!registeredUser) {
      try {
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, input.password);
        const displayName = `${regOverrides.firstName} ${regOverrides.lastName}`.trim();
        if (displayName) {
          await updateProfile(cred.user, { displayName }).catch(() => undefined);
        }
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(
              `impact_pending_user_${cred.user.uid}`,
              JSON.stringify(regOverrides),
            );
          }
        } catch {
          // Ignore localStorage unavailability
        }
        registeredUser = cred.user;
      } catch (clientErr) {
        pendingEmailProfileRef.current.delete(normalizedEmail);
        throw clientErr;
      }
    }

    await ensureUserAccountDoc(registeredUser, regOverrides).catch(() => undefined);

    let emailVerificationSent = false;
    try {
      await sendEmailVerification(registeredUser);
      emailVerificationSent = true;
    } catch {
      // Verification email can still be re-requested later from dashboard
    }

    setFirebaseUser(registeredUser);
    setEmailVerifiedState(Boolean(registeredUser.emailVerified));

    return {
      user: registeredUser,
      emailVerificationSent,
    };
  };

  const signInWithEmailPassword = async (input: { email: string; password: string }) => {
    const normalizedEmail = input.email.trim().toLowerCase();
    if (await isServerAuthAvailable()) {
      try {
        const res = await loginWithPasswordApi({ email: normalizedEmail, password: input.password });
        if (res.customToken) {
          const cred = await signInWithCustomToken(auth, res.customToken);
          await ensureUserAccountDoc(cred.user);
          await assertAccountActive(cred.user.uid);
          setFirebaseUser(cred.user);
          setEmailVerifiedState(Boolean(cred.user.emailVerified));
          return {
            user: cred.user,
            emailVerified: Boolean(cred.user.emailVerified),
          };
        }
      } catch (apiErr) {
        const appErr = toAppException(apiErr);
        if (
          appErr.code === 'INVALID_CREDENTIALS' ||
          appErr.code === 'ACCOUNT_DISABLED' ||
          appErr.code === 'ACCOUNT_SUSPENDED' ||
          appErr.code === 'TOO_MANY_REQUESTS' ||
          appErr.code === 'EMAIL_AUTH_DISABLED'
        ) {
          throw appErr;
        }
        resetServerAuthAvailabilityCache();
      }
    }

    const cred = await signInWithEmailAndPassword(auth, normalizedEmail, input.password);
    await ensureUserAccountDoc(cred.user);
    await assertAccountActive(cred.user.uid);
    setFirebaseUser(cred.user);
    setEmailVerifiedState(Boolean(cred.user.emailVerified));
    return {
      user: cred.user,
      emailVerified: Boolean(cred.user.emailVerified),
    };
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) {
      throw new AuthenticationException(
        'UNAUTHENTICATED',
        'Votre session a expiré. Veuillez vous reconnecter.',
        'Your session has expired. Please sign in again.',
      );
    }
    await sendEmailVerification(auth.currentUser);
  };

  const sendPasswordReset = async (email: string) => {
    const normalized = email.trim().toLowerCase();
    try {
      await sendPasswordResetEmail(auth, normalized);
    } catch (err) {
      const mapped = toAppException(err);
      if (mapped.code === 'INVALID_EMAIL' || mapped.code === 'TOO_MANY_REQUESTS') {
        throw mapped;
      }
      if (await isServerAuthAvailable()) {
        await requestPasswordResetApi(normalized);
      } else {
        throw mapped;
      }
    }
  };

  const linkGoogleToAccount = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const current = auth.currentUser;
    try {
      const cred = current
        ? await linkWithPopup(current, provider)
        : await signInWithPopup(auth, provider);
      return await finalizeGoogleAuthUser(cred.user, true);
    } catch (err) {
      if (canAttemptMobileRedirectFallback(err)) {
        try {
          window.sessionStorage?.setItem(GOOGLE_REDIRECT_PENDING_KEY, '1');
        } catch {
          // Ignore sessionStorage error
        }
        if (current) {
          await linkWithRedirect(current, provider);
        } else {
          await signInWithRedirect(auth, provider);
        }
        return new Promise<User>(() => undefined);
      }
      throw err;
    }
  };

  const signInWithLinkedGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      return await finalizeGoogleAuthUser(cred.user);
    } catch (err) {
      if (canAttemptMobileRedirectFallback(err)) {
        try {
          window.sessionStorage?.setItem(GOOGLE_REDIRECT_PENDING_KEY, '1');
        } catch {
          // Ignore sessionStorage error
        }
        await signInWithRedirect(auth, provider);
        return new Promise<User>(() => undefined);
      }
      throw err;
    }
  };

  const reloadUser = async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      await refreshed.getIdToken(true);
    }
    setEmailVerifiedState(Boolean(refreshed.emailVerified));
    setFirebaseUser(refreshed);
    await ensureUserAccountDoc(refreshed);
    return refreshed.emailVerified;
  };

  const signOut = async () => {
    setAdminUnlockedUid(null);
    let token: string | null = null;
    const serverReady = await isServerAuthAvailable();
    if (serverReady) {
      try {
        token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
      } catch {
        token = null;
      }
    }
    await Promise.allSettled([
      serverReady ? logoutApi(token) : Promise.resolve(),
      firebaseSignOut(auth),
    ]);
    resetStorageAvailabilityCache();
  };

  const lockAdminSession = useCallback(() => {
    setAdminUnlockedUid(null);
  }, []);

  const verifyAndUnlockAdmin = async ({ email, password }: { email: string; password: string }) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      throw new AdminAccessException(
        'ADMIN_INVALID_PASSWORD',
        'Veuillez saisir votre adresse email et votre mot de passe Super Admin.',
        'Please enter your email address and Super Admin password.',
        400,
      );
    }

    await ensureFreshVerifiedSession();
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new AdminAccessException(
        'ADMIN_AUTH_REQUIRED',
        'Veuillez vous connecter avec votre compte autorisé au préalable.',
        'Please sign in with your authorized account first.',
        401,
      );
    }

    if ((currentUser.email || '').toLowerCase() !== normalizedEmail) {
      throw new AdminAccessException(
        'ADMIN_EMAIL_MISMATCH',
        "L'adresse email saisie ne correspond pas à votre session connectée.",
        'The entered email does not match your signed-in session.',
        403,
      );
    }

    const adminRef = doc(db, 'admins', currentUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    if (!adminSnap.exists() && !isBootstrap) {
      throw new AdminAccessException(
        'ADMIN_NOT_AUTHORIZED',
        "Ce compte n'est pas autorisé à accéder à l'espace Super Admin.",
        'This account is not authorized to access the Super Admin space.',
        403,
      );
    }

    const existingData = adminSnap.exists()
      ? (adminSnap.data() as { accessHash?: string; accessSalt?: string; accessIterations?: number })
      : null;

    if (!existingData?.accessHash || !existingData?.accessSalt) {
      throw new AdminAccessException(
        'ADMIN_SETUP_REQUIRED',
        'Veuillez initialiser le mot de passe Super Admin avant de vous connecter.',
        'Please initialize the Super Admin password before signing in.',
        400,
      );
    }

    const valid = await verifyAdminPassphrase(
      password,
      existingData.accessSalt,
      existingData.accessHash,
      existingData.accessIterations,
    );
    if (!valid) {
      throw new AdminAccessException(
        'ADMIN_INVALID_PASSWORD',
        'Mot de passe Super Admin incorrect.',
        'Incorrect Super Admin password.',
        401,
      );
    }

    setAdminUnlockedUid(currentUser.uid);
  };

  const setupAndUnlockAdminPassphrase = async ({
    email,
    passphrase,
  }: {
    email: string;
    passphrase: string;
  }) => {
    await ensureFreshVerifiedSession();
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new AdminAccessException(
        'ADMIN_AUTH_REQUIRED',
        'Veuillez vous connecter avec votre compte autorisé au préalable.',
        'Please sign in with your authorized account first.',
        401,
      );
    }
    if ((currentUser.email || '').toLowerCase() !== email.trim().toLowerCase()) {
      throw new AdminAccessException(
        'ADMIN_EMAIL_MISMATCH',
        "L'adresse email saisie ne correspond pas à votre session connectée.",
        'The entered email does not match your signed-in session.',
        403,
      );
    }
    if (passphrase.length < 8) {
      throw new AdminAccessException(
        'ADMIN_PASSPHRASE_TOO_SHORT',
        'Le mot de passe Super Admin doit contenir au moins 8 caractères.',
        'Super Admin password must contain at least 8 characters.',
        400,
      );
    }

    const adminRef = doc(db, 'admins', currentUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    if (!adminSnap.exists() && !isBootstrap) {
      throw new AdminAccessException(
        'ADMIN_NOT_AUTHORIZED',
        "Ce compte n'est pas autorisé à accéder à l'espace Super Admin.",
        'This account is not authorized to access the Super Admin space.',
        403,
      );
    }

    const existingData = adminSnap.exists()
      ? (adminSnap.data() as { accessHash?: string; accessSalt?: string })
      : null;
    if (existingData?.accessHash && existingData?.accessSalt) {
      throw new AdminAccessException(
        'ADMIN_ALREADY_CONFIGURED',
        'Un mot de passe Super Admin est déjà configuré pour ce compte.',
        'A Super Admin password is already configured for this account.',
        409,
      );
    }

    const creds = await hashAdminPassphrase(passphrase);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        uid: currentUser.uid,
        email: (currentUser.email || email.trim()).slice(0, 160),
        role: 'SUPER_ADMIN',
        ...creds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(adminRef, {
        ...creds,
        updatedAt: serverTimestamp(),
      });
    }

    setIsAdminDoc(true);
    setAdminDocData(creds);
    setAdminUnlockedUid(currentUser.uid);
  };

  const resetAndSetAdminPassphrase = async ({
    email,
    newPassphrase,
  }: {
    email: string;
    newPassphrase: string;
  }) => {
    await ensureFreshVerifiedSession();
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new AdminAccessException(
        'ADMIN_AUTH_REQUIRED',
        'Veuillez vous connecter avec votre compte autorisé au préalable.',
        'Please sign in with your authorized account first.',
        401,
      );
    }
    if ((currentUser.email || '').toLowerCase() !== email.trim().toLowerCase()) {
      throw new AdminAccessException(
        'ADMIN_EMAIL_MISMATCH',
        "L'adresse email saisie ne correspond pas à votre session connectée.",
        'The entered email does not match your signed-in session.',
        403,
      );
    }
    if (newPassphrase.length < 8) {
      throw new AdminAccessException(
        'ADMIN_PASSPHRASE_TOO_SHORT',
        'Le nouveau mot de passe Super Admin doit contenir au moins 8 caractères.',
        'New Super Admin password must contain at least 8 characters.',
        400,
      );
    }

    const adminRef = doc(db, 'admins', currentUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    if (!adminSnap.exists() && !isBootstrap) {
      throw new AdminAccessException(
        'ADMIN_NOT_AUTHORIZED',
        "Ce compte n'est pas autorisé à accéder à l'espace Super Admin.",
        'This account is not authorized to access the Super Admin space.',
        403,
      );
    }

    const creds = await hashAdminPassphrase(newPassphrase);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        uid: currentUser.uid,
        email: (currentUser.email || email.trim()).slice(0, 160),
        role: 'SUPER_ADMIN',
        ...creds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(adminRef, {
        ...creds,
        updatedAt: serverTimestamp(),
      });
    }

    setIsAdminDoc(true);
    setAdminDocData(creds);
    setAdminUnlockedUid(currentUser.uid);
  };

  const changeAdminPassphrase = async ({
    currentPassphrase,
    newPassphrase,
  }: {
    currentPassphrase: string;
    newPassphrase: string;
  }) => {
    await ensureFreshVerifiedSession();
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new AdminAccessException(
        'ADMIN_AUTH_REQUIRED',
        'Veuillez vous connecter avec votre compte autorisé au préalable.',
        'Please sign in with your authorized account first.',
        401,
      );
    }
    if (newPassphrase.length < 8) {
      throw new AdminAccessException(
        'ADMIN_PASSPHRASE_TOO_SHORT',
        'Le nouveau mot de passe Super Admin doit contenir au moins 8 caractères.',
        'New Super Admin password must contain at least 8 characters.',
        400,
      );
    }

    const adminRef = doc(db, 'admins', currentUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    if (!adminSnap.exists() && !isBootstrap) {
      throw new AdminAccessException(
        'ADMIN_NOT_AUTHORIZED',
        "Ce compte n'est pas autorisé à accéder à l'espace Super Admin.",
        'This account is not authorized to access the Super Admin space.',
        403,
      );
    }

    const existingData = adminSnap.exists()
      ? (adminSnap.data() as { accessHash?: string; accessSalt?: string; accessIterations?: number })
      : null;

    if (existingData?.accessHash && existingData?.accessSalt) {
      const valid = await verifyAdminPassphrase(
        currentPassphrase,
        existingData.accessSalt,
        existingData.accessHash,
        existingData.accessIterations,
      );
      if (!valid) {
        throw new AdminAccessException(
          'ADMIN_INVALID_PASSWORD',
          'Le mot de passe Super Admin actuel est incorrect.',
          'Current Super Admin password is incorrect.',
          401,
        );
      }
    }

    const creds = await hashAdminPassphrase(newPassphrase);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        uid: currentUser.uid,
        email: (currentUser.email || '').slice(0, 160),
        role: 'SUPER_ADMIN',
        ...creds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(adminRef, {
        ...creds,
        updatedAt: serverTimestamp(),
      });
    }

    setIsAdminDoc(true);
    setAdminDocData(creds);
    setAdminUnlockedUid(currentUser.uid);
  };

  const changeFirebaseAuthPassword = async ({
    currentPassword,
    newPassword,
  }: {
    currentPassword: string;
    newPassword: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      throw new AuthenticationException(
        'UNAUTHENTICATED',
        'Veuillez vous reconnecter avant de modifier votre mot de passe.',
        'Please sign in again before changing your password.',
      );
    }
    if (!evaluatePasswordStrength(newPassword).valid) {
      throw new AuthenticationException(
        'WEAK_PASSWORD',
        'Le nouveau mot de passe doit contenir au moins 10 caractères avec majuscule, minuscule, chiffre et caractère spécial.',
        'New password must be at least 10 characters with uppercase, lowercase, digit, and special character.',
        400,
      );
    }
    const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
    await reauthenticateWithCredential(currentUser, credential);
    await updatePassword(currentUser, newPassword);
  };

  const resetAdminPassphrase = async () => {
    await ensureFreshVerifiedSession();
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new AdminAccessException(
        'ADMIN_AUTH_REQUIRED',
        'Veuillez vous connecter avec votre compte autorisé au préalable.',
        'Please sign in with your authorized account first.',
        401,
      );
    }
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    if (!isBootstrap && !isAdminDoc) {
      throw new AdminAccessException(
        'ADMIN_NOT_AUTHORIZED',
        "Ce compte n'est pas autorisé à accéder à l'espace Super Admin.",
        'This account is not authorized to access the Super Admin space.',
        403,
      );
    }
    const adminRef = doc(db, 'admins', currentUser.uid);
    const snap = await getDoc(adminRef);
    if (snap.exists()) {
      await deleteDoc(adminRef);
    }
    setAdminUnlockedUid(null);
    setAdminDocData(null);
  };

  const updateOnboardingProgress = async (
    step: number,
    completed: boolean,
    profileTypes?: ProfileType[],
  ) => {
    if (!firebaseUser) return;
    const userPath = `users/${firebaseUser.uid}`;
    try {
      if (!userAccount || userAccount.uid !== firebaseUser.uid) {
        await ensureUserAccountDoc(firebaseUser);
      }
      const payload: Record<string, unknown> = {
        onboardingStep: Math.min(10, Math.max(1, step)),
        onboardingCompleted: completed,
        updatedAt: serverTimestamp(),
      };
      if (profileTypes && profileTypes.length > 0) {
        payload.profileTypes = profileTypes;
      }
      await updateDoc(doc(db, 'users', firebaseUser.uid), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  };

  const isEmailVerified = Boolean(firebaseUser?.emailVerified || emailVerifiedState);
  const isAccountVerified = Boolean(isEmailVerified || userAccount?.adminVerified);
  const isAdmin = Boolean(
    isEmailVerified &&
      ((firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) || isAdminDoc),
  );
  const isAdminSessionUnlocked = Boolean(
    isAdmin && firebaseUser && adminUnlockedUid === firebaseUser.uid,
  );
  const adminCredentialConfigured = isAdmin
    ? adminDocLoading
      ? null
      : Boolean(adminDocData?.accessHash && adminDocData?.accessSalt)
    : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        loading,
        isAdmin,
        isAdminSessionUnlocked,
        adminCredentialConfigured,
        isEmailVerified,
        isAccountVerified,
        signInWithGoogle,
        registerWithEmailPassword,
        signInWithEmailPassword,
        resendVerificationEmail,
        sendPasswordReset,
        linkGoogleToAccount,
        signInWithLinkedGoogle,
        reloadUser,
        signOut,
        verifyAndUnlockAdmin,
        setupAndUnlockAdminPassphrase,
        changeAdminPassphrase,
        resetAndSetAdminPassphrase,
        changeFirebaseAuthPassword,
        resetAdminPassphrase,
        lockAdminSession,
        ensureUserAccountDoc,
        updateOnboardingProgress,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
