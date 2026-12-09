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

  describe('getFlaggedPeople', () => {
    const profile = (userId: string, flags: Partial<UserProfile>) =>
      ({
        userId,
        isConsultant: false,
        isPlanApprover: false,
        isQuoteApprover: false,
        ...flags,
      }) as UserProfile;

    it('returns only flagged, live users with their names', async () => {
      repository.findAll.mockResolvedValue([
        profile('a', { isQuoteApprover: true }),
        profile('b', {}),
        profile('c', { isConsultant: true }),
      ]);
      userService.findByIds.mockResolvedValue([
        { id: 'a', firstName: 'דנה', lastName: 'כהן', deletedAt: null },
        { id: 'c', firstName: 'רון', lastName: 'לוי', deletedAt: new Date() },
      ] as never);

      await expect(service.getFlaggedPeople()).resolves.toEqual([
        {
          userId: 'a',
          name: 'דנה כהן',
          isConsultant: false,
          isPlanApprover: false,
          isQuoteApprover: true,
        },
      ]);
      expect(userService.findByIds.mock.calls).toEqual([[['a', 'c']]]);
    });

    it('skips the user lookup when nobody is flagged', async () => {
      repository.findAll.mockResolvedValue([profile('b', {})]);

      await expect(service.getFlaggedPeople()).resolves.toEqual([]);
      expect(userService.findByIds.mock.calls).toHaveLength(0);
    });
  });
});
