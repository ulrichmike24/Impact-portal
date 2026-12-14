import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, CheckCircle2, MapPin, Bookmark, SlidersHorizontal, ChevronDown } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  fetchPublicProfiles,
  fetchSavedProfileIds,
  toggleSavedProfile,
} from '../../services/profiles/profileService';
import type { PublicProfile } from '../../types/domain';
import { SafeImage } from '../../components/common/SafeImage';
import { normalizeSearchText } from '../../services/search/globalSearchService';
import { getUserErrorMessage } from '../../utils/exceptions';

export const ProfilesDirectoryPage: React.FC<{
  mode: 'professional' | 'entrepreneur';
}> = ({ mode }) => {
  const { lang, t } = useLanguage();
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [queryText, setQueryText] = useState(searchParams.get('q') || '');
  const [country, setCountry] = useState('');
  const [city, setCity] = useState('');
  const [industry, setIndustry] = useState(searchParams.get('industry') || '');
  const [skill, setSkill] = useState(searchParams.get('skill') || '');
  const [availability, setAvailability] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [minExp, setMinExp] = useState('');
  const [education, setEducation] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [churchOnly, setChurchOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'views' | 'experience' | 'recent'>('views');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const pageSize = 9;

  useEffect(() => {
    const qParam = searchParams.get('q') || '';
    const industryParam = searchParams.get('industry') || '';
    const skillParam = searchParams.get('skill') || '';
    setQueryText(qParam);
    if (industryParam) setIndustry(industryParam);
    if (skillParam) setSkill(skillParam);
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const items = await fetchPublicProfiles({
          profileType: mode,
          country: country || undefined,
          availability: availability || undefined,
          maxResults: 80,
        });
        if (active) setProfiles(items);
        if (firebaseUser) {
          const saved = await fetchSavedProfileIds(firebaseUser.uid);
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
              'Impossible de charger l’annuaire des profils.',
              'Unable to load profiles directory.',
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
  }, [mode, country, availability, firebaseUser, lang, showToast]);

  const filtered = useMemo(() => {
    let list = [...profiles];
    if (queryText.trim()) {
      const tokens = normalizeSearchText(queryText).split(' ').filter(Boolean);
      list = list.filter((p) => {
        const haystack = normalizeSearchText(
          [
            p.displayName,
            p.headline,
            p.profession || '',
            p.industry || '',
            p.city,
            p.country,
            ...(p.skillsList || []),
          ].join(' '),
        );
        return tokens.every((tok) => haystack.includes(tok));
      });
    }
    if (city.trim()) {
      const c = city.toLowerCase();
      list = list.filter((p) => p.city.toLowerCase().includes(c));
    }
    if (industry.trim()) {
      const ind = industry.toLowerCase();
      list = list.filter((p) => p.industry?.toLowerCase().includes(ind));
    }
    if (skill.trim()) {
      const sk = skill.toLowerCase();
      list = list.filter((p) => p.skillsList?.some((s) => s.toLowerCase().includes(sk)));
    }
    if (employmentType) {
      list = list.filter((p) => p.preferredEmploymentType === employmentType);
    }
    if (minExp && Number(minExp) > 0) {
      list = list.filter((p) => (p.experienceYears ?? 0) >= Number(minExp));
    }
    if (education.trim()) {
      const ed = education.toLowerCase();
      list = list.filter((p) => p.educationLevel?.toLowerCase().includes(ed));
    }
    if (languageFilter.trim()) {
      const lf = languageFilter.toLowerCase();
      list = list.filter((p) => p.languages?.some((l) => l.toLowerCase().includes(lf)));
    }
    if (churchOnly) {
      list = list.filter((p) => Boolean(p.isChurchMember));
    }
    if (verifiedOnly) {
      list = list.filter((p) => Boolean(p.verified));
    }

    if (sortBy === 'views') {
      list.sort((a, b) => (b.viewsCount ?? 0) - (a.viewsCount ?? 0));
    } else if (sortBy === 'experience') {
      list.sort((a, b) => (b.experienceYears ?? 0) - (a.experienceYears ?? 0));
    }
    return list;
  }, [
    profiles,
    queryText,
    city,
    industry,
    skill,
    employmentType,
    minExp,
    education,
    languageFilter,
    churchOnly,
    verifiedOnly,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleToggleSave = async (e: React.MouseEvent, profileId: string) => {
    e.preventDefault();
    if (!firebaseUser) return;
    try {
      const isSaved = savedIds.includes(profileId);
      const next = await toggleSavedProfile(firebaseUser.uid, profileId, isSaved);
      setSavedIds((prev) => (next ? [...prev, profileId] : prev.filter((id) => id !== profileId)));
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

  const resetFilters = () => {
    setQueryText('');
    setCountry('');
    setCity('');
    setIndustry('');
    setSkill('');
    setAvailability('');
    setEmploymentType('');
    setMinExp('');
    setEducation('');
    setLanguageFilter('');
    setChurchOnly(false);
    setVerifiedOnly(false);
    setPage(1);
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 sm:py-10">
      <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">
            {mode === 'professional' ? t.nav.professionals : t.nav.entrepreneurs}
          </h1>
          <p className="text-sm text-slate-700 mt-1">
            {lang === 'fr'
              ? 'Recherche multi-critères sur les profils vérifiés et publiés.'
              : 'Multi-criteria discovery across published and verified profiles.'}
          </p>
        </div>
        <div className="flex items-center justify-between sm:justify-end gap-3">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#142B4A] bg-white border border-slate-300 rounded-lg min-h-[44px]"
          >
            <SlidersHorizontal className="w-4 h-4 text-[#1D4ED8]" />
            <span>{t.directories.filters}</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${mobileFiltersOpen ? 'rotate-180' : ''}`} />
          </button>
          <div className="text-sm font-semibold text-slate-700 tabular-nums">
            {filtered.length} {t.directories.resultsCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
        {/* Filter Sidebar */}
        <aside
          className={`${
            mobileFiltersOpen ? 'block' : 'hidden'
          } lg:block lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 h-fit space-y-4 shadow-xs`}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-bold text-[#142B4A]">
              {t.directories.filters}
            </h2>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              {t.directories.reset}
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.directories.search}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => {
                  setQueryText(e.target.value);
                  setPage(1);
                }}
                placeholder="Java, Yaoundé, Finance…"
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.directories.country}
              </label>
              <input
                type="text"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setPage(1);
                }}
                placeholder="Cameroun"
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.directories.city}
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setPage(1);
                }}
                placeholder="Yaoundé"
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.directories.skill}
            </label>
            <input
              type="text"
              value={skill}
              onChange={(e) => {
                setSkill(e.target.value);
                setPage(1);
              }}
              placeholder="Java, TypeScript…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.directories.industry}
            </label>
            <input
              type="text"
              value={industry}
              onChange={(e) => {
                setIndustry(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.directories.availability}
            </label>
            <select
              value={availability}
              onChange={(e) => {
                setAvailability(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">—</option>
              <option value="immediate">{t.status.immediate}</option>
              <option value="within_1_month">{t.status.within_1_month}</option>
              <option value="within_3_months">{t.status.within_3_months}</option>
              <option value="open_to_offers">{t.status.open_to_offers}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.directories.employmentType}
            </label>
            <select
              value={employmentType}
              onChange={(e) => {
                setEmploymentType(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">—</option>
              <option value="full_time">{t.status.full_time}</option>
              <option value="part_time">{t.status.part_time}</option>
              <option value="freelance">{t.status.freelance}</option>
              <option value="contract">{t.status.contract}</option>
              <option value="partnership">{t.status.partnership}</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.directories.minExperience}
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={minExp}
                onChange={(e) => {
                  setMinExp(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.directories.language}
              </label>
              <input
                type="text"
                value={languageFilter}
                onChange={(e) => {
                  setLanguageFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Français"
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t.directories.education}
            </label>
            <input
              type="text"
              value={education}
              onChange={(e) => {
                setEducation(e.target.value);
                setPage(1);
              }}
              placeholder="Master, Ingénieur…"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 pt-1 cursor-pointer min-h-[36px]">
            <input
              type="checkbox"
              checked={churchOnly}
              onChange={(e) => {
                setChurchOnly(e.target.checked);
                setPage(1);
              }}
              className="w-4 h-4 rounded border-slate-300"
            />
            <span>{t.directories.churchOnly}</span>
          </label>
        </aside>

        {/* Results */}
        <div className="lg:col-span-9 space-y-4 sm:space-y-5">
          {/* Quick Interactive Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setVerifiedOnly(false);
                setAvailability('');
                setChurchOnly(false);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                !verifiedOnly && !availability && !churchOnly
                  ? 'bg-[#142B4A] text-white border-[#142B4A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {lang === 'fr' ? 'Tous les profils' : 'All Profiles'}
            </button>
            <button
              type="button"
              onClick={() => {
                setVerifiedOnly((prev) => !prev);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                verifiedOnly
                  ? 'bg-[#142B4A] text-white border-[#142B4A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {lang === 'fr' ? 'Vérifiés uniquement' : 'Verified Only'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAvailability((prev) => (prev === 'immediate' ? '' : 'immediate'));
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                availability === 'immediate'
                  ? 'bg-[#142B4A] text-white border-[#142B4A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {t.status.immediate}
            </button>
            <button
              type="button"
              onClick={() => {
                setChurchOnly((prev) => !prev);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                churchOnly
                  ? 'bg-[#142B4A] text-white border-[#142B4A]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {lang === 'fr' ? 'Membres communauté' : 'Community Members'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-4 py-3">
            <span className="text-xs font-medium text-slate-700">
              {t.directories.page} {page} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <label className="text-xs font-medium text-slate-700">{t.directories.sortBy}</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'views' | 'experience' | 'recent')}
                className="text-xs font-semibold text-[#0F172A] border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="views">{t.directories.sortViews}</option>
                <option value="experience">{t.directories.sortExperience}</option>
                <option value="recent">{t.directories.sortRecent}</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-56 bg-white border border-slate-200 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : paginated.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-12 text-center space-y-2">
              <h3 className="font-display font-semibold text-base text-[#142B4A]">
                {t.directories.emptyTitle}
              </h3>
              <p className="text-sm text-slate-700">{t.directories.emptyDesc}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
              {paginated.map((pro) => {
                const saved = savedIds.includes(pro.profileId);
                return (
                  <Link
                    key={pro.profileId}
                    to={`/profile/${pro.profileId}`}
                    className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-[#2563EB]/50 transition-colors flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <SafeImage
                            src={pro.photoUrl}
                            alt={pro.displayName}
                            fallbackText={pro.displayName}
                            variant="avatar"
                            className="w-12 h-12 rounded-xl object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <h3 className="font-display font-semibold text-sm text-[#0F172A] truncate">
                                {pro.displayName}
                              </h3>
                              {pro.verified && <CheckCircle2 className="w-3.5 h-3.5 text-[#1D4ED8] shrink-0" />}
                            </div>
                            <p className="text-xs font-medium text-slate-700 truncate">{pro.profession || pro.industry}</p>
                          </div>
                        </div>

                        {firebaseUser && (
                          <button
                            type="button"
                            onClick={(e) => handleToggleSave(e, pro.profileId)}
                            aria-label={t.directories.saveItem}
                            className={`p-2 rounded-lg border shrink-0 ${
                              saved
                                ? 'border-[#1D4ED8] text-[#1D4ED8] bg-[#2563EB]/10'
                                : 'border-slate-300 text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="text-sm text-slate-800 line-clamp-2">{pro.headline}</p>
                    </div>

                    <div className="space-y-1.5 pt-3 border-t border-slate-100 text-xs text-slate-700">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-600" />
                        <span className="truncate">
                          {pro.city}, {pro.country}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums shrink-0 font-medium">{pro.experienceYears ?? 0} ans</span>
                      </div>
                      {pro.availabilityVisibility === 'public' && pro.availability && (
                        <div className="text-[#142B4A] font-semibold truncate">
                          {t.status[pro.availability]}
                        </div>
                      )}
                      {pro.skillsList && pro.skillsList.length > 0 && (
                        <div className="text-slate-700 truncate">
                          {pro.skillsList.slice(0, 4).join(' · ')}
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-2">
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
      </div>
    </div>
  );
};
