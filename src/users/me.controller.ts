import { Controller, Get, UseGuards } from '@nestjs/common';
import { AllowIncompleteOnboarding } from 'src/auth/decorators/allow-incomplete-onboarding.decorator';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { OnboardingStatus } from './enums/OnboardingStatus.enum';

@Controller('me')
export class MeController {
  // "Who am I, and where should I be?" The frontend calls this on every app load.
  // Allowed during onboarding, or the frontend could never find out it should redirect.
  @UseGuards(SessionGuard)
  @AllowIncompleteOnboarding()
  @Get()
  me(@CurrentUser() user: AuthUser) {
    const done = user.onboardingStatus === OnboardingStatus.COMPLETED;

    // Hand-picked fields: we decide exactly what leaves the server
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      role: user.role,
      onboardingStatus: user.onboardingStatus,
      nextStep: done ? null : user.onboardingStatus, // null = go into the app
    };
  }
}
