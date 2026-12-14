import { ZodError } from 'zod';

export type AppLanguage = 'fr' | 'en';

export type AppErrorCode =
  | 'PERMISSION_DENIED'
  | 'UNAUTHENTICATED'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_DISABLED'
  | 'ACCOUNT_CREATION_REQUIRED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_ALREADY_EXISTS'
  | 'WEAK_PASSWORD'
  | 'INVALID_EMAIL'
  | 'TOO_MANY_REQUESTS'
  | 'POPUP_CLOSED'
  | 'POPUP_BLOCKED'
  | 'UNAUTHORIZED_DOMAIN'
  | 'ACCOUNT_EXISTS_DIFFERENT_CREDENTIAL'
  | 'EMAIL_AUTH_DISABLED'
  | 'GOOGLE_ALREADY_LINKED'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DUPLICATE_APPLICATION'
  | 'CANNOT_MESSAGE_SELF'
  | 'QUOTA_EXCEEDED'
  | 'NETWORK_UNAVAILABLE'
  | 'MEDIA_FILE_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'MEDIA_PROCESSING_FAILED'
  | 'ADMIN_NOT_AUTHORIZED'
  | 'ADMIN_INVALID_PASSWORD'
  | 'ADMIN_EMAIL_MISMATCH'
  | 'ADMIN_PASSPHRASE_TOO_SHORT'
  | 'ADMIN_ALREADY_CONFIGURED'
  | 'ADMIN_SETUP_REQUIRED'
  | 'ADMIN_AUTH_REQUIRED'
  | 'FIRESTORE_ERROR'
  | 'UNKNOWN_ERROR';

export interface AppExceptionOptions {
  code: AppErrorCode;
  userMessageFr: string;
  userMessageEn: string;
  statusCode?: number;
  technicalDetails?: unknown;
  cause?: unknown;
}

export class AppException extends Error {
  public readonly code: AppErrorCode;
  public readonly userMessageFr: string;
  public readonly userMessageEn: string;
  public readonly statusCode: number;
  public readonly technicalDetails?: unknown;
  public readonly cause?: unknown;

  constructor(options: AppExceptionOptions) {
    super(options.code);
    this.name = new.target.name;
    this.code = options.code;
    this.userMessageFr = options.userMessageFr;
    this.userMessageEn = options.userMessageEn;
    this.statusCode = options.statusCode ?? 400;
    this.technicalDetails = options.technicalDetails;
    this.cause = options.cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public getUserMessage(lang: AppLanguage = 'fr'): string {
    return lang === 'fr' ? this.userMessageFr : this.userMessageEn;
  }
}

export class PermissionDeniedException extends AppException {
  constructor(
    userMessageFr = "Vous n'avez pas l'autorisation d'effectuer cette action. Vérifiez que votre compte et votre email sont bien validés.",
    userMessageEn = 'You do not have permission to perform this action. Please make sure your account and email are verified.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code: 'PERMISSION_DENIED',
      userMessageFr,
      userMessageEn,
      statusCode: 403,
      technicalDetails,
      cause,
    });
  }
}

export class AuthenticationException extends AppException {
  constructor(
    code: Extract<
      AppErrorCode,
      | 'UNAUTHENTICATED'
      | 'EMAIL_NOT_VERIFIED'
      | 'ACCOUNT_SUSPENDED'
      | 'ACCOUNT_DISABLED'
      | 'ACCOUNT_CREATION_REQUIRED'
      | 'INVALID_CREDENTIALS'
      | 'EMAIL_ALREADY_EXISTS'
      | 'WEAK_PASSWORD'
      | 'INVALID_EMAIL'
      | 'TOO_MANY_REQUESTS'
      | 'POPUP_CLOSED'
      | 'POPUP_BLOCKED'
      | 'UNAUTHORIZED_DOMAIN'
      | 'ACCOUNT_EXISTS_DIFFERENT_CREDENTIAL'
      | 'EMAIL_AUTH_DISABLED'
      | 'GOOGLE_ALREADY_LINKED'
    >,
    userMessageFr: string,
    userMessageEn: string,
    statusCode = 401,
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({ code, userMessageFr, userMessageEn, statusCode, technicalDetails, cause });
  }
}

