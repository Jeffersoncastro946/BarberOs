import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import {
  CITA_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  formatDate,
  formatHNL,
  type CitaStatus,
  type PaymentMethod,
} from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { ErrorPanel } from '@/components/EmptyState';
import { IncomeChart, type DayIncome } from '@/components/IncomeChart';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { api, errorMessage } from '@/lib/api';
import { addDaysYmd, addMonthsYmd, monthEnd, monthStart, todayYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';

interface Ranked {
  name: string;
  quantity: number;
  revenue: string;
}

interface Report {
  range: { from: string; to: string };
  summary: {
    income: string;
    sales: number;
    averageTicket: string;
    tips: string;
    discounts: string;
    servicesRevenue: string;
    productsRevenue: string;
    commissions: string;
    productCost: string;
    expenses: string;
    profit: string;
  };
  byMethod: { method: PaymentMethod; amount: string }[];
  series: DayIncome[];
  topServices: Ranked[];
  topProducts: Ranked[];
  byBarber: {
    barberId: string;
    name: string;
    services: number;
    revenue: string;
    commissions: string;
  }[];
  expensesByCategory: { category: string; amount: string }[];
  citas: Record<CitaStatus, number>;
}

type Preset = 'month' | 'prev' | '7' | '30' | 'custom';

function rangeOf(preset: Exclude<Preset, 'custom'>) {
  const today = todayYmd();
  switch (preset) {
    case 'month':
      return { from: monthStart(today), to: today };
    case 'prev': {
      const start = addMonthsYmd(today, -1);
      return { from: start, to: monthEnd(start) };
    }
    case '7':
      return { from: addDaysYmd(today, -6), to: today };
    case '30':
      return { from: addDaysYmd(today, -29), to: today };
  }
}

const PRESETS = [
  ['month', 'Este mes'],
  ['prev', 'Mes anterior'],
  ['7', '7 días'],
  ['30', '30 días'],
  ['custom', 'Otro'],
] as const;

export function ReportesPage() {
  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState(() => rangeOf('month'));
  const range = preset === 'custom' ? custom : rangeOf(preset);
  const valid = range.from <= range.to;

  const query = useQuery({
    queryKey: ['reportes', range.from, range.to],
    queryFn: () => api.get<Report>(`/reportes?from=${range.from}&to=${range.to}`),
    enabled: valid,
    placeholderData: (prev) => prev,
  });

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Reportes"
        actions={
          <Button variant="outline" onClick={() => window.print()} className="print:hidden">
            <Printer />
            Imprimir
          </Button>
        }
      />

      <div className="mb-6 flex flex-wrap items-end gap-3 print:hidden">
        <Segmented
          label="Periodo"
          value={preset}
          onChange={setPreset}
          options={PRESETS}
          className="w-full sm:w-auto"
        />
        {preset === 'custom' && (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              aria-label="Desde"
              value={custom.from}
              max={todayYmd()}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))}
              className="w-40"
            />
            <span className="text-sm text-muted">a</span>
            <Input
              type="date"
              aria-label="Hasta"
              value={custom.to}
              max={todayYmd()}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))}
              className="w-40"
            />
          </div>
        )}
      </div>
      <p className="mb-6 hidden text-sm print:block">
        Del {formatDate(`${range.from}T18:00:00Z`)} al {formatDate(`${range.to}T18:00:00Z`)}
      </p>

      {!valid ? (
        <p className="text-sm text-danger">La fecha inicial va después de la final.</p>
      ) : query.isLoading ? (
        <div className="grid gap-4" aria-busy>
          <div className="h-56 animate-pulse rounded-panel bg-surface-2" />
          <div className="h-64 animate-pulse rounded-panel bg-surface-2" />
        </div>
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : (
        <ReportBody r={query.data!} stale={query.isFetching} />
      )}
    </div>
  );
}

