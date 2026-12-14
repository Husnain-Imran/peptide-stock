import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { auth } from 'src/auth/better-auth';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { Repository } from 'typeorm';
import { BasicInfoDto } from 'src/onboarding/dto/basic-info.dto';
import { OnboardingStatus } from './enums/OnboardingStatus.enum';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    private configService: ConfigService,
  ) {}

  async findByEmail(email: string) {
    const user = await this.userRepo.findOneBy({ email });
    // console.log('user in user service', user);
    return user;
  }

  // Onboarding step 2: save confirmed names/phone and finish onboarding.
  // Check + write in ONE query: only works while the user is still at basic_info.
  async completeBasicInfo(userId: string, dto: BasicInfoDto) {
    const result = await this.userRepo.update(
      { id: userId, onboardingStatus: OnboardingStatus.BASIC_INFO },
      {
        firstName: dto.firstName,
        lastName: dto.lastName,
        name: `${dto.firstName} ${dto.lastName}`, // Better Auth's display name stays in sync
        phone: dto.phone ?? null,
        onboardingStatus: OnboardingStatus.COMPLETED,
        updatedAt: new Date(), // Better Auth's column: our entity doesn't auto-update it
      },
    );

    if (result.affected === 0) {
      throw new ConflictException('Basic info is already completed');
    }

    return {
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone ?? null,
      onboardingStatus: OnboardingStatus.COMPLETED,
      nextStep: null, // onboarding finished: the frontend goes to the app
    };
  }

  // Suspend = Better Auth "ban". banUser sets banned = true AND deletes all the
  // user's sessions (kicked out now), and its sign-in hook blocks new sessions (403).
  // `headers` = the ADMIN's request headers: banUser checks "who is calling me,
  // and are they allowed to ban?" from the session cookie in them.
  async suspend(targetId: string, adminId: string, headers: Headers) {
    const user = await this.userRepo.findOneBy({ id: targetId });

    // Our own checks first: Better Auth's errors aren't Nest HttpExceptions,
    // so our filter would turn them into a 500.
    if (!user) {
      throw new NotFoundException({
        message: 'User not found',
        code: 'USER_NOT_FOUND',
      });
    }
    // Also covers "last admin": the caller is an active admin and can't suspend
    // themselves, so at least one active admin always remains.
    if (user.id === adminId) {
      throw new BadRequestException({
        message: 'You cannot suspend yourself',
        code: 'CANNOT_SUSPEND_SELF',
      });
    }
    if (user.banned) {
      throw new ConflictException({
        message: 'User is already suspended',
        code: 'USER_ALREADY_SUSPENDED',
      });
    }

    await auth.api.banUser({ headers, body: { userId: targetId } });
    return { id: user.id, email: user.email, suspended: true };
  }

  // Unsuspend = Better Auth "unban": banned = false. The user signs in again
  // (their old sessions were deleted at suspend time).
  async unsuspend(targetId: string, headers: Headers) {
    const user = await this.userRepo.findOneBy({ id: targetId });

    if (!user) {
      throw new NotFoundException({
        message: 'User not found',
        code: 'USER_NOT_FOUND',
      });
    }
    if (!user.banned) {
      throw new ConflictException({
        message: 'User is not suspended',
        code: 'USER_NOT_SUSPENDED',
      });
    }

    await auth.api.unbanUser({ headers, body: { userId: targetId } });
    return { id: user.id, email: user.email, suspended: false };
  }
}
