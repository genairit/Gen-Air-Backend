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
  IStockItem,
  TStockItemWrite,
} from '../interfaces/stock-item.interface';

@Table({
  tableName: 'stock_items',
  indexes: [{ name: 'uq_stock_items_code', unique: true, fields: ['code'] }],
})
export class StockItem
  extends Model<IStockItem, TStockItemWrite>
  implements IStockItem
{
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column(DataType.UUID)
  declare id: string;

  @Column({ allowNull: false, type: DataType.STRING(200) })
  declare code: string;

  @Column({ allowNull: false, type: DataType.STRING(1000), defaultValue: '' })
  declare description: string;

  @Column(DataType.DECIMAL(14, 3))
  declare quantity: string | null;

  @Column({ allowNull: false, type: DataType.STRING(40), defaultValue: '' })
  declare unit: string;

  @Column({ allowNull: false, type: DataType.STRING(200), defaultValue: '' })
  declare location: string;

  @Column({ allowNull: false, type: DataType.STRING(1000), defaultValue: '' })
  declare notes: string;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;
}
