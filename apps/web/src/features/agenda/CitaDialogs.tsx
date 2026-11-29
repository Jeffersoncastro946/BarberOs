import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { toast } from 'sonner';
import {
  CITA_STATUS_LABEL,
  formatHNL,
  formatMinutes,
  formatTime,
  type Slot,
} from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { SlotGrid } from '@/features/public/SlotPicker';
import { ClientePicker, type ClienteChoice } from '@/features/ops/ClientePicker';
import { useServicios, type AgendaDay, type Cita } from '@/features/ops/api';
import { ApiRequestError, api, errorMessage } from '@/lib/api';
import { addDaysYmd, longDay, minutesOf, todayYmd, ymdOf } from '@/lib/dates';
import { cn } from '@/lib/utils';

type Barbers = AgendaDay['barbers'];

function useStaffSlots(servicioId: string, barberId: string, date: string, excludeCitaId?: string) {
  return useQuery({
    queryKey: ['agenda-slots', servicioId, barberId, date, excludeCitaId ?? null],
    queryFn: () => {
      const q = new URLSearchParams({ servicioId, barberId, date });
      if (excludeCitaId) q.set('excludeCitaId', excludeCitaId);
      return api.get<{ slots: Slot[] }>(`/agenda/availability?${q}`).then((r) => r.slots);
    },
    enabled: !!servicioId && !!barberId && !!date,
  });
}

function slotTakenToast(err: unknown, refetch: () => void) {
  if (err instanceof ApiRequestError && err.code === 'SLOT_TAKEN') {
    toast.error('Ese horario se acaba de ocupar. Elige otro.');
    refetch();
  } else {
    toast.error(errorMessage(err));
  }
}

// ---------------- Nueva cita ----------------

