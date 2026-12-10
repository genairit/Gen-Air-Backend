import {
  Inject,
  Injectable,
  forwardRef,
  ConflictException,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

import {
  IProject,
  TProjectRead,
  INewProjectContext,
  TApartmentReadPage,
  IProjectStageCounts,
  IProjectWaitingReason,
  IProjectFieldSetTarget,
  IProjectCustomerDetails,
  IProjectQuotationContext,
  TProjectUpdateAttributes,
  TProjectCreationAttributes,
  IProjectStageChangeRequest,
  IApartmentCommercialSummary,
} from './interfaces/project.interface';

import {
  WAITING_REASON_SOURCE_STATUS_IDS,
  REASON_REQUIRED_PROJECT_STATUS_IDS,
} from '@Constants/project-status.constant';

import {
  PROJECT_PHASES,
  PROJECT_DONE_LOCK_MESSAGE,
} from './constants/project-phase.constant';

import {
  resolveProjectLighting,
  resolveProjectLightingChanges,
} from './utilities/project-lighting.utility';

import {
  resolveStageNote,
  findChangingStageId,
} from './utilities/project-stage-note.utility';

import {
  APARTMENT_ONLY_FIELDS,
  EMPTY_COMMERCIAL_SUMMARY,
  EMPTY_APARTMENT_DOCUMENTS,
} from './constants/project-apartment.constant';

import {
  pickCustomerDetails,
  mergeCustomerDetails,
  isProjectTypeChanging,
  findMissingSiteDetails,
  hasCustomerDetailChanges,
  scopeSiteDetailsToFieldSet,
} from './utilities/project-customer-details.utility';

import {
  publicationProjectLockKey,
  publicationPhysicalRootLockKey,
} from '@Modules/quotation-publication/utilities/publication-lock.utility';

import { Transaction } from 'sequelize';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { MoveProjectDto } from './dto/move-project.dto';
import { ProjectRepository } from './project.repository';
import { USER_ROLES } from '@Constants/user-role.constant';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { CreateApartmentDto } from './dto/create-apartment.dto';
import { ProjectIntakeService } from './project-intake.service';
import { ICursorPage } from '@Interfaces/cursor-page.interface';
import { toCursorBatch } from '@Utilities/cursor-batch.utility';
import { IUser } from '@Modules/user/interfaces/user.interface';
import { GetProjectsByFilterDto } from './dto/get-by-filter.dto';
import { PROJECT_CODE } from './constants/project-code.constant';
import { assertPermissions } from '@Utilities/permission.utility';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { CustomerService } from '@Modules/customer/customer.service';
import { resolveTamaChanges } from './utilities/project-tama.utility';
import { ProjectApartmentService } from './project-apartment.service';
import { hasAddressChanges } from './utilities/project-intake.utility';
import { generateProjectCode } from './utilities/project-code.utility';
import { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { IProjectCreatedEvent } from '@Interfaces/domain-event.interface';
import type { IProjectDriveRootLock } from './interfaces/project.interface';
import { GetProjectCountsByFilterDto } from './dto/get-counts-by-filter.dto';
import { GetApartmentsByFilterDto } from './dto/get-apartments-by-filter.dto';
import { toProjectStageCounts } from './utilities/project-stage-counts.utility';
import { ProjectTypeService } from '@Modules/project-type/project-type.service';
import { pickDeveloperOrderChanges } from './utilities/developer-order.utility';
import { ProjectStageService } from '@Modules/project-stage/project-stage.service';
import { ProjectMemberService } from '@Modules/project-member/project-member.service';
import type { IApartmentSearchHit } from './interfaces/apartment-search-hit.interface';
import { ProjectDetailFieldSetType } from '@Constants/project-detail-field-set.constant';
import { ProjectTaskInitializationService } from './project-task-initialization.service';
import { CustomerContact } from '@Modules/customer-contact/entities/customer-contact.entity';
import { LinkProjectContactDto } from '@Modules/project-contact/dto/link-project-contact.dto';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { ProjectDriveLinkService } from '@Modules/project-drive-link/project-drive-link.service';
import { PreviewDriveFolderDto } from '@Modules/project-drive-link/dto/preview-drive-folder.dto';
import { ProjectContactLink } from '@Modules/project-contact/entities/project-contact-link.entity';
import { PRIORITY_SYNC_STATUSES } from '@Modules/customer/constants/priority-sync-status.constant';
import { DRIVE_FOLDER_LINK } from '@Modules/project-drive-link/constants/drive-folder-link.constant';
import { IProjectMemberAssignment } from '@Modules/project-member/interfaces/project-member.interface';
import { IExistingDriveFolder } from '@Modules/project-drive-link/interfaces/drive-folder-link.interface';
import { assertUniqueProjectContactRoles } from '@Modules/project-contact/utilities/project-contact-role.utility';
import { ProjectStageTransitionService } from '@Modules/project-stage-transition/project-stage-transition.service';

const APARTMENT_SEARCH_LIMIT = 6;

@Injectable()
export class ProjectService {
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly projectRepository: ProjectRepository,
    private readonly projectIntakeService: ProjectIntakeService,
    private readonly projectApartmentService: ProjectApartmentService,
    private readonly customerService: CustomerService,
    private readonly projectTypeService: ProjectTypeService,
    private readonly projectMemberService: ProjectMemberService,
    private readonly databaseTransactionService: DatabaseTransactionService,
    private readonly projectStageTransitionService: ProjectStageTransitionService,
    @Inject(forwardRef(() => ProjectStageService))
    private readonly projectStageService: ProjectStageService,
    private readonly driveLinkService: ProjectDriveLinkService,
    private readonly taskInitialization: ProjectTaskInitializationService,
  ) {}

  previewExistingDriveFolder(
    input: PreviewDriveFolderDto,
  ): Promise<IExistingDriveFolder> {
    return this.driveLinkService.preview(input);
  }

  inspectLinkedDriveFolder(project: IProject): Promise<string[]> {
    return this.driveLinkService.inspect(project);
  }

  async quotationContext(
    id: string,
    transaction: Transaction,
  ): Promise<IProjectQuotationContext> {
    const project = await this.projectRepository.findQuotationContext(
      id,
      transaction,
    );
    if (!project) {
      throw new NotFoundException(`Project ${id} was not found`);
    }
    return project;
  }

  async quotationSnapshot(
    id: string,
    transaction?: Transaction,
  ): Promise<IProject> {
    const project = await this.projectRepository.findById(id, transaction);
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    return this.projectApartmentService.resolveForRead(project);
  }

  listTopLevelDriveProjects(): ReturnType<
    ProjectRepository['findTopLevelDriveProjects']
  > {
    return this.projectRepository.findTopLevelDriveProjects();
  }

  async getOtherProjectDriveRoots(
    projectId: string,
  ): Promise<ReadonlySet<string>> {
    const roots =
      await this.projectRepository.findOtherProjectDriveRoots(projectId);

    return new Set(roots);
  }

  async getById(id: string): Promise<TProjectRead> {
    const project = await this.getStoredById(id);
    const [projectWithReason] = await this.withWaitingReasons([
      this.projectApartmentService.resolveForRead(project),
    ]);

    return projectWithReason;
  }

  async setArchived(id: string, archived: boolean): Promise<void> {
    if (!(await this.projectRepository.setArchived(id, archived))) {
      throw new NotFoundException('Project not found');
    }
  }

  async getByFilter(
    filter: GetProjectsByFilterDto,
  ): Promise<ICursorPage<TProjectRead>> {
    const projectIds = await this.findManagedProjectIds(
      filter.managerId ?? null,
    );
    const page = await this.projectRepository.findByFilter(
      {
        projectIds,
        parentProjectId: null,
        search: filter.search ?? null,
        stageId: filter.stageId ?? null,
        phase: filter.phase ?? null,
        projectTypeId: filter.projectTypeId ?? null,
        archived: filter.archived === 'true',
      },
      toCursorBatch(filter),
      filter.nameSort,
    );

    return {
      ...page,
      items: await this.withWaitingReasons(
        page.items.map((project) =>
          this.projectApartmentService.resolveForRead(project),
        ),
      ),
    };
  }

  async getStageCounts(
    filter: GetProjectCountsByFilterDto,
  ): Promise<IProjectStageCounts> {
    const projectIds = await this.findManagedProjectIds(
      filter.managerId ?? null,
    );
    const stageCounts = await this.projectRepository.countGroupedByStage({
      projectIds,
      stageId: null,
      parentProjectId: null,
      search: filter.search ?? null,
      phase: filter.phase ?? null,
      projectTypeId: filter.projectTypeId ?? null,
      archived: filter.archived === 'true',
    });

    return toProjectStageCounts(stageCounts);
  }

  async getApartmentStageCounts(
    buildingId: string,
  ): Promise<IProjectStageCounts> {
    const building = await this.getStoredById(buildingId);

    return this.projectApartmentService.countByStage(building);
  }

  countByStage(stageId: string): Promise<number> {
    return this.projectRepository.countByStage(stageId);
  }

  isNameAvailable(name: string, excludeId: string | null): Promise<boolean> {
    return this.projectRepository.isNameAvailable(name, excludeId);
  }

  async create(
    project: CreateProjectDto,
    creator: IUser,
  ): Promise<TProjectRead> {
    const [initialStage, projectType] = await Promise.all([
      this.projectStageService.getInitialStage(),
      this.projectTypeService.getById(project.projectTypeId),
      this.projectMemberService.validateAssignments(project.members),
      this.assertLinkableCustomer(project.customerId),
    ]);

    this.assertBuildingEngineerNotAssigned(
      projectType.canHaveApartments,
      null,
      project.members,
    );

    const customerDetails = this.resolveCustomerDetails(
      pickCustomerDetails(project),
      projectType.detailFieldSet,
    );
    const intake = await this.projectIntakeService.resolveForCreate(
      project,
      projectType.detailFieldSet,
    );
    const linkedDriveFolder = project.existingDriveFolder
      ? await this.driveLinkService.resolve(project.existingDriveFolder)
      : null;
    const code = await this.generateAvailableCode(creator);

    const createdProjectId = await this.persistNewProject(
      {
        code,
        ...intake,
        ...customerDetails,
        ...resolveProjectLighting(project),
        name: project.name.trim(),
        createdById: creator.id,
        ...(linkedDriveFolder
          ? { driveFolderId: linkedDriveFolder.id, driveFolderLinked: true }
          : {}),
        stageId: initialStage.id,
        projectTypeId: project.projectTypeId,
        notes: project.notes ?? null,
        isTama: project.isTama ?? false,
        tamaNotes: project.isTama ? project.tamaNotes?.trim() || null : null,
        customerId: project.customerId,
      },
      { members: project.members, creator },
      project.contacts ?? [],
    );

    return this.completeProjectCreation(createdProjectId);
  }

  async createApartment(
    buildingId: string,
    apartment: CreateApartmentDto,
    creator: IUser,
  ): Promise<TProjectRead> {
    const members = [
      ...(apartment.members ?? []),
      ...(apartment.engineerUserId
        ? [{ role: USER_ROLES.ENGINEER, userId: apartment.engineerUserId }]
        : []),
    ];
    const [building, initialStage] = await Promise.all([
      this.getStoredById(buildingId),
      this.projectStageService.getInitialStage(),
      this.projectMemberService.validateAssignments(members),
      this.assertLinkableCustomer(apartment.customerId),
    ]);
    await this.assertStoredEditable(building);

    const attributes = await this.projectApartmentService.resolveNewApartment({
      creator,
      building,
      apartment,
      stageId: initialStage.id,
    });
    const linkedDriveFolder = apartment.existingDriveFolder
      ? await this.driveLinkService.resolve(
          apartment.existingDriveFolder,
          buildingId,
        )
      : null;
    const apartmentId = await this.persistNewProject(
      {
        ...attributes,
        ...(linkedDriveFolder
          ? { driveFolderId: linkedDriveFolder.id, driveFolderLinked: true }
          : {}),
      },
      {
        members,
        creator,
      },
      apartment.contacts ?? [],
    );

    return this.completeProjectCreation(apartmentId);
  }

  searchApartments(search: string): Promise<IApartmentSearchHit[]> {
    return this.projectRepository.searchApartments(
      search.trim(),
      APARTMENT_SEARCH_LIMIT,
    );
  }

  async getApartments(
    buildingId: string,
    filter: GetApartmentsByFilterDto,
    canReadFiles = false,
  ): Promise<TApartmentReadPage> {
    const building = await this.getStoredById(buildingId);
    const page = await this.projectApartmentService.findByBuilding(
      building,
      filter,
    );

    const [items, commercial] = await Promise.all([
      this.withWaitingReasons(page.items),
      this.projectRepository.findCommercialSummaries(
        page.items.map((apartment) => apartment.id),
      ),
    ]);

    return {
      ...page,
      items: items.map((apartment) => ({
        ...apartment,
        commercial: this.toCommercialRead(
          commercial.get(apartment.id),
          canReadFiles,
        ),
      })),
    };
  }

  private toCommercialRead(
    summary: IApartmentCommercialSummary | undefined,
    canReadFiles: boolean,
  ): IApartmentCommercialSummary {
    const commercial = summary ?? EMPTY_COMMERCIAL_SUMMARY;

    return canReadFiles
      ? commercial
      : { ...commercial, documents: EMPTY_APARTMENT_DOCUMENTS };
  }

  async listBuildingApartments(
    buildingId: string,
    transaction?: Transaction,
  ): Promise<IProject[]> {
    const building = await this.getStoredById(buildingId, transaction);

    return this.projectApartmentService.listAll(building, transaction);
  }

  updateForActor(
    id: string,
    input: UpdateProjectDto,
    actor: IAuthorizedUser,
  ): Promise<TProjectRead> {
    assertPermissions(actor, PERMISSIONS.PROJECTS_UPDATE);
    if ('stageId' in input) {
      assertPermissions(actor, PERMISSIONS.PROJECTS_STATUS_CHANGE);
    }

    return this.update(id, input, actor);
  }

  /** Prototype projDone: a file in phase "done", or inside a building in phase "done", is read-only (except its phase). */
  async isLocked(id: string): Promise<boolean> {
    const project = await this.projectRepository.findById(id);

    return project ? this.isStoredLocked(project) : false;
  }

  private async isStoredLocked(
    project: Pick<IProject, 'phase' | 'parentProjectId'>,
  ): Promise<boolean> {
    if (project.phase === PROJECT_PHASES.DONE) {
      return true;
    }
    if (!project.parentProjectId) {
      return false;
    }
    const parent = await this.projectRepository.findById(
      project.parentProjectId,
    );

    return parent?.phase === PROJECT_PHASES.DONE;
  }

  private async assertStoredEditable(
    project: Pick<IProject, 'phase' | 'parentProjectId'>,
  ): Promise<void> {
    if (await this.isStoredLocked(project)) {
      throw new ConflictException(PROJECT_DONE_LOCK_MESSAGE);
    }
  }

  async assertEditable(id: string): Promise<void> {
    if (await this.isLocked(id)) {
      throw new ConflictException(PROJECT_DONE_LOCK_MESSAGE);
    }
  }

  async update(
    id: string,
    changes: UpdateProjectDto,
    editor: IUser,
  ): Promise<TProjectRead> {
    const [project] = await Promise.all([
      this.getStoredById(id),
      this.validateChanges(changes),
    ]);
    if (Object.keys(changes).some((key) => key !== 'phase')) {
      await this.assertStoredEditable(project);
    }
    const stageChange = this.resolveStageChange({
      project,
      changedBy: editor,
      note: changes.stageNote ?? null,
      toStageId: changes.stageId ?? null,
    });
    const targetType = changes.projectTypeId
      ? await this.projectTypeService.getById(changes.projectTypeId)
      : (project.projectType ??
        (await this.projectTypeService.getById(project.projectTypeId)));
    this.assertBuildingEngineerNotAssigned(
      targetType.canHaveApartments,
      project.parentProjectId,
      changes.members ?? project.members ?? [],
    );
    const attributes = await this.resolveUpdateAttributes(project, changes);
    const removeEngineerBeforeTypeChange =
      !project.parentProjectId &&
      targetType.canHaveApartments &&
      changes.projectTypeId !== undefined &&
      project.members?.some((member) => member.role === USER_ROLES.ENGINEER) &&
      changes.members !== undefined;

    await this.databaseTransactionService.run(async (transaction) => {
      if (changes.contacts) {
        const locked = await this.projectRepository.lockForUpdate(
          id,
          transaction,
        );
        if (!locked) {
          throw new NotFoundException(`Project ${id} was not found`);
        }

        await this.validateProjectContacts(changes.contacts, transaction);
      }

      if (removeEngineerBeforeTypeChange) {
        await this.replaceMembersWhenProvided(
          id,
          changes.members ?? null,
          transaction,
        );
      }
      await this.projectRepository.update(id, attributes, transaction);

      if (project.parentProjectId) {
        await this.updateApartmentMembers(id, changes, transaction);
        if (changes.contacts) {
          await ProjectContactLink.destroy({
            where: { projectId: id },
            transaction,
          });
          await this.insertProjectContacts(id, changes.contacts, transaction);
        }
      } else if (!removeEngineerBeforeTypeChange) {
        await this.replaceMembersWhenProvided(
          id,
          changes.members ?? null,
          transaction,
        );
      }

      await this.applyStageChange(stageChange, transaction);
    });

    if (
      changes.phase === PROJECT_PHASES.DONE &&
      project.phase !== changes.phase
    ) {
      this.eventEmitter.emit(DOMAIN_EVENTS.PROJECT_PHASE_DONE, {
        projectId: id,
      });
    }

    return this.getById(id);
  }

  async move(
    id: string,
    move: MoveProjectDto,
    changedBy: IUser,
  ): Promise<TProjectRead> {
    const [project] = await Promise.all([
      this.getStoredById(id),
      this.projectStageService.getById(move.stageId),
    ]);
    await this.assertStoredEditable(project);
    const stageChange = this.resolveStageChange({
      project,
      changedBy,
      note: move.note ?? null,
      toStageId: move.stageId,
    });

    await this.databaseTransactionService.run((transaction) =>
      this.applyStageChange(stageChange, transaction),
    );

    return this.getById(id);
  }

  /** Links an existing Drive folder to a project that has none (validated like a folder chosen at creation). */
  async linkExistingDriveFolder(
    projectId: string,
    reference: string,
  ): Promise<void> {
    const project = await this.getById(projectId);
    if (project.driveFolderId) {
      throw new ConflictException('לתיק כבר יש תיקיית Drive');
    }
    const folder = await this.driveLinkService.resolve(
      reference,
      project.parentProjectId,
      projectId,
    );
    await this.setDriveFolderId(projectId, folder.id);
    await this.projectRepository.markDriveFolderLinked(projectId);
  }

  async setDriveFolderId(
    projectId: string,
    driveFolderId: string,
    transaction?: Transaction,
  ): Promise<void> {
    if (transaction) {
      await this.persistDriveFolderId(projectId, driveFolderId, transaction);
      return;
    }

    await this.runDriveRootTransaction(
      { projectId, candidateRootId: driveFolderId },
      async (transaction): Promise<void> => {
        await this.persistDriveFolderId(projectId, driveFolderId, transaction);
      },
    );
  }
  async withDriveRootLock<T>(
    projectId: string,
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.runDriveRootTransaction(
      { projectId, candidateRootId: null },
      work,
    );
  }
  private async runDriveRootTransaction<T>(
    context: IProjectDriveRootLock,
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.databaseTransactionService.run(
      async (transaction): Promise<T> => {
        const initial = await this.projectRepository.findById(
          context.projectId,
          transaction,
        );
        if (!initial) {
          throw new NotFoundException(
            `Project ${context.projectId} was not found`,
          );
        }

        const projectIds = [
          context.projectId,
          ...(initial.parentProjectId ? [initial.parentProjectId] : []),
        ].sort();
        for (const id of projectIds) {
          await this.databaseTransactionService.lockKey(
            publicationProjectLockKey(id),
            transaction,
          );
        }
        const project = await this.projectRepository.findById(
          context.projectId,
          transaction,
        );
        if (!project) {
          throw new NotFoundException(
            `Project ${context.projectId} was not found`,
          );
        }

        const parent = project.parentProjectId
          ? await this.projectRepository.findById(
              project.parentProjectId,
              transaction,
            )
          : null;
        const rootIds = [
          project.driveFolderId,
          parent?.driveFolderId ?? null,
          context.candidateRootId,
        ].filter((id): id is string => id !== null);
        for (const rootId of [...new Set(rootIds)].sort()) {
          await this.databaseTransactionService.lockKey(
            publicationPhysicalRootLockKey(rootId),
            transaction,
          );
        }
        if (project.driveFolderId) {
          await this.driveLinkService.assertOwnershipAvailable(
            project.driveFolderId,
            project.parentProjectId,
            context.projectId,
            transaction,
          );
        }
        return work(transaction);
      },
    );
  }
  async lockDriveRootCandidate(
    projectId: string,
    rootId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.databaseTransactionService.lockKey(
      publicationPhysicalRootLockKey(rootId),
      transaction,
    );
    await this.databaseTransactionService.lockKey(
      DRIVE_FOLDER_LINK.OWNERSHIP_LOCK,
      transaction,
    );
    const project = await this.projectRepository.findById(
      projectId,
      transaction,
    );
    if (!project) {
      throw new NotFoundException(`Project ${projectId} was not found`);
    }

    await this.driveLinkService.assertRootClaimAvailable(
      rootId,
      project.parentProjectId,
      projectId,
      transaction,
    );
  }
  private async persistDriveFolderId(
    projectId: string,
    driveFolderId: string,
    transaction: Transaction,
  ): Promise<void> {
    await this.databaseTransactionService.lockKey(
      publicationProjectLockKey(projectId),
      transaction,
    );
    await this.lockDriveRootCandidate(projectId, driveFolderId, transaction);
    const isUpdated = await this.projectRepository.updateDriveFolderId(
      projectId,
      driveFolderId,
      transaction,
    );
    if (!isUpdated) {
      throw new NotFoundException(`Project ${projectId} was not found`);
    }
  }

  async setSharedDocumentFileId(
    projectId: string,
    fileId: string | null,
  ): Promise<void> {
    const isUpdated = await this.projectRepository.updateSharedDocumentFileId(
      projectId,
      fileId,
    );

    if (!isUpdated) {
      throw new NotFoundException(`Parent project ${projectId} was not found`);
    }
  }

  async delete(id: string): Promise<void> {
    const apartmentCount = await this.projectRepository.countLiveApartments(id);

    if (apartmentCount > 0) {
      throw new ConflictException(
        `אי אפשר למחוק: לבניין יש עדיין ${apartmentCount} דירות. קודם מוחקים אותן`,
      );
    }

    const blockers = await this.projectRepository.countDeletionBlockers(id);
    const held = [
      blockers.plans > 0 && `${blockers.plans} תוכניות`,
      blockers.quotations > 0 && `${blockers.quotations} הצעות/הזמנות`,
      blockers.openTasks > 0 && `${blockers.openTasks} משימות פתוחות`,
    ].filter(Boolean);
    if (held.length > 0) {
      throw new ConflictException(
        `אי אפשר למחוק: לפרויקט יש ${held.join(', ')}. קודם מוחקים אותם`,
      );
    }

    const isDeleted = await this.projectRepository.softDelete(id);

    if (!isDeleted) {
      throw new NotFoundException(`Project ${id} was not found`);
    }
  }

  private async completeProjectCreation(
    projectId: string,
  ): Promise<TProjectRead> {
    const projectCreated: IProjectCreatedEvent = { projectId };
    await this.eventEmitter.emitAsync(
      DOMAIN_EVENTS.PROJECT_CREATED,
      projectCreated,
    );
    return this.getById(projectId);
  }

  private async withWaitingReasons<T extends IProject>(
    projects: T[],
  ): Promise<(T & IProjectWaitingReason)[]> {
    const waitingProjectIds = projects
      .filter((project) =>
        REASON_REQUIRED_PROJECT_STATUS_IDS.includes(project.stageId),
      )
      .map((project) => project.id);
    const reasonByProjectId =
      await this.projectStageTransitionService.findLatestNotesByTargetStages({
        projectIds: waitingProjectIds,
        toStageIds: WAITING_REASON_SOURCE_STATUS_IDS,
      });

    return projects.map((project) => ({
      ...project,
      waitingReason: reasonByProjectId.get(project.id) ?? null,
    }));
  }

  private async getStoredById(
    id: string,
    transaction?: Transaction,
  ): Promise<IProject> {
    const project = await this.projectRepository.findById(id, transaction);

    if (!project) {
      throw new NotFoundException(`Project ${id} was not found`);
    }

    return project;
  }

  private async lockNewProjectDriveClaim(
    attributes: TProjectCreationAttributes,
    transaction: Transaction,
  ): Promise<void> {
    const rootId = attributes.driveFolderId;
    if (!attributes.driveFolderLinked || !rootId) {
      return;
    }

    const parentId = attributes.parentProjectId ?? null;
    if (parentId) {
      await this.databaseTransactionService.lockKey(
        publicationProjectLockKey(parentId),
        transaction,
      );
    }
    const parent = parentId
      ? await this.projectRepository.findById(parentId, transaction)
      : null;
    const rootIds = [
      rootId,
      ...(parent?.driveFolderId ? [parent.driveFolderId] : []),
    ].sort();
    for (const candidate of rootIds) {
      await this.databaseTransactionService.lockKey(
        publicationPhysicalRootLockKey(candidate),
        transaction,
      );
    }
    await this.databaseTransactionService.lockKey(
      DRIVE_FOLDER_LINK.OWNERSHIP_LOCK,
      transaction,
    );
    await this.driveLinkService.assertRootClaimAvailable(
      rootId,
      parentId,
      null,
      transaction,
    );
  }
  private async persistNewProject(
    attributes: TProjectCreationAttributes,
    { members, creator }: INewProjectContext,
    contacts: LinkProjectContactDto[] = [],
  ): Promise<string> {
    return this.databaseTransactionService.run(async (transaction) => {
      await this.lockNewProjectDriveClaim(attributes, transaction);

      const created = await this.projectRepository.create(
        attributes,
        transaction,
      );

      await this.validateProjectContacts(contacts, transaction);
      await this.insertProjectContacts(created.id, contacts, transaction);

      await this.projectMemberService.replaceForProject(
        created.id,
        members,
        transaction,
      );

      await this.projectStageTransitionService.record(
        {
          note: null,
          fromStageId: null,
          changedBy: creator,
          projectId: created.id,
          toStageId: attributes.stageId,
        },
        transaction,
      );

      await this.taskInitialization.ensureForProject(
        { id: created.id, name: attributes.name },
        creator,
        transaction,
      );

      return created.id;
    });
  }

  private async validateProjectContacts(
    contacts: LinkProjectContactDto[],
    transaction: Transaction,
  ): Promise<void> {
    if (contacts.length === 0) {
      return;
    }

    assertUniqueProjectContactRoles(contacts);
    const uniqueIds = new Set(contacts.map((contact) => contact.contactId));
    const primaryCount = contacts.filter((contact) => contact.isPrimary).length;
    const existingContacts = await CustomerContact.findAll({
      attributes: ['id'],
      order: [['id', 'ASC']],
      lock: transaction.LOCK.KEY_SHARE,
      where: { id: [...uniqueIds] },
      transaction,
    });

    if (
      uniqueIds.size !== contacts.length ||
      primaryCount > 1 ||
      existingContacts.length !== contacts.length
    ) {
      throw new BadRequestException('Invalid project contacts');
    }
  }

  private async insertProjectContacts(
    projectId: string,
    contacts: LinkProjectContactDto[],
    transaction: Transaction,
  ): Promise<void> {
    if (contacts.length === 0) {
      return;
    }

    await ProjectContactLink.bulkCreate(
      contacts.map((contact) => ({
        projectId,
        contactId: contact.contactId,
        role: contact.role ?? null,
        isPrimary: contact.isPrimary ?? false,
      })),
      { transaction },
    );
  }

  private async resolveUpdateAttributes(
    project: IProject,
    changes: UpdateProjectDto,
  ): Promise<TProjectUpdateAttributes> {
    if (project.parentProjectId) {
      await this.assertLinkableCustomer(changes.customerId ?? null);
      return this.projectApartmentService.resolveChanges({
        changes,
        apartment: project,
        buildingId: project.parentProjectId,
      });
    }

    if ('contacts' in changes) {
      throw new BadRequestException(
        'Only apartments can update contacts with project fields',
      );
    }

    if ('hasOwnLighting' in changes) {
      throw new BadRequestException(
        'Only apartments can override building lighting',
      );
    }

    return this.resolveProjectChanges(project, changes);
  }

  private async resolveProjectChanges(
    project: IProject,
    changes: UpdateProjectDto,
  ): Promise<TProjectUpdateAttributes> {
    if (APARTMENT_ONLY_FIELDS.some((field) => field in changes)) {
      throw new BadRequestException(
        'Apartment ownership, credit, agreed price and building belong to apartments only',
      );
    }

    if ('engineerUserId' in changes) {
      throw new BadRequestException('Only apartments can assign an engineer');
    }

    if ('hasOwnTeam' in changes) {
      throw new BadRequestException(
        'Team inheritance can only be changed for apartments',
      );
    }

    const isTypeChanging = isProjectTypeChanging(project, changes);
    const [fieldSet] = await Promise.all([
      this.findTargetFieldSet(project, changes),
      this.assertLinkableCustomer(changes.customerId ?? null),
      this.assertTypeKeepsApartments(project, changes),
    ]);
    const customerDetails = this.resolveCustomerDetailChanges(
      project,
      changes,
      { isTypeChanging, fieldSet },
    );
    const intake = await this.projectIntakeService.resolveChanges({
      project,
      changes,
      fieldSet,
      isTypeChanging,
    });

    return {
      ...intake,
      ...customerDetails,
      ...resolveProjectLightingChanges(changes, project),
      name: changes.name?.trim(),
      notes: changes.notes,
      phase: changes.phase,
      ...resolveTamaChanges(changes, project),
      customerId: changes.customerId,
      projectTypeId: changes.projectTypeId,
      ...pickDeveloperOrderChanges(changes),
    };
  }

  private async assertLinkableCustomer(
    customerId: string | null,
  ): Promise<void> {
    if (!customerId) {
      return;
    }

    const customer = await this.customerService.findById(customerId);

    if (!customer) {
      throw new BadRequestException(`Customer ${customerId} was not found`);
    }

    if (customer.prioritySyncStatus === PRIORITY_SYNC_STATUSES.FAILED) {
      throw new BadRequestException(
        `Customer ${customer.name} has not reached Priority yet; retry its sync before linking it to a project`,
      );
    }
  }

  private async assertTypeKeepsApartments(
    project: IProject,
    changes: UpdateProjectDto,
  ): Promise<void> {
    if (!isProjectTypeChanging(project, changes)) {
      return;
    }

    const apartmentCount = await this.projectRepository.countLiveApartments(
      project.id,
    );

    if (apartmentCount === 0) {
      return;
    }

    const projectType = await this.projectTypeService.getById(
      changes.projectTypeId ?? project.projectTypeId,
    );

    if (!projectType.canHaveApartments) {
      throw new BadRequestException(
        `This building has ${apartmentCount} apartments, and a ${projectType.name} project cannot hold apartments`,
      );
    }
  }

  private async findManagedProjectIds(
    managerId: string | null,
  ): Promise<string[] | null> {
    if (!managerId) {
      return null;
    }

    return this.projectMemberService.findProjectIdsByMember(
      managerId,
      USER_ROLES.PROJECT_MANAGER,
    );
  }

  private async validateChanges(changes: UpdateProjectDto): Promise<void> {
    await Promise.all([
      changes.stageId
        ? this.projectStageService.getById(changes.stageId)
        : null,
      changes.members
        ? this.projectMemberService.validateAssignments(changes.members)
        : null,
      changes.engineerUserId
        ? this.projectMemberService.validateAssignments([
            { userId: changes.engineerUserId, role: USER_ROLES.ENGINEER },
          ])
        : null,
    ]);
  }

  private assertBuildingEngineerNotAssigned(
    canHaveApartments: boolean,
    parentProjectId: string | null,
    members: readonly { role: string }[],
  ): void {
    const isResidentialBuilding = canHaveApartments && !parentProjectId;
    const hasEngineer = members.some(
      (member) => member.role === USER_ROLES.ENGINEER,
    );

    if (isResidentialBuilding && hasEngineer) {
      throw new BadRequestException(
        'Assign engineering workers to apartments, not their parent building',
      );
    }
  }

  private async findTargetFieldSet(
    project: IProject,
    changes: UpdateProjectDto,
  ): Promise<ProjectDetailFieldSetType | null> {
    const needsFieldSet =
      isProjectTypeChanging(project, changes) ||
      hasCustomerDetailChanges(changes) ||
      hasAddressChanges(changes);

    if (!needsFieldSet) {
      return null;
    }

    const projectType = await this.projectTypeService.getById(
      changes.projectTypeId ?? project.projectTypeId,
    );

    return projectType.detailFieldSet;
  }

  private resolveCustomerDetailChanges(
    project: IProject,
    changes: UpdateProjectDto,
    target: IProjectFieldSetTarget,
  ): IProjectCustomerDetails | null {
    const isDetailChanging =
      target.isTypeChanging || hasCustomerDetailChanges(changes);

    if (!target.fieldSet || !isDetailChanging) {
      return null;
    }

    const mergedDetails = mergeCustomerDetails(
      pickCustomerDetails(project),
      changes,
    );

    return this.resolveCustomerDetails(mergedDetails, target.fieldSet);
  }

  private resolveCustomerDetails(
    details: IProjectCustomerDetails,
    fieldSet: ProjectDetailFieldSetType,
  ): IProjectCustomerDetails {
    const scopedDetails = scopeSiteDetailsToFieldSet(details, fieldSet);
    const missingFields = findMissingSiteDetails(scopedDetails, fieldSet);

    if (missingFields.length > 0) {
      throw new BadRequestException(
        `Missing site details for this project type: ${missingFields.join(', ')}`,
      );
    }

    return scopedDetails;
  }

  private async replaceMembersWhenProvided(
    projectId: string,
    members: IProjectMemberAssignment[] | null,
    transaction: Transaction,
  ): Promise<void> {
    if (!members) {
      return;
    }

    await this.projectMemberService.replaceForProject(
      projectId,
      members,
      transaction,
    );
  }

  private resolveStageChange(
    request: IProjectStageChangeRequest,
  ): IProjectStageChangeRequest {
    const toStageId = findChangingStageId(request);

    if (!toStageId) {
      return request;
    }

    return {
      ...request,
      note: resolveStageNote({ toStageId, note: request.note }),
    };
  }

  private async updateApartmentMembers(
    projectId: string,
    changes: UpdateProjectDto,
    transaction: Transaction,
  ): Promise<void> {
    const team = changes.hasOwnTeam === false ? [] : (changes.members ?? null);
    const legacyEngineer = changes.members?.find(
      (member) => member.role === USER_ROLES.ENGINEER,
    );
    const engineerChanged = 'engineerUserId' in changes || legacyEngineer;

    if (team) {
      await this.projectMemberService.replaceApartmentTeam(
        projectId,
        team,
        transaction,
      );
    }

    if (engineerChanged) {
      await this.projectMemberService.setApartmentEngineer(
        projectId,
        'engineerUserId' in changes
          ? (changes.engineerUserId ?? null)
          : (legacyEngineer?.userId ?? null),
        transaction,
      );
    }
  }

  private async applyStageChange(
    request: IProjectStageChangeRequest,
    transaction: Transaction,
  ): Promise<void> {
    const { project, note } = request;
    const toStageId = findChangingStageId(request);

    if (!toStageId) {
      return;
    }

    await this.projectRepository.update(
      project.id,
      { stageId: toStageId },
      transaction,
    );

    await this.projectStageTransitionService.record(
      {
        note,
        toStageId,
        projectId: project.id,
        fromStageId: project.stageId,
        changedBy: request.changedBy,
      },
      transaction,
    );
  }

  private async generateAvailableCode(
    creator: IUser,
    attemptsLeft: number = PROJECT_CODE.MAX_GENERATION_ATTEMPTS,
  ): Promise<string> {
    if (attemptsLeft === 0) {
      throw new InternalServerErrorException(
        'Could not generate a unique project code',
      );
    }

    const code = generateProjectCode(creator);
    const isTaken = await this.projectRepository.isCodeTaken(code);

    if (!isTaken) {
      return code;
    }

    return this.generateAvailableCode(creator, attemptsLeft - 1);
  }
}
