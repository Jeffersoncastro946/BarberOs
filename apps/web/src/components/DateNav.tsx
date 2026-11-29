import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { addDaysYmd, addMonthsYmd, longDay, monthLabel, monthStart, todayYmd } from '@/lib/dates';

/** Previous / today / next for a single day. */
export function DayNav({ value, onChange }: { value: string; onChange: (ymd: string) => void }) {
  const today = todayYmd();
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant="outline"
        size="icon"
        aria-label="Día anterior"
        onClick={() => onChange(addDaysYmd(value, -1))}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Día siguiente"
        onClick={() => onChange(addDaysYmd(value, 1))}
      >
        <ChevronRight />
      </Button>
      <p className="ml-2 min-w-0 text-[15px] font-medium first-letter:uppercase">
        {value === today ? 'Hoy, ' : ''}
        {longDay(value)}
      </p>
      {value !== today && (
        <Button variant="ghost" size="sm" onClick={() => onChange(today)}>
          Ir a hoy
        </Button>
      )}
    </div>
  );
}

/** Previous / next month; value is any day in the month. */
export function MonthNav({ value, onChange }: { value: string; onChange: (ymd: string) => void }) {
  const current = monthStart(todayYmd());
  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant="outline"
        size="icon"
        aria-label="Mes anterior"
        onClick={() => onChange(addMonthsYmd(value, -1))}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="outline"
        size="icon"
        aria-label="Mes siguiente"
        disabled={monthStart(value) >= current}
        onClick={() => onChange(addMonthsYmd(value, 1))}
      >
        <ChevronRight />
      </Button>
      <p className="ml-2 text-[15px] font-medium first-letter:uppercase">{monthLabel(value)}</p>
    </div>
  );
}
