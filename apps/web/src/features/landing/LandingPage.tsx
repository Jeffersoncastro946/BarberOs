import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Banknote,
  CalendarCheck,
  Check,
  ChevronDown,
  Mail,
  Menu,
  MessageCircle,
  Package,
  Percent,
  Receipt,
  Smartphone,
  X,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Buzón de ventas que recibe las solicitudes del formulario de contacto. */
const SALES_EMAIL = 'ventas@barberos.hn';
/** Barbería del seed de demostración (apps/api/prisma/seed.ts). */
const DEMO_SLUG = 'la-cuadra';

const HERO_PHOTO =
  'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=1400&q=70';

const NAV = [
  { href: '#funciones', label: 'Funciones' },
  { href: '#como-funciona', label: 'Cómo funciona' },
  { href: '#casos', label: 'Casos de éxito' },
  { href: '#precios', label: 'Precios' },
  { href: '#preguntas', label: 'Preguntas' },
];

const lempiras = (n: number) =>
  'L' + n.toLocaleString('es-HN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

export function LandingPage() {
  useEffect(() => {
    document.title = 'BarberOS · Citas, caja y comisiones para barberías en Honduras';
    return () => {
      document.title = 'BarberOS';
    };
  }, []);

  return (
    <div className="min-h-[100dvh] bg-bg text-ink">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2"
      >
        Saltar al contenido
      </a>
      <Header />
      <main id="contenido">
        <Hero />
        <TrustBar />
        <Problem />
        <Features />
        <HowItWorks />
        <Comparison />
        <SuccessStories />
        <Pricing />
        <Faq />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}

/* ------------------------------------------------------------------ Header */

function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b transition-colors',
        scrolled ? 'border-line bg-bg/85 backdrop-blur' : 'border-transparent bg-bg',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <a href="#" aria-label="BarberOS, inicio">
          <Logo />
        </a>

        <nav aria-label="Principal" className="hidden items-center gap-6 lg:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="text-sm text-ink-2 hover:text-ink">
              {n.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <Button asChild variant="ghost" size="sm">
            <Link to="/login">Entrar</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/login?demo=1">Ver demo</Link>
          </Button>
          <Button asChild size="sm">
            <a href="#contacto">Solicitar prueba</a>
          </Button>
        </div>

        <button
          type="button"
          className="grid size-10 place-items-center rounded-control text-ink-2 hover:bg-surface-2 lg:hidden"
          aria-expanded={open}
          aria-controls="menu-movil"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open && (
        <div id="menu-movil" className="border-t border-line bg-bg px-4 pt-2 pb-5 lg:hidden">
          <nav aria-label="Móvil" className="grid">
            {NAV.map((n) => (
              <a
                key={n.href}
                href={n.href}
                onClick={() => setOpen(false)}
                className="border-b border-line py-3 text-[15px]"
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="mt-4 grid gap-2">
            <Button asChild size="lg">
              <a href="#contacto" onClick={() => setOpen(false)}>
                Solicitar prueba gratis
              </a>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to="/login?demo=1">Ver demo</Link>
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}

/* -------------------------------------------------------------------- Hero */

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-20 lg:pb-24">
        <div className="animate-rise">
          <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[13px] text-ink-2">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            Hecho en Honduras para barberías
          </p>
          <h1 className="mt-5 text-[40px] leading-[1.05] font-semibold tracking-tight text-balance sm:text-[52px]">
            Deja de perder cortes. Tus clientes reservan solos.
          </h1>
          <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">
            BarberOS junta en un solo lugar las reservas en línea, el punto de venta, la caja, las
            comisiones y el inventario. En lempiras, desde el teléfono y sin pelear las cuentas al
            final del día.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <a href="#contacto">
                Prueba 14 días gratis <ArrowRight />
              </a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/login?demo=1">Ver demo en vivo</Link>
            </Button>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
            {[
              'Sin tarjeta de crédito',
              'Pago en efectivo o transferencia',
              'Desde L399 al mes',
            ].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <Check className="size-4 text-ok" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>

        <HeroVisual />
      </div>
    </section>
  );
}

/** Foto de barbería con una tarjeta de agenda encima, hecha con la misma UI de la app. */
function HeroVisual() {
  const citas = [
    { hora: '9:00', cliente: 'José Martínez', servicio: 'Fade + barba', barbero: 'Kevin' },
    { hora: '9:45', cliente: 'Luis Herrera', servicio: 'Corte clásico', barbero: 'Óscar' },
    { hora: '10:30', cliente: 'Daniel Paz', servicio: 'Corte + cejas', barbero: 'Kevin' },
  ];
  return (
    <div className="relative animate-rise [animation-delay:120ms]">
      <div className="aspect-[4/5] overflow-hidden rounded-panel bg-surface-2 sm:aspect-[5/4] lg:aspect-[4/5]">
        <img
          src={HERO_PHOTO}
          alt="Barbero marcando un fade con peine en una barbería"
          className="size-full object-cover"
          loading="eager"
        />
      </div>

      <div className="absolute right-3 bottom-3 left-3 rounded-panel border border-line bg-surface/95 p-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.35)] backdrop-blur sm:right-auto sm:left-6 sm:w-[330px] lg:-left-8">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Agenda de hoy</p>
          <span className="rounded-full bg-ok-soft px-2 py-0.5 text-xs font-medium text-ok">
            3 confirmadas
          </span>
        </div>
        <ul className="mt-3 grid gap-2">
          {citas.map((c) => (
            <li
              key={c.hora}
              className="flex items-center gap-3 rounded-control border border-line bg-bg px-3 py-2"
            >
              <span className="money w-11 text-[13px] text-muted">{c.hora}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{c.cliente}</span>
                <span className="block truncate text-xs text-muted">
                  {c.servicio} · {c.barbero}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[13px]">
          <span className="text-muted">Caja del día</span>
          <span className="money font-semibold">L4,850.00</span>
        </div>
      </div>
    </div>
  );
}

function TrustBar() {
  const items = [
    { k: 'L', v: 'Precios en lempiras' },
    { k: 'HN', v: 'Hora de Tegucigalpa' },
    { k: '24/7', v: 'Reservas por enlace' },
    { k: 'CAI', v: 'Factura del SAR (Pro)' },
  ];
  return (
    <section aria-label="Pensado para Honduras" className="border-y border-line bg-surface">
      <ul className="mx-auto grid max-w-6xl grid-cols-2 px-4 sm:px-6 md:grid-cols-4">
        {items.map((i, idx) => (
          <li
            key={i.v}
            className={cn(
              'flex items-center gap-3 py-5',
              idx % 2 === 1 && 'pl-4 md:pl-0',
              'md:justify-center',
            )}
          >
            <span className="money text-lg font-semibold text-accent">{i.k}</span>
            <span className="text-sm text-ink-2">{i.v}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ----------------------------------------------------------------- Problem */

function SectionHead({
  eyebrow,
  title,
  lead,
  center,
}: {
  eyebrow: string;
  title: string;
  lead?: string;
  center?: boolean;
}) {
  return (
    <div className={cn('max-w-2xl', center && 'mx-auto text-center')}>
      <p className="text-[13px] font-medium tracking-wide text-accent uppercase">{eyebrow}</p>
      <h2 className="mt-3 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">
        {title}
      </h2>
      {lead && <p className="mt-4 text-[16px] leading-relaxed text-ink-2">{lead}</p>}
    </div>
  );
}

function Problem() {
  const dolores = [
    {
      t: 'Citas por WhatsApp que no llegan',
      d: 'El cliente reserva por mensaje, nadie le recuerda y la silla se queda vacía.',
    },
    {
      t: 'Contestar mensajes entre corte y corte',
      d: '“¿Tenés espacio a las 4?” Cada respuesta es tiempo que no estás cortando.',
    },
    {
      t: 'Comisiones calculadas a mano',
      d: 'Al final del día nadie sabe cuánto generó cada barbero y la libreta no cuadra.',
    },
    {
      t: 'Una caja que rara vez cuadra',
      d: 'Efectivo, transferencias y gastos mezclados. El cierre es pura memoria.',
    },
  ];
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
        <SectionHead
          eyebrow="El problema"
          title="La barbería se maneja con WhatsApp, una libreta y la memoria del dueño."
          lead="Funciona hasta que el negocio crece. Entonces se pierden citas, se discuten las cuentas del alquiler de silla y el cierre del día se vuelve un dolor de cabeza."
        />
        <ul className="grid gap-px overflow-hidden rounded-panel border border-line bg-line sm:grid-cols-2">
          {dolores.map((p) => (
            <li key={p.t} className="bg-surface p-6">
              <X className="size-5 text-danger" aria-hidden />
              <p className="mt-4 font-medium">{p.t}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{p.d}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Features */

function Features() {
  const items: { icon: ReactNode; t: string; d: string; wide?: boolean }[] = [
    {
      icon: <CalendarCheck />,
      t: 'Reservas por enlace, sin citas dobles',
      d: 'Tu página pública muestra solo los horarios libres. El cliente elige servicio y barbero (o “cualquiera”), y puede cancelar o reprogramar desde su enlace. Comparte el link en Instagram, TikTok o WhatsApp.',
      wide: true,
    },
    {
      icon: <MessageCircle />,
      t: 'Recordatorios automáticos',
      d: 'Aviso 24 horas antes de la cita para que el cliente no se olvide. Por correo hoy y por WhatsApp desde el lanzamiento.',
    },
    {
      icon: <Receipt />,
      t: 'Punto de venta',
      d: 'Cobra servicios y productos con descuento, propina, pago dividido y ticket.',
    },
    {
      icon: <Banknote />,
      t: 'Caja que cuadra',
      d: 'Apertura, cierre y conteo de caja, con registro de gastos del día.',
    },
    {
      icon: <Percent />,
      t: 'Comisiones que se calculan solas',
      d: 'Por porcentaje, monto fijo o mixtas, por barbero y por servicio. Se acabó la discusión del alquiler de silla.',
    },
    {
      icon: <Package />,
      t: 'Inventario y clientes',
      d: 'Alerta de stock bajo, ficha de cada cliente con su historial y reportes por barbero.',
      wide: true,
    },
  ];
  return (
    <section id="funciones" className="scroll-mt-20 border-t border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <SectionHead
          eyebrow="La solución"
          title="Todo el negocio de la barbería en un solo lugar."
          lead="Lo que ya hace BarberOS hoy, listo para usar desde el teléfono del dueño y de cada barbero."
        />
        <ul className="mt-12 grid gap-4 md:grid-cols-3">
          {items.map((f) => (
            <li
              key={f.t}
              className={cn(
                'rounded-panel border border-line bg-bg p-6 transition-colors hover:border-line-strong',
                f.wide && 'md:col-span-2',
              )}
            >
              <span className="grid size-10 place-items-center rounded-control bg-accent-soft text-accent [&_svg]:size-5">
                {f.icon}
              </span>
              <p className="mt-5 text-[17px] font-medium">{f.t}</p>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted">{f.d}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Button asChild variant="secondary">
            <Link to="/login?demo=1">
              Ver demo del panel <ArrowRight />
            </Link>
          </Button>
          <Button asChild variant="link">
            <Link to={`/b/${DEMO_SLUG}`}>Ver página de reservas de ejemplo</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ How it works */

function HowItWorks() {
  const pasos = [
    {
      n: '01',
      t: 'Te visitamos o te registras',
      d: 'Un asesor configura tu barbería en menos de 20 minutos: servicios, precios, barberos y horario.',
    },
    {
      n: '02',
      t: 'Compartes tu enlace',
      d: 'Ponlo en la bio de Instagram, TikTok y tu WhatsApp Business. Tus clientes reservan solos, 24/7.',
    },
    {
      n: '03',
      t: 'Cobras y cierras caja',
      d: 'Cada venta calcula la comisión del barbero. Al final del día la caja cuadra con un clic.',
    },
  ];
  return (
    <section
      id="como-funciona"
      className="scroll-mt-20 mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28"
    >
      <SectionHead eyebrow="Cómo funciona" title="Listo en una tarde, sin instalar nada." center />
      <ol className="mt-14 grid gap-8 md:grid-cols-3">
        {pasos.map((p) => (
          <li key={p.n} className="border-t-2 border-ink pt-5">
            <span className="money text-sm text-accent">{p.n}</span>
            <p className="mt-2 text-lg font-medium">{p.t}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{p.d}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------------------------------------------------------- Success stories */

/**
 * Casos ilustrativos para la demo de clase: barberías, personas y cifras inventadas a partir
 * del buyer persona del plan de negocios. Reemplazar por casos reales tras el piloto.
 */
function SuccessStories() {
  const destacado = {
    quote:
      'Antes perdía dos o tres cortes al día porque la gente reservaba por WhatsApp y no llegaba. Ahora reservan solos con el enlace y les llega el recordatorio. Y al final del día ya no discuto con los muchachos: cada uno ve su comisión.',
    name: 'Carlos Mejía',
    role: 'Dueño de Navaja Fina Barbería · 3 sillas',
    place: 'Col. Kennedy, Tegucigalpa',
    stats: [
      { label: 'Citas perdidas por semana', antes: '14', despues: '3' },
      { label: 'Tiempo para cerrar caja', antes: '45 min', despues: '5 min' },
      { label: 'Ingreso mensual de la barbería', antes: 'L62,000', despues: 'L78,500' },
    ],
  };
  const otros = [
    {
      quote:
        'Puse el enlace en la bio de Instagram y TikTok. El 70 % de mis citas ya entra por ahí, hasta de madrugada, sin que yo conteste un solo mensaje.',
      name: 'Kevin Andrade',
      role: 'Barbero independiente · Plan Básico',
      place: 'Choloma, Cortés',
      metric: '+38 %',
      metricLabel: 'más cortes al mes',
    },
    {
      quote:
        'Tenemos cinco barberos y cada quien con su forma de comisión. BarberOS lo calcula solo y el inventario de ceras ya no se nos acaba sin darnos cuenta.',
      name: 'Daniela Fúnez',
      role: 'Administradora de Corte Norte · 5 sillas',
      place: 'Barrio Guamilito, San Pedro Sula',
      metric: '0',
      metricLabel: 'diferencias de caja en 3 meses',
    },
  ];

  const initials = (n: string) =>
    n
      .split(' ')
      .map((p) => p[0])
      .slice(0, 2)
      .join('');

  return (
    <section
      id="casos"
      className="scroll-mt-20 border-b border-line bg-bg"
      aria-labelledby="casos-title"
    >
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <div className="max-w-2xl">
          <p className="text-[13px] font-medium tracking-wide text-accent uppercase">
            Casos de éxito
          </p>
          <h2
            id="casos-title"
            className="mt-3 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]"
          >
            Barberías que dejaron la libreta.
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-ink-2">
            Menos citas perdidas, cajas que cuadran y barberos que confían en sus números.
          </p>
        </div>

        <figure className="mt-12 grid overflow-hidden rounded-panel border border-line bg-surface lg:grid-cols-[1.15fr_1fr]">
          <div className="flex flex-col p-7 sm:p-10">
            <span className="money text-5xl leading-none text-accent" aria-hidden>
              “
            </span>
            <blockquote className="mt-2 text-[20px] leading-relaxed font-medium text-balance sm:text-[22px]">
              {destacado.quote}
            </blockquote>
            <figcaption className="mt-8 flex items-center gap-3">
              <span
                className="grid size-11 place-items-center rounded-full bg-ink text-sm font-semibold text-bg"
                aria-hidden
              >
                {initials(destacado.name)}
              </span>
              <span>
                <span className="block font-medium">{destacado.name}</span>
                <span className="block text-sm text-muted">
                  {destacado.role} · {destacado.place}
                </span>
              </span>
            </figcaption>
          </div>

          <div className="border-t border-line bg-surface-2 p-7 sm:p-10 lg:border-t-0 lg:border-l">
            <p className="text-sm font-medium text-ink-2">Después de 4 meses con BarberOS</p>
            <dl className="mt-6 grid gap-6">
              {destacado.stats.map((s) => (
                <div key={s.label}>
                  <dt className="text-sm text-muted">{s.label}</dt>
                  <dd className="mt-1.5 flex items-baseline gap-3">
                    <span className="money text-lg text-muted line-through decoration-danger/60">
                      {s.antes}
                    </span>
                    <ArrowRight className="size-4 self-center text-muted" aria-label="pasó a" />
                    <span className="money text-[28px] leading-none font-semibold">
                      {s.despues}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </figure>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {otros.map((t) => (
            <figure
              key={t.name}
              className="flex flex-col rounded-panel border border-line bg-surface p-7"
            >
              <p>
                <span className="money text-[32px] leading-none font-semibold text-accent">
                  {t.metric}
                </span>{' '}
                <span className="text-sm text-muted">{t.metricLabel}</span>
              </p>
              <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-ink-2">
                “{t.quote}”
              </blockquote>
              <figcaption className="mt-6 flex items-center gap-3">
                <span
                  className="grid size-10 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent"
                  aria-hidden
                >
                  {initials(t.name)}
                </span>
                <span>
                  <span className="block text-sm font-medium">{t.name}</span>
                  <span className="block text-[13px] text-muted">
                    {t.role} · {t.place}
                  </span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>

        <p className="mt-4 text-xs text-muted">
          Casos ilustrativos elaborados para esta demostración a partir del perfil de cliente del
          plan de negocios. Nombres y cifras de ejemplo.
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- Comparison */

function Comparison() {
  const rows: [string, string, string, string][] = [
    ['Precio por barbería de 3 sillas', 'L799 / mes', '≈ L1,895 / mes', '≈ L1,326 / mes'],
    ['Cobra en lempiras', 'Sí', 'No (US$)', 'No (US$)'],
    ['Paga en efectivo o transferencia', 'Sí', 'No', 'Parcial'],
    ['Caja, comisiones e inventario', 'Sí', 'Parcial', 'Sí'],
    ['Factura con CAI del SAR', 'Sí (Pro)', 'No', 'Sí'],
    ['Implementación en persona', 'Sí', 'No', 'Sí'],
  ];
  return (
    <section className="border-y border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <SectionHead
          eyebrow="Por qué BarberOS"
          title="Las herramientas de afuera cobran en dólares y por barbero."
          lead="BarberOS cobra por barbería, no por usuario. El plan Pro cuesta cerca del 42 % de lo que paga una barbería de 3 sillas en Booksy."
        />
        <div className="mt-10 overflow-x-auto rounded-panel border border-line">
          <table className="w-full min-w-[620px] border-collapse text-left text-sm">
            <caption className="sr-only">Comparación de BarberOS con otras herramientas</caption>
            <thead className="bg-surface-2 text-ink-2">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">
                  Función
                </th>
                <th scope="col" className="px-5 py-3 font-semibold text-ink">
                  BarberOS
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  Booksy
                </th>
                <th scope="col" className="px-5 py-3 font-medium">
                  ERP local
                </th>
              </tr>
            </thead>
            <tbody className="bg-bg">
              {rows.map(([f, a, b, c]) => (
                <tr key={f} className="border-t border-line">
                  <th scope="row" className="px-5 py-3.5 font-normal text-ink-2">
                    {f}
                  </th>
                  <td className="bg-accent-soft/50 px-5 py-3.5 font-medium">{a}</td>
                  <td className="px-5 py-3.5 text-muted">{b}</td>
                  <td className="px-5 py-3.5 text-muted">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">
          Precios públicos consultados en noviembre de 2026, convertidos a lempiras. ERP local: plan
          más barato de un sistema general con módulo para barberías.
        </p>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- Pricing */

type Ciclo = 'mensual' | 'anual';

function Pricing() {
  const [ciclo, setCiclo] = useState<Ciclo>('mensual');
  const planes = [
    {
      id: 'basico',
      name: 'Básico',
      mensual: 399,
      para: 'Barbero independiente o barbería de hasta 2 sillas.',
      incluye: [
        'Reservas por enlace y agenda',
        '100 recordatorios al mes',
        'Punto de venta y caja',
        'Ficha de clientes',
        'Soporte por WhatsApp',
      ],
      destacado: false,
    },
    {
      id: 'pro',
      name: 'Pro',
      mensual: 799,
      para: 'Barbería de 3 o más sillas.',
      incluye: [
        'Todo lo del Básico',
        'Barberos ilimitados',
        '300 recordatorios al mes',
        'Comisiones automáticas',
        'Inventario y gastos',
        'Factura con CAI del SAR',
        'Reportes completos',
      ],
      destacado: true,
    },
  ];

  return (
    <section id="precios" className="scroll-mt-20 mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
      <SectionHead
        eyebrow="Precios"
        title="Precios claros, en lempiras."
        lead="Prueba el plan Pro gratis por 14 días. Sin tarjeta y sin compromiso."
        center
      />

      <div className="mt-8 flex justify-center">
        <div
          role="radiogroup"
          aria-label="Ciclo de pago"
          className="inline-flex rounded-full border border-line bg-surface p-1"
        >
          {(['mensual', 'anual'] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={ciclo === c}
              onClick={() => setCiclo(c)}
              className={cn(
                'rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
                ciclo === c ? 'bg-ink text-bg' : 'text-ink-2 hover:text-ink',
              )}
            >
              {c === 'mensual' ? 'Mensual' : 'Anual · 2 meses gratis'}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-10 grid max-w-4xl gap-5 md:grid-cols-2">
        {planes.map((p) => {
          const anual = p.mensual * 10;
          return (
            <article
              key={p.id}
              className={cn(
                'relative flex flex-col rounded-panel border bg-surface p-7',
                p.destacado
                  ? 'border-ink shadow-[0_24px_60px_-30px_rgba(0,0,0,0.35)]'
                  : 'border-line',
              )}
            >
              {p.destacado && (
                <span className="absolute -top-3 left-7 rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-ink">
                  Más elegido por barberías
                </span>
              )}
              <h3 className="text-lg font-semibold">Plan {p.name}</h3>
              <p className="mt-1 text-sm text-muted">{p.para}</p>

              <p className="mt-6 flex items-baseline gap-1.5">
                <span className="money text-[44px] leading-none font-semibold">
                  {ciclo === 'mensual' ? lempiras(p.mensual) : lempiras(anual)}
                </span>
                <span className="text-sm text-muted">
                  {ciclo === 'mensual' ? '/ mes' : '/ año'}
                </span>
              </p>
              <p className="mt-2 h-5 text-[13px] text-muted">
                {ciclo === 'anual'
                  ? `Equivale a ${lempiras(Math.round(anual / 12))} al mes. Ahorras ${lempiras(p.mensual * 2)}.`
                  : '+ ISV del 15 %'}
              </p>

              <ul className="mt-6 grid gap-2.5 text-sm">
                {p.incluye.map((i) => (
                  <li key={i} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden />
                    {i}
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex-1" />
              <Button
                asChild
                size="lg"
                variant={p.destacado ? 'primary' : 'outline'}
                className="w-full"
              >
                <a href={`#contacto`} data-plan={p.id} onClick={() => preselectPlan(p.name, ciclo)}>
                  Empezar prueba gratis
                </a>
              </Button>
            </article>
          );
        })}
      </div>

      <div className="mx-auto mt-6 grid max-w-4xl gap-3 text-sm text-ink-2 sm:grid-cols-3">
        {[
          ['Implementación única', `${lempiras(1500)} · configuramos tu barbería en persona`],
          ['Precio de lanzamiento', '50 % de descuento 3 meses a las primeras 50 barberías'],
          ['Referidos', 'Un mes gratis para ti y para la barbería que refieras'],
        ].map(([t, d]) => (
          <div key={t} className="rounded-panel border border-line bg-surface px-4 py-3">
            <p className="font-medium text-ink">{t}</p>
            <p className="mt-0.5 text-[13px] text-muted">{d}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-muted">
        A todos los precios se suma el ISV del 15 %. Pagas por transferencia, depósito, billetera
        móvil, efectivo con el asesor o tarjeta.
      </p>
    </section>
  );
}

/** Lleva la elección de plan al formulario de contacto. */
function preselectPlan(plan: string, ciclo: Ciclo) {
  window.dispatchEvent(
    new CustomEvent('barberos:plan', {
      detail: `${plan} (${ciclo === 'anual' ? 'anual' : 'mensual'})`,
    }),
  );
}

/* --------------------------------------------------------------------- FAQ */

function Faq() {
  const qs = [
    {
      q: 'Ya tengo WhatsApp, ¿para qué lo necesito?',
      a: 'BarberOS no te saca de WhatsApp: tus clientes siguen recibiendo los avisos ahí, pero automáticos. Tú dejas de contestar “¿tenés espacio?” entre cortes, porque el enlace muestra solo los horarios libres.',
    },
    {
      q: 'No tengo tarjeta de crédito, ¿cómo pago?',
      a: 'Aceptamos transferencia a bancos hondureños, depósito, billetera móvil y efectivo con el asesor. La prueba de 14 días no pide ningún dato de pago.',
    },
    {
      q: '¿Mis clientes tienen que descargar una app?',
      a: 'No. Reservan desde un enlace en el navegador del teléfono, sin crear cuenta. Solo dejan su nombre y su número.',
    },
    {
      q: '¿Funciona sin computadora?',
      a: 'Sí. Todo el sistema está pensado para usarse desde el celular: agenda, cobros, caja y reportes.',
    },
    {
      q: '¿Puedo cancelar cuando quiera?',
      a: 'Sí, el plan mensual se cancela en cualquier momento. Al cancelar puedes exportar o borrar los datos de tu barbería.',
    },
    {
      q: '¿Mis datos están seguros?',
      a: 'Los datos de cada barbería están separados y nunca se comparten. Las contraseñas se guardan cifradas con argon2 y hacemos copias de seguridad diarias.',
    },
  ];
  return (
    <section id="preguntas" className="scroll-mt-20 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:py-28">
        <SectionHead
          eyebrow="Preguntas frecuentes"
          title="Lo que nos preguntan los barberos."
          lead="¿Tienes otra duda? Escríbenos y te respondemos el mismo día, sábado incluido."
        />
        <div className="divide-y divide-line border-y border-line">
          {qs.map((item) => (
            <details key={item.q} className="group py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown
                  className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="pb-5 text-[15px] leading-relaxed text-ink-2">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- Contact */

interface ContactForm {
  nombre: string;
  barberia: string;
  telefono: string;
  correo: string;
  plan: string;
  mensaje: string;
}

const EMPTY: ContactForm = {
  nombre: '',
  barberia: '',
  telefono: '',
  correo: '',
  plan: 'Pro (mensual)',
  mensaje: '',
};

function validate(f: ContactForm): Partial<Record<keyof ContactForm, string>> {
  const e: Partial<Record<keyof ContactForm, string>> = {};
  if (f.nombre.trim().length < 2) e.nombre = 'Escribe tu nombre';
  if (f.barberia.trim().length < 2) e.barberia = 'Escribe el nombre de tu barbería';
  if (f.telefono.replace(/\D/g, '').length < 8) e.telefono = 'Número de 8 dígitos';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.correo.trim())) e.correo = 'Correo no válido';
  return e;
}

function Contact() {
  const [form, setForm] = useState<ContactForm>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof ContactForm, string>>>({});
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const onPlan = (ev: Event) => {
      const plan = (ev as CustomEvent<string>).detail;
      setForm((f) => ({ ...f, plan }));
    };
    window.addEventListener('barberos:plan', onPlan);
    return () => window.removeEventListener('barberos:plan', onPlan);
  }, []);

  const set = (k: keyof ContactForm) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate(form);
    setErrors(e);
    if (Object.keys(e).length) return;

    const subject = `Prueba gratis de BarberOS · ${form.barberia}`;
    const body = [
      'Hola, quiero probar BarberOS en mi barbería.',
      '',
      `Nombre: ${form.nombre}`,
      `Barbería: ${form.barberia}`,
      `Teléfono / WhatsApp: ${form.telefono}`,
      `Correo: ${form.correo}`,
      `Plan de interés: ${form.plan}`,
      form.mensaje ? `\nMensaje:\n${form.mensaje}` : '',
    ].join('\n');
    window.location.href = `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setSent(true);
  };

  return (
    <section id="contacto" className="scroll-mt-20 bg-ink text-bg">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:py-28">
        <div>
          <p className="text-[13px] font-medium tracking-wide text-accent uppercase">Empieza hoy</p>
          <h2 className="mt-3 text-[32px] leading-tight font-semibold tracking-tight text-balance sm:text-[42px]">
            Llena tu agenda y ordena tus cuentas este mes.
          </h2>
          <p className="mt-4 max-w-md text-[16px] leading-relaxed text-bg/70">
            Déjanos tus datos y te escribimos para activar tus 14 días de prueba del plan Pro. Si
            estás en Tegucigalpa o San Pedro Sula, te visitamos para configurarlo contigo.
          </p>
          <ul className="mt-8 grid gap-4 text-[15px]">
            {[
              [<Smartphone key="i" />, 'Demostración en tu teléfono, en tu barbería'],
              [<CalendarCheck key="i" />, 'Tu enlace de reservas listo el mismo día'],
              [<MessageCircle key="i" />, 'Soporte por WhatsApp, sábado incluido'],
            ].map(([icon, t]) => (
              <li key={t as string} className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-control bg-bg/10 text-accent [&_svg]:size-[18px]">
                  {icon}
                </span>
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-8 text-sm text-bg/60">
            ¿Prefieres escribir directo?{' '}
            <a
              href={`mailto:${SALES_EMAIL}`}
              className="font-medium text-bg underline underline-offset-4"
            >
              {SALES_EMAIL}
            </a>
          </p>
        </div>

        <div className="rounded-panel bg-surface p-6 text-ink sm:p-8">
          {sent ? (
            <div role="status" className="grid min-h-[420px] place-items-center text-center">
              <div>
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-ok-soft text-ok">
                  <Mail className="size-6" />
                </span>
                <p className="mt-4 text-xl font-semibold">
                  Ya casi está, {form.nombre.split(' ')[0]}
                </p>
                <p className="mx-auto mt-2 max-w-xs text-sm text-muted">
                  Abrimos tu aplicación de correo con el mensaje listo. Solo dale enviar y te
                  contactamos en menos de 24 horas.
                </p>
                <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
                  <Button asChild variant="outline">
                    <Link to="/login?demo=1">Mientras tanto, ver demo</Link>
                  </Button>
                  <Button variant="ghost" onClick={() => setSent(false)}>
                    Editar datos
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="grid gap-4">
              <p className="text-lg font-semibold">Solicita tu prueba gratis</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  id="nombre"
                  label="Tu nombre"
                  autoComplete="name"
                  value={form.nombre}
                  onChange={set('nombre')}
                  error={errors.nombre}
                />
                <TextField
                  id="barberia"
                  label="Barbería"
                  autoComplete="organization"
                  value={form.barberia}
                  onChange={set('barberia')}
                  error={errors.barberia}
                />
                <TextField
                  id="telefono"
                  label="WhatsApp"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="9812-3340"
                  value={form.telefono}
                  onChange={set('telefono')}
                  error={errors.telefono}
                />
                <TextField
                  id="correo"
                  label="Correo"
                  type="email"
                  autoComplete="email"
                  value={form.correo}
                  onChange={set('correo')}
                  error={errors.correo}
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="plan" className="text-sm font-medium">
                  Plan que te interesa
                </label>
                <select
                  id="plan"
                  value={form.plan}
                  onChange={(e) => set('plan')(e.target.value)}
                  className="h-10 rounded-control border border-line-strong bg-surface px-3 text-sm"
                >
                  {[
                    'Básico (mensual)',
                    'Básico (anual)',
                    'Pro (mensual)',
                    'Pro (anual)',
                    'Aún no sé',
                  ].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="mensaje" className="text-sm font-medium">
                  ¿Cuántas sillas tienes o qué quieres resolver?{' '}
                  <span className="font-normal text-muted">(opcional)</span>
                </label>
                <textarea
                  id="mensaje"
                  rows={3}
                  value={form.mensaje}
                  onChange={(e) => set('mensaje')(e.target.value)}
                  className="rounded-control border border-line-strong bg-surface px-3 py-2 text-sm"
                />
              </div>
              <Button type="submit" size="lg" className="mt-2 w-full">
                <Mail /> Enviar solicitud por correo
              </Button>
              <p className="text-center text-xs text-muted">
                Usamos tus datos solo para contactarte sobre BarberOS.
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  ...rest
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'id'>) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          'h-10 rounded-control border bg-surface px-3 text-sm',
          error ? 'border-danger' : 'border-line-strong',
        )}
        {...rest}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Footer */

function Footer() {
  return (
    <footer className="border-t border-line bg-bg">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo />
          <p className="mt-2 text-sm text-muted">
            Software para barberías hecho en Tegucigalpa, Honduras.
          </p>
        </div>
        <nav
          aria-label="Pie de página"
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-2"
        >
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="hover:text-ink">
              {n.label}
            </a>
          ))}
          <Link to="/login?demo=1" className="hover:text-ink">
            Demo
          </Link>
          <a href={`mailto:${SALES_EMAIL}`} className="hover:text-ink">
            Contacto
          </a>
        </nav>
      </div>
      <p className="border-t border-line py-5 text-center text-xs text-muted">
        © 2026 BarberOS, S. de R. L. Todos los precios en lempiras.
      </p>
    </footer>
  );
}
