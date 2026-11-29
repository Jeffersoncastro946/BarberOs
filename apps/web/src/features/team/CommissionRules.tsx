import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { commissionRulesSchema, formatHNL, type CommissionType } from '@barberos/shared';
import { Button } from '@/components/ui/button';
import { DialogContent } from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { Segmented } from '@/components/ui/segmented';
import { useServicios } from '@/features/ops/api';
import { api, errorMessage } from '@/lib/api';

interface Regla {
  servicioId: string | null;
  type: CommissionType;
  percent: string | null;
  fixedAmount: string | null;
  productPercent: string | null;
}

interface RuleDraft {
  type: CommissionType;
  percent: string;
  fixedAmount: string;
}

const TYPES = [
  ['PERCENT', 'Porcentaje'],
  ['FIXED', 'Monto fijo'],
  ['MIXED', 'Ambos'],
] as const;

const toDraft = (r?: Regla): RuleDraft => ({
  type: r?.type ?? 'PERCENT',
  percent: r?.percent ? String(Number(r.percent)) : '',
  fixedAmount: r?.fixedAmount ? String(Number(r.fixedAmount)) : '',
});

const toRule = (d: RuleDraft) => ({
  type: d.type,
  percent: d.type === 'FIXED' || d.percent === '' ? null : Number(d.percent),
  fixedAmount: d.type === 'PERCENT' || d.fixedAmount === '' ? null : Number(d.fixedAmount),
});

/** Example for a L 200 service, so the owner sees what each rule means. */
function preview(d: RuleDraft) {
  const p = d.type === 'FIXED' ? 0 : Number(d.percent) || 0;
  const f = d.type === 'PERCENT' ? 0 : Number(d.fixedAmount) || 0;
  return formatHNL(Math.min(200, (200 * p) / 100 + f));
}

export function CommissionRules({
  barberId,
  name,
  onDone,
}: {
  barberId: string;
  name: string;
  onDone: () => void;
}) {
  const query = useQuery({
    queryKey: ['reglas', barberId],
    queryFn: () =>
      api.get<{ reglas: Regla[] }>(`/comisiones/reglas/${barberId}`).then((r) => r.reglas),
  });
  return (
    <DialogContent title="Comisión" description={name} className="sm:max-w-xl">
      {query.isLoading ? (
        <div className="h-48 animate-pulse rounded-panel bg-surface-2" aria-busy />
      ) : query.isError ? (
        <p className="text-danger">{errorMessage(query.error)}</p>
      ) : (
        <RulesForm barberId={barberId} reglas={query.data!} onDone={onDone} />
      )}
    </DialogContent>
  );
}

