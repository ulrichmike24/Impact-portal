import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MailCheck, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getUserErrorMessage } from '../../utils/exceptions';

export const VerifyEmailPage: React.FC = () => {
  const { firebaseUser, reloadUser, resendVerificationEmail, linkGoogleToAccount, signOut } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();

  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCheck = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const verified = await reloadUser();
      if (verified) {
        navigate('/register', { replace: true });
      } else {
        setStatusMsg(
          lang === 'fr'
            ? 'Votre e-mail n’est pas encore vérifié. Cliquez sur le lien reçu par e-mail ou continuez avec Google.'
            : 'Your email is not verified yet. Click the verification link in your inbox or continue with Google.',
        );
      }
    } catch (err) {
      setStatusMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de vérifier le statut pour le moment.',
          'Unable to check verification status right now.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      await resendVerificationEmail();
      setStatusMsg(
        lang === 'fr'
          ? 'Un nouvel e-mail de vérification a été envoyé à votre adresse.'
          : 'A new verification email has been sent to your address.',
      );
    } catch (err) {
      setStatusMsg(
        getUserErrorMessage(
          err,
          lang,
          "Impossible de renvoyer l'e-mail de vérification.",
          'Unable to resend verification email.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-8 sm:py-16">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-5">
        <div className="flex items-center gap-3 text-[#142B4A]">
          <MailCheck className="w-7 h-7 text-[#1D4ED8] shrink-0" />
          <h1 className="text-xl font-display font-bold">{t.auth.verifyNoticeTitle}</h1>
        </div>

        <p className="text-sm text-slate-800 leading-relaxed">{t.auth.verifyNoticeBody}</p>
        {firebaseUser?.email && (
          <div className="text-xs font-mono font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 break-all">
            {firebaseUser.email}
          </div>
        )}

        {statusMsg && (
          <div className="text-xs font-medium text-[#142B4A] bg-slate-100 rounded-lg p-3">{statusMsg}</div>
        )}

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleCheck}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] min-h-[44px]"
          >
            <RefreshCw className="w-4 h-4" />
            {t.auth.checkVerification}
          </button>

          {firebaseUser && (
            <button
              type="button"
              disabled={busy}
              onClick={handleResend}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50 min-h-[44px]"
            >
              <Send className="w-4 h-4" />
              {lang === 'fr' ? 'Renvoyer l’e-mail' : 'Resend email'}
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setStatusMsg('');
              try {
                await linkGoogleToAccount();
                navigate('/register', { replace: true });
              } catch (err) {
                setStatusMsg(
                  getUserErrorMessage(
                    err,
                    lang,
                    'La vérification via Google n’a pas abouti.',
                    'Google verification could not be completed.',
                  ),
                );
              } finally {
                setBusy(false);
              }
            }}
            className="w-full sm:w-auto px-4 py-2.5 text-sm font-semibold border border-slate-300 rounded-lg text-[#142B4A] hover:bg-slate-50 min-h-[44px]"
          >
            {t.auth.googleBtn}
          </button>

          <button
            type="button"
            onClick={() => signOut().then(() => navigate('/login'))}
            className="text-xs font-semibold text-slate-700 hover:underline sm:ml-auto py-2 text-center"
          >
            {t.nav.signOut}
          </button>
        </div>
      </div>
    </div>
  );
};