export class ValidationException extends AppException {
  constructor(
    userMessageFr = 'Certaines informations saisies sont invalides ou incomplètes.',
    userMessageEn = 'Some entered details are invalid or incomplete.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code: 'VALIDATION_ERROR',
      userMessageFr,
      userMessageEn,
      statusCode: 400,
      technicalDetails,
      cause,
    });
  }
}

export class ResourceNotFoundException extends AppException {
  constructor(
    userMessageFr = "L'élément demandé est introuvable ou a été supprimé.",
    userMessageEn = 'The requested item could not be found or has been removed.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code: 'NOT_FOUND',
      userMessageFr,
      userMessageEn,
      statusCode: 404,
      technicalDetails,
      cause,
    });
  }
}

export class ConflictException extends AppException {
  constructor(
    code: Extract<AppErrorCode, 'CONFLICT' | 'DUPLICATE_APPLICATION' | 'CANNOT_MESSAGE_SELF'> = 'CONFLICT',
    userMessageFr = 'Cette action est en conflit avec des données existantes.',
    userMessageEn = 'This action conflicts with existing data.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code,
      userMessageFr,
      userMessageEn,
      statusCode: 409,
      technicalDetails,
      cause,
    });
  }
}

export class QuotaExceededException extends AppException {
  constructor(
    userMessageFr = 'Limite temporaire atteinte. Veuillez réessayer dans quelques instants.',
    userMessageEn = 'Temporary limit reached. Please try again in a few moments.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code: 'QUOTA_EXCEEDED',
      userMessageFr,
      userMessageEn,
      statusCode: 429,
      technicalDetails,
      cause,
    });
  }
}

export class NetworkException extends AppException {
  constructor(
    userMessageFr = 'Connexion momentanément indisponible. Vérifiez votre accès internet et réessayez.',
    userMessageEn = 'Connection temporarily unavailable. Please check your internet connection and try again.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code: 'NETWORK_UNAVAILABLE',
      userMessageFr,
      userMessageEn,
      statusCode: 503,
      technicalDetails,
      cause,
    });
  }
}

export class MediaUploadException extends AppException {
  constructor(
    code: Extract<AppErrorCode, 'MEDIA_FILE_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE' | 'MEDIA_PROCESSING_FAILED'>,
    userMessageFr: string,
    userMessageEn: string,
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code,
      userMessageFr,
      userMessageEn,
      statusCode: 400,
      technicalDetails,
      cause,
    });
  }
}

export class AdminAccessException extends AppException {
  constructor(
    code: Extract<
      AppErrorCode,
      | 'ADMIN_NOT_AUTHORIZED'
      | 'ADMIN_INVALID_PASSWORD'
      | 'ADMIN_EMAIL_MISMATCH'
      | 'ADMIN_PASSPHRASE_TOO_SHORT'
      | 'ADMIN_ALREADY_CONFIGURED'
      | 'ADMIN_SETUP_REQUIRED'
      | 'ADMIN_AUTH_REQUIRED'
    >,
    userMessageFr: string,
    userMessageEn: string,
    statusCode = 403,
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({ code, userMessageFr, userMessageEn, statusCode, technicalDetails, cause });
  }
}

export class FirestoreOperationException extends AppException {
  constructor(
    userMessageFr = "Une erreur est survenue lors de l'enregistrement des données. Veuillez réessayer.",
    userMessageEn = 'An error occurred while saving data. Please try again.',
    technicalDetails?: unknown,
    cause?: unknown
  ) {
    super({
      code: 'FIRESTORE_ERROR',
      userMessageFr,
      userMessageEn,
      statusCode: 500,
      technicalDetails,
      cause,
    });
  }
}

export function isAppException(error: unknown): error is AppException {
  return error instanceof AppException;
}

