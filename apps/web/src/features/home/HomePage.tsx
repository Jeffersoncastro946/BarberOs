import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, Copy, ExternalLink } from 'lucide-react';
import { CITA_STATUS_LABEL, formatHNL, formatTime, type CitaStatus } from '@barberos/shared';
import { ErrorPanel } from '@/components/EmptyState';
import { IncomeChart, type DayIncome } from '@/components/IncomeChart';
import { Button } from '@/components/ui/button';
import { useSession } from '@/features/auth/useSession';
import { StatusBadge } from '@/features/agenda/CitaDialogs';
import type { AgendaDay } from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';
import { monthEnd, monthStart, todayYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';

function greeting() {
  const h = Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'America/Tegucigalpa',
    }).format(new Date()),
  );
  if (h < 12) return 'Buenos días';
  if (h < 18) return 'Buenas tardes';
  return 'Buenas noches';
}

export function HomePage() {
  const { data: user } = useSession();
  if (!user) return null;
  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl font-semibold tracking-tight">
        {greeting()}, {user.name.split(' ')[0]}
      </h1>
      <p className="mt-1 text-muted">{user.barberia.name}</p>
      {user.role === 'OWNER' ? <OwnerDashboard slug={user.barberia.slug} /> : <BarberHome />}
    </div>
  );
}

// ---------------- Propietario ----------------

interface Dashboard {
  today: { date: string; income: string; sales: number };
  month: { income: string; sales: number; previousIncome: string };
  citasToday: Record<CitaStatus, number>;
  citasMonth: Record<CitaStatus, number>;
  series: DayIncome[];
  upcoming: {
    id: string;
    startsAt: string;
    status: CitaStatus;
    service: string;
    cliente: string;
    barber: string;
  }[];
  cajaOpen: boolean;
  lowStock: { id: string; name: string; stock: number }[];
}

const STATUS_ORDER: CitaStatus[] = ['CONFIRMED', 'PENDING', 'COMPLETED', 'NO_SHOW', 'CANCELLED'];
const STATUS_BAR: Record<CitaStatus, string> = {
  CONFIRMED: 'bg-ink',
  PENDING: 'bg-ink/40',
  COMPLETED: 'bg-ok',
  NO_SHOW: 'bg-danger',
  CANCELLED: 'bg-line-strong',
};

