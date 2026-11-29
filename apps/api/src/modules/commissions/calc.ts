import { Prisma } from '@prisma/client';

type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const ZERO = D(0);

export interface CommissionRule {
  id: string;
  servicioId: string | null;
  type: 'PERCENT' | 'FIXED' | 'MIXED';
  percent: Dec | null;
  fixedAmount: Dec | null;
  productPercent: Dec | null;
}

export interface CommissionLine {
  type: 'SERVICE' | 'PRODUCT';
  servicioId: string | null;
  quantity: number;
  /** Line total after its share of the sale discount. */
  netAmount: Dec;
}

export interface CommissionResult {
  amount: Dec;
  base: Dec;
  /** Snapshot stored with the commission so later rule changes don't rewrite history. */
  snapshot: {
    ruleId: string | null;
    scope: 'SERVICE_EXCEPTION' | 'DEFAULT' | 'PRODUCT' | 'NONE';
    type: CommissionRule['type'] | null;
    percent: string | null;
    fixedAmount: string | null;
  };
}

/**
 * Picks the rule for a line (service exception beats the barber's default rule) and computes it.
 * Rounds to 2 decimals, half-up. Never exceeds the line's net amount, never negative.
 */
export function computeCommission(line: CommissionLine, rules: CommissionRule[]): CommissionResult {
  const base = line.netAmount.lt(0) ? ZERO : line.netAmount;
  const defaultRule = rules.find((r) => r.servicioId === null) ?? null;

  if (line.type === 'PRODUCT') {
    const pct = defaultRule?.productPercent ?? null;
    if (!defaultRule || !pct) return none(base);
    return finish(base, base.mul(pct).div(100), {
      ruleId: defaultRule.id,
      scope: 'PRODUCT',
      type: 'PERCENT',
      percent: pct.toFixed(2),
      fixedAmount: null,
    });
  }

  const exception = line.servicioId
    ? rules.find((r) => r.servicioId === line.servicioId)
    : undefined;
  const rule = exception ?? defaultRule;
  if (!rule) return none(base);

  const pctPart = rule.type !== 'FIXED' && rule.percent ? base.mul(rule.percent).div(100) : ZERO;
  const fixedPart =
    rule.type !== 'PERCENT' && rule.fixedAmount ? rule.fixedAmount.mul(line.quantity) : ZERO;

  return finish(base, pctPart.add(fixedPart), {
    ruleId: rule.id,
    scope: exception ? 'SERVICE_EXCEPTION' : 'DEFAULT',
    type: rule.type,
    percent: rule.percent?.toFixed(2) ?? null,
    fixedAmount: rule.fixedAmount?.toFixed(2) ?? null,
  });
}

/**
 * Splits a sale-level discount across lines proportionally to their totals.
 * The last line absorbs rounding so the parts always sum to the discount exactly.
 */
export function allocateDiscount(lineTotals: Dec[], discount: Dec): Dec[] {
  const subtotal = lineTotals.reduce((a, b) => a.add(b), ZERO);
  if (discount.lte(0) || subtotal.lte(0)) return lineTotals.map(() => ZERO);

  let assigned = ZERO;
  return lineTotals.map((total, i) => {
    if (i === lineTotals.length - 1) return discount.sub(assigned);
    const share = total
      .mul(discount)
      .div(subtotal)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    assigned = assigned.add(share);
    return share;
  });
}

function finish(base: Dec, raw: Dec, snapshot: CommissionResult['snapshot']): CommissionResult {
  let amount = raw.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  if (amount.gt(base)) amount = base;
  if (amount.lt(0)) amount = ZERO;
  return { amount, base, snapshot };
}

function none(base: Dec): CommissionResult {
  return {
    amount: ZERO,
    base,
    snapshot: { ruleId: null, scope: 'NONE', type: null, percent: null, fixedAmount: null },
  };
}
