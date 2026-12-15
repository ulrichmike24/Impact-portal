/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { LanguageProvider } from './contexts/LanguageContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { PublicLayout } from './layouts/PublicLayout';
import { DashboardLayout } from './layouts/DashboardLayout';
import { getPrimaryDashboardPath } from './utils/accountRouting';

// Public Pages
import { HomePage } from './pages/public/HomePage';
import { ProfilesDirectoryPage } from './pages/public/ProfilesDirectoryPage';
import { CompaniesDirectoryPage } from './pages/public/CompaniesDirectoryPage';
import { ServicesDirectoryPage } from './pages/public/ServicesDirectoryPage';
import { PortfoliosDirectoryPage } from './pages/public/PortfoliosDirectoryPage';
import { JobsDirectoryPage } from './pages/public/JobsDirectoryPage';
import { ProfileDetailPage } from './pages/public/ProfileDetailPage';
import { CompanyDetailPage } from './pages/public/CompanyDetailPage';
import { AboutPage } from './pages/public/AboutPage';
import { ContactPage } from './pages/public/ContactPage';

// Auth & Onboarding
import { LoginPage } from './pages/auth/LoginPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { RegisterOnboardingPage } from './pages/auth/RegisterOnboardingPage';

// Dashboards
import { ProOverviewPage } from './pages/professional/ProOverviewPage';
import { ProProfileEditPage } from './pages/professional/ProProfileEditPage';
import { ProSkillsExperiencePage } from './pages/professional/ProSkillsExperiencePage';
import { ProPortfolioServicesPage } from './pages/professional/ProPortfolioServicesPage';
import { ProApplicationsSavedPage } from './pages/professional/ProApplicationsSavedPage';
import { EntrepreneurOverviewPage } from './pages/entrepreneur/EntrepreneurOverviewPage';
import { CompanyDashboardPage } from './pages/company/CompanyDashboardPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { MessagesInboxPage } from './components/messaging/MessagesInboxPage';
import { GlobalMessageNotifier } from './components/messaging/GlobalMessageNotifier';

function MessagesSpaceRedirect() {
  const { firebaseUser, userAccount, loading } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  }
  const basePath = getPrimaryDashboardPath(userAccount?.profileTypes);
  return <Navigate to={`${basePath}/messages${location.search}`} replace />;
}

