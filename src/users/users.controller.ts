import { Controller, Get, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { JwtAuthGuard } from 'src/auth/guard/JwtAuthGuard';
import { CurrentUser } from './decorators/current-user.decorator';
import { User } from './entities/user.entity';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}
  // @Serialize(User)
  @UseGuards(JwtAuthGuard)
  @Get('check')
  check(@CurrentUser() user: User) {
    console.log('user in check route', user);
    return user;
  }
}
