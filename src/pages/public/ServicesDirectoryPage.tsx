import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, MapPin, MessageSquare } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { fetchPublicServices } from '../../services/profiles/profileService';
import type { ServiceOffering } from '../../types/domain';
import {
  DirectContactModal,
  type DirectContactTarget,
} from '../../components/messaging/DirectContactModal';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ServicesDirectoryPage: React.FC = () => {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [services, setServices] = useState<ServiceOffering[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [contactTarget, setContactTarget] = useState<DirectContactTarget | null>(null);
  const pageSize = 9;

  useEffect(() => {
    let active = true;
    fetchPublicServices(80)
      .then((list) => {
        if (active) setServices(list);
      })
      .catch((err) => {
        if (active) {
          showToast(
            getUserErrorMessage(
              err,
              lang,
              'Impossible de charger les services.',
              'Unable to load services directory.',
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

  const topCategories = useMemo(() => {
    const counts = new Map<string, number>();
    services.forEach((s) => {
      const cat = s.category?.trim();
      if (cat) counts.set(cat, (counts.get(cat) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name]) => name);
  }, [services]);

  const filtered = useMemo(() => {
    return services.filter((s) => {
      if (
        search &&
        !s.title.toLowerCase().includes(search.toLowerCase()) &&
        !s.description.toLowerCase().includes(search.toLowerCase()) &&
        !s.providerName.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      if (category && !s.category.toLowerCase().includes(category.toLowerCase())) return false;
      return true;
    });
  }, [services, search, category]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">{t.nav.services}</h1>
          <p className="text-sm text-slate-700 mt-1">
            {lang === 'fr'
              ? 'Prestations professionnelles, conseil et services proposés par nos membres.'
              : 'Commercial services, advisory, and specialized capabilities offered by members.'}
          </p>
        </div>
        <div className="text-sm font-semibold text-slate-700 tabular-nums">
          {filtered.length} {t.directories.resultsCount}
        </div>
      </div>

      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          <input
            type="text"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            placeholder={t.directories.industry}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        {topCategories.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCategory('');
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                !category
                  ? 'bg-[#142B4A] text-white border-[#142B4A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {lang === 'fr' ? 'Tous les services' : 'All Services'}
            </button>
            {topCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory((prev) => (prev === cat ? '' : cat));
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  category === cat
                    ? 'bg-[#142B4A] text-white border-[#142B4A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 sm:p-12 text-center text-sm font-medium text-slate-700">
          {t.directories.emptyTitle}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {paginated.map((srv) => (
            <div
              key={srv.serviceId}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">{srv.category}</div>
                <h3 className="font-display font-semibold text-base text-[#0F172A]">{srv.title}</h3>
                <p className="text-sm text-slate-800 line-clamp-3">{srv.description}</p>
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs font-medium text-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#142B4A] truncate">{srv.providerName}</span>
                  {srv.pricingModel && <span className="shrink-0">{srv.pricingModel}</span>}
                </div>
                {(srv.city || srv.country) && (
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span className="truncate">{[srv.city, srv.country].filter(Boolean).join(', ')}</span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {srv.profileId ? (
                    <Link
                      to={`/profile/${srv.profileId}`}
                      className="text-[#1D4ED8] font-semibold hover:underline"
                    >
                      {t.directories.viewProfile}
                    </Link>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setContactTarget({
                        recipientUid: srv.ownerUid,
                        recipientName: srv.providerName,
                        contextType: 'service',
                        contextId: srv.serviceId,
                        contextTitle: srv.title,
                        defaultInquiryType: 'mission',
                        defaultSubject: `${lang === 'fr' ? 'Demande de devis' : 'Quote Request'} : ${srv.title}`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {t.messaging.requestQuoteButton}
                  </button>
                </div>
              </div>
            </div>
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

      <DirectContactModal target={contactTarget} onClose={() => setContactTarget(null)} />
    </div>
  );
};

