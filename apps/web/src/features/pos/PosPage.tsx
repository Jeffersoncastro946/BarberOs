import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, Search, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { PAYMENT_METHOD_LABEL, formatHNL, formatTime, type PaymentMethod } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { ClientePicker, type ClienteChoice } from '@/features/ops/ClientePicker';
import {
  memberName,
  round2,
  toAmount,
  useCajaActual,
  useProductos,
  useServicios,
  useTeam,
  type Cita,
} from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

type Line =
  | {
      key: string;
      type: 'SERVICE';
      refId: string;
      name: string;
      unitPrice: number;
      barberId: string;
      quantity: number;
      fromCita?: boolean;
    }
  | {
      key: string;
      type: 'PRODUCT';
      refId: string;
      name: string;
      unitPrice: number;
      barberId: string | null;
      quantity: number;
      stock: number;
    };

interface PaymentRow {
  method: PaymentMethod;
  amount: string;
  reference: string;
}

const METHODS = (['CASH', 'CARD', 'TRANSFER'] as const).map(
  (m) => [m, PAYMENT_METHOD_LABEL[m]] as const,
);

let seq = 0;
const nextKey = () => `l${++seq}`;

export function PosPage() {
  const [params] = useSearchParams();
  const citaId = params.get('cita');
  const navigate = useNavigate();
  const qc = useQueryClient();

  const servicios = useServicios();
  const productos = useProductos();
  const team = useTeam();
  const caja = useCajaActual();
  const barbers = team.data?.filter((b) => b.active) ?? [];

  const cita = useQuery({
    queryKey: ['cita', citaId],
    queryFn: () => api.get<{ cita: Cita }>(`/agenda/${citaId}`).then((r) => r.cita),
    enabled: !!citaId,
  });

  const [tab, setTab] = useState<'SERVICE' | 'PRODUCT'>('SERVICE');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [cliente, setCliente] = useState<ClienteChoice>(null);
  const [lastBarber, setLastBarber] = useState('');
  const [discount, setDiscount] = useState('');
  const [tip, setTip] = useState('');
  const [split, setSplit] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [received, setReceived] = useState('');
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  // Prefill from the appointment once it loads.
  useEffect(() => {
    const c = cita.data;
    if (!c) return;
    setLines([
      {
        key: nextKey(),
        type: 'SERVICE',
        refId: c.servicioId,
        name: c.serviceNameApplied,
        unitPrice: Number(c.priceApplied),
        barberId: c.barberId,
        quantity: 1,
        fromCita: true,
      },
    ]);
    setCliente({ kind: 'existing', cliente: { ...c.cliente, email: null } });
    setLastBarber(c.barberId);
  }, [cita.data]);

  const defaultBarber = lastBarber || barbers[0]?.id || '';

  const subtotal = round2(lines.reduce((a, l) => a + l.unitPrice * l.quantity, 0));
  const discountN = toAmount(discount);
  const tipN = toAmount(tip);
  const total = round2(subtotal - discountN + tipN);

  const effectivePayments: PaymentRow[] = split
    ? payments
    : [{ method, amount: String(total), reference: '' }];
  const paid = round2(effectivePayments.reduce((a, p) => a + toAmount(p.amount), 0));
  const remaining = round2(total - paid);
  const usesCash = effectivePayments.some((p) => p.method === 'CASH' && toAmount(p.amount) > 0);
  const cajaClosed = caja.isSuccess && caja.data === null;

  const problems = [
    lines.length === 0 && 'Agrega al menos un servicio o producto',
    lines.some((l) => l.type === 'SERVICE' && !l.barberId) && 'Indica quién atendió cada servicio',
    lines.some((l) => l.type === 'PRODUCT' && l.quantity > l.stock) &&
      'Hay productos sin stock suficiente',
    discountN > subtotal && 'El descuento no puede superar el subtotal',
    total <= 0 && lines.length > 0 && 'El total debe ser mayor que cero',
    split &&
      remaining !== 0 &&
      (remaining > 0
        ? `Faltan ${formatHNL(remaining)} por asignar`
        : `Sobran ${formatHNL(-remaining)} en los pagos`),
    usesCash && cajaClosed && 'Abre la caja para cobrar en efectivo',
  ].filter(Boolean) as string[];

  const add = (type: 'SERVICE' | 'PRODUCT', id: string) => {
    if (type === 'SERVICE') {
      const s = servicios.data?.find((x) => x.id === id);
      if (!s) return;
      setLines((ls) => [
        ...ls,
        {
          key: nextKey(),
          type,
          refId: s.id,
          name: s.name,
          unitPrice: Number(s.price),
          barberId: defaultBarber,
          quantity: 1,
        },
      ]);
    } else {
      const p = productos.data?.find((x) => x.id === id);
      if (!p) return;
      setLines((ls) => {
        const existing = ls.find((l) => l.type === 'PRODUCT' && l.refId === id);
        if (existing)
          return ls.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1 } : l));
        return [
          ...ls,
          {
            key: nextKey(),
            type,
            refId: p.id,
            name: p.name,
            unitPrice: Number(p.price),
            barberId: null,
            quantity: 1,
            stock: p.stock,
          },
        ];
      });
    }
  };

  const update = (key: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? ({ ...l, ...patch } as Line) : l)));

  const charge = useMutation({
    mutationFn: () =>
      api.post<{ venta: { id: string; number: number } }>('/ventas', {
        citaId: cita.data?.id ?? null,
        clienteId: cliente?.kind === 'existing' ? cliente.cliente.id : null,
        items: lines.map((l) =>
          l.type === 'SERVICE'
            ? { type: 'SERVICE', servicioId: l.refId, barberId: l.barberId, quantity: l.quantity }
            : { type: 'PRODUCT', productoId: l.refId, barberId: l.barberId, quantity: l.quantity },
        ),
        discount: discountN,
        tip: tipN,
        payments: effectivePayments
          .filter((p) => toAmount(p.amount) > 0)
          .map((p) => ({
            method: p.method,
            amount: toAmount(p.amount),
            reference: p.reference.trim() || null,
          })),
      }),
    onSuccess: ({ venta }) => {
      for (const key of [
        'ventas',
        'caja',
        'agenda',
        'productos',
        'comisiones',
        'cita',
        'reportes',
      ]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
      toast.success(`Venta #${venta.number} cobrada`);
      navigate(`/app/ventas/${venta.id}`, { replace: true, state: { fresh: true } });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const catalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    const match = (n: string) => !q || n.toLowerCase().includes(q);
    return tab === 'SERVICE'
      ? (servicios.data ?? [])
          .filter((s) => s.active && match(s.name))
          .map((s) => ({
            id: s.id,
            name: s.name,
            meta: `${s.durationMin} min`,
            price: s.price,
            disabled: false,
          }))
      : (productos.data ?? [])
          .filter((p) => p.active && match(p.name))
          .map((p) => ({
            id: p.id,
            name: p.name,
            meta: p.stock > 0 ? `${p.stock} en stock` : 'Agotado',
            price: p.price,
            disabled: p.stock <= 0,
          }));
  }, [tab, search, servicios.data, productos.data]);

  const citaClosed = cita.data && !['PENDING', 'CONFIRMED'].includes(cita.data.status);

  return (
    <div>
      <PageHeader title="Punto de venta" />

      {citaClosed && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-line bg-surface px-4 py-3 text-sm">
          <span>
            Esta cita ya no se puede cobrar: ya fue cobrada, cancelada o marcada como inasistencia.
          </span>
          {cita.data?.venta && (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/app/ventas/${cita.data.venta.id}`}>
                Ver ticket #{cita.data.venta.number}
              </Link>
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        {/* Catálogo */}
        <section aria-label="Catálogo">
          <div className="mb-4 flex flex-wrap gap-3">
            <Segmented
              label="Catálogo"
              value={tab}
              onChange={setTab}
              options={
                [
                  ['SERVICE', 'Servicios'],
                  ['PRODUCT', 'Productos'],
                ] as const
              }
              className="w-full sm:w-64"
            />
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar"
                aria-label="Buscar en el catálogo"
                className="pl-9"
              />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {catalog.map((item) => (
              <button
                key={item.id}
                disabled={item.disabled}
                onClick={() => add(tab, item.id)}
                className="group flex min-h-20 flex-col justify-between rounded-panel border border-line bg-surface p-3.5 text-left transition-[border-color,transform] hover:border-ink active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line"
              >
                <span className="line-clamp-2 text-[15px] font-medium">{item.name}</span>
                <span className="mt-2 flex items-end justify-between gap-2">
                  <span className="text-[13px] text-muted">{item.meta}</span>
                  <span className="money text-[15px]">{formatHNL(item.price)}</span>
                </span>
              </button>
            ))}
            {catalog.length === 0 && (
              <p className="col-span-full rounded-panel border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
                {search
                  ? 'Nada coincide con la búsqueda.'
                  : tab === 'SERVICE'
                    ? 'No hay servicios activos.'
                    : 'No hay productos activos.'}
              </p>
            )}
          </div>
        </section>

        {/* Ticket */}
        <section
          aria-label="Cuenta"
          className="rounded-panel border border-line bg-surface lg:sticky lg:top-6"
        >
          <div className="border-b border-line p-4">
            <p className="mb-2 text-[13px] font-medium text-ink-2">Cliente</p>
            {cita.data ? (
              <p className="text-[15px] font-medium">
                {cita.data.cliente.name}
                <span className="ml-2 text-[13px] font-normal text-muted">
                  Cita de las {formatTime(cita.data.startsAt)}
                </span>
              </p>
            ) : (
              <ClientePicker
                value={cliente}
                onChange={setCliente}
                allowNew={false}
                id="pos-cliente"
              />
            )}
          </div>

          {lines.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">
              Toca un servicio o producto para agregarlo.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.key} className="grid gap-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-[15px] font-medium">{l.name}</p>
                    <span className="money shrink-0 text-[15px]">
                      {formatHNL(l.unitPrice * l.quantity)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Atendió"
                      value={l.barberId ?? ''}
                      onChange={(e) => {
                        update(l.key, { barberId: e.target.value || null });
                        if (e.target.value) setLastBarber(e.target.value);
                      }}
                      className={cn(
                        'h-8 min-w-0 flex-1 rounded-control border bg-surface px-2 text-[13px]',
                        l.type === 'SERVICE' && !l.barberId
                          ? 'border-danger'
                          : 'border-line-strong',
                      )}
                    >
                      {l.type === 'PRODUCT' ? (
                        <option value="">Venta de mostrador</option>
                      ) : (
                        !l.barberId && <option value="">Quién atendió</option>
                      )}
                      {barbers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {l.type === 'PRODUCT' ? `Vendió ${memberName(b)}` : memberName(b)}
                        </option>
                      ))}
                    </select>
                    {!(l.type === 'SERVICE' && l.fromCita) && (
                      <>
                        <div className="flex items-center rounded-control border border-line-strong">
                          <button
                            aria-label="Menos"
                            className="grid size-8 place-items-center text-muted hover:text-ink disabled:opacity-40"
                            disabled={l.quantity <= 1}
                            onClick={() => update(l.key, { quantity: l.quantity - 1 })}
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <span
                            className={cn(
                              'money w-7 text-center text-sm',
                              l.type === 'PRODUCT' && l.quantity > l.stock && 'text-danger',
                            )}
                          >
                            {l.quantity}
                          </span>
                          <button
                            aria-label="Más"
                            className="grid size-8 place-items-center text-muted hover:text-ink disabled:opacity-40"
                            disabled={l.type === 'PRODUCT' && l.quantity >= l.stock}
                            onClick={() => update(l.key, { quantity: l.quantity + 1 })}
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>
                        <button
                          aria-label={`Quitar ${l.name}`}
                          className="grid size-8 place-items-center rounded-control text-muted hover:bg-danger-soft hover:text-danger"
                          onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="grid gap-3 border-t border-line p-4">
            <div className="grid grid-cols-2 gap-3">
              <MoneyInput
                label="Descuento"
                value={discount}
                onChange={setDiscount}
                invalid={discountN > subtotal}
              />
              <MoneyInput label="Propina" value={tip} onChange={setTip} hint="Sin comisión" />
            </div>
            <dl className="grid gap-1 text-sm">
              <Row label="Subtotal" value={subtotal} />
              {discountN > 0 && <Row label="Descuento" value={-discountN} />}
              {tipN > 0 && <Row label="Propina" value={tipN} />}
              <div className="mt-1 flex items-baseline justify-between border-t border-line pt-2">
                <dt className="font-medium">Total</dt>
                <dd className="money text-2xl font-semibold tracking-tight">{formatHNL(total)}</dd>
              </div>
            </dl>
          </div>

          <div className="grid gap-3 border-t border-line p-4">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-medium text-ink-2">Pago</p>
              <button
                className="text-[13px] text-muted underline-offset-4 hover:text-ink hover:underline"
                onClick={() => {
                  if (!split)
                    setPayments([
                      { method, amount: String(total || ''), reference: '' },
                      { method: method === 'CASH' ? 'CARD' : 'CASH', amount: '', reference: '' },
                    ]);
                  setSplit(!split);
                }}
              >
                {split ? 'Un solo pago' : 'Dividir pago'}
              </button>
            </div>

            {!split ? (
              <>
                <Segmented
                  label="Forma de pago"
                  value={method}
                  onChange={setMethod}
                  options={METHODS}
                />
                {method === 'CASH' && total > 0 && (
                  <div className="grid grid-cols-2 items-end gap-3">
                    <MoneyInput label="Recibido" value={received} onChange={setReceived} />
                    <p className="pb-2 text-right text-sm">
                      <span className="text-muted">Cambio </span>
                      <span className="money font-medium">
                        {formatHNL(Math.max(0, round2(toAmount(received) - total)))}
                      </span>
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="grid gap-2">
                {payments.map((p, i) => (
                  <div key={i} className="grid grid-cols-[1fr_110px_auto] gap-2">
                    <select
                      aria-label="Forma de pago"
                      value={p.method}
                      onChange={(e) =>
                        setPayments((ps) =>
                          ps.map((x, j) =>
                            j === i ? { ...x, method: e.target.value as PaymentMethod } : x,
                          ),
                        )
                      }
                      className="h-9 rounded-control border border-line-strong bg-surface px-2 text-sm"
                    >
                      {METHODS.map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label="Monto"
                      inputMode="decimal"
                      value={p.amount}
                      onChange={(e) =>
                        setPayments((ps) =>
                          ps.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)),
                        )
                      }
                      onFocus={() => {
                        if (!p.amount && remaining > 0)
                          setPayments((ps) =>
                            ps.map((x, j) => (j === i ? { ...x, amount: String(remaining) } : x)),
                          );
                      }}
                      className="money h-9 rounded-control border border-line-strong bg-surface px-2 text-right text-sm"
                    />
                    <button
                      aria-label="Quitar pago"
                      disabled={payments.length <= 1}
                      className="grid size-9 place-items-center rounded-control text-muted hover:bg-surface-2 disabled:opacity-30"
                      onClick={() => setPayments((ps) => ps.filter((_, j) => j !== i))}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
                {payments.length < 3 && (
                  <button
                    className="justify-self-start text-[13px] font-medium underline-offset-4 hover:underline"
                    onClick={() =>
                      setPayments((ps) => [
                        ...ps,
                        { method: 'TRANSFER', amount: '', reference: '' },
                      ])
                    }
                  >
                    Agregar otra forma de pago
                  </button>
                )}
                <p
                  className={cn(
                    'text-right text-[13px]',
                    remaining === 0 ? 'text-ok' : 'text-muted',
                  )}
                >
                  {remaining === 0
                    ? 'Pagos cuadrados'
                    : remaining > 0
                      ? `Faltan ${formatHNL(remaining)}`
                      : `Sobran ${formatHNL(-remaining)}`}
                </p>
              </div>
            )}

            {usesCash && cajaClosed && (
              <div className="flex items-start gap-2 rounded-control bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  La caja está cerrada.{' '}
                  <Link to="/app/caja" className="font-medium underline underline-offset-2">
                    Abrir caja
                  </Link>{' '}
                  o cobra con tarjeta o transferencia.
                </span>
              </div>
            )}

            <Button
              size="lg"
              className="mt-1 w-full"
              disabled={problems.length > 0 || !!citaClosed}
              loading={charge.isPending}
              onClick={() => charge.mutate()}
            >
              Cobrar {formatHNL(total)}
            </Button>
            {problems.length > 0 && lines.length > 0 && !(usesCash && cajaClosed) && (
              <p className="text-center text-[13px] text-muted">{problems[0]}</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted">{label}</dt>
      <dd className="money">{value < 0 ? `- ${formatHNL(-value)}` : formatHNL(value)}</dd>
    </div>
  );
}

function MoneyInput({
  label,
  value,
  onChange,
  hint,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  invalid?: boolean;
}) {
  const id = `m-${label}`;
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="flex justify-between text-[13px] font-medium text-ink-2">
        {label}
        {hint && <span className="font-normal text-muted">{hint}</span>}
      </label>
      <div className="relative">
        <span className="money pointer-events-none absolute top-2.5 left-3 text-sm text-muted">
          L
        </span>
        <Input
          id={id}
          inputMode="decimal"
          placeholder="0.00"
          value={value}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))}
          className="money pl-7 text-right"
        />
      </div>
    </div>
  );
}
