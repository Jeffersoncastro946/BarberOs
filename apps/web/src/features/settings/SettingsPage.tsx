import { useEffect } from 'react';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { formatDate, slugSchema } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { ApiRequestError, api, errorMessage } from '@/lib/api';
import { SESSION_KEY } from '@/features/auth/useSession';
import { cn } from '@/lib/utils';

interface Settings {
  name: string;
  slug: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  description: string | null;
  cancellationHours: number;
  openingHours: { weekday: number; openMin: number; closeMin: number }[];
  plan: 'BASICO' | 'PRO';
  estadoSuscripcion: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'CANCELLED';
  trialEndsAt: string | null;
}

// Mon..Sun display order; weekday numbers follow JS (0 = domingo).
const DAYS = [
  [1, 'Lunes'],
  [2, 'Martes'],
  [3, 'Miércoles'],
  [4, 'Jueves'],
  [5, 'Viernes'],
  [6, 'Sábado'],
  [0, 'Domingo'],
] as const;

const toHHmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

const formSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa el nombre').max(80),
  slug: slugSchema,
  phone: z.string().trim().max(20),
  email: z.union([z.literal(''), z.string().trim().email('Correo no válido')]),
  address: z.string().trim().max(200),
  description: z.string().trim().max(400),
  cancellationHours: z.coerce.number().int().min(0, 'Mínimo 0').max(168, 'Máximo 168'),
  days: z
    .array(z.object({ weekday: z.number(), open: z.boolean(), from: z.string(), to: z.string() }))
    .superRefine((days, ctx) => {
      days.forEach((d, i) => {
        if (d.open && toMin(d.to) <= toMin(d.from)) {
          ctx.addIssue({ code: 'custom', path: [i, 'to'], message: 'Cierre antes de apertura' });
        }
      });
    }),
});
type FormValues = z.infer<typeof formSchema>;

const PLAN_LABEL = { BASICO: 'Básico', PRO: 'Pro' } as const;
const STATUS_LABEL = {
  TRIAL: 'Prueba',
  ACTIVE: 'Activa',
  PAST_DUE: 'Pago pendiente',
  CANCELLED: 'Cancelada',
} as const;

function toForm(s: Settings): FormValues {
  return {
    name: s.name,
    slug: s.slug,
    phone: s.phone ?? '',
    email: s.email ?? '',
    address: s.address ?? '',
    description: s.description ?? '',
    cancellationHours: s.cancellationHours,
    days: DAYS.map(([weekday]) => {
      const d = s.openingHours.find((o) => o.weekday === weekday);
      return {
        weekday,
        open: Boolean(d),
        from: toHHmm(d?.openMin ?? 9 * 60),
        to: toHHmm(d?.closeMin ?? 18 * 60),
      };
    }),
  };
}

