import { z } from 'zod';
import { passwordSchema } from './auth';

export const createBarberSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(80),
  displayName: z.string().trim().max(40).nullable().default(null),
  email: z.string().trim().toLowerCase().email('Correo no válido'),
  phone: z.string().trim().max(20).nullable().default(null),
  password: passwordSchema,
  bio: z.string().trim().max(200).nullable().default(null),
  commissionPercent: z.coerce.number().min(0).max(100).default(40),
});
export type CreateBarberInput = z.infer<typeof createBarberSchema>;

export const updateBarberSchema = z.object({
  displayName: z.string().trim().max(40).nullable(),
  bio: z.string().trim().max(200).nullable(),
  active: z.boolean(),
});
export type UpdateBarberInput = z.infer<typeof updateBarberSchema>;

const minutes = z.number().int().min(0).max(1440);

export const horarioDaySchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startMin: minutes,
    endMin: minutes,
    breakStartMin: minutes.nullable(),
    breakEndMin: minutes.nullable(),
  })
  .superRefine((d, ctx) => {
    if (d.endMin <= d.startMin) {
      ctx.addIssue({
        code: 'custom',
        path: ['endMin'],
        message: 'La salida debe ser después de la entrada',
      });
    }
    const hasBreak = d.breakStartMin !== null || d.breakEndMin !== null;
    if (!hasBreak) return;
    if (d.breakStartMin === null || d.breakEndMin === null) {
      ctx.addIssue({ code: 'custom', path: ['breakEndMin'], message: 'Completa el descanso' });
      return;
    }
    if (d.breakEndMin <= d.breakStartMin) {
      ctx.addIssue({ code: 'custom', path: ['breakEndMin'], message: 'Descanso inválido' });
    }
    if (d.breakStartMin < d.startMin || d.breakEndMin > d.endMin) {
      ctx.addIssue({
        code: 'custom',
        path: ['breakStartMin'],
        message: 'El descanso debe estar dentro del turno',
      });
    }
  });

export const horarioSchema = z
  .array(horarioDaySchema)
  .max(7)
  .refine((days) => new Set(days.map((d) => d.weekday)).size === days.length, 'Día repetido');
export type HorarioInput = z.infer<typeof horarioSchema>;
