import React, { useState, useEffect, lazy, Suspense } from 'react';
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth, resolveUserRole } from '../providers/AuthProvider';
import ProtectedRoute from './ProtectedRoute';
import { getActiveAuthSession } from '../services/supabaseClient';

// Public Landing Page (eagerly loaded for instant first paint)
import Landing from '../pages/Landing';

// Secondary Public Pages (lazy-loaded to keep initial bundle tiny and fast)
const Splash = lazy(() => import('../pages/Splash'));
const RegisterBusiness = lazy(() => import('../pages/RegisterBusiness'));
const ActivateAccount = lazy(() => import('../pages/ActivateAccount'));
const Login = lazy(() => import('../pages/Login'));
const ResetPassword = lazy(() => import('../pages/ResetPassword'));
const HelpSupport = lazy(() => import('../pages/HelpSupport'));

// Expanded B2B Public Website Pages (lazy-loaded)
const SoftwarePage = lazy(() => import('../pages/public/SoftwarePage'));
const FeaturesPage = lazy(() => import('../pages/public/FeaturesPage'));
const ServicesHubPage = lazy(() => import('../pages/public/ServicesHubPage'));
const ServiceDetailPage = lazy(() => import('../pages/public/ServiceDetailPage'));
const IndustriesHubPage = lazy(() => import('../pages/public/IndustriesHubPage'));
const IndustryDetailPage = lazy(() => import('../pages/public/IndustryDetailPage'));
const PricingPage = lazy(() => import('../pages/public/PricingPage'));
const AboutPage = lazy(() => import('../pages/public/AboutPage'));
const ContactPage = lazy(() => import('../pages/public/ContactPage'));
const RequestQuotePage = lazy(() => import('../pages/public/RequestQuotePage'));
const FaqPage = lazy(() => import('../pages/public/FaqPage'));
const LegalPage = lazy(() => import('../pages/public/LegalPage'));

// Authenticated Pages & Layouts (code-split to keep initial bundle lightweight & fast)
const DashboardLayout = lazy(() => import('../layouts/DashboardLayout'));
const WorkerDashboard = lazy(() => import('../pages/WorkerDashboard'));
const AdminDashboard = lazy(() => import('../pages/AdminDashboard'));
const WorkerList = lazy(() => import('../pages/WorkerList'));
const AddWorker = lazy(() => import('../pages/AddWorker'));
const AttendanceCalendar = lazy(() => import('../pages/AttendanceCalendar'));
const PaymentsDashboard = lazy(() => import('../pages/PaymentsDashboard'));
const Settings = lazy(() => import('../pages/Settings'));
const Profile = lazy(() => import('../pages/Profile'));
const WorkerCorrections = lazy(() => import('../pages/WorkerCorrections'));
const AdminCorrections = lazy(() => import('../pages/AdminCorrections'));
const Communications = lazy(() => import('../pages/Communications'));
const NotificationsPage = lazy(() => import('../pages/NotificationsPage'));
const WorkerMessagesPage = lazy(() => import('../pages/WorkerMessagesPage'));
const EmailLogs = lazy(() => import('../pages/EmailLogs'));
const CreateNewPin = lazy(() => import('../pages/CreateNewPin'));
const SubscriptionPage = lazy(() => import('../pages/SubscriptionPage'));
const BusinessServicesPage = lazy(() => import('../pages/BusinessServicesPage'));
const GeofencingPage = lazy(() => import('../pages/GeofencingPage'));

// Super Admin Module Imports (lazy-loaded)
const SuperAdminLayout = lazy(() => import('../layouts/SuperAdminLayout'));
const SuperAdminOverview = lazy(() => import('../pages/superadmin/SuperAdminOverview'));
const SuperAdminBusinesses = lazy(() => import('../pages/superadmin/SuperAdminBusinesses'));
const SuperAdminBusinessDetail = lazy(() => import('../pages/superadmin/SuperAdminBusinessDetail'));
const SuperAdminOwners = lazy(() => import('../pages/superadmin/SuperAdminOwners'));
const SuperAdminEmployees = lazy(() => import('../pages/superadmin/SuperAdminEmployees'));
const SuperAdminEmailCenter = lazy(() => import('../pages/superadmin/SuperAdminEmailCenter'));
const SuperAdminCommunications = lazy(() => import('../pages/superadmin/SuperAdminCommunications'));
const SuperAdminNotifications = lazy(() => import('../pages/superadmin/SuperAdminNotifications'));
const SuperAdminAnalytics = lazy(() => import('../pages/superadmin/SuperAdminAnalytics'));
const SuperAdminAuditLogs = lazy(() => import('../pages/superadmin/SuperAdminAuditLogs'));
const SuperAdminSettings = lazy(() => import('../pages/superadmin/SuperAdminSettings'));
const SuperAdminSystemHealth = lazy(() => import('../pages/superadmin/SuperAdminSystemHealth'));
const SuperAdminFeatureFlags = lazy(() => import('../pages/superadmin/SuperAdminFeatureFlags'));
const SuperAdminSmtpSettings = lazy(() => import('../pages/superadmin/SuperAdminSmtpSettings'));
const SuperAdminRazorpayPayments = lazy(() => import('../pages/superadmin/SuperAdminRazorpayPayments'));
const SuperAdminWisePayments = lazy(() => import('../pages/superadmin/SuperAdminWisePayments'));
const SuperAdminSubscriptions = lazy(() => import('../pages/superadmin/SuperAdminSubscriptions'));
const SuperAdminServices = lazy(() => import('../pages/superadmin/SuperAdminServices'));
const SuperAdminWages = lazy(() => import('../pages/superadmin/SuperAdminWages'));
const SuperAdminGoogleMaps = lazy(() => import('../pages/superadmin/SuperAdminGoogleMaps'));
const SuperAdminLeads = lazy(() => import('../pages/superadmin/SuperAdminLeads'));

