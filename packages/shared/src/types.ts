import type { Plan, Role, SubscriptionStatus } from './enums';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  membresiaId: string;
  barberia: {
    id: string;
    name: string;
    slug: string;
    plan: Plan;
    estadoSuscripcion: SubscriptionStatus;
  };
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
