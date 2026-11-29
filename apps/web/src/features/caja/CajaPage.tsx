import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { formatDate, formatHNL, formatTime } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { round2, toAmount, useCajaActual, type CajaSummary } from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

interface CajaHistorial {
  id: string;
  openedAt: string;
  closedAt: string;
  openingAmount: string;
  expectedAmount: string;
  countedAmount: string;
  difference: string;
}

const SOURCE_LABEL: Record<CajaSummary['movimientos'][number]['source'], string> = {
  SALE: 'Venta',
  VOID: 'Anulación',
  EXPENSE: 'Gasto',
  MANUAL: 'Manual',
};

function invalidateCaja(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ['caja'] });
}

export function CajaPage() {
  const caja = useCajaActual();
  const [dialog, setDialog] = useState<'movement' | 'close' | null>(null);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Caja"
        actions={
          caja.data && (
            <>
              <Button variant="outline" onClick={() => setDialog('movement')}>
                Movimiento
              </Button>
              <Button variant="secondary" onClick={() => setDialog('close')}>
                Cerrar caja
              </Button>
            </>
          )
        }
      />

      {caja.isLoading ? (
        <ListSkeleton rows={3} />
      ) : caja.isError ? (
        <ErrorPanel message={errorMessage(caja.error)} onRetry={() => caja.refetch()} />
      ) : caja.data ? (
        <OpenCaja caja={caja.data} />
      ) : (
        <OpenForm />
      )}

      <History />

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog === 'movement' && <Movement onDone={() => setDialog(null)} />}
        {dialog === 'close' && caja.data && (
          <CloseCaja caja={caja.data} onDone={() => setDialog(null)} />
        )}
      </Dialog>
    </div>
  );
}

function OpenForm() {
  const qc = useQueryClient();
  const [amount, setAmount] = useState('');
  const open = useMutation({
    mutationFn: () => api.post('/caja/open', { openingAmount: toAmount(amount) }),
    onSuccess: () => {
      invalidateCaja(qc);
      toast.success('Caja abierta');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <section className="rounded-panel border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-medium">La caja está cerrada</h2>
      <p className="mt-1 max-w-[56ch] text-sm text-muted">
        Ábrela con el efectivo que hay en la gaveta. Mientras esté abierta, cada cobro y gasto en
        efectivo se suma o se resta aquí, y al cerrar comparas lo esperado con lo que cuentes.
      </p>
      <form
        className="mt-5 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          open.mutate();
        }}
      >
        <Field label="Fondo inicial (L)" htmlFor="fondo" className="w-48">
          <Input
            autoFocus
            inputMode="decimal"
            placeholder="0.00"
            className="money text-right"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </Field>
        <Button type="submit" loading={open.isPending}>
          Abrir caja
        </Button>
      </form>
    </section>
  );
}

