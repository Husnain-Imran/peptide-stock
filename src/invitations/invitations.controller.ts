import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { SessionGuard } from 'src/auth/guard/session.guard';
import type { AuthUser } from 'src/auth/types/auth.types';
import { CurrentUser } from 'src/users/decorators/current-user.decorator';
import { Roles } from 'src/users/decorators/role.decorator';
import { Role } from 'src/users/enums/Role.enum';
import { RolesGuard } from 'src/users/guards/roles.guard';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CheckInvitationDto } from './dto/check-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { ListInvitationsDto } from './dto/list-invitations.dto';
import { InvitationsService } from './invitations.service';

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

  // PUBLIC (no guards): the person has no account yet; the token is the proof.
  @Get('check')
  check(@Query() query: CheckInvitationDto) {
    return this.invitationsService.check(query.token);
  }

  // PUBLIC: set a password → account created → signed in (201).
  // Forwards Better Auth's Set-Cookie so the browser gets the session cookie.
  // Stricter limit: public + each call hashes a password (slow on purpose) → 5/min per IP.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('accept')
  async accept(
    @Body() dto: AcceptInvitationDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Pass the browser's headers on so the new session records the device (user-agent, IP).
    const { body, setCookie } = await this.invitationsService.accept(
      dto,
      fromNodeHeaders(req.headers),
    );
    if (setCookie.length > 0) {
      res.setHeader('Set-Cookie', setCookie);
    }
    return body;
  }

  // Admin cancels a pending invite (200, not 201: nothing is created)
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  revoke(@Param('id', ParseUUIDPipe) id: string) {
    return this.invitationsService.revoke(id);
  }

  // Admin re-sends a pending/expired invite → 201 (a NEW invite is created)
  @UseGuards(SessionGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post(':id/resend')
  resend(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.invitationsService.resend(id, user.id);
  }
}
