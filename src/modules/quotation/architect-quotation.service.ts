import {
  architectQuotationLock,
  canProcessArchitectUpload,
  isAutomaticQuotationProject,
} from './constants/architect-quotation.constant';

import { OnEvent } from '@nestjs/event-emitter';
import { QuotationService } from './quotation.service';
import { QuotationRepository } from './quotation.repository';
import { ConflictException, Injectable } from '@nestjs/common';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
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
    private readonly analysis: ArchitectAnalysisRepository,
  ) {}

  async retry(projectId: string, actor: IAuthorizedUser): Promise<void> {
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        architectQuotationLock(projectId),
        transaction,
      );
      const { customerId } = await this.projects.quotationContext(
        projectId,
        transaction,
      );
      const project = await this.projects.quotationSnapshot(
        projectId,
        transaction,
      );
      if (!isAutomaticQuotationProject(project) || !customerId) {
        throw new ConflictException('התיק אינו מיועד להצעת מחיר אוטומטית');
      }
      const status = await this.analysis.status(projectId, transaction);
      if (
        !status ||
        !['idle', 'failed', 'needs_information'].includes(status.state)
      )
        return;
      const existing = await this.repository.architectDraft(
        projectId,
        transaction,
      );
      if (!existing) {
        const replacement = await this.quotations.createDraft(
          { customerId, projectId },
          actor,
          transaction,
          'architect-upload',
        );
        await this.repository.replaceArchitectDraft(
          projectId,
          replacement,
          transaction,
        );
      }
      await this.analysis.retry(projectId, actor.id, transaction);
    });
  }

  @OnEvent(DOMAIN_EVENTS.PROJECT_FILES_UPLOADED, { suppressErrors: false })
  async createForArchitectUpload(
    event: IProjectFilesUploadedEvent,
  ): Promise<boolean> {
    const { projectId, folderId, actor, files } = event;
    if (!canProcessArchitectUpload(actor)) return false;

    const fileIds = files
      .filter(
        (file) => !file.isFolder && ARCHITECT_IMAGE_TYPES.has(file.mimeType),
      )
      .map((file) => file.id);
    if (!fileIds.length) return false;

    const project = await this.projects.quotationSnapshot(projectId);
    if (!isAutomaticQuotationProject(project) || !project.customerId)
      return false;
    if (!(await this.projectDrive.isArchitectUploadFolder(project, folderId)))
      return false;

    return this.transactions.run(async (transaction) => {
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
        !isAutomaticQuotationProject(current) ||
        current.driveFolderId !== project.driveFolderId
      )
        return false;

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
          'architect-upload',
        ));
      const changed = await this.repository.linkArchitectDraft(
        projectId,
        quotationId,
        fileIds,
        transaction,
      );
      if (changed)
        await this.analysis.queueNewFiles(projectId, actor.id, transaction);
      return changed;
    });
  }
}
