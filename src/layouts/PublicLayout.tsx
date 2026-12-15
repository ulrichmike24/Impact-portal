import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  LayoutDashboard,
  MessageSquare,
  Bell,
  ChevronDown,
  Shield,
  LogOut,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { GlobalHeaderSearch } from '../components/search/GlobalHeaderSearch';
import { getPrimaryDashboardPath } from '../utils/accountRouting';
import { getInitials } from '../utils/helpers';
import {
  getUnreadCountForUser,
  subscribeMyConversations,
} from '../services/messaging/messagingService';
import { fetchMyNotifications } from '../services/jobs/jobService';

export const PublicLayout: React.FC = () => {
  const { lang, setLang, t } = useLanguage();
  const { firebaseUser, userAccount, isAdmin, signOut } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const navLinks = [
    { to: '/professionals', label: t.nav.professionals },
    { to: '/entrepreneurs', label: t.nav.entrepreneurs },
    { to: '/companies', label: t.nav.companies },
    { to: '/services', label: t.nav.services },
    { to: '/jobs', label: t.nav.jobs },
  ];

  const isAuthenticated = Boolean(firebaseUser);
  const isAuthRoute = ['/login', '/register', '/verify-email', '/admin/login'].includes(
    location.pathname,
  );
  const dashboardBasePath = getPrimaryDashboardPath(userAccount?.profileTypes);
  const displayName = userAccount
    ? `${userAccount.firstName} ${userAccount.lastName}`.trim()
    : firebaseUser?.displayName || firebaseUser?.email || 'Membre';
  const initials = getInitials(displayName);
  const totalUnread = unreadMessages + unreadNotifications;

  useEffect(() => {
    setAccountMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!isAuthenticated || !firebaseUser) {
      setUnreadMessages(0);
      return;
    }
    let active = true;
    const unsubscribe = subscribeMyConversations(
      firebaseUser.uid,
      (list) => {
        if (!active) return;
        const count = list.reduce(
          (sum, conv) => sum + getUnreadCountForUser(conv, firebaseUser.uid),
          0,
        );
        setUnreadMessages(count);
      },
      () => undefined,
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [isAuthenticated, firebaseUser]);

  useEffect(() => {
    if (!isAuthenticated || !firebaseUser) {
      setUnreadNotifications(0);
      return;
    }
    let active = true;
    fetchMyNotifications(firebaseUser.uid)
      .then((list) => {
        if (!active) return;
        setUnreadNotifications(list.filter((n) => !n.read).length);
      })
      .catch(() => {
        if (active) setUnreadNotifications(0);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, firebaseUser, location.pathname]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172033]">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 xl:gap-6">
          <Link
            to="/"
            className="inline-flex items-center whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            aria-label={t.brand}
          >
            <img
              src="/assets/aistudio/Impact_Connect_Logo_1f9ddd30.png"
              alt="Impact Connect"
              className="h-10 sm:h-11 w-auto object-contain"
            />
          </Link>

          <GlobalHeaderSearch
            idSuffix="desktop"
            className="hidden lg:block flex-1 max-w-[260px] xl:max-w-[340px]"
          />

          <nav className="hidden md:flex items-center gap-4 xl:gap-5 text-[13px] xl:text-sm font-semibold text-slate-800">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    isActive
                      ? 'text-[#142B4A] border-[#2563EB]'
                      : 'border-transparent text-slate-700 hover:text-[#142B4A]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <div className="hidden md:flex items-center gap-2 shrink-0" ref={accountMenuRef}>
                <Link
                  to={dashboardBasePath}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#142B4A] rounded-lg hover:bg-[#1e3d68] transition-colors whitespace-nowrap shrink-0"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.nav.mySpace}</span>
                </Link>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((prev) => !prev)}
                    aria-expanded={accountMenuOpen}
                    aria-haspopup="menu"
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span className="w-6 h-6 rounded-md bg-[#142B4A]/10 text-[#142B4A] text-[11px] font-bold flex items-center justify-center shrink-0">
                      {initials}
                    </span>
                    {totalUnread > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#2563EB] text-white rounded-md tabular-nums">
                        {totalUnread}
                      </span>
                    )}
                    <ChevronDown className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  </button>

                  {accountMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-50"
                    >
                      <div className="px-3.5 py-2.5 border-b border-slate-100">
                        <div className="text-xs font-semibold text-[#142B4A] truncate">
                          {displayName}
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          {userAccount?.email || firebaseUser?.email}
                        </div>
                      </div>

                      <Link
                        to={dashboardBasePath}
                        role="menuitem"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <LayoutDashboard className="w-3.5 h-3.5 text-[#142B4A]" />
                        <span>{t.nav.mySpace}</span>
                      </Link>
                      <Link
                        to={`${dashboardBasePath}/messages`}
                        role="menuitem"
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <MessageSquare className="w-3.5 h-3.5 text-[#142B4A]" />
                          <span>{t.nav.messages}</span>
                        </span>
                        {unreadMessages > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#2563EB] text-white rounded-md tabular-nums">
                            {unreadMessages}
                          </span>
                        )}
                      </Link>
                      <Link
                        to={`${dashboardBasePath}/notifications`}
                        role="menuitem"
                        className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Bell className="w-3.5 h-3.5 text-[#142B4A]" />
                          <span>{t.nav.notifications}</span>
                        </span>
                        {unreadNotifications > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#2563EB] text-white rounded-md tabular-nums">
                            {unreadNotifications}
                          </span>
                        )}
                      </Link>
                      {isAdmin && (
                        <Link
                          to="/admin/login"
                          role="menuitem"
                          className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] hover:bg-slate-50"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>{t.nav.admin}</span>
                        </Link>
                      )}
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          void signOut();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 text-left"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t.nav.signOut}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-2 shrink-0">
                <Link
                  to="/login"
                  className="inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {t.nav.login}
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#142B4A] rounded-lg hover:bg-[#1e3d68] transition-colors whitespace-nowrap shrink-0"
                >
                  {t.nav.register}
                </Link>
              </div>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-300 text-[#142B4A] hover:bg-slate-50"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Inline Global Search Bar for Mobile & Tablet (hidden on auth/onboarding routes to preserve mobile viewport) */}
        {!isAuthRoute && (
          <div className="lg:hidden border-t border-slate-100 bg-white/95 px-4 sm:px-6 py-2">
            <div className="max-w-[1280px] mx-auto">
              <GlobalHeaderSearch idSuffix="compact" className="w-full" />
            </div>
          </div>
        )}

        {mobileOpen && (
          <div className="md:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-1 max-h-[calc(100dvh-3.5rem)] overflow-y-auto">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.home}
            </Link>
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/portfolios"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.portfolios}
            </Link>
            <Link
              to="/about"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.about}
            </Link>
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.contact}
            </Link>
            <div className="pt-3 mt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLang('fr')}
                  className={`px-3 py-2 text-xs font-semibold rounded-md ${
                    lang === 'fr' ? 'bg-white text-[#142B4A] shadow-xs' : 'text-slate-700'
                  }`}
                >
                  FR
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-3 py-2 text-xs font-semibold rounded-md ${
                    lang === 'en' ? 'bg-white text-[#142B4A] shadow-xs' : 'text-slate-700'
                  }`}
                >
                  EN
                </button>
              </div>
              {isAuthenticated ? (
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <Link
                    to={dashboardBasePath}
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#142B4A] rounded-lg"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    {t.nav.mySpace}
                  </Link>
                  <Link
                    to={`${dashboardBasePath}/messages`}
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg"
                  >
                    <MessageSquare className="w-4 h-4" />
                    {t.nav.messages}
                    {unreadMessages > 0 && (
                      <span className="px-1.5 py-0.5 text-xs font-bold bg-[#2563EB] text-white rounded-md tabular-nums">
                        {unreadMessages}
                      </span>
                    )}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void signOut();
                    }}
                    className="min-h-[44px] px-4 py-2 text-sm font-semibold text-red-700 border border-red-200 bg-white rounded-lg"
                  >
                    {t.nav.signOut}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg"
                  >
                    {t.nav.login}
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-semibold text-white bg-[#142B4A] rounded-lg"
                  >
                    {t.nav.register}
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-[#142B4A] text-slate-100 border-t border-slate-800 mt-16 sm:mt-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-12 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <Link
              to="/"
              className="inline-flex items-center bg-white rounded-xl px-3.5 py-2 shadow-sm"
              aria-label={t.brand}
            >
              <img
                src="/assets/aistudio/Impact_Connect_Logo_1f9ddd30.png"
                alt="Impact Connect"
                className="h-11 w-auto object-contain"
              />
            </Link>
            <p className="text-sm text-slate-200 leading-relaxed">
              {lang === 'fr'
                ? 'Réseau professionnel international dédié aux talents, entrepreneurs, entreprises et membres de communautés.'
                : 'International professional network connecting verified talent, founders, companies, and community members.'}
            </p>
            <div className="inline-flex items-center gap-1 p-1 bg-white/15 rounded-lg">
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  lang === 'fr' ? 'bg-white text-[#142B4A]' : 'text-slate-100 hover:text-white'
                }`}
              >
                Français
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  lang === 'en' ? 'bg-white text-[#142B4A]' : 'text-slate-100 hover:text-white'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">
              {lang === 'fr' ? 'Répertoires' : 'Directories'}
            </div>
            <Link to="/professionals" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.professionals}
            </Link>
            <Link to="/entrepreneurs" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.entrepreneurs}
            </Link>
            <Link to="/companies" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.companies}
            </Link>
            <Link to="/services" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.services}
            </Link>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">
              {lang === 'fr' ? 'Opportunités & Projets' : 'Opportunities & Work'}
            </div>
            <Link to="/portfolios" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.portfolios}
            </Link>
            <Link to="/jobs" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.jobs}
            </Link>
            <Link to="/register" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.register}
            </Link>
            <Link to="/login" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.login}
            </Link>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">
              {lang === 'fr' ? 'Institutionnel' : 'Platform'}
            </div>
            <Link to="/about" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.about}
            </Link>
            <Link to="/contact" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.contact}
            </Link>
            <Link to="/admin/login" className="block text-[#FCD34D] font-medium hover:underline">
              {t.nav.admin}
            </Link>
          </div>
        </div>
        <div className="border-t border-white/15">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-between text-xs text-slate-200">
            <span>© {new Date().getFullYear()} Impact Connect.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
