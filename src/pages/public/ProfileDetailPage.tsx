import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  CheckCircle2,
  MapPin,
  Globe,
  Mail,
  Phone,
  Flag,
  ExternalLink,
  MessageSquare,
  Share2,
  Bookmark,
  Briefcase,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  fetchProfileById,
  fetchProfileSkills,
  fetchExperiences,
  fetchEducations,
  fetchCertifications,
  fetchPublicProjects,
  fetchPublicServices,
  fetchSavedProfileIds,
  toggleSavedProfile,
} from '../../services/profiles/profileService';
import { submitReport } from '../../services/admin/adminService';
import type {
  PublicProfile,
  ProfileSkill,
  ExperienceItem,
  EducationItem,
  CertificationItem,
  PortfolioProject,
  ServiceOffering,
} from '../../types/domain';
import { SafeImage } from '../../components/common/SafeImage';
import { sanitizeExternalUrl } from '../../utils/helpers';
import {
  DirectContactModal,
  type DirectContactTarget,
} from '../../components/messaging/DirectContactModal';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ProfileDetailPage: React.FC = () => {
  const { profileId } = useParams<{ profileId: string }>();
  const { lang, t } = useLanguage();
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [skills, setSkills] = useState<ProfileSkill[]>([]);
  const [experiences, setExperiences] = useState<ExperienceItem[]>([]);
  const [educations, setEducations] = useState<EducationItem[]>([]);
  const [certifications, setCertifications] = useState<CertificationItem[]>([]);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [services, setServices] = useState<ServiceOffering[]>([]);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [contactTarget, setContactTarget] = useState<DirectContactTarget | null>(null);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const prof = await fetchProfileById(profileId);
        if (!active) return;
        setProfile(prof);
        if (prof) {
          const isOwner = firebaseUser?.uid === prof.ownerUid ? firebaseUser.uid : undefined;
          const [sk, exp, edu, cert, allProj, allSrv, savedList] = await Promise.all([
            fetchProfileSkills(profileId, isOwner),
            fetchExperiences(profileId, isOwner),
            fetchEducations(profileId, isOwner),
            fetchCertifications(profileId, isOwner),
            fetchPublicProjects(50),
            fetchPublicServices(50),
            firebaseUser
              ? fetchSavedProfileIds(firebaseUser.uid).catch((): string[] => [])
              : Promise.resolve([] as string[]),
          ]);
          if (!active) return;
          setSkills(sk);
          setExperiences(exp);
          setEducations(edu);
          setCertifications(cert);
          setProjects(allProj.filter((p) => p.profileId === profileId || p.ownerUid === prof.ownerUid));
          setServices(allSrv.filter((s) => s.profileId === profileId || s.ownerUid === prof.ownerUid));
          setSaved(savedList.includes(profileId));
        }
      } catch (err) {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger ce profil pour le moment.',
              'Unable to load this profile right now.',
            ),
            'error',
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profileId, firebaseUser, lang, showToast]);

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !reportReason.trim()) return;
    try {
      await submitReport({
        reporterUid: firebaseUser.uid,
        targetType: 'profile',
        targetId: profile.profileId,
        reason: reportReason,
      });
      setReportSent(true);
      setReportReason('');
      showToast(lang === 'fr' ? 'Signalement enregistré.' : 'Report submitted.', 'info');
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’enregistrer ce signalement.',
          'Unable to submit report.',
        ),
        'error',
      );
    }
  };

  const handleToggleSave = async () => {
    if (!firebaseUser || !profile) return;
    try {
      const next = await toggleSavedProfile(firebaseUser.uid, profile.profileId, saved);
      setSaved(next);
      showToast(
        next
          ? lang === 'fr'
            ? 'Profil enregistré dans vos favoris.'
            : 'Profile saved to bookmarks.'
          : lang === 'fr'
          ? 'Profil retiré des favoris.'
          : 'Profile removed from bookmarks.',
        'info',
      );
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de mettre à jour vos favoris.',
          'Unable to update bookmarks.',
        ),
        'error',
      );
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t.messaging.linkCopied, 'info');
    } catch {
      showToast(window.location.href, 'info');
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-sm font-medium text-slate-700">
        {t.common.loading}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-display font-bold text-[#142B4A]">
          {lang === 'fr' ? 'Profil introuvable ou privé' : 'Profile not found or private'}
        </h1>
        <Link to="/professionals" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
          {t.directories.viewProfile}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-7 sm:py-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <div className="lg:col-span-8 space-y-6 sm:space-y-8 min-w-0">
          {/* Header Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 sm:gap-6">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-5">
            <SafeImage
              src={profile.photoUrl}
              alt={profile.displayName}
              fallbackText={profile.displayName}
              variant="avatar"
              className="w-20 h-20 rounded-xl object-cover shrink-0"
            />
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
                  {profile.displayName}
                </h1>
                {profile.verified && <CheckCircle2 className="w-5 h-5 text-[#1D4ED8] shrink-0" />}
              </div>
              <p className="text-base text-slate-800 font-medium">{profile.headline}</p>
              <div className="text-xs font-medium text-slate-700 flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-600" />
                  {profile.city}, {profile.country}
                </span>
                {profile.industry && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{profile.industry}</span>
                  </>
                )}
                {typeof profile.experienceYears === 'number' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{profile.experienceYears} ans d’expérience</span>
                  </>
                )}
                {profile.isChurchMember && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {profile.churchCommunity ||
                        (lang === 'fr' ? 'Membre communautaire' : 'Community member')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {firebaseUser && (
            <button
              type="button"
              onClick={() => setReportOpen((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:text-red-700 hover:border-red-300 shrink-0 w-full sm:w-auto min-h-[38px]"
            >
              <Flag className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Signaler' : 'Report'}
            </button>
          )}
        </div>

        {reportOpen && (
          <form onSubmit={handleReport} className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
            {reportSent ? (
              <p className="text-xs font-medium text-emerald-800">
                {lang === 'fr' ? 'Signalement enregistré.' : 'Report submitted.'}
              </p>
            ) : (
              <>
                <input
                  type="text"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder={lang === 'fr' ? 'Motif du signalement…' : 'Reason for report…'}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  required
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
                >
                  {t.common.submit}
                </button>
              </>
            )}
          </form>
        )}

        {profile.biography && (
          <div className="pt-4 border-t border-slate-100">
            <h2 className="text-sm font-display font-semibold text-[#142B4A] mb-2">
              {lang === 'fr' ? 'À propos' : 'Biography'}
            </h2>
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {profile.biography}
            </p>
          </div>
        )}

        {/* Respect Contact Visibility & Availability Visibility */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-4 sm:gap-6 text-xs font-medium text-slate-700">
          {profile.availabilityVisibility === 'public' && profile.availability && (
            <div>
              <span className="font-semibold text-[#0F172A]">
                {lang === 'fr' ? 'Disponibilité : ' : 'Availability: '}
              </span>
              {t.status[profile.availability]}
            </div>
          )}
          {profile.contactVisibility === 'public' && (profile.publicEmail || profile.publicPhone) && (
            firebaseUser ? (
              <>
                {profile.publicEmail && (
                  <span className="inline-flex items-center gap-1.5 break-all">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    {profile.publicEmail}
                  </span>
                )}
                {profile.publicPhone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    {profile.publicPhone}
                  </span>
                )}
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-[#1D4ED8] font-semibold hover:underline"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" />
                {lang === 'fr'
                  ? 'Connectez-vous pour voir les coordonnées'
                  : 'Sign in to view contact details'}
              </Link>
            )
          )}
          {profile.links?.website && sanitizeExternalUrl(profile.links.website) && (
            <a
              href={sanitizeExternalUrl(profile.links.website)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
            >
              <Globe className="w-3.5 h-3.5" />
              Website
            </a>
          )}
          {profile.links?.linkedin && sanitizeExternalUrl(profile.links.linkedin) && (
            <a
              href={sanitizeExternalUrl(profile.links.linkedin)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              LinkedIn
            </a>
          )}
          {profile.links?.github && sanitizeExternalUrl(profile.links.github) && (
            <a
              href={sanitizeExternalUrl(profile.links.github)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              GitHub
            </a>
          )}
        </div>
      </div>

      {/* Skills */}
      {(skills.length > 0 || (profile.skillsList && profile.skillsList.length > 0)) && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-lg font-display font-semibold text-[#142B4A]">
            {t.dashboard.skills}
          </h2>
          {skills.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
              {skills.map((sk) => (
                <div key={sk.recordId} className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="font-semibold text-sm text-[#0F172A]">{sk.name}</div>
                  <div className="text-xs font-medium text-slate-700 mt-0.5">
                    {t.status[sk.level]} · {sk.years} ans
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-slate-800">{profile.skillsList?.join(' · ')}</div>
          )}
        </section>
      )}

      {/* Experience & Education */}
      {(experiences.length > 0 || educations.length > 0 || certifications.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {experiences.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {t.dashboard.experience}
              </h2>
              <div className="space-y-4">
                {experiences.map((exp) => (
                  <div key={exp.experienceId} className="pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
                    <div className="font-semibold text-sm text-[#0F172A]">{exp.jobTitle}</div>
                    <div className="text-xs text-[#1D4ED8] font-semibold">{exp.companyName}</div>
                    <div className="text-xs font-medium text-slate-700 mt-0.5">
                      {exp.startDate} – {exp.currentPosition ? (lang === 'fr' ? 'Présent' : 'Present') : exp.endDate}
                    </div>
                    {exp.responsibilities && (
                      <p className="text-xs text-slate-700 mt-2 leading-relaxed">{exp.responsibilities}</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {(educations.length > 0 || certifications.length > 0) && (
            <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {t.dashboard.education}
              </h2>
              <div className="space-y-4">
                {educations.map((edu) => (
                  <div key={edu.educationId} className="pb-3 border-b border-slate-100 last:border-b-0">
                    <div className="font-semibold text-sm text-[#0F172A]">{edu.degree}</div>
                    <div className="text-xs font-medium text-slate-700">{edu.institution}</div>
                    <div className="text-xs text-slate-700 mt-0.5">
                      {edu.startDate} – {edu.endDate || '—'}
                    </div>
                  </div>
                ))}
                {certifications.map((cert) => (
                  <div key={cert.certificationId} className="pb-3 border-b border-slate-100 last:border-b-0">
                    <div className="font-semibold text-sm text-[#0F172A]">{cert.name}</div>
                    <div className="text-xs font-medium text-slate-700">
                      {cert.issuer} {cert.issueDate ? `· ${cert.issueDate}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Portfolio Projects (respects portfolioVisibility) */}
      {profile.portfolioVisibility === 'public' && projects.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-lg font-display font-semibold text-[#142B4A]">
            {t.dashboard.portfolio}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {projects.map((proj) => (
              <div key={proj.projectId} className="border border-slate-200 rounded-xl overflow-hidden">
                {proj.imageUrls?.[0] && (
                  <div className="aspect-4/3 bg-slate-100">
                    <SafeImage
                      src={proj.imageUrls[0]}
                      alt={proj.title}
                      fallbackText={proj.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="p-4 space-y-1.5">
                  <h3 className="font-display font-semibold text-sm text-[#0F172A]">{proj.title}</h3>
                  <p className="text-xs text-slate-700 line-clamp-3">{proj.description}</p>
                  <div className="text-xs font-medium text-slate-700 pt-1">{proj.technologies.join(' · ')}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Services */}
      {services.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="text-lg font-display font-semibold text-[#142B4A]">
            {t.dashboard.services}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {services.map((srv) => (
              <div key={srv.serviceId} className="p-4 border border-slate-200 rounded-lg space-y-2 flex flex-col justify-between">
                <div className="space-y-1">
                  <div className="font-semibold text-sm text-[#0F172A]">{srv.title}</div>
                  <p className="text-xs text-slate-700">{srv.description}</p>
                  {srv.pricingModel && (
                    <div className="text-xs font-semibold text-[#1D4ED8] pt-1">{srv.pricingModel}</div>
                  )}
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setContactTarget({
                        recipientUid: profile.ownerUid,
                        recipientName: profile.displayName,
                        contextType: 'service',
                        contextId: srv.serviceId,
                        contextTitle: srv.title,
                        defaultInquiryType: 'mission',
                        defaultSubject: `${lang === 'fr' ? 'Demande de devis' : 'Quote Request'} : ${srv.title}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {t.messaging.requestQuoteButton}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
        </div>

        {/* Sticky Action Summary Sidebar */}
        <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[#1D4ED8] uppercase tracking-wide">
                {lang === 'fr' ? 'Synthèse & Contact' : 'Profile Summary'}
              </div>
              <h2 className="font-display font-bold text-lg text-[#142B4A]">
                {profile.displayName}
              </h2>
              <p className="text-xs text-slate-700">{profile.profession || profile.headline}</p>
            </div>

            <div className="space-y-2.5 text-xs text-slate-700 pt-3 border-t border-slate-100">
              {profile.availabilityVisibility === 'public' && profile.availability && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.directories.availability}</span>
                  <span className="font-semibold text-[#142B4A]">{t.status[profile.availability]}</span>
                </div>
              )}
              {profile.preferredEmploymentType && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.directories.employmentType}</span>
                  <span className="font-semibold text-[#0F172A] inline-flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5 text-slate-500" />
                    {t.status[profile.preferredEmploymentType]}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">{t.directories.city}</span>
                <span className="font-medium text-[#0F172A]">
                  {profile.city}, {profile.country}
                </span>
              </div>
              {typeof profile.experienceYears === 'number' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.dashboard.experience}</span>
                  <span className="font-semibold text-[#0F172A] tabular-nums">
                    {profile.experienceYears} {lang === 'fr' ? 'ans' : 'yrs'}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() =>
                  setContactTarget({
                    recipientUid: profile.ownerUid,
                    recipientName: profile.displayName,
                    contextType: 'profile',
                    contextId: profile.profileId,
                    contextTitle: profile.headline,
                    defaultInquiryType: 'mission',
                    defaultSubject: `${lang === 'fr' ? 'Prise de contact' : 'Inquiry'} — ${profile.displayName}`,
                  })
                }
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg transition-colors"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>{t.messaging.contactProfileButton}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                {firebaseUser ? (
                  <button
                    type="button"
                    onClick={handleToggleSave}
                    className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border ${
                      saved
                        ? 'border-[#1D4ED8] text-[#1D4ED8] bg-[#2563EB]/10'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {saved ? t.directories.savedItem : t.directories.saveItem}
                  </button>
                ) : (
                  <Link
                    to="/login"
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {t.directories.saveItem}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {t.messaging.copyLink}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <DirectContactModal target={contactTarget} onClose={() => setContactTarget(null)} />
    </div>
  );
};
