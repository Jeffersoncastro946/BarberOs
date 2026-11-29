import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { addDaysYmd, localToUtc, utcToLocalYmd } from '../../lib/time';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const ZERO = D(0);
const sum = (xs: Prisma.Decimal[]) => xs.reduce((a, x) => a.add(x), ZERO);
const money = (d: Prisma.Decimal) => d.toFixed(2);

/** [from, to] inclusive local days → UTC half-open interval. */
export const dayRange = (from: string, to: string) => ({
  gte: localToUtc(from, 0),
  lt: localToUtc(addDaysYmd(to, 1), 0),
});

/** Every local day from..to inclusive. */
function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysYmd(d, 1)) out.push(d);
  return out;
}

/**
 * Income counts valid sales only: kind SALE with status PAID. A voided sale and its reversal
 * both drop out, whatever day the void happened, so every figure here agrees with each other.
 */
const validSales = (barberiaId: string, from: string, to: string) =>
  ({
    barberiaId,
    kind: 'SALE',
    status: 'PAID',
    createdAt: dayRange(from, to),
  }) satisfies Prisma.VentaWhereInput;

export async function dailyIncome(barberiaId: string, from: string, to: string) {
  const ventas = await prisma.venta.findMany({
    where: validSales(barberiaId, from, to),
    select: { createdAt: true, total: true },
  });
  const byDay = new Map(daysBetween(from, to).map((d) => [d, { total: ZERO, count: 0 }]));
  for (const v of ventas) {
    const slot = byDay.get(utcToLocalYmd(v.createdAt));
    if (slot) {
      slot.total = slot.total.add(v.total);
      slot.count += 1;
    }
  }
  return [...byDay].map(([date, s]) => ({ date, income: money(s.total), sales: s.count }));
}

async function incomeOf(barberiaId: string, from: string, to: string) {
  const agg = await prisma.venta.aggregate({
    where: validSales(barberiaId, from, to),
    _sum: { total: true },
    _count: true,
  });
  return { income: agg._sum.total ?? ZERO, sales: agg._count };
}

async function citasByStatus(barberiaId: string, from: string, to: string, barberId?: string) {
  const rows = await prisma.cita.groupBy({
    by: ['status'],
    where: { barberiaId, startsAt: dayRange(from, to), ...(barberId ? { barberId } : {}) },
    _count: true,
  });
  const out = { PENDING: 0, CONFIRMED: 0, COMPLETED: 0, CANCELLED: 0, NO_SHOW: 0 };
  for (const r of rows) out[r.status] = r._count;
  return out;
}

export async function dashboard(barberiaId: string, now = new Date()) {
  const today = utcToLocalYmd(now);
  const monthStart = `${today.slice(0, 8)}01`;
  // Same stretch of last month (1st to the same day number), for a fair comparison.
  const [y, m] = today.split('-').map(Number) as [number, number];
  const prevStart = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
  const prevLastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const prevEnd = `${prevStart.slice(0, 8)}${String(Math.min(Number(today.slice(8)), prevLastDay)).padStart(2, '0')}`;

  const [
    todayIncome,
    monthIncome,
    prevIncome,
    citasToday,
    citasMonth,
    series,
    upcoming,
    caja,
    lowStock,
  ] = await Promise.all([
    incomeOf(barberiaId, today, today),
    incomeOf(barberiaId, monthStart, today),
    incomeOf(barberiaId, prevStart, prevEnd),
    citasByStatus(barberiaId, today, today),
    citasByStatus(barberiaId, monthStart, today),
    dailyIncome(barberiaId, addDaysYmd(today, -29), today),
    prisma.cita.findMany({
      where: {
        barberiaId,
        status: { in: ['PENDING', 'CONFIRMED'] },
        startsAt: { gte: now, lt: localToUtc(addDaysYmd(today, 1), 0) },
      },
      orderBy: { startsAt: 'asc' },
      take: 6,
      select: {
        id: true,
        startsAt: true,
        status: true,
        serviceNameApplied: true,
        cliente: { select: { name: true } },
        barber: { select: { displayName: true, usuario: { select: { name: true } } } },
      },
    }),
    prisma.caja.findFirst({
      where: { barberiaId, status: 'OPEN' },
      select: { id: true, openedAt: true },
    }),
    prisma.producto.findMany({
      where: { barberiaId, deletedAt: null, active: true, stock: { lte: 5 } },
      orderBy: { stock: 'asc' },
      take: 5,
      select: { id: true, name: true, stock: true },
    }),
  ]);

  return {
    today: { date: today, income: money(todayIncome.income), sales: todayIncome.sales },
    month: {
      income: money(monthIncome.income),
      sales: monthIncome.sales,
      previousIncome: money(prevIncome.income),
    },
    citasToday,
    citasMonth,
    series,
    upcoming: upcoming.map((c) => ({
      id: c.id,
      startsAt: c.startsAt,
      status: c.status,
      service: c.serviceNameApplied,
      cliente: c.cliente.name,
      barber: c.barber.displayName ?? c.barber.usuario.name,
    })),
    cajaOpen: caja !== null,
    lowStock,
  };
}

