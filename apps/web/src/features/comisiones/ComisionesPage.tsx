import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandCoins } from 'lucide-react';
import { toast } from 'sonner';
import { formatDate, formatHNL } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { MonthNav } from '@/components/DateNav';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useSession } from '@/features/auth/useSession';
import { ticketNo } from '@/features/pos/TicketPage';
import { api, errorMessage } from '@/lib/api';
import { monthEnd, monthStart, todayYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';

interface Summary {
  barberId: string;
  name: string;
  active: boolean;
  pending: string;
  pendingCount: number;
  paidInRange: string;
  earnedInRange: string;
}

interface ComisionRow {
  id: string;
  barberId: string;
  amount: string;
  baseAmount: string;
  status: 'PENDING' | 'PAID' | 'VOIDED';
  createdAt: string;
  paidAt: string | null;
  venta: { number: number };
  ventaItem: { description: string; quantity: number };
}

const STATUS: Record<ComisionRow['status'], [string, string]> = {
  PENDING: ['Pendiente', 'bg-surface-2 text-ink-2'],
  PAID: ['Pagada', 'bg-ok-soft text-ok'],
  VOIDED: ['Anulada', 'bg-danger-soft text-danger'],
};

export function ComisionesPage() {
  const { data: user } = useSession();
  const isOwner = user?.role === 'OWNER';
  const [month, setMonth] = useState(() => monthStart(todayYmd()));
  const [barberFilter, setBarberFilter] = useState<string | null>(null);
  const [paying, setPaying] = useState<Summary | null>(null);

  const from = monthStart(month);
  const to = monthEnd(month);
  const query = useQuery({
    queryKey: ['comisiones', from],
    queryFn: () =>
      api.get<{ summary: Summary[]; comisiones: ComisionRow[] }>(
        `/comisiones?from=${from}&to=${to}`,
      ),
  });

  const summary = query.data?.summary ?? [];
  const nameOf = (id: string) => summary.find((s) => s.barberId === id)?.name ?? '';
  const rows = (query.data?.comisiones ?? []).filter(
    (c) => !barberFilter || c.barberId === barberFilter,
  );

  return (
    <div className="max-w-4xl">
      <PageHeader title={isOwner ? 'Comisiones' : 'Mis comisiones'} />
      <div className="mb-6">
        <MonthNav value={month} onChange={setMonth} />
      </div>

      {query.isLoading ? (
        <ListSkeleton rows={3} />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : summary.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Sin barberos"
          body="Las comisiones se calculan por barbero al cobrar cada servicio."
        />
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2">
            {summary.map((s) => {
              const selected = barberFilter === s.barberId;
              return (
                <li
                  key={s.barberId}
                  className={cn(
                    'rounded-panel border bg-surface p-5 transition-colors',
                    selected ? 'border-ink' : 'border-line',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      className="min-w-0 text-left"
                      onClick={() => setBarberFilter(selected ? null : s.barberId)}
                      aria-pressed={selected}
                    >
                      <p className="truncate font-medium hover:underline">{s.name}</p>
                      <p className="text-[13px] text-muted">
                        {s.pendingCount === 1
                          ? '1 comisión por pagar'
                          : `${s.pendingCount} comisiones por pagar`}
                      </p>
                    </button>
                    {isOwner && Number(s.pending) > 0 && (
                      <Button size="sm" variant="secondary" onClick={() => setPaying(s)}>
                        Pagar
                      </Button>
                    )}
                  </div>
                  <p className="money mt-4 text-2xl font-semibold tracking-tight">
                    {formatHNL(s.pending)}
                  </p>
                  <p className="text-[13px] text-muted">pendiente a la fecha</p>
                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
                    <div>
                      <dt className="text-[13px] text-muted">Generado en el mes</dt>
                      <dd className="money">{formatHNL(s.earnedInRange)}</dd>
                    </div>
                    <div>
                      <dt className="text-[13px] text-muted">Pagado en el mes</dt>
                      <dd className="money">{formatHNL(s.paidInRange)}</dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 mb-3 flex items-center justify-between gap-3">
            <h2 className="font-medium">
              Detalle{barberFilter && isOwner ? ` de ${nameOf(barberFilter)}` : ''}
            </h2>
            {barberFilter && isOwner && (
              <Button variant="ghost" size="sm" onClick={() => setBarberFilter(null)}>
                Ver todos
              </Button>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="rounded-panel border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
              No hay comisiones en este mes.
            </p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
              {rows.map((c) => {
                const [label, tone] = STATUS[c.status];
                return (
                  <li
                    key={c.id}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[1fr_auto_110px] sm:px-5"
                  >
                    <div className="min-w-0">
                      <p
                        className={cn(
                          'truncate text-sm font-medium',
                          c.status === 'VOIDED' && 'text-muted line-through',
                        )}
                      >
                        {c.ventaItem.quantity > 1 ? `${c.ventaItem.quantity} × ` : ''}
                        {c.ventaItem.description}
                      </p>
                      <p className="text-[13px] text-muted">
                        {formatDate(c.createdAt)} ·{' '}
                        <span className="money">{ticketNo(c.venta.number)}</span>
                        {isOwner && !barberFilter ? ` · ${nameOf(c.barberId)}` : ''}
                        {' · '}base <span className="money">{formatHNL(c.baseAmount)}</span>
                      </p>
                    </div>
                    <span
                      className={cn(
                        'justify-self-end rounded-control px-2 py-0.5 text-[12px] font-medium',
                        tone,
                      )}
                    >
                      {label}
                    </span>
                    <span className="money col-span-2 text-right sm:col-span-1">
                      {formatHNL(c.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <Dialog open={paying !== null} onOpenChange={(o) => !o && setPaying(null)}>
        {paying && <PayDialog summary={paying} onDone={() => setPaying(null)} />}
      </Dialog>
    </div>
  );
}

function PayDialog({ summary, onDone }: { summary: Summary; onDone: () => void }) {
  const qc = useQueryClient();
  const upTo = todayYmd();
  const pay = useMutation({
    mutationFn: () =>
      api.post<{ count: number; amount: string }>('/comisiones/pay', {
        barberId: summary.barberId,
        upTo,
      }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['comisiones'] });
      toast.success(`Pagaste ${formatHNL(r.amount)} a ${summary.name}`);
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent
      title={`Pagar a ${summary.name}`}
      description={`Comisiones pendientes hasta hoy, ${formatDate(new Date())}`}
    >
      <div className="rounded-control bg-surface-2 px-4 py-4 text-center">
        <p className="money text-3xl font-semibold tracking-tight">{formatHNL(summary.pending)}</p>
        <p className="mt-1 text-[13px] text-muted">
          {summary.pendingCount === 1 ? '1 comisión' : `${summary.pendingCount} comisiones`}
        </p>
      </div>
      <p className="mt-4 text-sm text-ink-2">
        Quedan marcadas como pagadas. Este pago no sale de la caja: si lo entregas en efectivo,
        regístralo también como movimiento de caja.
      </p>
      <div className="mt-6 flex justify-end border-t border-line pt-5">
        <Button loading={pay.isPending} onClick={() => pay.mutate()}>
          Marcar como pagado
        </Button>
      </div>
    </DialogContent>
  );
}
