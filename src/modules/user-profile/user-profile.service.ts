import { Injectable } from '@nestjs/common';
import { UserService } from '@Modules/user/user.service';
import { SaveUserProfileDto } from './dto/save-user-profile.dto';
import { UserProfileRepository } from './user-profile.repository';
import { IUserProfile } from './interfaces/user-profile.interface';

@Injectable()
export class UserProfileService {
  constructor(
    private readonly userService: UserService,
    private readonly userProfileRepository: UserProfileRepository,
  ) {}

  getAll(): Promise<IUserProfile[]> {
    return this.userProfileRepository.findAll();
  }

  async save(userId: string, dto: SaveUserProfileDto): Promise<IUserProfile> {
    await this.userService.getById(userId);

    return this.userProfileRepository.upsert({
      userId,
      isConsultant: dto.isConsultant,
      isPlanApprover: dto.isPlanApprover,
      isQuoteApprover: dto.isQuoteApprover,
      signatureText: dto.signatureText ?? null,
      signatureImageUrl: dto.signatureImageUrl ?? null,
    });
  }
}
