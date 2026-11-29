import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, UserPlus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { ClienteLite } from './api';

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export type ClienteChoice =
  { kind: 'existing'; cliente: ClienteLite } | { kind: 'new'; name: string; phone: string } | null;

/**
 * Search an existing client by name or phone, or type a new one inline.
 * `allowNew` is off in the POS, where a walk-in sale can go without a client.
 */
export function ClientePicker({
  value,
  onChange,
  allowNew = true,
  id = 'cliente',
}: {
  value: ClienteChoice;
  onChange: (v: ClienteChoice) => void;
  allowNew?: boolean;
  id?: string;
}) {
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim());
  const results = useQuery({
    queryKey: ['clientes', 'search', term],
    queryFn: () =>
      api
        .get<{ clientes: ClienteLite[] }>(`/clientes?q=${encodeURIComponent(term)}`)
        .then((r) => r.clientes.slice(0, 6)),
    enabled: term.length >= 2 && value === null,
  });

  if (value?.kind === 'existing') {
    return (
      <div className="flex items-center justify-between gap-3 rounded-control border border-line-strong bg-surface px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-medium">{value.cliente.name}</p>
          <p className="truncate text-[13px] text-muted">
            {value.cliente.phone ?? value.cliente.email ?? 'Sin contacto'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="rounded-control p-1 text-muted hover:bg-surface-2 hover:text-ink"
          aria-label="Quitar cliente"
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  if (value?.kind === 'new') {
    return (
      <div className="grid gap-3 rounded-control border border-line bg-surface-2/50 p-3">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-medium text-ink-2">Cliente nuevo</p>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[13px] text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Buscar existente
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            id={id}
            placeholder="Nombre"
            aria-label="Nombre del cliente"
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
          />
          <Input
            placeholder="Teléfono"
            aria-label="Teléfono del cliente"
            inputMode="tel"
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
          />
        </div>
      </div>
    );
  }

  const list = results.data ?? [];
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
      <Input
        id={id}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Nombre o teléfono"
        className="pl-9"
        autoComplete="off"
      />
      {term.length >= 2 && (
        <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-control border border-line bg-surface">
          {results.isLoading && <li className="px-3 py-2.5 text-sm text-muted">Buscando…</li>}
          {list.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onChange({ kind: 'existing', cliente: c });
                  setQ('');
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-surface-2"
              >
                <span className="truncate text-sm font-medium">{c.name}</span>
                <span className="money shrink-0 text-[13px] text-muted">{c.phone ?? ''}</span>
              </button>
            </li>
          ))}
          {!results.isLoading && list.length === 0 && (
            <li className="px-3 py-2.5 text-sm text-muted">Sin coincidencias</li>
          )}
          {allowNew && (
            <li>
              <button
                type="button"
                onClick={() => {
                  const digits = /^[0-9+\-\s]+$/.test(term);
                  onChange({ kind: 'new', name: digits ? '' : term, phone: digits ? term : '' });
                  setQ('');
                }}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium hover:bg-surface-2',
                )}
              >
                <UserPlus className="size-4 text-muted" />
                Registrar «{term}» como cliente nuevo
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
