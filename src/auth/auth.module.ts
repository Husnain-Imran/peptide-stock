import { Module } from '@nestjs/common';

// Better Auth handles sign-in/sign-out under /api/auth/* (mounted in main.ts).
// Our pieces live next to it: better-auth.ts (config), guard/session.guard.ts,
// decorators/ (e.g. @AllowIncompleteOnboarding). Nothing to register here yet.
@Module({})
export class AuthModule {}
