import { auth } from '../better-auth';
import type { Request } from 'express';
// Types inferred from YOUR Better Auth config (includes firstName, role, onboardingStatus…)
export type AuthSession = typeof auth.$Infer.Session;
export type AuthUser = AuthSession['user'];

// A request that passed SessionGuard: req.user and req.session are always set

export interface AuthenticatedRequest extends Request {
  user: AuthUser;
  session: AuthSession['session'];
}
