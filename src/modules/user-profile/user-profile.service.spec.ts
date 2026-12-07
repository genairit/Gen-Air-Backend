import { mock } from 'jest-mock-extended';
import { UserService } from '@Modules/user/user.service';
import { UserProfileService } from './user-profile.service';
import { UserProfile } from './entities/user-profile.entity';
import { UserProfileRepository } from './user-profile.repository';

describe('UserProfileService', () => {
  const userService = mock<UserService>();
  const repository = mock<UserProfileRepository>();
  const service = new UserProfileService(userService, repository);

  beforeEach(() => jest.resetAllMocks());

  it('checks the user exists, then stores blanks as null', async () => {
    repository.upsert.mockResolvedValue({} as UserProfile);

    await service.save('user-1', {
      isConsultant: false,
      isPlanApprover: true,
      isQuoteApprover: false,
    });

    expect(userService.getById).toHaveBeenCalledWith('user-1');
    expect(repository.upsert).toHaveBeenCalledWith({
      userId: 'user-1',
      isConsultant: false,
      isPlanApprover: true,
      isQuoteApprover: false,
      signatureText: null,
      signatureImageUrl: null,
    });
  });
});
