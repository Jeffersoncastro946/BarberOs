import { z } from 'zod';

const money = z.coerce
  .number({ invalid_type_error: 'Ingresa un monto' })
  .min(0, 'No puede ser negativo')
  .max(999_999, 'Monto demasiado alto')
  .transform((n) => Math.round(n * 100) / 100);

export const servicioSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(60),
  description: z.string().trim().max(200).nullable().default(null),
  durationMin: z.coerce
    .number()
    .int()
    .min(15, 'Mínimo 15 minutos')
    .max(480, 'Máximo 8 horas')
    .refine((n) => n % 5 === 0, 'Usa múltiplos de 5 minutos'),
  price: money,
  active: z.boolean().default(true),
});
export type ServicioInput = z.infer<typeof servicioSchema>;

export const productoSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(60),
  sku: z.string().trim().max(30).nullable().default(null),
  price: money,
  cost: money.nullable().default(null),
  stock: z.coerce.number().int().min(0, 'No puede ser negativo').max(100_000),
  active: z.boolean().default(true),
});
export type ProductoInput = z.infer<typeof productoSchema>;

export const stockAdjustSchema = z.object({
  delta: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'El ajuste no puede ser 0'),
});
