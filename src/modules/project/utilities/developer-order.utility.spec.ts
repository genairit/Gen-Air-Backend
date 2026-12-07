import { UpdateProjectDto } from '../dto/update-project.dto';
import { pickDeveloperOrderChanges } from './developer-order.utility';

describe('pickDeveloperOrderChanges', () => {
  it('keeps only the developer order fields that were sent', () => {
    const changes: UpdateProjectDto = {
      name: 'פארן 1',
      developerProfitPct: '10',
      developerPaymentTerms: 'עכבון',
    };

    expect(pickDeveloperOrderChanges(changes)).toEqual({
      developerProfitPct: '10',
      developerPaymentTerms: 'עכבון',
    });
  });

  it('keeps an explicit null so a value can be cleared', () => {
    expect(pickDeveloperOrderChanges({ tenantSheetUrl: null })).toEqual({
      tenantSheetUrl: null,
    });
  });

  it('returns nothing when no developer order field was sent', () => {
    expect(pickDeveloperOrderChanges({ name: 'פארן 1' })).toEqual({});
  });
});
