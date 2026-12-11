import {
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsWhere,
  ILike,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  Not,
  Repository,
} from 'typeorm';
import { UsersService } from 'src/users/users.service';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { ListInvitationsDto } from './dto/list-invitations.dto';
import { Invitation } from './entities/invitation.entity';
import { generateInviteToken, hashInviteToken } from './invitation-token';
import { getInvitationStatus } from './helpers/invitation-status.helper';
import { InvitationStatus } from './enums/InvitationStatus.enum';

const INVITE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours

@Injectable()
export class InvitationsService {
  constructor(
    @InjectRepository(Invitation)
    private readonly invitationRepo: Repository<Invitation>,
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}
  // The ONE place that decides what an invite looks like in API responses.
  // Never includes tokenHash.
  private toResponse(invitation: Invitation, inviteLink?: string) {
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      phone: invitation.phone,
      status: getInvitationStatus(invitation),
      expiresAt: invitation.expiresAt,
      acceptedAt: invitation.acceptedAt,
      revokedAt: invitation.revokedAt,
      createdAt: invitation.createdAt,
      ...(inviteLink && { inviteLink }),
    };
  }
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

    // 5. Response: never tokenHash; the link only in dev
    return this.toResponse(
      invitation,
      this.configService.get<boolean>('RETURN_INVITE_LINK')
        ? this.buildInviteLink(token)
        : undefined,
    );
  }

  // Admin list: paginated, optional filters by role, status and search text.
  async findAll(query: ListInvitationsDto) {
    const { page, limit, role, status, search } = query;

    // Empty filter = "all invites". We add to it step by step (AND).
    const filters: FindOptionsWhere<Invitation> = {};

    // ?role=sales_rep → only that role
    if (role) {
      filters.role = role;
    }

    // ?status=pending → copy statusWhere's conditions into filters
    if (status) {
      Object.assign(filters, this.statusWhere(status, new Date()));
    }

    // ?search=ali → email OR first name OR last name contains "ali".
    // An array of where objects means OR; each copy keeps the filters above.
    let where: FindOptionsWhere<Invitation> | FindOptionsWhere<Invitation>[] =
      filters;

    if (search) {
      const contains = ILike(`%${search}%`);
      where = [
        { ...filters, email: contains },
        { ...filters, firstName: contains },
        { ...filters, lastName: contains },
      ];
    }

    const [items, total] = await this.invitationRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' }, // newest first
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      // toResponse: never return tokenHash
      items: items.map((invitation) => this.toResponse(invitation)),
      total,
      page,
      limit,
      totalPage: Math.ceil(total / limit),
    };
  }

  async revoke(id: string) {
    const result = await this.invitationRepo.update(
      {
        id,
        acceptedAt: IsNull(),
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      { revokedAt: new Date() },
    );
    // Nothing changed → find out why, to give a clear error
    if (result.affected === 0) {
      const invitation = await this.invitationRepo.findOne({ where: { id } });
      if (!invitation) {
        throw new NotFoundException('Invitation not found');
      }
      throw new ConflictException(
        `Invitation is already ${getInvitationStatus(invitation)}`,
      );
    }

    // 3. Changed → return the updated invite
    const invitation = await this.invitationRepo.findOneByOrFail({ id });
    return this.toResponse(invitation);
  }

  // Admin re-sends a pending or expired invite: close the old one, create a fresh one.
  // Both writes in ONE transaction: all or nothing.
  async resend(id: string, inviterId: string) {
    const { invitation, token } = await this.invitationRepo.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(Invitation); // must use THIS repo inside

        // 1. Close the old invite (pending or expired): check + write in one step
        const result = await repo.update(
          { id, acceptedAt: IsNull(), revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
        if (result.affected === 0) {
          const existing = await repo.findOne({ where: { id } });
          if (!existing) {
            throw new NotFoundException('Invitation not found');
          }
          throw new ConflictException(
            `Invitation is already ${getInvitationStatus(existing)}; create a new invite instead`,
          );
        }

        const old = await repo.findOneByOrFail({ id });

        // 2. They may have become a user since → throw = rollback of step 1
        if (await this.usersService.findByEmail(old.email)) {
          throw new ConflictException('A user with this email already exists');
        }

        // 3. Fresh token, fresh 72 h, same person
        const { token, tokenHash } = generateInviteToken();
        const invitation = await repo.save(
          repo.create({
            email: old.email,
            role: old.role,
            firstName: old.firstName,
            lastName: old.lastName,
            phone: old.phone,
            invitedById: inviterId, // who resent it
            tokenHash,
            expiresAt: new Date(Date.now() + INVITE_TTL_MS),
          }),
        );

        return { invitation, token };
      },
    );

    // 4. Same response as create (link only in dev)
    return this.toResponse(
      invitation,
      this.configService.get<boolean>('RETURN_INVITE_LINK')
        ? this.buildInviteLink(token)
        : undefined,
    );
  }

  // PUBLIC: the accept page calls this first to show "Hi Rep, set your password".
  // Returns only what that page needs (no id, phone, inviter).
  async check(token: string) {
    const invitation = await this.findUsableByToken(token);
    return {
      email: invitation.email,
      firstName: invitation.firstName,
      lastName: invitation.lastName,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    };
  }

  // Finds the invite behind a link, or throws the right error if it can't be used.
  // Used by check() now and by accept() in 5a-2.
  private async findUsableByToken(token: string): Promise<Invitation> {
    const invitation = await this.invitationRepo.findOne({
      where: { tokenHash: hashInviteToken(token) }, // same hash as when we created it
    });

    if (!invitation) {
      throw new NotFoundException({
        message: 'This invite link is not valid',
        code: 'INVITE_NOT_FOUND',
      });
    }

    const status = getInvitationStatus(invitation);

    if (status === InvitationStatus.ACCEPTED) {
      throw new ConflictException({
        message: 'This invite has already been used. Please sign in.',
        code: 'INVITE_ALREADY_ACCEPTED',
      });
    }
    if (status === InvitationStatus.REVOKED) {
      throw new GoneException({
        message: 'This invite was cancelled',
        code: 'INVITE_REVOKED',
      });
    }
    if (status === InvitationStatus.EXPIRED) {
      throw new GoneException({
        message: 'This invite has expired. Ask your admin to resend it.',
        code: 'INVITE_EXPIRED',
      });
    }

    return invitation; // pending ✅
  }

  // Turns a status into "which rows match" for the database.
  // Same order as getInvitationStatus(): accepted → revoked → expired → pending.
  private statusWhere(
    status: InvitationStatus,
    now: Date,
  ): FindOptionsWhere<Invitation> {
    // 1. Used: acceptedAt has a value
    if (status === InvitationStatus.ACCEPTED) {
      return { acceptedAt: Not(IsNull()) };
    }

    // 2. Not used, but cancelled
    if (status === InvitationStatus.REVOKED) {
      return {
        acceptedAt: IsNull(),
        revokedAt: Not(IsNull()),
      };
    }

    // 3. Not used, not cancelled, and time is up
    if (status === InvitationStatus.EXPIRED) {
      return {
        acceptedAt: IsNull(),
        revokedAt: IsNull(),
        expiresAt: LessThanOrEqual(now),
      };
    }

    // 4. Pending: not used, not cancelled, still has time
    return {
      acceptedAt: IsNull(),
      revokedAt: IsNull(),
      expiresAt: MoreThan(now),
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
