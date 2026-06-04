import { useEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation, useRevalidator } from 'react-router';
import { useAuth, logoutSignal } from '../../context/AuthContext.tsx';
import type { AuthStatus } from '../../types/auth.ts';

function LoadingSpinner({ label }: { label?: string }) {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-surface">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <span className="font-label text-sm text-on-surface-variant">
          {label ?? 'Loading…'}
        </span>
      </div>
    </div>
  );
}

export function AuthLayout() {
  const { status } = useAuth();
  const location = useLocation();
  const revalidator = useRevalidator();
  const prevStatusRef = useRef<AuthStatus | null>(null);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev !== status && status === 'ready') {
      revalidator.revalidate();
    }
  }, [status, revalidator]);

  if (status === 'loading') return <LoadingSpinner />;

  if (status === 'unauthenticated') {
    const returnUrl =
      !logoutSignal.current && location.pathname !== '/'
        ? `?returnUrl=${encodeURIComponent(location.pathname)}`
        : '';
    return <Navigate to={`/login${returnUrl}`} replace />;
  }

  if (status === 'membership-required') {
    return <Navigate to="/membership" replace />;
  }

  return <Outlet />;
}