export async function periodReport(barberiaId: string, from: string, to: string) {
  const range = dayRange(from, to);
  const [ventas, gastos, comisiones, barbers, citas] = await Promise.all([
    prisma.venta.findMany({
      where: validSales(barberiaId, from, to),
      select: {
        total: true,
        discount: true,
        tip: true,
        pagos: { select: { method: true, amount: true } },
        items: {
          select: {
            type: true,
            servicioId: true,
            productoId: true,
            barberId: true,
            description: true,
            quantity: true,
            lineTotal: true,
            producto: { select: { cost: true } },
          },
        },
      },
    }),
    prisma.gasto.findMany({
      where: { barberiaId, deletedAt: null, spentAt: range },
      select: { category: true, amount: true },
    }),
    prisma.comision.findMany({
      where: { barberiaId, status: { in: ['PENDING', 'PAID'] }, createdAt: range },
      select: { barberId: true, amount: true },
    }),
    prisma.membresia.findMany({
      where: { barberiaId, role: 'BARBER', deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true, displayName: true, usuario: { select: { name: true } } },
    }),
    citasByStatus(barberiaId, from, to),
  ]);

  const items = ventas.flatMap((v) => v.items);
  const services = items.filter((i) => i.type === 'SERVICE');
  const products = items.filter((i) => i.type === 'PRODUCT');

  const income = sum(ventas.map((v) => v.total));
  const tips = sum(ventas.map((v) => v.tip));
  const discounts = sum(ventas.map((v) => v.discount));
  const commissionTotal = sum(comisiones.map((c) => c.amount));
  const expenseTotal = sum(gastos.map((g) => g.amount));
  // Current catalog cost: sale lines don't snapshot cost in the MVP (see decisiones.md).
  const productCost = sum(products.map((i) => (i.producto?.cost ?? ZERO).mul(i.quantity)));
  const profit = income.sub(tips).sub(commissionTotal).sub(productCost).sub(expenseTotal);

  const ranking = (lines: typeof items, key: (i: (typeof items)[number]) => string | null) => {
    const map = new Map<string, { name: string; quantity: number; revenue: Prisma.Decimal }>();
    for (const i of lines) {
      const k = key(i) ?? i.description;
      const row = map.get(k) ?? { name: i.description, quantity: 0, revenue: ZERO };
      row.quantity += i.quantity;
      row.revenue = row.revenue.add(i.lineTotal);
      map.set(k, row);
    }
    return [...map.values()]
      .sort((a, b) => b.revenue.cmp(a.revenue))
      .slice(0, 8)
      .map((r) => ({ ...r, revenue: money(r.revenue) }));
  };

  const byCategory = new Map<string, Prisma.Decimal>();
  for (const g of gastos)
    byCategory.set(g.category, (byCategory.get(g.category) ?? ZERO).add(g.amount));

  return {
    range: { from, to },
    summary: {
      income: money(income),
      sales: ventas.length,
      averageTicket: money(ventas.length ? income.div(ventas.length) : ZERO),
      tips: money(tips),
      discounts: money(discounts),
      servicesRevenue: money(sum(services.map((i) => i.lineTotal))),
      productsRevenue: money(sum(products.map((i) => i.lineTotal))),
      commissions: money(commissionTotal),
      productCost: money(productCost),
      expenses: money(expenseTotal),
      profit: money(profit),
    },
    byMethod: (['CASH', 'CARD', 'TRANSFER'] as const).map((method) => ({
      method,
      amount: money(
        sum(
          ventas
            .flatMap((v) => v.pagos)
            .filter((p) => p.method === method)
            .map((p) => p.amount),
        ),
      ),
    })),
    series: await dailyIncome(barberiaId, from, to),
    topServices: ranking(services, (i) => i.servicioId),
    topProducts: ranking(products, (i) => i.productoId),
    byBarber: barbers.map((b) => {
      const mine = services.filter((i) => i.barberId === b.id);
      return {
        barberId: b.id,
        name: b.displayName ?? b.usuario.name,
        services: mine.reduce((a, i) => a + i.quantity, 0),
        revenue: money(sum(mine.map((i) => i.lineTotal))),
        commissions: money(sum(comisiones.filter((c) => c.barberId === b.id).map((c) => c.amount))),
      };
    }),
    expensesByCategory: [...byCategory]
      .sort((a, b) => b[1].cmp(a[1]))
      .map(([category, amount]) => ({ category, amount: money(amount) })),
    citas,
  };
}
