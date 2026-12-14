import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Loader2,
  Search,
  User,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  loadGlobalSearchIndex,
  rankGlobalSearch,
  type GlobalSearchDataset,
} from '../../services/search/globalSearchService';
import { SafeImage } from '../common/SafeImage';

interface NavigableItem {
  id: string;
  to: string;
  group: 'professionals' | 'companies' | 'jobs';
}

export const GlobalHeaderSearch: React.FC<{
  idSuffix?: string;
  className?: string;
}> = ({ idSuffix = 'desktop', className = '' }) => {
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [dataset, setDataset] = useState<GlobalSearchDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const listboxId = `global-search-listbox-${idSuffix}`;

  const ensureDataset = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setLoadError(false);
    try {
      const next = await loadGlobalSearchIndex(forceRefresh);
      setDataset(next);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounce live filtering
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Close dropdown on navigation
  useEffect(() => {
    setIsOpen(false);
    setActiveIndex(-1);
  }, [location.pathname, location.search]);

  // Click-outside dismissal
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  // '/' hotkey focuses the currently visible search input
  useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const el = inputRef.current;
      if (!el || el.offsetParent === null) return;
      event.preventDefault();
      el.focus();
      setIsOpen(true);
      if (!dataset) {
        void ensureDataset();
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [dataset, ensureDataset]);

  const results = useMemo(() => {
    if (!dataset || debouncedQuery.length < 2) {
      return {
        professionals: [],
        companies: [],
        jobs: [],
        totals: { professionals: 0, companies: 0, jobs: 0 },
      };
    }
    return rankGlobalSearch(dataset, debouncedQuery, 4);
  }, [dataset, debouncedQuery]);

  const flatItems = useMemo<NavigableItem[]>(() => {
    const items: NavigableItem[] = [];
    for (const p of results.professionals) {
      items.push({ id: `pro-${p.profileId}`, to: `/profile/${p.profileId}`, group: 'professionals' });
    }
    for (const c of results.companies) {
      items.push({ id: `comp-${c.companyId}`, to: `/company/${c.companyId}`, group: 'companies' });
    }
    for (const j of results.jobs) {
      items.push({ id: `job-${j.jobId}`, to: `/jobs?jobId=${encodeURIComponent(j.jobId)}`, group: 'jobs' });
    }
    return items;
  }, [results]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [debouncedQuery]);

  const totalMatches =
    results.totals.professionals + results.totals.companies + results.totals.jobs;
  const trimmedQuery = query.trim();
  const hasMinChars = trimmedQuery.length >= 2;
  const isWaitingDebounce = hasMinChars && debouncedQuery !== trimmedQuery;

  const getFallbackDirectoryUrl = () => {
    const qParam = encodeURIComponent(trimmedQuery);
    const { professionals, companies, jobs } = results.totals;
    if (jobs > professionals && jobs >= companies) {
      return `/jobs?q=${qParam}`;
    }
    if (companies > professionals && companies > jobs) {
      return `/companies?q=${qParam}`;
    }
    return `/professionals?q=${qParam}`;
  };

  const handleNavigate = (to: string) => {
    setIsOpen(false);
    setActiveIndex(-1);
    navigate(to);
  };

  const handleInputChange = (value: string) => {
    const capped = value.slice(0, 100);
    setQuery(capped);
    setIsOpen(true);
    if (capped.trim().length >= 2 && !dataset && !loading) {
      void ensureDataset();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
      inputRef.current?.blur();
      return;
    }

    if (e.key === 'ArrowDown') {
      if (!isOpen) setIsOpen(true);
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (!isOpen) setIsOpen(true);
      if (flatItems.length === 0) return;
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatItems.length - 1 : prev - 1));
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && flatItems[activeIndex]) {
        handleNavigate(flatItems[activeIndex].to);
      } else if (hasMinChars) {
        handleNavigate(getFallbackDirectoryUrl());
      }
    }
  };

  const activeItem = activeIndex >= 0 ? flatItems[activeIndex] : undefined;
  const professionalsAllUrl =
    results.professionals.length > 0 &&
    results.professionals.every((p) => p.profileTypes?.includes('entrepreneur') && !p.profileTypes?.includes('professional'))
      ? `/entrepreneurs?q=${encodeURIComponent(trimmedQuery)}`
      : `/professionals?q=${encodeURIComponent(trimmedQuery)}`;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search
          className="w-4 h-4 text-slate-500 absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          value={query}
          maxLength={100}
          aria-label={t.globalSearch.ariaLabel}
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeItem ? `${idSuffix}-${activeItem.id}` : undefined}
          placeholder={t.globalSearch.placeholder}
          onFocus={() => {
            setIsOpen(true);
            if (!dataset && !loading) {
              void ensureDataset();
            }
          }}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          className="w-full h-10 pl-9 pr-14 text-sm bg-slate-50 hover:bg-slate-100/80 focus:bg-white text-[#0F172A] placeholder:text-slate-500 border border-slate-300 focus:border-[#2563EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 transition-colors"
        />
        <div className="absolute right-2.5 flex items-center gap-1">
          {(loading || isWaitingDebounce) && hasMinChars ? (
            <Loader2 className="w-3.5 h-3.5 text-[#2563EB] animate-spin" aria-hidden="true" />
          ) : query.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDebouncedQuery('');
                setActiveIndex(-1);
                inputRef.current?.focus();
              }}
              aria-label={t.globalSearch.clear}
              className="p-1 rounded text-slate-500 hover:text-[#142B4A] hover:bg-slate-200/70 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden xl:inline-flex items-center justify-center px-1.5 py-0.5 text-[11px] font-mono font-semibold text-slate-500 bg-white border border-slate-200 rounded">
              /
            </kbd>
          )}
        </div>
      </div>

      {isOpen && (hasMinChars || loadError) && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={t.globalSearch.ariaLabel}
          className="absolute left-0 right-0 lg:right-auto lg:w-[480px] xl:w-[540px] mt-2 bg-white border border-slate-200 rounded-xl shadow-xl shadow-slate-900/12 overflow-hidden z-50"
        >
          <div className="max-h-[min(74vh,500px)] overflow-y-auto divide-y divide-slate-100">
            {loadError ? (
              <div className="p-4 flex items-center justify-between gap-3 bg-amber-50/70">
                <p className="text-xs font-medium text-amber-950">{t.globalSearch.loadError}</p>
                <button
                  type="button"
                  onClick={() => void ensureDataset(true)}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] shrink-0"
                >
                  {t.globalSearch.retry}
                </button>
              </div>
            ) : loading && !dataset ? (
              <div className="p-4 space-y-2.5">
                <div className="text-xs font-medium text-slate-600">{t.globalSearch.searching}</div>
                {[1, 2, 3].map((row) => (
                  <div key={row} className="h-11 rounded-lg bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : hasMinChars && !isWaitingDebounce && totalMatches === 0 ? (
              <div className="p-5 text-center space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-display font-semibold text-[#142B4A]">
                    {t.globalSearch.noResultsTitle}
                  </p>
                  <p className="text-xs text-slate-600">{t.globalSearch.noResultsDesc}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs font-semibold">
                  <Link
                    to="/professionals"
                    onClick={() => setIsOpen(false)}
                    className="text-[#1D4ED8] hover:underline"
                  >
                    {t.nav.professionals}
                  </Link>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <Link
                    to="/companies"
                    onClick={() => setIsOpen(false)}
                    className="text-[#1D4ED8] hover:underline"
                  >
                    {t.nav.companies}
                  </Link>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <Link
                    to="/jobs"
                    onClick={() => setIsOpen(false)}
                    className="text-[#1D4ED8] hover:underline"
                  >
                    {t.nav.jobs}
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {/* Professionals & Entrepreneurs */}
                {results.professionals.length > 0 && (
                  <section className="py-2">
                    <div className="px-4 py-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-slate-600">
                        <User className="w-3.5 h-3.5 text-[#142B4A]" aria-hidden="true" />
                        <span>{t.globalSearch.groupProfessionals}</span>
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                          ({results.totals.professionals})
                        </span>
                      </div>
                      <Link
                        to={professionalsAllUrl}
                        onClick={() => setIsOpen(false)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        <span>{t.globalSearch.viewAll}</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </Link>
                    </div>
                    <div className="px-2 space-y-0.5">
                      {results.professionals.map((pro) => {
                        const itemId = `pro-${pro.profileId}`;
                        const isSelected = activeItem?.id === itemId;
                        const roleSummary = pro.profession || pro.headline || pro.industry;
                        return (
                          <button
                            key={pro.profileId}
                            id={`${idSuffix}-${itemId}`}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => {
                              const idx = flatItems.findIndex((i) => i.id === itemId);
                              if (idx >= 0) setActiveIndex(idx);
                            }}
                            onClick={() => handleNavigate(`/profile/${pro.profileId}`)}
                            className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-3 transition-colors ${
                              isSelected ? 'bg-[#2563EB]/10' : 'hover:bg-slate-50'
                            }`}
                          >
                            <SafeImage
                              src={pro.photoUrl}
                              alt={pro.displayName}
                              fallbackText={pro.displayName}
                              variant="avatar"
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-display font-semibold text-sm text-[#0F172A] truncate">
                                  {pro.displayName}
                                </span>
                                {pro.verified && (
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-[#2563EB] shrink-0"
                                    aria-label={t.common.verified}
                                  />
                                )}
                              </div>
                              <div className="text-xs text-slate-600 truncate">
                                {roleSummary}
                                {pro.city || pro.country ? ` · ${pro.city}, ${pro.country}` : ''}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Companies */}
                {results.companies.length > 0 && (
                  <section className="py-2">
                    <div className="px-4 py-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-slate-600">
                        <Building2 className="w-3.5 h-3.5 text-[#142B4A]" aria-hidden="true" />
                        <span>{t.globalSearch.groupCompanies}</span>
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                          ({results.totals.companies})
                        </span>
                      </div>
                      <Link
                        to={`/companies?q=${encodeURIComponent(trimmedQuery)}`}
                        onClick={() => setIsOpen(false)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        <span>{t.globalSearch.viewAll}</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </Link>
                    </div>
                    <div className="px-2 space-y-0.5">
                      {results.companies.map((co) => {
                        const itemId = `comp-${co.companyId}`;
                        const isSelected = activeItem?.id === itemId;
                        return (
                          <button
                            key={co.companyId}
                            id={`${idSuffix}-${itemId}`}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => {
                              const idx = flatItems.findIndex((i) => i.id === itemId);
                              if (idx >= 0) setActiveIndex(idx);
                            }}
                            onClick={() => handleNavigate(`/company/${co.companyId}`)}
                            className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-3 transition-colors ${
                              isSelected ? 'bg-[#2563EB]/10' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="w-9 h-9 rounded-lg bg-[#142B4A] text-white flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-display font-semibold text-sm text-[#0F172A] truncate">
                                  {co.name}
                                </span>
                                {co.verified && (
                                  <CheckCircle2
                                    className="w-3.5 h-3.5 text-[#2563EB] shrink-0"
                                    aria-label={t.common.verified}
                                  />
                                )}
                              </div>
                              <div className="text-xs text-slate-600 truncate">
                                {co.industry} · {co.city}, {co.country}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Jobs */}
                {results.jobs.length > 0 && (
                  <section className="py-2">
                    <div className="px-4 py-1.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider text-slate-600">
                        <Briefcase className="w-3.5 h-3.5 text-[#142B4A]" aria-hidden="true" />
                        <span>{t.globalSearch.groupJobs}</span>
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                          ({results.totals.jobs})
                        </span>
                      </div>
                      <Link
                        to={`/jobs?q=${encodeURIComponent(trimmedQuery)}`}
                        onClick={() => setIsOpen(false)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline"
                      >
                        <span>{t.globalSearch.viewAll}</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </Link>
                    </div>
                    <div className="px-2 space-y-0.5">
                      {results.jobs.map((job) => {
                        const itemId = `job-${job.jobId}`;
                        const isSelected = activeItem?.id === itemId;
                        return (
                          <button
                            key={job.jobId}
                            id={`${idSuffix}-${itemId}`}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => {
                              const idx = flatItems.findIndex((i) => i.id === itemId);
                              if (idx >= 0) setActiveIndex(idx);
                            }}
                            onClick={() =>
                              handleNavigate(`/jobs?jobId=${encodeURIComponent(job.jobId)}`)
                            }
                            className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-3 transition-colors ${
                              isSelected ? 'bg-[#2563EB]/10' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#142B4A] flex items-center justify-center shrink-0">
                              <Briefcase className="w-4 h-4" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-display font-semibold text-sm text-[#0F172A] truncate">
                                {job.title}
                              </div>
                              <div className="text-xs text-slate-600 truncate">
                                {job.companyName} · {job.city}, {job.country} · {t.status[job.workMode]}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>

          {totalMatches > 0 && !loading && !loadError && (
            <div className="hidden sm:flex items-center justify-between px-4 py-2 bg-slate-50 border-t border-slate-100 text-[11px] font-medium text-slate-600">
              <span>
                {lang === 'fr'
                  ? `${totalMatches} correspondance(s) au total`
                  : `${totalMatches} total match(es)`}
              </span>
              <span className="font-mono">{t.globalSearch.keyboardHint}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