function AdminSessionAutoLock() {
  const location = useLocation();
  const { isAdminSessionUnlocked, lockAdminSession } = useAuth();
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    const prevPath = prevPathRef.current;
    prevPathRef.current = location.pathname;

    const leftAdminArea =
      prevPath.startsWith('/admin') && !location.pathname.startsWith('/admin');
    const enteredAdminLogin =
      prevPath !== '/admin/login' && location.pathname === '/admin/login';

    if (isAdminSessionUnlocked && (leftAdminArea || enteredAdminLogin)) {
      lockAdminSession();
    }
  }, [location.pathname, isAdminSessionUnlocked, lockAdminSession]);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <ToastProvider>
            <BrowserRouter>
              <AdminSessionAutoLock />
              <GlobalMessageNotifier />
              <Routes>
              {/* Public Portal & Open Directories */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/professionals" element={<ProfilesDirectoryPage mode="professional" />} />
                <Route path="/entrepreneurs" element={<ProfilesDirectoryPage mode="entrepreneur" />} />
                <Route path="/companies" element={<CompaniesDirectoryPage />} />
                <Route path="/services" element={<ServicesDirectoryPage />} />
                <Route path="/portfolios" element={<PortfoliosDirectoryPage />} />
                <Route path="/jobs" element={<JobsDirectoryPage />} />
                <Route path="/profile/:profileId" element={<ProfileDetailPage />} />
                <Route path="/company/:companyId" element={<CompanyDetailPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />

                {/* Auth & Onboarding */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterOnboardingPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/admin/login" element={<AdminLoginPage />} />
              </Route>

              {/* Professional Dashboard */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute allowedSpace="professional">
                    <DashboardLayout activeSpace="professional" />
                  </ProtectedRoute>
                }
              >
                <Route index element={<ProOverviewPage />} />
                <Route path="profile" element={<ProProfileEditPage />} />
                <Route path="skills" element={<ProSkillsExperiencePage section="skills" />} />
                <Route path="experience" element={<ProSkillsExperiencePage section="experience" />} />
                <Route path="education" element={<ProSkillsExperiencePage section="education" />} />
                <Route path="portfolio" element={<ProPortfolioServicesPage mode="portfolio" />} />
                <Route path="services" element={<ProPortfolioServicesPage mode="services" />} />
                <Route path="applications" element={<ProApplicationsSavedPage section="applications" />} />
                <Route path="saved" element={<ProApplicationsSavedPage section="saved" />} />
                <Route path="analytics" element={<ProApplicationsSavedPage section="analytics" />} />
                <Route path="messages" element={<MessagesInboxPage />} />
                <Route path="notifications" element={<ProApplicationsSavedPage section="notifications" />} />
                <Route path="privacy" element={<ProApplicationsSavedPage section="privacy" />} />
              </Route>

              {/* Entrepreneur Space */}
              <Route
                path="/dashboard/entrepreneur"
                element={
                  <ProtectedRoute allowedSpace="entrepreneur">
                    <DashboardLayout activeSpace="entrepreneur" />
                  </ProtectedRoute>
                }
              >
                <Route index element={<EntrepreneurOverviewPage />} />
                <Route path="profile" element={<ProProfileEditPage />} />
                <Route path="services" element={<ProPortfolioServicesPage mode="services" />} />
                <Route path="portfolio" element={<ProPortfolioServicesPage mode="portfolio" />} />
                <Route path="saved" element={<ProApplicationsSavedPage section="saved" />} />
                <Route path="analytics" element={<ProApplicationsSavedPage section="analytics" />} />
                <Route path="messages" element={<MessagesInboxPage />} />
                <Route path="notifications" element={<ProApplicationsSavedPage section="notifications" />} />
                <Route path="privacy" element={<ProApplicationsSavedPage section="privacy" />} />
              </Route>

              {/* Company Space */}
              <Route
                path="/dashboard/company"
                element={
                  <ProtectedRoute allowedSpace="company">
                    <DashboardLayout activeSpace="company" />
                  </ProtectedRoute>
                }
              >
                <Route index element={<CompanyDashboardPage section="overview" />} />
                <Route path="manage" element={<CompanyDashboardPage section="manage" />} />
                <Route path="team" element={<CompanyDashboardPage section="team" />} />
                <Route path="jobs" element={<CompanyDashboardPage section="jobs" />} />
                <Route path="jobs/new" element={<CompanyDashboardPage section="new_job" />} />
                <Route path="applications" element={<CompanyDashboardPage section="applications" />} />
                <Route path="messages" element={<MessagesInboxPage />} />
                <Route path="notifications" element={<ProApplicationsSavedPage section="notifications" />} />
              </Route>

              {/* Super Admin Space */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireAdmin>
                    <DashboardLayout activeSpace="admin" />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminDashboardPage section="overview" />} />
                <Route path="users" element={<AdminDashboardPage section="users" />} />
                <Route path="moderation" element={<AdminDashboardPage section="moderation" />} />
                <Route path="verifications" element={<AdminDashboardPage section="verifications" />} />
                <Route path="taxonomy" element={<AdminDashboardPage section="taxonomy" />} />
                <Route path="audit" element={<AdminDashboardPage section="audit" />} />
                <Route path="security" element={<AdminDashboardPage section="security" />} />
              </Route>

              <Route path="/messages" element={<MessagesSpaceRedirect />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </BrowserRouter>
          </ToastProvider>
        </AuthProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