function OpenCaja({ caja }: { caja: CajaSummary }) {
  const figures = [
    ['Fondo inicial', caja.openingAmount],
    ['Entradas', caja.totals.income],
    ['Salidas', caja.totals.expense],
  ] as const;

  return (
    <section>
      <p className="mb-4 text-sm text-muted">
        Abierta por {caja.openedByName ?? 'el equipo'} el {formatDate(caja.openedAt)} a las{' '}
        {formatTime(caja.openedAt)}
      </p>
      <dl className="grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="bg-surface p-5">
          <dt className="text-[13px] text-muted">Debe haber en caja</dt>
          <dd className="money mt-1 text-3xl font-semibold tracking-tight">
            {formatHNL(caja.totals.expected)}
          </dd>
        </div>
        {figures.map(([label, value]) => (
          <div key={label} className="bg-surface p-5">
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className="money mt-1 text-lg">{formatHNL(value)}</dd>
          </div>
        ))}
      </dl>

      <h2 className="mt-8 mb-3 font-medium">Movimientos de efectivo</h2>
      {caja.movimientos.length === 0 ? (
        <p className="rounded-panel border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
          Todavía no hay movimientos. Los cobros en efectivo aparecerán aquí.
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {caja.movimientos.map((m) => (
            <li
              key={m.id}
              className="grid grid-cols-[64px_1fr_auto] items-center gap-3 px-4 py-3 sm:px-5"
            >
              <span className="money text-[13px] text-muted">{formatTime(m.createdAt)}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm">{m.description}</span>
                <span className="text-[12px] text-muted">{SOURCE_LABEL[m.source]}</span>
              </span>
              <span
                className={cn(
                  'money text-right',
                  m.type === 'EXPENSE' ? 'text-danger' : 'text-ink',
                )}
              >
                {m.type === 'EXPENSE' ? '- ' : '+ '}
                {formatHNL(m.amount)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Movement({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [type, setType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [tried, setTried] = useState(false);
  const errors = {
    amount: toAmount(amount) <= 0 ? 'Ingresa un monto' : undefined,
    description: description.trim().length < 3 ? 'Describe el movimiento' : undefined,
  };

  const save = useMutation({
    mutationFn: () => api.post('/caja/movements', { type, amount: toAmount(amount), description }),
    onSuccess: () => {
      invalidateCaja(qc);
      toast.success('Movimiento registrado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent
      title="Movimiento de efectivo"
      description="Para retiros, cambio o efectivo que entra sin ser venta. Los gastos regístralos en Gastos."
    >
      <form
        className="grid gap-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!errors.amount && !errors.description) save.mutate();
        }}
      >
        <Segmented
          label="Tipo"
          value={type}
          onChange={setType}
          options={
            [
              ['EXPENSE', 'Sale dinero'],
              ['INCOME', 'Entra dinero'],
            ] as const
          }
        />
        <Field label="Monto (L)" htmlFor="mov-amount" error={tried ? errors.amount : undefined}>
          <Input
            autoFocus
            inputMode="decimal"
            className="money"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </Field>
        <Field
          label="Descripción"
          htmlFor="mov-desc"
          error={tried ? errors.description : undefined}
        >
          <Input
            maxLength={120}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Retiro para depósito"
          />
        </Field>
        <div className="flex justify-end border-t border-line pt-5">
          <Button type="submit" loading={save.isPending}>
            Registrar
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

function CloseCaja({ caja, onDone }: { caja: CajaSummary; onDone: () => void }) {
  const qc = useQueryClient();
  const [counted, setCounted] = useState('');
  const [notes, setNotes] = useState('');
  const expected = Number(caja.totals.expected);
  const diff = counted === '' ? null : round2(toAmount(counted) - expected);

  const close = useMutation({
    mutationFn: () => api.post('/caja/close', { countedAmount: toAmount(counted), notes }),
    onSuccess: () => {
      invalidateCaja(qc);
      toast.success('Caja cerrada');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent
      title="Cerrar caja"
      description="Cuenta el efectivo de la gaveta y escribe el total."
    >
      <div className="grid gap-5">
        <div className="flex items-baseline justify-between rounded-control bg-surface-2 px-4 py-3">
          <span className="text-sm text-muted">Debe haber</span>
          <span className="money text-lg font-medium">{formatHNL(expected)}</span>
        </div>
        <Field label="Efectivo contado (L)" htmlFor="contado">
          <Input
            autoFocus
            inputMode="decimal"
            className="money text-right text-lg"
            value={counted}
            onChange={(e) => setCounted(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </Field>
        {diff !== null && (
          <p className={cn('text-sm', diff === 0 ? 'text-ok' : 'text-danger')}>
            {diff === 0
              ? 'La caja cuadra.'
              : diff > 0
                ? `Sobran ${formatHNL(diff)}.`
                : `Faltan ${formatHNL(-diff)}.`}
          </p>
        )}
        <Field label="Notas del cierre" htmlFor="cierre-notas" hint="Opcional">
          <Textarea maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex justify-end border-t border-line pt-5">
          <Button
            variant="secondary"
            disabled={counted === ''}
            loading={close.isPending}
            onClick={() => close.mutate()}
          >
            Cerrar caja
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

function History() {
  const query = useQuery({
    queryKey: ['caja', 'history'],
    queryFn: () => api.get<{ cajas: CajaHistorial[] }>('/caja/history').then((r) => r.cajas),
  });
  if (!query.data || query.data.length === 0) return null;

  return (
    <section className="mt-10">
      <h2 className="mb-3 font-medium">Cierres anteriores</h2>
      <div className="overflow-x-auto rounded-panel border border-line bg-surface">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-line text-left text-[13px] text-muted">
            <tr>
              <th className="px-4 py-2.5 font-normal">Cierre</th>
              <th className="px-4 py-2.5 text-right font-normal">Fondo</th>
              <th className="px-4 py-2.5 text-right font-normal">Esperado</th>
              <th className="px-4 py-2.5 text-right font-normal">Contado</th>
              <th className="px-4 py-2.5 text-right font-normal">Diferencia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {query.data.map((c) => {
              const d = Number(c.difference);
              return (
                <tr key={c.id}>
                  <td className="px-4 py-2.5">
                    {formatDate(c.closedAt)}{' '}
                    <span className="text-muted">{formatTime(c.closedAt)}</span>
                  </td>
                  <td className="money px-4 py-2.5 text-right">{formatHNL(c.openingAmount)}</td>
                  <td className="money px-4 py-2.5 text-right">{formatHNL(c.expectedAmount)}</td>
                  <td className="money px-4 py-2.5 text-right">{formatHNL(c.countedAmount)}</td>
                  <td
                    className={cn(
                      'money px-4 py-2.5 text-right',
                      d === 0 ? 'text-muted' : 'text-danger',
                    )}
                  >
                    {d > 0 ? '+ ' : d < 0 ? '- ' : ''}
                    {formatHNL(Math.abs(d))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
