import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Search, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { fetchPublicProjects } from '../../services/profiles/profileService';
import type { PortfolioProject } from '../../types/domain';
import { SafeImage } from '../../components/common/SafeImage';
import { sanitizeExternalUrl } from '../../utils/helpers';
import { getUserErrorMessage } from '../../utils/exceptions';

export const PortfoliosDirectoryPage: React.FC = () => {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<PortfolioProject | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicProjects(60)
      .then((list) => {
        if (active) setProjects(list);
      })
      .catch((err) => {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger les réalisations.',
              'Unable to load portfolio projects.',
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
  }, [lang, showToast]);

  const filtered = useMemo(() => {
    if (!search.trim()) return projects;
    const q = search.toLowerCase();
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.technologies.some((tech) => tech.toLowerCase().includes(q)),
    );
  }, [projects, search]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">{t.nav.portfolios}</h1>
          <p className="text-sm text-slate-700 mt-1">
            {lang === 'fr'
              ? 'Projets livrés, études de cas et réalisations publiées par la communauté.'
              : 'Delivered work, case studies, and engineering/business showcases.'}
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.directories.search}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-12 text-center text-sm font-medium text-slate-700">
          {t.directories.emptyTitle}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {filtered.map((proj) => (
            <button
              key={proj.projectId}
              type="button"
              onClick={() => setSelected(proj)}
              className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#2563EB]/50 transition-colors flex flex-col"
            >
              <div className="aspect-4/3 bg-slate-100 overflow-hidden w-full">
                <SafeImage
                  src={proj.imageUrls?.[0]}
                  alt={proj.title}
                  fallbackText={proj.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 sm:p-5 space-y-2 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">
                    {proj.technologies.slice(0, 3).join(' · ')}
                  </div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">
                    {proj.title}
                  </h3>
                  <p className="text-sm text-slate-800 line-clamp-2">{proj.description}</p>
                </div>
                <div className="text-xs font-semibold text-[#1D4ED8] pt-2">
                  {t.directories.viewProject}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <h2 className="font-display font-bold text-lg sm:text-xl text-[#142B4A]">{selected.title}</h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Fermer"
                className="p-2 rounded-lg border border-slate-300 text-slate-700 hover:text-slate-900 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {selected.imageUrls?.[0] && (
              <div className="aspect-16/9 rounded-lg overflow-hidden bg-slate-100">
                <SafeImage
                  src={selected.imageUrls[0]}
                  alt={selected.title}
                  fallbackText={selected.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {selected.description}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-700 pt-2 border-t border-slate-100">
              {selected.clientName && (
                <div>
                  <span className="font-semibold text-[#0F172A]">Client : </span>
                  {selected.clientName}
                </div>
              )}
              {selected.contribution && (
                <div>
                  <span className="font-semibold text-[#0F172A]">Contribution : </span>
                  {selected.contribution}
                </div>
              )}
              <div>
                <span className="font-semibold text-[#0F172A]">Technologies : </span>
                {selected.technologies.join(', ')}
              </div>
              {selected.skillsUsed.length > 0 && (
                <div>
                  <span className="font-semibold text-[#0F172A]">Compétences : </span>
                  {selected.skillsUsed.join(', ')}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {selected.profileId && (
                <Link
                  to={`/profile/${selected.profileId}`}
                  className="px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
                >
                  {t.directories.viewProfile}
                </Link>
              )}
              {sanitizeExternalUrl(selected.externalUrl) && (
                <a
                  href={sanitizeExternalUrl(selected.externalUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {lang === 'fr' ? 'Lien externe' : 'External link'}
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
