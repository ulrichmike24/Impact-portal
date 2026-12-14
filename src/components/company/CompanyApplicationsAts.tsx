import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutGrid,
  List,
  Search,
  MessageSquare,
  FileText,
  Lock,
  ExternalLink,
  X,
  StickyNote,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { updateApplicationRecruiterNotes } from '../../services/jobs/jobService';
import { recruiterNotesSchema } from '../../schemas/validation';
import type { ApplicationStatus, JobApplication, JobListing } from '../../types/domain';
import { formatFirestoreDate, sanitizeExternalUrl } from '../../utils/helpers';
import {
  DirectContactModal,
  type DirectContactTarget,
} from '../messaging/DirectContactModal';
import { getUserErrorMessage, toAppException } from '../../utils/exceptions';

const PIPELINE_STAGES: ApplicationStatus[] = [
  'received',
  'under_review',
  'shortlisted',
  'interview',
  'accepted',
  'rejected',
];

const DROPPABLE_STAGES: ApplicationStatus[] = [
  'under_review',
  'shortlisted',
  'interview',
  'accepted',
  'rejected',
];

const STAGE_ACCENTS: Record<ApplicationStatus, string> = {
  received: 'border-t-slate-400',
  under_review: 'border-t-[#2563EB]',
  shortlisted: 'border-t-indigo-500',
  interview: 'border-t-amber-500',
  accepted: 'border-t-emerald-600',
  rejected: 'border-t-red-500',
  withdrawn: 'border-t-slate-300',
};

export function groupApplicationsByStage(
  apps: JobApplication[],
): Record<ApplicationStatus, JobApplication[]> {
  const grouped: Record<ApplicationStatus, JobApplication[]> = {
    received: [],
    under_review: [],
    shortlisted: [],
    interview: [],
    accepted: [],
    rejected: [],
    withdrawn: [],
  };
  for (const app of apps) {
    grouped[app.status].push(app);
  }
  return grouped;
}

