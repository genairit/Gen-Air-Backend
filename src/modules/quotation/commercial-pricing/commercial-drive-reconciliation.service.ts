import {
  Logger,
  Injectable,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';

import { createHash } from 'node:crypto';
import { OnEvent } from '@nestjs/event-emitter';
import { UserService } from '@Modules/user/user.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { ProjectService } from '@Modules/project/project.service';
import { ArchitectQuotationService } from '../architect-quotation.service';
import { EnvironmentManager } from '@Utilities/environment-manager.utility';
import { CommercialIntakeRepository } from './commercial-intake.repository';
import type { IProjectCreatedEvent } from '@Interfaces/domain-event.interface';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import { toAuthorizedUser } from '@Modules/auth/utilities/authorized-user.utility';
import { RolePermissionService } from '@Modules/role-permission/role-permission.service';

const ARCHITECT_FOLDERS = new Set(['מהאדריכל', 'חומר מהאדריכל']);
const PLAN_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const SCAN_INTERVAL_MS = 10000;

@Injectable()
export class CommercialDriveReconciliation
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CommercialDriveReconciliation.name);
  private timer?: ReturnType<typeof setInterval>;
  private scanning = false;

  constructor(
    private readonly repository: CommercialIntakeRepository,
    private readonly projects: ProjectService,
    private readonly drive: ProjectDriveService,
    private readonly users: UserService,
    private readonly permissions: RolePermissionService,
    private readonly architect: ArchitectQuotationService,
  ) {}

  @OnEvent(DOMAIN_EVENTS.PROJECT_CREATED)
  async register(event: IProjectCreatedEvent): Promise<void> {
    const typeId = EnvironmentManager.get('COMMERCIAL_PROJECT_TYPE_ID');
    if (typeId) await this.repository.register(event.projectId, typeId);
  }

  onModuleInit(): void {
    const typeId = EnvironmentManager.get('COMMERCIAL_PROJECT_TYPE_ID');
    if (!typeId) return;
    this.timer = setInterval(() => void this.scan(typeId), SCAN_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async scan(typeId: string): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    try {
      const intake = await this.repository.claim(typeId);
      if (!intake) return;
      const project = await this.projects.quotationSnapshot(intake.projectId);
      if (!project.driveFolderId || !project.customerId) return;
      const owner = await this.users.findById(project.createdById);
      if (!owner || owner.deletedAt) return;
      const actor = toAuthorizedUser(
        owner,
        await this.permissions.getPermissions(owner.role),
      );
      const files = (await this.drive.listProjectFiles(project.id)).filter(
        (file) =>
          PLAN_MIMES.has(file.mimeType) &&
          ARCHITECT_FOLDERS.has(
            file.folderPath
              .split('/')[0]
              .trim()
              .replace(/^\d+\s+/, ''),
          ),
      );
      const revisions = files
        .map((file) =>
          JSON.stringify([
            file.id,
            file.name,
            file.md5Checksum,
            file.modifiedTime?.toISOString(),
          ]),
        )
        .sort();
      const fingerprint = createHash('sha256')
        .update(JSON.stringify(revisions))
        .digest('hex');
      if (fingerprint === intake.sourceFingerprint) return;
      await this.architect.reconcileCommercialFiles({
        projectId: project.id,
        rootId: project.driveFolderId,
        actor,
        fileIds: files.map((file) => file.id),
        fingerprint,
        previousFingerprint: intake.sourceFingerprint,
      });
    } catch (error) {
      this.logger.warn(
        `Commercial Drive reconciliation deferred (${error instanceof Error ? error.name : 'unknown'})`,
      );
    } finally {
      this.scanning = false;
    }
  }
}
