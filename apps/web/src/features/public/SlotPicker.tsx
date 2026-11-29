import { CalendarX2 } from 'lucide-react';
import { formatTime, type Slot } from '@barberos/shared';
import { addDaysYmd, dayParts, todayYmd, weekdayOfYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';

const DAYS_SHOWN = 21;

/** Horizontal, scroll-snapping strip of the next 3 weeks. Closed weekdays are disabled. */
export function DayStrip({
  value,
  onChange,
  openWeekdays,
}: {
  value: string;
  onChange: (ymd: string) => void;
  openWeekdays: Set<number>;
}) {
  const today = todayYmd();
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDaysYmd(today, i));

  return (
    <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <div className="flex snap-x gap-2 pb-1" role="radiogroup" aria-label="Día">
        {days.map((d, i) => {
          const p = dayParts(d);
          const closed = !openWeekdays.has(weekdayOfYmd(d));
          const selected = d === value;
          return (
            <button
              key={d}
              role="radio"
              aria-checked={selected}
              disabled={closed}
              onClick={() => onChange(d)}
              className={cn(
                'flex w-[60px] shrink-0 snap-start flex-col items-center rounded-control border py-2.5 transition-colors',
                selected
                  ? 'border-ink bg-ink text-bg'
                  : 'border-line bg-surface text-ink hover:border-line-strong',
                closed &&
                  'cursor-not-allowed border-transparent bg-transparent text-muted/60 hover:border-transparent',
              )}
            >
              <span
                className={cn('text-[12px] capitalize', selected ? 'text-bg/75' : 'text-muted')}
              >
                {i === 0 ? 'hoy' : p.weekday}
              </span>
              <span className="money mt-0.5 text-lg leading-none font-medium">{p.day}</span>
              <span className={cn('mt-1 text-[11px]', selected ? 'text-bg/75' : 'text-muted')}>
                {p.month}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const PERIODS = [
  { label: 'Mañana', test: (h: number) => h < 12 },
  { label: 'Tarde', test: (h: number) => h >= 12 && h < 17 },
  { label: 'Noche', test: (h: number) => h >= 17 },
];

const hourOf = (iso: string) =>
  Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'America/Tegucigalpa',
    }).format(new Date(iso)),
  );

export function SlotGrid({
  slots,
  loading,
  value,
  onChange,
  onNextDay,
}: {
  slots: Slot[] | undefined;
  loading: boolean;
  value: string | null;
  onChange: (iso: string) => void;
  onNextDay?: () => void;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" aria-busy>
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="h-11 animate-pulse rounded-control bg-surface-2" />
        ))}
      </div>
    );
  }
  if (!slots || slots.length === 0) {
    return (
      <div className="rounded-panel border border-dashed border-line-strong px-5 py-8 text-center">
        <CalendarX2 className="mx-auto size-5 text-muted" strokeWidth={1.5} />
        <p className="mt-2 font-medium">No quedan horas libres este día</p>
        {onNextDay && (
          <button
            onClick={onNextDay}
            className="mt-2 text-sm font-medium text-accent underline-offset-4 hover:underline"
          >
            Ver el día siguiente
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      {PERIODS.map(({ label, test }) => {
        const group = slots.filter((s) => test(hourOf(s.startsAt)));
        if (group.length === 0) return null;
        return (
          <div key={label}>
            <p className="mb-2 text-[13px] text-muted">{label}</p>
            <div
              className="grid grid-cols-3 gap-2 sm:grid-cols-5"
              role="radiogroup"
              aria-label={label}
            >
              {group.map((s) => {
                const selected = s.startsAt === value;
                return (
                  <button
                    key={s.startsAt}
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChange(s.startsAt)}
                    className={cn(
                      'money h-11 rounded-control border text-[15px] transition-colors active:translate-y-px',
                      selected
                        ? 'border-accent bg-accent text-accent-ink'
                        : 'border-line bg-surface hover:border-ink',
                    )}
                  >
                    {formatTime(s.startsAt).replace(/\s?([ap])\.\s?m\./, ' $1m')}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
