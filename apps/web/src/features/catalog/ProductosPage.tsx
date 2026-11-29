import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Package, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formatHNL } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Producto {
  id: string;
  name: string;
  sku: string | null;
  price: string;
  cost: string | null;
  stock: number;
  active: boolean;
}

const LOW_STOCK = 5;

const formSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(60),
  sku: z.string().trim().max(30),
  price: z.coerce
    .number({ invalid_type_error: 'Ingresa el precio' })
    .min(0, 'No puede ser negativo'),
  cost: z.union([z.literal(''), z.coerce.number().min(0, 'No puede ser negativo')]),
  stock: z.coerce
    .number({ invalid_type_error: 'Ingresa la cantidad' })
    .int()
    .min(0, 'No puede ser negativo'),
  active: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

export function ProductosPage() {
  const query = useQuery({
    queryKey: ['productos'],
    queryFn: () => api.get<{ productos: Producto[] }>('/productos').then((r) => r.productos),
  });
  const [editing, setEditing] = useState<Producto | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState<Producto | null>(null);

  const lowCount = query.data?.filter((p) => p.active && p.stock <= LOW_STOCK).length ?? 0;

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Productos"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus />
            Nuevo producto
          </Button>
        }
      />

      {lowCount > 0 && (
        <p className="mb-4 text-sm text-ink-2">
          {lowCount === 1 ? '1 producto con' : `${lowCount} productos con`} {LOW_STOCK} unidades o
          menos.
        </p>
      )}

      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data!.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Sin productos"
          body="Registra pomadas, aceites y lo que vendas en mostrador para cobrarlos en el punto de venta."
          action={<Button onClick={() => setEditing('new')}>Agregar producto</Button>}
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {query.data!.map((p) => {
            const low = p.stock <= LOW_STOCK;
            return (
              <li
                key={p.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:grid-cols-[1fr_110px_150px] sm:px-5"
              >
                <button onClick={() => setEditing(p)} className="min-w-0 text-left">
                  <span
                    className={cn(
                      'block truncate font-medium hover:underline',
                      !p.active && 'text-muted',
                    )}
                  >
                    {p.name}
                  </span>
                  <span className="block text-sm text-muted">
                    {p.sku ?? 'Sin código'}
                    {!p.active && ' · oculto'}
                  </span>
                </button>
                <span className="money text-right">{formatHNL(p.price)}</span>
                <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:justify-end">
                  <span
                    className={cn(
                      'money text-sm whitespace-nowrap',
                      low ? 'font-medium text-danger' : 'text-ink-2',
                    )}
                  >
                    {p.stock} en stock
                  </span>
                  <Button variant="outline" size="sm" onClick={() => setAdjusting(p)}>
                    Ajustar
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && (
          <ProductoForm
            producto={editing === 'new' ? null : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Dialog>
      <Dialog open={adjusting !== null} onOpenChange={(o) => !o && setAdjusting(null)}>
        {adjusting && <StockAdjust producto={adjusting} onDone={() => setAdjusting(null)} />}
      </Dialog>
    </div>
  );
}

function ProductoForm({ producto, onDone }: { producto: Producto | null; onDone: () => void }) {
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: producto
      ? {
          name: producto.name,
          sku: producto.sku ?? '',
          price: Number(producto.price),
          cost: producto.cost === null ? '' : Number(producto.cost),
          stock: producto.stock,
          active: producto.active,
        }
      : { name: '', sku: '', cost: '', stock: 0, active: true },
  });

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const body = { ...v, sku: v.sku || null, cost: v.cost === '' ? null : v.cost };
      return producto ? api.put(`/productos/${producto.id}`, body) : api.post('/productos', body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productos'] });
      toast.success(producto ? 'Producto actualizado' : 'Producto creado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent title={producto ? 'Editar producto' : 'Nuevo producto'}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <Field label="Nombre" htmlFor="name" error={errors.name?.message}>
            <Input autoFocus {...register('name')} />
          </Field>
          <Field label="Código" htmlFor="sku" hint="Opcional">
            <Input {...register('sku')} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Precio (L)" htmlFor="price" error={errors.price?.message}>
            <Input
              type="number"
              step="0.01"
              inputMode="decimal"
              className="money"
              {...register('price')}
            />
          </Field>
          <Field label="Costo (L)" htmlFor="cost" error={errors.cost?.message}>
            <Input
              type="number"
              step="0.01"
              inputMode="decimal"
              className="money"
              {...register('cost')}
            />
          </Field>
          <Field label="Stock" htmlFor="stock" error={errors.stock?.message}>
            <Input type="number" inputMode="numeric" className="money" {...register('stock')} />
          </Field>
        </div>
        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            {...register('active')}
          />
          Disponible para vender
        </label>
        <div className="mt-2 flex justify-end border-t border-line pt-5">
          <Button type="submit" loading={save.isPending}>
            {producto ? 'Guardar' : 'Crear producto'}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

function StockAdjust({ producto, onDone }: { producto: Producto; onDone: () => void }) {
  const qc = useQueryClient();
  const [qty, setQty] = useState(1);
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const delta = mode === 'in' ? qty : -qty;
  const result = producto.stock + delta;

  const adjust = useMutation({
    mutationFn: () => api.post(`/productos/${producto.id}/stock`, { delta }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['productos'] });
      toast.success('Stock actualizado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent title="Ajustar stock" description={producto.name}>
      <div className="grid grid-cols-2 gap-1 rounded-control bg-surface-2 p-1" role="radiogroup">
        {(
          [
            ['in', 'Entrada'],
            ['out', 'Salida o merma'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={cn(
              'h-9 rounded-[4px] text-sm transition-colors',
              mode === value ? 'bg-surface font-medium shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 flex items-center justify-center gap-4">
        <Button
          variant="outline"
          size="icon"
          aria-label="Menos"
          onClick={() => setQty((q) => Math.max(1, q - 1))}
        >
          <Minus />
        </Button>
        <input
          type="number"
          min={1}
          value={qty}
          onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
          aria-label="Cantidad"
          className="money h-12 w-24 rounded-control border border-line-strong bg-surface text-center text-2xl"
        />
        <Button variant="outline" size="icon" aria-label="Más" onClick={() => setQty((q) => q + 1)}>
          <Plus />
        </Button>
      </div>

      <p className="mt-5 text-center text-sm text-muted">
        <span className="money">{producto.stock}</span> →{' '}
        <span className={cn('money font-medium', result < 0 ? 'text-danger' : 'text-ink')}>
          {result}
        </span>{' '}
        unidades
      </p>

      <div className="mt-6 flex justify-end border-t border-line pt-5">
        <Button loading={adjust.isPending} disabled={result < 0} onClick={() => adjust.mutate()}>
          Aplicar ajuste
        </Button>
      </div>
    </DialogContent>
  );
}
