import { Module } from '@nestjs/common';
import { BoqEstimateService } from './boq-estimate.service';
import { BoqEstimateController } from './boq-estimate.controller';
import { DatabaseModule } from '@Providers/database/database.module';
import { BoqEstimateExportService } from './boq-estimate-export.service';

@Module({
  imports: [DatabaseModule],
  controllers: [BoqEstimateController],
  providers: [BoqEstimateService, BoqEstimateExportService],
})
export class BoqEstimateModule {}
