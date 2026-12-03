import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { QuotationService } from './quotation.service';
import { QuotationRepository } from './quotation.repository';
import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { architectQuotationLock } from './constants/architect-quotation.constant';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import type { IProjectFilesUploadedEvent } from '@Interfaces/domain-event.interface';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const ARCHITECT_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'application/pdf',
]);

@Injectable()
export class ArchitectQuotationService {
  constructor(
    private readonly projectDrive: ProjectDriveService,
    private readonly projects: ProjectService,
    private readonly quotations: QuotationService,
    private readonly repository: QuotationRepository,
    private readonly transactions: DatabaseTransactionService,
  ) {}

  @OnEvent(DOMAIN_EVENTS.PROJECT_FILES_UPLOADED, { suppressErrors: false })
  async createForArchitectUpload(
    event: IProjectFilesUploadedEvent,
  ): Promise<void> {
    const { projectId, folderId, actor, files } = event;
    if (
      ![
        PERMISSIONS.PROJECTS_READ,
        PERMISSIONS.QUOTATIONS_READ,
        PERMISSIONS.QUOTATIONS_CREATE,
      ].every((permission) => hasPermission(actor, permission))
    )
      return;

    const fileIds = files
      .filter(
        (file) => !file.isFolder && ARCHITECT_IMAGE_TYPES.has(file.mimeType),
      )
      .map((file) => file.id);
    if (!fileIds.length) return;

    const project = await this.projects.quotationSnapshot(projectId);
    if (
      project.parentProjectId ||
      !project.projectType?.canHaveApartments ||
      !project.customerId
    )
      return;
    if (!(await this.projectDrive.isArchitectUploadFolder(project, folderId)))
      return;

    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        architectQuotationLock(projectId),
        transaction,
      );
      const { customerId } = await this.projects.quotationContext(
        projectId,
        transaction,
      );
      const current = await this.projects.quotationSnapshot(
        projectId,
        transaction,
      );
      if (
        !customerId ||
        current.parentProjectId ||
        !current.projectType?.canHaveApartments ||
        current.driveFolderId !== project.driveFolderId
      )
        return;

      const existing = await this.repository.architectDraft(
        projectId,
        transaction,
      );
      const quotationId =
        existing ??
        (await this.quotations.createDraft(
          { customerId, projectId },
          actor,
          transaction,
        ));
      await this.repository.linkArchitectDraft(
        projectId,
        quotationId,
        fileIds,
        transaction,
      );
    });
  }
}
