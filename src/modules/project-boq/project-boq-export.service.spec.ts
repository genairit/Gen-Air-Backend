import type {
  IProjectBoqLine,
  IProjectBoqView,
} from './interfaces/project-boq.interface';

import { mock } from 'jest-mock-extended';
import { ProjectBoqService } from './project-boq.service';
import { ProjectBoqExportService } from './project-boq-export.service';
import type { ProjectService } from '@Modules/project/project.service';
import type { CustomerService } from '@Modules/customer/customer.service';
import type { IProject } from '@Modules/project/interfaces/project.interface';
import type { ICustomer } from '@Modules/customer/interfaces/customer.interface';
import type { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import type { EstimateDocumentService } from '@Modules/engineering-estimate/estimate-document.service';

const projectId = 'project-1';
const line = mock<IProjectBoqLine>({
  systemTitle: 'קומה 1',
  componentTitle: 'מזגן',
  materialCode: 'PIPE-14',
  materialName: 'צנרת',
  materialUnit: 'm',
  requiredQuantity: '12.50000000',
  estimatedUnitCost: '42.0000',
  estimatedLineCost: '525.0000',
});
const view = (overrides: Partial<IProjectBoqView> = {}): IProjectBoqView =>
  mock<IProjectBoqView>({
    revision: 3,
    lines: [line],
    estimatedTotal: '525.0000',
    ...overrides,
  });

describe('ProjectBoqExportService', () => {
  const boqs = mock<ProjectBoqService>();
  const projects = mock<ProjectService>();
  const customers = mock<CustomerService>();
  const documents = mock<EstimateDocumentService>();
  const drive = mock<ProjectDriveService>();
  const service = new ProjectBoqExportService(
    boqs,
    projects,
    customers,
    documents,
    drive,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    projects.quotationSnapshot.mockResolvedValue(
      mock<IProject>({ name: 'מגדלי/הים', customerId: 'customer-1' }),
    );
    customers.getById.mockResolvedValue(mock<ICustomer>({ name: 'לקוח' }));
    documents.renderPurchase.mockResolvedValue(Buffer.from('%PDF-'));
    drive.uploadPurchasePdf.mockResolvedValue({
      id: 'file-1',
      name: 'file',
      webViewLink: 'https://drive.google.com/file/d/file-1/view',
    } as Awaited<ReturnType<ProjectDriveService['uploadPurchasePdf']>>);
  });

  it('renders the saved revision and uploads it to the purchase folder', async () => {
    boqs.get.mockResolvedValue(view());
    const result = await service.exportToDrive(projectId, 3);
    expect(documents.renderPurchase.mock.calls[0][0]).toEqual({
      name: 'מגדלי/הים',
      revision: 3,
      projectName: null,
      customerName: 'לקוח',
      subtotal: '525.0000',
      lines: [
        {
          areaName: 'קומה 1 · מזגן',
          sku: 'PIPE-14',
          description: 'צנרת',
          unit: 'מ׳',
          quantity: '12.5',
          unitPrice: '42.00',
          total: '525.00',
        },
      ],
    });
    expect(drive.uploadPurchasePdf.mock.calls[0][1]).toBe(
      'מגדלי הים - כתב רכש - גרסה 3.pdf',
    );
    expect(result.fileUrl).toBe('https://drive.google.com/file/d/file-1/view');
  });

  it('rejects a stale revision', async () => {
    boqs.get.mockResolvedValue(view({ revision: 4 }));
    await expect(service.exportToDrive(projectId, 3)).rejects.toThrow(
      'כתב הרכש השתנה',
    );
  });

  it('rejects exporting a previously saved fractional equipment count', async () => {
    boqs.get.mockResolvedValue(
      view({
        lines: [{ ...line, materialUnit: 'unit', requiredQuantity: '1.0001' }],
      }),
    );
    await expect(service.exportToDrive(projectId, 3)).rejects.toThrow(
      'מספר שלם',
    );
    expect(documents.renderPurchase).not.toHaveBeenCalled();
  });

  it('rejects lines without a quantity', async () => {
    boqs.get.mockResolvedValue(
      view({ lines: [{ ...line, requiredQuantity: null }] }),
    );
    await expect(service.exportToDrive(projectId, 3)).rejects.toThrow(
      'יש להוסיף שורות ולהשלים כמויות',
    );
    expect(drive.uploadPurchasePdf.mock.calls).toHaveLength(0);
  });
});
