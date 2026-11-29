/**
 * Motor de disponibilidad. Funciones puras sobre minutos locales del día (0..1440).
 * Sin I/O: el servicio carga horarios y citas y llama a esto.
 */

export const SLOT_STEP_MIN = 15;

export interface Interval {
  start: number;
  end: number;
}

export interface BarberDay {
  startMin: number;
  endMin: number;
  breakStartMin: number | null;
  breakEndMin: number | null;
}

export interface SlotParams {
  durationMin: number;
  /** Horario general de la barbería ese día; null = cerrado. */
  shop: { openMin: number; closeMin: number } | null;
  /** Turno del barbero ese día; null = no trabaja. */
  barber: BarberDay | null;
  /** Citas activas del barbero ese día. */
  busy: Interval[];
  /** No ofrecer horas antes de este minuto (hoy: ahora + anticipación). */
  notBeforeMin?: number;
  stepMin?: number;
}

const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

/**
 * Inicios posibles para un servicio de `durationMin`:
 * dentro del turno del barbero Y del horario de la barbería, terminando antes del cierre,
 * sin tocar su descanso ni sus citas. Alineados a múltiplos de `stepMin` desde medianoche.
 */
export function computeSlots(p: SlotParams): number[] {
  const step = p.stepMin ?? SLOT_STEP_MIN;
  if (!p.shop || !p.barber || p.durationMin <= 0) return [];

  const windowStart = Math.max(p.shop.openMin, p.barber.startMin);
  const windowEnd = Math.min(p.shop.closeMin, p.barber.endMin);
  if (windowEnd - windowStart < p.durationMin) return [];

  const blocked: Interval[] = [...p.busy];
  if (p.barber.breakStartMin !== null && p.barber.breakEndMin !== null) {
    blocked.push({ start: p.barber.breakStartMin, end: p.barber.breakEndMin });
  }

  const from = Math.max(windowStart, p.notBeforeMin ?? 0);
  const first = Math.ceil(from / step) * step;

  const slots: number[] = [];
  for (let start = first; start + p.durationMin <= windowEnd; start += step) {
    const candidate = { start, end: start + p.durationMin };
    if (!blocked.some((b) => overlaps(candidate, b))) slots.push(start);
  }
  return slots;
}

/**
 * Une los horarios de varios barberos: para cada inicio, qué barberos están libres.
 * Ordenado por hora.
 */
export function mergeBarberSlots(
  byBarber: Map<string, number[]>,
): { min: number; barberIds: string[] }[] {
  const map = new Map<number, string[]>();
  for (const [barberId, mins] of byBarber) {
    for (const m of mins) {
      const list = map.get(m);
      if (list) list.push(barberId);
      else map.set(m, [barberId]);
    }
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([min, barberIds]) => ({ min, barberIds }));
}
