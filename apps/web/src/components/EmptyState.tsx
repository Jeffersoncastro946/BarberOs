import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-panel border border-dashed border-line-strong px-6 py-12 text-center">
      <Icon className="mx-auto size-6 text-muted" strokeWidth={1.5} />
      <p className="mt-3 font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-[42ch] text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="grid gap-2" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-panel bg-surface-2" />
      ))}
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-panel border border-line bg-surface p-6">
      <p className="text-danger">{message}</p>
      <button
        onClick={onRetry}
        className="mt-3 text-sm font-medium text-ink underline underline-offset-4"
      >
        Reintentar
      </button>
    </div>
  );
}
