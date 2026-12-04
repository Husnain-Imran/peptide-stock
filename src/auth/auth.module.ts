import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './strategy/jwt.strategy';

// Old JWT sign-in/sign-up removed (Better Auth replaces them).
// JwtStrategy stays until SessionGuard replaces JwtAuthGuard (step 2f).
@Module({
  imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
  providers: [JwtStrategy],
})
export class AuthModule {}
