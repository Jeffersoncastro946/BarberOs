import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { formatHNL, formatTime } from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { ApiRequestError, errorMessage } from '@/lib/api';
import { addDaysYmd, longDay, todayYmd, ymdOf } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { publicApi } from './api';
import { Summary } from './BookingPage';
import { DayStrip, SlotGrid } from './SlotPicker';
import { PublicNotFound, PublicShell } from './PublicShell';

const STATUS_TEXT = {
  PENDING: 'Pendiente de confirmar',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Atendida',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No asististe',
} as const;

export function ManageBookingPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['manage', token],
    queryFn: () => publicApi.manage(token),
    retry: false,
  });
  const [mode, setMode] = useState<'view' | 'reschedule' | 'confirm-cancel'>('view');
  const [date, setDate] = useState(todayYmd());
  const [startsAt, setStartsAt] = useState<string | null>(null);

  const slots = useQuery({
    queryKey: ['manage-slots', token, date],
    queryFn: () => publicApi.manageAvailability(token, date),
    enabled: mode === 'reschedule',
  });

  const cancel = useMutation({
    mutationFn: () => publicApi.cancel(token),
    onSuccess: () => {
      toast.success('Tu cita fue cancelada');
      setMode('view');
      qc.invalidateQueries({ queryKey: ['manage', token] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const reschedule = useMutation({
    mutationFn: () => publicApi.reschedule(token, startsAt!),
    onSuccess: ({ token: next }) => {
      toast.success('Listo, tu cita cambió de hora');
      setMode('view');
      // The old link is revoked; continue on the new one.
      navigate(`/reserva/${next}`, { replace: true });
    },
    onError: (err) => {
      toast.error(errorMessage(err));
      if (err instanceof ApiRequestError && err.code === 'SLOT_TAKEN') slots.refetch();
    },
  });

  // Every weekday allowed: the API already returns no slots on closed days.
  const allDays = useMemo(() => new Set([0, 1, 2, 3, 4, 5, 6]), []);

  if (query.isLoading) {
    return (
      <div
        className="mx-auto mt-24 h-64 max-w-xl animate-pulse rounded-panel bg-surface-2"
        aria-busy
      />
    );
  }
  if (query.isError || !query.data) {
    return (
      <PublicNotFound
        title={
          query.error instanceof ApiRequestError && query.error.status === 404
            ? 'Este enlace ya no es válido'
            : 'Algo salió mal'
        }
        message={
          query.error instanceof ApiRequestError && query.error.status === 404
            ? 'Si cambiaste la hora de tu cita, usa el enlace del correo más reciente.'
            : 'No pudimos cargar tu cita. Intenta de nuevo en un momento.'
        }
      />
    );
  }

  const { booking: c, barberia: b } = query.data;
  const cancelled = c.status === 'CANCELLED';

  return (
    <PublicShell slug={b.slug} name={b.name}>
      <div className="mx-auto max-w-xl px-4 py-10 sm:py-16">
        <p
          className={cn(
            'inline-flex rounded-control px-2 py-0.5 text-sm font-medium',
            cancelled ? 'bg-danger-soft text-danger' : 'bg-ok-soft text-ok',
          )}
        >
          {STATUS_TEXT[c.status]}
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">
          Tu cita, {c.clientName.split(' ')[0]}
        </h1>

        <Summary
          className="mt-8"
          rows={[
            ['Servicio', c.serviceName],
            ['Barbero', c.barberName],
            ['Cuándo', `${longDay(ymdOf(c.startsAt))}, ${formatTime(c.startsAt)}`],
            ['Precio', formatHNL(c.price)],
            ...(b.address ? [['Dónde', b.address] as [string, string]] : []),
          ]}
        />

        {c.canModify && mode === 'view' && (
          <div className="mt-8 flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setMode('reschedule')}>
              Cambiar hora
            </Button>
            <Button
              variant="ghost"
              className="text-danger"
              onClick={() => setMode('confirm-cancel')}
            >
              Cancelar cita
            </Button>
          </div>
        )}

        {mode === 'confirm-cancel' && (
          <div className="mt-8 rounded-panel border border-line bg-surface p-5">
            <p className="font-medium">¿Seguro que quieres cancelar?</p>
            <p className="mt-1 text-sm text-muted">La hora quedará libre para otra persona.</p>
            <div className="mt-4 flex gap-3">
              <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>
                Sí, cancelar
              </Button>
              <Button variant="ghost" onClick={() => setMode('view')}>
                No, mantenerla
              </Button>
            </div>
          </div>
        )}

        {mode === 'reschedule' && (
          <section className="mt-10">
            <h2 className="text-xl font-semibold tracking-tight">
              Elige otra hora con {c.barberName}
            </h2>
            <div className="mt-5">
              <DayStrip
                value={date}
                onChange={(d) => {
                  setDate(d);
                  setStartsAt(null);
                }}
                openWeekdays={allDays}
              />
            </div>
            <p className="mt-6 mb-3 font-medium first-letter:uppercase">{longDay(date)}</p>
            <SlotGrid
              slots={slots.data}
              loading={slots.isLoading}
              value={startsAt}
              onChange={setStartsAt}
              onNextDay={() => setDate(addDaysYmd(date, 1))}
            />
            <div className="mt-6 flex gap-3">
              <Button
                disabled={!startsAt}
                loading={reschedule.isPending}
                onClick={() => reschedule.mutate()}
              >
                Confirmar cambio
              </Button>
              <Button variant="ghost" onClick={() => setMode('view')}>
                Volver
              </Button>
            </div>
          </section>
        )}

        {!c.canModify && !cancelled && c.status !== 'COMPLETED' && (
          <p className="mt-8 text-ink-2">
            Ya no se puede cambiar en línea: la barbería pide hacerlo con {b.cancellationHours} h de
            anticipación.
            {b.phone && (
              <>
                {' '}
                Llama al{' '}
                <a
                  href={`tel:${b.phone.replace(/[^\d+]/g, '')}`}
                  className="font-medium text-ink underline underline-offset-4"
                >
                  {b.phone}
                </a>
                .
              </>
            )}
          </p>
        )}

        {cancelled && (
          <Button asChild className="mt-8">
            <Link to={`/b/${b.slug}/reservar`}>Reservar otra cita</Link>
          </Button>
        )}
      </div>
    </PublicShell>
  );
}