export function NewCita({
  date: initialDate,
  barbers,
  preset,
  onDone,
}: {
  date: string;
  barbers: Barbers;
  preset: { barberId?: string; minute?: number };
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const servicios = useServicios();
  const active = servicios.data?.filter((s) => s.active) ?? [];
  const firstId = active[0]?.id;

  const [servicioId, setServicioId] = useState('');
  const [barberId, setBarberId] = useState(preset.barberId ?? barbers[0]?.id ?? '');
  const [date, setDate] = useState(initialDate < todayYmd() ? todayYmd() : initialDate);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [cliente, setCliente] = useState<ClienteChoice>(null);
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!servicioId && firstId) setServicioId(firstId);
  }, [servicioId, firstId]);

  const slots = useStaffSlots(servicioId, barberId, date);

  // A click on an empty spot of the grid preselects that time when it is free.
  useEffect(() => {
    if (preset.minute === undefined || date !== initialDate || !slots.data) return;
    const match = slots.data.find((s) => minutesOf(s.startsAt) === preset.minute);
    if (match) setStartsAt(match.startsAt);
  }, [slots.data, preset.minute, date, initialDate]);

  const clienteError =
    cliente === null
      ? 'Elige o registra un cliente'
      : cliente.kind === 'new' && cliente.name.trim().length < 2
        ? 'Escribe el nombre del cliente'
        : cliente.kind === 'new' && !/^[0-9+\-\s]{8,20}$/.test(cliente.phone.trim())
          ? 'Escribe un teléfono válido'
          : null;

  const create = useMutation({
    mutationFn: () =>
      api.post('/agenda', {
        servicioId,
        barberId,
        startsAt,
        clienteId: cliente?.kind === 'existing' ? cliente.cliente.id : null,
        cliente:
          cliente?.kind === 'new'
            ? { name: cliente.name.trim(), phone: cliente.phone.trim() }
            : null,
        notes,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agenda'] });
      qc.invalidateQueries({ queryKey: ['agenda-slots'] });
      toast.success('Cita agendada');
      onDone();
    },
    onError: (err) => slotTakenToast(err, () => slots.refetch()),
  });

  const submit = () => {
    setTried(true);
    if (!startsAt || clienteError || !servicioId) return;
    create.mutate();
  };

  return (
    <DialogContent title="Nueva cita" className="sm:max-w-xl">
      <div className="grid gap-5">
        <div className={cn('grid gap-4', barbers.length > 1 && 'sm:grid-cols-2')}>
          <Field label="Servicio" htmlFor="servicio">
            <Select
              value={servicioId}
              onChange={(e) => {
                setServicioId(e.target.value);
                setStartsAt(null);
              }}
            >
              {active.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.durationMin} min · {formatHNL(s.price)}
                </option>
              ))}
            </Select>
          </Field>
          {barbers.length > 1 && (
            <Field label="Barbero" htmlFor="barbero">
              <Select
                value={barberId}
                onChange={(e) => {
                  setBarberId(e.target.value);
                  setStartsAt(null);
                }}
              >
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        <Field
          label="Día"
          htmlFor="dia"
          hint={<span className="first-letter:uppercase">{longDay(date)}</span>}
        >
          <Input
            type="date"
            min={todayYmd()}
            max={addDaysYmd(todayYmd(), 90)}
            value={date}
            onChange={(e) => {
              if (!e.target.value) return;
              setDate(e.target.value);
              setStartsAt(null);
            }}
          />
        </Field>

        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-2">Hora</p>
          <SlotGrid
            slots={slots.data}
            loading={slots.isLoading}
            value={startsAt}
            onChange={setStartsAt}
            onNextDay={() => {
              setDate(addDaysYmd(date, 1));
              setStartsAt(null);
            }}
          />
          {tried && !startsAt && <p className="mt-2 text-[13px] text-danger">Elige una hora</p>}
        </div>

        <Field
          label="Cliente"
          htmlFor="cliente"
          error={tried ? (clienteError ?? undefined) : undefined}
        >
          <ClientePicker value={cliente} onChange={setCliente} />
        </Field>

        <Field label="Nota" htmlFor="nota" hint="Opcional. Solo la ve el equipo.">
          <Input value={notes} maxLength={200} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        <div className="flex justify-end border-t border-line pt-5">
          <Button loading={create.isPending} onClick={submit}>
            Agendar cita
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

// ---------------- Detalle de cita ----------------

const STATUS_TONE: Record<Cita['status'], string> = {
  PENDING: 'bg-surface-2 text-ink-2',
  CONFIRMED: 'bg-ink text-bg',
  COMPLETED: 'bg-ok-soft text-ok',
  CANCELLED: 'bg-danger-soft text-danger',
  NO_SHOW: 'bg-danger-soft text-danger',
};

export function StatusBadge({ status }: { status: Cita['status'] }) {
  return (
    <span
      className={cn('rounded-control px-2 py-0.5 text-[12px] font-medium', STATUS_TONE[status])}
    >
      {CITA_STATUS_LABEL[status]}
    </span>
  );
}

export function CitaDetail({
  cita,
  barbers,
  canCharge,
  onDone,
}: {
  cita: Cita;
  barbers: Barbers;
  canCharge: boolean;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<'view' | 'reschedule' | 'cancel'>('view');
  if (mode === 'reschedule') {
    return (
      <Reschedule cita={cita} barbers={barbers} onBack={() => setMode('view')} onDone={onDone} />
    );
  }
  if (mode === 'cancel') {
    return <CancelCita cita={cita} onBack={() => setMode('view')} onDone={onDone} />;
  }
  return (
    <CitaView
      cita={cita}
      barbers={barbers}
      canCharge={canCharge}
      onReschedule={() => setMode('reschedule')}
      onCancel={() => setMode('cancel')}
      onDone={onDone}
    />
  );
}

function CitaView({
  cita,
  barbers,
  canCharge,
  onReschedule,
  onCancel,
  onDone,
}: {
  cita: Cita;
  barbers: Barbers;
  canCharge: boolean;
  onReschedule: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const manageable = cita.status === 'PENDING' || cita.status === 'CONFIRMED';
  const started = new Date(cita.startsAt) <= new Date();
  const barber = barbers.find((b) => b.id === cita.barberId)?.name ?? 'Barbero';

  const setStatus = useMutation({
    mutationFn: (status: 'CONFIRMED' | 'NO_SHOW') =>
      api.post(`/agenda/${cita.id}/status`, { status }),
    onSuccess: (_d, status) => {
      qc.invalidateQueries({ queryKey: ['agenda'] });
      toast.success(status === 'NO_SHOW' ? 'Marcada como inasistencia' : 'Cita confirmada');
      if (status === 'NO_SHOW') onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const rows: [string, ReactNode][] = [
    ['Servicio', cita.serviceNameApplied],
    [
      'Hora',
      <span key="h" className="money">
        {formatTime(cita.startsAt)} a {formatTime(cita.endsAt)}
      </span>,
    ],
    ['Barbero', barber],
    [
      'Precio',
      <span key="p" className="money">
        {formatHNL(cita.priceApplied)}
      </span>,
    ],
    ['Origen', cita.source === 'PUBLIC' ? 'Reserva en línea' : 'Agendada por el equipo'],
  ];

  return (
    <DialogContent
      title={cita.cliente.name}
      description={longDay(ymdOf(cita.startsAt)).replace(/^./, (c) => c.toUpperCase())}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={cita.status} />
        {cita.cliente.phone && (
          <a
            href={`tel:${cita.cliente.phone.replace(/\s/g, '')}`}
            className="inline-flex items-center gap-1.5 rounded-control px-2 py-0.5 text-[13px] text-ink-2 hover:bg-surface-2"
          >
            <Phone className="size-3.5" />
            <span className="money">{cita.cliente.phone}</span>
          </a>
        )}
      </div>

      <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
      {cita.notes && (
        <p className="mt-4 rounded-control bg-surface-2 px-3 py-2 text-sm">{cita.notes}</p>
      )}

      <div className="mt-6 grid gap-2">
        {manageable && canCharge && (
          <Button size="lg" onClick={() => navigate(`/app/pos?cita=${cita.id}`)}>
            Cobrar {formatHNL(cita.priceApplied)}
          </Button>
        )}
        {cita.status === 'PENDING' && (
          <Button
            variant="secondary"
            loading={setStatus.isPending && setStatus.variables === 'CONFIRMED'}
            onClick={() => setStatus.mutate('CONFIRMED')}
          >
            Confirmar cita
          </Button>
        )}
        {cita.status === 'COMPLETED' && cita.venta && canCharge && (
          <Button variant="outline" onClick={() => navigate(`/app/ventas/${cita.venta!.id}`)}>
            Ver ticket #{cita.venta.number}
          </Button>
        )}
        {cita.status === 'NO_SHOW' && (
          <Button
            variant="outline"
            loading={setStatus.isPending}
            onClick={() => setStatus.mutate('CONFIRMED')}
          >
            Deshacer inasistencia
          </Button>
        )}
        {manageable && (
          <div className="grid grid-cols-3 gap-2">
            <Button variant="outline" onClick={onReschedule}>
              Reprogramar
            </Button>
            <Button
              variant="outline"
              disabled={!started}
              title={started ? undefined : 'Disponible cuando pase la hora de la cita'}
              loading={setStatus.isPending && setStatus.variables === 'NO_SHOW'}
              onClick={() => setStatus.mutate('NO_SHOW')}
            >
              No asistió
            </Button>
            <Button variant="ghost" className="text-danger hover:text-danger" onClick={onCancel}>
              Cancelar
            </Button>
          </div>
        )}
      </div>
    </DialogContent>
  );
}

function Reschedule({
  cita,
  barbers,
  onBack,
  onDone,
}: {
  cita: Cita;
  barbers: Barbers;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [barberId, setBarberId] = useState(cita.barberId);
  const [date, setDate] = useState(() => {
    const d = ymdOf(cita.startsAt);
    return d < todayYmd() ? todayYmd() : d;
  });
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const slots = useStaffSlots(cita.servicioId, barberId, date, cita.id);

  const save = useMutation({
    mutationFn: () => api.post(`/agenda/${cita.id}/reschedule`, { startsAt, barberId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agenda'] });
      qc.invalidateQueries({ queryKey: ['agenda-slots'] });
      toast.success('Cita reprogramada');
      onDone();
    },
    onError: (err) => slotTakenToast(err, () => slots.refetch()),
  });

  return (
    <DialogContent
      title="Reprogramar cita"
      description={`${cita.cliente.name} · ahora a las ${formatTime(cita.startsAt)}`}
      className="sm:max-w-xl"
    >
      <div className="grid gap-5">
        <div className={cn('grid gap-4', barbers.length > 1 && 'sm:grid-cols-2')}>
          {barbers.length > 1 && (
            <Field label="Barbero" htmlFor="r-barbero">
              <Select
                value={barberId}
                onChange={(e) => {
                  setBarberId(e.target.value);
                  setStartsAt(null);
                }}
              >
                {barbers.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Día" htmlFor="r-dia">
            <Input
              type="date"
              min={todayYmd()}
              value={date}
              onChange={(e) => {
                if (!e.target.value) return;
                setDate(e.target.value);
                setStartsAt(null);
              }}
            />
          </Field>
        </div>
        <SlotGrid
          slots={slots.data}
          loading={slots.isLoading}
          value={startsAt}
          onChange={setStartsAt}
          onNextDay={() => setDate(addDaysYmd(date, 1))}
        />
        <p className="text-[13px] text-muted">
          Si el cliente dejó correo, le enviamos el nuevo horario y su enlace anterior deja de
          funcionar.
        </p>
        <div className="flex justify-between border-t border-line pt-5">
          <Button variant="ghost" onClick={onBack}>
            Volver
          </Button>
          <Button disabled={!startsAt} loading={save.isPending} onClick={() => save.mutate()}>
            {startsAt ? `Mover a las ${formatTime(startsAt)}` : 'Elige una hora'}
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

function CancelCita({
  cita,
  onBack,
  onDone,
}: {
  cita: Cita;
  onBack: () => void;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => api.post(`/agenda/${cita.id}/cancel`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['agenda'] });
      toast.success('Cita cancelada');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent
      title="Cancelar cita"
      description={`${cita.cliente.name}, ${formatMinutes(minutesOf(cita.startsAt))}`}
    >
      <Field label="Motivo" htmlFor="motivo" hint="Opcional. Se incluye en el aviso al cliente.">
        <Textarea value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="mt-6 flex justify-between border-t border-line pt-5">
        <Button variant="ghost" onClick={onBack}>
          Volver
        </Button>
        <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
          Cancelar cita
        </Button>
      </div>
    </DialogContent>
  );
}