function extractErrorCodeAndMessage(error: unknown): { code: string; message: string } {
  if (typeof error === 'string') {
    return { code: error.trim(), message: error.trim() };
  }
  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const rawCode = typeof obj.code === 'string' ? obj.code.trim() : '';
    const rawMsg = typeof obj.message === 'string' ? obj.message.trim() : '';
    return { code: rawCode, message: rawMsg };
  }
  return { code: '', message: '' };
}

function tryParseJsonError(message: string): { error?: string; operationType?: string; path?: string } | null {
  if (!message.startsWith('{') || !message.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(message);
    if (parsed && typeof parsed === 'object') {
      return parsed as { error?: string; operationType?: string; path?: string };
    }
  } catch {
    return null;
  }
  return null;
}

export function toAppException(
  error: unknown,
  context?: { operation?: string; path?: string; technicalDetails?: unknown }
): AppException {
  if (isAppException(error)) {
    return error;
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const hint = firstIssue?.path?.length ? String(firstIssue.path[firstIssue.path.length - 1]) : '';
    const frSuffix = hint ? ` (${hint})` : '';
    const enSuffix = hint ? ` (${hint})` : '';
    return new ValidationException(
      `Certaines informations saisies sont invalides ou incomplètes${frSuffix}.`,
      `Some entered details are invalid or incomplete${enSuffix}.`,
      context?.technicalDetails ?? error.issues,
      error
    );
  }

  const { code, message } = extractErrorCodeAndMessage(error);
  const parsedJson = message ? tryParseJsonError(message) : null;
  const effectiveMessage = parsedJson?.error ?? message;
  const combined = `${code} ${effectiveMessage}`.toLowerCase();
  const details = context?.technicalDetails ?? parsedJson ?? error;

  // Named domain codes
  if (combined.includes('cannot_message_self')) {
    return new ConflictException(
      'CANNOT_MESSAGE_SELF',
      'Vous ne pouvez pas démarrer une conversation avec vous-même.',
      'You cannot start a conversation with yourself.',
      details,
      error
    );
  }
  if (combined.includes('duplicate_application')) {
    return new ConflictException(
      'DUPLICATE_APPLICATION',
      'Vous avez déjà postulé à cette offre.',
      'You have already applied to this opportunity.',
      details,
      error
    );
  }
  if (
    combined.includes('image_file_too_large') ||
    combined.includes('image_too_large') ||
    combined.includes('file exceeds 25 mb') ||
    combined.includes('file exceeds 10 mb')
  ) {
    return new MediaUploadException(
      'MEDIA_FILE_TOO_LARGE',
      'Le fichier dépasse la taille maximale autorisée.',
      'The selected file exceeds the maximum allowed size.',
      details,
      error
    );
  }
  if (combined.includes('unsupported_image_file') || combined.includes('unsupported_document_file')) {
    return new MediaUploadException(
      'UNSUPPORTED_MEDIA_TYPE',
      'Format de fichier non pris en charge.',
      'Unsupported file format.',
      details,
      error
    );
  }
  if (
    combined.includes('image_decode_failed') ||
    combined.includes('storage_unavailable') ||
    combined.includes('storage/bucket-not-found') ||
    combined.includes('storage/project-not-found') ||
    combined.includes('storage/object-not-found') ||
    combined.includes('storage/canceled') ||
    combined.includes('storage/unknown')
  ) {
    return new MediaUploadException(
      'MEDIA_PROCESSING_FAILED',
      "Impossible de traiter ou d'envoyer ce fichier pour le moment. Essayez un autre fichier.",
      'Unable to process or upload this file right now. Please try another file.',
      details,
      error
    );
  }
  if (combined.includes('storage/unauthorized')) {
    return new PermissionDeniedException(
      "Vous n'avez pas l'autorisation d'envoyer ce fichier. Vérifiez votre session et le format du fichier.",
      'You do not have permission to upload this file. Please check your session and file format.',
      details,
      error
    );
  }
  if (combined.includes('storage/unauthenticated')) {
    return new AuthenticationException(
      'UNAUTHENTICATED',
      'Votre session a expiré. Veuillez vous reconnecter avant d’importer un fichier.',
      'Your session has expired. Please sign in again before uploading a file.',
      401,
      details,
      error
    );
  }
  if (combined.includes('storage/quota-exceeded')) {
    return new QuotaExceededException(
      'Le quota de stockage est temporairement atteint. Veuillez réessayer plus tard.',
      'Storage quota temporarily reached. Please try again later.',
      details,
      error
    );
  }
  if (combined.includes('storage/retry-limit-exceeded')) {
    return new NetworkException(
      "Le téléversement a expiré en raison d'une connexion instable. Veuillez réessayer.",
      'The upload timed out due to an unstable connection. Please try again.',
      details,
      error
    );
  }

  // Admin domain codes
  if (combined.includes('admin_not_authorized')) {
    return new AdminAccessException(
      'ADMIN_NOT_AUTHORIZED',
      "Ce compte n'est pas autorisé à accéder à l'espace Super Admin.",
      'This account is not authorized to access the Super Admin space.',
      403,
      details,
      error
    );
  }
  if (combined.includes('admin_invalid_password')) {
    return new AdminAccessException(
      'ADMIN_INVALID_PASSWORD',
      'Mot de passe Super Admin incorrect.',
      'Incorrect Super Admin password.',
      401,
      details,
      error
    );
  }
  if (combined.includes('admin_email_mismatch')) {
    return new AdminAccessException(
      'ADMIN_EMAIL_MISMATCH',
      "L'adresse email saisie ne correspond pas à votre session connectée.",
      'The entered email does not match your signed-in session.',
      403,
      details,
      error
    );
  }
  if (combined.includes('admin_passphrase_too_short')) {
    return new AdminAccessException(
      'ADMIN_PASSPHRASE_TOO_SHORT',
      'Le mot de passe Super Admin doit contenir au moins 8 caractères.',
      'Super Admin password must contain at least 8 characters.',
      400,
      details,
      error
    );
  }
  if (combined.includes('admin_already_configured')) {
    return new AdminAccessException(
      'ADMIN_ALREADY_CONFIGURED',
      'Un mot de passe Super Admin est déjà configuré pour ce compte.',
      'A Super Admin password is already configured for this account.',
      409,
      details,
      error
    );
  }
  if (combined.includes('admin_setup_required')) {
    return new AdminAccessException(
      'ADMIN_SETUP_REQUIRED',
      'Veuillez initialiser le mot de passe Super Admin avant de vous connecter.',
      'Please initialize the Super Admin password before signing in.',
      400,
      details,
      error
    );
  }
  if (combined.includes('admin_auth_required') || combined.includes('admin_credentials_required')) {
    return new AdminAccessException(
      'ADMIN_AUTH_REQUIRED',
      'Veuillez vous connecter avec votre compte autorisé au préalable.',
      'Please sign in with your authorized account first.',
      401,
      details,
      error
    );
  }

  // Auth domain & Firebase Auth codes
  if (combined.includes('account_suspended')) {
    return new AuthenticationException(
      'ACCOUNT_SUSPENDED',
      'Votre compte est actuellement suspendu. Contactez un administrateur.',
      'Your account is currently suspended. Please contact an administrator.',
      403,
      details,
      error
    );
  }
  if (combined.includes('account_disabled') || combined.includes('auth/user-disabled')) {
    return new AuthenticationException(
      'ACCOUNT_DISABLED',
      'Ce compte a été désactivé.',
      'This account has been disabled.',
      403,
      details,
      error
    );
  }
  if (combined.includes('account_creation_required')) {
    return new AuthenticationException(
      'ACCOUNT_CREATION_REQUIRED',
      "Aucun profil trouvé pour ce compte. Veuillez finaliser votre inscription d'abord.",
      'No profile found for this account. Please complete registration first.',
      404,
      details,
      error
    );
  }
  if (combined.includes('google_email_not_verified') || combined.includes('email_not_verified')) {
    return new AuthenticationException(
      'EMAIL_NOT_VERIFIED',
      'Votre adresse email doit être vérifiée pour continuer.',
      'Your email address must be verified to continue.',
      403,
      details,
      error
    );
  }
  if (
    combined.includes('invalid_credentials') ||
    combined.includes('invalid_login_credentials') ||
    combined.includes('auth/invalid-login-credentials') ||
    combined.includes('auth/invalid-credential') ||
    combined.includes('auth/wrong-password') ||
    combined.includes('auth/user-not-found')
  ) {
    return new AuthenticationException(
      'INVALID_CREDENTIALS',
      'Email ou mot de passe incorrect.',
      'Incorrect email or password.',
      401,
      details,
      error
    );
  }
  if (combined.includes('auth/email-already-in-use') || combined.includes('email_already_exists')) {
    return new AuthenticationException(
      'EMAIL_ALREADY_EXISTS',
      'Un compte existe déjà avec cette adresse email.',
      'An account already exists with this email address.',
      409,
      details,
      error
    );
  }
  if (combined.includes('auth/weak-password') || combined.includes('weak_password')) {
    return new AuthenticationException(
      'WEAK_PASSWORD',
      'Le mot de passe est trop faible. Utilisez au moins 10 caractères avec majuscule, minuscule, chiffre et caractère spécial.',
      'Password is too weak. Use at least 10 characters with uppercase, lowercase, digit, and special character.',
      400,
      details,
      error
    );
  }
  if (combined.includes('auth/invalid-email') || combined.includes('invalid_email')) {
    return new AuthenticationException(
      'INVALID_EMAIL',
      "Format d'adresse email invalide.",
      'Invalid email address format.',
      400,
      details,
      error
    );
  }
  if (combined.includes('auth/too-many-requests') || combined.includes('too_many_requests')) {
    return new AuthenticationException(
      'TOO_MANY_REQUESTS',
      'Trop de tentatives effectuées. Veuillez patienter quelques minutes avant de réessayer.',
      'Too many attempts. Please wait a few minutes before trying again.',
      429,
      details,
      error
    );
  }
  if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
    return new AuthenticationException(
      'POPUP_CLOSED',
      'La fenêtre de connexion a été fermée avant la fin de l’opération.',
      'The sign-in window was closed before completing.',
      400,
      details,
      error
    );
  }
  if (combined.includes('auth/popup-blocked') || combined.includes('auth/operation-not-supported-in-this-environment')) {
    return new AuthenticationException(
      'POPUP_BLOCKED',
      'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les fenêtres pop-up ou utilisez la connexion par e-mail.',
      'The Google sign-in popup was blocked by your browser. Please allow popups or sign in with email and password.',
      400,
      details,
      error
    );
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return new AuthenticationException(
      'UNAUTHORIZED_DOMAIN',
      'Ce nom de domaine doit être autorisé pour la connexion Google dans la console Firebase, ou utilisez la connexion par e-mail et mot de passe.',
      'This domain must be allowlisted for Google Sign-In in Firebase Console, or sign in with email and password.',
      403,
      details,
      error
    );
  }
  if (combined.includes('auth/account-exists-with-different-credential')) {
    return new AuthenticationException(
      'ACCOUNT_EXISTS_DIFFERENT_CREDENTIAL',
      'Un compte existe déjà avec cette adresse e-mail via une autre méthode de connexion. Connectez-vous avec votre mot de passe puis associez Google.',
      'An account already exists with this email using a different sign-in method. Sign in with your password and link Google.',
      409,
      details,
      error
    );
  }
  if (combined.includes('email_password_auth_disabled') || combined.includes('auth/operation-not-allowed')) {
    return new AuthenticationException(
      'EMAIL_AUTH_DISABLED',
      'La connexion par e-mail et mot de passe n’est pas activée sur ce projet.',
      'Email and password authentication is not enabled on this project.',
      403,
      details,
      error
    );
  }
  if (combined.includes('google_already_linked_to_other') || combined.includes('auth/credential-already-in-use')) {
    return new AuthenticationException(
      'GOOGLE_ALREADY_LINKED',
      'Ce compte Google est déjà associé à un autre utilisateur.',
      'This Google account is already linked to another user.',
      409,
      details,
      error
    );
  }
  if (
    combined.includes('unauthenticated') ||
    combined.includes('auth/requires-recent-login') ||
    combined.includes('auth/user-token-expired') ||
    combined.includes('auth/expired-action-code') ||
    combined.includes('auth/invalid-action-code')
  ) {
    return new AuthenticationException(
      'UNAUTHENTICATED',
      'Votre session a expiré. Veuillez vous reconnecter.',
      'Your session has expired. Please sign in again.',
      401,
      details,
      error
    );
  }

  // Firestore & HTTP errors
  if (
    combined.includes('permission-denied') ||
    combined.includes('permission_denied') ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('http_403')
  ) {
    return new PermissionDeniedException(
      "Vous n'avez pas l'autorisation requise pour cette opération. Assurez-vous d'être connecté avec un email vérifié et que tous les champs requis sont valides.",
      'You do not have permission for this operation. Please ensure you are signed in with a verified email and all required fields are valid.',
      details,
      error
    );
  }
  if (combined.includes('not-found') || combined.includes('http_404')) {
    return new ResourceNotFoundException(undefined, undefined, details, error);
  }
  if (combined.includes('already-exists') || combined.includes('http_409')) {
    return new ConflictException('CONFLICT', undefined, undefined, details, error);
  }
  if (combined.includes('resource-exhausted') || combined.includes('quota')) {
    return new QuotaExceededException(undefined, undefined, details, error);
  }
  if (
    combined.includes('firebase_admin_not_configured') ||
    combined.includes('service_unavailable') ||
    combined.includes('service unavailable') ||
    combined.includes('http_502') ||
    combined.includes('http_503') ||
    combined.includes('http_504') ||
    combined.includes('unavailable') ||
    combined.includes('deadline-exceeded') ||
    combined.includes('network-request-failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('network') ||
    combined.includes('offline')
  ) {
    return new NetworkException(undefined, undefined, details, error);
  }
  if (combined.includes('invalid-argument') || combined.includes('failed-precondition') || combined.includes('http_400')) {
    return new ValidationException(undefined, undefined, details, error);
  }

  return new AppException({
    code: 'UNKNOWN_ERROR',
    userMessageFr: 'Une erreur inattendue est survenue. Veuillez réessayer.',
    userMessageEn: 'An unexpected error occurred. Please try again.',
    statusCode: 500,
    technicalDetails: details,
    cause: error,
  });
}

const TECHNICAL_LEAK_PATTERNS = [
  'missing or insufficient permissions',
  'permission-denied',
  'firebaseerror',
  'auth/',
  'firestore/',
  'storage/',
  'operationtype',
  'authinfo',
  'http_',
];

export function isTechnicalLeakMessage(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return true;
  if (lower.startsWith('{') || lower.includes('{"')) return true;
  if (TECHNICAL_LEAK_PATTERNS.some((pattern) => lower.includes(pattern))) return true;
  return false;
}

export function getUserErrorMessage(
  error: unknown,
  lang: AppLanguage = 'fr',
  fallbackFr = 'Une erreur est survenue. Veuillez réessayer.',
  fallbackEn = 'An error occurred. Please try again.'
): string {
  const appErr = toAppException(error);
  const message =
    appErr.code === 'UNKNOWN_ERROR'
      ? lang === 'fr'
        ? fallbackFr
        : fallbackEn
      : appErr.getUserMessage(lang);

  if (isTechnicalLeakMessage(message)) {
    return lang === 'fr' ? fallbackFr : fallbackEn;
  }
  return message;
}
