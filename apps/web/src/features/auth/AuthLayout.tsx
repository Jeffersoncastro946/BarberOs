import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';

const PHOTO =
  'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=1400&q=70';

interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  footer: ReactNode;
  children: ReactNode;
}

/** Split layout: form column on the left, full-bleed photo on the right (lg+). */
export function AuthLayout({ title, subtitle, footer, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-4 py-6 sm:px-10 lg:px-16">
        <Link to="/" className="w-fit">
          <Logo />
        </Link>

        <main className="flex flex-1 items-center py-10">
          <div className="w-full max-w-[400px] animate-rise">
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight sm:text-[32px]">
              {title}
            </h1>
            {subtitle && <p className="mt-2 text-[15px] text-muted">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>
        </main>

        <div className="text-sm text-muted">{footer}</div>
      </div>
      <div className="relative hidden overflow-hidden bg-surface-2 lg:block">
        <img
          src={PHOTO}
          alt="Barbero marcando un fade con peine"
          className="absolute inset-0 size-full object-cover"
          fetchPriority="high"
        />
      </div>
    </div>
  );
}
