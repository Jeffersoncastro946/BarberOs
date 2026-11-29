import type { Slot } from '@barberos/shared';
import { api } from '@/lib/api';

export interface PublicServicio {
  id: string;
  name: string;
  description: string | null;
  durationMin: number;
  price: string;
}

export interface PublicBarber {
  id: string;
  name: string;
  bio: string | null;
  photoUrl: string | null;
}

export interface PublicBarberia {
  name: string;
  slug: string;
  phone: string | null;
  address: string | null;
  description: string | null;
  openingHours: { weekday: number; openMin: number; closeMin: number }[];
  cancellationHours: number;
}

export interface PublicPage {
  barberia: PublicBarberia;
  servicios: PublicServicio[];
  barbers: PublicBarber[];
}

export interface ManagedBooking {
  booking: {
    status: 'PENDING' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
    startsAt: string;
    endsAt: string;
    serviceName: string;
    price: string;
    durationMin: number;
    barberName: string;
    clientName: string;
    canModify: boolean;
  };
  barberia: Pick<PublicBarberia, 'name' | 'slug' | 'address' | 'phone' | 'cancellationHours'>;
}

export const publicApi = {
  page: (slug: string) => api.get<PublicPage>(`/public/b/${slug}`),
  availability: (slug: string, servicioId: string, barberId: string, date: string) =>
    api
      .get<{ slots: Slot[] }>(
        `/public/b/${slug}/availability?${new URLSearchParams({ servicioId, barberId, date })}`,
      )
      .then((r) => r.slots),
  book: (slug: string, body: unknown) =>
    api.post<{ booking: { id: string; startsAt: string; barberId: string }; token: string }>(
      `/public/b/${slug}/bookings`,
      body,
    ),
  manage: (token: string) => api.get<ManagedBooking>(`/public/bookings/${token}`),
  manageAvailability: (token: string, date: string) =>
    api
      .get<{ slots: Slot[] }>(`/public/bookings/${token}/availability?date=${date}`)
      .then((r) => r.slots),
  cancel: (token: string) => api.post<void>(`/public/bookings/${token}/cancel`),
  reschedule: (token: string, startsAt: string) =>
    api.post<{ token: string }>(`/public/bookings/${token}/reschedule`, { startsAt }),
};
