export const ROLES = ['OWNER', 'BARBER', 'CLIENT'] as const;
export type Role = (typeof ROLES)[number];

export const CITA_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export type CitaStatus = (typeof CITA_STATUSES)[number];

export const PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const COMMISSION_TYPES = ['PERCENT', 'FIXED', 'MIXED'] as const;
export type CommissionType = (typeof COMMISSION_TYPES)[number];

export const PLANS = ['BASICO', 'PRO'] as const;
export type Plan = (typeof PLANS)[number];

export const SUBSCRIPTION_STATUSES = ['TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELLED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Spanish (Honduras) labels for UI. */
export const ROLE_LABEL: Record<Role, string> = {
  OWNER: 'Propietario',
  BARBER: 'Barbero',
  CLIENT: 'Cliente',
};

export const CITA_STATUS_LABEL: Record<CitaStatus, string> = {
  PENDING: 'Pendiente',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Completada',
  CANCELLED: 'Cancelada',
  NO_SHOW: 'No asistió',
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
};
