import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  getPrimaryAccountSpace,
  getPrimaryDashboardPath,
  type PrimaryAccountSpace,
} from '../../utils/accountRouting';

export const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  requireAdmin?: boolean;
  allowedSpace?: PrimaryAccountSpace;
}> = ({ children, requireAdmin = false, allowedSpace }) => {
  const {
    firebaseUser,
    userAccount,
    loading,
    isAdmin,
    isAdminSessionUnlocked,
    isEmailVerified,
    ensureUserAccountDoc,
  } = useAuth();
  const { lang } = useLanguage();
  const location = useLocation();
  const [syncingAccount, setSyncingAccount] = useState(false);
  const autoAttemptedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!allowedSpace || loading || !firebaseUser || userAccount) return;
    if (autoAttemptedUidRef.current === firebaseUser.uid) return;
    autoAttemptedUidRef.current = firebaseUser.uid;
    let active = true;
    setSyncingAccount(true);
    void ensureUserAccountDoc(firebaseUser)
      .catch(() => undefined)
      .finally(() => {
        if (active) setSyncingAccount(false);
      });
    return () => {
      active = false;
    };
  }, [allowedSpace, loading, firebaseUser, userAccount, ensureUserAccountDoc]);

  const handleRetrySync = () => {
    if (!firebaseUser || syncingAccount) return;
    setSyncingAccount(true);
    void ensureUserAccountDoc(firebaseUser)
      .catch(() => undefined)
      .finally(() => setSyncingAccount(false));
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-sm text-slate-500">
          {lang === 'fr' ? 'Vérification de session…' : 'Checking session…'}
        </div>
      </div>
    );
  }

  if (requireAdmin) {
    if (!firebaseUser || !isEmailVerified || !isAdmin || !isAdminSessionUnlocked) {
      return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
    }
    return <>{children}</>;
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (userAccount?.accountStatus === 'suspended') {
    return (
      <div className="max-w-xl mx-auto my-16 bg-white border border-red-200 rounded-xl p-8 text-center">
        <h2 className="text-xl font-display font-semibold text-slate-900 mb-2">
          {lang === 'fr' ? 'Compte suspendu' : 'Account Suspended'}
        </h2>
        <p className="text-sm text-slate-600">
          {lang === 'fr'
            ? 'Votre compte a été suspendu par la modération. Contactez l’administration pour plus d’informations.'
            : 'Your account has been suspended by moderation. Contact administration for details.'}
        </p>
      </div>
    );
  }

  if (allowedSpace && !userAccount) {
    if (syncingAccount) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="text-sm text-slate-500">
            {lang === 'fr' ? 'Initialisation de votre espace…' : 'Initializing your workspace…'}
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-md mx-auto my-16 bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
        <h2 className="text-lg font-display font-semibold text-[#142B4A]">
          {lang === 'fr' ? 'Finalisez votre compte' : 'Complete your account'}
        </h2>
        <p className="text-sm text-slate-600">
          {lang === 'fr'
            ? 'Votre espace personnel est en cours de préparation. Vous pouvez réessayer la synchronisation ou finaliser votre inscription.'
            : 'Your workspace is still being initialized. You can retry syncing or finish setting up your profile.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleRetrySync}
            className="px-4 py-2 text-xs font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg"
          >
            {lang === 'fr' ? 'Réessayer' : 'Retry'}
          </button>
          <Link
            to="/register"
            className="px-4 py-2 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50"
          >
            {lang === 'fr' ? 'Compléter mon profil' : 'Complete my profile'}
          </Link>
        </div>
      </div>
    );
  }

  if (allowedSpace && userAccount) {
    const userPrimarySpace = getPrimaryAccountSpace(userAccount.profileTypes);
    if (userPrimarySpace !== allowedSpace) {
      return <Navigate to={getPrimaryDashboardPath(userAccount.profileTypes)} replace />;
    }
  }

  return <>{children}</>;
};
