import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Contact, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  clienteSchema,
  formatDate,
  formatHNL,
  formatTime,
  type CitaStatus,
  type ClienteInput,
} from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { StatusBadge } from '@/features/agenda/CitaDialogs';
import { ticketNo } from '@/features/pos/TicketPage';
import { api, errorMessage } from '@/lib/api';

interface ClienteRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  createdAt: string;
}

interface ClienteDetail {
  cliente: ClienteRow & { notes: string | null };
  citas: {
    id: string;
    startsAt: string;
    status: CitaStatus;
    serviceNameApplied: string;
    priceApplied: string;
    barber: { displayName: string | null; usuario: { name: string } };
  }[];
  ventas: {
    id: string;
    number: number;
    createdAt: string;
    total: string;
    status: 'PAID' | 'VOIDED';
  }[];
  stats: { visits: number; spent: string; noShows: number };
}

export function ClientesPage() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState<string | 'new' | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const query = useQuery({
    queryKey: ['clientes', 'list', term],
    queryFn: () =>
      api
        .get<{ clientes: ClienteRow[] }>(`/clientes?q=${encodeURIComponent(term)}`)
        .then((r) => r.clientes),
    placeholderData: (prev) => prev,
  });

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Clientes"
        actions={
          <Button onClick={() => setOpen('new')}>
            <Plus />
            Nuevo cliente
          </Button>
        }
      />
      <div className="relative mb-5 max-w-md">
        <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre, teléfono o correo"
          aria-label="Buscar clientes"
          className="pl-9"
        />
      </div>

      {query.isLoading ? (
        <ListSkeleton />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data!.length === 0 ? (
        term ? (
          <p className="rounded-panel border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
            Nadie coincide con «{term}».
          </p>
        ) : (
          <EmptyState
            icon={Contact}
            title="Todavía no hay clientes"
            body="Se registran solos cuando reservan en línea o les agendas una cita. También puedes agregarlos aquí."
          />
        )
      ) : (
        <>
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {query.data!.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => setOpen(c.id)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-4 px-4 py-3 text-left hover:bg-surface-2/60 sm:grid-cols-[1fr_160px_200px] sm:px-5"
                >
                  <span className="truncate font-medium">{c.name}</span>
                  <span className="money text-sm text-ink-2">{c.phone ?? ''}</span>
                  <span className="hidden truncate text-sm text-muted sm:block">
                    {c.email ?? ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {query.data!.length === 50 && (
            <p className="mt-3 text-[13px] text-muted">
              Mostrando los primeros 50. Usa la búsqueda para encontrar a alguien.
            </p>
          )}
        </>
      )}

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        {open === 'new' && <ClienteForm cliente={null} onDone={() => setOpen(null)} />}
        {open && open !== 'new' && <ClienteSheet id={open} onClose={() => setOpen(null)} />}
      </Dialog>
    </div>
  );
}

function ClienteSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const query = useQuery({
    queryKey: ['clientes', 'detail', id],
    queryFn: () => api.get<ClienteDetail>(`/clientes/${id}`),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/clientes/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clientes'] });
      toast.success('Cliente eliminado');
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (!query.data) {
    return (
      <DialogContent title="Cliente">
        {query.isError ? (
          <p className="text-danger">{errorMessage(query.error)}</p>
        ) : (
          <div className="h-64 animate-pulse rounded-panel bg-surface-2" />
        )}
      </DialogContent>
    );
  }
  const { cliente, citas, ventas, stats } = query.data;
  if (editing) return <ClienteForm cliente={cliente} onDone={() => setEditing(false)} />;

  return (
    <DialogContent
      title={cliente.name}
      description={`Cliente desde ${formatDate(cliente.createdAt)}`}
      className="sm:max-w-xl"
    >
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
        {cliente.phone && (
          <a href={`tel:${cliente.phone.replace(/\s/g, '')}`} className="money hover:underline">
            {cliente.phone}
          </a>
        )}
        {cliente.email && (
          <a href={`mailto:${cliente.email}`} className="hover:underline">
            {cliente.email}
          </a>
        )}
      </div>
      {cliente.notes && (
        <p className="mt-3 rounded-control bg-surface-2 px-3 py-2 text-sm">{cliente.notes}</p>
      )}

      <dl className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-panel border border-line bg-line text-center">
        {[
          ['Visitas pagadas', String(stats.visits)],
          ['Total gastado', formatHNL(stats.spent)],
          ['Inasistencias', String(stats.noShows)],
        ].map(([k, v]) => (
          <div key={k} className="bg-surface px-2 py-3">
            <dd className="money text-[15px] font-medium">{v}</dd>
            <dt className="text-[12px] text-muted">{k}</dt>
          </div>
        ))}
      </dl>

      <h3 className="mt-6 mb-2 text-sm font-medium">Citas</h3>
      {citas.length === 0 ? (
        <p className="text-sm text-muted">Sin citas.</p>
      ) : (
        <ul className="divide-y divide-line rounded-panel border border-line">
          {citas.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{c.serviceNameApplied}</span>
                <span className="text-[12px] text-muted">
                  {formatDate(c.startsAt)} {formatTime(c.startsAt)} ·{' '}
                  {c.barber.displayName ?? c.barber.usuario.name}
                </span>
              </span>
              <StatusBadge status={c.status} />
            </li>
          ))}
        </ul>
      )}

      {ventas.length > 0 && (
        <>
          <h3 className="mt-6 mb-2 text-sm font-medium">Compras</h3>
          <ul className="divide-y divide-line rounded-panel border border-line">
            {ventas.map((v) => (
              <li key={v.id}>
                <Link
                  to={`/app/ventas/${v.id}`}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-surface-2/60"
                >
                  <span>
                    <span className="money">{ticketNo(v.number)}</span>
                    <span className="ml-2 text-muted">{formatDate(v.createdAt)}</span>
                  </span>
                  <span
                    className={v.status === 'VOIDED' ? 'money text-muted line-through' : 'money'}
                  >
                    {formatHNL(v.total)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 flex justify-between border-t border-line pt-5">
        <Button
          variant={confirmDelete ? 'danger' : 'ghost'}
          className={confirmDelete ? undefined : 'text-danger hover:text-danger'}
          loading={remove.isPending}
          onClick={() => (confirmDelete ? remove.mutate() : setConfirmDelete(true))}
        >
          {confirmDelete ? 'Sí, eliminar cliente' : 'Eliminar'}
        </Button>
        <Button variant="outline" onClick={() => setEditing(true)}>
          Editar datos
        </Button>
      </div>
    </DialogContent>
  );
}

function ClienteForm({
  cliente,
  onDone,
}: {
  cliente: (ClienteRow & { notes: string | null }) | null;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ClienteInput>({
    resolver: zodResolver(clienteSchema),
    defaultValues: {
      name: cliente?.name ?? '',
      phone: cliente?.phone ?? '',
      email: cliente?.email ?? '',
      notes: cliente?.notes ?? '',
    },
  });

  const save = useMutation({
    mutationFn: (v: ClienteInput) => {
      const body = clienteSchema.parse(v);
      return cliente ? api.put(`/clientes/${cliente.id}`, body) : api.post('/clientes', body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clientes'] });
      toast.success(cliente ? 'Cliente actualizado' : 'Cliente registrado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent title={cliente ? 'Editar cliente' : 'Nuevo cliente'}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="grid gap-5">
        <Field label="Nombre" htmlFor="c-name" error={errors.name?.message}>
          <Input autoFocus {...register('name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono" htmlFor="c-phone" error={errors.phone?.message}>
            <Input inputMode="tel" {...register('phone')} />
          </Field>
          <Field
            label="Correo"
            htmlFor="c-email"
            error={errors.email?.message}
            hint="Para avisos de citas"
          >
            <Input type="email" {...register('email')} />
          </Field>
        </div>
        <Field
          label="Notas"
          htmlFor="c-notes"
          hint="Preferencias, alergias, cómo le gusta el corte"
        >
          <Textarea maxLength={500} {...register('notes')} />
        </Field>
        <div className="flex justify-end border-t border-line pt-5">
          <Button type="submit" loading={save.isPending}>
            {cliente ? 'Guardar' : 'Registrar cliente'}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}
