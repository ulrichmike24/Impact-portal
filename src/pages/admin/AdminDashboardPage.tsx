import React, { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  Users,
  Building2,
  Briefcase,
  FolderKanban,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Trash2,
  KeyRound,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchAdminOverviewData,
  adminSetAccountStatus,
  adminVerifyUser,
  adminModerateEntity,
  adminReviewVerification,
  adminResolveReport,
  fetchCategories,
  fetchSkillTaxonomy,
  adminCreateCategory,
  adminDeleteCategory,
  adminCreateSkillTaxonomy,
  adminPurgeFictionalCatalogData,
} from '../../services/admin/adminService';
import type {
  UserAccount,
  PublicProfile,
  Company,
  JobListing,
  PortfolioProject,
  ModerationReport,
  VerificationRequest,
  AuditLog,
  CategoryItem,
  SkillTaxonomyItem,
} from '../../types/domain';
import { formatFirestoreDate } from '../../utils/helpers';
import { getUserErrorMessage } from '../../utils/exceptions';

export const AdminDashboardPage: React.FC<{
  section: 'overview' | 'users' | 'moderation' | 'verifications' | 'taxonomy' | 'audit' | 'security';
}> = ({ section }) => {
  const {
    firebaseUser,
    changeAdminPassphrase,
    changeFirebaseAuthPassword,
    sendPasswordReset,
  } = useAuth();
  const { lang, t } = useLanguage();

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [skills, setSkills] = useState<SkillTaxonomyItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');

  // Security / password change state
  const [currentAdminPass, setCurrentAdminPass] = useState('');
  const [newAdminPass, setNewAdminPass] = useState('');
  const [confirmAdminPass, setConfirmAdminPass] = useState('');
  const [savingAdminPass, setSavingAdminPass] = useState(false);

  const [currentLoginPass, setCurrentLoginPass] = useState('');
  const [newLoginPass, setNewLoginPass] = useState('');
  const [confirmLoginPass, setConfirmLoginPass] = useState('');
  const [savingLoginPass, setSavingLoginPass] = useState(false);

  // Taxonomy creation state
  const [catFr, setCatFr] = useState('');
  const [catEn, setCatEn] = useState('');
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [overview, cats, sks] = await Promise.all([
        fetchAdminOverviewData(),
        fetchCategories(),
        fetchSkillTaxonomy(),
      ]);
      if (firebaseUser && overview.legacyFictionalCount > 0) {
        await adminPurgeFictionalCatalogData(firebaseUser.uid).catch(() => 0);
      }
      setUsers(overview.users);
      setProfiles(overview.profiles);
      setCompanies(overview.companies);
      setJobs(overview.jobs);
      setProjects(overview.projects);
      setReports(overview.reports);
      setVerifications(overview.verificationRequests);
      setAuditLogs(overview.auditLogs);
      setCategories(cats);
      setSkills(sks);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de charger le tableau de bord administrateur.',
          'Unable to load admin overview data.',
        ),
      });
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, lang]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleToggleUserStatus = async (u: UserAccount) => {
    if (!firebaseUser) return;
    setFeedback(null);
    const nextStatus = u.accountStatus === 'suspended' ? 'active' : 'suspended';
    try {
      await adminSetAccountStatus(firebaseUser.uid, u.uid, nextStatus);
      setUsers((prev) =>
        prev.map((item) => (item.uid === u.uid ? { ...item, accountStatus: nextStatus } : item)),
      );
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de modifier le statut de ce compte.',
          'Unable to update account status.',
        ),
      });
    }
  };

  const handleToggleUserVerification = async (u: UserAccount) => {
    if (!firebaseUser) return;
    setFeedback(null);
    const nextVerified = !u.adminVerified;
    try {
      const ownedProfileIds = profiles.filter((p) => p.ownerUid === u.uid).map((p) => p.profileId);
      const ownedCompanyIds = companies.filter((c) => c.ownerUid === u.uid).map((c) => c.companyId);
      await adminVerifyUser({
        actorUid: firebaseUser.uid,
        user: u,
        verified: nextVerified,
        profileIds: ownedProfileIds,
        companyIds: ownedCompanyIds,
        pendingVerificationRequests: verifications,
      });
      setUsers((prev) =>
        prev.map((item) => (item.uid === u.uid ? { ...item, adminVerified: nextVerified } : item)),
      );
      if (nextVerified) {
        setProfiles((prev) =>
          prev.map((p) => (p.ownerUid === u.uid ? { ...p, verified: true } : p)),
        );
        setCompanies((prev) =>
          prev.map((c) => (c.ownerUid === u.uid ? { ...c, verified: true } : c)),
        );
        setVerifications((prev) =>
          prev.map((req) =>
            req.ownerUid === u.uid && req.status === 'pending'
              ? { ...req, status: 'approved', reviewedBy: firebaseUser.uid }
              : req,
          ),
        );
      }
      setFeedback({
        type: 'success',
        text: nextVerified
          ? lang === 'fr'
            ? `${u.firstName} ${u.lastName} est maintenant vérifié(e) et peut envoyer et recevoir des messages.`
            : `${u.firstName} ${u.lastName} is now verified and can send and receive messages.`
          : lang === 'fr'
          ? `Vérification manuelle retirée pour ${u.firstName} ${u.lastName}.`
          : `Manual verification removed for ${u.firstName} ${u.lastName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de mettre à jour la vérification de cet utilisateur.',
          'Unable to update user verification.',
        ),
      });
    }
  };

  const handleModerate = async (
    col: 'profiles' | 'companies' | 'jobs' | 'projects',
    id: string,
    status: 'published' | 'flagged' | 'suspended' | 'closed',
  ) => {
    if (!firebaseUser) return;
    setFeedback(null);
    try {
      await adminModerateEntity(firebaseUser.uid, col, id, status);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de modérer cet élément.',
          'Unable to moderate this item.',
        ),
      });
    }
  };

  const handleVerifyDecision = async (req: VerificationRequest, decision: 'approved' | 'rejected') => {
    if (!firebaseUser) return;
    setFeedback(null);
    try {
      await adminReviewVerification(firebaseUser.uid, req, decision);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de traiter cette demande de vérification.',
          'Unable to review this verification request.',
        ),
      });
    }
  };

  const handleReportStatus = async (reportId: string, status: 'reviewed' | 'resolved' | 'dismissed') => {
    if (!firebaseUser) return;
    setFeedback(null);
    try {
      await adminResolveReport(firebaseUser.uid, reportId, status);
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de mettre à jour ce signalement.',
          'Unable to update this report.',
        ),
      });
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !catFr.trim() || !catEn.trim()) return;
    setFeedback(null);
    try {
      await adminCreateCategory(firebaseUser.uid, catFr.trim(), catEn.trim());
      setCatFr('');
      setCatEn('');
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible d’ajouter cette catégorie.',
          'Unable to add this category.',
        ),
      });
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !skillName.trim() || !skillCategory.trim()) return;
    setFeedback(null);
    try {
      await adminCreateSkillTaxonomy(firebaseUser.uid, skillName.trim(), skillCategory.trim());
      setSkillName('');
      setSkillCategory('');
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible d’ajouter cette compétence.',
          'Unable to add this skill.',
        ),
      });
    }
  };

  const handleChangeAdminPassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newAdminPass.length < 8) {
      setFeedback({
        type: 'error',
        text:
          lang === 'fr'
            ? 'Le nouveau mot de passe Super Admin doit contenir au moins 8 caractères.'
            : 'New Super Admin password must contain at least 8 characters.',
      });
      return;
    }
    if (newAdminPass !== confirmAdminPass) {
      setFeedback({
        type: 'error',
        text:
          lang === 'fr'
            ? 'Les deux mots de passe Super Admin ne correspondent pas.'
            : 'Super Admin passwords do not match.',
      });
      return;
    }
    setSavingAdminPass(true);
    try {
      await changeAdminPassphrase({
        currentPassphrase: currentAdminPass,
        newPassphrase: newAdminPass,
      });
      setCurrentAdminPass('');
      setNewAdminPass('');
      setConfirmAdminPass('');
      setFeedback({
        type: 'success',
        text:
          lang === 'fr'
            ? 'Mot de passe console Super Admin mis à jour avec succès (PBKDF2-SHA-256).'
            : 'Super Admin console password updated successfully (PBKDF2-SHA-256).',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de modifier le mot de passe Super Admin.',
          'Unable to update Super Admin password.',
        ),
      });
    } finally {
      setSavingAdminPass(false);
    }
  };

  const handleChangeLoginPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newLoginPass !== confirmLoginPass) {
      setFeedback({
        type: 'error',
        text:
          lang === 'fr'
            ? 'Les deux mots de passe de connexion ne correspondent pas.'
            : 'Login passwords do not match.',
      });
      return;
    }
    setSavingLoginPass(true);
    try {
      await changeFirebaseAuthPassword({
        currentPassword: currentLoginPass,
        newPassword: newLoginPass,
      });
      setCurrentLoginPass('');
      setNewLoginPass('');
      setConfirmLoginPass('');
      setFeedback({
        type: 'success',
        text:
          lang === 'fr'
            ? 'Mot de passe du compte de connexion mis à jour avec succès.'
            : 'Account login password updated successfully.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible de modifier le mot de passe du compte.',
          'Unable to update account login password.',
        ),
      });
    } finally {
      setSavingLoginPass(false);
    }
  };

  const handleSendAuthReset = async () => {
    if (!firebaseUser?.email) return;
    setFeedback(null);
    setSavingLoginPass(true);
    try {
      await sendPasswordReset(firebaseUser.email);
      setFeedback({
        type: 'success',
        text:
          lang === 'fr'
            ? `Un lien de réinitialisation a été envoyé à ${firebaseUser.email}.`
            : `A password reset link was sent to ${firebaseUser.email}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: getUserErrorMessage(
          err,
          lang,
          'Impossible d’envoyer le lien de réinitialisation.',
          'Unable to send password reset email.',
        ),
      });
    } finally {
      setSavingLoginPass(false);
    }
  };

  if (loading) return <div className="text-sm text-slate-700 font-medium">{t.common.loading}</div>;

  const pendingVerifs = verifications.filter((v) => v.status === 'pending');
  const pendingReports = reports.filter((r) => r.status === 'pending');
  const filteredUsers = users.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      `${u.firstName} ${u.lastName}`.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {section === 'overview' && (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
                  {t.dashboard.adminSpace}
                </h1>
                <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#142B4A] text-[#F3CF7A] rounded">
                  Super Admin
                </span>
              </div>
              <p className="text-sm text-slate-700 mt-1">
                {lang === 'fr'
                  ? 'Gouvernance plateforme, modération des contenus, vérifications et audit de sécurité.'
                  : 'Platform governance, content moderation, verifications, and security audit trail.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Comptes utilisateurs' : 'User accounts'}</span>
                <Users className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {users.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.professionals}</span>
                <Shield className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {profiles.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.companies}</span>
                <Building2 className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {companies.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.jobs}</span>
                <Briefcase className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {jobs.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.portfolios}</span>
                <FolderKanban className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {projects.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Vérifications en attente' : 'Pending verifications'}</span>
                <CheckCircle2 className="w-4 h-4 text-[#B45309] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {pendingVerifs.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Signalements ouverts' : 'Open reports'}</span>
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {pendingReports.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Entrées d’audit' : 'Audit entries'}</span>
                <Shield className="w-4 h-4 text-slate-700 shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {auditLogs.length}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Gestion des utilisateurs' : 'User Accounts'}
            </h1>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={lang === 'fr' ? 'Filtrer par nom ou e-mail…' : 'Filter by name or email…'}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A] w-full sm:w-72"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Nom' : 'Name'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.auth.email}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Profils' : 'Types'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Vérification' : 'Verification'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.common.status}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredUsers.map((u) => {
                  const isUserVerified = Boolean(
                    u.adminVerified ||
                      profiles.some((p) => p.ownerUid === u.uid && p.verified) ||
                      companies.some((c) => c.ownerUid === u.uid && c.verified),
                  );
                  return (
                    <tr key={u.uid}>
                      <td className="py-3 px-4 font-semibold text-[#0F172A] whitespace-nowrap">
                        {u.firstName} {u.lastName}
                      </td>
                      <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{u.email}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {(u.profileTypes || []).join(', ')}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            isUserVerified ? 'text-[#1D4ED8]' : 'text-amber-700'
                          }
                        >
                          {isUserVerified
                            ? lang === 'fr'
                              ? 'Vérifié'
                              : 'Verified'
                            : lang === 'fr'
                            ? 'En attente'
                            : 'Pending'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            u.accountStatus === 'suspended' ? 'text-red-700' : 'text-emerald-700'
                          }
                        >
                          {u.accountStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void handleToggleUserVerification(u)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                              u.adminVerified
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                : 'border-[#2563EB] bg-[#2563EB] text-white hover:bg-[#1d4ed8]'
                            }`}
                          >
                            {u.adminVerified
                              ? lang === 'fr'
                                ? 'Vérifié ✓'
                                : 'Verified ✓'
                              : lang === 'fr'
                              ? 'Vérifier le compte'
                              : 'Verify account'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleUserStatus(u)}
                            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                          >
                            {u.accountStatus === 'suspended'
                              ? lang === 'fr'
                                ? 'Réactiver'
                                : 'Reactivate'
                              : lang === 'fr'
                              ? 'Suspendre'
                              : 'Suspend'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'moderation' && (
        <div className="space-y-8">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {lang === 'fr' ? 'Modération des contenus' : 'Content Moderation'}
          </h1>

          {/* Profiles moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.professionals} ({profiles.length})
            </div>
            <div className="divide-y divide-slate-200">
              {profiles.map((p) => (
                <div key={p.profileId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{p.displayName}</div>
                    <div className="text-xs text-slate-700">
                      {p.headline} · {p.city}, {p.country} · <strong className="text-[#0F172A]">{p.status}</strong>
                    </div>
                  </div>
                  <select
                    value={p.status}
                    onChange={(e) =>
                      handleModerate(
                        'profiles',
                        p.profileId,
                        e.target.value as 'published' | 'flagged' | 'suspended',
                      )
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="flagged">{t.status.flagged}</option>
                    <option value="suspended">{t.status.suspended}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Companies moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.companies} ({companies.length})
            </div>
            <div className="divide-y divide-slate-200">
              {companies.map((c) => (
                <div key={c.companyId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{c.name}</div>
                    <div className="text-xs text-slate-700">
                      {c.industry} · {c.city}, {c.country} · <strong className="text-[#0F172A]">{c.status}</strong>
                    </div>
                  </div>
                  <select
                    value={c.status}
                    onChange={(e) =>
                      handleModerate(
                        'companies',
                        c.companyId,
                        e.target.value as 'published' | 'flagged' | 'suspended',
                      )
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="flagged">{t.status.flagged}</option>
                    <option value="suspended">{t.status.suspended}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Jobs moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.jobs} ({jobs.length})
            </div>
            <div className="divide-y divide-slate-200">
              {jobs.map((j) => (
                <div key={j.jobId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{j.title}</div>
                    <div className="text-xs text-slate-700">
                      {j.companyName} · {j.city}, {j.country} · <strong className="text-[#0F172A]">{j.status}</strong>
                    </div>
                  </div>
                  <select
                    value={j.status}
                    onChange={(e) =>
                      handleModerate(
                        'jobs',
                        j.jobId,
                        e.target.value as 'published' | 'closed' | 'flagged',
                      )
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="closed">{t.status.closed}</option>
                    <option value="flagged">{t.status.flagged}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Projects moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.portfolios} ({projects.length})
            </div>
            <div className="divide-y divide-slate-200">
              {projects.map((pr) => (
                <div key={pr.projectId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{pr.title}</div>
                    <div className="text-xs text-slate-700">
                      {pr.technologies.slice(0, 3).join(', ')} · <strong className="text-[#0F172A]">{pr.status}</strong>
                    </div>
                  </div>
                  <select
                    value={pr.status}
                    onChange={(e) =>
                      handleModerate('projects', pr.projectId, e.target.value as 'published' | 'flagged')
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="flagged">{t.status.flagged}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'verifications' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Demandes de vérification' : 'Verification Requests'}
            </h1>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {verifications.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                verifications.map((req) => (
                  <div key={req.requestId} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-[#0F172A]">
                        {req.targetName} ({req.targetType})
                      </div>
                      <div className="text-xs text-slate-700 mt-0.5">
                        {req.notes || '—'} · <strong className="text-[#0F172A]">{req.status}</strong>{' '}
                        {req.reviewedBy === 'auto_verifier' && (
                          <span className="text-[#1D4ED8] font-semibold">
                            ({lang === 'fr' ? 'Auto-vérifié' : 'Auto-verified'})
                          </span>
                        )}{' '}
                        · {formatFirestoreDate(req.createdAt, lang)}
                      </div>
                    </div>
                    {req.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleVerifyDecision(req, 'approved')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Approuver' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyDecision(req, 'rejected')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold border border-red-300 text-red-700 rounded-lg"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Refuser' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Comptes utilisateurs en attente de vérification' : 'User Accounts Pending Verification'}
            </h2>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {users.filter((u) => !u.adminVerified && u.accountStatus !== 'suspended').length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">
                  {lang === 'fr' ? 'Tous les comptes actifs sont déjà vérifiés.' : 'All active accounts are verified.'}
                </div>
              ) : (
                users
                  .filter((u) => !u.adminVerified && u.accountStatus !== 'suspended')
                  .map((u) => (
                    <div key={u.uid} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold text-sm text-[#0F172A]">
                          {u.firstName} {u.lastName}
                        </div>
                        <div className="text-xs text-slate-700 mt-0.5">
                          {u.email} · {(u.profileTypes || []).join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleUserVerification(u)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {lang === 'fr' ? 'Vérifier ce compte' : 'Verify this account'}
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Signalements & Abus' : 'Moderation Reports'}
            </h2>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {reports.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                reports.map((rep) => (
                  <div key={rep.reportId} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-[#0F172A]">
                        {rep.reason} ({rep.targetType}: {rep.targetId})
                      </div>
                      <div className="text-xs text-slate-700 mt-0.5">
                        {rep.details || '—'} · <strong className="text-[#0F172A]">{rep.status}</strong>
                      </div>
                    </div>
                    <select
                      value={rep.status}
                      onChange={(e) =>
                        handleReportStatus(
                          rep.reportId,
                          e.target.value as 'reviewed' | 'resolved' | 'dismissed',
                        )
                      }
                      className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                    >
                      <option value="pending" disabled>
                        pending
                      </option>
                      <option value="reviewed">reviewed</option>
                      <option value="resolved">resolved</option>
                      <option value="dismissed">dismissed</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {section === 'taxonomy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
          <div className="space-y-4">
            <h1 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Catégories & Secteurs' : 'Categories & Industries'}
            </h1>
            <form
              onSubmit={handleAddCategory}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
            >
              <input
                value={catFr}
                onChange={(e) => setCatFr(e.target.value)}
                placeholder={lang === 'fr' ? 'Nom (FR) *' : 'Name (FR) *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <input
                value={catEn}
                onChange={(e) => setCatEn(e.target.value)}
                placeholder={lang === 'fr' ? 'Nom (EN) *' : 'Name (EN) *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
              >
                {t.common.add}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {categories.map((c) => (
                <div key={c.categoryId} className="p-4 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{c.nameFr}</div>
                    <div className="text-xs text-slate-700">{c.nameEn}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setFeedback(null);
                      try {
                        await adminDeleteCategory(c.categoryId);
                        setCategories((prev) => prev.filter((x) => x.categoryId !== c.categoryId));
                      } catch (err) {
                        setFeedback({
                          type: 'error',
                          text: getUserErrorMessage(
                            err,
                            lang,
                            'Impossible de supprimer cette catégorie.',
                            'Unable to delete this category.',
                          ),
                        });
                      }
                    }}
                    className="p-2 text-slate-600 hover:text-red-600"
                    aria-label="Delete category"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Référentiel des compétences' : 'Skills Taxonomy'}
            </h2>
            <form
              onSubmit={handleAddSkill}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
            >
              <input
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder={lang === 'fr' ? 'Compétence *' : 'Skill name *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <input
                value={skillCategory}
                onChange={(e) => setSkillCategory(e.target.value)}
                placeholder={lang === 'fr' ? 'Catégorie associée *' : 'Category *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
              >
                {t.common.add}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {skills.map((s) => (
                <div key={s.skillId} className="p-4 flex items-center justify-between">
                  <div className="font-semibold text-sm text-[#0F172A]">{s.name}</div>
                  <div className="text-xs text-slate-700">{s.category}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="space-y-4">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {lang === 'fr' ? 'Journal d’audit immuable' : 'Immutable Audit Logs'}
          </h1>
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Date' : 'Date'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Action' : 'Action'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Cible' : 'Target'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Résumé' : 'Summary'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-4 text-slate-700">
                      {t.common.noData}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.logId}>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatFirestoreDate(log.createdAt, lang)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#142B4A] whitespace-nowrap">{log.action}</td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {log.targetType} / {log.targetId}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-800 min-w-[220px]">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'security' && (
        <div className="max-w-3xl space-y-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Sécurité & Mots de passe Super Admin' : 'Super Admin Security & Passwords'}
            </h1>
            <p className="text-sm text-slate-700 mt-1">
              {lang === 'fr'
                ? 'Modifiez ici votre mot de passe chiffré PBKDF2-SHA-256 de la console Super Admin ainsi que votre mot de passe de connexion principal.'
                : 'Change your PBKDF2-SHA-256 Super Admin console passphrase and your primary sign-in password.'}
            </p>
          </div>

          <form
            onSubmit={handleChangeAdminPassphrase}
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-semibold text-[#142B4A]">
                  {lang === 'fr'
                    ? 'Mot de passe console Super Admin (PBKDF2-SHA-256)'
                    : 'Super Admin Console Password (PBKDF2-SHA-256)'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lang === 'fr'
                    ? 'Utilisé à l’étape 2/2 pour déverrouiller la console d’administration.'
                    : 'Used in Step 2/2 to unlock the administrator console.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Mot de passe actuel *' : 'Current password *'}
                </label>
                <input
                  type="password"
                  value={currentAdminPass}
                  onChange={(e) => setCurrentAdminPass(e.target.value)}
                  autoComplete="off"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Nouveau mot de passe (min. 8) *' : 'New password (min. 8) *'}
                </label>
                <input
                  type="password"
                  value={newAdminPass}
                  onChange={(e) => setNewAdminPass(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Confirmer *' : 'Confirm *'}
                </label>
                <input
                  type="password"
                  value={confirmAdminPass}
                  onChange={(e) => setConfirmAdminPass(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingAdminPass}
              className="px-5 py-2.5 text-xs font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60 min-h-[42px]"
            >
              {savingAdminPass
                ? t.common.loading
                : lang === 'fr'
                ? 'Mettre à jour le mot de passe console'
                : 'Update console password'}
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#142B4A] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-display font-semibold text-[#142B4A]">
                  {lang === 'fr'
                    ? 'Mot de passe de connexion du compte (Étape 1/2)'
                    : 'Account Sign-In Password (Step 1/2)'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {firebaseUser?.email}
                </p>
              </div>
            </div>

            {firebaseUser?.providerData?.some((p) => p.providerId === 'password') ? (
              <form onSubmit={handleChangeLoginPassword} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      {lang === 'fr' ? 'Mot de passe actuel *' : 'Current password *'}
                    </label>
                    <input
                      type="password"
                      value={currentLoginPass}
                      onChange={(e) => setCurrentLoginPass(e.target.value)}
                      autoComplete="current-password"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      {lang === 'fr' ? 'Nouveau mot de passe fort *' : 'New strong password *'}
                    </label>
                    <input
                      type="password"
                      value={newLoginPass}
                      onChange={(e) => setNewLoginPass(e.target.value)}
                      autoComplete="new-password"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      {lang === 'fr' ? 'Confirmer *' : 'Confirm *'}
                    </label>
                    <input
                      type="password"
                      value={confirmLoginPass}
                      onChange={(e) => setConfirmLoginPass(e.target.value)}
                      autoComplete="new-password"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600">
                  {lang === 'fr'
                    ? 'Minimum 10 caractères avec majuscule, minuscule, chiffre et caractère spécial.'
                    : 'Minimum 10 characters with uppercase, lowercase, number, and special character.'}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingLoginPass}
                    className="px-5 py-2.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg disabled:opacity-60 min-h-[42px]"
                  >
                    {savingLoginPass
                      ? t.common.loading
                      : lang === 'fr'
                      ? 'Mettre à jour le mot de passe de connexion'
                      : 'Update sign-in password'}
                  </button>
                  <button
                    type="button"
                    disabled={savingLoginPass}
                    onClick={handleSendAuthReset}
                    className="px-4 py-2.5 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50 min-h-[42px]"
                  >
                    {lang === 'fr' ? 'Envoyer un lien par e-mail' : 'Send email reset link'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-3 text-xs text-slate-700">
                <p>
                  {lang === 'fr'
                    ? 'Votre compte administrateur utilise actuellement la connexion Google. Vous pouvez recevoir un lien par e-mail si vous souhaitez définir un mot de passe E-mail/Mot de passe dédié.'
                    : 'Your administrator account currently signs in via Google. You can send a reset link by email to also configure a dedicated Email/Password sign-in.'}
                </p>
                <button
                  type="button"
                  disabled={savingLoginPass}
                  onClick={handleSendAuthReset}
                  className="px-4 py-2.5 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50 min-h-[42px]"
                >
                  {lang === 'fr' ? 'Recevoir le lien de configuration par e-mail' : 'Send setup link by email'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
