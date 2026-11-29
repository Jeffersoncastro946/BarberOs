import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import {
  GASTO_CATEGORIES,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  formatDate,
  formatHNL,
  gastoSchema,
  type GastoInput,
  type PaymentMethod,
} from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { MonthNav } from '@/components/DateNav';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useCajaActual } from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';
import { monthEnd, monthStart, todayYmd } from '@/lib/dates';

interface Gasto {
  id: string;
  category: string;
  description: string;
  amount: string;
  method: PaymentMethod;
  spentAt: string;
  cajaId: string | null;
}

export function GastosPage() {
  const [month, setMonth] = useState(() => monthStart(todayYmd()));
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const from = monthStart(month);
  const to = monthEnd(month);

  const query = useQuery({
    queryKey: ['gastos', from],
    queryFn: () =>
      api.get<{ gastos: Gasto[] }>(`/gastos?from=${from}&to=${to}`).then((r) => r.gastos),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/gastos/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['gastos'] });
      qc.invalidateQueries({ queryKey: ['caja'] });
      qc.invalidateQueries({ queryKey: ['reportes'] });
      toast.success('Gasto eliminado');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const gastos = query.data ?? [];
  const total = gastos.reduce((a, g) => a + Number(g.amount), 0);
  const byCategory = Object.entries(
    gastos.reduce<Record<string, number>>((acc, g) => {
      acc[g.category] = (acc[g.category] ?? 0) + Number(g.amount);
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Gastos"
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Registrar gasto
          </Button>
        }
      />
      <div className="mb-6">
        <MonthNav value={month} onChange={setMonth} />
      </div>

      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : gastos.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Sin gastos este mes"
          body="Registra alquiler, insumos, limpieza y lo demás para ver la utilidad real del negocio."
          action={<Button onClick={() => setAdding(true)}>Registrar gasto</Button>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_260px] lg:items-start">
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {gastos.map((g) => (
              <li
                key={g.id}
                className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{g.description}</p>
                  <p className="text-[13px] text-muted">
                    {formatDate(g.spentAt)} · {g.category} · {PAYMENT_METHOD_LABEL[g.method]}
                  </p>
                </div>
                <span className="money text-right">{formatHNL(g.amount)}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Eliminar ${g.description}`}
                  loading={remove.isPending && remove.variables === g.id}
                  onClick={() => remove.mutate(g.id)}
                >
                  {!(remove.isPending && remove.variables === g.id) && <Trash2 />}
                </Button>
              </li>
            ))}
          </ul>

          <aside className="rounded-panel border border-line bg-surface p-5">
            <p className="text-[13px] text-muted">Total del mes</p>
            <p className="money mt-1 text-2xl font-semibold tracking-tight">{formatHNL(total)}</p>
            <ul className="mt-5 grid gap-3">
              {byCategory.map(([cat, amount]) => (
                <li key={cat}>
                  <div className="flex justify-between text-sm">
                    <span>{cat}</span>
                    <span className="money">{formatHNL(amount)}</span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full bg-ink-2"
                      style={{ width: `${(amount / total) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && <NewGasto onDone={() => setAdding(false)} />}
      </Dialog>
    </div>
  );
}

function NewGasto({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const caja = useCajaActual();
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<GastoInput>({
    resolver: zodResolver(gastoSchema),
    defaultValues: { category: 'Insumos', method: 'CASH', spentAt: todayYmd(), description: '' },
  });
  const cashWithoutCaja = watch('method') === 'CASH' && caja.isSuccess && caja.data === null;

  const save = useMutation({
    mutationFn: (v: GastoInput) => api.post('/gastos', gastoSchema.parse(v)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['gastos'] });
      qc.invalidateQueries({ queryKey: ['caja'] });
      qc.invalidateQueries({ queryKey: ['reportes'] });
      toast.success('Gasto registrado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent title="Registrar gasto">
      <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="grid gap-5">
        <Field label="Descripción" htmlFor="g-desc" error={errors.description?.message}>
          <Input
            autoFocus
            maxLength={120}
            placeholder="Navajas desechables"
            {...register('description')}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Categoría" htmlFor="g-cat">
            <Select {...register('category')}>
              {GASTO_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Monto (L)" htmlFor="g-amount" error={errors.amount?.message}>
            <Input inputMode="decimal" className="money" {...register('amount')} />
          </Field>
          <Field label="Pagado con" htmlFor="g-method">
            <Select {...register('method')}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha" htmlFor="g-date" error={errors.spentAt?.message}>
            <Input type="date" max={todayYmd()} {...register('spentAt')} />
          </Field>
        </div>
        {cashWithoutCaja && (
          <p className="rounded-control bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
            Un gasto en efectivo sale de la caja, y la caja está cerrada. Ábrela primero o elige
            otra forma de pago.
          </p>
        )}
        <div className="flex justify-end border-t border-line pt-5">
          <Button type="submit" disabled={cashWithoutCaja} loading={save.isPending}>
            Registrar gasto
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
