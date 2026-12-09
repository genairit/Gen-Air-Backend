import { StockService } from './stock.service';
import { StockItem } from './entities/stock-item.entity';

describe('StockService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('lists stock rows by code as plain objects', async () => {
    const plain = { id: '1', code: 'A1', quantity: '3.000' };
    const findAll = jest
      .spyOn(StockItem, 'findAll')
      .mockResolvedValue([{ get: () => plain }] as never);

    await expect(new StockService().list()).resolves.toEqual([plain]);
    expect(findAll).toHaveBeenCalledWith({ order: [['code', 'ASC']] });
  });
});
