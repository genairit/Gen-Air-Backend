import { mock } from 'jest-mock-extended';
import { AppSettingService } from './app-setting.service';
import { AppSetting } from './entities/app-setting.entity';
import { AppSettingRepository } from './app-setting.repository';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

describe('AppSettingService', () => {
  const repository = mock<AppSettingRepository>();
  const service = new AppSettingService(repository);

  beforeEach(() => jest.resetAllMocks());

  it('rejects a key that is not a known setting', async () => {
    await expect(service.save('nope', {}, 'user-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.upsert).not.toHaveBeenCalled();
  });

  it('rejects an oversized value', async () => {
    const value = { text: 'x'.repeat(200_001) };

    await expect(
      service.save('company', value, 'user-1'),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('saves a known key with the acting user', async () => {
    const saved = { key: 'company', value: { name: 'GenAir' } } as AppSetting;
    repository.upsert.mockResolvedValue(saved);

    await expect(service.save('company', saved.value, 'user-1')).resolves.toBe(
      saved,
    );
    expect(repository.upsert).toHaveBeenCalledWith(
      'company',
      saved.value,
      'user-1',
    );
  });
});
