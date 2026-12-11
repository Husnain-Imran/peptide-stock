import { ConfigService } from '@nestjs/config';
import { ConflictException, Injectable } from '@nestjs/common';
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
}