function RulesForm({
  barberId,
  reglas,
  onDone,
}: {
  barberId: string;
  reglas: Regla[];
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const servicios = useServicios();
  const base = reglas.find((r) => r.servicioId === null);
  const [def, setDef] = useState<RuleDraft>(toDraft(base));
  const [productPercent, setProductPercent] = useState(
    base?.productPercent ? String(Number(base.productPercent)) : '',
  );
  const [exceptions, setExceptions] = useState(
    reglas.filter((r) => r.servicioId).map((r) => ({ servicioId: r.servicioId!, ...toDraft(r) })),
  );
  const [error, setError] = useState<string | null>(null);

  const available = (servicios.data ?? []).filter(
    (s) => !exceptions.some((e) => e.servicioId === s.id),
  );

  const save = useMutation({
    mutationFn: (body: unknown) => api.put(`/comisiones/reglas/${barberId}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reglas', barberId] });
      qc.invalidateQueries({ queryKey: ['team'] });
      toast.success('Comisión actualizada');
      onDone();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const submit = () => {
    const parsed = commissionRulesSchema.safeParse({
      default: toRule(def),
      productPercent: productPercent === '' ? null : Number(productPercent),
      exceptions: exceptions.map((e) => ({ servicioId: e.servicioId, ...toRule(e) })),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisa los valores');
      return;
    }
    setError(null);
    save.mutate(parsed.data);
  };

  return (
    <div className="grid gap-6">
      <section>
        <h3 className="mb-2 text-sm font-medium">Regla general de servicios</h3>
        <RuleEditor value={def} onChange={setDef} />
        <p className="mt-2 text-[13px] text-muted">
          En un servicio de L 200.00 gana {preview(def)}.
        </p>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium">Productos vendidos</h3>
        <div className="flex items-center gap-2">
          <NumberBox
            value={productPercent}
            onChange={setProductPercent}
            suffix="%"
            label="Porcentaje sobre productos"
          />
          <span className="text-[13px] text-muted">Vacío: no gana comisión por productos.</span>
        </div>
      </section>

      <section>
        <h3 className="mb-1 text-sm font-medium">Excepciones por servicio</h3>
        <p className="mb-3 text-[13px] text-muted">
          Reemplazan la regla general en ese servicio. Las propinas nunca generan comisión.
        </p>
        <ul className="grid gap-3">
          {exceptions.map((e, i) => (
            <li key={e.servicioId} className="rounded-control border border-line p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="truncate text-sm font-medium">
                  {servicios.data?.find((s) => s.id === e.servicioId)?.name ?? 'Servicio'}
                </p>
                <button
                  aria-label="Quitar excepción"
                  className="grid size-8 place-items-center rounded-control text-muted hover:bg-danger-soft hover:text-danger"
                  onClick={() => setExceptions((xs) => xs.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <RuleEditor
                value={e}
                onChange={(d) =>
                  setExceptions((xs) => xs.map((x, j) => (j === i ? { ...x, ...d } : x)))
                }
              />
            </li>
          ))}
        </ul>
        {available.length > 0 && (
          <div className="mt-3 flex items-center gap-2">
            <Select
              aria-label="Agregar excepción"
              value=""
              onChange={(ev) => {
                if (ev.target.value)
                  setExceptions((xs) => [...xs, { servicioId: ev.target.value, ...toDraft() }]);
              }}
            >
              <option value="">Agregar excepción para un servicio…</option>
              {available.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Plus className="size-4 shrink-0 text-muted" />
          </div>
        )}
      </section>

      {error && <p className="text-[13px] text-danger">{error}</p>}
      <div className="flex justify-end border-t border-line pt-5">
        <Button loading={save.isPending} onClick={submit}>
          Guardar comisión
        </Button>
      </div>
    </div>
  );
}

function RuleEditor({ value, onChange }: { value: RuleDraft; onChange: (v: RuleDraft) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Tipo de comisión"
        value={value.type}
        onChange={(type) => onChange({ ...value, type })}
        options={TYPES}
        className="w-full sm:w-auto"
      />
      {value.type !== 'FIXED' && (
        <NumberBox
          value={value.percent}
          onChange={(percent) => onChange({ ...value, percent })}
          suffix="%"
          label="Porcentaje"
        />
      )}
      {value.type === 'MIXED' && <span className="text-sm text-muted">+</span>}
      {value.type !== 'PERCENT' && (
        <NumberBox
          value={value.fixedAmount}
          onChange={(fixedAmount) => onChange({ ...value, fixedAmount })}
          prefix="L"
          label="Monto fijo"
        />
      )}
    </div>
  );
}

function NumberBox({
  value,
  onChange,
  prefix,
  suffix,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  prefix?: string;
  suffix?: string;
  label: string;
}) {
  return (
    <div className="relative w-28">
      {prefix && (
        <span className="money pointer-events-none absolute top-2.5 left-3 text-sm text-muted">
          {prefix}
        </span>
      )}
      <input
        aria-label={label}
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
        className={`money h-10 w-full rounded-control border border-line-strong bg-surface text-right text-[15px] ${prefix ? 'pl-7' : 'pl-3'} ${suffix ? 'pr-8' : 'pr-3'} focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/20`}
      />
      {suffix && (
        <span className="money pointer-events-none absolute top-2.5 right-3 text-sm text-muted">
          {suffix}
        </span>
      )}
    </div>
  );
}
