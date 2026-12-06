import type { ComponentType, ReactNode } from 'react';
import { createBrowserRouter, type NonIndexRouteObject } from 'react-router-dom';
import { AppShell } from './AppShell';
import { RedirectIfAuthed, RequireAuth, RequireRole } from './guards';
import { NotFoundPage } from './NotFoundPage';

/**
 * Every screen is its own chunk, loaded on first visit (React Router's `lazy`). The router
 * keeps the current page on screen until the next one has loaded, so no spinner is needed.
 */
function page(
  load: () => Promise<ComponentType>,
  wrap: (el: ReactNode) => ReactNode = (el) => el,
): Pick<NonIndexRouteObject, 'lazy'> {
  return {
    lazy: async () => {
      const Page = await load();
      return { Component: () => <>{wrap(<Page />)}</> };
    },
  };
}

const ownerOnly = (el: ReactNode) => <RequireRole roles={['OWNER']}>{el}</RequireRole>;
const guest = (el: ReactNode) => <RedirectIfAuthed>{el}</RedirectIfAuthed>;

export const router = createBrowserRouter([
  {
    path: '/',
    ...page(() => import('@/features/landing/LandingPage').then((m) => m.LandingPage)),
  },
  {
    path: '/login',
    ...page(() => import('@/features/auth/LoginPage').then((m) => m.LoginPage), guest),
  },
  {
    path: '/registro',
    ...page(() => import('@/features/auth/RegisterPage').then((m) => m.RegisterPage), guest),
  },

  // Público: página de la barbería, reserva y gestión por enlace firmado.
  {
    path: '/b/:slug',
    ...page(() => import('@/features/public/BarberiaPage').then((m) => m.BarberiaPage)),
  },
  {
    path: '/b/:slug/reservar',
    ...page(() => import('@/features/public/BookingPage').then((m) => m.BookingPage)),
  },
  {
    path: '/reserva/:token',
    ...page(() => import('@/features/public/ManageBookingPage').then((m) => m.ManageBookingPage)),
  },

  {
    path: '/app',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, ...page(() => import('@/features/home/HomePage').then((m) => m.HomePage)) },
      {
        path: 'agenda',
        ...page(() => import('@/features/agenda/AgendaPage').then((m) => m.AgendaPage)),
      },
      {
        path: 'comisiones',
        ...page(() => import('@/features/comisiones/ComisionesPage').then((m) => m.ComisionesPage)),
      },
      {
        path: 'pos',
        ...page(() => import('@/features/pos/PosPage').then((m) => m.PosPage), ownerOnly),
      },
      {
        path: 'ventas',
        ...page(() => import('@/features/pos/VentasPage').then((m) => m.VentasPage), ownerOnly),
      },
      {
        path: 'ventas/:id',
        ...page(() => import('@/features/pos/TicketPage').then((m) => m.TicketPage), ownerOnly),
      },
      {
        path: 'caja',
        ...page(() => import('@/features/caja/CajaPage').then((m) => m.CajaPage), ownerOnly),
      },
      {
        path: 'gastos',
        ...page(() => import('@/features/gastos/GastosPage').then((m) => m.GastosPage), ownerOnly),
      },
      {
        path: 'reportes',
        ...page(
          () => import('@/features/reportes/ReportesPage').then((m) => m.ReportesPage),
          ownerOnly,
        ),
      },
      {
        path: 'clientes',
        ...page(
          () => import('@/features/clientes/ClientesPage').then((m) => m.ClientesPage),
          ownerOnly,
        ),
      },
      {
        path: 'servicios',
        ...page(
          () => import('@/features/catalog/ServiciosPage').then((m) => m.ServiciosPage),
          ownerOnly,
        ),
      },
      {
        path: 'productos',
        ...page(
          () => import('@/features/catalog/ProductosPage').then((m) => m.ProductosPage),
          ownerOnly,
        ),
      },
      {
        path: 'equipo',
        ...page(() => import('@/features/team/EquipoPage').then((m) => m.EquipoPage), ownerOnly),
      },
      {
        path: 'configuracion',
        ...page(
          () => import('@/features/settings/SettingsPage').then((m) => m.SettingsPage),
          ownerOnly,
        ),
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
