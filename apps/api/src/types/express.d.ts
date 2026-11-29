import type { Role } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. barberiaId always comes from the verified session, never the client. */
      auth?: {
        userId: string;
        barberiaId: string;
        membresiaId: string;
        role: Role;
      };
    }
  }
}

export {};
