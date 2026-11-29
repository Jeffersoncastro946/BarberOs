import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Receipt } from 'lucide-react';
import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, formatHNL, formatTime } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { DayNav } from '@/components/DateNav';
import { Button } from '@/components/ui/button';
import type { PagoRow } from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';
import { todayYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { ticketNo } from './TicketPage';

interface VentaRow {
  id: string;
  number: number;
  kind: 'SALE' | 'REVERSAL';
  status: 'PAID' | 'VOIDED';
  createdAt: string;
  total: string;
  cliente: { name: string } | null;
  items: { description: string; quantity: number }[];
  pagos: PagoRow[];
  voidReason: string | null;
}

export function VentasPage() {
  const [params, setParams] = useSearchParams();
  const date = params.get('d') ?? todayYmd();
  const query = useQuery({
    queryKey: ['ventas', 'day', date],
    queryFn: () => api.get<{ ventas: VentaRow[] }>(`/ventas?date=${date}`).then((r) => r.ventas),
  });

  const ventas = query.data ?? [];
  // A voided sale and its reversal cancel out, so plain sums give the day's net.
  const net = ventas.reduce((a, v) => a + Number(v.total), 0);
  const count = ventas.filter((v) => v.kind === 'SALE' && v.status === 'PAID').length;
  const byMethod = PAYMENT_METHODS.map((m) => ({
    m,
    amount: ventas
      .filter((v) => v.status === 'PAID')
      .flatMap((v) => v.pagos)
      .filter((p) => p.method === m)
      .reduce((a, p) => a + Number(p.amount), 0),
  }));

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Ventas"
        actions={
          <Button asChild>
            <Link to="/app/pos">
              <Plus />
              Nuevo cobro
            </Link>
          </Button>
        }
      />
      <div className="mb-6">
        <DayNav
          value={date}
          onChange={(d) => setParams(d === todayYmd() ? {} : { d }, { replace: true })}
        />
      </div>

      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : ventas.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="Sin ventas este día"
          body="Las ventas cobradas en el punto de venta o desde la agenda aparecen aquí."
        />
      ) : (
        <>
          <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-5">
            <div className="col-span-2 bg-surface p-4">
              <dt className="text-[13px] text-muted">Neto del día</dt>
              <dd className="money mt-1 text-2xl font-semibold tracking-tight">{formatHNL(net)}</dd>
              <p className="mt-0.5 text-[13px] text-muted">
                {count === 1 ? '1 venta' : `${count} ventas`}
              </p>
            </div>
            {byMethod.map(({ m, amount }) => (
              <div key={m} className="bg-surface p-4">
                <dt className="text-[13px] text-muted">{PAYMENT_METHOD_LABEL[m]}</dt>
                <dd className="money mt-1 text-[15px]">{formatHNL(amount)}</dd>
              </div>
            ))}
          </dl>

          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {ventas.map((v) => {
              const voided = v.status === 'VOIDED';
              const reversal = v.kind === 'REVERSAL';
              return (
                <li key={v.id}>
                  <Link
                    to={`/app/ventas/${v.id}`}
                    className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-surface-2/60 sm:grid-cols-[88px_1fr_auto] sm:px-5"
                  >
                    <span className="money text-[13px] text-muted sm:row-span-2 sm:pt-0.5">
                      {ticketNo(v.number)}
                      <span className="block">{formatTime(v.createdAt)}</span>
                    </span>
                    <span className="min-w-0 sm:col-start-2">
                      <span
                        className={cn(
                          'flex items-center gap-2 font-medium',
                          voided && 'text-muted line-through',
                        )}
                      >
                        <span className="truncate">
                          {reversal
                            ? 'Reverso de anulación'
                            : (v.cliente?.name ?? 'Cliente de mostrador')}
                        </span>
                        {voided && (
                          <span className="rounded-control bg-danger-soft px-1.5 py-0.5 text-[11px] font-medium text-danger no-underline">
                            Anulada
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {reversal
                          ? `Motivo: ${v.voidReason ?? 'sin motivo'}`
                          : v.items
                              .map((i) =>
                                i.quantity > 1 ? `${i.quantity} × ${i.description}` : i.description,
                              )
                              .join(', ')}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'money text-right sm:col-start-3 sm:row-span-2',
                        reversal && 'text-danger',
                        voided && 'text-muted line-through',
                      )}
                    >
                      {formatHNL(v.total)}
                      <span className="block font-sans text-[12px] text-muted no-underline">
                        {reversal
                          ? 'Devolución'
                          : [...new Set(v.pagos.map((p) => PAYMENT_METHOD_LABEL[p.method]))].join(
                              ' + ',
                            )}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
