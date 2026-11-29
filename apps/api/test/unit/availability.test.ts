import { describe, expect, it } from 'vitest';
import { computeSlots, mergeBarberSlots } from '../../src/modules/availability/engine';

const h = (hh: number, mm = 0) => hh * 60 + mm;
const fmt = (mins: number[]) =>
  mins.map(
    (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`,
  );

const shop = { openMin: h(9), closeMin: h(19) };
const barber = { startMin: h(9), endMin: h(12), breakStartMin: null, breakEndMin: null };

describe('computeSlots', () => {
  it('offers 15-minute starts that finish by the end of the shift', () => {
    const slots = computeSlots({ durationMin: 45, shop, barber, busy: [] });
    expect(fmt(slots)).toEqual([
      '09:00',
      '09:15',
      '09:30',
      '09:45',
      '10:00',
      '10:15',
      '10:30',
      '10:45',
      '11:00',
      '11:15',
    ]);
  });

  it('respects the shop closing time even if the barber stays later', () => {
    const slots = computeSlots({
      durationMin: 30,
      shop: { openMin: h(9), closeMin: h(10) },
      barber: { ...barber, endMin: h(18) },
      busy: [],
    });
    expect(fmt(slots)).toEqual(['09:00', '09:15', '09:30']);
  });

  it('respects the barber shift inside shop hours', () => {
    const slots = computeSlots({
      durationMin: 60,
      shop,
      barber: { ...barber, startMin: h(17), endMin: h(19) },
      busy: [],
    });
    expect(fmt(slots)).toEqual(['17:00', '17:15', '17:30', '17:45', '18:00']);
  });

  it('skips the break', () => {
    const slots = computeSlots({
      durationMin: 30,
      shop,
      barber: { startMin: h(11), endMin: h(14), breakStartMin: h(12), breakEndMin: h(13) },
      busy: [],
    });
    expect(fmt(slots)).toEqual(['11:00', '11:15', '11:30', '13:00', '13:15', '13:30']);
  });

  it('never overlaps existing appointments but allows back-to-back', () => {
    const slots = computeSlots({
      durationMin: 30,
      shop,
      barber,
      busy: [{ start: h(10), end: h(10, 45) }],
    });
    expect(slots).not.toContain(h(9, 45));
    expect(slots).toContain(h(9, 30)); // ends exactly at 10:00
    expect(slots).not.toContain(h(10, 30));
    expect(slots).toContain(h(10, 45)); // starts exactly when the other ends
  });

  it('uses the service duration (long service fits fewer places)', () => {
    const slots = computeSlots({
      durationMin: 60,
      shop,
      barber,
      busy: [{ start: h(10), end: h(10, 30) }],
    });
    expect(fmt(slots)).toEqual(['09:00', '10:30', '10:45', '11:00']);
  });

  it('honors notBeforeMin and rounds up to the next step', () => {
    const slots = computeSlots({ durationMin: 30, shop, barber, busy: [], notBeforeMin: h(10, 7) });
    expect(fmt(slots)[0]).toBe('10:15');
  });

  it('returns nothing when the shop is closed or the barber is off', () => {
    expect(computeSlots({ durationMin: 30, shop: null, barber, busy: [] })).toEqual([]);
    expect(computeSlots({ durationMin: 30, shop, barber: null, busy: [] })).toEqual([]);
  });

  it('returns nothing when the service is longer than the window', () => {
    expect(computeSlots({ durationMin: 240, shop, barber, busy: [] })).toEqual([]);
  });
});

describe('mergeBarberSlots', () => {
  it('lists every free barber per start time, sorted', () => {
    const merged = mergeBarberSlots(
      new Map([
        ['kevin', [h(9), h(9, 15)]],
        ['oscar', [h(9, 15), h(9, 30)]],
      ]),
    );
    expect(merged).toEqual([
      { min: h(9), barberIds: ['kevin'] },
      { min: h(9, 15), barberIds: ['kevin', 'oscar'] },
      { min: h(9, 30), barberIds: ['oscar'] },
    ]);
  });
});
