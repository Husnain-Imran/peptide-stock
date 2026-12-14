import { createHash } from 'crypto';
import {
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  FindOptionsWhere,
  ILike,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  Not,
  Repository,
} from 'typeorm';
import { auth } from 'src/auth/better-auth';
import { OnboardingStatus } from 'src/users/enums/OnboardingStatus.enum';
import { UsersService } from 'src/users/users.service';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { ListInvitationsDto } from './dto/list-invitations.dto';
import { Invitation } from './entities/invitation.entity';
import { generateInviteToken, hashInviteToken } from './invitation-token';
import { getInvitationStatus } from './helpers/invitation-status.helper';
import { InvitationStatus } from './enums/InvitationStatus.enum';

const INVITE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours

// A real accept goes from "claim" to "account linked" in about a second. A claim
// still without an account after this long was interrupted (crash, failed undo).
const STUCK_CLAIM_MS = 5 * 60 * 1000; // 5 minutes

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

    // 2-4 run under a per-email lock: two admins inviting the same email at the
    // same moment wait in line, so the second one sees the first one's invite.
    await this.releaseStuckClaims({ email: dto.email });
    const { invitation, token } = await this.withEmailLock(
      dto.email,
      async (manager) => {
        const repo = manager.getRepository(Invitation);

        // 2. Only one pending invite per email (use resend instead)
        const pending = await repo.findOne({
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
        const invitation = await repo.save(
          repo.create({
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
        return { invitation, token };
      },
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

    // Stuck claims show as pending again (not "accepted" with no account)
    await this.releaseStuckClaims();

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
    await this.releaseStuckClaims({ id });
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
    // The lock is per email, so read the email first (404 if the invite is unknown)
    const target = await this.invitationRepo.findOne({ where: { id } });
    if (!target) {
      throw new NotFoundException('Invitation not found');
    }
    await this.releaseStuckClaims({ id });

    // Same per-email lock as create(); it also runs everything in one transaction
    const { invitation, token } = await this.withEmailLock(
      target.email,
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

        // 2b. One working invite per email, the same rule as create()
        //     (e.g. a NEW invite was created after this one expired).
        //     Step 1 already revoked the old invite, so it doesn't count itself.
        //     Throw = rollback: the old invite is NOT revoked.
        const otherPending = await repo.findOne({
          where: {
            email: old.email,
            acceptedAt: IsNull(),
            revokedAt: IsNull(),
            expiresAt: MoreThan(new Date()),
          },
        });
        if (otherPending) {
          throw new ConflictException(
            'Another pending invite already exists for this email; resend that one instead',
          );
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

  // PUBLIC: the invited person sets a password → account created → signed in.
  // Returns the response body + the Set-Cookie values for the controller to forward.
  // requestHeaders = the browser's request headers, used ONLY for the auto sign-in (step 5).
  async accept(dto: AcceptInvitationDto, requestHeaders: Headers) {
    const tokenHash = hashInviteToken(dto.token);

    // 0. Is the link usable at all? → 404 / 409 INVITE_ALREADY_ACCEPTED / 410
    const preview = await this.findUsableByToken(dto.token);

    // 0b. Clean 409 if the email became a user some other way (Better Auth would give a 500)
    if (await this.usersService.findByEmail(preview.email)) {
      throw new ConflictException(
        'A user with this email already exists. Please sign in.',
      );
    }

    // 1. CLAIM: check + write in ONE query. Only one request can win.
    const claim = await this.invitationRepo.update(
      {
        tokenHash,
        acceptedAt: IsNull(),
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      { acceptedAt: new Date() },
    );
    if (claim.affected === 0) {
      await this.findUsableByToken(dto.token); // throws 404 / 409 / 410
      throw new ConflictException('This invite can no longer be used'); // safety net
    }

    // Reuse the invite from step 0 instead of reading it again: the claim only set
    // acceptedAt. A second read here could fail AFTER the claim but BEFORE the undo
    // below, leaving a used link with no account (PR review finding).
    const invitation = preview;

    // 2. Create the account through Better Auth (it hashes the password)
    let userId: string;
    try {
      const { user } = await auth.api.createUser({
        body: {
          email: invitation.email,
          password: dto.password,
          name: `${invitation.firstName} ${invitation.lastName}`,
          role: invitation.role, // from the invite, never from the request
          data: {
            firstName: invitation.firstName,
            lastName: invitation.lastName,
            phone: invitation.phone,
            onboardingStatus: OnboardingStatus.BASIC_INFO,
          },
        },
      });
      userId = user.id;
    } catch (error) {
      // 3. UNDO the claim so the link still works, then pass the error on
      await this.invitationRepo.update(
        { id: invitation.id },
        { acceptedAt: null },
      );
      throw error;
    }

    // 4. Link the invite to the new user
    await this.invitationRepo.update(
      { id: invitation.id },
      { acceptedUserId: userId },
    );

    // 5. Sign them in. returnHeaders: true → we get Better Auth's Set-Cookie back.
    //    If this fails, the account still exists: NO undo, they can sign in by hand.
    let setCookie: string[] = [];
    try {
      const { headers } = await auth.api.signInEmail({
        body: { email: invitation.email, password: dto.password },
        // Browser headers → the session row gets userAgent/IP ("which device?").
        // Never pass them to createUser: with headers it looks for an admin session → 401.
        headers: requestHeaders,
        returnHeaders: true,
      });
      setCookie = headers.getSetCookie();
    } catch {
      // keep going: the account was created, only the auto sign-in failed
    }

    return {
      body: {
        email: invitation.email,
        signedIn: setCookie.length > 0,
        nextStep: OnboardingStatus.BASIC_INFO, // frontend goes to the basic-info page
      },
      setCookie,
    };
  }

  // Finds the invite behind a link, or throws the right error if it can't be used.
  // Used by check() and accept().
  private async findUsableByToken(token: string): Promise<Invitation> {
    await this.releaseStuckClaims({ tokenHash: hashInviteToken(token) });
    const invitation = await this.invitationRepo.findOne({
      where: { tokenHash: hashInviteToken(token) }, // same hash as when we created it
      relations: { invitedBy: true }, // also load the inviter's user row (for the suspend check)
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
    // Inviter suspended → their unused invites stop working (same answer as revoked).
    // Checked at use time, so nothing to update when someone is suspended.
    // Placed after ACCEPTED: a used invite still says "already used, please sign in".
    if (invitation.invitedBy?.banned) {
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

  // Self-heal for interrupted accepts (PR review): a claim older than
  // STUCK_CLAIM_MS with no account linked, and no user with that email, was cut
  // off between "claim" and "create account" (server crash, failed undo).
  // Clearing acceptedAt makes the invite usable again; every status rule stays as is.
  // Runs before any read of an invite's status. `scope` limits it to one invite/email.
  private async releaseStuckClaims(
    scope: { id?: string; email?: string; tokenHash?: string } = {},
  ): Promise<void> {
    const qb = this.invitationRepo
      .createQueryBuilder()
      .update(Invitation)
      .set({ acceptedAt: null })
      .where('invitation.accepted_at IS NOT NULL')
      .andWhere('invitation.accepted_user_id IS NULL')
      .andWhere('invitation.accepted_at <= :cutoff', {
        cutoff: new Date(Date.now() - STUCK_CLAIM_MS),
      })
      // If the account WAS created (only the link step failed), leave it accepted
      .andWhere(
        'NOT EXISTS (SELECT 1 FROM `user` u WHERE u.email = invitation.email)',
      );
    if (scope.id) qb.andWhere('invitation.id = :id', { id: scope.id });
    if (scope.email)
      qb.andWhere('invitation.email = :email', { email: scope.email });
    if (scope.tokenHash)
      qb.andWhere('invitation.token_hash = :tokenHash', {
        tokenHash: scope.tokenHash,
      });
    await qb.execute();
  }

  // Runs `work` in a transaction while holding a MySQL named lock for this email,
  // so create/resend for the SAME email can't run at the same time (PR review:
  // two admins clicking at once could both pass the "pending invite?" check).
  // GET_LOCK belongs to one DB connection and is NOT released by COMMIT, so we use
  // our own QueryRunner (one connection), take the lock BEFORE the transaction
  // starts and release it AFTER the commit, so the next caller sees our row.
  private async withEmailLock<T>(
    email: string,
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    // Lock names max 64 chars: hash the email
    const lockName = `invite:${createHash('sha256').update(email).digest('hex').slice(0, 40)}`;
    const runner = this.invitationRepo.manager.connection.createQueryRunner();
    await runner.connect();
    try {
      // GET_LOCK: 1 = got it, 0 = waited 10 s without getting it
      const rows = (await runner.query('SELECT GET_LOCK(?, 10) AS got', [
        lockName,
      ])) as { got: number | string | null }[];
      if (Number(rows[0]?.got) !== 1) {
        throw new ConflictException(
          'Another change for this email is in progress; try again',
        );
      }
      try {
        await runner.startTransaction();
        try {
          const result = await work(runner.manager);
          await runner.commitTransaction();
          return result;
        } catch (error) {
          await runner.rollbackTransaction();
          throw error;
        }
      } finally {
        await runner.query('SELECT RELEASE_LOCK(?)', [lockName]);
      }
    } finally {
      await runner.release();
    }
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
