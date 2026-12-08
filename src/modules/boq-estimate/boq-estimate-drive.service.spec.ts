import { mock } from 'jest-mock-extended';
import { BoqEstimateService } from './boq-estimate.service';
import type { IBoqEstimate } from './boq-estimate.interface';
import { BoqEstimateDriveService } from './boq-estimate-drive.service';
import { BoqEstimateExportService } from './boq-estimate-export.service';
import { QuotationPdfService } from '@Modules/quotation/quotation-pdf.service';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';

describe('BoqEstimateDriveService', () => {
  const estimates = mock<BoqEstimateService>();
  const exporter = mock<BoqEstimateExportService>();
  const pdfs = mock<QuotationPdfService>();
  const drive = mock<ProjectDriveService>();
  const service = new BoqEstimateDriveService(estimates, exporter, pdfs, drive);

  beforeEach(() => {
    jest.resetAllMocks();
    estimates.get.mockResolvedValue({ projectId: 'p1' } as IBoqEstimate);
    pdfs.export.mockResolvedValue({
      filename: 'הצעה.pdf',
      pdf: Buffer.from('pdf'),
    });
    exporter.export.mockResolvedValue({
      filename: 'כתב כמויות.xlsx',
      buffer: Buffer.from('xlsx'),
    });
  });

  it('saves the PDF and the workbook to the project quotations folder', async () => {
    await expect(service.save('e1', 'q1')).resolves.toBe('saved');

    const [projectId, files] = drive.saveQuotationFiles.mock.calls[0];
    expect(projectId).toBe('p1');
    expect(files.map((file) => file.name)).toEqual([
      'הצעה.pdf',
      'כתב כמויות.xlsx',
    ]);
    expect(files[0].mimeType).toBe('application/pdf');
  });

  it('reports a failure instead of throwing when Drive or the worker is down', async () => {
    drive.saveQuotationFiles.mockRejectedValue(new Error('drive down'));
    await expect(service.save('e1', 'q1')).resolves.toBe('failed');

    pdfs.export.mockRejectedValue(new Error('worker down'));
    await expect(service.save('e1', 'q1')).resolves.toBe('failed');
  });
});
