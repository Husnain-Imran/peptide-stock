import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { UsersService } from 'src/users/users.service';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { Invitation } from './entities/invitation.entity';
import { generateInviteToken } from './invitation-token';

const INVITE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours

@Injectable()
export class InvitationsService {
  constructor(
    @InjectRepository(Invitation)
    private readonly invitationRepo: Repository<Invitation>,
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}

  async create(dto: CreateInvitationDto, inviterId: string) {
    // 1. The email must not belong to an existing account
    if (await this.usersService.findByEmail(dto.email)) {
      throw new ConflictException('A user with this email already exists');
    }

    // 2. Only one pending invite per email (use resend instead)
    const pending = await this.invitationRepo.findOne({
      where: {
        email: dto.email,
        acceptedAt: IsNull(),
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });
    if (pending) {
      throw new ConflictException(
        'A pending invite already exists for this email; resend it instead',
      );
    }

    // 3. Token for the link, hash for the DB
    const { token, tokenHash } = generateInviteToken();

    // 4. Save (only the hash is stored; the plain token never touches the DB)
    const invitation = await this.invitationRepo.save(
      this.invitationRepo.create({
        email: dto.email,
        role: dto.role,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone ?? null,
        invitedById: inviterId,
        tokenHash,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      }),
    );

    // 5. Response: never include tokenHash; the link only in dev
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      phone: invitation.phone,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
      ...(this.configService.get<boolean>('RETURN_INVITE_LINK') && {
        inviteLink: this.buildInviteLink(token),
      }),
    };
  }

  // Link to the frontend page that reads ?token= and shows "set your password".
  private buildInviteLink(token: string): string {
    const url = new URL(
      '/accept-invite',
      this.configService.getOrThrow<string>('APP_URL'),
    );
    url.searchParams.set('token', token);
    return url.toString();
  }
}
