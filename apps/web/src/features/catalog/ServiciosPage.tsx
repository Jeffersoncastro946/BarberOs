import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Plus, Scissors } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formatHNL } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

export interface Servicio {
  id: string;
  name: string;
  description: string | null;
  durationMin: number;
  price: string;
  active: boolean;
}

const formSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(60),
  description: z.string().trim().max(200),
  durationMin: z.coerce
    .number({ invalid_type_error: 'Ingresa los minutos' })
    .int()
    .min(15, 'Mínimo 15 minutos')
    .max(480, 'Máximo 8 horas')
    .refine((n) => n % 5 === 0, 'Usa múltiplos de 5'),
  price: z.coerce
    .number({ invalid_type_error: 'Ingresa el precio' })
    .min(0, 'No puede ser negativo'),
  active: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

export function ServiciosPage() {
  const query = useQuery({
    queryKey: ['servicios'],
    queryFn: () => api.get<{ servicios: Servicio[] }>('/servicios').then((r) => r.servicios),
  });
  const [editing, setEditing] = useState<Servicio | 'new' | null>(null);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Servicios"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus />
            Nuevo servicio
          </Button>
        }
      />

      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data!.length === 0 ? (
        <EmptyState
          icon={Scissors}
          title="Aún no tienes servicios"
          body="Agrega lo que ofreces con su duración y precio. Así aparece en tu página de reservas."
          action={<Button onClick={() => setEditing('new')}>Agregar el primero</Button>}
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {query.data!.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => setEditing(s)}
                className="grid w-full grid-cols-[1fr_auto] items-center gap-4 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60 sm:grid-cols-[1fr_96px_110px] sm:px-5"
              >
                <span className="min-w-0">
                  <span
                    className={cn('flex items-center gap-2 font-medium', !s.active && 'text-muted')}
                  >
                    {s.name}
                    {!s.active && (
                      <span className="rounded-control bg-surface-2 px-1.5 py-0.5 text-xs font-normal text-muted">
                        Oculto
                      </span>
                    )}
                  </span>
                  {s.description && (
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {s.description}
                    </span>
                  )}
                  <span className="mt-0.5 flex items-center gap-1 text-sm text-muted sm:hidden">
                    <Clock className="size-3.5" strokeWidth={1.75} />
                    {s.durationMin} min
                  </span>
                </span>
                <span className="hidden items-center gap-1.5 text-sm text-ink-2 sm:flex">
                  <Clock className="size-3.5 text-muted" strokeWidth={1.75} />
                  {s.durationMin} min
                </span>
                <span className="money text-right">{formatHNL(s.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && (
          <ServicioForm
            servicio={editing === 'new' ? null : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

function ServicioForm({ servicio, onDone }: { servicio: Servicio | null; onDone: () => void }) {
  const qc = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: servicio
      ? {
          name: servicio.name,
          description: servicio.description ?? '',
          durationMin: servicio.durationMin,
          price: Number(servicio.price),
          active: servicio.active,
        }
      : { name: '', description: '', durationMin: 30, price: undefined, active: true },
  });

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const body = { ...v, description: v.description || null };
      return servicio ? api.put(`/servicios/${servicio.id}`, body) : api.post('/servicios', body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['servicios'] });
      toast.success(servicio ? 'Servicio actualizado' : 'Servicio creado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/servicios/${servicio!.id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['servicios'] });
      toast.success('Servicio eliminado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent title={servicio ? 'Editar servicio' : 'Nuevo servicio'}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="grid gap-5">
        <Field label="Nombre" htmlFor="name" error={errors.name?.message}>
          <Input autoFocus {...register('name')} />
        </Field>
        <Field
          label="Descripción"
          htmlFor="description"
          hint="Opcional. Se ve en tu página pública."
        >
          <Textarea rows={2} {...register('description')} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Duración (min)" htmlFor="durationMin" error={errors.durationMin?.message}>
            <Input
              type="number"
              inputMode="numeric"
              step={5}
              min={15}
              {...register('durationMin')}
            />
          </Field>
          <Field label="Precio (L)" htmlFor="price" error={errors.price?.message}>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              min={0}
              className="money"
              {...register('price')}
            />
          </Field>
        </div>
        <label className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            {...register('active')}
          />
          Visible para reservar
        </label>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
          {servicio ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-danger">¿Eliminar?</span>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={remove.isPending}
                  onClick={() => remove.mutate()}
                >
                  Sí, eliminar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  No
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-danger"
                onClick={() => setConfirmDelete(true)}
              >
                Eliminar
              </Button>
            )
          ) : (
            <span />
          )}
          <Button type="submit" loading={save.isPending}>
            {servicio ? 'Guardar' : 'Crear servicio'}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
