import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarOff, Plus } from 'lucide-react';
import { formatMinutes, formatTime } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel } from '@/components/EmptyState';
import { DayNav } from '@/components/DateNav';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useSession } from '@/features/auth/useSession';
import { api, errorMessage } from '@/lib/api';
import { minutesOf, todayYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type { AgendaDay, Cita } from '@/features/ops/api';
import { CitaDetail, NewCita } from './CitaDialogs';

const PX_PER_MIN = 1.8;

export function AgendaPage() {
  const { data: user } = useSession();
  const [params, setParams] = useSearchParams();
  const date = params.get('d') ?? todayYmd();
  const setDate = (d: string) => setParams(d === todayYmd() ? {} : { d }, { replace: true });

  const query = useQuery({
    queryKey: ['agenda', date],
    queryFn: () => api.get<AgendaDay>(`/agenda?date=${date}`),
  });

  const [creating, setCreating] = useState<{ barberId?: string; minute?: number } | null>(null);
  const [selected, setSelected] = useState<Cita | null>(null);

  // Keep the open detail in sync after mutations refetch the day.
  const current = selected && query.data?.citas.find((c) => c.id === selected.id);

  if (!user) return null;

  return (
    <div>
      <PageHeader
        title="Agenda"
        actions={
          <Button onClick={() => setCreating({})}>
            <Plus />
            Nueva cita
          </Button>
        }
      />
      <div className="mb-5">
        <DayNav value={date} onChange={setDate} />
      </div>

      {query.isLoading ? (
        <div className="h-[480px] animate-pulse rounded-panel bg-surface-2" aria-busy />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <DayGrid
          day={query.data!}
          date={date}
          onPick={setSelected}
          onEmpty={(barberId, minute) => setCreating({ barberId, minute })}
        />
      )}

      <Dialog open={creating !== null} onOpenChange={(o) => !o && setCreating(null)}>
        {creating && (
          <NewCita
            date={date}
            barbers={query.data?.barbers ?? []}
            preset={creating}
            onDone={() => setCreating(null)}
          />
        )}
      </Dialog>
      <Dialog open={!!current} onOpenChange={(o) => !o && setSelected(null)}>
        {current && (
          <CitaDetail
            cita={current}
            barbers={query.data?.barbers ?? []}
            canCharge={user.role === 'OWNER'}
            onDone={() => setSelected(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

function useNowMinute(active: boolean) {
  const [now, setNow] = useState(() => minutesOf(new Date()));
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(minutesOf(new Date())), 60_000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function DayGrid({
  day,
  date,
  onPick,
  onEmpty,
}: {
  day: AgendaDay;
  date: string;
  onPick: (c: Cita) => void;
  onEmpty: (barberId: string, minute: number) => void;
}) {
  const isToday = date === todayYmd();
  const now = useNowMinute(isToday);
  const visible = day.citas.filter((c) => c.status !== 'CANCELLED');
  const cancelled = day.citas.filter((c) => c.status === 'CANCELLED');

  const starts = [
    day.opening?.openMin,
    ...day.barbers.map((b) => b.horario?.startMin),
    ...visible.map((c) => minutesOf(c.startsAt)),
  ].filter((n): n is number => n !== undefined);
  const ends = [
    day.opening?.closeMin,
    ...day.barbers.map((b) => b.horario?.endMin),
    ...visible.map((c) => minutesOf(c.endsAt)),
  ].filter((n): n is number => n !== undefined);

  if (day.barbers.length === 0) {
    return (
      <EmptyState
        icon={CalendarOff}
        title="No hay barberos activos"
        body="Agrega a tu equipo en la sección Equipo para empezar a recibir citas."
      />
    );
  }
  if (starts.length === 0) {
    return (
      <EmptyState
        icon={CalendarOff}
        title="La barbería no abre este día"
        body="No hay horario de atención ni citas. Puedes cambiar los días de atención en Configuración."
      />
    );
  }

  const from = Math.floor(Math.min(...starts) / 60) * 60;
  const to = Math.ceil(Math.max(...ends) / 60) * 60;
  const height = (to - from) * PX_PER_MIN;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const y = (min: number) => (min - from) * PX_PER_MIN;

  return (
    <>
      <div className="overflow-x-auto rounded-panel border border-line bg-surface">
        <div
          className="grid min-w-fit"
          style={{
            gridTemplateColumns: `68px repeat(${day.barbers.length}, minmax(180px, 1fr))`,
          }}
        >
          {/* Header row */}
          <div className="sticky left-0 z-20 border-b border-line bg-surface" />
          {day.barbers.map((b) => (
            <div key={b.id} className="border-b border-l border-line px-3 py-2.5">
              <p className="truncate text-sm font-medium">{b.name}</p>
              <p className="truncate text-[12px] text-muted">
                {b.horario
                  ? `${formatMinutes(b.horario.startMin)} - ${formatMinutes(b.horario.endMin)}`
                  : 'Libre este día'}
              </p>
            </div>
          ))}

          {/* Time gutter */}
          <div className="sticky left-0 z-20 bg-surface" style={{ height }}>
            {hours.map((h) => (
              <span
                key={h}
                className="money absolute right-2 -translate-y-1/2 text-[11px] whitespace-nowrap text-muted"
                style={{ top: y(h) }}
              >
                {h === from ? '' : formatMinutes(h).replace(':00', '')}
              </span>
            ))}
          </div>

          {day.barbers.map((b) => {
            const h = b.horario;
            const mine = visible.filter((c) => c.barberId === b.id);
            return (
              <div
                key={b.id}
                className="relative cursor-copy border-l border-line"
                style={{ height }}
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const offset = e.clientY - e.currentTarget.getBoundingClientRect().top;
                  const minute = from + Math.floor(offset / PX_PER_MIN / 15) * 15;
                  onEmpty(b.id, minute);
                }}
              >
                {/* Off-shift and break shading */}
                {(h
                  ? ([
                      [from, h.startMin],
                      [h.endMin, to],
                      [h.breakStartMin, h.breakEndMin],
                    ] as [number | null, number | null][])
                  : [[from, to] as [number, number]]
                )
                  .filter(
                    (r): r is [number, number] => r[0] !== null && r[1] !== null && r[1] > r[0],
                  )
                  .map(([s, e]) => (
                    <div
                      key={`${s}-${e}`}
                      className="pointer-events-none absolute inset-x-0 bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--line)_6px_7px)] opacity-70"
                      style={{ top: y(s), height: (e - s) * PX_PER_MIN }}
                    />
                  ))}
                {hours.slice(1, -1).map((hr) => (
                  <div
                    key={hr}
                    className="pointer-events-none absolute inset-x-0 border-t border-line"
                    style={{ top: y(hr) }}
                  />
                ))}
                {mine.map((c) => (
                  <CitaBlock
                    key={c.id}
                    cita={c}
                    top={y(minutesOf(c.startsAt))}
                    onClick={() => onPick(c)}
                  />
                ))}
                {isToday && now >= from && now <= to && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 h-px bg-accent"
                    style={{ top: y(now) }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {cancelled.length > 0 && (
        <p className="mt-3 text-sm text-muted">
          {cancelled.length === 1 ? '1 cita cancelada' : `${cancelled.length} citas canceladas`}:{' '}
          {cancelled.map((c) => `${c.cliente.name} (${formatTime(c.startsAt)})`).join(', ')}
        </p>
      )}
    </>
  );
}

const BLOCK_STYLE: Record<Cita['status'], string> = {
  PENDING: 'border-dashed border-line-strong bg-surface',
  CONFIRMED: 'border-line-strong bg-surface shadow-[inset_3px_0_0_var(--ink)]',
  COMPLETED: 'border-ok/30 bg-ok-soft shadow-[inset_3px_0_0_var(--ok)]',
  NO_SHOW: 'border-line bg-surface-2 text-muted opacity-75',
  CANCELLED: 'hidden',
};

function CitaBlock({ cita, top, onClick }: { cita: Cita; top: number; onClick: () => void }) {
  const h = cita.durationApplied * PX_PER_MIN - 3;
  const compact = h < 38;
  return (
    <button
      onClick={onClick}
      className={cn(
        'absolute inset-x-1 overflow-hidden rounded-control border px-2.5 text-left transition-[transform,border-color] hover:border-ink active:translate-y-px',
        compact ? 'flex items-center py-0.5' : 'py-1.5',
        cita.status === 'NO_SHOW' ? 'z-0' : 'z-[5]',
        BLOCK_STYLE[cita.status],
      )}
      style={{ top: top + 1, height: h }}
    >
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="money shrink-0 text-[12px] text-muted">{formatTime(cita.startsAt)}</span>
        <span
          className={cn(
            'truncate text-[13px] font-medium',
            cita.status === 'NO_SHOW' && 'line-through',
          )}
        >
          {cita.cliente.name}
        </span>
      </span>
      {!compact && (
        <span className="block truncate text-[12px] text-ink-2">{cita.serviceNameApplied}</span>
      )}
    </button>
  );
}
