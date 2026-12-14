import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Briefcase, MapPin, Bookmark, Search, CheckCircle2, Upload } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  fetchPublishedJobs,
  fetchSavedJobIds,
  toggleSavedJob,
  submitJobApplication,
} from '../../services/jobs/jobService';
import { fetchMyProfiles, uploadPrivateCv } from '../../services/profiles/profileService';
import { fetchCompanyById } from '../../services/companies/companyService';
import type { JobListing } from '../../types/domain';
import { applicationSchema } from '../../schemas/validation';
import { normalizeSearchText } from '../../services/search/globalSearchService';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';

export const JobsDirectoryPage: React.FC = () => {
  const { lang, t } = useLanguage();
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedJob, setSelectedJob] = useState<JobListing | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [country, setCountry] = useState('');
  const [workMode, setWorkMode] = useState('');
  const [employmentType, setEmploymentType] = useState('');

  // Application form
  const [coverLetter, setCoverLetter] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState('');
  const [applySuccess, setApplySuccess] = useState(false);

  useEffect(() => {
    const qParam = searchParams.get('q');
    if (qParam !== null) {
      setSearch(qParam);
    } else if (!searchParams.get('jobId')) {
      setSearch('');
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const list = await fetchPublishedJobs({
          country: country || undefined,
          workMode: workMode || undefined,
          employmentType: employmentType || undefined,
          maxResults: 80,
        });
        if (!active) return;
        setJobs(list);
        const paramId = searchParams.get('jobId');
        if (paramId) {
          const found = list.find((j) => j.jobId === paramId);
          if (found) setSelectedJob(found);
        } else if (list.length > 0 && !selectedJob) {
          setSelectedJob(list[0]);
        }
        if (firebaseUser) {
          const saved = await fetchSavedJobIds(firebaseUser.uid);
          if (active) setSavedIds(saved);
        } else if (active) {
          setSavedIds([]);
        }
      } catch (err) {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger les offres pour le moment.',
              'Unable to load opportunities right now.',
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
  }, [country, workMode, employmentType, firebaseUser, searchParams, lang, showToast]);

  const filtered = useMemo(() => {
    if (!search.trim()) return jobs;
    const tokens = normalizeSearchText(search).split(' ').filter(Boolean);
    return jobs.filter((j) => {
      const haystack = normalizeSearchText(
        [j.title, j.companyName, j.city, j.country, j.description, ...j.requiredSkills].join(' '),
      );
      return tokens.every((tok) => haystack.includes(tok));
    });
  }, [jobs, search]);

  useEffect(() => {
    if (!searchParams.get('jobId') && filtered.length > 0) {
      if (!selectedJob || !filtered.some((j) => j.jobId === selectedJob.jobId)) {
        setSelectedJob(filtered[0]);
      }
    }
  }, [filtered, selectedJob, searchParams]);

  const handleToggleSave = async (jobId: string) => {
    if (!firebaseUser) return;
    try {
      const isSaved = savedIds.includes(jobId);
      const next = await toggleSavedJob(firebaseUser.uid, jobId, isSaved);
      setSavedIds((prev) => (next ? [...prev, jobId] : prev.filter((id) => id !== jobId)));
      showToast(
        next
          ? lang === 'fr'
            ? 'Offre enregistrée dans vos favoris.'
            : 'Job saved to your bookmarks.'
          : lang === 'fr'
          ? 'Offre retirée des favoris.'
          : 'Job removed from bookmarks.',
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

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedJob) return;
    setApplyError('');
    setApplySuccess(false);

    const parsed = applicationSchema.safeParse({ coverLetter });
    if (!parsed.success) {
      setApplyError(toAppException(parsed.error).getUserMessage(lang));
      return;
    }

    setSubmitting(true);
    try {
      const myProfiles = await fetchMyProfiles(firebaseUser.uid);
      const primaryProfile = myProfiles[0];
      if (!primaryProfile) {
        setApplyError(
          lang === 'fr'
            ? 'Veuillez d’abord créer votre profil professionnel avant de postuler.'
            : 'Please create your professional profile before applying.',
        );
        return;
      }

      const company = await fetchCompanyById(selectedJob.companyId);
      const companyOwnerUid = company?.ownerUid || selectedJob.ownerUid;

      let cvPath = '';
      if (cvFile) {
        cvPath = await uploadPrivateCv(firebaseUser.uid, cvFile);
      }

      await submitJobApplication({
        job: selectedJob,
        companyOwnerUid,
        applicantUid: firebaseUser.uid,
        profileId: primaryProfile.profileId,
        applicantName: primaryProfile.displayName,
        coverLetter: parsed.data.coverLetter,
        cvUrl: cvPath,
      });

      setApplySuccess(true);
      setCoverLetter('');
      setCvFile(null);
      showToast(
        lang === 'fr'
          ? 'Candidature transmise avec succès.'
          : 'Application submitted successfully.',
        'success',
      );
    } catch (err) {
      setApplyError(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’envoyer votre candidature pour le moment.',
          'Unable to submit your application right now.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">{t.nav.jobs}</h1>
          <p className="text-sm text-slate-700 mt-1">
            {lang === 'fr'
              ? 'Opportunités d’emploi et missions publiées par les entreprises vérifiées.'
              : 'Published career and contract opportunities from verified organizations.'}
          </p>
        </div>
        <div className="text-sm font-semibold text-slate-700 tabular-nums">
          {filtered.length} {t.directories.resultsCount}
        </div>
      </div>

      {/* Filters & Quick Filter Chips */}
      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.directories.search}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <input
            type="text"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder={t.directories.country}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <select
            value={workMode}
            onChange={(e) => setWorkMode(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{t.directories.workMode}</option>
            <option value="remote">{t.status.remote}</option>
            <option value="hybrid">{t.status.hybrid}</option>
            <option value="onsite">{t.status.onsite}</option>
          </select>
          <select
            value={employmentType}
            onChange={(e) => setEmploymentType(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">{t.directories.employmentType}</option>
            <option value="full_time">{t.status.full_time}</option>
            <option value="part_time">{t.status.part_time}</option>
            <option value="freelance">{t.status.freelance}</option>
            <option value="contract">{t.status.contract}</option>
            <option value="internship">{t.status.internship}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setWorkMode('');
              setEmploymentType('');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              !workMode && !employmentType
                ? 'bg-[#142B4A] text-white border-[#142B4A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {lang === 'fr' ? 'Toutes les offres' : 'All Jobs'}
          </button>
          <button
            type="button"
            onClick={() => setWorkMode((prev) => (prev === 'remote' ? '' : 'remote'))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              workMode === 'remote'
                ? 'bg-[#142B4A] text-white border-[#142B4A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {t.status.remote}
          </button>
          <button
            type="button"
            onClick={() => setWorkMode((prev) => (prev === 'hybrid' ? '' : 'hybrid'))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              workMode === 'hybrid'
                ? 'bg-[#142B4A] text-white border-[#142B4A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {t.status.hybrid}
          </button>
          <button
            type="button"
            onClick={() => setEmploymentType((prev) => (prev === 'full_time' ? '' : 'full_time'))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              employmentType === 'full_time'
                ? 'bg-[#142B4A] text-white border-[#142B4A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {t.status.full_time}
          </button>
          <button
            type="button"
            onClick={() => setEmploymentType((prev) => (prev === 'freelance' ? '' : 'freelance'))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              employmentType === 'freelance'
                ? 'bg-[#142B4A] text-white border-[#142B4A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {t.status.freelance}
          </button>
          {(search || country || workMode || employmentType) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCountry('');
                setWorkMode('');
                setEmploymentType('');
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              {t.directories.reset}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-12 text-center text-sm font-medium text-slate-700">
          {t.directories.emptyTitle}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Job List */}
          <div className="lg:col-span-5 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-1 space-y-3">
            {filtered.map((job) => {
              const active = selectedJob?.jobId === job.jobId;
              return (
                <button
                  key={job.jobId}
                  type="button"
                  onClick={() => {
                    setSelectedJob(job);
                    setApplyError('');
                    setApplySuccess(false);
                    if (window.innerWidth < 1024) {
                      setTimeout(() => {
                        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 50);
                    }
                  }}
                  className={`w-full text-left bg-white border rounded-xl p-4 sm:p-5 transition-colors ${
                    active ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold text-[#1D4ED8]">{job.companyName}</div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A] mt-1">
                    {job.title}
                  </h3>
                  <div className="text-xs font-medium text-slate-700 mt-2 flex flex-wrap items-center gap-2">
                    <span>
                      {job.city}, {job.country}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{t.status[job.workMode]}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.status[job.employmentType]}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Job Detail & Apply (Sticky Master-Detail) */}
          <div
            ref={detailRef}
            className="lg:col-span-7 lg:sticky lg:top-20 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto bg-white border border-slate-200 rounded-xl p-4 sm:p-8 space-y-6 scroll-mt-20"
          >
            {selectedJob && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-100 pb-5">
                  <div>
                    <Link
                      to={`/company/${selectedJob.companyId}`}
                      className="text-sm font-semibold text-[#1D4ED8] hover:underline"
                    >
                      {selectedJob.companyName}
                    </Link>
                    <h2 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A] mt-1">
                      {selectedJob.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-slate-700 mt-2">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-600" />
                        {selectedJob.city}, {selectedJob.country}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-slate-600" />
                        {t.status[selectedJob.employmentType]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{t.status[selectedJob.workMode]}</span>
                      {selectedJob.salaryRange && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#0F172A]">{selectedJob.salaryRange}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {firebaseUser && (
                    <button
                      type="button"
                      onClick={() => handleToggleSave(selectedJob.jobId)}
                      className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border shrink-0 min-h-[40px] w-full sm:w-auto ${
                        savedIds.includes(selectedJob.jobId)
                          ? 'border-[#1D4ED8] text-[#1D4ED8] bg-[#2563EB]/10'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      {savedIds.includes(selectedJob.jobId)
                        ? t.directories.savedItem
                        : t.directories.saveItem}
                    </button>
                  )}
                </div>

                <div className="space-y-4 text-sm text-slate-800 leading-relaxed">
                  <div>
                    <h3 className="font-display font-semibold text-[#142B4A] mb-1">
                      {lang === 'fr' ? 'Description du poste' : 'Role Description'}
                    </h3>
                    <p className="whitespace-pre-line">{selectedJob.description}</p>
                  </div>
                  {selectedJob.responsibilities && (
                    <div>
                      <h3 className="font-display font-semibold text-[#142B4A] mb-1">
                        {lang === 'fr' ? 'Responsabilités' : 'Responsibilities'}
                      </h3>
                      <p className="whitespace-pre-line">{selectedJob.responsibilities}</p>
                    </div>
                  )}
                  {selectedJob.requirements && (
                    <div>
                      <h3 className="font-display font-semibold text-[#142B4A] mb-1">
                        {lang === 'fr' ? 'Prérequis' : 'Requirements'}
                      </h3>
                      <p className="whitespace-pre-line">{selectedJob.requirements}</p>
                    </div>
                  )}
                  {selectedJob.requiredSkills.length > 0 && (
                    <div>
                      <h3 className="font-display font-semibold text-[#142B4A] mb-1">
                        {lang === 'fr' ? 'Compétences demandées' : 'Required Skills'}
                      </h3>
                      <div className="text-slate-700 font-medium">{selectedJob.requiredSkills.join(' · ')}</div>
                    </div>
                  )}
                </div>

                {/* Application Form */}
                <div className="pt-6 border-t border-slate-200">
                  <h3 className="font-display font-semibold text-base text-[#142B4A] mb-3">
                    {t.directories.applyNow}
                  </h3>
                  {!firebaseUser ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <span className="text-sm text-slate-700">
                        {lang === 'fr'
                          ? 'Connectez-vous pour soumettre votre candidature.'
                          : 'Sign in to submit your application.'}
                      </span>
                      <Link
                        to="/login"
                        className="w-full sm:w-auto text-center px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg whitespace-nowrap"
                      >
                        {t.nav.login}
                      </Link>
                    </div>
                  ) : applySuccess ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 flex items-center gap-2 text-sm text-emerald-800">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {lang === 'fr'
                          ? 'Votre candidature a été transmise avec succès. Suivez son avancement dans votre tableau de bord.'
                          : 'Your application has been submitted. Track its status in your dashboard.'}
                      </span>
                    </div>
                  ) : (
                    <form onSubmit={handleApply} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          {lang === 'fr' ? 'Lettre de motivation / Présentation' : 'Cover Letter / Note'}
                        </label>
                        <textarea
                          rows={4}
                          value={coverLetter}
                          onChange={(e) => setCoverLetter(e.target.value)}
                          placeholder={
                            lang === 'fr'
                              ? 'Présentez votre parcours et votre adéquation avec ce poste…'
                              : 'Share your relevant experience and motivation for this role…'
                          }
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-800 mb-1">
                          {lang === 'fr' ? 'Joindre votre CV (PDF/DOCX, stockage privé)' : 'Attach CV (PDF/DOCX, private storage)'}
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50 min-h-[40px]">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{cvFile ? cvFile.name : lang === 'fr' ? 'Choisir un fichier' : 'Choose file'}</span>
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                              onChange={(e) => {
                                const file = e.target.files?.[0] || null;
                                e.target.value = '';
                                setCvFile(file);
                                if (applyError) setApplyError('');
                              }}
                              className="hidden"
                            />
                          </label>
                          {cvFile && (
                            <button
                              type="button"
                              onClick={() => {
                                setCvFile(null);
                                if (applyError) setApplyError('');
                              }}
                              className="px-2.5 py-2 text-xs font-semibold text-slate-700 hover:text-red-700"
                            >
                              {lang === 'fr' ? 'Retirer' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </div>

                      {applyError && <div className="text-xs font-medium text-red-700">{applyError}</div>}

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg disabled:opacity-60 min-h-[44px]"
                      >
                        {submitting ? t.common.loading : t.directories.applyNow}
                      </button>
                    </form>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
