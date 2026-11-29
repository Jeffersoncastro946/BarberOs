import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Role } from '@barberos/shared';
import { useSession } from '@/features/auth/useSession';

function FullPageSkeleton() {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[240px_1fr]" aria-busy>
      <div className="hidden border-r border-line bg-surface lg:block" />
      <div className="p-6 lg:p-10">
        <div className="h-7 w-48 animate-pulse rounded-control bg-surface-2" />
        <div className="mt-6 h-40 max-w-3xl animate-pulse rounded-panel bg-surface-2" />
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { data: user, isLoading, isError, refetch, isFetching } = useSession();
  const location = useLocation();
  if (isLoading) return <FullPageSkeleton />;
  if (isError) {
    return (
      <div className="grid min-h-[100dvh] place-items-center p-6">
        <div className="max-w-sm text-center">
          <p className="font-medium">No pudimos conectar con el servidor</p>
          <p className="mt-1 text-sm text-muted">Revisa tu conexión. Tu sesión sigue abierta.</p>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-4 text-sm font-medium underline underline-offset-4 disabled:opacity-50"
          >
            {isFetching ? 'Reintentando…' : 'Reintentar'}
          </button>
        </div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

/** UI-level gate only. The API enforces the same roles on every route. */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { data: user } = useSession();
  if (!user || !roles.includes(user.role)) return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export function RedirectIfAuthed({ children }: { children: ReactNode }) {
  const { data: user, isLoading } = useSession();
  if (isLoading) return null;
  if (user) return <Navigate to="/app" replace />;
  return <>{children}</>;
}
