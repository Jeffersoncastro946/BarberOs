import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

/** Public pages belong to the barbería, not to BarberOS: its name leads, ours stays in the footer. */
export function PublicShell({
  slug,
  name,
  showBook = false,
  children,
}: {
  slug: string;
  name: string;
  showBook?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to={`/b/${slug}`} className="truncate font-semibold tracking-tight">
            {name}
          </Link>
          {showBook && (
            <Button asChild size="sm">
              <Link to={`/b/${slug}/reservar`}>Reservar cita</Link>
            </Button>
          )}
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted sm:px-6">
          Reservas en línea con <span className="font-medium text-ink-2">BarberOS</span>
        </div>
      </footer>
    </div>
  );
}

export function PublicNotFound({ title, message }: { title?: string; message?: string }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-start justify-center px-4 sm:px-10">
      <h1 className="text-3xl font-semibold tracking-tight">
        {title ?? (message ? 'Algo salió mal' : 'No encontramos esta barbería')}
      </h1>
      <p className="mt-2 max-w-[48ch] text-muted">
        {message ?? 'Revisa el enlace que te compartieron. Puede que haya cambiado.'}
      </p>
    </div>
  );
}
