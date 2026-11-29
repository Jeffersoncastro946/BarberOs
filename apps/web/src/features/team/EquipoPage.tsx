import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, HandCoins, Plus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { createBarberSchema, formatMinutes, type CreateBarberInput } from '@barberos/shared';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorPanel, ListSkeleton } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { ApiRequestError, api, errorMessage } from '@/lib/api';
import { WEEKDAYS_MON_FIRST, fromHHmm, toHHmm } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { CommissionRules } from './CommissionRules';

interface Horario {
  weekday: number;
  startMin: number;
  endMin: number;
  breakStartMin: number | null;
  breakEndMin: number | null;
}

interface Barber {
  id: string;
  displayName: string | null;
  bio: string | null;
  active: boolean;
  usuario: { name: string; email: string; phone: string | null };
  horarios: Horario[];
  reglasComision: { type: string; percent: string | null; fixedAmount: string | null }[];
}

const nameOf = (b: Barber) => b.displayName ?? b.usuario.name;

/** Short label of the general rule: "40 %", "L 60" or "30 % + L 20". */
function ruleLabel(b: Barber) {
  const r = b.reglasComision[0];
  if (!r) return 'Comisión';
  const p = r.percent ? `${Number(r.percent)} %` : null;
  const f = r.fixedAmount ? `L ${Number(r.fixedAmount)}` : null;
  return [p, f].filter(Boolean).join(' + ') || 'Comisión';
}