function OwnerDashboard({ slug }: { slug: string }) {
  const query = useQuery({
    queryKey: ['reportes', 'dashboard'],
    queryFn: () => api.get<Dashboard>('/reportes/dashboard'),
    refetchInterval: 60_000,
  });

  if (query.isLoading) {
    return (
      <div className="mt-8 grid gap-4" aria-busy>
        <div className="h-28 animate-pulse rounded-panel bg-surface-2" />
        <div className="h-64 animate-pulse rounded-panel bg-surface-2" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="mt-8">
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      </div>
    );
  }
  const d = query.data!;
  const month = Number(d.month.income);
  const prev = Number(d.month.previousIncome);
  const change = prev > 0 ? Math.round(((month - prev) / prev) * 100) : null;
  const citasToday = Object.values(d.citasToday).reduce((a, n) => a + n, 0);
  const citasMonth = Object.values(d.citasMonth).reduce((a, n) => a + n, 0);

  return (
    <>
      {/* Cifras principales */}
      <section className="mt-8 grid gap-px overflow-hidden rounded-panel border border-line bg-line md:grid-cols-[1.3fr_1fr_1fr]">
        <div className="bg-surface p-5 sm:p-6">
          <p className="text-[13px] text-muted">Vendido hoy</p>
          <p className="money mt-1 text-4xl font-semibold tracking-tight">
            {formatHNL(d.today.income)}
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span>{d.today.sales === 1 ? '1 venta' : `${d.today.sales} ventas`}</span>
            <Link to="/app/caja" className="inline-flex items-center gap-1.5 hover:text-ink">
              <span className={cn('size-1.5 rounded-full', d.cajaOpen ? 'bg-ok' : 'bg-muted')} />
              {d.cajaOpen ? 'Caja abierta' : 'Caja cerrada'}
            </Link>
          </p>
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <p className="text-[13px] text-muted">En el mes</p>
          <p className="money mt-1 text-2xl font-semibold tracking-tight">{formatHNL(month)}</p>
          <p className="mt-2 text-sm text-muted">
            {change === null ? (
              `${d.month.sales} ventas`
            ) : (
              <>
                <span className={cn('money font-medium', change >= 0 ? 'text-ok' : 'text-danger')}>
                  {change >= 0 ? '+' : ''}
                  {change} %
                </span>{' '}
                vs. el mismo tramo del mes pasado
              </>
            )}
          </p>
        </div>
        <div className="bg-surface p-5 sm:p-6">
          <p className="text-[13px] text-muted">Citas de hoy</p>
          <p className="money mt-1 text-2xl font-semibold tracking-tight">{citasToday}</p>
          <p className="mt-2 text-sm text-muted">
            {d.citasToday.COMPLETED} atendidas · {d.citasToday.CONFIRMED + d.citasToday.PENDING} por
            atender
          </p>
        </div>
      </section>

      {/* Ingresos 30 días */}
      <section className="mt-6 rounded-panel border border-line bg-surface p-5 sm:p-6">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="font-medium">Ingresos de los últimos 30 días</h2>
          <Link
            to="/app/reportes"
            className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
          >
            Ver reportes <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <IncomeChart data={d.series} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Próximas citas */}
        <section className="rounded-panel border border-line bg-surface">
          <div className="flex items-baseline justify-between border-b border-line px-5 py-4">
            <h2 className="font-medium">Lo que sigue hoy</h2>
            <Link to="/app/agenda" className="text-sm text-muted hover:text-ink">
              Agenda
            </Link>
          </div>
          {d.upcoming.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">
              No quedan citas por atender hoy.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {d.upcoming.map((c) => (
                <li
                  key={c.id}
                  className="grid grid-cols-[72px_1fr_auto] items-center gap-3 px-5 py-3"
                >
                  <span className="money text-[13px] text-muted">{formatTime(c.startsAt)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{c.cliente}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {c.service} · {c.barber}
                    </span>
                  </span>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="grid content-start gap-6">
          {/* Citas del mes */}
          <section className="rounded-panel border border-line bg-surface p-5">
            <h2 className="font-medium">Citas del mes</h2>
            <p className="money mt-1 text-2xl font-semibold tracking-tight">{citasMonth}</p>
            {citasMonth > 0 && (
              <>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-surface-2">
                  {STATUS_ORDER.map((s) =>
                    d.citasMonth[s] > 0 ? (
                      <div
                        key={s}
                        className={STATUS_BAR[s]}
                        style={{ width: `${(d.citasMonth[s] / citasMonth) * 100}%` }}
                      />
                    ) : null,
                  )}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
                  {STATUS_ORDER.map((s) => (
                    <div key={s} className="flex items-center justify-between gap-2">
                      <dt className="flex items-center gap-1.5 text-muted">
                        <span className={cn('size-2 rounded-full', STATUS_BAR[s])} />
                        {CITA_STATUS_LABEL[s]}
                      </dt>
                      <dd className="money">{d.citasMonth[s]}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </section>

          {d.lowStock.length > 0 && (
            <section className="rounded-panel border border-line bg-surface p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-medium">Stock bajo</h2>
                <Link to="/app/productos" className="text-sm text-muted hover:text-ink">
                  Productos
                </Link>
              </div>
              <ul className="mt-3 grid gap-1.5 text-sm">
                {d.lowStock.map((p) => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span className="truncate">{p.name}</span>
                    <span
                      className={cn(
                        'money whitespace-nowrap',
                        p.stock === 0 ? 'text-danger' : 'text-ink-2',
                      )}
                    >
                      {p.stock === 0 ? 'Agotado' : `${p.stock} u.`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <BookingLink slug={slug} />
    </>
  );
}

function BookingLink({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false);
  const publicUrl = `${window.location.origin}/b/${slug}`;
  const copy = async () => {
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="mt-6 flex flex-col gap-3 rounded-panel border border-line bg-surface p-5 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-medium">Tu enlace de reservas</h2>
        <p className="money truncate text-[13px] text-muted">{publicUrl}</p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a href={publicUrl} target="_blank" rel="noreferrer">
            <ExternalLink />
            Abrir
          </a>
        </Button>
      </div>
    </section>
  );
}

// ---------------- Barbero ----------------

function BarberHome() {
  const today = todayYmd();
  const agenda = useQuery({
    queryKey: ['agenda', today],
    queryFn: () => api.get<AgendaDay>(`/agenda?date=${today}`),
  });
  const comisiones = useQuery({
    queryKey: ['comisiones', monthStart(today)],
    queryFn: () =>
      api.get<{ summary: { pending: string; earnedInRange: string }[] }>(
        `/comisiones?from=${monthStart(today)}&to=${monthEnd(today)}`,
      ),
  });

  const citas = (agenda.data?.citas ?? []).filter((c) => c.status !== 'CANCELLED');
  const mine = comisiones.data?.summary[0];
  const shift = agenda.data?.barbers[0]?.horario;

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <section className="rounded-panel border border-line bg-surface">
        <div className="flex items-baseline justify-between border-b border-line px-5 py-4">
          <h2 className="font-medium">Tus citas de hoy</h2>
          <Link to="/app/agenda" className="text-sm text-muted hover:text-ink">
            Agenda
          </Link>
        </div>
        {agenda.isLoading ? (
          <div className="h-40 animate-pulse bg-surface-2" />
        ) : !shift && citas.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">Hoy es tu día libre.</p>
        ) : citas.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">Todavía no tienes citas hoy.</p>
        ) : (
          <ul className="divide-y divide-line">
            {citas.map((c) => (
              <li
                key={c.id}
                className="grid grid-cols-[72px_1fr_auto] items-center gap-3 px-5 py-3"
              >
                <span className="money text-[13px] text-muted">{formatTime(c.startsAt)}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{c.cliente.name}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {c.serviceNameApplied}
                  </span>
                </span>
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="content-start rounded-panel border border-line bg-surface p-5">
        <h2 className="font-medium">Tus comisiones</h2>
        <p className="money mt-3 text-3xl font-semibold tracking-tight">
          {formatHNL(mine?.pending ?? 0)}
        </p>
        <p className="text-[13px] text-muted">por cobrar a la fecha</p>
        <p className="mt-4 border-t border-line pt-3 text-sm">
          <span className="text-muted">Generado este mes </span>
          <span className="money">{formatHNL(mine?.earnedInRange ?? 0)}</span>
        </p>
        <Link
          to="/app/comisiones"
          className="mt-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink"
        >
          Ver detalle <ArrowRight className="size-3.5" />
        </Link>
      </section>
    </div>
  );
}
