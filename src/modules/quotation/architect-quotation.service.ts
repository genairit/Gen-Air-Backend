import {
  architectQuotationLock,
  canProcessArchitectUpload,
  isAutomaticQuotationProject,
} from './constants/architect-quotation.constant';

import type { Transaction } from 'sequelize';
import { OnEvent } from '@nestjs/event-emitter';
import { QuotationService } from './quotation.service';
import { QuotationRepository } from './quotation.repository';
import { ConflictException, Injectable } from '@nestjs/common';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { EnvironmentManager } from '@Utilities/environment-manager.utility';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import type { IProjectFilesUploadedEvent } from '@Interfaces/domain-event.interface';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { CommercialIntakeRepository } from './commercial-pricing/commercial-intake.repository';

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
    private readonly intakes: CommercialIntakeRepository,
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

  async changeCommercialSheets(
    projectId: string,
    expectedSheets: { number: string; revision: string }[],
    actorId: string,
  ): Promise<void> {
    const typeId = EnvironmentManager.get('COMMERCIAL_PROJECT_TYPE_ID');
    const snapshot = await this.projects.quotationSnapshot(projectId);
    if (
      !typeId ||
      snapshot.projectTypeId !== typeId ||
      snapshot.parentProjectId
    ) {
      throw new ConflictException('רשימת גיליונות זמינה בתיק מסחרי בלבד');
    }
    await this.intakes.register(projectId, typeId);
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        architectQuotationLock(projectId),
        transaction,
      );
      const current = await this.projects.quotationSnapshot(
        projectId,
        transaction,
      );
      if (current.projectTypeId !== typeId || current.parentProjectId) {
        throw new ConflictException('התיק אינו מסחרי עוד');
      }
      await this.intakes.setExpectedSheets(
        projectId,
        expectedSheets,
        transaction,
      );
      await this.analysis.queueNewFiles(projectId, actorId, transaction);
    });
  }

  async reconcileCommercialFiles(input: {
    projectId: string;
    rootId: string;
    actor: IAuthorizedUser;
    fileIds: string[];
    fingerprint: string;
    previousFingerprint: string | null;
  }): Promise<void> {
    const { projectId, rootId, actor, fileIds, fingerprint } = input;
    if (!canProcessArchitectUpload(actor)) return;
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        architectQuotationLock(projectId),
        transaction,
      );
      const intake = await this.intakes.get(projectId, transaction);
      if (
        !intake ||
        intake.sourceFingerprint !== input.previousFingerprint ||
        intake.sourceFingerprint === fingerprint
      )
        return;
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
        current.driveFolderId !== rootId ||
        current.parentProjectId ||
        current.projectTypeId !==
          EnvironmentManager.get('COMMERCIAL_PROJECT_TYPE_ID')
      )
        return;

      if (fileIds.length) {
        const changed = await this.attachFiles(
          projectId,
          customerId,
          actor,
          fileIds,
          transaction,
        );
        const membershipChanged = await this.analysis.replaceSources(
          projectId,
          fileIds,
          transaction,
        );
        const revisedInDrive =
          intake.sourceFingerprint !== null &&
          !intake.sourceFingerprint.startsWith('upload:');
        if (changed || membershipChanged || revisedInDrive) {
          await this.analysis.queueNewFiles(projectId, actor.id, transaction);
        }
      } else {
        await this.analysis.missingCommercialSources(projectId, transaction);
      }
      await this.intakes.rememberSources(projectId, fingerprint, transaction);
    });
  }

  private async attachFiles(
    projectId: string,
    customerId: string,
    actor: IAuthorizedUser,
    fileIds: string[],
    transaction: Transaction,
  ): Promise<boolean> {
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
    return this.repository.linkArchitectDraft(
      projectId,
      quotationId,
      fileIds,
      transaction,
    );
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

    const commercialTypeId = EnvironmentManager.get(
      'COMMERCIAL_PROJECT_TYPE_ID',
    );
    if (commercialTypeId && project.projectTypeId === commercialTypeId) {
      await this.intakes.register(projectId, commercialTypeId);
    }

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

      const changed = await this.attachFiles(
        projectId,
        customerId,
        actor,
        fileIds,
        transaction,
      );
      if (changed) {
        if (commercialTypeId && current.projectTypeId === commercialTypeId) {
          await this.intakes.invalidateSourceScan(projectId, transaction);
        }
        await this.analysis.queueNewFiles(projectId, actor.id, transaction);
      }
      return true;
    });
  }
}
