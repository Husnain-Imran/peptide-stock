import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { Roles } from './decorators/role.decorator';
import { Role } from './enums/Role.enum';
import { RolesGuard } from './guards/roles.guard';
import { UsersService } from './users.service';

// "Who am I?" lives at GET /me (me.controller.ts).
// This controller is for admins managing other users.
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Admin suspends a user → 200 (nothing created). The user is signed out everywhere.
  // No ParseUUIDPipe: Better Auth user ids are random strings, not UUIDs.
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  suspend(
    @Param('id') id: string,
    @CurrentUser() admin: AuthUser,
    @Req() req: Request,
  ) {
    // Pass the admin's cookie on: Better Auth's banUser checks who is calling.
    return this.usersService.suspend(
      id,
      admin.id,
      fromNodeHeaders(req.headers),
    );
  }

  // Admin lifts the suspension → 200. The user can sign in again.
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/unsuspend')
  @HttpCode(HttpStatus.OK)
  unsuspend(@Param('id') id: string, @Req() req: Request) {
    return this.usersService.unsuspend(id, fromNodeHeaders(req.headers));
  }
}
