import {
  Injectable,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import Decimal from 'decimal.js';
import { PROJECT_BOQ_EXPORT } from './constants';
import { ProjectBoqService } from './project-boq.service';
import { ProjectService } from '@Modules/project/project.service';
import { buildDriveFileUrl } from '@Utilities/google-drive.utility';
import { CustomerService } from '@Modules/customer/customer.service';
import type { IProjectBoqLine } from './interfaces/project-boq.interface';
import { buildVersionedPdfName } from '@Utilities/drive-file-name.utility';
import type { IProjectBoqExport } from './interfaces/project-boq-jenny.interface';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { EstimateDocumentService } from '@Modules/engineering-estimate/estimate-document.service';

const toMoney = (value: string | null): string | null =>
  value === null ? null : new Decimal(value).toFixed(2);

const toDocumentLine = (
  line: IProjectBoqLine & { requiredQuantity: string },
) => ({
  areaName: `${line.systemTitle} · ${line.componentTitle}`,
  sku: line.materialCode,
  description: line.materialName,
  unit: line.materialUnit,
  quantity: line.requiredQuantity,
  unitPrice: toMoney(line.estimatedUnitCost),
  total: toMoney(line.estimatedLineCost),
});

const hasQuantity = (
  line: IProjectBoqLine,
): line is IProjectBoqLine & { requiredQuantity: string } =>
  line.requiredQuantity !== null;

@Injectable()
export class ProjectBoqExportService {
  constructor(
    private readonly boqs: ProjectBoqService,
    private readonly projects: ProjectService,
    private readonly customers: CustomerService,
    private readonly documents: EstimateDocumentService,
    private readonly projectDrive: ProjectDriveService,
  ) {}

  async exportToDrive(
    projectId: string,
    revision: number,
  ): Promise<IProjectBoqExport> {
    const view = await this.boqs.get(projectId);
    if (view.revision !== revision) {
      throw new ConflictException('כתב הרכש השתנה; יש לטעון מחדש');
    }

    const lines = view.lines.filter(hasQuantity);
    if (lines.length === 0 || lines.length !== view.lines.length) {
      throw new BadRequestException(
        'יש להוסיף שורות ולהשלים כמויות לפני הייצוא',
      );
    }

    const project = await this.projects.quotationSnapshot(projectId);
    const customer = project.customerId
      ? await this.customers.getById(project.customerId)
      : null;
    const pdf = await this.documents.renderPurchase({
      name: project.name,
      revision,
      projectName: null,
      customerName: customer?.name ?? null,
      subtotal: view.estimatedTotal,
      lines: lines.map(toDocumentLine),
    });
    const fileName = buildVersionedPdfName({
      name: project.name,
      version: revision,
      documentTitle: PROJECT_BOQ_EXPORT.DOCUMENT_TITLE,
    });
    const file = await this.projectDrive.uploadPurchasePdf(
      projectId,
      fileName,
      pdf,
    );
    return {
      fileName,
      fileUrl: file.webViewLink ?? buildDriveFileUrl(file.id),
    };
  }
}
