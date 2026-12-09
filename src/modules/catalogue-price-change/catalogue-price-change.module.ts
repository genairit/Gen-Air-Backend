import { Module } from '@nestjs/common';
import { DatabaseModule } from '@Providers/database/database.module';
import { CataloguePriceChangeService } from './catalogue-price-change.service';
import { CataloguePriceChangeController } from './catalogue-price-change.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [CataloguePriceChangeController],
  providers: [CataloguePriceChangeService],
})
export class CataloguePriceChangeModule {}
