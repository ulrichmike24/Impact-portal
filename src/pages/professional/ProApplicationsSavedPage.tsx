import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchMyApplications,
  updateApplicationStatus,
  fetchSavedJobIds,
  fetchPublishedJobs,
  fetchMyNotifications,
  markNotificationRead,
} from '../../services/jobs/jobService';
import {
  fetchSavedProfileIds,
  fetchPublicProfiles,
  fetchMyProfiles,
  fetchMyProjects,
} from '../../services/profiles/profileService';
import { db } from '../../services/firebase/config';
import type { JobApplication, JobListing, NotificationItem, PublicProfile, PortfolioProject } from '../../types/domain';
import { formatFirestoreDate } from '../../utils/helpers';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ProApplicationsSavedPage: React.FC<{
  section: 'applications' | 'saved' | 'notifications' | 'analytics' | 'privacy';
}> = ({ section }) => {
  const { firebaseUser, userAccount } = useAuth();
  const { lang, t } = useLanguage();

  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [savedJobs, setSavedJobs] = useState<JobListing[]>([]);
  const [savedProfiles, setSavedProfiles] = useState<PublicProfile[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [myProjects, setMyProjects] = useState<PortfolioProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    setLoading(true);
    setErrorMsg('');
    Promise.all([
      fetchMyApplications(firebaseUser.uid),
      fetchSavedJobIds(firebaseUser.uid),
      fetchPublishedJobs({ maxResults: 80 }),
      fetchSavedProfileIds(firebaseUser.uid),
      fetchPublicProfiles({ maxResults: 80 }),
      fetchMyNotifications(firebaseUser.uid),
      fetchMyProfiles(firebaseUser.uid),
      fetchMyProjects(firebaseUser.uid),
    ])
      .then(([apps, sjIds, allJobs, spIds, allProfs, notifs, myProfs, projs]) => {
        setApplications(apps);
        setSavedJobs(allJobs.filter((j) => sjIds.includes(j.jobId)));
        setSavedProfiles(allProfs.filter((p) => spIds.includes(p.profileId)));
        setNotifications(notifs);
        setMyProfile(myProfs[0] || null);
        setMyProjects(projs);
      })
      .catch((err) => {
        setErrorMsg(
          getUserErrorMessage(
            err,
            lang,
            'Impossible de charger ces informations pour le moment.',
            'Unable to load this section right now.',
          ),
        );
      })
      .finally(() => setLoading(false));
  }, [firebaseUser, lang]);

  const handleWithdraw = async (app: JobApplication) => {
    setErrorMsg('');
    try {
      await updateApplicationStatus(app, 'withdrawn');
      setApplications((prev) =>
        prev.map((a) => (a.applicationId === app.applicationId ? { ...a, status: 'withdrawn' } : a)),
      );
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de retirer cette candidature.',
          'Unable to withdraw this application.',
        ),
      );
    }
  };

  const handleRequestDeletion = async () => {
    if (!firebaseUser) return;
    setErrorMsg('');
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        accountStatus: 'deletion_requested',
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(
        lang === 'fr'
          ? 'Demande de suppression de compte enregistrée.'
          : 'Account deletion request recorded.',
      );
    } catch (err) {
      setErrorMsg(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’enregistrer la demande de suppression.',
          'Unable to record account deletion request.',
        ),
      );
    }
  };

  if (loading) return <div className="text-sm text-slate-700 font-medium">{t.common.loading}</div>;

  return (
    <div className="max-w-4xl space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}
      {section === 'applications' && (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.applications}</h1>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {applications.length === 0 ? (
              <div className="p-6 sm:p-8 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              <div className="divide-y divide-slate-200">
                {applications.map((app) => (
                  <div key={app.applicationId} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#1D4ED8] font-semibold">{app.companyName}</div>
                      <div className="font-semibold text-base text-[#0F172A]">{app.jobTitle}</div>
                      <div className="text-xs text-slate-700 mt-1">
                        {t.common.status} : <strong className="text-[#0F172A]">{t.status[app.status]}</strong> ·{' '}
                        {formatFirestoreDate(app.createdAt, lang)}
                      </div>
                    </div>
                    {!['accepted', 'rejected', 'withdrawn'].includes(app.status) && (
                      <button
                        type="button"
                        onClick={() => handleWithdraw(app)}
                        className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-800 hover:text-red-700 hover:border-red-300"
                      >
                        {lang === 'fr' ? 'Retirer' : 'Withdraw'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {section === 'saved' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.savedJobs}</h1>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {savedJobs.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                savedJobs.map((j) => (
                  <Link key={j.jobId} to={`/jobs?jobId=${j.jobId}`} className="block p-4 hover:bg-slate-50">
                    <div className="font-semibold text-sm text-[#0F172A]">{j.title}</div>
                    <div className="text-xs text-slate-700 mt-0.5">{j.companyName} · {j.city}, {j.country}</div>
                  </Link>
                ))
              )}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">{t.dashboard.savedProfiles}</h2>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {savedProfiles.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                savedProfiles.map((p) => (
                  <Link key={p.profileId} to={`/profile/${p.profileId}`} className="block p-4 hover:bg-slate-50">
                    <div className="font-semibold text-sm text-[#0F172A]">{p.displayName}</div>
                    <div className="text-xs text-slate-700 mt-0.5">{p.headline}</div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {section === 'notifications' && (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.notifications}</h1>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {notifications.length === 0 ? (
              <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              notifications.map((n) => (
                <div key={n.notificationId} className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${n.read ? 'opacity-75' : ''}`}>
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{n.title}</div>
                    <p className="text-xs text-slate-700 mt-0.5">{n.message}</p>
                    <div className="text-xs text-slate-600 mt-1">{formatFirestoreDate(n.createdAt, lang)}</div>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg('');
                        try {
                          await markNotificationRead(n.notificationId);
                          setNotifications((prev) =>
                            prev.map((x) => (x.notificationId === n.notificationId ? { ...x, read: true } : x)),
                          );
                        } catch (err) {
                          setErrorMsg(
                            getUserErrorMessage(
                              err,
                              lang,
                              'Impossible de marquer cette notification comme lue.',
                              'Unable to mark this notification as read.',
                            ),
                          );
                        }
                      }}
                      className="text-xs font-semibold text-[#1D4ED8] hover:underline shrink-0 self-start min-h-[36px]"
                    >
                      {lang === 'fr' ? 'Marquer lu' : 'Mark read'}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      )}

      {section === 'analytics' && (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.analytics}</h1>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-700">{t.dashboard.profileViews}</div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
                {myProfile?.viewsCount ?? 0}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="text-xs font-medium text-slate-700">{t.dashboard.projectViews}</div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
                {myProjects.reduce((acc, p) => acc + (p.viewsCount || 0), 0)}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 col-span-2 sm:col-span-1">
              <div className="text-xs font-medium text-slate-700">{t.dashboard.completion}</div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-1 tabular-nums">
                {myProfile?.completionScore ?? 0}%
              </div>
            </div>
          </div>
        </>
      )}

      {section === 'privacy' && (
        <>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.privacy}</h1>
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5">
            <div className="text-sm text-slate-800 space-y-2 break-all">
              <div>
                <strong className="text-[#0F172A]">{t.auth.email} : </strong>
                {userAccount?.email || firebaseUser?.email}
              </div>
              <div>
                <strong className="text-[#0F172A]">{t.common.status} : </strong>
                {userAccount?.accountStatus || 'active'}
              </div>
              <div>
                <strong className="text-[#0F172A]">
                  {lang === 'fr' ? 'Vérification du compte : ' : 'Account Verification: '}
                </strong>
                {firebaseUser?.emailVerified || userAccount?.adminVerified
                  ? lang === 'fr'
                    ? 'Vérifié'
                    : 'Verified'
                  : lang === 'fr'
                  ? 'En attente'
                  : 'Pending'}
              </div>
              <div>
                <strong className="text-[#0F172A]">
                  {lang === 'fr' ? 'Liaison Google : ' : 'Google Link: '}
                </strong>
                {firebaseUser?.providerData?.some((p) => p.providerId === 'google.com')
                  ? lang === 'fr'
                    ? `Lié (${firebaseUser.email})`
                    : `Linked (${firebaseUser.email})`
                  : lang === 'fr'
                  ? 'Non lié'
                  : 'Not linked'}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={handleRequestDeletion}
                className="w-full sm:w-auto min-h-[42px] px-4 py-2 text-xs font-semibold border border-red-300 text-red-700 rounded-lg hover:bg-red-50"
              >
                {lang === 'fr' ? 'Demander la suppression du compte' : 'Request account deletion'}
              </button>
            </div>
            {statusMsg && <div className="text-xs font-medium text-emerald-700">{statusMsg}</div>}
          </div>
        </>
      )}
    </div>
  );
};
