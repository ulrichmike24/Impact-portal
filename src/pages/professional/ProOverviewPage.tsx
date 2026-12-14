import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, ExternalLink, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  autoVerifyProfile,
  fetchEducations,
  fetchExperiences,
  fetchMyProfiles,
  fetchMyProjects,
  fetchProfileSkills,
  fetchSavedProfileIds,
  syncProfileCompletionAndSkills,
} from '../../services/profiles/profileService';
import {
  fetchMyApplications,
  fetchMyNotifications,
  fetchSavedJobIds,
} from '../../services/jobs/jobService';
import {
  fetchMyVerificationRequests,
  submitVerificationRequest,
} from '../../services/companies/companyService';
import type {
  PublicProfile,
  PortfolioProject,
  JobApplication,
  NotificationItem,
  VerificationRequest,
  ProfileSkill,
  ExperienceItem,
  EducationItem,
} from '../../types/domain';
import { evaluateProfileVerificationEligibility } from '../../utils/verification';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ProOverviewPage: React.FC = () => {
  const { firebaseUser, userAccount, isEmailVerified } = useAuth();
  const { lang, t } = useLanguage();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [skills, setSkills] = useState<ProfileSkill[]>([]);
  const [experiences, setExperiences] = useState<ExperienceItem[]>([]);
  const [educations, setEducations] = useState<EducationItem[]>([]);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [verifRequests, setVerifRequests] = useState<VerificationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [verifBusy, setVerifBusy] = useState(false);
  const [verifMessage, setVerifMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [profs, projs, apps, notifs, sj, sp, vrs] = await Promise.all([
        fetchMyProfiles(firebaseUser.uid),
        fetchMyProjects(firebaseUser.uid),
        fetchMyApplications(firebaseUser.uid),
        fetchMyNotifications(firebaseUser.uid),
        fetchSavedJobIds(firebaseUser.uid),
        fetchSavedProfileIds(firebaseUser.uid),
        fetchMyVerificationRequests(firebaseUser.uid),
      ]);
      const activeProfile = profs[0] || null;
      setProfile(activeProfile);
      setProjects(projs);
      setApplications(apps);
      setNotifications(notifs);
      setSavedCount(sj.length + sp.length);
      setVerifRequests(vrs);

      if (activeProfile) {
        const [sk, ex, ed] = await Promise.all([
          fetchProfileSkills(activeProfile.profileId, firebaseUser.uid),
          fetchExperiences(activeProfile.profileId, firebaseUser.uid),
          fetchEducations(activeProfile.profileId, firebaseUser.uid),
        ]);
        setSkills(sk);
        setExperiences(ex);
        setEducations(ed);

        const skillNames = sk.map((item) => item.name);
        const evalResult = evaluateProfileVerificationEligibility({
          profile: {
            ...activeProfile,
            skillsList: skillNames.length > 0 ? skillNames : activeProfile.skillsList,
          },
          isEmailVerified,
          skillsCount: sk.length,
          experiencesCount: ex.length,
          educationsCount: ed.length,
          projectsCount: projs.length,
        });

        if (evalResult.computedScore !== activeProfile.completionScore) {
          void syncProfileCompletionAndSkills(activeProfile.profileId, {
            completionScore: evalResult.computedScore,
            skillsList: skillNames.length > 0 ? skillNames : activeProfile.skillsList,
          }).catch(() => {
            // non-blocking background score sync
          });
        }
      } else {
        setSkills([]);
        setExperiences([]);
        setEducations([]);
      }
    } catch (err) {
      setVerifMessage({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de charger les données de votre tableau de bord.',
          'Unable to load your dashboard overview.',
        ),
      });
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isEmailVerified, lang]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const evaluation = profile
    ? evaluateProfileVerificationEligibility({
        profile: {
          ...profile,
          skillsList: skills.length > 0 ? skills.map((s) => s.name) : profile.skillsList,
        },
        isEmailVerified,
        skillsCount: skills.length,
        experiencesCount: experiences.length,
        educationsCount: educations.length,
        projectsCount: projects.length,
      })
    : null;

  const handleAutoVerify = async () => {
    if (!firebaseUser || !profile || !evaluation) return;
    setVerifMessage(null);
    if (!evaluation.eligible) {
      setVerifMessage({
        type: 'error',
        text:
          lang === 'fr'
            ? 'Veuillez d’abord valider toutes les conditions requises ci-dessous avant la vérification automatique.'
            : 'Please complete all required criteria below before automatic verification.',
      });
      return;
    }

    setVerifBusy(true);
    try {
      await autoVerifyProfile({
        profile,
        isEmailVerified,
        skillsCount: skills.length,
        experiencesCount: experiences.length,
        educationsCount: educations.length,
        projectsCount: projects.length,
        skillNames: skills.map((s) => s.name),
      });
      setVerifMessage({
        type: 'success',
        text:
          lang === 'fr'
            ? 'Vérification réussie ! Le badge vérifié est maintenant actif sur votre profil.'
            : 'Verification successful! Your profile now displays the verified badge.',
      });
      await loadData();
    } catch (err) {
      setVerifMessage({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Erreur lors de la vérification automatique.',
          'Automatic verification failed.',
        ),
      });
    } finally {
      setVerifBusy(false);
    }
  };

  const handleManualAdminRequest = async () => {
    if (!firebaseUser || !profile) return;
    setVerifMessage(null);
    setVerifBusy(true);
    try {
      await submitVerificationRequest({
        ownerUid: firebaseUser.uid,
        targetType: 'profile',
        targetId: profile.profileId,
        targetName: profile.displayName,
        notes: `Profil ${profile.headline} (${profile.city}, ${profile.country}) · Score ${evaluation?.computedScore ?? profile.completionScore}%`,
      });
      setVerifMessage({
        type: 'success',
        text:
          lang === 'fr'
            ? 'Demande transmise au Super Admin Impact Connect pour examen.'
            : 'Request submitted to the Impact Connect Super Admin for review.',
      });
      await loadData();
    } catch (err) {
      setVerifMessage({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Erreur lors de l’envoi de la demande.',
          'Unable to submit verification request.',
        ),
      });
    } finally {
      setVerifBusy(false);
    }
  };

  if (loading) {
    return <div className="text-sm font-medium text-slate-700">{t.common.loading}</div>;
  }

  const totalProjectViews = projects.reduce((acc, p) => acc + (p.viewsCount || 0), 0);
  const hasPendingVerif = verifRequests.some(
    (v) => v.targetId === profile?.profileId && v.status === 'pending',
  );
  const displayCompletion = evaluation?.computedScore ?? profile?.completionScore ?? 0;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {lang === 'fr' ? 'Bonjour' : 'Welcome'}, {userAccount?.firstName || profile?.displayName}
          </h1>
          <p className="text-sm text-slate-700 mt-0.5">
            {lang === 'fr'
              ? 'Pilotage de votre identité professionnelle, candidatures et réalisations.'
              : 'Manage your professional profile, applications, and portfolio.'}
          </p>
        </div>
        {profile && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/profile/${profile.profileId}`}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg text-slate-800 hover:bg-slate-50 min-h-[40px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t.directories.viewProfile}
            </Link>
            <Link
              to="/dashboard/profile"
              className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] min-h-[40px]"
            >
              {t.dashboard.editProfile}
            </Link>
          </div>
        )}
      </div>

      {!profile && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-sm text-slate-700">
            {lang === 'fr'
              ? 'Vous n’avez pas encore finalisé votre profil public.'
              : 'You have not created your professional profile yet.'}
          </p>
          <Link
            to="/register"
            className="w-full sm:w-auto text-center px-4 py-2.5 text-xs font-semibold bg-[#2563EB] text-white rounded-lg"
          >
            {t.onboarding.title}
          </Link>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-700">{t.dashboard.completion}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {displayCompletion}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-700">{t.dashboard.profileViews}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {profile?.viewsCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-700">{t.dashboard.projectViews}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {totalProjectViews}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="text-xs font-semibold text-slate-700">{t.dashboard.activeApps}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {applications.filter((a) => a.status !== 'withdrawn').length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 col-span-2 sm:col-span-1">
          <div className="text-xs font-semibold text-slate-700">{t.dashboard.savedCount}</div>
          <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
            {savedCount}
          </div>
        </div>
      </div>

      {/* Verification & Recent Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-base text-[#142B4A]">
              {lang === 'fr' ? 'Statut de vérification' : 'Verification Status'}
            </h2>
            {profile?.verified && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8]">
                <CheckCircle2 className="w-4 h-4" />
                {t.common.verified}
              </span>
            )}
          </div>

          {verifMessage && (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                verifMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {verifMessage.text}
            </div>
          )}

          {profile?.verified ? (
            <div className="space-y-2">
              <p className="text-sm text-emerald-900 font-semibold">
                {lang === 'fr'
                  ? 'Votre profil dispose du badge vérifié Impact Connect.'
                  : 'Your profile holds the Impact Connect verified badge.'}
              </p>
              <p className="text-xs text-slate-700">
                {lang === 'fr'
                  ? 'Toutes les conditions d’éligibilité ont été validées.'
                  : 'All verification eligibility requirements have been satisfied.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                {lang === 'fr'
                  ? 'La vérification est attribuée automatiquement dès que votre profil remplit les 6 critères ci-dessous (ou après validation par le Super Admin Impact Connect).'
                  : 'Verification is granted automatically as soon as your profile meets all 6 criteria below (or upon review by the Impact Connect Super Admin).'}
              </p>

              {evaluation && (
                <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#142B4A]">
                    <span>
                      {lang === 'fr' ? 'Conditions requises' : 'Required conditions'}
                    </span>
                    <span className="tabular-nums">
                      {evaluation.passedCount} / {evaluation.totalCount}
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {evaluation.criteria.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className={`flex items-center gap-2 font-medium ${c.passed ? 'text-emerald-800' : 'text-slate-700'}`}>
                          {c.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span>{lang === 'fr' ? c.labelFr : c.labelEn}</span>
                        </span>
                        {!c.passed && c.actionPath && (
                          <Link
                            to={c.actionPath}
                            className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                          >
                            {lang === 'fr' ? 'Compléter' : 'Complete'}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {hasPendingVerif && (
                <p className="text-xs font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                  {lang === 'fr'
                    ? 'Une demande manuelle est en attente d’examen par le Super Admin. Vous pouvez aussi activer la vérification automatique dès que les 6 critères sont verts.'
                    : 'A manual review request is pending with the Super Admin. You can also trigger instant automatic verification once all 6 criteria pass.'}
                </p>
              )}

              {profile && (
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    disabled={verifBusy || !evaluation?.eligible}
                    onClick={handleAutoVerify}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] disabled:opacity-50 transition-colors min-h-[40px]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D4A64A]" />
                    {verifBusy
                      ? lang === 'fr'
                        ? 'Vérification…'
                        : 'Verifying…'
                      : lang === 'fr'
                      ? 'Vérifier automatiquement et activer le badge'
                      : 'Auto-verify & activate badge'}
                  </button>

                  {!hasPendingVerif && !evaluation?.eligible && (
                    <button
                      type="button"
                      disabled={verifBusy}
                      onClick={handleManualAdminRequest}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 min-h-[40px]"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {lang === 'fr' ? 'Soumettre au Super Admin' : 'Submit to Super Admin'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base text-[#142B4A]">
              {t.dashboard.notifications}
            </h2>
            <Link to="/dashboard/notifications" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              {t.home.viewAll}
            </Link>
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-700">{t.common.noData}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.slice(0, 4).map((n) => (
                <div key={n.notificationId} className="py-2.5 text-xs space-y-0.5">
                  <div className="font-semibold text-[#0F172A]">{n.title}</div>
                  <div className="text-slate-700">{n.message}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
