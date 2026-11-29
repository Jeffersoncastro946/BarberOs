import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[100dvh] flex-col px-4 py-6 sm:px-10">
      <Logo />
      <main className="flex flex-1 flex-col justify-center">
        <p className="money text-sm text-muted">404</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Esta página no existe</h1>
        <p className="mt-2 max-w-[48ch] text-muted">
          Revisa el enlace o vuelve al inicio de tu barbería.
        </p>
        <Button asChild variant="secondary" className="mt-6 w-fit">
          <Link to="/app">Ir al inicio</Link>
        </Button>
      </main>
    </div>
  );
}
