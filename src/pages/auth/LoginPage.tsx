import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, MailCheck, ShieldCheck } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../services/firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getPrimaryDashboardPath, isPathInSpace, getPrimaryAccountSpace } from '../../utils/accountRouting';
import { BOOTSTRAP_ADMIN_EMAIL } from '../../utils/i18n';
import { getUserErrorMessage } from '../../utils/exceptions';
import type { UserAccount } from '../../types/domain';

const MEMBER_PORTAL_PREFIXES = [
  '/professionals',
  '/entrepreneurs',
  '/companies',
  '/services',
  '/portfolios',
  '/jobs',
  '/profile/',
  '/company/',
  '/contact',
];

type LoginStage = 'credentials' | 'forgot_password';

export const LoginPage: React.FC = () => {
  const { signInWithEmailPassword, signInWithLinkedGoogle, sendPasswordReset } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [stage, setStage] = useState<LoginStage>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  const resolveDestination = async (uid: string, userEmail?: string | null) => {
    if (from && MEMBER_PORTAL_PREFIXES.some((prefix) => from.startsWith(prefix))) {
      return from;
    }
    if (from.startsWith('/admin') || userEmail?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      return '/admin/login';
    }
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists()) {
        return '/admin/login';
      }
      const snap = await getDoc(doc(db, 'users', uid));
      const data = snap.exists() ? (snap.data() as UserAccount) : null;
      if (!data || !data.onboardingCompleted) {
        return '/register';
      }
      const space = getPrimaryAccountSpace(data?.profileTypes);
      const defaultPath = getPrimaryDashboardPath(data?.profileTypes);
      if (from && !from.startsWith('/admin') && isPathInSpace(from, space)) {
        return from;
      }
      return defaultPath;
    } catch {
      return '/register';
    }
  };

  const mapLoginError = (err: unknown): string =>
    getUserErrorMessage(
      err,
      lang,
      'Échec de connexion. Vérifiez vos identifiants et réessayez.',
      'Sign-in failed. Check your credentials and try again.',
    );

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      const res = await signInWithEmailPassword({ email: email.trim(), password });
      const target = await resolveDestination(res.user.uid, res.user.email);
      navigate(target, { replace: true });
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkedGoogleLogin = async () => {
    setAuthError('');
    setBusy(true);
    try {
      const user = await signInWithLinkedGoogle();
      const target = await resolveDestination(user.uid, user.email);
      navigate(target, { replace: true });
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setResetSent(false);
    setBusy(true);
    try {
      await sendPasswordReset(email.trim());
      setResetSent(true);
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#142B4A]">
              {stage === 'forgot_password'
                ? lang === 'fr'
                  ? 'Réinitialiser le mot de passe'
                  : 'Reset Password'
                : t.auth.loginTitle}
            </h1>
            <p className="text-sm text-slate-700 mt-1">
              {stage === 'forgot_password'
                ? lang === 'fr'
                  ? 'Recevez un lien sécurisé pour définir un nouveau mot de passe.'
                  : 'Receive a secure link to set a new password.'
                : t.auth.loginSubtitle}
            </p>
          </div>
        </div>

        {authError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {authError}
          </div>
        )}

        {stage === 'credentials' ? (
          <div className="space-y-5">
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.email}</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full px-3 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-800">{t.auth.password}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setStage('forgot_password');
                      setAuthError('');
                      setResetSent(false);
                    }}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline py-1"
                  >
                    {lang === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full pl-3 pr-12 py-2.5 min-h-[44px] text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? lang === 'fr'
                          ? 'Masquer le mot de passe'
                          : 'Hide password'
                        : lang === 'fr'
                        ? 'Afficher le mot de passe'
                        : 'Show password'
                    }
                    className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center text-slate-500 hover:text-[#142B4A]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 min-h-[46px]"
              >
                <Lock className="w-4 h-4" />
                <span>{busy ? t.common.loading : t.auth.signInBtn}</span>
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-xs font-medium text-slate-500">
                {lang === 'fr' ? 'ou' : 'or'}
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleLinkedGoogleLogin}
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#142B4A] bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 min-h-[44px]"
            >
              <span>{t.auth.googleBtn}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {resetSent && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
                <MailCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Si un compte correspond à cette adresse, un e-mail de réinitialisation vient d’être envoyé.'
                    : 'If an account matches this address, a password reset email has been sent.'}
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.email}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
            >
              {busy
                ? t.common.loading
                : lang === 'fr'
                ? 'Envoyer le lien de réinitialisation'
                : 'Send Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStage('credentials');
                setAuthError('');
                setResetSent(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#142B4A]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Retour à la connexion' : 'Back to sign in'}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-700 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{t.auth.noAccount}</span>
            <Link to="/register" className="font-semibold text-[#1D4ED8] hover:underline">
              {t.nav.register}
            </Link>
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-slate-500">
              {lang === 'fr' ? 'Administration plateforme' : 'Platform administration'}
            </span>
            <Link to="/admin/login" className="font-semibold text-[#142B4A] hover:underline">
              {lang === 'fr' ? 'Connexion Super Admin →' : 'Super Admin Sign In →'}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
