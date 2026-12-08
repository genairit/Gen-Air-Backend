import { Module } from '@nestjs/common';
import { LLM_PROVIDER } from '@Constants/llm.constant';
import { QuotationScanService } from './quotation-scan.service';
import { QuotationScanController } from './quotation-scan.controller';
import { CatalogueItemModule } from '@Modules/catalogue-item/catalogue-item.module';
import { createJennyLlmProvider } from '@Modules/jenny/utilities/jenny-settings.utility';

@Module({
  imports: [CatalogueItemModule],
  controllers: [QuotationScanController],
  providers: [
    QuotationScanService,
    { provide: LLM_PROVIDER, useFactory: createJennyLlmProvider },
  ],
})
export class QuotationScanModule {}
