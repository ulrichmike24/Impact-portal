import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, ArrowRight, CheckCircle2, MapPin, Briefcase, Building2, FolderKanban } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchPublicProfiles, fetchPublicProjects } from '../../services/profiles/profileService';
import { fetchPublicCompanies } from '../../services/companies/companyService';
import { fetchPublishedJobs } from '../../services/jobs/jobService';
import { fetchCategories, fetchSkillTaxonomy } from '../../services/admin/adminService';
import type { PublicProfile, Company, JobListing, PortfolioProject, CategoryItem, SkillTaxonomyItem } from '../../types/domain';
import { SafeImage } from '../../components/common/SafeImage';

export const HomePage: React.FC = () => {
  const { lang, setLang, t } = useLanguage();
  const {
    firebaseUser,
  } = useAuth();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [skills, setSkills] = useState<SkillTaxonomyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const isAuthenticated = Boolean(firebaseUser);

  const loadData = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [profs, comps, jbs, projs, cats, sks] = await Promise.all([
        fetchPublicProfiles({ maxResults: 12 }),
        fetchPublicCompanies(6),
        fetchPublishedJobs({ maxResults: 6 }),
        fetchPublicProjects(6),
        fetchCategories(),
        fetchSkillTaxonomy(),
      ]);
      setProfiles(profs);
      setCompanies(comps);
      setJobs(jbs);
      setProjects(projs);
      setCategories(cats);
      setSkills(sks);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [isAuthenticated]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/professionals?q=${encodeURIComponent(q)}` : '/professionals');
  };

  const featuredPros = profiles.filter((p) => p.profileTypes?.includes('professional')).slice(0, 3);
  const featuredEntrepreneurs = profiles.filter((p) => p.profileTypes?.includes('entrepreneur')).slice(0, 3);

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#142B4A] text-white border-b border-slate-800">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 w-96 h-96 rounded-full bg-[#2563EB]/20 blur-3xl animate-ambient-drift"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-24 w-80 h-80 rounded-full bg-[#D4A64A]/10 blur-3xl animate-ambient-drift"
          style={{ animationDelay: '3s' }}
        />

        <div className="relative max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6 sm:space-y-8">
            <div className="space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between gap-3 animate-hero-up">
                <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#FCD34D]">
                  {t.hero.eyebrow}
                </p>
                <div className="inline-flex items-center gap-1 p-1 bg-white/15 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setLang('fr')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      lang === 'fr' ? 'bg-white text-[#142B4A]' : 'text-slate-100 hover:text-white'
                    }`}
                  >
                    FR
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      lang === 'en' ? 'bg-white text-[#142B4A]' : 'text-slate-100 hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                </div>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-white text-[clamp(1.75rem,4.5vw,3.35rem)] leading-[1.14] max-w-2xl animate-hero-up"
                style={{ animationDelay: '70ms' }}
              >
                {t.hero.title}
              </h1>
              <p
                className="text-base sm:text-lg text-slate-100 leading-relaxed max-w-2xl animate-hero-up"
                style={{ animationDelay: '140ms' }}
              >
                {t.hero.subtitle}
              </p>
            </div>

            {/* Search Bar */}
            <div className="space-y-4 animate-hero-up" style={{ animationDelay: '210ms' }}>
              <form
                onSubmit={handleHeroSearch}
                className="flex flex-col sm:flex-row gap-2 bg-white p-2 sm:p-1.5 rounded-xl border border-white/25 shadow-lg shadow-slate-950/20"
              >
                <div className="flex-1 flex items-center gap-2.5 px-2.5 sm:px-3 min-w-0">
                  <Search className="w-4 h-4 text-slate-600 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.hero.searchPlaceholder}
                    className="w-full py-2 text-sm sm:text-base text-[#0F172A] placeholder:text-slate-600 focus:outline-none bg-transparent min-w-0"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1d4ed8] active:scale-[0.98] rounded-lg transition-all duration-150 whitespace-nowrap shrink-0"
                >
                  {t.hero.searchAction}
                </button>
              </form>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 pt-1">
                <Link
                  to="/register"
                  className="group inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-[#D4A64A] text-[#142B4A] rounded-lg hover:bg-[#dfB255] active:scale-[0.98] transition-all duration-150 whitespace-nowrap"
                >
                  {t.hero.ctaPrimary}
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </Link>
                <Link
                  to="/professionals"
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white border border-white/40 rounded-lg hover:bg-white/10 active:scale-[0.98] transition-all duration-150 whitespace-nowrap"
                >
                  {t.hero.ctaSecondary}
                </Link>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 animate-hero-media" style={{ animationDelay: '120ms' }}>
            <div className="group relative h-full min-h-[240px] sm:min-h-[320px] rounded-2xl overflow-hidden border border-white/20 bg-slate-900 shadow-2xl shadow-slate-950/45">
              <SafeImage
                src="/src/assets/images/hero_executive_collaboration_1796046942863.jpg"
                alt={
                  lang === 'fr'
                    ? 'Professionnels et dirigeants collaborant autour d’un projet stratégique'
                    : 'Professionals and company leaders collaborating on a strategic project'
                }
                fallbackText="Impact Connect"
                loading="eager"
                className="w-full h-full object-cover animate-ken-burns transition-transform duration-700 ease-out group-hover:scale-[1.04]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F1E36]/75 via-[#0F1E36]/15 to-transparent"
              />
              <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#FCD34D]">
                    {lang === 'fr'
                      ? 'Professionnels · Entrepreneurs · Entreprises'
                      : 'Professionals · Entrepreneurs · Companies'}
                  </p>
                  <p className="text-sm font-display font-semibold text-white mt-0.5">
                    {lang === 'fr'
                      ? 'Talents vérifiés et opportunités de carrière'
                      : 'Verified talent and trusted business opportunities'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Connection Error Banner */}
          {loadError && (
            <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-8 sm:pt-10">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <p className="text-sm font-medium text-amber-950 max-w-2xl">
                  {lang === 'fr'
                    ? 'Connexion au serveur de données momentanément interrompue. Vérifiez votre connexion Internet et réessayez.'
                    : 'Connection to the data server was temporarily interrupted. Please check your internet connection and retry.'}
                </p>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d68] whitespace-nowrap shrink-0"
                >
                  {lang === 'fr' ? 'Réessayer' : 'Retry'}
                </button>
              </div>
            </section>
          )}

      {/* Featured Professionals */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="flex items-end justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <h2 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {t.home.featuredPros}
            </h2>
          </div>
          <Link
            to="/professionals"
            className="text-sm font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
          >
            {t.home.viewAll}
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-52 bg-white border border-slate-200 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : featuredPros.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-sm text-slate-700">
            {t.directories.emptyTitle}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            {featuredPros.map((pro) => (
              <Link
                key={pro.profileId}
                to={`/profile/${pro.profileId}`}
                className="card-interactive bg-white border border-slate-200 rounded-xl p-5 sm:p-6 hover:border-[#2563EB]/60 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <SafeImage
                    src={pro.photoUrl}
                    alt={pro.displayName}
                    fallbackText={pro.displayName}
                    variant="avatar"
                    className="w-14 h-14 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-display font-semibold text-base text-[#0F172A] truncate">
                        {pro.displayName}
                      </h3>
                      {pro.verified && (
                        <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" aria-label={t.common.verified} />
                      )}
                    </div>
                    <p className="text-sm text-slate-700 line-clamp-2 mt-0.5">{pro.headline}</p>
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-slate-100 text-xs sm:text-sm text-slate-700">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-600" />
                    <span className="truncate">
                      {pro.city}, {pro.country}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums shrink-0">{pro.experienceYears ?? 0} ans</span>
                  </div>
                  {pro.skillsList && pro.skillsList.length > 0 && (
                    <div className="text-slate-800 font-medium truncate">
                      {pro.skillsList.slice(0, 4).join(' · ')}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Popular Skills & Industries */}
      {(skills.length > 0 || categories.length > 0) && (
        <section className="bg-white border-y border-slate-200 py-10 sm:py-14">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-2 gap-8 sm:gap-10">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A] mb-4">
                {t.home.popularSkills}
              </h2>
              <div className="flex flex-wrap gap-2">
                {skills.slice(0, 10).map((sk) => (
                  <Link
                    key={sk.skillId}
                    to={`/professionals?skill=${encodeURIComponent(sk.name)}`}
                    className="px-3 py-2 text-xs sm:text-sm font-medium bg-slate-100 hover:bg-[#142B4A] hover:text-white text-slate-800 rounded-lg transition-colors"
                  >
                    {sk.name}
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A] mb-4">
                {t.home.popularIndustries}
              </h2>
              <div className="flex flex-wrap gap-2">
                {categories.slice(0, 8).map((cat) => (
                  <Link
                    key={cat.categoryId}
                    to={`/professionals?industry=${encodeURIComponent(lang === 'fr' ? cat.nameFr : cat.nameEn)}`}
                    className="px-3 py-2 text-xs sm:text-sm font-medium bg-slate-100 hover:bg-[#2563EB] hover:text-white text-slate-800 rounded-lg transition-colors"
                  >
                    {lang === 'fr' ? cat.nameFr : cat.nameEn}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Entrepreneurs & Companies 2-Column Split */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-14 grid grid-cols-1 lg:grid-cols-2 gap-8 sm:gap-10">
        <div>
          <div className="flex items-end justify-between mb-5 sm:mb-6">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {t.home.featuredEntrepreneurs}
            </h2>
            <Link to="/entrepreneurs" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
              {t.home.viewAll}
            </Link>
          </div>
          <div className="space-y-4">
            {featuredEntrepreneurs.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-700">
                {t.common.noData}
              </div>
            ) : (
              featuredEntrepreneurs.map((ent) => (
                <Link
                  key={ent.profileId}
                  to={`/profile/${ent.profileId}`}
                  className="card-interactive block bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-[#2563EB]/60"
                >
                  <div className="flex items-center gap-4">
                    <SafeImage
                      src={ent.photoUrl}
                      alt={ent.displayName}
                      fallbackText={ent.displayName}
                      variant="avatar"
                      className="w-12 h-12 rounded-xl object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display font-semibold text-base text-[#0F172A] truncate">
                          {ent.displayName}
                        </h3>
                        {ent.verified && <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />}
                      </div>
                      <p className="text-sm text-slate-700 truncate">{ent.headline}</p>
                      <div className="text-xs sm:text-sm text-slate-700 mt-1 truncate">
                        {ent.industry || ent.profession} · {ent.city}, {ent.country}
                      </div>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        <div>
          <div className="flex items-end justify-between mb-5 sm:mb-6">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {t.home.featuredCompanies}
            </h2>
            <Link to="/companies" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
              {t.home.viewAll}
            </Link>
          </div>
          <div className="space-y-4">
            {companies.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-700">
                {t.common.noData}
              </div>
            ) : (
              companies.slice(0, 3).map((co) => (
                <Link
                  key={co.companyId}
                  to={`/company/${co.companyId}`}
                  className="card-interactive block bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-[#2563EB]/60"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-xl bg-[#142B4A] text-white flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display font-semibold text-base text-[#0F172A] truncate">
                          {co.name}
                        </h3>
                        {co.verified && <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 mt-0.5 truncate">
                        {co.industry} · {co.city}, {co.country}
                      </div>
                      {co.description && (
                        <p className="text-sm text-slate-700 line-clamp-2 mt-1.5">{co.description}</p>
                      )}
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Latest Jobs */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pb-10 sm:pb-14">
        <div className="flex items-end justify-between mb-5 sm:mb-6">
          <h2 className="text-xl font-display font-bold text-[#142B4A]">{t.home.latestJobs}</h2>
          <Link to="/jobs" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
            {t.home.viewAll}
          </Link>
        </div>

        {jobs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-700">
            {t.common.noData}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            {jobs.slice(0, 4).map((job) => (
              <Link
                key={job.jobId}
                to={`/jobs?jobId=${job.jobId}`}
                className="card-interactive bg-white border border-slate-200 rounded-xl p-5 sm:p-6 hover:border-[#2563EB]/60 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-700 mb-1.5">
                    <span className="font-semibold text-[#142B4A]">{job.companyName}</span>
                    <span>
                      {t.status[job.workMode]} · {t.status[job.employmentType]}
                    </span>
                  </div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">{job.title}</h3>
                  <p className="text-sm text-slate-700 line-clamp-2 mt-1.5">{job.description}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs sm:text-sm text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5" />
                    {job.city}, {job.country}
                  </span>
                  {job.salaryRange && <span className="font-semibold text-[#0F172A]">{job.salaryRange}</span>}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Featured Projects */}
      {projects.length > 0 && (
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pb-10 sm:pb-14">
          <div className="flex items-end justify-between mb-5 sm:mb-6">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {t.home.featuredProjects}
            </h2>
            <Link to="/portfolios" className="text-sm font-semibold text-[#1D4ED8] hover:underline">
              {t.home.viewAll}
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
            {projects.slice(0, 2).map((proj) => (
              <Link
                key={proj.projectId}
                to="/portfolios"
                className="group card-interactive bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#2563EB]/60 flex flex-col"
              >
                <div className="aspect-4/3 bg-slate-100 overflow-hidden">
                  <SafeImage
                    src={proj.imageUrls?.[0]}
                    alt={proj.title}
                    fallbackText={proj.title}
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                </div>
                <div className="p-5 sm:p-6 space-y-2">
                  <div className="text-xs sm:text-sm text-slate-700 flex flex-wrap items-center gap-1.5">
                    <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                    <span>{proj.clientName || 'Portfolio'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.technologies.slice(0, 3).join(' · ')}</span>
                  </div>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">
                    {proj.title}
                  </h3>
                  <p className="text-sm text-slate-700 line-clamp-2">{proj.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* How It Works */}
      <section className="bg-white border-t border-slate-200 py-12 sm:py-16">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <h2 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A] mb-8 sm:mb-10">
            {t.home.howItWorksTitle}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {t.home.howSteps.map((st) => (
              <div key={st.step} className="space-y-2.5 sm:space-y-3">
                <div className="font-mono text-sm font-semibold text-[#1D4ED8] tabular-nums">
                  {st.step}.
                </div>
                <h3 className="font-display font-semibold text-lg text-[#0F172A]">{st.title}</h3>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">{st.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-10 sm:mt-14 bg-[#142B4A] text-white rounded-xl p-6 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h3 className="text-xl font-display font-bold text-white">{t.home.ctaTitle}</h3>
              <p className="text-sm sm:text-base text-slate-100">{t.home.ctaDesc}</p>
            </div>
            <Link
              to="/register"
              className="w-full md:w-auto text-center px-6 py-3 text-sm font-semibold bg-[#D4A64A] text-[#142B4A] rounded-lg hover:bg-[#c5983e] transition-colors whitespace-nowrap shrink-0"
            >
              {t.home.ctaButton}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
