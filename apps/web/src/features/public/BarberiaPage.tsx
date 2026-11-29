import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, MapPin, Phone } from 'lucide-react';
import { formatHNL, formatMinutes } from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { ApiRequestError } from '@/lib/api';
import { publicApi, type PublicBarberia } from './api';
import { PublicNotFound, PublicShell } from './PublicShell';

const HERO_PHOTO =
  'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1400&q=70';
const TEAM_PHOTO =
  'https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=1200&q=70';

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

/** Collapses consecutive days with equal hours: "Lunes a viernes", "Sábado", "Domingo". */
function groupHours(hours: PublicBarberia['openingHours']) {
  const rows: { label: string; value: string }[] = [];
  let i = 0;
  while (i < MON_FIRST.length) {
    const wd = MON_FIRST[i]!;
    const h = hours.find((x) => x.weekday === wd);
    const value = h ? `${formatMinutes(h.openMin)} a ${formatMinutes(h.closeMin)}` : 'Cerrado';
    let j = i;
    while (j + 1 < MON_FIRST.length) {
      const n = hours.find((x) => x.weekday === MON_FIRST[j + 1]);
      const nv = n ? `${formatMinutes(n.openMin)} a ${formatMinutes(n.closeMin)}` : 'Cerrado';
      if (nv !== value) break;
      j++;
    }
    const first = DAY_NAMES[wd]!;
    const last = DAY_NAMES[MON_FIRST[j]!]!.toLowerCase();
    rows.push({ label: j > i ? `${first} a ${last}` : first, value });
    i = j + 1;
  }
  return rows;
}

export function BarberiaPage() {
  const { slug = '' } = useParams();
  const query = useQuery({ queryKey: ['public', slug], queryFn: () => publicApi.page(slug) });

  if (query.isLoading) return <PageSkeleton />;
  if (query.isError) {
    const missing = query.error instanceof ApiRequestError && query.error.status === 404;
    return (
      <PublicNotFound
        message={missing ? undefined : 'No pudimos cargar la página. Intenta de nuevo.'}
      />
    );
  }

  const { barberia: b, servicios, barbers } = query.data!;
  const bookHref = `/b/${slug}/reservar`;
  const hours = groupHours(b.openingHours);

  return (
    <PublicShell slug={slug} name={b.name} showBook>
      {/* Hero: texto a la izquierda, foto a la derecha. En móvil la foto va arriba. */}
      <section className="mx-auto grid max-w-6xl gap-8 px-4 pt-4 pb-16 sm:px-6 md:grid-cols-[1fr_1.05fr] md:items-center md:gap-12 md:pt-10 md:pb-24">
        <div className="order-2 animate-rise md:order-1">
          <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            {b.name}
          </h1>
          {b.description && (
            <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ink-2">{b.description}</p>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to={bookHref}>
                Reservar cita
                <ArrowRight />
              </Link>
            </Button>
            {b.phone && (
              <Button asChild size="lg" variant="outline">
                <a href={`tel:${b.phone.replace(/[^\d+]/g, '')}`}>
                  <Phone />
                  Llamar
                </a>
              </Button>
            )}
          </div>
        </div>
        <div className="order-1 md:order-2">
          <img
            src={HERO_PHOTO}
            alt={`Interior de ${b.name}`}
            className="aspect-[4/3] w-full rounded-panel object-cover md:aspect-[5/4]"
            fetchPriority="high"
          />
        </div>
      </section>

      {/* Servicios: lista tipo menú, precio alineado a la derecha. */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20">
          <h2 className="text-3xl font-semibold tracking-tight">Servicios</h2>
          <ul className="mt-8 grid gap-x-12 lg:grid-cols-2">
            {servicios.map((s) => (
              <li key={s.id} className="border-b border-line">
                <Link
                  to={`${bookHref}?servicio=${s.id}`}
                  className="group grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-5"
                >
                  <span className="text-lg font-medium group-hover:underline group-hover:underline-offset-4">
                    {s.name}
                  </span>
                  <span className="money text-lg">{formatHNL(s.price)}</span>
                  <span className="text-sm text-muted">
                    {s.description ? `${s.description} ` : ''}
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <Clock className="size-3.5" strokeWidth={1.75} />
                      {s.durationMin} min
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Equipo: foto de herramientas + barberos. */}
      {barbers.length > 0 && (
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-[0.9fr_1fr] md:items-center md:py-24">
          <img
            src={TEAM_PHOTO}
            alt="Máquinas, tijeras y productos sobre la mesa de trabajo"
            loading="lazy"
            className="aspect-[4/3] w-full rounded-panel object-cover"
          />
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Quién te atiende</h2>
            <ul className="mt-8 grid gap-6">
              {barbers.map((br) => (
                <li key={br.id} className="flex items-start gap-4">
                  {br.photoUrl ? (
                    <img
                      src={br.photoUrl}
                      alt=""
                      className="size-14 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid size-14 shrink-0 place-items-center rounded-full bg-ink text-xl font-medium text-bg">
                      {br.name.charAt(0)}
                    </span>
                  )}
                  <div className="min-w-0 pt-1">
                    <p className="text-lg font-medium">{br.name}</p>
                    {br.bio && <p className="mt-0.5 text-ink-2">{br.bio}</p>}
                    <Link
                      to={`${bookHref}?barbero=${br.id}`}
                      className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-accent underline-offset-4 hover:underline"
                    >
                      Reservar con {br.name.split(' ')[0]}
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Visítanos: horario y ubicación. */}
      <section className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:grid-cols-2 md:py-20">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Horario</h2>
            <dl className="mt-6 grid gap-3">
              {hours.map((r) => (
                <div key={r.label} className="flex justify-between gap-6 text-[15px]">
                  <dt className="text-ink-2">{r.label}</dt>
                  <dd className={r.value === 'Cerrado' ? 'text-muted' : 'text-ink'}>{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Cómo llegar</h2>
            <div className="mt-6 grid gap-4 text-[15px]">
              {b.address && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name}, ${b.address}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start gap-3 hover:underline hover:underline-offset-4"
                >
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={1.75} />
                  {b.address}
                </a>
              )}
              {b.phone && (
                <a
                  href={`tel:${b.phone.replace(/[^\d+]/g, '')}`}
                  className="flex items-center gap-3 hover:underline hover:underline-offset-4"
                >
                  <Phone className="size-4 shrink-0 text-muted" strokeWidth={1.75} />
                  {b.phone}
                </a>
              )}
              {b.cancellationHours > 0 && (
                <p className="text-muted">
                  Si no puedes llegar, cancela o cambia tu cita hasta {b.cancellationHours} h antes
                  desde el correo de confirmación.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-20 sm:px-6 md:grid-cols-2" aria-busy>
      <div className="grid content-center gap-4">
        <div className="h-14 w-3/4 animate-pulse rounded-control bg-surface-2" />
        <div className="h-5 w-full animate-pulse rounded-control bg-surface-2" />
        <div className="h-12 w-44 animate-pulse rounded-control bg-surface-2" />
      </div>
      <div className="aspect-[5/4] animate-pulse rounded-panel bg-surface-2" />
    </div>
  );
}
