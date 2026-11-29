import { useQuery } from '@tanstack/react-query';
import type { CitaStatus, PaymentMethod } from '@barberos/shared';
import { api } from '@/lib/api';

export interface Horario {
  weekday: number;
  startMin: number;
  endMin: number;
  breakStartMin: number | null;
  breakEndMin: number | null;
}

export interface Cita {
  id: string;
  barberId: string;
  servicioId: string;
  startsAt: string;
  endsAt: string;
  status: CitaStatus;
  source: 'PUBLIC' | 'ADMIN';
  serviceNameApplied: string;
  priceApplied: string;
  durationApplied: number;
  notes: string | null;
  cliente: { id: string; name: string; phone: string | null };
  venta: { id: string; number: number } | null;
}

export interface AgendaDay {
  opening: { weekday: number; openMin: number; closeMin: number } | null;
  barbers: { id: string; name: string; horario: Horario | null }[];
  citas: Cita[];
}

export interface ServicioLite {
  id: string;
  name: string;
  durationMin: number;
  price: string;
  active: boolean;
}

export interface ProductoLite {
  id: string;
  name: string;
  sku: string | null;
  price: string;
  stock: number;
  active: boolean;
}

export interface TeamMember {
  id: string;
  displayName: string | null;
  active: boolean;
  usuario: { name: string };
}

export interface ClienteLite {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

export interface CajaMovimiento {
  id: string;
  type: 'INCOME' | 'EXPENSE';
  source: 'SALE' | 'VOID' | 'EXPENSE' | 'MANUAL';
  amount: string;
  description: string;
  createdAt: string;
}

export interface CajaSummary {
  id: string;
  status: 'OPEN' | 'CLOSED';
  openingAmount: string;
  openedAt: string;
  openedByName: string | null;
  closedAt: string | null;
  closedByName: string | null;
  expectedAmount: string | null;
  countedAmount: string | null;
  difference: string | null;
  movimientos: CajaMovimiento[];
  totals: { income: string; expense: string; expected: string };
}

export interface PagoRow {
  method: PaymentMethod;
  amount: string;
}

export const memberName = (m: { displayName: string | null; usuario: { name: string } }) =>
  m.displayName ?? m.usuario.name;

export const useServicios = () =>
  useQuery({
    queryKey: ['servicios'],
    queryFn: () => api.get<{ servicios: ServicioLite[] }>('/servicios').then((r) => r.servicios),
  });

export const useProductos = (enabled = true) =>
  useQuery({
    queryKey: ['productos'],
    queryFn: () => api.get<{ productos: ProductoLite[] }>('/productos').then((r) => r.productos),
    enabled,
  });

/** OWNER only: the whole team, including inactive barbers. */
export const useTeam = (enabled = true) =>
  useQuery({
    queryKey: ['team'],
    queryFn: () => api.get<{ barbers: TeamMember[] }>('/team').then((r) => r.barbers),
    enabled,
  });

export const useCajaActual = (enabled = true) =>
  useQuery({
    queryKey: ['caja', 'current'],
    queryFn: () => api.get<{ caja: CajaSummary | null }>('/caja/current').then((r) => r.caja),
    enabled,
  });

/** Amount typed by a person → number with 2 decimals, or 0. */
export const toAmount = (v: string | number) => {
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

export const round2 = (n: number) => Math.round(n * 100) / 100;
