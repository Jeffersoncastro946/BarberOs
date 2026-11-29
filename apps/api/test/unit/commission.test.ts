import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import {
  allocateDiscount,
  computeCommission,
  type CommissionRule,
} from '../../src/modules/commissions/calc';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

const rule = (r: Partial<CommissionRule> & Pick<CommissionRule, 'type'>): CommissionRule => ({
  id: r.id ?? 'rule',
  servicioId: r.servicioId ?? null,
  type: r.type,
  percent: r.percent ?? null,
  fixedAmount: r.fixedAmount ?? null,
  productPercent: r.productPercent ?? null,
});

const service = (net: number, servicioId = 'corte', quantity = 1) => ({
  type: 'SERVICE' as const,
  servicioId,
  quantity,
  netAmount: D(net),
});

describe('computeCommission', () => {
  it('applies a percentage rule', () => {
    const r = computeCommission(service(220), [rule({ type: 'PERCENT', percent: D(40) })]);
    expect(r.amount.toFixed(2)).toBe('88.00');
    expect(r.snapshot.scope).toBe('DEFAULT');
  });

  it('applies a fixed rule per unit', () => {
    const r = computeCommission(service(360, 'corte', 2), [
      rule({ type: 'FIXED', fixedAmount: D(50) }),
    ]);
    expect(r.amount.toFixed(2)).toBe('100.00');
  });

  it('applies a mixed rule (percent + fixed)', () => {
    const r = computeCommission(service(180), [
      rule({ type: 'MIXED', percent: D(30), fixedAmount: D(20) }),
    ]);
    expect(r.amount.toFixed(2)).toBe('74.00');
  });

  it('prefers the service exception over the default rule', () => {
    const rules = [
      rule({ id: 'def', type: 'PERCENT', percent: D(30) }),
      rule({ id: 'exc', servicioId: 'corte-barba', type: 'FIXED', fixedAmount: D(110) }),
    ];
    const r = computeCommission(service(300, 'corte-barba'), rules);
    expect(r.amount.toFixed(2)).toBe('110.00');
    expect(r.snapshot).toMatchObject({ ruleId: 'exc', scope: 'SERVICE_EXCEPTION' });

    const other = computeCommission(service(180, 'corte'), rules);
    expect(other.snapshot.ruleId).toBe('def');
  });

  it('uses productPercent of the default rule for products', () => {
    const r = computeCommission(
      { type: 'PRODUCT', servicioId: null, quantity: 1, netAmount: D(350) },
      [rule({ type: 'PERCENT', percent: D(40), productPercent: D(10) })],
    );
    expect(r.amount.toFixed(2)).toBe('35.00');
    expect(r.snapshot.scope).toBe('PRODUCT');
  });

  it('pays nothing on products when no product percent is set', () => {
    const r = computeCommission(
      { type: 'PRODUCT', servicioId: null, quantity: 1, netAmount: D(350) },
      [rule({ type: 'PERCENT', percent: D(40) })],
    );
    expect(r.amount.toFixed(2)).toBe('0.00');
  });

  it('pays nothing when the barber has no rules', () => {
    const r = computeCommission(service(180), []);
    expect(r.amount.toFixed(2)).toBe('0.00');
    expect(r.snapshot.scope).toBe('NONE');
  });

  it('never exceeds the line amount', () => {
    const r = computeCommission(service(40), [rule({ type: 'FIXED', fixedAmount: D(110) })]);
    expect(r.amount.toFixed(2)).toBe('40.00');
  });

  it('rounds half-up to cents', () => {
    const r = computeCommission(service(100.05), [rule({ type: 'PERCENT', percent: D(33.33) })]);
    // 100.05 * 0.3333 = 33.346665 -> 33.35
    expect(r.amount.toFixed(2)).toBe('33.35');
  });
});

describe('allocateDiscount', () => {
  it('splits proportionally and sums exactly to the discount', () => {
    const parts = allocateDiscount([D(180), D(120), D(350)], D(50));
    const sum = parts.reduce((a, b) => a.add(b), D(0));
    expect(sum.toFixed(2)).toBe('50.00');
    expect(parts.map((p) => p.toFixed(2))).toEqual(['13.85', '9.23', '26.92']);
  });

  it('returns zeros without discount', () => {
    expect(allocateDiscount([D(100)], D(0)).map((p) => p.toFixed(2))).toEqual(['0.00']);
  });
});
