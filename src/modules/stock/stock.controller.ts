import { StockService } from './stock.service';
import { Get, Controller } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { IStockItem } from './interfaces/stock-item.interface';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  list(): Promise<IStockItem[]> {
    return this.stockService.list();
  }
}
