import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Building2, CheckCircle2, MapPin, Globe, Mail, MessageSquare, Share2 } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { fetchCompanyById } from '../../services/companies/companyService';
import { fetchPublishedJobs } from '../../services/jobs/jobService';
import type { Company, JobListing } from '../../types/domain';
import { sanitizeExternalUrl, sanitizeImageUrl } from '../../utils/helpers';
import { SafeImage } from '../../components/common/SafeImage';
import {
  DirectContactModal,
  type DirectContactTarget,
} from '../../components/messaging/DirectContactModal';
import { getUserErrorMessage } from '../../utils/exceptions';

export const CompanyDetailPage: React.FC = () => {
  const { companyId } = useParams<{ companyId: string }>();
  const { lang, t } = useLanguage();
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [company, setCompany] = useState<Company | null>(null);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [contactTarget, setContactTarget] = useState<DirectContactTarget | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let active = true;
    Promise.all([fetchCompanyById(companyId), fetchPublishedJobs({ maxResults: 50 })])
      .then(([co, allJobs]) => {
        if (!active) return;
        setCompany(co);
        setJobs(allJobs.filter((j) => j.companyId === companyId));
      })
      .catch((err) => {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger cette entreprise pour le moment.',
              'Unable to load this company right now.',
            ),
            'error',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [companyId, lang, showToast]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast(t.messaging.linkCopied, 'info');
    } catch {
      showToast(window.location.href, 'info');
    }
  };

  if (loading) {
    return <div className="max-w-4xl mx-auto px-4 py-16 text-sm font-medium text-slate-700">{t.common.loading}</div>;
  }

  if (!company) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm font-medium text-slate-700">
        {lang === 'fr' ? 'Entreprise introuvable.' : 'Company not found.'}
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6 sm:space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0">
            {sanitizeImageUrl(company.logoUrl) ? (
              <SafeImage
                src={company.logoUrl}
                alt={company.name}
                fallbackText={company.name}
                variant="avatar"
                className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-[#142B4A] text-white flex items-center justify-center shrink-0">
                <Building2 className="w-7 h-7" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{company.name}</h1>
                {company.verified && <CheckCircle2 className="w-5 h-5 text-[#1D4ED8] shrink-0" />}
              </div>
              <div className="text-sm font-medium text-slate-700 mt-0.5">
                {company.entityType === 'organization'
                  ? `${company.organizationType || (lang === 'fr' ? 'Organisation' : 'Organization')} · ${company.industry}`
                  : company.industry}
              </div>
              <div className="text-xs font-medium text-slate-700 flex flex-wrap items-center gap-3 mt-2">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-600" />
                  {company.city}, {company.country}
                </span>
                {company.size && <span>· {company.size}</span>}
                {company.website && sanitizeExternalUrl(company.website) && (
                  <a
                    href={sanitizeExternalUrl(company.website)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Site web
                  </a>
                )}
                {company.publicEmail && (
                  firebaseUser ? (
                    <span className="inline-flex items-center gap-1 break-all">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {company.publicEmail}
                    </span>
                  ) : (
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {lang === 'fr'
                        ? 'Connectez-vous pour voir l’e-mail'
                        : 'Sign in to view email'}
                    </Link>
                  )
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setContactTarget({
                  recipientUid: company.ownerUid,
                  recipientName: company.name,
                  contextType: 'company',
                  contextId: company.companyId,
                  contextTitle: company.name,
                  defaultInquiryType: 'partnership',
                  defaultSubject: `${lang === 'fr' ? 'Prise de contact' : 'Inquiry'} — ${company.name}`,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg min-h-[40px]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              {company.entityType === 'organization'
                ? lang === 'fr'
                  ? 'Contacter l’organisation'
                  : 'Contact organization'
                : t.messaging.contactCompanyButton}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 min-h-[40px]"
            >
              <Share2 className="w-3.5 h-3.5" />
              {t.messaging.copyLink}
            </button>
          </div>
        </div>

        {company.description && (
          <p className="text-sm text-slate-800 leading-relaxed pt-4 border-t border-slate-100 whitespace-pre-line">
            {company.description}
          </p>
        )}
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
        <h2 className="text-lg font-display font-semibold text-[#142B4A]">
          {lang === 'fr' ? 'Offres d’emploi actives' : 'Open Opportunities'}
        </h2>
        {jobs.length === 0 ? (
          <p className="text-sm text-slate-700">{t.common.noData}</p>
        ) : (
          <div className="space-y-3">
            {jobs.map((job) => (
              <Link
                key={job.jobId}
                to={`/jobs?jobId=${job.jobId}`}
                className="block p-4 border border-slate-200 rounded-lg hover:border-[#2563EB]/50 transition-colors"
              >
                <div className="font-semibold text-sm text-[#0F172A]">{job.title}</div>
                <div className="text-xs font-medium text-slate-700 mt-1">
                  {job.city}, {job.country} · {t.status[job.workMode]} · {t.status[job.employmentType]}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <DirectContactModal target={contactTarget} onClose={() => setContactTarget(null)} />
    </div>
  );
};

