import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchMyProfiles,
  fetchMyServices,
  fetchMyProjects,
  fetchSavedProfileIds,
} from '../../services/profiles/profileService';
import type { PublicProfile, ServiceOffering, PortfolioProject } from '../../types/domain';
import { getUserErrorMessage } from '../../utils/exceptions';

export const EntrepreneurOverviewPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { lang, t } = useLanguage();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [services, setServices] = useState<ServiceOffering[]>([]);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [savedProfilesCount, setSavedProfilesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    setErrorMsg('');
    Promise.all([
      fetchMyProfiles(firebaseUser.uid),
      fetchMyServices(firebaseUser.uid),
      fetchMyProjects(firebaseUser.uid),
      fetchSavedProfileIds(firebaseUser.uid),
    ])
      .then(([profs, srvs, projs, sp]) => {
        setProfile(profs[0] || null);
        setServices(srvs);
        setProjects(projs);
        setSavedProfilesCount(sp.length);
      })
      .catch((err) => {
        setErrorMsg(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de charger votre espace entrepreneur.',
            'Unable to load your entrepreneur overview.',
          ),
        );
      })
      .finally(() => setLoading(false));
  }, [firebaseUser, lang]);

  if (loading) return <div className="text-sm text-slate-700 font-medium">{t.common.loading}</div>;

  return (
    <div className="space-y-8">
      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {t.dashboard.entrepreneurSpace}
          </h1>
          <p className="text-sm text-slate-700 mt-0.5">
            {lang === 'fr'
              ? 'Développez vos services, projets et partenariats depuis votre compte unifié.'
              : 'Showcase your commercial services, projects, and business partnerships.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/dashboard/entrepreneur/services"
            className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
          >
            {lang === 'fr' ? 'Gérer mes services' : 'Manage services'}
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-700">{t.dashboard.services}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {services.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-700">{t.dashboard.portfolio}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {projects.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-700">{t.dashboard.savedProfiles}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {savedProfilesCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-slate-700">{t.dashboard.profileViews}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {profile?.viewsCount ?? 0}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h2 className="font-display font-semibold text-base text-[#142B4A]">
          {t.dashboard.services}
        </h2>
        {services.length === 0 ? (
          <p className="text-sm text-slate-700">{t.common.noData}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {services.map((s) => (
              <div key={s.serviceId} className="p-4 border border-slate-200 rounded-lg">
                <div className="font-semibold text-sm text-[#0F172A]">{s.title}</div>
                <div className="text-xs text-slate-700 mt-0.5">{s.category}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
