import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, UserRole } from '../providers/AuthProvider';

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRole?: UserRole;
}

export default function ProtectedRoute({ children, allowedRole }: ProtectedRouteProps) {
  const { user, role, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-4 font-sans text-body-md text-on-surface-variant font-medium">Securing session...</p>
      </div>
    );
  }

  if (!user || !role) {
    return <Navigate to="/landing" replace />;
  }

  // Development Super Admin Override Isolation:
  // If user is SUPER_ADMIN, enforce isolation from owner/worker pages
  if (role === 'SUPER_ADMIN') {
    if (location.pathname.startsWith('/admin') || location.pathname.startsWith('/worker')) {
      return <Navigate to="/super-admin/dashboard" replace />;
    }
  }

  // If user is NOT SUPER_ADMIN, isolate from super admin routes
  if (role !== 'SUPER_ADMIN' && location.pathname.startsWith('/super-admin')) {
    return <Navigate to={role === 'admin' ? '/admin/dashboard' : '/worker/dashboard'} replace />;
  }

  // Check if mandatory PIN change is required after temporary PIN login
  const isPinResetRequired = !!(user.requiresPinReset || user.mustChangePassword || user.pinStatus === 'Temporary' || user.temporaryPin);

  if (isPinResetRequired) {
    // Check if temporary PIN has expired (> 30 minutes)
    if (user.temporaryPinCreatedAt) {
      const elapsed = Date.now() - new Date(user.temporaryPinCreatedAt).getTime();
      if (elapsed > 30 * 60 * 1000) {
        logout();
        return <Navigate to="/login" state={{ error: 'Temporary PIN expired. Please request a new password reset.' }} replace />;
      }
    }

    if (location.pathname !== '/create-new-pin') {
      return <Navigate to="/create-new-pin" replace />;
    }
  }

  // If user does not require PIN reset but is trying to access /create-new-pin, redirect to appropriate dashboard
  if (!isPinResetRequired && location.pathname === '/create-new-pin') {
    const dest = role === 'SUPER_ADMIN' ? '/super-admin/dashboard' : role === 'admin' ? '/admin/dashboard' : '/worker/dashboard';
    return <Navigate to={dest} replace />;
  }

  if (allowedRole && role !== allowedRole) {
    // Redirect to the correct dashboard based on role if they try to access unauthorized pages
    const dest = role === 'SUPER_ADMIN' ? '/super-admin/dashboard' : role === 'admin' ? '/admin/dashboard' : '/worker/dashboard';
    return <Navigate to={dest} replace />;
  }

  return <>{children}</>;
}
