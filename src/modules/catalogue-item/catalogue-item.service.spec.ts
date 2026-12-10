import { CatalogueItemService } from './catalogue-item.service';

const ITEM_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';

const build = () => {
  const stored: Record<string, unknown> = {
    sku: 'LG-1',
    price: '1000.0000',
    description: 'מעבה',
    notForSale: false,
  };
  const item = { ...stored, get: (field: string) => stored[field] };
  const repository = {
    findById: jest.fn().mockResolvedValue(item),
    findForUpdate: jest.fn().mockResolvedValue(item),
    update: jest.fn().mockResolvedValue(undefined),
    addChange: jest
      .fn<Promise<void>, [{ changes: object }]>()
      .mockResolvedValue(),
    hasActiveSku: jest.fn().mockResolvedValue(false),
    listChanges: jest.fn().mockResolvedValue([]),
    create: jest.fn(),
  };
  const transactions = {
    run: jest.fn((work: (transaction: unknown) => Promise<unknown>) =>
      work({}),
    ),
    lockKey: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CatalogueItemService(
    repository as never,
    transactions as never,
  );

  return { repository, service };
};

describe('catalogue item change log', () => {
  it('logs only the fields that changed, with the previous value', async () => {
    const { repository, service } = build();
    await service.update(
      ITEM_ID,
      { price: '1200', description: 'מעבה', notForSale: true },
      ACTOR_ID,
    );
    expect(repository.addChange).toHaveBeenCalledTimes(1);
    expect(repository.addChange.mock.calls[0]?.[0]).toMatchObject({
      itemId: ITEM_ID,
      sku: 'LG-1',
      actorId: ACTOR_ID,
      action: 'update',
      changes: {
        price: { from: '1000.0000', to: '1200' },
        notForSale: { from: false, to: true },
      },
    });
    expect(
      Object.keys(repository.addChange.mock.calls[0]?.[0].changes),
    ).not.toContain('description');
  });

  it('does not log a price written without trailing zeros', async () => {
    const { repository, service } = build();
    await service.update(ITEM_ID, { price: '1000' }, ACTOR_ID);
    expect(repository.addChange).not.toHaveBeenCalled();
  });

  it('writes nothing when the edit changes no value', async () => {
    const { repository, service } = build();
    await service.update(ITEM_ID, { description: 'מעבה' }, ACTOR_ID);
    expect(repository.addChange).not.toHaveBeenCalled();
  });
});
