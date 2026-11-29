import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { toast } from 'sonner';
import {
  PAYMENT_METHOD_LABEL,
  formatDate,
  formatHNL,
  formatTime,
  type PaymentMethod,
} from '@barberos/shared';
import { ErrorPanel } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/input';
import { memberName } from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

type Person = { displayName: string | null; usuario: { name: string } };

interface VentaDetail {
  id: string;
  number: number;
  kind: 'SALE' | 'REVERSAL';
  status: 'PAID' | 'VOIDED';
  createdAt: string;
  subtotal: string;
  discount: string;
  tip: string;
  total: string;
  notes: string | null;
  voidReason: string | null;
  cashierName: string | null;
  barberia: { name: string; address: string | null; phone: string | null };
  cliente: { name: string; phone: string | null } | null;
  items: {
    id: string;
    description: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
    barber: Person | null;
  }[];
  pagos: { id: string; method: PaymentMethod; amount: string; reference: string | null }[];
  reversal: { id: string; number: number; createdAt: string; voidReason: string | null } | null;
  reversalOf: { id: string; number: number } | null;
}

export const ticketNo = (n: number) => `#${String(n).padStart(6, '0')}`;

export function TicketPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fresh = (useLocation().state as { fresh?: boolean } | null)?.fresh;
  const [voiding, setVoiding] = useState(false);

  const query = useQuery({
    queryKey: ['ventas', 'detail', id],
    queryFn: () => api.get<{ venta: VentaDetail }>(`/ventas/${id}`).then((r) => r.venta),
  });

  if (query.isLoading) {
    return (
      <div
        className="mx-auto h-[520px] max-w-sm animate-pulse rounded-panel bg-surface-2"
        aria-busy
      />
    );
  }
  if (query.isError) {
    return <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  }
  const v = query.data!;
  const voidable = v.kind === 'SALE' && v.status === 'PAID';

  return (
    <div className="mx-auto max-w-sm">
      <div className="mb-5 flex items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft />
          Volver
        </Button>
        <div className="flex gap-2">
          {voidable && (
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:text-danger"
              onClick={() => setVoiding(true)}
            >
              Anular
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer />
            Imprimir
          </Button>
        </div>
      </div>

      {fresh && v.status === 'PAID' && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-panel border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok print:hidden">
          <span className="font-medium">Venta cobrada</span>
          <Link to="/app/pos" className="font-medium underline underline-offset-2">
            Nuevo cobro
          </Link>
        </div>
      )}

      <article className="ticket relative overflow-hidden rounded-panel border border-line bg-surface px-6 py-7 text-sm print:rounded-none print:border-0 print:px-0 print:py-0 print:text-black">
        {v.status === 'VOIDED' && (
          <span className="absolute top-6 right-[-40px] rotate-45 bg-danger px-12 py-1 text-[11px] font-semibold tracking-wider text-white print:bg-black">
            ANULADA
          </span>
        )}
        <header className="text-center">
          <p className="text-base font-semibold tracking-tight">{v.barberia.name}</p>
          {v.barberia.address && (
            <p className="text-[13px] text-muted print:text-black">{v.barberia.address}</p>
          )}
          {v.barberia.phone && (
            <p className="money text-[13px] text-muted print:text-black">{v.barberia.phone}</p>
          )}
        </header>

        <dl className="money mt-5 grid grid-cols-2 gap-y-0.5 border-y border-dashed border-line-strong py-3 text-[13px]">
          <dt className="text-muted print:text-black">
            {v.kind === 'REVERSAL' ? 'Reverso' : 'Ticket'}
          </dt>
          <dd className="text-right font-medium">{ticketNo(v.number)}</dd>
          <dt className="text-muted print:text-black">Fecha</dt>
          <dd className="text-right whitespace-nowrap">
            {formatDate(v.createdAt)} {formatTime(v.createdAt)}
          </dd>
          {v.cashierName && (
            <>
              <dt className="text-muted print:text-black">Atendió caja</dt>
              <dd className="truncate text-right font-sans">{v.cashierName}</dd>
            </>
          )}
          <dt className="text-muted print:text-black">Cliente</dt>
          <dd className="truncate text-right font-sans">{v.cliente?.name ?? 'Mostrador'}</dd>
        </dl>

        {v.reversalOf && (
          <p className="mt-3 text-[13px]">
            Anula el ticket{' '}
            <Link
              to={`/app/ventas/${v.reversalOf.id}`}
              className="money font-medium underline underline-offset-2"
            >
              {ticketNo(v.reversalOf.number)}
            </Link>
            {v.voidReason ? `. Motivo: ${v.voidReason}` : ''}
          </p>
        )}

        <ul className="mt-3 grid gap-2.5">
          {v.items.map((it) => (
            <li key={it.id}>
              <div className="flex justify-between gap-3">
                <span className="min-w-0">
                  {it.quantity > 1 && <span className="money">{it.quantity} × </span>}
                  {it.description}
                </span>
                <span className="money shrink-0">{formatHNL(it.lineTotal)}</span>
              </div>
              {it.barber && (
                <p className="text-[12px] text-muted print:text-black">{memberName(it.barber)}</p>
              )}
            </li>
          ))}
        </ul>

        <dl className="money mt-4 grid gap-0.5 border-t border-dashed border-line-strong pt-3">
          <Line label="Subtotal" value={v.subtotal} />
          {Number(v.discount) !== 0 && <Line label="Descuento" value={v.discount} negate />}
          {Number(v.tip) !== 0 && <Line label="Propina" value={v.tip} />}
          <div className="mt-1 flex justify-between text-base font-semibold">
            <dt className="font-sans">Total</dt>
            <dd>{formatHNL(v.total)}</dd>
          </div>
        </dl>

        <dl className="money mt-3 grid gap-0.5 border-t border-dashed border-line-strong pt-3 text-[13px]">
          {v.pagos.map((p) => (
            <div key={p.id} className="flex justify-between">
              <dt className="font-sans text-muted print:text-black">
                {PAYMENT_METHOD_LABEL[p.method]}
                {p.reference ? ` · ${p.reference}` : ''}
              </dt>
              <dd>{formatHNL(p.amount)}</dd>
            </div>
          ))}
        </dl>

        {v.reversal && (
          <p
            className={cn(
              'mt-4 rounded-control bg-danger-soft px-3 py-2 text-[13px] text-danger print:bg-transparent print:px-0 print:text-black',
            )}
          >
            Anulada el {formatDate(v.reversal.createdAt)} con el reverso{' '}
            <Link
              to={`/app/ventas/${v.reversal.id}`}
              className="money font-medium underline underline-offset-2"
            >
              {ticketNo(v.reversal.number)}
            </Link>
            {v.reversal.voidReason ? `. Motivo: ${v.reversal.voidReason}` : ''}
          </p>
        )}

        <p className="mt-6 text-center text-[13px] text-muted print:text-black">
          Gracias por su visita
        </p>
      </article>

      <Dialog open={voiding} onOpenChange={setVoiding}>
        {voiding && <VoidSale venta={v} onDone={() => setVoiding(false)} />}
      </Dialog>
    </div>
  );
}