export function SettingsPage() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get<{ settings: Settings }>('/settings').then((r) => r.settings),
  });

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema) });
  const { fields } = useFieldArray({ control: form.control, name: 'days' });
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isDirty },
  } = form;

  useEffect(() => {
    if (query.data) reset(toForm(query.data));
  }, [query.data, reset]);

  const save = useMutation({
    mutationFn: (v: FormValues) =>
      api.put<{ settings: Settings }>('/settings', {
        name: v.name,
        slug: v.slug,
        phone: v.phone || null,
        email: v.email || null,
        address: v.address || null,
        description: v.description || null,
        cancellationHours: v.cancellationHours,
        openingHours: v.days
          .filter((d) => d.open)
          .map((d) => ({ weekday: d.weekday, openMin: toMin(d.from), closeMin: toMin(d.to) })),
      }),
    onSuccess: ({ settings }) => {
      qc.setQueryData(['settings'], settings);
      qc.invalidateQueries({ queryKey: SESSION_KEY });
      toast.success('Cambios guardados');
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code === 'SLUG_TAKEN') {
        setError('slug', { message: err.message });
      } else {
        toast.error(errorMessage(err));
      }
    },
  });

  if (query.isLoading) {
    return (
      <div className="max-w-4xl" aria-busy>
        <div className="h-8 w-48 animate-pulse rounded-control bg-surface-2" />
        <div className="mt-8 h-72 animate-pulse rounded-panel bg-surface-2" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <div className="max-w-4xl">
        <PageHeader title="Configuración" />
        <div className="rounded-panel border border-line bg-surface p-6">
          <p className="text-danger">{errorMessage(query.error)}</p>
          <Button variant="outline" className="mt-4" onClick={() => query.refetch()}>
            Reintentar
          </Button>
        </div>
      </div>
    );
  }

  const s = query.data;
  const slug = watch('slug');

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="max-w-4xl pb-24">
      <PageHeader
        title="Configuración"
        actions={
          <Button type="submit" loading={save.isPending} disabled={!isDirty}>
            Guardar cambios
          </Button>
        }
      />

      <div className="grid gap-10">
        <Section title="Barbería">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Nombre" htmlFor="name" error={errors.name?.message}>
              <Input {...register('name')} />
            </Field>
            <Field
              label="Enlace público"
              htmlFor="slug"
              error={errors.slug?.message}
              hint={<span className="money">/b/{slug}</span>}
            >
              <Input autoCapitalize="none" spellCheck={false} {...register('slug')} />
            </Field>
            <Field label="Teléfono" htmlFor="phone" error={errors.phone?.message}>
              <Input type="tel" {...register('phone')} />
            </Field>
            <Field label="Correo de contacto" htmlFor="email" error={errors.email?.message}>
              <Input type="email" {...register('email')} />
            </Field>
            <Field label="Dirección" htmlFor="address" className="sm:col-span-2">
              <Input {...register('address')} />
            </Field>
            <Field
              label="Descripción"
              htmlFor="description"
              className="sm:col-span-2"
              hint="Aparece en tu página de reservas. Máximo 400 caracteres."
              error={errors.description?.message}
            >
              <Textarea rows={3} {...register('description')} />
            </Field>
          </div>
        </Section>

        <Section title="Horario general">
          <div className="grid gap-2">
            {fields.map((f, i) => {
              const open = watch(`days.${i}.open`);
              const dayLabel = DAYS[i]![1];
              return (
                <div
                  key={f.id}
                  className="grid grid-cols-[110px_1fr] items-center gap-3 sm:grid-cols-[140px_1fr]"
                >
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                    <Controller
                      control={form.control}
                      name={`days.${i}.open`}
                      render={({ field }) => (
                        <input
                          type="checkbox"
                          checked={field.value}
                          onChange={(e) => field.onChange(e.target.checked)}
                          className="size-4 accent-[var(--accent)]"
                        />
                      )}
                    />
                    {dayLabel}
                  </label>
                  {open ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="time"
                        step={900}
                        aria-label={`${dayLabel}, apertura`}
                        className="w-[132px]"
                        {...register(`days.${i}.from`)}
                      />
                      <span className="text-muted">a</span>
                      <Input
                        type="time"
                        step={900}
                        aria-label={`${dayLabel}, cierre`}
                        aria-invalid={errors.days?.[i]?.to ? true : undefined}
                        className="w-[132px]"
                        {...register(`days.${i}.to`)}
                      />
                      {errors.days?.[i]?.to && (
                        <span className="text-[13px] text-danger">
                          {errors.days[i]?.to?.message}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-sm text-muted">Cerrado</span>
                  )}
                </div>
              );
            })}
          </div>
        </Section>

        <Section title="Política de cancelación">
          <Field
            label="Horas mínimas de anticipación"
            htmlFor="cancellationHours"
            error={errors.cancellationHours?.message}
            hint="Después de este límite, el cliente ya no puede cancelar ni reprogramar desde el correo."
            className="max-w-xs"
          >
            <Input
              type="number"
              min={0}
              max={168}
              inputMode="numeric"
              {...register('cancellationHours')}
            />
          </Field>
        </Section>

        <Section title="Plan">
          <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-3">
            <div>
              <dt className="text-[13px] text-muted">Plan actual</dt>
              <dd className="mt-0.5 font-medium">{PLAN_LABEL[s.plan]}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Suscripción</dt>
              <dd className="mt-0.5">
                <span
                  className={cn(
                    'inline-flex rounded-control px-2 py-0.5 text-sm font-medium',
                    s.estadoSuscripcion === 'ACTIVE' && 'bg-ok-soft text-ok',
                    s.estadoSuscripcion === 'TRIAL' && 'bg-accent-soft text-accent',
                    ['PAST_DUE', 'CANCELLED'].includes(s.estadoSuscripcion) &&
                      'bg-danger-soft text-danger',
                  )}
                >
                  {STATUS_LABEL[s.estadoSuscripcion]}
                </span>
              </dd>
            </div>
            {s.estadoSuscripcion === 'TRIAL' && s.trialEndsAt && (
              <div>
                <dt className="text-[13px] text-muted">Prueba termina</dt>
                <dd className="mt-0.5 font-medium">{formatDate(s.trialEndsAt)}</dd>
              </div>
            )}
          </dl>
          <p className="mt-4 text-sm text-muted">
            La facturación aún no está conectada. El plan se muestra solo como referencia.
          </p>
        </Section>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-5 border-t border-line pt-6 md:grid-cols-[200px_1fr] md:gap-10">
      <h2 className="font-medium">{title}</h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
