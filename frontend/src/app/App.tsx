import { AppDialogHost } from '../components/ui/AppDialog';
import { useEffect, useState } from 'react';
import { SupervisorMobileShell } from '../layouts/SupervisorMobileShell.tsx';
import { ProfilePage } from '../pages/ProfilePage.tsx';
import { useAppManifest } from '../utils/appManifest.ts';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppSplashScreen } from '../components/ui/AppSplashScreen.tsx';
import { AppUpdatePrompt } from '../components/ui/AppUpdatePrompt.tsx';
import { AuthTransitionOverlay } from '../components/ui/LoadingDots.tsx';
import { useAuthStore } from '../stores/authStore.ts';
import { AppShell } from '../layouts/AppShell.tsx';
import { LoginPage } from '../pages/LoginPage.tsx';
import { DashboardPage } from '../pages/DashboardPage.tsx';
import { SupervisorDashboardPage } from '../pages/SupervisorDashboardPage.tsx';
import { SubcontractorsPage } from '../pages/SubcontractorsPage.tsx';
import { DispatchPage } from '../pages/DispatchPage.tsx';
import { ClientsPage, DriversPage, TrucksPage } from '../pages/MasterDataPages.tsx';
import { DriverPwaPage } from '../pages/DriverPwaPage.tsx';
import { OnboardingPage } from '../pages/OnboardingPage.tsx';
import {
  AppSettingsBrandingPage,
  BillsPage,
  ClientRequestsPage,
  DocumentsPage,
  LiveMapPage,
  MaintenancePage,
  WeeklyTimesheetsPage,
} from '../pages/OperationsPages.tsx';
import { ReportsAnalyticsPage } from '../pages/ReportsPage.tsx';
import {
  ActivateAccountPage,
  ApplicationStatusPage,
  HowItWorksPage,
  LandingPage,
  ModulesPage,
  PublicLayout,
  RequestAccessPage,
  WhyVelocePage,
} from '../pages/public/PublicPages.tsx';
import {
  PlatformApplicationsPage,
  PlatformAuditPage,
  PlatformCompaniesPage,
  PlatformDashboardPage,
  PlatformShell,
} from '../pages/platform/PlatformPages.tsx';

/** Phone-sized screen, or the app opened from the home screen. */
function useIsMobile(): boolean {
  const query = '(max-width: 1023px), (display-mode: standalone) and (max-width: 1279px)';
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMobile(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

function CompanyWorkspaceRoutes() {
  const user = useAuthStore((s) => s.user);
  const isMobile = useIsMobile();
  useAppManifest(user?.role);
  if (!user) return <Navigate to="/login" replace />;
  if (user.isPlatformAdmin && !user.activeCompany) return <Navigate to="/platform/dashboard" replace />;

  const isDriverOnly = user.role === 'driver';
  if (isDriverOnly) {
    return <DriverPwaPage standalone />;
  }
  if (user.role === 'client') return <ClientRequestsPage portal />;

  // Fleet & maintenance supervisor: own dashboard, Fleet and Maintenance only.
  // Phones (and the installed "DP FleetCore Fleet" app) get the driver-style mobile app.
  if (user.role === 'supervisor') {
    const routes = (
      <Routes>
        <Route path="dashboard" element={<SupervisorDashboardPage />} />
        <Route path="trucks" element={<TrucksPage />} />
        <Route path="maintenance" element={<MaintenancePage />} />
        <Route path="account" element={<ProfilePage />} />
        <Route path="profile" element={<Navigate to="../account" relative="path" replace />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes>
    );
    return isMobile ? <SupervisorMobileShell>{routes}</SupervisorMobileShell> : <AppShell>{routes}</AppShell>;
  }

  return (
    <Routes>
      <Route path="driver" element={<DriverPwaPage />} />
      <Route
        path="*"
        element={
          <AppShell>
            <Routes>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="dispatch" element={<DispatchPage />} />
              <Route path="recycle-bin" element={<DispatchPage />} />
              <Route path="trucks" element={<TrucksPage />} />
              <Route path="drivers" element={<DriversPage />} />
              <Route path="clients" element={<ClientsPage />} />
              <Route path="bills/job" element={<BillsPage category="job" />} />
              <Route path="bills/gas" element={<BillsPage category="gas" />} />
              <Route path="bills/other" element={<BillsPage category="other" />} />
              <Route path="subcontractors" element={<SubcontractorsPage />} />
              <Route path="partner-work" element={<Navigate to="../subcontractors" relative="path" replace />} />
              <Route path="timesheets" element={<WeeklyTimesheetsPage />} />
              <Route path="maintenance" element={<MaintenancePage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="map" element={<LiveMapPage />} />
              <Route path="reports" element={<ReportsAnalyticsPage />} />
              <Route path="settings" element={<AppSettingsBrandingPage />} />
              <Route path="onboarding" element={<OnboardingPage />} />
              <Route path="account" element={<ProfilePage />} />
              <Route path="profile" element={<Navigate to="../account" relative="path" replace />} />
              <Route path="*" element={<Navigate to="dashboard" replace />} />
            </Routes>
          </AppShell>
        }
      />
    </Routes>
  );
}

function PlatformPortalRoutes() {
  const user = useAuthStore((s) => s.user);
  useAppManifest(user ? 'super_admin' : null);
  if (!user) return <Navigate to="/login" replace />;
  if (!user.isPlatformAdmin) {
    const slug = user.activeCompany?.slug;
    return <Navigate to={slug ? `/app/${slug}/dashboard` : '/login'} replace />;
  }
  return (
    <PlatformShell>
      <Routes>
        <Route path="dashboard" element={<PlatformDashboardPage />} />
        <Route path="applications" element={<PlatformApplicationsPage />} />
        <Route path="companies" element={<PlatformCompaniesPage />} />
        <Route path="audit" element={<PlatformAuditPage />} />
        <Route path="system-health" element={<PlatformAuditPage />} />
        <Route path="profile" element={<ProfilePage showInstall={false} />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes>
    </PlatformShell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppSplashScreen />
      <Routes>
        {/* Level 1 — Public SaaS Website (Persistent Animated Navbar Layout) */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/why-veloce" element={<WhyVelocePage />} />
          <Route path="/modules" element={<ModulesPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/request-access" element={<RequestAccessPage />} />
          <Route path="/application-status" element={<ApplicationStatusPage />} />
          <Route path="/activate-account" element={<ActivateAccountPage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />

        {/* Level 2 — Platform Super Administrator Portal */}
        <Route path="/platform/*" element={<PlatformPortalRoutes />} />

        {/* Level 3 — Tenant-Isolated Company Workspace */}
        <Route path="/app/:companySlug/*" element={<CompanyWorkspaceRoutes />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <AppUpdatePrompt />
      <AppDialogHost />
      <AuthTransitionOverlay />
    </BrowserRouter>
  );
}