function ReportBody({ r, stale }: { r: Report; stale: boolean }) {
  const s = r.summary;
  const profit = Number(s.profit);
  const income = Number(s.income);
  const citasTotal = Object.values(r.citas).reduce((a, n) => a + n, 0);
  const noShowRate = citasTotal ? Math.round((r.citas.NO_SHOW / citasTotal) * 100) : 0;

  return (
    <div className={cn('grid gap-6 transition-opacity', stale && 'opacity-60')}>
      {/* Estado de resultados + cifras */}
      <section className="grid gap-px overflow-hidden rounded-panel border border-line bg-line lg:grid-cols-[1.2fr_1fr]">
        <div className="bg-surface p-5 sm:p-6">
          <h2 className="mb-4 font-medium">Resultado del periodo</h2>
          <dl className="grid gap-2 text-sm">
            <StatementRow label="Ventas" value={s.income} />
            <StatementRow label="Propinas (son del barbero)" value={s.tips} minus />
            <StatementRow label="Comisiones" value={s.commissions} minus />
            <StatementRow label="Costo de productos vendidos" value={s.productCost} minus />
            <StatementRow label="Gastos" value={s.expenses} minus />
            <div className="mt-2 flex items-baseline justify-between border-t border-line pt-3">
              <dt className="font-medium">Utilidad estimada</dt>
              <dd
                className={cn(
                  'money text-2xl font-semibold tracking-tight',
                  profit < 0 && 'text-danger',
                )}
              >
                {formatHNL(profit)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[12px] text-muted">
            El costo de productos usa el costo actual del catálogo. Las ventas anuladas no cuentan.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-line">
          <Figure label="Ventas cobradas" value={String(s.sales)} />
          <Figure label="Ticket promedio" value={formatHNL(s.averageTicket)} />
          <Figure
            label="Servicios"
            value={formatHNL(s.servicesRevenue)}
            hint={
              income
                ? `${Math.round((Number(s.servicesRevenue) / income) * 100)} % de las ventas`
                : undefined
            }
          />
          <Figure
            label="Productos"
            value={formatHNL(s.productsRevenue)}
            hint={
              income
                ? `${Math.round((Number(s.productsRevenue) / income) * 100)} % de las ventas`
                : undefined
            }
          />
          <Figure label="Descuentos dados" value={formatHNL(s.discounts)} />
          <Figure
            label="Inasistencias"
            value={`${noShowRate} %`}
            hint={`${r.citas.NO_SHOW} de ${citasTotal} citas`}
          />
        </dl>
      </section>

      <Panel title="Ventas por día">
        <IncomeChart data={r.series} height={240} />
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="Formas de pago">
          <Bars
            rows={r.byMethod.map((m) => ({
              label: PAYMENT_METHOD_LABEL[m.method],
              value: Number(m.amount),
            }))}
          />
        </Panel>
        <Panel title="Gastos por categoría">
          {r.expensesByCategory.length === 0 ? (
            <Empty>Sin gastos en el periodo.</Empty>
          ) : (
            <Bars
              rows={r.expensesByCategory.map((g) => ({
                label: g.category,
                value: Number(g.amount),
              }))}
            />
          )}
        </Panel>
      </div>

      <Panel title="Por barbero" flush>
        {r.byBarber.length === 0 ? (
          <Empty>No hay barberos.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="border-b border-line text-left text-[13px] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-normal">Barbero</th>
                  <th className="px-5 py-2.5 text-right font-normal">Servicios</th>
                  <th className="px-5 py-2.5 text-right font-normal">Vendido</th>
                  <th className="px-5 py-2.5 text-right font-normal">Comisión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.byBarber.map((b) => (
                  <tr key={b.barberId}>
                    <td className="px-5 py-2.5 font-medium">{b.name}</td>
                    <td className="money px-5 py-2.5 text-right">{b.services}</td>
                    <td className="money px-5 py-2.5 text-right">{formatHNL(b.revenue)}</td>
                    <td className="money px-5 py-2.5 text-right">{formatHNL(b.commissions)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="Servicios más vendidos" flush>
          <Ranking rows={r.topServices} empty="Sin servicios vendidos." />
        </Panel>
        <Panel title="Productos más vendidos" flush>
          <Ranking rows={r.topProducts} empty="Sin productos vendidos." />
        </Panel>
      </div>

      <Panel title="Citas del periodo">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          {(['COMPLETED', 'CONFIRMED', 'PENDING', 'NO_SHOW', 'CANCELLED'] as const).map((st) => (
            <div key={st}>
              <dt className="text-[13px] text-muted">{CITA_STATUS_LABEL[st]}</dt>
              <dd className="money text-lg">{r.citas[st]}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}

function Panel({
  title,
  children,
  flush,
}: {
  title: string;
  children: ReactNode;
  flush?: boolean;
}) {
  return (
    <section className="break-inside-avoid rounded-panel border border-line bg-surface">
      <h2
        className={cn(
          'font-medium',
          flush ? 'border-b border-line px-5 py-4' : 'px-5 pt-5 pb-3 sm:px-6',
        )}
      >
        {title}
      </h2>
      <div className={flush ? '' : 'px-5 pb-5 sm:px-6'}>{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-6 text-center text-sm text-muted">{children}</p>;
}

function StatementRow({ label, value, minus }: { label: string; value: string; minus?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className={minus ? 'text-muted' : ''}>{label}</dt>
      <dd className={cn('money', minus && 'text-ink-2')}>
        {minus ? '- ' : ''}
        {formatHNL(value)}
      </dd>
    </div>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-surface p-5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="money mt-1 text-lg">{value}</dd>
      {hint && <p className="text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex justify-between text-sm">
            <span>{r.label}</span>
            <span className="money">{formatHNL(r.value)}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-ink-2"
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Ranking({ rows, empty }: { rows: Ranked[]; empty: string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ol className="divide-y divide-line">
      {rows.map((r, i) => (
        <li
          key={r.name}
          className="grid grid-cols-[20px_1fr_auto] items-center gap-3 px-5 py-2.5 text-sm"
        >
          <span className="money text-[12px] text-muted">{i + 1}</span>
          <span className="min-w-0">
            <span className="block truncate">{r.name}</span>
            <span className="text-[12px] text-muted">{r.quantity} vendidos</span>
          </span>
          <span className="money">{formatHNL(r.revenue)}</span>
        </li>
      ))}
    </ol>
  );
}
