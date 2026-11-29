import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatHNL } from '@barberos/shared';
import { dayParts, todayYmd } from '@/lib/dates';

export interface DayIncome {
  date: string;
  income: string;
  sales: number;
}

const compact = new Intl.NumberFormat('es-HN', { notation: 'compact', maximumFractionDigits: 1 });

/** Daily income bars. Today is the only bar in the accent color. */
export function IncomeChart({ data, height = 220 }: { data: DayIncome[]; height?: number }) {
  const today = todayYmd();
  const rows = data.map((d) => ({ ...d, value: Number(d.income) }));
  const every = Math.max(1, Math.ceil(rows.length / 8));

  return (
    <div style={{ height }} className="-ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={{ stroke: 'var(--line)' }}
            interval={every - 1}
            tick={{ fill: 'var(--muted)', fontSize: 11 }}
            tickFormatter={(d: string) => {
              const p = dayParts(d);
              return `${p.day} ${p.month}`;
            }}
          />
          <YAxis
            width={44}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--muted)', fontSize: 11 }}
            tickFormatter={(v: number) => (v === 0 ? '0' : compact.format(v))}
          />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (DayIncome & { value: number }) | undefined;
              if (!active || !p) return null;
              const parts = dayParts(p.date);
              return (
                <div className="rounded-control border border-line bg-surface px-3 py-2 text-[13px] shadow-lg">
                  <p className="text-muted">
                    {parts.weekday} {parts.day} {parts.month}
                  </p>
                  <p className="money font-medium">{formatHNL(p.value)}</p>
                  <p className="text-muted">{p.sales === 1 ? '1 venta' : `${p.sales} ventas`}</p>
                </div>
              );
            }}
          />
          <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={28}>
            {rows.map((r) => (
              <Cell
                key={r.date}
                fill={r.date === today ? 'var(--accent)' : 'var(--ink-2)'}
                fillOpacity={r.date === today ? 1 : 0.55}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
