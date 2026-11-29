/**
 * Seed de demostración: una barbería completa con dos barberos, catálogo, clientes,
 * dos semanas de citas cobradas (con caja, pagos y comisiones) y citas próximas.
 * Idempotente: borra y recrea la barbería "la-cuadra".
 */
import { Prisma, PrismaClient, type PaymentMethod } from '@prisma/client';
import { hashPassword } from '../src/lib/password';
import { addDaysYmd, localToUtc, utcToLocalYmd, weekdayOf } from '../src/lib/time';
import { allocateDiscount, computeCommission } from '../src/modules/commissions/calc';

const prisma = new PrismaClient();
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

const SLUG = 'la-cuadra';
const DEMO_PASSWORD = 'Barberos2026!';

// PRNG determinista para que el seed produzca siempre el mismo historial.
let seed = 20261102;
const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;

async function main() {
  await prisma.barberia.deleteMany({ where: { slug: SLUG } });
  await prisma.usuario.deleteMany({
    where: { email: { in: ['marvin@lacuadra.hn', 'kevin@lacuadra.hn', 'oscar@lacuadra.hn'] } },
  });

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const barberia = await prisma.barberia.create({
    data: {
      name: 'La Cuadra Barbería',
      slug: SLUG,
      phone: '+504 2232-4187',
      email: 'hola@lacuadra.hn',
      address: 'Col. Palmira, Av. República de Chile, Tegucigalpa',
      description: 'Cortes clásicos y fades con cita. Atendemos de lunes a sábado.',
      cancellationHours: 3,
      openingHours: [1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        openMin: 9 * 60,
        closeMin: weekday === 6 ? 17 * 60 : 19 * 60,
      })),
      plan: 'PRO',
      estadoSuscripcion: 'ACTIVE',
    },
  });
  const bid = barberia.id;

  const [owner, kevin, oscar] = await Promise.all(
    [
      { email: 'marvin@lacuadra.hn', name: 'Marvin Zelaya', phone: '+504 9812-3340' },
      { email: 'kevin@lacuadra.hn', name: 'Kevin Andino', phone: '+504 3365-0921' },
      { email: 'oscar@lacuadra.hn', name: 'Óscar Mejía', phone: '+504 9744-1876' },
    ].map((u) => prisma.usuario.create({ data: { ...u, passwordHash } })),
  );

  await prisma.membresia.create({
    data: { barberiaId: bid, usuarioId: owner!.id, role: 'OWNER' },
  });
  const kevinM = await prisma.membresia.create({
    data: {
      barberiaId: bid,
      usuarioId: kevin!.id,
      role: 'BARBER',
      displayName: 'Kevin',
      bio: 'Fades y diseños. Seis años detrás de la silla.',
    },
  });
  const oscarM = await prisma.membresia.create({
    data: {
      barberiaId: bid,
      usuarioId: oscar!.id,
      role: 'BARBER',
      displayName: 'Óscar',
      bio: 'Corte clásico, navaja y arreglo de barba.',
    },
  });
  const barbers = [kevinM, oscarM];

  // Horarios: Kevin entra temprano, Óscar cubre la tarde; ambos con almuerzo.
  for (const weekday of [1, 2, 3, 4, 5, 6]) {
    const sat = weekday === 6;
    await prisma.horarioBarbero.createMany({
      data: [
        {
          barberiaId: bid,
          barberId: kevinM.id,
          weekday,
          startMin: 9 * 60,
          endMin: sat ? 15 * 60 : 17 * 60,
          breakStartMin: 12 * 60,
          breakEndMin: 13 * 60,
        },
        {
          barberiaId: bid,
          barberId: oscarM.id,
          weekday,
          startMin: sat ? 9 * 60 : 11 * 60,
          endMin: sat ? 17 * 60 : 19 * 60,
          breakStartMin: 14 * 60,
          breakEndMin: 14 * 60 + 45,
        },
      ],
    });
  }

  const servicioData = [
    {
      name: 'Corte clásico',
      durationMin: 30,
      price: 180,
      description: 'Tijera y máquina, lavado incluido.',
    },
    { name: 'Fade', durationMin: 45, price: 220, description: 'Degradado bajo, medio o alto.' },
    {
      name: 'Arreglo de barba',
      durationMin: 20,
      price: 120,
      description: 'Perfilado con navaja y toalla caliente.',
    },
    { name: 'Corte y barba', durationMin: 60, price: 300, description: 'El servicio completo.' },
    { name: 'Corte niño', durationMin: 30, price: 150, description: 'Hasta 12 años.' },
  ];
  const servicios = [];
  for (const [i, s] of servicioData.entries()) {
    servicios.push(
      await prisma.servicio.create({
        data: { ...s, price: D(s.price), barberiaId: bid, sortOrder: i },
      }),
    );
  }
  const corteYBarba = servicios[3]!;

  const productos = await Promise.all(
    [
      // Stock inicial antes del historial: queda 1 producto bajo para mostrar la alerta.
      { name: 'Pomada mate', sku: 'POM-MAT', price: 350, cost: 190, stock: 30 },
      { name: 'Aceite para barba', sku: 'ACE-BAR', price: 280, cost: 140, stock: 24 },
      { name: 'Shampoo anticaspa', sku: 'SHA-ANT', price: 240, cost: 115, stock: 26 },
      { name: 'Cera en polvo', sku: 'CER-POL', price: 310, cost: 160, stock: 10 },
    ].map((p) =>
      prisma.producto.create({
        data: { ...p, price: D(p.price), cost: D(p.cost), barberiaId: bid },
      }),
    ),
  );
  const stockLeft = new Map(productos.map((p) => [p.id, p.stock]));

  // Comisiones: Kevin 40 %; Óscar mixto 30 % + L 20 por servicio, excepción fija en Corte y barba.
  await prisma.reglaComision.createMany({
    data: [
      {
        barberiaId: bid,
        barberId: kevinM.id,
        type: 'PERCENT',
        percent: D(40),
        productPercent: D(10),
      },
      {
        barberiaId: bid,
        barberId: oscarM.id,
        type: 'MIXED',
        percent: D(30),
        fixedAmount: D(20),
        productPercent: D(10),
      },
      {
        barberiaId: bid,
        barberId: oscarM.id,
        servicioId: corteYBarba.id,
        type: 'FIXED',
        fixedAmount: D(110),
      },
    ],
  });
  const rulesByBarber = new Map(
    await Promise.all(
      barbers.map(
        async (b) =>
          [b.id, await prisma.reglaComision.findMany({ where: { barberId: b.id } })] as const,
      ),
    ),
  );

  const clienteData = [
    ['Luis Fernando Ávila', '+504 9921-4410'],
    ['José Ramón Cálix', '+504 3187-2206'],
    ['Carlos Eduardo Banegas', '+504 9654-7731'],
    ['Daniel Alejandro Funes', '+504 8870-3349'],
    ['Andrés Pineda', '+504 9433-0187'],
    ['Héctor Osorto', '+504 3302-9915'],
    ['Wilmer Castellanos', '+504 9576-2264'],
    ['Erick Matamoros', '+504 8812-6043'],
    ['Allan Rivera', '+504 9709-5528'],
    ['Juan Pablo Discua', '+504 3241-8870'],
    ['Mario Sierra', '+504 9188-3402'],
    ['Fernando Lagos', '+504 3399-1157'],
  ] as const;
  const clientes = await Promise.all(
    clienteData.map(([name, phone], i) =>
      prisma.cliente.create({
        data: {
          barberiaId: bid,
          name,
          phone,
          email: i % 3 === 0 ? `${name.split(' ')[0]!.toLowerCase()}.${i}@correo.hn` : null,
        },
      }),
    ),
  );

  const today = utcToLocalYmd(new Date());
  const methods: PaymentMethod[] = ['CASH', 'CASH', 'CASH', 'CARD', 'TRANSFER'];

  // ---- Historial: 14 días pasados, cada día con su caja abierta y cerrada ----
  for (let offset = -14; offset <= -1; offset++) {
    const day = addDaysYmd(today, offset);
    const weekday = weekdayOf(day);
    if (weekday === 0) continue;

    const caja = await prisma.caja.create({
      data: {
        barberiaId: bid,
        openingAmount: D(500),
        openedById: owner!.id,
        openedAt: localToUtc(day, 8 * 60 + 50),
      },
    });
    let cashIn = D(0);
    let cashOut = D(0);

    for (const barber of barbers) {
      const horario = await prisma.horarioBarbero.findUniqueOrThrow({
        where: { barberId_weekday: { barberId: barber.id, weekday } },
      });
      let cursor = horario.startMin;
      while (cursor < horario.endMin) {
        const servicio = pick(servicios);
        const end = cursor + servicio.durationMin;
        const overlapsBreak =
          horario.breakStartMin !== null &&
          horario.breakEndMin !== null &&
          cursor < horario.breakEndMin &&
          end > horario.breakStartMin;
        if (overlapsBreak) {
          cursor = horario.breakEndMin!;
          continue;
        }
        if (end > horario.endMin) break;

        const roll = rand();
        if (roll < 0.3) {
          cursor += 15; // hueco libre
          continue;
        }

        const cliente = pick(clientes);
        const startsAt = localToUtc(day, cursor);
        const endsAt = localToUtc(day, end);
        const status = roll < 0.36 ? 'CANCELLED' : roll < 0.39 ? 'NO_SHOW' : 'COMPLETED';

        const cita = await prisma.cita.create({
          data: {
            barberiaId: bid,
            clienteId: cliente.id,
            barberId: barber.id,
            servicioId: servicio.id,
            startsAt,
            endsAt,
            status,
            source: rand() < 0.55 ? 'PUBLIC' : 'ADMIN',
            serviceNameApplied: servicio.name,
            priceApplied: servicio.price,
            durationApplied: servicio.durationMin,
            cancelledAt: status === 'CANCELLED' ? new Date(startsAt.getTime() - 86_400_000) : null,
            cancelReason: status === 'CANCELLED' ? 'Cancelada por el cliente' : null,
          },
        });

        if (status === 'COMPLETED') {
          // Solo se venden productos con existencias (el stock nunca baja de 0).
          const inStock = productos.filter((p) => (stockLeft.get(p.id) ?? 0) > 0);
          const withProduct = rand() < 0.15 && inStock.length > 0 ? pick(inStock) : null;
          if (withProduct) stockLeft.set(withProduct.id, stockLeft.get(withProduct.id)! - 1);
          const lines = [
            {
              type: 'SERVICE' as const,
              servicioId: servicio.id,
              productoId: null,
              description: servicio.name,
              unitPrice: servicio.price,
              quantity: 1,
              durationMin: servicio.durationMin,
            },
            ...(withProduct
              ? [
                  {
                    type: 'PRODUCT' as const,
                    servicioId: null,
                    productoId: withProduct.id,
                    description: withProduct.name,
                    unitPrice: withProduct.price,
                    quantity: 1,
                    durationMin: null,
                  },
                ]
              : []),
          ];
          const totals = lines.map((l) => l.unitPrice.mul(l.quantity));
          const subtotal = totals.reduce((a, b) => a.add(b), D(0));
          const discount = rand() < 0.1 ? D(20) : D(0);
          const tip = rand() < 0.25 ? D(pick([20, 30, 50])) : D(0);
          const total = subtotal.sub(discount).add(tip);
          const method = pick(methods);
          const shares = allocateDiscount(totals, discount);
          const { ventaSeq } = await prisma.barberia.update({
            where: { id: bid },
            data: { ventaSeq: { increment: 1 } },
            select: { ventaSeq: true },
          });

          const venta = await prisma.venta.create({
            data: {
              barberiaId: bid,
              number: ventaSeq,
              citaId: cita.id,
              clienteId: cliente.id,
              barberId: barber.id,
              cajaId: caja.id,
              subtotal,
              discount,
              tip,
              total,
              createdById: owner!.id,
              createdAt: endsAt,
              pagos: { create: { barberiaId: bid, method, amount: total, createdAt: endsAt } },
            },
          });

          for (const [i, l] of lines.entries()) {
            const item = await prisma.ventaItem.create({
              data: {
                barberiaId: bid,
                ventaId: venta.id,
                barberId: barber.id,
                type: l.type,
                servicioId: l.servicioId,
                productoId: l.productoId,
                description: l.description,
                unitPrice: l.unitPrice,
                quantity: l.quantity,
                durationMin: l.durationMin,
                lineTotal: totals[i]!,
              },
            });
            const c = computeCommission(
              {
                type: l.type,
                servicioId: l.servicioId,
                quantity: l.quantity,
                netAmount: totals[i]!.sub(shares[i]!),
              },
              rulesByBarber.get(barber.id) ?? [],
            );
            if (c.amount.gt(0)) {
              await prisma.comision.create({
                data: {
                  barberiaId: bid,
                  barberId: barber.id,
                  ventaId: venta.id,
                  ventaItemId: item.id,
                  baseAmount: c.base,
                  amount: c.amount,
                  ruleSnapshot: c.snapshot,
                  // Lo de la semana pasada ya se pagó.
                  status: offset < -7 ? 'PAID' : 'PENDING',
                  paidAt: offset < -7 ? localToUtc(addDaysYmd(today, -7), 18 * 60) : null,
                  createdAt: endsAt,
                },
              });
            }
            if (l.productoId) {
              await prisma.producto.update({
                where: { id: l.productoId },
                data: { stock: { decrement: l.quantity } },
              });
            }
          }

          if (method === 'CASH') {
            cashIn = cashIn.add(total);
            await prisma.movimientoCaja.create({
              data: {
                barberiaId: bid,
                cajaId: caja.id,
                type: 'INCOME',
                source: 'SALE',
                amount: total,
                description: `Venta #${ventaSeq}`,
                ventaId: venta.id,
                createdById: owner!.id,
                createdAt: endsAt,
              },
            });
          }
        }
        cursor = end;
      }
    }

    // Un gasto pagado de caja cada tantos días.
    if (rand() < 0.4) {
      const g = pick([
        { category: 'Insumos', description: 'Navajas desechables y talco', amount: 185 },
        { category: 'Limpieza', description: 'Desinfectante y toallas', amount: 240 },
        { category: 'Servicios', description: 'Recarga de agua purificada', amount: 90 },
      ]);
      const spentAt = localToUtc(day, 13 * 60);
      const gasto = await prisma.gasto.create({
        data: {
          barberiaId: bid,
          category: g.category,
          description: g.description,
          amount: D(g.amount),
          method: 'CASH',
          spentAt,
          cajaId: caja.id,
          createdById: owner!.id,
        },
      });
      cashOut = cashOut.add(g.amount);
      await prisma.movimientoCaja.create({
        data: {
          barberiaId: bid,
          cajaId: caja.id,
          type: 'EXPENSE',
          source: 'EXPENSE',
          amount: D(g.amount),
          description: g.description,
          gastoId: gasto.id,
          createdById: owner!.id,
          createdAt: spentAt,
        },
      });
    }

    const expected = caja.openingAmount.add(cashIn).sub(cashOut);
    const counted = rand() < 0.2 ? expected.sub(pick([10, 20, 50])) : expected;
    await prisma.caja.update({
      where: { id: caja.id },
      data: {
        status: 'CLOSED',
        closedById: owner!.id,
        closedAt: localToUtc(day, 19 * 60 + 15),
        expectedAmount: expected,
        countedAmount: counted,
        difference: counted.sub(expected),
      },
    });
  }

  // Un gasto que no pasa por caja (transferencia).
  await prisma.gasto.create({
    data: {
      barberiaId: bid,
      category: 'Alquiler',
      description: 'Alquiler del local, mes en curso',
      amount: D(9500),
      method: 'TRANSFER',
      spentAt: localToUtc(addDaysYmd(today, -10), 10 * 60),
      createdById: owner!.id,
    },
  });

  // ---- Citas próximas: hoy y los próximos 6 días ----
  for (let offset = 0; offset <= 6; offset++) {
    const day = addDaysYmd(today, offset);
    const weekday = weekdayOf(day);
    if (weekday === 0) continue;
    for (const barber of barbers) {
      const horario = await prisma.horarioBarbero.findUniqueOrThrow({
        where: { barberId_weekday: { barberId: barber.id, weekday } },
      });
      const slots = [horario.startMin + 60, horario.startMin + 150, horario.endMin - 90];
      for (const startMin of slots) {
        if (rand() < 0.35) continue;
        const servicio = pick(servicios.slice(0, 4));
        const end = startMin + servicio.durationMin;
        const hitsBreak =
          horario.breakStartMin !== null &&
          startMin < horario.breakEndMin! &&
          end > horario.breakStartMin;
        if (hitsBreak || end > horario.endMin) continue;
        await prisma.cita.create({
          data: {
            barberiaId: bid,
            clienteId: pick(clientes).id,
            barberId: barber.id,
            servicioId: servicio.id,
            startsAt: localToUtc(day, startMin),
            endsAt: localToUtc(day, end),
            status: rand() < 0.3 ? 'PENDING' : 'CONFIRMED',
            source: rand() < 0.6 ? 'PUBLIC' : 'ADMIN',
            serviceNameApplied: servicio.name,
            priceApplied: servicio.price,
            durationApplied: servicio.durationMin,
          },
        });
      }
    }
  }

  const counts = await Promise.all([
    prisma.cita.count({ where: { barberiaId: bid } }),
    prisma.venta.count({ where: { barberiaId: bid } }),
    prisma.comision.count({ where: { barberiaId: bid } }),
  ]);
  console.log(
    `Seed listo: ${barberia.name} (/b/${SLUG}) · ${counts[0]} citas, ${counts[1]} ventas, ${counts[2]} comisiones`,
  );
  console.log(`Usuarios demo (contraseña: ${DEMO_PASSWORD}):`);
  console.log('  Propietario  marvin@lacuadra.hn');
  console.log('  Barbero      kevin@lacuadra.hn');
  console.log('  Barbero      oscar@lacuadra.hn');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
