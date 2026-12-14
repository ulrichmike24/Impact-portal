import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Building2, CheckCircle2, MapPin, Search } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { fetchPublicCompanies } from '../../services/companies/companyService';
import type { Company } from '../../types/domain';
import { normalizeSearchText } from '../../services/search/globalSearchService';
import { SafeImage } from '../../components/common/SafeImage';
import { sanitizeImageUrl } from '../../utils/helpers';
import { getUserErrorMessage } from '../../utils/exceptions';

export const CompaniesDirectoryPage: React.FC = () => {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [country, setCountry] = useState('');
  const [industry, setIndustry] = useState('');
  const [entityFilter, setEntityFilter] = useState<'all' | 'company' | 'organization'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 9;

  useEffect(() => {
    setSearch(searchParams.get('q') || '');
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    fetchPublicCompanies(80)
      .then((list) => {
        if (active) setCompanies(list);
      })
      .catch((err) => {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger l’annuaire des entreprises.',
              'Unable to load companies directory.',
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
    return companies.filter((c) => {
      if (entityFilter !== 'all') {
        const kind = c.entityType || 'company';
        if (kind !== entityFilter) return false;
      }
      if (search.trim()) {
        const tokens = normalizeSearchText(search).split(' ').filter(Boolean);
        const haystack = normalizeSearchText(
          [c.name, c.industry, c.organizationType || '', c.city, c.country, c.description || ''].join(' '),
        );
        if (!tokens.every((tok) => haystack.includes(tok))) {
          return false;
        }
      }
      if (country && !c.country.toLowerCase().includes(country.toLowerCase())) return false;
      if (industry && !c.industry.toLowerCase().includes(industry.toLowerCase())) return false;
      return true;
    });
  }, [companies, entityFilter, search, country, industry]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">
            {lang === 'fr' ? 'Entreprises & Organisations' : 'Companies & Organizations'}
          </h1>
          <p className="text-sm text-slate-700 mt-1">
            {lang === 'fr'
              ? 'Entreprises, cabinets, ONG, fondations et organisations actives sur la plateforme.'
              : 'Verified companies, studios, NGOs, foundations, and organizations active on the platform.'}
          </p>
        </div>
        <div className="text-sm font-semibold text-slate-700 tabular-nums">
          {filtered.length} {t.directories.resultsCount}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t.directories.search}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={entityFilter}
          onChange={(e) => {
            setEntityFilter(e.target.value as 'all' | 'company' | 'organization');
            setPage(1);
          }}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="all">{lang === 'fr' ? 'Toutes les entités' : 'All entities'}</option>
          <option value="company">{lang === 'fr' ? 'Entreprises' : 'Companies'}</option>
          <option value="organization">{lang === 'fr' ? 'Organisations / ONG' : 'Organizations / NGOs'}</option>
        </select>
        <input
          type="text"
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            setPage(1);
          }}
          placeholder={t.directories.country}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
        <input
          type="text"
          value={industry}
          onChange={(e) => {
            setIndustry(e.target.value);
            setPage(1);
          }}
          placeholder={t.directories.industry}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-12 text-center text-sm font-medium text-slate-700">
          {t.directories.emptyTitle}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {paginated.map((co) => (
            <Link
              key={co.companyId}
              to={`/company/${co.companyId}`}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 hover:border-[#2563EB]/50 transition-colors flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  {sanitizeImageUrl(co.logoUrl) ? (
                    <SafeImage
                      src={co.logoUrl}
                      alt={co.name}
                      fallbackText={co.name}
                      variant="avatar"
                      className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#142B4A] text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-display font-semibold text-base text-[#0F172A] truncate">
                        {co.name}
                      </h3>
                      {co.verified && <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] shrink-0" />}
                    </div>
                    <p className="text-xs font-medium text-slate-700 truncate">
                      {co.entityType === 'organization'
                        ? `${co.organizationType || (lang === 'fr' ? 'Organisation' : 'Organization')} · ${co.industry}`
                        : co.industry}
                    </p>
                  </div>
                </div>
                {co.description && (
                  <p className="text-sm text-slate-800 line-clamp-3">{co.description}</p>
                )}
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs font-medium text-slate-700 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 min-w-0">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-600" />
                  <span className="truncate">{co.city}, {co.country}</span>
                </span>
                {co.size && <span className="shrink-0">{co.size}</span>}
              </div>
            </Link>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-4 py-2 text-xs font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg disabled:opacity-50 min-h-[40px]"
          >
            {t.directories.prev}
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-4 py-2 text-xs font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg disabled:opacity-50 min-h-[40px]"
          >
            {t.directories.next}
          </button>
        </div>
      )}
    </div>
  );
};
