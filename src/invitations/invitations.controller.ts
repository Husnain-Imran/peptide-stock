import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';
import { CurrentUser } from 'src/users/decorators/current-user.decorator';
import { Roles } from 'src/users/decorators/role.decorator';
import { Role } from 'src/users/enums/Role.enum';
import { RolesGuard } from 'src/users/guards/roles.guard';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { InvitationsService } from './invitations.service';

import { ListInvitationsDto } from './dto/list-invitations.dto';
import { Query } from '@nestjs/common';

@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  // Admin invites a new admin or sales rep (role comes from the body).
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateInvitationDto, @CurrentUser() user: AuthUser) {
    return this.invitationsService.create(dto, user.id);
  }
  // Admin lists invites: ?page=&limit=&role=&status=&search=
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get()
  findAll(@Query() query: ListInvitationsDto) {
    return this.invitationsService.findAll(query);
  }
}
