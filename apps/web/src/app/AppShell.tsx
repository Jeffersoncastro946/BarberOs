import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChartColumn,
  Contact,
  HandCoins,
  House,
  LogOut,
  Menu,
  Package,
  Receipt,
  Scissors,
  Settings,
  ShoppingBag,
  Users,
  Vault,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ROLE_LABEL, type Role } from '@barberos/shared';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { useLogout, useSession } from '@/features/auth/useSession';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  end?: boolean;
}

const NAV: { group: string | null; items: NavItem[] }[] = [
  {
    group: null,
    items: [
      { to: '/app', label: 'Inicio', icon: House, roles: ['OWNER', 'BARBER'], end: true },
      { to: '/app/agenda', label: 'Agenda', icon: CalendarDays, roles: ['OWNER', 'BARBER'] },
      { to: '/app/pos', label: 'Punto de venta', icon: ShoppingBag, roles: ['OWNER'] },
      { to: '/app/ventas', label: 'Ventas', icon: Receipt, roles: ['OWNER'] },
      { to: '/app/caja', label: 'Caja', icon: Vault, roles: ['OWNER'] },
    ],
  },
  {
    group: 'Finanzas',
    items: [
      { to: '/app/reportes', label: 'Reportes', icon: ChartColumn, roles: ['OWNER'] },
      { to: '/app/gastos', label: 'Gastos', icon: Wallet, roles: ['OWNER'] },
      { to: '/app/comisiones', label: 'Comisiones', icon: HandCoins, roles: ['OWNER', 'BARBER'] },
    ],
  },
  {
    group: 'Negocio',
    items: [
      { to: '/app/clientes', label: 'Clientes', icon: Contact, roles: ['OWNER'] },
      { to: '/app/servicios', label: 'Servicios', icon: Scissors, roles: ['OWNER'] },
      { to: '/app/productos', label: 'Productos', icon: Package, roles: ['OWNER'] },
      { to: '/app/equipo', label: 'Equipo', icon: Users, roles: ['OWNER'] },
      { to: '/app/configuracion', label: 'Configuración', icon: Settings, roles: ['OWNER'] },
    ],
  },
];

export function AppShell() {
  const { data: user } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  if (!user) return null;
  const groups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => i.roles.includes(user.role)),
  })).filter((g) => g.items.length > 0);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Logo />
      </div>

      <div className="mx-3 mb-4 rounded-control bg-surface-2 px-3 py-2.5">
        <p className="truncate text-sm font-medium">{user.barberia.name}</p>
        <p className="truncate text-[13px] text-muted">/b/{user.barberia.slug}</p>
      </div>

      <nav className="grid gap-0.5 overflow-y-auto px-3" aria-label="Principal">
        {groups.map((g) => (
          <div key={g.group ?? 'main'} className="grid gap-0.5">
            {g.group && <p className="mt-4 mb-1 px-3 text-[12px] text-muted">{g.group}</p>}
            {g.items.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-9 items-center gap-3 rounded-control px-3 text-sm transition-colors',
                    isActive
                      ? 'bg-surface-2 font-medium text-ink before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent'
                      : 'text-ink-2 hover:bg-surface-2/70 hover:text-ink',
                  )
                }
              >
                <Icon className="size-4" strokeWidth={1.75} />
                {label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="mt-auto border-t border-line p-3">
        <div className="flex items-center gap-3 px-2 py-1.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-medium text-bg">
            {user.name.charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="text-[13px] text-muted">{ROLE_LABEL[user.role]}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cerrar sesión"
            loading={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login') })}
          >
            {!logout.isPending && <LogOut strokeWidth={1.75} />}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-[240px_minmax(0,1fr)] print:block">
      <aside className="sticky top-0 hidden h-[100dvh] border-r border-line bg-surface lg:block print:!hidden">
        {sidebar}
      </aside>

      <header className="sticky top-0 z-20 flex h-14 print:hidden items-center justify-between border-b border-line bg-surface px-4 lg:hidden">
        <Logo />
        <Button variant="ghost" size="icon" aria-label="Abrir menú" onClick={() => setOpen(true)}>
          <Menu strokeWidth={1.75} />
        </Button>
      </header>

      {open && (
        <div className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal>
          <button
            className="absolute inset-0 bg-ink/40"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-surface shadow-xl">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Cerrar menú"
              className="absolute top-3.5 right-3"
              onClick={() => setOpen(false)}
            >
              <X strokeWidth={1.75} />
            </Button>
            {sidebar}
          </aside>
        </div>
      )}

      <main className="min-w-0 px-4 py-6 sm:px-8 lg:px-10 lg:py-8 print:p-0">
        <Outlet />
      </main>
    </div>
  );
}
