import { Body, Controller, Patch, UseGuards } from '@nestjs/common';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';
import { CurrentUser } from 'src/users/decorators/current-user.decorator';
import { UsersService } from 'src/users/users.service';
import { BasicInfoDto } from './dto/basic-info.dto';

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly usersService: UsersService) {}

  // Onboarding step 2 (any role, must be signed in): confirm names/phone → completed.
  // The user id comes from the cookie, never from the body.
  @UseGuards(SessionGuard)
  @Patch('basic-info')
  basicInfo(@CurrentUser() user: AuthUser, @Body() dto: BasicInfoDto) {
    return this.usersService.completeBasicInfo(user.id, dto);
  }
}
