import { Module } from '@nestjs/common';
import { UsersModule } from 'src/users/users.module';
import { OnboardingController } from './onboarding.controller';

@Module({
  imports: [UsersModule], // gives us UsersService (UsersModule exports it)
  controllers: [OnboardingController],
})
export class OnboardingModule {}
