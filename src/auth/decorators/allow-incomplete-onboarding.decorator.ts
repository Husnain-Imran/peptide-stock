import { SetMetadata } from '@nestjs/common';

// The shared name: the decorator writes it, SessionGuard reads it.
export const ALLOW_INCOMPLETE_ONBOARDING = 'allowIncompleteOnboarding';

// Put this on routes a signed-in user may use BEFORE finishing onboarding
// (the onboarding steps themselves and GET /me). Everything else needs "completed".
export const AllowIncompleteOnboarding = () =>
  SetMetadata(ALLOW_INCOMPLETE_ONBOARDING, true);
