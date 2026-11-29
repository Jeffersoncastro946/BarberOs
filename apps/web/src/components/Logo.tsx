import { cn } from '@/lib/utils';

/** Wordmark: a single pole bar (accent) + three stacked rails. */
export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <rect width="32" height="32" rx="7" className="fill-ink" />
        <rect x="9" y="7" width="4" height="18" rx="1" className="fill-accent" />
        <rect x="15" y="7" width="8" height="4" rx="1" className="fill-bg" />
        <rect x="15" y="14" width="8" height="4" rx="1" className="fill-bg" />
        <rect x="15" y="21" width="8" height="4" rx="1" className="fill-bg" />
      </svg>
      {withText && <span className="text-[17px] font-semibold tracking-tight">BarberOS</span>}
    </span>
  );
}
