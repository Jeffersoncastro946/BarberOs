import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Check, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { formatHNL, formatTime } from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { ApiRequestError, errorMessage } from '@/lib/api';
import { addDaysYmd, longDay, todayYmd, weekdayOfYmd, ymdOf } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { publicApi, type PublicPage } from './api';
import { DayStrip, SlotGrid } from './SlotPicker';
import { PublicNotFound, PublicShell } from './PublicShell';

type Step = 'service' | 'time' | 'details' | 'done';
const STEPS: { key: Exclude<Step, 'done'>; label: string }[] = [
  { key: 'service', label: 'Servicio' },
  { key: 'time', label: 'Barbero y hora' },
  { key: 'details', label: 'Tus datos' },
];

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Ingresa tu nombre').max(80),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,20}$/, 'Ingresa un teléfono válido, por ejemplo 9876-5432'),
  email: z.union([z.literal(''), z.string().trim().email('Correo no válido')]),
  notes: z.string().trim().max(200),
});
type Contact = z.infer<typeof contactSchema>;

function firstOpenDay(page: PublicPage) {
  const open = new Set(page.barberia.openingHours.map((o) => o.weekday));
  let d = todayYmd();
  for (let i = 0; i < 14 && !open.has(weekdayOfYmd(d)); i++) d = addDaysYmd(d, 1);
  return d;
}

export function BookingPage() {
  const { slug = '' } = useParams();
  const [params] = useSearchParams();
  const page = useQuery({ queryKey: ['public', slug], queryFn: () => publicApi.page(slug) });

  if (page.isLoading) {
    return (
      <div
        className="mx-auto mt-24 h-64 max-w-xl animate-pulse rounded-panel bg-surface-2"
        aria-busy
      />
    );
  }
  if (page.isError || !page.data) return <PublicNotFound />;
  return (
    <BookingFlow
      slug={slug}
      page={page.data}
      initialServicio={params.get('servicio')}
      initialBarber={params.get('barbero')}
    />
  );
}