export function EquipoPage() {
  const query = useQuery({
    queryKey: ['team'],
    queryFn: () => api.get<{ barbers: Barber[] }>('/team').then((r) => r.barbers),
  });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Barber | null>(null);
  const [scheduling, setScheduling] = useState<Barber | null>(null);
  const [rules, setRules] = useState<Barber | null>(null);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Equipo"
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus />
            Agregar barbero
          </Button>
        }
      />

      {query.isLoading ? (
        <ListSkeleton rows={2} />
      ) : query.isError ? (
        <ErrorPanel message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : query.data!.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Todavía no hay barberos"
          body="Cada barbero tiene su agenda, su horario y sus comisiones. Tus clientes pueden elegirlo al reservar."
          action={<Button onClick={() => setAdding(true)}>Agregar barbero</Button>}
        />
      ) : (
        <div className="grid gap-4">
          {query.data!.map((b) => (
            <article
              key={b.id}
              className={cn(
                'rounded-panel border border-line bg-surface p-4 sm:p-5',
                !b.active && 'opacity-70',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink font-medium text-bg">
                    {nameOf(b).charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 font-medium">
                      {nameOf(b)}
                      {!b.active && (
                        <span className="rounded-control bg-surface-2 px-1.5 py-0.5 text-xs font-normal text-muted">
                          Inactivo
                        </span>
                      )}
                    </h2>
                    <p className="truncate text-sm text-muted">{b.usuario.email}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setRules(b)}>
                    <HandCoins />
                    {ruleLabel(b)}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setScheduling(b)}>
                    <CalendarClock />
                    Horario
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(b)}>
                    Editar
                  </Button>
                </div>
              </div>

              <WeekSummary horarios={b.horarios} />
            </article>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        {adding && <AddBarber onDone={() => setAdding(false)} />}
      </Dialog>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <EditBarber barber={editing} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={scheduling !== null} onOpenChange={(o) => !o && setScheduling(null)}>
        {scheduling && <ScheduleEditor barber={scheduling} onDone={() => setScheduling(null)} />}
      </Dialog>
      <Dialog open={rules !== null} onOpenChange={(o) => !o && setRules(null)}>
        {rules && (
          <CommissionRules barberId={rules.id} name={nameOf(rules)} onDone={() => setRules(null)} />
        )}
      </Dialog>
    </div>
  );
}

function WeekSummary({ horarios }: { horarios: Horario[] }) {
  return (
    <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 border-t border-line pt-4 text-sm sm:grid-cols-4 lg:grid-cols-7">
      {WEEKDAYS_MON_FIRST.map(([wd, label]) => {
        const h = horarios.find((x) => x.weekday === wd);
        return (
          <div key={wd} className="flex justify-between gap-2 lg:block">
            <dt className="text-muted">{label.slice(0, 3)}</dt>
            <dd className={cn('money text-[13px]', h ? 'text-ink' : 'text-muted')}>
              {h ? `${toHHmm(h.startMin)}-${toHHmm(h.endMin)}` : 'Libre'}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function AddBarber({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CreateBarberInput>({
    resolver: zodResolver(createBarberSchema),
    defaultValues: { commissionPercent: 40, displayName: null, phone: null, bio: null },
  });

  const create = useMutation({
    mutationFn: (v: CreateBarberInput) => api.post('/team', v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team'] });
      toast.success('Barbero agregado. Ya puede entrar con su correo.');
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code === 'EMAIL_TAKEN') {
        setError('email', { message: err.message });
      } else toast.error(errorMessage(err));
    },
  });

  return (
    <DialogContent
      title="Agregar barbero"
      description="Arranca con el horario general de la barbería; luego lo ajustas."
    >
      <form onSubmit={handleSubmit((v) => create.mutate(v))} noValidate className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre completo" htmlFor="name" error={errors.name?.message}>
            <Input autoFocus {...register('name')} />
          </Field>
          <Field label="Nombre visible" htmlFor="displayName" hint="Como lo verán los clientes">
            <Input {...register('displayName', { setValueAs: (v: string) => v.trim() || null })} />
          </Field>
        </div>
        <Field label="Correo" htmlFor="email" error={errors.email?.message}>
          <Input type="email" autoComplete="off" {...register('email')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Contraseña inicial"
            htmlFor="password"
            error={errors.password?.message}
            hint="Mínimo 8 caracteres"
          >
            <Input type="text" autoComplete="new-password" {...register('password')} />
          </Field>
          <Field
            label="Comisión (%)"
            htmlFor="commissionPercent"
            error={errors.commissionPercent?.message}
          >
            <Input
              type="number"
              min={0}
              max={100}
              className="money"
              {...register('commissionPercent')}
            />
          </Field>
        </div>
        <Field
          label="Presentación"
          htmlFor="bio"
          hint="Opcional. Una línea para la página pública."
        >
          <Textarea
            rows={2}
            {...register('bio', { setValueAs: (v: string) => v.trim() || null })}
          />
        </Field>
        <div className="mt-2 flex justify-end border-t border-line pt-5">
          <Button type="submit" loading={create.isPending}>
            Agregar
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

function EditBarber({ barber, onDone }: { barber: Barber; onDone: () => void }) {
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState(barber.displayName ?? '');
  const [bio, setBio] = useState(barber.bio ?? '');
  const [active, setActive] = useState(barber.active);

  const save = useMutation({
    mutationFn: () =>
      api.put(`/team/${barber.id}`, {
        displayName: displayName.trim() || null,
        bio: bio.trim() || null,
        active,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team'] });
      toast.success('Cambios guardados');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <DialogContent title={`Editar a ${nameOf(barber)}`}>
      <div className="grid gap-5">
        <Field label="Nombre visible" htmlFor="displayName">
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={40}
          />
        </Field>
        <Field label="Presentación" htmlFor="bio">
          <Textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} maxLength={200} />
        </Field>
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span>
            Activo
            <span className="block text-muted">
              Si lo desactivas, no puede entrar ni recibir reservas nuevas. Su historial se
              conserva.
            </span>
          </span>
        </label>
        <div className="mt-2 flex justify-end border-t border-line pt-5">
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            Guardar
          </Button>
        </div>
      </div>
    </DialogContent>
  );
}

interface DayDraft {
  weekday: number;
  on: boolean;
  start: string;
  end: string;
  hasBreak: boolean;
  breakStart: string;
  breakEnd: string;
}

function ScheduleEditor({ barber, onDone }: { barber: Barber; onDone: () => void }) {
  const qc = useQueryClient();
  const [days, setDays] = useState<DayDraft[]>(() =>
    WEEKDAYS_MON_FIRST.map(([weekday]) => {
      const h = barber.horarios.find((x) => x.weekday === weekday);
      return {
        weekday,
        on: Boolean(h),
        start: toHHmm(h?.startMin ?? 9 * 60),
        end: toHHmm(h?.endMin ?? 18 * 60),
        hasBreak: h?.breakStartMin != null,
        breakStart: toHHmm(h?.breakStartMin ?? 12 * 60),
        breakEnd: toHHmm(h?.breakEndMin ?? 13 * 60),
      };
    }),
  );

  const patch = (i: number, p: Partial<DayDraft>) =>
    setDays((ds) => ds.map((d, j) => (j === i ? { ...d, ...p } : d)));

  const problems = days.map((d) => {
    if (!d.on) return null;
    const [s, e] = [fromHHmm(d.start), fromHHmm(d.end)];
    if (e <= s) return 'La salida debe ser después de la entrada';
    if (d.hasBreak) {
      const [bs, be] = [fromHHmm(d.breakStart), fromHHmm(d.breakEnd)];
      if (be <= bs || bs < s || be > e) return 'El descanso debe quedar dentro del turno';
    }
    return null;
  });

  const save = useMutation({
    mutationFn: () =>
      api.put(
        `/team/${barber.id}/horario`,
        days
          .filter((d) => d.on)
          .map((d) => ({
            weekday: d.weekday,
            startMin: fromHHmm(d.start),
            endMin: fromHHmm(d.end),
            breakStartMin: d.hasBreak ? fromHHmm(d.breakStart) : null,
            breakEndMin: d.hasBreak ? fromHHmm(d.breakEnd) : null,
          })),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team'] });
      toast.success('Horario guardado');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const timeInput = 'h-9 w-[112px] px-2 text-sm';

  return (
    <DialogContent
      title={`Horario de ${nameOf(barber)}`}
      description="Las reservas solo se ofrecen dentro de este horario y del horario general de la barbería."
      className="sm:max-w-2xl"
    >
      <div className="grid gap-1">
        {days.map((d, i) => (
          <div
            key={d.weekday}
            className="grid gap-2 border-b border-line py-3 last:border-0 sm:grid-cols-[120px_1fr]"
          >
            <label className="flex h-9 items-center gap-2.5 text-sm font-medium">
              <input
                type="checkbox"
                checked={d.on}
                onChange={(e) => patch(i, { on: e.target.checked })}
                className="size-4 accent-[var(--accent)]"
              />
              {WEEKDAYS_MON_FIRST[i]![1]}
            </label>
            {d.on ? (
              <div className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="time"
                    step={900}
                    value={d.start}
                    onChange={(e) => patch(i, { start: e.target.value })}
                    className={timeInput}
                    aria-label="Entrada"
                  />
                  <span className="text-sm text-muted">a</span>
                  <Input
                    type="time"
                    step={900}
                    value={d.end}
                    onChange={(e) => patch(i, { end: e.target.value })}
                    className={timeInput}
                    aria-label="Salida"
                  />
                  <label className="ml-1 flex items-center gap-2 text-sm text-ink-2">
                    <input
                      type="checkbox"
                      checked={d.hasBreak}
                      onChange={(e) => patch(i, { hasBreak: e.target.checked })}
                      className="size-4 accent-[var(--accent)]"
                    />
                    Descanso
                  </label>
                </div>
                {d.hasBreak && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="time"
                      step={900}
                      value={d.breakStart}
                      onChange={(e) => patch(i, { breakStart: e.target.value })}
                      className={timeInput}
                      aria-label="Inicio del descanso"
                    />
                    <span className="text-sm text-muted">a</span>
                    <Input
                      type="time"
                      step={900}
                      value={d.breakEnd}
                      onChange={(e) => patch(i, { breakEnd: e.target.value })}
                      className={timeInput}
                      aria-label="Fin del descanso"
                    />
                    <span className="text-[13px] text-muted">
                      {formatMinutes(fromHHmm(d.breakStart))} a{' '}
                      {formatMinutes(fromHHmm(d.breakEnd))}
                    </span>
                  </div>
                )}
                {problems[i] && <p className="text-[13px] text-danger">{problems[i]}</p>}
              </div>
            ) : (
              <span className="flex h-9 items-center text-sm text-muted">Libre</span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-end border-t border-line pt-5">
        <Button
          loading={save.isPending}
          disabled={problems.some(Boolean)}
          onClick={() => save.mutate()}
        >
          Guardar horario
        </Button>
      </div>
    </DialogContent>
  );
}
