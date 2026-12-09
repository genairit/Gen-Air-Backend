import { Injectable } from '@nestjs/common';
import { Meta, TypedLogger } from '@Logger/logger.service';
import { BoqEstimateService } from './boq-estimate.service';
import { BoqEstimateExportService } from './boq-estimate-export.service';
import { QuotationPdfService } from '@Modules/quotation/quotation-pdf.service';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';

const PDF_MIME = 'application/pdf';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export type TBoqDriveSave = 'saved' | 'failed';

/** Puts the quote PDF and the estimate workbook in the project's quotations folder; producing again replaces both. */
@Injectable()
export class BoqEstimateDriveService {
  private readonly logger = new TypedLogger<Meta>(BoqEstimateDriveService.name);

  constructor(
    private readonly estimates: BoqEstimateService,
    private readonly exporter: BoqEstimateExportService,
    private readonly pdfs: QuotationPdfService,
    private readonly drive: ProjectDriveService,
  ) {}

  /** Never throws: a Drive or worker outage must not undo the quote that was just produced. */
  async save(estimateId: string, quotationId: string): Promise<TBoqDriveSave> {
    try {
      const estimate = await this.estimates.get(estimateId);
      const [pdf, workbook] = await Promise.all([
        this.pdfs.export(quotationId),
        this.exporter.export(estimateId),
      ]);
      await this.drive.saveQuotationFiles(estimate.projectId, [
        { name: pdf.filename, data: pdf.pdf, mimeType: PDF_MIME },
        {
          name: workbook.filename,
          data: workbook.buffer,
          mimeType: XLSX_MIME,
        },
      ]);

      return 'saved';
    } catch (error) {
      this.logger.error({
        estimateId,
        error,
        message: 'Saving the BOQ quote files to Drive failed',
      });

      return 'failed';
    }
  }
}