function BookingFlow({
  slug,
  page,
  initialServicio,
  initialBarber,
}: {
  slug: string;
  page: PublicPage;
  initialServicio: string | null;
  initialBarber: string | null;
}) {
  const validServicio = page.servicios.find((s) => s.id === initialServicio)?.id ?? null;
  const validBarber = page.barbers.find((b) => b.id === initialBarber)?.id ?? 'any';

  const [step, setStep] = useState<Step>(validServicio ? 'time' : 'service');
  const [servicioId, setServicioId] = useState<string | null>(validServicio);
  const [barberId, setBarberId] = useState<string>(validBarber);
  const [date, setDate] = useState(() => firstOpenDay(page));
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [result, setResult] = useState<{
    token: string;
    startsAt: string;
    barberId: string;
  } | null>(null);

  const servicio = page.servicios.find((s) => s.id === servicioId) ?? null;
  const openWeekdays = useMemo(
    () => new Set(page.barberia.openingHours.map((o) => o.weekday)),
    [page.barberia.openingHours],
  );

  const slots = useQuery({
    queryKey: ['slots', slug, servicioId, barberId, date],
    queryFn: () => publicApi.availability(slug, servicioId!, barberId, date),
    enabled: step === 'time' && Boolean(servicioId),
    staleTime: 20_000,
  });

  // A slot picked earlier may vanish when barber/day changes.
  useEffect(() => {
    setStartsAt(null);
  }, [barberId, date, servicioId]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  const barberName = (id: string) => page.barbers.find((b) => b.id === id)?.name ?? '';

  const form = useForm<Contact>({
    resolver: zodResolver(contactSchema),
    defaultValues: { name: '', phone: '', email: '', notes: '' },
  });

  const book = useMutation({
    mutationFn: (c: Contact) => publicApi.book(slug, { servicioId, barberId, startsAt, ...c }),
    onSuccess: (r) => {
      setResult({ token: r.token, startsAt: r.booking.startsAt, barberId: r.booking.barberId });
      setStep('done');
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code === 'SLOT_TAKEN') {
        toast.error(err.message);
        setStartsAt(null);
        slots.refetch();
        setStep('time');
      } else toast.error(errorMessage(err));
    },
  });

  if (step === 'done' && result && servicio) {
    return (
      <PublicShell slug={slug} name={page.barberia.name}>
        <div className="mx-auto max-w-xl animate-rise px-4 py-12 sm:py-20">
          <span className="grid size-12 place-items-center rounded-full bg-ok-soft text-ok">
            <Check className="size-6" strokeWidth={2} />
          </span>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight">Tu cita está reservada</h1>
          <Summary
            className="mt-8"
            rows={[
              ['Servicio', servicio.name],
              ['Barbero', barberName(result.barberId)],
              ['Cuándo', `${longDay(ymdOf(result.startsAt))}, ${formatTime(result.startsAt)}`],
              ['Precio', formatHNL(servicio.price)],
              ...(page.barberia.address
                ? [['Dónde', page.barberia.address] as [string, string]]
                : []),
            ]}
          />
          <p className="mt-6 text-ink-2">
            {form.getValues('email')
              ? 'Te enviamos un correo con estos datos y un enlace para cambiar o cancelar la cita.'
              : 'Guarda el siguiente enlace: con él puedes cambiar o cancelar tu cita.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild variant="secondary">
              <Link to={`/reserva/${result.token}`}>Ver mi cita</Link>
            </Button>
            <Button asChild variant="ghost">
              <Link to={`/b/${slug}`}>Volver a {page.barberia.name}</Link>
            </Button>
          </div>
        </div>
      </PublicShell>
    );
  }

  const stepIndex = STEPS.findIndex((s) => s.key === step);
  const back = () => setStep(STEPS[Math.max(0, stepIndex - 1)]!.key);

  return (
    <PublicShell slug={slug} name={page.barberia.name}>
      <div className="mx-auto max-w-2xl px-4 pt-6 pb-32 sm:px-6 sm:pt-10">
        {/* Progreso */}
        <ol className="grid grid-cols-3 gap-2" aria-label="Pasos">
          {STEPS.map((s, i) => (
            <li key={s.key} aria-current={i === stepIndex ? 'step' : undefined}>
              <div className={cn('h-1 rounded-full', i <= stepIndex ? 'bg-ink' : 'bg-line')} />
              <p
                className={cn(
                  'mt-2 text-[13px]',
                  i === stepIndex ? 'font-medium text-ink' : 'text-muted',
                )}
              >
                {s.label}
              </p>
            </li>
          ))}
        </ol>

        {stepIndex > 0 && (
          <button
            onClick={back}
            className="mt-6 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"
          >
            <ArrowLeft className="size-4" />
            Atrás
          </button>
        )}

        {step === 'service' && (
          <section className="mt-8">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              ¿Qué te vas a hacer?
            </h1>
            <div className="mt-6 grid gap-2" role="radiogroup">
              {page.servicios.map((s) => (
                <button
                  key={s.id}
                  role="radio"
                  aria-checked={servicioId === s.id}
                  onClick={() => {
                    setServicioId(s.id);
                    setStep('time');
                  }}
                  className={cn(
                    'grid grid-cols-[1fr_auto] items-center gap-x-4 rounded-panel border bg-surface px-4 py-4 text-left transition-colors hover:border-ink active:translate-y-px',
                    servicioId === s.id ? 'border-ink' : 'border-line',
                  )}
                >
                  <span>
                    <span className="block font-medium">{s.name}</span>
                    <span className="mt-0.5 flex items-center gap-1 text-sm text-muted">
                      <Clock className="size-3.5" strokeWidth={1.75} />
                      {s.durationMin} min
                    </span>
                  </span>
                  <span className="money">{formatHNL(s.price)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 'time' && servicio && (
          <section className="mt-8">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Elige barbero y hora
            </h1>
            <p className="mt-1 text-muted">
              {servicio.name}, {servicio.durationMin} min
            </p>

            <div className="mt-6 flex flex-wrap gap-2" role="radiogroup" aria-label="Barbero">
              {[{ id: 'any', name: 'Cualquiera' }, ...page.barbers].map((b) => (
                <button
                  key={b.id}
                  role="radio"
                  aria-checked={barberId === b.id}
                  onClick={() => setBarberId(b.id)}
                  className={cn(
                    'h-10 rounded-full border px-4 text-sm transition-colors',
                    barberId === b.id
                      ? 'border-ink bg-ink text-bg'
                      : 'border-line bg-surface hover:border-line-strong',
                  )}
                >
                  {b.name}
                </button>
              ))}
            </div>

            <div className="mt-6">
              <DayStrip value={date} onChange={setDate} openWeekdays={openWeekdays} />
            </div>

            <p className="mt-6 mb-3 font-medium first-letter:uppercase">{longDay(date)}</p>
            <SlotGrid
              slots={slots.data}
              loading={slots.isLoading}
              value={startsAt}
              onChange={setStartsAt}
              onNextDay={() => {
                let d = addDaysYmd(date, 1);
                for (let i = 0; i < 7 && !openWeekdays.has(weekdayOfYmd(d)); i++)
                  d = addDaysYmd(d, 1);
                setDate(d);
              }}
            />
            {slots.isError && (
              <p className="mt-3 text-sm text-danger">{errorMessage(slots.error)}</p>
            )}
          </section>
        )}

        {step === 'details' && servicio && startsAt && (
          <section className="mt-8">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Tus datos</h1>
            <Summary
              className="mt-6"
              rows={[
                ['Servicio', `${servicio.name} · ${formatHNL(servicio.price)}`],
                ['Barbero', barberId === 'any' ? 'El primero disponible' : barberName(barberId)],
                ['Cuándo', `${longDay(ymdOf(startsAt))}, ${formatTime(startsAt)}`],
              ]}
            />
            <form
              id="contact"
              onSubmit={form.handleSubmit((c) => book.mutate(c))}
              noValidate
              className="mt-8 grid gap-5"
            >
              <Field label="Nombre" htmlFor="name" error={form.formState.errors.name?.message}>
                <Input autoComplete="name" {...form.register('name')} />
              </Field>
              <Field
                label="Teléfono o WhatsApp"
                htmlFor="phone"
                error={form.formState.errors.phone?.message}
              >
                <Input type="tel" autoComplete="tel" inputMode="tel" {...form.register('phone')} />
              </Field>
              <Field
                label="Correo"
                htmlFor="email"
                error={form.formState.errors.email?.message}
                hint="Opcional. Ahí te llega la confirmación y el enlace para cambiar la cita."
              >
                <Input type="email" autoComplete="email" {...form.register('email')} />
              </Field>
              <Field label="Algo que debamos saber" htmlFor="notes" hint="Opcional">
                <Textarea rows={2} maxLength={200} {...form.register('notes')} />
              </Field>
            </form>
          </section>
        )}
      </div>

      {/* Barra de acción fija: siempre visible en el pulgar. */}
      {(step === 'time' || step === 'details') && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
            <div className="min-w-0 text-sm">
              {startsAt ? (
                <>
                  <p className="truncate font-medium">{formatTime(startsAt)}</p>
                  <p className="truncate text-muted">{servicio?.name}</p>
                </>
              ) : (
                <p className="text-muted">Elige una hora</p>
              )}
            </div>
            {step === 'time' ? (
              // Distinct keys: React must not reuse this element as the submit button,
              // or the same click that advances the step would also submit the empty form.
              <Button
                key="continue"
                type="button"
                size="lg"
                disabled={!startsAt}
                onClick={() => setStep('details')}
              >
                Continuar
              </Button>
            ) : (
              <Button key="submit" size="lg" type="submit" form="contact" loading={book.isPending}>
                Confirmar reserva
              </Button>
            )}
          </div>
        </div>
      )}
    </PublicShell>
  );
}

export function Summary({ rows, className }: { rows: [string, string][]; className?: string }) {
  return (
    <dl
      className={cn('grid gap-3 rounded-panel border border-line bg-surface p-4 sm:p-5', className)}
    >
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[88px_1fr] gap-3 text-[15px]">
          <dt className="text-muted">{k}</dt>
          <dd className="first-letter:uppercase">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
