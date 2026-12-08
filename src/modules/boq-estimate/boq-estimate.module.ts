import { Module } from '@nestjs/common';
import { BoqEstimateService } from './boq-estimate.service';
import { BoqEstimateController } from './boq-estimate.controller';
import { DatabaseModule } from '@Providers/database/database.module';
import { QuotationModule } from '@Modules/quotation/quotation.module';
import { BoqEstimateExportService } from './boq-estimate-export.service';
import { BoqEstimateQuotationService } from './boq-estimate-quotation.service';

@Module({
  imports: [DatabaseModule, QuotationModule],
  controllers: [BoqEstimateController],
  providers: [
    BoqEstimateService,
    BoqEstimateExportService,
    BoqEstimateQuotationService,
  ],
})
export class BoqEstimateModule {}
