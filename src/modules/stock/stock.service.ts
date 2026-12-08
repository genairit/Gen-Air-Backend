import { Injectable } from '@nestjs/common';
import { StockItem } from './entities/stock-item.entity';
import { IStockItem } from './interfaces/stock-item.interface';

@Injectable()
export class StockService {
  /** Every stock row, ordered by item code. */
  async list(): Promise<IStockItem[]> {
    const rows = await StockItem.findAll({ order: [['code', 'ASC']] });

    return rows.map((row) => row.get({ plain: true }));
  }
}
