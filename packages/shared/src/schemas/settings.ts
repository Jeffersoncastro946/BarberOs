import { z } from 'zod';
import { slugSchema } from './auth';

export const openingHoursSchema = z
  .array(
    z
      .object({
        weekday: z.number().int().min(0).max(6),
        openMin: z.number().int().min(0).max(1440),
        closeMin: z.number().int().min(0).max(1440),
      })
      .refine((d) => d.closeMin > d.openMin, 'La hora de cierre debe ser posterior a la apertura'),
  )
  .max(7)
  .refine(
    (days) => new Set(days.map((d) => d.weekday)).size === days.length,
    'Día repetido en el horario',
  );
export type OpeningHours = z.infer<typeof openingHoursSchema>;

export const updateSettingsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  phone: z.string().trim().max(20).nullable(),
  email: z.string().trim().toLowerCase().email('Correo no válido').nullable(),
  address: z.string().trim().max(200).nullable(),
  description: z.string().trim().max(400).nullable(),
  cancellationHours: z.number().int().min(0).max(168),
  openingHours: openingHoursSchema,
});
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
