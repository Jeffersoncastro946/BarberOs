import { z } from 'zod';

export const ymdSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida (yyyy-MM-dd)');

/** "any" = cualquier barbero disponible. */
export const availabilityQuerySchema = z.object({
  servicioId: z.string().min(1),
  barberId: z.union([z.literal('any'), z.string().min(1)]).default('any'),
  date: ymdSchema,
});
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

export const publicBookingSchema = z.object({
  servicioId: z.string().min(1),
  barberId: z.union([z.literal('any'), z.string().min(1)]),
  startsAt: z.string().datetime({ message: 'Hora inválida' }),
  name: z.string().trim().min(2, 'Ingresa tu nombre').max(80),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,20}$/, 'Teléfono no válido'),
  email: z.union([z.literal(''), z.string().trim().toLowerCase().email('Correo no válido')]),
  notes: z.string().trim().max(200).optional().default(''),
});
export type PublicBookingInput = z.infer<typeof publicBookingSchema>;

export const rescheduleSchema = z.object({
  startsAt: z.string().datetime({ message: 'Hora inválida' }),
});

export interface Slot {
  /** ISO instant (UTC). */
  startsAt: string;
  /** Barbers free at this time (ids). */
  barberIds: string[];
}
