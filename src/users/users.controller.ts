import { Controller } from '@nestjs/common';
import { UsersService } from './users.service';

// "Who am I?" moved to GET /me (me.controller.ts).
// User management routes (e.g. suspend in lesson 6) will live here.
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}
}
