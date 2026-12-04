import { Module } from '@nestjs/common';

// Old JWT sign-in/sign-up removed (Better Auth replaces them).
// JwtStrategy stays until SessionGuard replaces JwtAuthGuard (step 2f).
@Module({})
export class AuthModule {}
