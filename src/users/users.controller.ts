import { Controller, Get, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { User } from './entities/user.entity';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}
  // @Serialize(User)
  @UseGuards(SessionGuard)
  @Get('check')
  check(@CurrentUser() user: AuthUser) {
    console.log('user in check route', user);
    return user;
  }
}
