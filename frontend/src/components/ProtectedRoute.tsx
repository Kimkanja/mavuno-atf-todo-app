import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/authContextValue';

interface RouteGuardProps {
  children?: ReactNode;
}

function getSafeRedirectTarget(rawPath: unknown): string {
  if (typeof rawPath !== 'string') {
    return '/dashboard';
  }
  if (!rawPath.startsWith('/') || rawPath.startsWith('//')) {
    return '/dashboard';
  }
  if (rawPath === '/login' || rawPath === '/signup') {
    return '/dashboard';
  }
  return rawPath;
}

function AuthLoadingScreen() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-slate-50 px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="h-9 w-9 animate-spin rounded-full border-3 border-emerald-600 border-t-transparent" />
        <p className="text-sm font-medium text-slate-600">Verifying your session…</p>
      </div>
    </div>
  );
}

/**
 * Protects private routes (e.g. /dashboard) from unauthenticated visitors.
 * Waits for session hydration on page refresh before redirecting to /login.
 */
export function ProtectedRoute({ children }: RouteGuardProps) {
  const { user, session, isLoading, sessionExpiredNotice } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingScreen />;
  }

  if (!user || !session) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          reason: sessionExpiredNotice ? 'expired' : undefined,
        }}
      />
    );
  }

  return children ? <>{children}</> : <Outlet />;
}

/**
 * Prevents authenticated users from visiting /login or /signup;
 * redirects them back to their intended internal destination or /dashboard.
 */
export function PublicOnlyRoute({ children }: RouteGuardProps) {
  const { user, session, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AuthLoadingScreen />;
  }

  if (user && session) {
    const state = location.state as { from?: unknown } | null;
    const target = getSafeRedirectTarget(state?.from);
    return <Navigate to={target} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