export const CompanyApplicationsAts: React.FC<{
  applications: JobApplication[];
  jobs: JobListing[];
  onStatusChange: (app: JobApplication, nextStatus: ApplicationStatus) => Promise<void>;
  onNotesSaved: (applicationId: string, notes: string) => void;
}> = ({ applications, jobs, onStatusChange, onNotesSaved }) => {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [jobFilter, setJobFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [draggedAppId, setDraggedAppId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<ApplicationStatus | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [activeApp, setActiveApp] = useState<JobApplication | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [contactTarget, setContactTarget] = useState<DirectContactTarget | null>(null);

  const jobOptions = useMemo(() => {
    const map = new Map<string, string>();
    jobs.forEach((j) => map.set(j.jobId, j.title));
    applications.forEach((a) => {
      if (!map.has(a.jobId)) map.set(a.jobId, a.jobTitle);
    });
    return Array.from(map.entries()).map(([jobId, title]) => ({ jobId, title }));
  }, [jobs, applications]);

  const filteredApplications = useMemo(() => {
    return applications.filter((app) => {
      if (jobFilter && app.jobId !== jobFilter) return false;
      if (searchQuery.trim()) {
        const needle = searchQuery.trim().toLowerCase();
        const hay = `${app.applicantName} ${app.jobTitle} ${app.companyName} ${app.coverLetter}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [applications, jobFilter, searchQuery]);

  const grouped = useMemo(
    () => groupApplicationsByStage(filteredApplications),
    [filteredApplications],
  );

  const openInspector = (app: JobApplication) => {
    setActiveApp(app);
    setNotesDraft(app.recruiterNotes || '');
  };

  const handleStageTransition = async (app: JobApplication, nextStatus: ApplicationStatus) => {
    if (['accepted', 'rejected', 'withdrawn'].includes(app.status)) return;
    if (nextStatus === app.status || nextStatus === 'received' || nextStatus === 'withdrawn') return;

    setUpdatingId(app.applicationId);
    try {
      await onStatusChange(app, nextStatus);
      if (activeApp?.applicationId === app.applicationId) {
        setActiveApp({ ...app, status: nextStatus });
      }
      showToast(`${t.ats.statusUpdated} (${t.status[nextStatus]})`, 'success');
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible de mettre à jour le statut de cette candidature.',
          'Unable to update application status.',
        ),
        'error',
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDropOnStage = async (targetStage: ApplicationStatus) => {
    setDragOverStage(null);
    if (!draggedAppId || !DROPPABLE_STAGES.includes(targetStage)) {
      setDraggedAppId(null);
      return;
    }
    const app = applications.find((a) => a.applicationId === draggedAppId);
    setDraggedAppId(null);
    if (!app) return;
    await handleStageTransition(app, targetStage);
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp) return;
    const parsed = recruiterNotesSchema.safeParse({ recruiterNotes: notesDraft });
    if (!parsed.success) {
      showToast(toAppException(parsed.error).getUserMessage(lang), 'error');
      return;
    }

    setSavingNotes(true);
    try {
      await updateApplicationRecruiterNotes(activeApp.applicationId, parsed.data.recruiterNotes);
      onNotesSaved(activeApp.applicationId, parsed.data.recruiterNotes);
      setActiveApp({ ...activeApp, recruiterNotes: parsed.data.recruiterNotes });
      showToast(t.ats.notesSaved, 'success');
    } catch (err) {
      showToast(
        getUserErrorMessage(
          err,
          lang,
          'Impossible d’enregistrer les notes.',
          'Unable to save notes.',
        ),
        'error',
      );
    } finally {
      setSavingNotes(false);
    }
  };

  const openCandidateMessage = (app: JobApplication) => {
    setContactTarget({
      recipientUid: app.applicantUid,
      recipientName: app.applicantName,
      contextType: 'application',
      contextId: app.applicationId,
      contextTitle: `${app.jobTitle} · ${app.companyName}`,
      defaultInquiryType: 'recruitment',
      defaultSubject: `${app.jobTitle} — ${app.companyName}`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {t.dashboard.companyApps}
          </h1>
          <p className="text-xs text-slate-600 mt-1">{t.ats.dragHint}</p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              viewMode === 'kanban'
                ? 'bg-white text-[#142B4A] shadow-xs'
                : 'text-slate-700 hover:text-[#142B4A]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{t.ats.kanbanView}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              viewMode === 'list'
                ? 'bg-white text-[#142B4A] shadow-xs'
                : 'text-slate-700 hover:text-[#142B4A]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>{t.ats.listView}</span>
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-center">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.ats.searchCandidate}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
        <select
          value={jobFilter}
          onChange={(e) => setJobFilter(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
        >
          <option value="">{t.ats.filterByJob}</option>
          {jobOptions.map((opt) => (
            <option key={opt.jobId} value={opt.jobId}>
              {opt.title}
            </option>
          ))}
        </select>
        <div className="text-xs font-semibold text-slate-700 sm:text-right tabular-nums">
          {filteredApplications.length} {t.directories.resultsCount}
          {grouped.withdrawn.length > 0 && (
            <span className="text-slate-500 font-normal ml-2">
              ({grouped.withdrawn.length} {t.status.withdrawn.toLowerCase()})
            </span>
          )}
        </div>
      </div>

      {filteredApplications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-700">
          {t.common.noData}
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="overflow-x-auto pb-4">
          <div className="flex gap-4 min-w-max items-start">
            {PIPELINE_STAGES.map((stage) => {
              const cards = grouped[stage];
              const isDropAllowed = DROPPABLE_STAGES.includes(stage);
              const isHighlighted = dragOverStage === stage && isDropAllowed;
              return (
                <div
                  key={stage}
                  onDragOver={(e) => {
                    if (!isDropAllowed) return;
                    e.preventDefault();
                    if (dragOverStage !== stage) setDragOverStage(stage);
                  }}
                  onDragLeave={() => {
                    if (dragOverStage === stage) setDragOverStage(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleDropOnStage(stage);
                  }}
                  className={`w-[272px] shrink-0 bg-[#F8FAFC] border border-slate-200 border-t-4 ${STAGE_ACCENTS[stage]} rounded-xl p-3 space-y-3 transition-colors ${
                    isHighlighted ? 'ring-2 ring-[#2563EB]/40 bg-blue-50/40' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <h2 className="text-xs font-display font-bold text-[#142B4A] uppercase tracking-wide">
                      {t.status[stage]}
                    </h2>
                    <span className="text-xs font-bold text-slate-700 tabular-nums">
                      {cards.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 min-h-[120px]">
                    {cards.length === 0 ? (
                      <div className="border border-dashed border-slate-300 rounded-lg p-4 text-center text-[11px] text-slate-500">
                        —
                      </div>
                    ) : (
                      cards.map((app) => {
                        const isFinal = ['accepted', 'rejected', 'withdrawn'].includes(app.status);
                        const isBusy = updatingId === app.applicationId;
                        return (
                          <div
                            key={app.applicationId}
                            draggable={!isFinal}
                            onDragStart={() => setDraggedAppId(app.applicationId)}
                            onDragEnd={() => {
                              setDraggedAppId(null);
                              setDragOverStage(null);
                            }}
                            className={`bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5 shadow-2xs ${
                              !isFinal ? 'cursor-grab active:cursor-grabbing hover:border-[#2563EB]/50' : ''
                            } ${isBusy ? 'opacity-60' : ''}`}
                          >
                            <div className="space-y-0.5">
                              <Link
                                to={`/profile/${app.profileId}`}
                                className="font-semibold text-sm text-[#142B4A] hover:underline block truncate"
                              >
                                {app.applicantName}
                              </Link>
                              <div className="text-xs font-medium text-[#1D4ED8] truncate">
                                {app.jobTitle}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                <span>{formatFirestoreDate(app.createdAt, lang)}</span>
                                {app.recruiterNotes && (
                                  <span className="inline-flex items-center gap-0.5 text-slate-700 font-medium">
                                    · <StickyNote className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                            </div>

                            {!isFinal ? (
                              <select
                                value={app.status}
                                disabled={isBusy}
                                aria-label={t.common.status}
                                onChange={(e) =>
                                  void handleStageTransition(app, e.target.value as ApplicationStatus)
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-[#0F172A]"
                              >
                                <option value="received" disabled>
                                  {t.status.received}
                                </option>
                                <option value="under_review">{t.status.under_review}</option>
                                <option value="shortlisted">{t.status.shortlisted}</option>
                                <option value="interview">{t.status.interview}</option>
                                <option value="accepted">{t.status.accepted}</option>
                                <option value="rejected">{t.status.rejected}</option>
                              </select>
                            ) : (
                              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>{t.ats.terminalLocked}</span>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                              <button
                                type="button"
                                onClick={() => openInspector(app)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#142B4A] hover:text-[#2563EB]"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                {t.ats.viewDetails}
                              </button>
                              <button
                                type="button"
                                onClick={() => openCandidateMessage(app)}
                                title={t.ats.contactCandidate}
                                aria-label={t.ats.contactCandidate}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-[#1D4ED8]"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
          {filteredApplications.map((app) => {
            const isFinal = ['accepted', 'rejected', 'withdrawn'].includes(app.status);
            const safeCv = sanitizeExternalUrl(app.cvUrl);
            return (
              <div key={app.applicationId} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-[#1D4ED8]">
                      {app.jobTitle} · {app.companyName}
                    </div>
                    <div className="font-semibold text-base text-[#0F172A] mt-0.5">
                      <Link to={`/profile/${app.profileId}`} className="hover:underline">
                        {app.applicantName}
                      </Link>
                    </div>
                    <div className="text-xs text-slate-700 mt-1">
                      {t.common.status} : <strong className="text-[#0F172A]">{t.status[app.status]}</strong> ·{' '}
                      {formatFirestoreDate(app.createdAt, lang)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {safeCv && (
                      <a
                        href={safeCv}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50"
                      >
                        CV
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => openInspector(app)}
                      className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-[#142B4A] hover:bg-slate-50"
                    >
                      {t.ats.viewDetails}
                    </button>
                    <button
                      type="button"
                      onClick={() => openCandidateMessage(app)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {t.ats.contactCandidate}
                    </button>
                    {!isFinal && (
                      <select
                        value={app.status}
                        onChange={(e) =>
                          void handleStageTransition(app, e.target.value as ApplicationStatus)
                        }
                        className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                      >
                        <option value="received" disabled>
                          {t.status.received}
                        </option>
                        <option value="under_review">{t.status.under_review}</option>
                        <option value="shortlisted">{t.status.shortlisted}</option>
                        <option value="interview">{t.status.interview}</option>
                        <option value="accepted">{t.status.accepted}</option>
                        <option value="rejected">{t.status.rejected}</option>
                      </select>
                    )}
                  </div>
                </div>
                <p className="text-sm text-slate-800 bg-[#F8FAFC] p-3.5 rounded-lg border border-slate-200 whitespace-pre-line">
                  {app.coverLetter}
                </p>
                {app.recruiterNotes && (
                  <div className="text-xs text-slate-700 bg-amber-50/70 border border-amber-200 rounded-lg px-3.5 py-2.5">
                    <strong className="text-[#142B4A]">{t.ats.recruiterNotes} : </strong>
                    {app.recruiterNotes}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Candidate Detail & Recruiter Notes Modal */}
      {activeApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          onClick={() => setActiveApp(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#F8FAFC]">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1D4ED8] truncate">
                  {activeApp.jobTitle} · {activeApp.companyName}
                </div>
                <h2 className="text-base font-display font-bold text-[#142B4A] truncate">
                  {activeApp.applicantName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveApp(null)}
                aria-label={t.common.close}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="text-xs text-slate-700 space-y-1">
                  <div>
                    {t.common.status} :{' '}
                    <strong className="text-[#142B4A]">{t.status[activeApp.status]}</strong>
                  </div>
                  <div>{formatFirestoreDate(activeApp.createdAt, lang)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/profile/${activeApp.profileId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {t.ats.viewProfile}
                  </Link>
                  {sanitizeExternalUrl(activeApp.cvUrl) && (
                    <a
                      href={sanitizeExternalUrl(activeApp.cvUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 text-[#142B4A] rounded-lg hover:bg-slate-50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {t.ats.attachedCv}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => openCandidateMessage(activeApp)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {t.ats.contactCandidate}
                  </button>
                </div>
              </div>

              {!['accepted', 'rejected', 'withdrawn'].includes(activeApp.status) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    {t.common.status}
                  </label>
                  <select
                    value={activeApp.status}
                    onChange={(e) =>
                      void handleStageTransition(activeApp, e.target.value as ApplicationStatus)
                    }
                    className="w-full sm:w-64 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="received" disabled>
                      {t.status.received}
                    </option>
                    <option value="under_review">{t.status.under_review}</option>
                    <option value="shortlisted">{t.status.shortlisted}</option>
                    <option value="interview">{t.status.interview}</option>
                    <option value="accepted">{t.status.accepted}</option>
                    <option value="rejected">{t.status.rejected}</option>
                  </select>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-1.5">
                  {t.ats.coverLetter}
                </h3>
                <div className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {activeApp.coverLetter}
                </div>
              </div>

              <form onSubmit={handleSaveNotes} className="space-y-2.5 pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-[#142B4A]">
                  {t.ats.recruiterNotes}
                </label>
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder={t.ats.notesPlaceholder}
                  maxLength={2000}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingNotes}
                    className="px-4 py-2 text-xs font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60"
                  >
                    {savingNotes ? t.common.loading : t.ats.saveNotes}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <DirectContactModal target={contactTarget} onClose={() => setContactTarget(null)} />
    </div>
  );
};
