import { z } from 'zod';
import { ymdSchema } from './booking';

const money = z.coerce
  .number({ invalid_type_error: 'Ingresa un monto' })
  .min(0, 'No puede ser negativo')
  .max(9_999_999, 'Monto demasiado alto')
  .transform((n) => Math.round(n * 100) / 100);

const positiveMoney = money.refine((n) => n > 0, 'Debe ser mayor que 0');

const phone = z
  .string()
  .trim()
  .regex(/^[0-9+\-\s]{8,20}$/, 'Teléfono no válido');

// ---------------- Clientes ----------------

export const clienteSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(80),
  phone: z.union([z.literal(''), phone]).transform((v) => v || null),
  email: z
    .union([z.literal(''), z.string().trim().toLowerCase().email('Correo no válido')])
    .transform((v) => v || null),
  notes: z
    .string()
    .trim()
    .max(500)
    .transform((v) => v || null),
});
export type ClienteInput = z.input<typeof clienteSchema>;

// ---------------- Agenda ----------------

export const adminCitaSchema = z
  .object({
    servicioId: z.string().min(1, 'Elige un servicio'),
    barberId: z.string().min(1, 'Elige un barbero'),
    startsAt: z.string().datetime({ message: 'Elige una hora' }),
    clienteId: z.string().min(1).nullable(),
    cliente: z
      .object({ name: z.string().trim().min(2, 'Ingresa el nombre').max(80), phone })
      .nullable(),
    notes: z.string().trim().max(200).default(''),
  })
  .refine((v) => v.clienteId || v.cliente, {
    message: 'Elige o registra un cliente',
    path: ['clienteId'],
  });
export type AdminCitaInput = z.input<typeof adminCitaSchema>;

export const adminRescheduleSchema = z.object({
  startsAt: z.string().datetime({ message: 'Elige una hora' }),
  barberId: z.string().min(1),
});

export const citaStatusSchema = z.object({
  status: z.enum(['CONFIRMED', 'NO_SHOW']),
});

export const cancelCitaSchema = z.object({
  reason: z.string().trim().max(200).default(''),
});

export const agendaQuerySchema = z.object({
  date: ymdSchema,
  barberId: z.string().min(1).optional(),
});

// ---------------- Ventas / POS ----------------

export const saleItemSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('SERVICE'),
    servicioId: z.string().min(1),
    barberId: z.string().min(1, 'Elige quién atendió'),
    quantity: z.coerce.number().int().min(1).max(20).default(1),
  }),
  z.object({
    type: z.literal('PRODUCT'),
    productoId: z.string().min(1),
    barberId: z.string().min(1).nullable().default(null),
    quantity: z.coerce.number().int().min(1).max(100),
  }),
]);
export type SaleItemInput = z.input<typeof saleItemSchema>;

export const PAYMENT_METHOD_VALUES = ['CASH', 'CARD', 'TRANSFER'] as const;

export const createSaleSchema = z.object({
  citaId: z.string().min(1).nullable().default(null),
  clienteId: z.string().min(1).nullable().default(null),
  items: z.array(saleItemSchema).min(1, 'Agrega al menos un servicio o producto').max(40),
  discount: money.default(0),
  tip: money.default(0),
  payments: z
    .array(
      z.object({
        method: z.enum(PAYMENT_METHOD_VALUES),
        amount: positiveMoney,
        reference: z.string().trim().max(60).nullable().default(null),
      }),
    )
    .min(1, 'Registra el pago')
    .max(3),
  notes: z.string().trim().max(200).default(''),
});
export type CreateSaleInput = z.input<typeof createSaleSchema>;

export const voidSaleSchema = z.object({
  reason: z.string().trim().min(3, 'Explica el motivo').max(200),
});

// ---------------- Caja ----------------

export const openCajaSchema = z.object({ openingAmount: money });

export const cajaMovementSchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  amount: positiveMoney,
  description: z.string().trim().min(3, 'Describe el movimiento').max(120),
});

export const closeCajaSchema = z.object({
  countedAmount: money,
  notes: z.string().trim().max(300).default(''),
});

// ---------------- Gastos ----------------

export const GASTO_CATEGORIES = [
  'Alquiler',
  'Servicios',
  'Insumos',
  'Limpieza',
  'Productos para venta',
  'Mantenimiento',
  'Publicidad',
  'Otros',
] as const;

export const gastoSchema = z.object({
  category: z.enum(GASTO_CATEGORIES),
  description: z.string().trim().min(3, 'Describe el gasto').max(120),
  amount: positiveMoney,
  method: z.enum(PAYMENT_METHOD_VALUES),
  spentAt: ymdSchema,
});
export type GastoInput = z.input<typeof gastoSchema>;

export const rangeQuerySchema = z.object({
  from: ymdSchema,
  to: ymdSchema,
});

// ---------------- Comisiones ----------------

const percent = z.coerce.number().min(0, 'Mínimo 0').max(100, 'Máximo 100');

export const commissionRuleSchema = z
  .object({
    type: z.enum(['PERCENT', 'FIXED', 'MIXED']),
    percent: percent.nullable(),
    fixedAmount: money.nullable(),
  })
  .superRefine((r, ctx) => {
    if (r.type !== 'FIXED' && r.percent === null) {
      ctx.addIssue({ code: 'custom', path: ['percent'], message: 'Ingresa el porcentaje' });
    }
    if (r.type !== 'PERCENT' && r.fixedAmount === null) {
      ctx.addIssue({ code: 'custom', path: ['fixedAmount'], message: 'Ingresa el monto' });
    }
  });

export const commissionRulesSchema = z.object({
  default: commissionRuleSchema,
  productPercent: percent.nullable(),
  exceptions: z
    .array(commissionRuleSchema.and(z.object({ servicioId: z.string().min(1) })))
    .max(50)
    .refine(
      (ex) => new Set(ex.map((e) => e.servicioId)).size === ex.length,
      'Servicio repetido en las excepciones',
    ),
});
export type CommissionRulesInput = z.input<typeof commissionRulesSchema>;

export const payCommissionsSchema = z.object({
  barberId: z.string().min(1),
  /** Pays every pending commission created up to this date (inclusive). */
  upTo: ymdSchema,
});
