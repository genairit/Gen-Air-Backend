import {
  Injectable,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';

import {
  architectQuotationLock,
  canProcessArchitectUpload,
  isAutomaticQuotationProject,
} from './constants/architect-quotation.constant';

import { createHash } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { OnEvent } from '@nestjs/event-emitter';
import { QuotationService } from './quotation.service';
import { QuotationRepository } from './quotation.repository';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import type { IArchitectGenerationRequested } from '@Interfaces/domain-event.interface';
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
    await this.transactions.run(async (transaction) => {
      await this.transactions.lockKey(
        architectQuotationLock(projectId),
        transaction,
      );
      const current = await this.projects.quotationSnapshot(
        projectId,
        transaction,
      );
      if (!isAutomaticQuotationProject(current)) {
        throw new ConflictException(
          'רשימת גיליונות זמינה בתיק עם תמחור אוטומטי בלבד',
        );
      }
      await this.intakes.register(
        projectId,
        current.projectTypeId,
        transaction,
      );
      await this.intakes.setExpectedSheets(
        projectId,
        expectedSheets,
        transaction,
      );
      await this.analysis.queueNewFiles(projectId, actorId, transaction);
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
      ));
    return this.repository.linkArchitectDraft(
      projectId,
      quotationId,
      fileIds,
      transaction,
    );
  }

  @OnEvent(DOMAIN_EVENTS.ARCHITECT_GENERATION_REQUESTED, {
    suppressErrors: false,
  })
  async generateFromPlans(
    event: IArchitectGenerationRequested,
  ): Promise<boolean> {
    const { projectId, folderId, actor, fileIds } = event;
    if (!canProcessArchitectUpload(actor)) throw new ForbiddenException();

    const project = await this.projects.quotationSnapshot(projectId);
    if (!isAutomaticQuotationProject(project) || !project.customerId)
      return false;
    const files = await this.projectDrive.existingFilesInFolder(
      projectId,
      folderId,
      fileIds,
    );
    if (
      !files.length ||
      files.some((file) => !ARCHITECT_IMAGE_TYPES.has(file.mimeType))
    )
      return false;
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify(
          files
            .map((file) => [file.id, file.name, file.size, file.modifiedTime])
            .sort(([left], [right]) =>
              String(left).localeCompare(String(right)),
            ),
        ),
      )
      .digest('hex');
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

      await this.intakes.register(
        projectId,
        current.projectTypeId,
        transaction,
      );
      const changed = await this.attachFiles(
        projectId,
        customerId,
        actor,
        fileIds,
        transaction,
      );
      const intake = await this.intakes.get(projectId, transaction);
      if (changed || intake?.sourceFingerprint !== fingerprint) {
        await this.intakes.rememberSources(projectId, fingerprint, transaction);
        await this.analysis.queueNewFiles(projectId, actor.id, transaction);
      } else {
        // A repeated request only restarts work that needs another attempt.
        await this.analysis.retry(projectId, actor.id, transaction);
      }
      return true;
    });
  }
}