function Line({ label, value, negate }: { label: string; value: string; negate?: boolean }) {
  return (
    <div className="flex justify-between">
      <dt className="font-sans text-muted print:text-black">{label}</dt>
      <dd>{negate ? `- ${formatHNL(value)}` : formatHNL(value)}</dd>
    </div>
  );
}

function VoidSale({ venta, onDone }: { venta: VentaDetail; onDone: () => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const cash = venta.pagos
    .filter((p) => p.method === 'CASH')
    .reduce((a, p) => a + Number(p.amount), 0);

  const voidIt = useMutation({
    mutationFn: () => api.post(`/ventas/${venta.id}/void`, { reason }),
    onSuccess: () => {
      for (const key of ['ventas', 'caja', 'agenda', 'productos', 'comisiones', 'reportes']) {
        qc.invalidateQueries({ queryKey: [key] });
      }
      toast.success(`Venta ${ticketNo(venta.number)} anulada`);
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const invalid = reason.trim().length < 3;
  return (
    <DialogContent
      title={`Anular venta ${ticketNo(venta.number)}`}
      description={`Total ${formatHNL(venta.total)}`}
    >
      <ul className="grid gap-1.5 text-sm text-ink-2">
        {cash > 0 && <li>Sale {formatHNL(cash)} de la caja abierta.</li>}
        <li>Se anulan las comisiones de esta venta.</li>
        <li>Los productos vuelven al inventario.</li>
        <li>Si venía de una cita, la cita vuelve a quedar por cobrar.</li>
      </ul>
      <Field
        label="Motivo"
        htmlFor="void-reason"
        error={tried && invalid ? 'Explica el motivo' : undefined}
        className="mt-5"
      >
        <Textarea
          autoFocus
          value={reason}
          maxLength={200}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <div className="mt-6 flex justify-end border-t border-line pt-5">
        <Button
          variant="danger"
          loading={voidIt.isPending}
          onClick={() => {
            setTried(true);
            if (!invalid) voidIt.mutate();
          }}
        >
          Anular venta
        </Button>
      </div>
    </DialogContent>
  );
}
