import { Transaction } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { UserProfile } from './entities/user-profile.entity';
import { TUserProfileWrite } from './interfaces/user-profile.interface';

@Injectable()
export class UserProfileRepository {
  findAll(): Promise<UserProfile[]> {
    return UserProfile.findAll();
  }

  findByUserId(userId: string): Promise<UserProfile | null> {
    return UserProfile.findByPk(userId);
  }

  async upsert(
    values: TUserProfileWrite,
    transaction?: Transaction,
  ): Promise<UserProfile> {
    await UserProfile.upsert(values, { transaction });

    return UserProfile.findByPk(values.userId, {
      rejectOnEmpty: true,
      transaction,
    });
  }
}
