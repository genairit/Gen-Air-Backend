import {
  Table,
  Model,
  Column,
  Default,
  DataType,
  CreatedAt,
  UpdatedAt,
  PrimaryKey,
} from 'sequelize-typescript';

import {
  IUserProfile,
  TUserProfileWrite,
} from '../interfaces/user-profile.interface';

@Table({ tableName: 'user_profiles' })
export class UserProfile
  extends Model<IUserProfile, TUserProfileWrite>
  implements IUserProfile
{
  @PrimaryKey
  @Column(DataType.UUID)
  declare userId: string;

  @Column(DataType.STRING(1000))
  declare signatureText: string | null;

  @Column(DataType.STRING(500))
  declare signatureImageUrl: string | null;

  @Default(false)
  @Column({ allowNull: false, type: DataType.BOOLEAN })
  declare isConsultant: boolean;

  @Default(false)
  @Column({ allowNull: false, type: DataType.BOOLEAN })
  declare isQuoteApprover: boolean;

  @Default(false)
  @Column({ allowNull: false, type: DataType.BOOLEAN })
  declare isPlanApprover: boolean;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