function RouteConfig() {
  const { user, role, login, logout, currentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const handlePopState = () => {
      const path = location.pathname;
      if (path === '/register-business' || path === '/activate-account' || path === '/login' || path === '/reset-password') {
        navigate('/landing', { replace: true });
      } else if (path === '/admin/add-worker' || path === '/admin/workers') {
        navigate('/admin/dashboard', { replace: true });
      } else if (path === '/admin/profile') {
        navigate('/admin/dashboard', { replace: true });
      } else if (path === '/worker/profile') {
        navigate('/worker/dashboard', { replace: true });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [location, navigate]);

  const handleSplashComplete = () => {
    if (user && role) {
      if (role === 'SUPER_ADMIN') {
        navigate('/super-admin/dashboard', { replace: true });
      } else if (role === 'admin') {
        navigate('/admin/dashboard', { replace: true });
      } else {
        navigate('/worker/dashboard', { replace: true });
      }
    } else {
      navigate('/landing', { replace: true });
    }
  };

  const handleNavigate = (route: string) => {
    if (route === 'login') navigate('/login');
    else if (route === 'register_business' || route === 'register') navigate('/register-business');
    else if (route === 'activate_account') navigate('/activate-account');
    else if (route === 'contact_support' || route === 'support' || route === 'help') navigate('/contact-support');
    else if (route === 'landing' || route === 'home') {
      navigate('/');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    else if (route === 'dashboard') {
      if (role === 'SUPER_ADMIN') navigate('/super-admin/dashboard');
      else if (role === 'admin') navigate('/admin/dashboard');
      else navigate('/worker/dashboard');
    }
  };

  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-500">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-3"></div>
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Loading module...</span>
      </div>
    }>
      <Routes>
      {/* Root Route: Instant Landing for visitors, immediate dashboard for authenticated users */}
      <Route 
        path="/" 
        element={
          user && role ? (
            <Navigate 
              to={
                role === 'SUPER_ADMIN' 
                  ? '/super-admin/dashboard' 
                  : role === 'admin' 
                    ? '/admin/dashboard' 
                    : '/worker/dashboard'
              } 
              replace 
            />
          ) : (
            <Landing onNavigate={handleNavigate} />
          )
        } 
      />
      <Route path="/splash" element={<Splash onComplete={handleSplashComplete} />} />

      {/* Public Pages */}
      <Route path="/landing" element={<Landing onNavigate={handleNavigate} />} />
      <Route path="/software" element={<SoftwarePage />} />
      <Route path="/features" element={<FeaturesPage />} />
      <Route path="/services" element={<ServicesHubPage />} />
      <Route path="/services/:slug" element={<ServiceDetailPage />} />
      <Route path="/industries" element={<IndustriesHubPage />} />
      <Route path="/industries/:slug" element={<IndustryDetailPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/request-quote" element={<RequestQuotePage defaultMode="quote" />} />
      <Route path="/book-consultation" element={<RequestQuotePage defaultMode="consultation" />} />
      <Route path="/faq" element={<FaqPage />} />
      <Route path="/privacy-policy" element={<LegalPage docType="privacy" />} />
      <Route path="/terms-of-service" element={<LegalPage docType="terms" />} />
      <Route path="/data-protection" element={<LegalPage docType="data-protection" />} />
      <Route path="/service-limitations" element={<LegalPage docType="service-limitations" />} />
      <Route path="/contact-support" element={<HelpSupport defaultTab="contact" />} />
      <Route path="/support" element={<Navigate to="/contact-support" replace />} />
      <Route path="/help" element={<HelpSupport defaultTab="guides" />} />
      <Route 
        path="/register-business" 
        element={
          <RegisterBusiness 
            onBack={() => navigate('/landing')} 
            onNavigate={handleNavigate}
            onBusinessRegistered={async () => {
              await login();
              const activeUser = currentUser();
              const effectiveRole = resolveUserRole(activeUser?.email, activeUser?.role);
              if (effectiveRole === 'SUPER_ADMIN') {
                navigate('/super-admin/dashboard', { replace: true });
              } else {
                navigate('/admin/dashboard', { replace: true });
              }
            }}
          />
        } 
      />
      <Route 
        path="/activate-account" 
        element={
          <ActivateAccount 
            onBack={() => navigate('/landing')} 
            onNavigate={handleNavigate}
            onLoginSuccess={async () => {
              await login();
              const activeSession = getActiveAuthSession();
              const activeUser = currentUser() || activeSession?.user;
              const effectiveRole = resolveUserRole(activeUser?.email, activeUser?.role || activeSession?.role);
              if (effectiveRole === 'SUPER_ADMIN') {
                navigate('/super-admin/dashboard', { replace: true });
              } else if (effectiveRole === 'admin') {
                navigate('/admin/dashboard', { replace: true });
              } else {
                navigate('/worker/dashboard', { replace: true });
              }
            }}
          />
        } 
      />
      <Route 
        path="/login" 
        element={
          <Login 
            onNavigate={handleNavigate}
            onLoginSuccess={async () => {
              await login();
              const activeSession = getActiveAuthSession();
              const activeUser = activeSession?.user || currentUser();
              const effectiveRole = resolveUserRole(activeUser?.email, activeUser?.role || activeSession?.role);
              const isPinResetRequired = !!(activeUser?.requiresPinReset || activeUser?.mustChangePassword || activeUser?.pinStatus === 'Temporary' || activeUser?.temporaryPin);
              if (isPinResetRequired) {
                navigate('/create-new-pin', { replace: true });
              } else {
                if (effectiveRole === 'SUPER_ADMIN') {
                  navigate('/super-admin/dashboard', { replace: true });
                } else if (effectiveRole === 'admin') {
                  navigate('/admin/dashboard', { replace: true });
                } else {
                  navigate('/worker/dashboard', { replace: true });
                }
              }
            }}
          />
        } 
      />
      <Route 
        path="/reset-password" 
        element={
          <ResetPassword 
            onNavigate={handleNavigate}
          />
        } 
      />
      <Route 
        path="/create-new-pin" 
        element={
          <ProtectedRoute>
            <CreateNewPin />
          </ProtectedRoute>
        } 
      />

      {/* Super Admin Protected Routes */}
      <Route 
        path="/super-admin" 
        element={
          <ProtectedRoute allowedRole="SUPER_ADMIN">
            <SuperAdminLayout />
          </ProtectedRoute>
        } 
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<SuperAdminOverview />} />
        <Route path="leads" element={<SuperAdminLeads />} />
        <Route path="smtp-settings" element={<SuperAdminSmtpSettings />} />
        <Route path="razorpay-payments" element={<SuperAdminRazorpayPayments />} />
        <Route path="wise-payments" element={<SuperAdminWisePayments />} />
        <Route path="cashfree-payments" element={<Navigate to="/super-admin/razorpay-payments" replace />} />
        <Route path="subscriptions" element={<SuperAdminSubscriptions />} />
        <Route path="services" element={<SuperAdminServices />} />
        <Route path="businesses" element={<SuperAdminBusinesses />} />
        <Route path="businesses/:businessId" element={<SuperAdminBusinessDetail />} />
        <Route path="owners" element={<SuperAdminOwners />} />
        <Route path="employees" element={<SuperAdminEmployees />} />
        <Route path="wages" element={<SuperAdminWages />} />
        <Route path="email-center" element={<SuperAdminEmailCenter />} />
        <Route path="email-logs" element={<Navigate to="/super-admin/email-center" replace />} />
        <Route path="communications" element={<SuperAdminCommunications />} />
        <Route path="notifications" element={<SuperAdminNotifications />} />
        <Route path="analytics" element={<SuperAdminAnalytics />} />
        <Route path="audit-logs" element={<SuperAdminAuditLogs />} />
        <Route path="platform-settings" element={<SuperAdminSettings />} />
        <Route path="google-maps" element={<SuperAdminGoogleMaps />} />
        <Route path="integrations/google-maps" element={<Navigate to="/super-admin/google-maps" replace />} />
        <Route path="system-health" element={<SuperAdminSystemHealth />} />
        <Route path="feature-flags" element={<SuperAdminFeatureFlags />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Route>

      {/* Admin Dashboard Protected Routes */}
      <Route 
        path="/admin" 
        element={
          <ProtectedRoute allowedRole="admin">
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route 
          path="dashboard" 
          element={
            <AdminDashboard 
              userDetails={user}
              onNavigate={(route) => {
                if (route === 'add_worker') navigate('/admin/add-worker');
                else if (route === 'profile') navigate('/admin/profile');
                else if (route === 'corrections' || route === 'admin_corrections') navigate('/admin/corrections');
                else if (route === 'communications') navigate('/admin/communications');
                else if (route === 'attendance') navigate('/admin/attendance');
                else if (route === 'payments') navigate('/admin/payments');
                else if (route === 'settings') navigate('/admin/settings');
                else if (route === 'subscription') navigate('/admin/subscription');
                else if (route === 'services') navigate('/admin/services');
                else if (route === 'geofencing') navigate('/admin/geofencing');
              }}
              activeTab="dashboard"
              setActiveTab={(tab) => navigate(`/admin/${tab}`)}
            />
          } 
        />
        <Route 
          path="workers" 
          element={
            <WorkerList 
              onNavigate={(route) => {
                if (route === 'add_worker') navigate('/admin/add-worker');
              }}
            />
          } 
        />
        <Route 
          path="add-worker" 
          element={
            <AddWorker 
              onBack={() => navigate('/admin/workers')}
              onWorkerAdded={() => navigate('/admin/workers')}
            />
          } 
        />
        <Route 
          path="attendance" 
          element={
            <AttendanceCalendar 
              userId={user?.id}
              role="admin"
            />
          } 
        />
        <Route 
          path="payments" 
          element={
            <PaymentsDashboard 
              userId={user?.id}
              role="admin"
            />
          } 
        />
        <Route 
          path="settings" 
          element={
            <Settings 
              role="admin"
              onLogout={async () => {
                await logout();
                navigate('/landing', { replace: true });
              }}
            />
          } 
        />
        <Route 
          path="profile" 
          element={
            <Profile 
              userDetails={user}
              role="admin"
              onBack={() => navigate('/admin/dashboard')}
            />
          } 
        />
        <Route 
          path="corrections" 
          element={
            <AdminCorrections 
              onBack={() => navigate('/admin/dashboard')}
            />
          } 
        />
        <Route 
          path="communications" 
          element={
            <Communications 
              onBack={() => navigate('/admin/dashboard')}
            />
          } 
        />
        <Route 
          path="notifications" 
          element={
            <NotificationsPage 
              onBack={() => navigate('/admin/dashboard')}
            />
          } 
        />
        <Route 
          path="email-logs" 
          element={
            <EmailLogs 
              onBack={() => navigate('/admin/dashboard')}
            />
          } 
        />
        <Route 
          path="help" 
          element={<HelpSupport />} 
        />
        <Route 
          path="subscription" 
          element={<SubscriptionPage />} 
        />
        <Route 
          path="services" 
          element={<BusinessServicesPage />} 
        />
        <Route 
          path="geofencing" 
          element={<GeofencingPage />} 
        />
      </Route>

      {/* Worker Dashboard Protected Routes */}
      <Route 
        path="/worker" 
        element={
          <ProtectedRoute allowedRole="worker">
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route 
          path="dashboard" 
          element={
            <WorkerDashboard 
              userDetails={user}
              onNavigate={(route) => {
                if (route === 'profile') navigate('/worker/profile');
                else if (route === 'corrections') navigate('/worker/corrections');
              }}
              onLogout={async () => {
                await logout();
                navigate('/landing', { replace: true });
              }}
              activeTab="dashboard"
              setActiveTab={(tab) => navigate(`/worker/${tab}`)}
            />
          } 
        />
        <Route 
          path="attendance" 
          element={
            <AttendanceCalendar 
              userId={user?.id}
              role="worker"
            />
          } 
        />
        <Route 
          path="payments" 
          element={
            <PaymentsDashboard 
              userId={user?.id}
              role="worker"
            />
          } 
        />
        <Route 
          path="settings" 
          element={
            <Settings 
              role="worker"
              onLogout={async () => {
                await logout();
                navigate('/landing', { replace: true });
              }}
            />
          } 
        />
        <Route 
          path="profile" 
          element={
            <Profile 
              userDetails={user}
              role="worker"
              onBack={() => navigate('/worker/dashboard')}
            />
          } 
        />
        <Route 
          path="corrections" 
          element={
            <WorkerCorrections 
              onBack={() => navigate('/worker/dashboard')}
            />
          } 
        />
        <Route 
          path="messages" 
          element={
            <WorkerMessagesPage 
              onBack={() => navigate('/worker/dashboard')}
            />
          } 
        />
        <Route 
          path="notifications" 
          element={
            <WorkerMessagesPage 
              onBack={() => navigate('/worker/dashboard')}
            />
          } 
        />
        <Route 
          path="help" 
          element={<HelpSupport />} 
        />
      </Route>

      {/* Catch-all fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

export default function AppRouter() {
  return (
    <HashRouter>
      <RouteConfig />
    </HashRouter>
  );
}
