import {
  IUserProfile,
  IFlaggedPerson,
} from './interfaces/user-profile.interface';

import { Injectable } from '@nestjs/common';
import { UserService } from '@Modules/user/user.service';
import { SaveUserProfileDto } from './dto/save-user-profile.dto';
import { UserProfileRepository } from './user-profile.repository';

@Injectable()
export class UserProfileService {
  constructor(
    private readonly userService: UserService,
    private readonly userProfileRepository: UserProfileRepository,
  ) {}

  getAll(): Promise<IUserProfile[]> {
    return this.userProfileRepository.findAll();
  }

  /** The saved signature of one user, or null when none was entered. */
  async signatureOf(
    userId: string,
  ): Promise<{ text: string | null; imageUrl: string | null } | null> {
    const profile = await this.userProfileRepository.findByUserId(userId);
    if (!profile?.signatureText && !profile?.signatureImageUrl) return null;
    return {
      text: profile.signatureText,
      imageUrl: profile.signatureImageUrl,
    };
  }

  async getFlaggedPeople(): Promise<IFlaggedPerson[]> {
    const profiles = (await this.userProfileRepository.findAll()).filter(
      (profile) =>
        profile.isConsultant ||
        profile.isPlanApprover ||
        profile.isQuoteApprover,
    );
    if (profiles.length === 0) {
      return [];
    }
    const users = await this.userService.findByIds(
      profiles.map((profile) => profile.userId),
    );
    const namesById = new Map(
      users
        .filter((user) => user.deletedAt === null)
        .map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()]),
    );
    return profiles.flatMap((profile) => {
      const name = namesById.get(profile.userId);
      return name
        ? [
            {
              userId: profile.userId,
              name,
              isConsultant: profile.isConsultant,
              isPlanApprover: profile.isPlanApprover,
              isQuoteApprover: profile.isQuoteApprover,
            },
          ]
        : [];
    });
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
