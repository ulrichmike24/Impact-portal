import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, KeyRound, ArrowLeft, MailCheck, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getUserErrorMessage } from '../../utils/exceptions';

export const AdminLoginPage: React.FC = () => {
  const {
    firebaseUser,
    isAdmin,
    adminCredentialConfigured,
    isEmailVerified,
    signInWithGoogle,
    signInWithEmailPassword,
    linkGoogleToAccount,
    resendVerificationEmail,
    sendPasswordReset,
    reloadUser,
    verifyAndUnlockAdmin,
    setupAndUnlockAdminPassphrase,
    resetAndSetAdminPassphrase,
    lockAdminSession,
    signOut,
  } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();

  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassphraseMode, setChangingPassphraseMode] = useState(false);
  const [showResetAuthPassword, setShowResetAuthPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const didInitLockRef = useRef(false);

  useEffect(() => {
    if (!didInitLockRef.current) {
      didInitLockRef.current = true;
      lockAdminSession();
    }
  }, [lockAdminSession]);

  useEffect(() => {
    if (firebaseUser?.email && isEmailVerified && isAdmin && !email) {
      setEmail(firebaseUser.email);
    }
  }, [firebaseUser?.email, isEmailVerified, isAdmin, email]);

  const mapAdminError = (err: unknown): string =>
    getUserErrorMessage(
      err,
      lang,
      'Échec de la vérification administrateur.',
      'Administrator verification failed.',
    );

  const handlePasswordAdminIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      const res = await signInWithEmailPassword({ email: authEmail.trim(), password: authPassword });
      if (res.user.email) {
        setEmail(res.user.email);
      }
      if (!res.emailVerified) {
        setInfoMsg(
          lang === 'fr'
            ? 'Compte connecté, mais votre adresse e-mail doit être vérifiée (via le lien reçu ou Google).'
            : 'Signed in, but your email address must be verified first (via email link or Google).',
        );
      }
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSendAuthPasswordReset = async () => {
    const targetEmail = (authEmail || firebaseUser?.email || '').trim();
    if (!targetEmail) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir votre adresse e-mail administrateur ci-dessus.'
          : 'Please enter your administrator email address above.',
      );
      return;
    }
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      await sendPasswordReset(targetEmail);
      setShowResetAuthPassword(false);
      setInfoMsg(
        lang === 'fr'
          ? `Un lien de réinitialisation du mot de passe de connexion a été envoyé à ${targetEmail}.`
          : `A login password reset link has been sent to ${targetEmail}.`,
      );
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleAdminIdentity = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      if (user.email) {
        setEmail(user.email);
      }
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim() || !password) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir votre e-mail administrateur et votre mot de passe.'
          : 'Please enter your administrator email and password.',
      );
      return;
    }
    setBusy(true);
    try {
      await verifyAndUnlockAdmin({ email: email.trim(), password });
      navigate('/admin', { replace: true });
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSetupPassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg(lang === 'fr' ? 'Confirmez votre adresse e-mail administrateur.' : 'Confirm your administrator email.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg(
        lang === 'fr'
          ? 'Le mot de passe Super Admin doit contenir au moins 8 caractères.'
          : 'Super Admin password must be at least 8 characters.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(
        lang === 'fr'
          ? 'Les deux mots de passe ne correspondent pas.'
          : 'Passwords do not match.',
      );
      return;
    }
    setBusy(true);
    try {
      if (changingPassphraseMode || adminCredentialConfigured === true) {
        await resetAndSetAdminPassphrase({ email: email.trim(), newPassphrase: password });
      } else {
        await setupAndUnlockAdminPassphrase({ email: email.trim(), passphrase: password });
      }
      navigate('/admin', { replace: true });
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const isVerifiedAdmin = Boolean(firebaseUser && isEmailVerified && isAdmin);
  const isSignedInUnverified = Boolean(firebaseUser && !isEmailVerified);
  const showFirstRunSetup = Boolean(
    isVerifiedAdmin && (adminCredentialConfigured === false || changingPassphraseMode),
  );
  const showAdminPasswordUnlock = Boolean(
    isVerifiedAdmin && adminCredentialConfigured === true && !changingPassphraseMode,
  );

  return (
    <div className="max-w-md mx-auto px-4 py-10 sm:py-16">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Accès sécurisé Super Admin' : 'Super Admin Security Gate'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-700 mt-1">
              {lang === 'fr'
                ? 'Authentification vérifiée et contrôle chiffré PBKDF2-SHA-256 requis avant tout accès.'
                : 'Verified sign-in and PBKDF2-SHA-256 encrypted credential check required.'}
            </p>
          </div>
        </div>

        {firebaseUser && isEmailVerified && !isAdmin && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
            <div className="font-semibold">
              {lang === 'fr'
                ? `Le compte connecté (${firebaseUser.email || 'utilisateur'}) n’est pas autorisé pour l’espace Super Admin.`
                : `Signed-in account (${firebaseUser.email || 'user'}) is not authorized for Super Admin access.`}
            </div>
            <p>
              {lang === 'fr'
                ? 'Déconnectez-vous ou authentifiez-vous avec le compte Super Admin autorisé.'
                : 'Sign out or authenticate with an authorized Super Admin account.'}
            </p>
            <button
              type="button"
              onClick={() => void signOut()}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-300 rounded-lg text-[#142B4A] hover:bg-amber-100"
            >
              {lang === 'fr' ? 'Changer de compte' : 'Switch account'}
            </button>
          </div>
        )}

        {isSignedInUnverified && (
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-3">
            <div className="font-semibold flex items-center gap-1.5">
              <MailCheck className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              <span>
                {lang === 'fr'
                  ? `E-mail en attente de vérification (${firebaseUser?.email})`
                  : `Email verification required (${firebaseUser?.email})`}
              </span>
            </div>
            <p className="leading-relaxed">
              {lang === 'fr'
                ? 'Confirmez votre adresse via le lien envoyé dans votre boîte de réception ou vérifiez instantanément avec Google.'
                : 'Confirm your address via the inbox link or verify immediately with Google.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setErrorMsg('');
                  setInfoMsg('');
                  try {
                    const ok = await reloadUser();
                    if (!ok) {
                      setInfoMsg(
                        lang === 'fr'
                          ? 'E-mail pas encore validé. Cliquez sur le lien reçu ou utilisez Google.'
                          : 'Email not verified yet. Click the link in your inbox or use Google.',
                      );
                    }
                  } catch (err) {
                    setErrorMsg(mapAdminError(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-[#142B4A] text-white rounded-lg"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t.auth.checkVerification}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setErrorMsg('');
                  try {
                    await resendVerificationEmail();
                    setInfoMsg(
                      lang === 'fr' ? 'E-mail de vérification renvoyé.' : 'Verification email resent.',
                    );
                  } catch (err) {
                    setErrorMsg(mapAdminError(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-white border border-blue-300 text-[#142B4A] rounded-lg"
              >
                <Send className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'Renvoyer' : 'Resend'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setErrorMsg('');
                  try {
                    await linkGoogleToAccount();
                  } catch (err) {
                    setErrorMsg(mapAdminError(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-white border border-blue-300 text-[#142B4A] rounded-lg"
              >
                {lang === 'fr' ? 'Vérifier avec Google' : 'Verify with Google'}
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="px-2.5 py-1.5 font-semibold text-slate-700 hover:underline"
              >
                {lang === 'fr' ? 'Changer de compte' : 'Switch'}
              </button>
            </div>
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
            {infoMsg}
          </div>
        )}

        {!isVerifiedAdmin ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed">
              {lang === 'fr'
                ? 'Étape 1/2 : Connectez-vous avec votre compte Super Admin (Google ou E-mail & mot de passe).'
                : 'Step 1/2: Sign in with your Super Admin account (Google or Email & password).'}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleAdminIdentity}
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
            >
              {busy
                ? lang === 'fr'
                  ? 'Vérification en cours…'
                  : 'Verifying…'
                : lang === 'fr'
                ? 'Continuer avec Google (Administrateur)'
                : 'Continue with Google (Administrator)'}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-xs font-medium text-slate-500">
                {lang === 'fr' ? 'Ou par e-mail et mot de passe' : 'Or with email and password'}
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <form onSubmit={handlePasswordAdminIdentity} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.auth.email}
                </label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="admin@impactconnect.org"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-800">
                    {t.auth.password}
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowResetAuthPassword((prev) => !prev)}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline disabled:opacity-50"
                  >
                    {lang === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
                  </button>
                </div>
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>
              {showResetAuthPassword && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
                  <p>
                    {lang === 'fr'
                      ? 'Saisissez votre adresse e-mail ci-dessus puis cliquez pour recevoir un lien de réinitialisation :'
                      : 'Enter your email above and click below to receive a password reset email:'}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSendAuthPasswordReset}
                    className="px-3 py-1.5 font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68]"
                  >
                    {lang === 'fr' ? 'Envoyer le lien de réinitialisation' : 'Send reset email'}
                  </button>
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 text-sm font-semibold text-[#142B4A] bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors disabled:opacity-60 min-h-[44px]"
              >
                {busy ? t.common.loading : t.auth.signInBtn}
              </button>
            </form>
          </div>
        ) : showFirstRunSetup ? (
          <form onSubmit={handleSetupPassphrase} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
                {changingPassphraseMode
                  ? lang === 'fr'
                    ? 'Modifier le mot de passe console Super Admin'
                    : 'Change Super Admin console password'
                  : lang === 'fr'
                  ? 'Configuration initiale du mot de passe chiffré'
                  : 'Initial encrypted Super Admin password setup'}
              </div>
              <p>
                {lang === 'fr'
                  ? 'Identité administrateur vérifiée. Définissez votre nouveau mot de passe chiffré Super Admin (min. 8 caractères) pour protéger cette console.'
                  : 'Administrator identity verified. Set your new encrypted access password (min. 8 chars) protecting the Super Admin console.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Adresse e-mail Super Admin' : 'Super Admin Email'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Nouveau mot de passe Super Admin (min. 8 caractères)' : 'New Super Admin Password (min. 8 chars)'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Confirmer le mot de passe' : 'Confirm Password'}
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[44px]"
            >
              {busy
                ? lang === 'fr'
                  ? 'Chiffrement et enregistrement…'
                  : 'Encrypting & saving…'
                : lang === 'fr'
                ? 'Enregistrer le nouveau mot de passe et entrer'
                : 'Save new password & enter'}
            </button>

            {changingPassphraseMode && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setChangingPassphraseMode(false);
                  setPassword('');
                  setConfirmPassword('');
                  setErrorMsg('');
                }}
                className="w-full py-2 text-xs font-semibold text-slate-700 hover:text-[#142B4A]"
              >
                {lang === 'fr' ? 'Annuler et revenir à la saisie normale' : 'Cancel and return to unlock'}
              </button>
            )}
          </form>
        ) : showAdminPasswordUnlock ? (
          <form onSubmit={handleVerifyUnlock} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#142B4A] shrink-0" />
              <span>
                {lang === 'fr'
                  ? 'Étape 2/2 : Confirmez votre mot de passe chiffré Super Admin pour déverrouiller cette session.'
                  : 'Step 2/2: Confirm your encrypted Super Admin password to unlock this session.'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'E-mail Super Admin' : 'Super Admin Email'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-800">
                  {lang === 'fr' ? 'Mot de passe chiffré Super Admin' : 'Encrypted Super Admin Password'}
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setChangingPassphraseMode(true);
                    setPassword('');
                    setConfirmPassword('');
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline disabled:opacity-50"
                >
                  {lang === 'fr' ? 'Changer / Mot de passe oublié ?' : 'Change / Forgot password?'}
                </button>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[44px]"
            >
              {busy
                ? lang === 'fr'
                  ? 'Vérification chiffrée…'
                  : 'Verifying credentials…'
                : lang === 'fr'
                ? 'Vérifier et déverrouiller Super Admin'
                : 'Verify & Unlock Super Admin'}
            </button>
          </form>
        ) : (
          <div className="text-xs text-slate-600">
            {lang === 'fr' ? 'Chargement de la vérification administrateur…' : 'Loading administrator verification…'}
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-[#142B4A]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {lang === 'fr' ? 'Retour à l’accueil' : 'Back to home'}
          </Link>
          <span className="text-slate-500 font-mono">PBKDF2-SHA256</span>
        </div>
      </div>
    </div>
  );
};
