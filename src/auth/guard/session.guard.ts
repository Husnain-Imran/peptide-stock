import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { fromNodeHeaders } from 'better-auth/node';
import { OnboardingStatus } from 'src/users/enums/OnboardingStatus.enum';
import { auth } from '../better-auth';
import { ALLOW_INCOMPLETE_ONBOARDING } from '../decorators/allow-incomplete-onboarding.decorator';
import { AuthenticatedRequest } from '../types/auth.types';

// Answers two questions on every protected route:
// 1. Are you signed in? (cookie → session)          no → 401
// 2. Have you finished onboarding?                   no → 403 ONBOARDING_INCOMPLETE
//    (skipped on routes marked @AllowIncompleteOnboarding())
// The onboarding check lives here, not in a global guard, because global guards
// run BEFORE this one and wouldn't know who the user is yet.
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    // 1. Ask Better Auth: does this request's cookie belong to a valid session?
    const result = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });
    if (!result) {
      throw new UnauthorizedException('Not signed in');
    }
    request.user = result.user;
    request.session = result.session;

    // 2. Routes marked @AllowIncompleteOnboarding() work during onboarding
    const allowIncomplete = this.reflector.getAllAndOverride<boolean>(
      ALLOW_INCOMPLETE_ONBOARDING,
      [context.getHandler(), context.getClass()], // method label, then class label
    );

    // 3. Everything else needs a finished onboarding (the backend lock)
    if (
      !allowIncomplete &&
      result.user.onboardingStatus !== OnboardingStatus.COMPLETED
    ) {
      throw new ForbiddenException({
        message: 'Finish onboarding first',
        code: 'ONBOARDING_INCOMPLETE',
        nextStep: result.user.onboardingStatus, // e.g. "basic_info"
      });
    }

    return true;
  }
}
