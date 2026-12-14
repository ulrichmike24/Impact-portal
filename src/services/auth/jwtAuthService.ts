import { NetworkException, toAppException } from '../../utils/exceptions';

export interface AuthApiUser {
  uid: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  preferredLanguage: 'fr' | 'en';
  accountStatus: 'active' | 'suspended' | 'deletion_requested';
  profileTypes: string[];
  onboardingStep: number;
  onboardingCompleted: boolean;
  emailVerified: boolean;
}

export interface RegisterAccountResponse {
  ok: true;
  customToken: string;
  requiresEmailVerification: boolean;
  user: AuthApiUser;
}

export interface LoginAccountResponse {
  ok: true;
  customToken?: string;
  emailVerified: boolean;
  user: AuthApiUser;
}

export interface GoogleAuthResponse {
  ok: true;
  isNewUser?: boolean;
  user: AuthApiUser;
}

export function evaluatePasswordStrength(password: string) {
  const checks = {
    minLength: password.length >= 10 && password.length <= 128,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasDigit: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };
  return {
    valid: Object.values(checks).every(Boolean),
    checks,
  };
}

let serverAuthAvailablePromise: Promise<boolean> | null = null;

export async function isServerAuthAvailable(): Promise<boolean> {
  if (serverAuthAvailablePromise) {
    return serverAuthAvailablePromise;
  }

  serverAuthAvailablePromise = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 3000) : null;
    try {
      const response = await fetch('/api/health', {
        method: 'GET',
        signal: controller?.signal,
      });
      if (!response.ok) return false;
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        firebaseAdminConfigured?: boolean;
      };
      return Boolean(data.ok && data.firebaseAdminConfigured);
    } catch {
      return false;
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  })();

  return serverAuthAvailablePromise;
}

export function resetServerAuthAvailabilityCache(): void {
  serverAuthAvailablePromise = null;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
    });
  } catch (err) {
    throw new NetworkException(undefined, undefined, { operation: 'api_request', path }, err);
  }

  const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string } & T;
  if (!response.ok) {
    const serverCode = data.error || `HTTP_${response.status}`;
    throw toAppException(
      { code: serverCode, message: serverCode },
      {
        operation: 'api_request',
        path,
        technicalDetails: {
          error: serverCode,
          status: response.status,
          path,
        },
      },
    );
  }
  return data;
}

export async function registerWithPasswordApi(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  preferredLanguage?: 'fr' | 'en';
  termsAccepted: true;
}): Promise<RegisterAccountResponse> {
  return apiRequest<RegisterAccountResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginWithPasswordApi(
  input: { email: string; password: string } | { firebaseIdToken: string },
): Promise<LoginAccountResponse> {
  return apiRequest<LoginAccountResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginWithGoogleApi(firebaseIdToken: string): Promise<GoogleAuthResponse> {
  return apiRequest<GoogleAuthResponse>('/api/auth/google-login', {
    method: 'POST',
    body: JSON.stringify({ firebaseIdToken }),
  });
}

export async function linkGoogleApi(firebaseIdToken: string): Promise<GoogleAuthResponse> {
  return apiRequest<GoogleAuthResponse>('/api/auth/link-google', {
    method: 'POST',
    body: JSON.stringify({ firebaseIdToken }),
  });
}

export async function requestPasswordResetApi(email: string): Promise<void> {
  await apiRequest<{ ok: true }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function logoutApi(firebaseIdToken?: string | null): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: firebaseIdToken ? { Authorization: `Bearer ${firebaseIdToken}` } : undefined,
    });
  } catch {
    // Ignore network failure during logout
  }
}
