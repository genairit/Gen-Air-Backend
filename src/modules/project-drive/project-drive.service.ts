import {
  Injectable,
  HttpException,
  NotFoundException,
  ConflictException,
  BadGatewayException,
  BadRequestException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';

import {
  MAX_FOLDER_DEPTH,
  PURCHASING_FOLDERS,
  APARTMENT_DOCUMENTS,
  APARTMENTS_FOLDER_NAME,
  DRIVE_PROVISIONING_MODE,
  PROJECT_ROOT_FOLDER_NAME,
  PROJECT_DRIVE_ERROR_CODES,
  type DriveProvisioningModeType,
} from './constants/project-drive.constant';

import {
  IDriveItem,
  IDriveTreeFile,
  IDriveFileMetadata,
  TFileCountByFolderId,
} from '@Interfaces/google-drive.interface';

import type {
  IPurchasingFolders,
  IProjectFileDownload,
  IProjectDriveContents,
  IProjectDriveProvisioning,
  IApartmentFolderDocuments,
  IProjectDriveTemplateContext,
  IProjectDriveTemplateFolders,
} from './interfaces/project-drive.interface';

import {
  IProject,
  IApartmentDocuments,
} from '@Modules/project/interfaces/project.interface';

import type {
  IPublicationFolder,
  IPublicationFolderScope,
} from '@Modules/quotation-publication/interfaces/publication.interface';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Transaction } from 'sequelize';
import { OnEvent } from '@nestjs/event-emitter';
import { DriveFolderDto } from './dto/drive-folder.dto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Meta, TypedLogger } from '@Logger/logger.service';
import { GOOGLE_DRIVE } from '@Constants/google-drive.constant';
import { ProjectService } from '@Modules/project/project.service';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { decodeUploadedFileName } from '@Utilities/upload.utility';
import { buildDriveFileUrl } from '@Utilities/google-drive.utility';
import { ISharedDocument } from './interfaces/shared-document.interface';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import { ApartmentFolderRepairDto } from './dto/apartment-folder-repair.dto';
import { toPurchasingFolders } from './utilities/purchasing-folders.utility';
import { SHARED_DOCUMENT_STATUS } from './constants/shared-document.constant';
import { renderDriveFolderName } from './utilities/drive-folder-name.utility';
import { toProjectDriveFolder } from './utilities/drive-folder-status.utility';
import type { IProjectCreatedEvent } from '@Interfaces/domain-event.interface';
import { validateDriveUploads } from '@Utilities/validate-drive-upload.utility';
import { groupApartmentDocuments } from './utilities/apartment-documents.utility';
import { GoogleDriveService } from '@Providers/google-drive/google-drive.service';
import { APP_SETTING_KEYS } from '@Modules/app-setting/constants/app-setting.constant';
import { IApartmentFolderRepair } from './interfaces/apartment-folder-repair.interface';
import { PUBLICATION_ROLE } from '@Modules/quotation-publication/constants/publication.constant';
import { PreviewDriveFolderDto } from '@Modules/project-drive-link/dto/preview-drive-folder.dto';
import { DRIVE_CONNECTION_STATUS } from '@Providers/google-drive/constants/drive-connection.constant';
import { getDriveConnectionFailure } from '@Providers/google-drive/utilities/drive-connection.utility';
import { IDriveConnectionResult } from '@Providers/google-drive/interfaces/drive-connection.interface';
import type { PublicationRoleType } from '@Modules/quotation-publication/constants/publication.constant';
import { IExistingDriveFolder } from '@Modules/project-drive-link/interfaces/drive-folder-link.interface';
import { DriveTemplateFolderService } from '@Modules/drive-template-folder/drive-template-folder.service';
import { PublicationDestinationService } from '@Modules/quotation-publication/publication-destination.service';

type TPendingApartmentFolderRepair = {
  sourceFolderId: string;
  destinationFolderId: string;
  operation: Promise<IProject>;
};

@Injectable()
export class ProjectDriveService {
  private readonly logger = new TypedLogger<Meta>(ProjectDriveService.name);

  private readonly provisioning = new Map<string, Promise<IProject>>();
  private readonly repairs = new Map<string, TPendingApartmentFolderRepair>();

  private readonly apartmentDocumentCache = new Map<
    string,
    { documents: IApartmentDocuments; expiresAt: number }
  >();

  private purchasingCache: {
    folders: IPurchasingFolders[];
    expiresAt: number;
  } | null = null;

  constructor(
    private readonly projectService: ProjectService,
    private readonly googleDriveService: GoogleDriveService,
    private readonly driveTemplateFolderService: DriveTemplateFolderService,
    private readonly publicationDestinations: PublicationDestinationService,
    private readonly appSettings: AppSettingService,
  ) {}

  checkConnection(): Promise<IDriveConnectionResult> {
    return this.googleDriveService.checkConnection();
  }

  uploadQuotationPdf(
    projectId: string,
    name: string,
    pdf: Buffer,
  ): Promise<IDriveItem> {
    return this.uploadRolePdf(projectId, PUBLICATION_ROLE.QUOTATION, name, pdf);
  }

  uploadBoqPdf(
    projectId: string,
    name: string,
    pdf: Buffer,
  ): Promise<IDriveItem> {
    return this.uploadRolePdf(projectId, PUBLICATION_ROLE.BOQ, name, pdf);
  }

  uploadPurchasePdf(
    projectId: string,
    name: string,
    pdf: Buffer,
  ): Promise<IDriveItem> {
    return this.uploadRolePdf(projectId, PUBLICATION_ROLE.PURCHASE, name, pdf);
  }

  /** Saves files into the project's quotations folder; a file already there under the same name is replaced. */
  async saveQuotationFiles(
    projectId: string,
    files: { name: string; data: Buffer; mimeType: string }[],
  ): Promise<IDriveItem[]> {
    const roleFolderId = await this.roleFolder(
      projectId,
      PUBLICATION_ROLE.QUOTATION,
    );
    const existing = await this.callDrive(() =>
      this.googleDriveService.listChildren(roleFolderId),
    );
    const saved: IDriveItem[] = [];
    for (const file of files) {
      for (const old of existing.filter(
        (item) => item.name === file.name && !item.isFolder,
      )) {
        await this.callDrive(() => this.googleDriveService.trashFile(old.id));
      }
      saved.push(
        await this.uploadToFolder(
          roleFolderId,
          file.name,
          file.data,
          file.mimeType,
        ),
      );
    }

    return saved;
  }

  private async roleFolder(
    projectId: string,
    role: PublicationRoleType,
  ): Promise<string> {
    const projectFolderId = await this.resolveProjectFolder(projectId, {});
    await this.projectService.withDriveRootLock(
      projectId,
      (transaction): Promise<string> =>
        this.prepareRoleFolder(
          { projectId, rootId: projectFolderId },
          role,
          transaction,
        ),
    );

    return this.projectService.withDriveRootLock(
      projectId,
      (transaction): Promise<string> =>
        this.confirmRoleFolder(
          { projectId, rootId: projectFolderId },
          role,
          transaction,
        ),
    );
  }

  private async uploadToFolder(
    parentId: string,
    name: string,
    data: Buffer,
    mimeType: string,
  ): Promise<IDriveItem> {
    const temporaryDirectory = await mkdtemp(
      join(tmpdir(), 'genair-quotation-'),
    );
    const localPath = join(temporaryDirectory, 'upload.bin');
    try {
      await writeFile(localPath, data);
      return await this.callDrive(() =>
        this.googleDriveService.uploadFile({
          name,
          localPath,
          parentId,
          mimeType,
        }),
      );
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }

  private async uploadRolePdf(
    projectId: string,
    role: PublicationRoleType,
    name: string,
    pdf: Buffer,
  ): Promise<IDriveItem> {
    return this.uploadToFolder(
      await this.roleFolder(projectId, role),
      name,
      pdf,
      'application/pdf',
    );
  }

  @OnEvent(DOMAIN_EVENTS.PROJECT_CREATED)
  async handleProjectCreated(event: IProjectCreatedEvent): Promise<void> {
    if (!this.googleDriveService.isConfigured()) {
      this.logger.warn({
        projectId: event.projectId,
        message: 'Google Drive is not configured; skipping project folders',
      });

      return;
    }

    try {
      if (!(await this.autoProvisionEnabled())) {
        this.logger.warn({
          projectId: event.projectId,
          message:
            'Automatic Drive folders are switched off in settings; skipping project folders',
        });

        return;
      }
      await this.provision(event.projectId);
    } catch (error) {
      this.logger.error({
        error,
        projectId: event.projectId,
        message: 'Failed to create the project Drive folders',
      });
    }
  }

  /** Settings switch (prototype Drive tab): off keeps project creation from making folders; they can still be made by hand. */
  private async autoProvisionEnabled(): Promise<boolean> {
    const setting = await this.appSettings.getByKey(
      APP_SETTING_KEYS.DRIVE_AUTO_PROVISION,
    );

    return setting?.value !== false;
  }

  private async quotationRoleScope(
    context: Pick<IPublicationFolderScope, 'projectId' | 'rootId'>,
    transaction: Transaction,
  ): Promise<IPublicationFolderScope> {
    const project = await this.projectService.quotationSnapshot(
      context.projectId,
      transaction,
    );
    if (project.driveFolderId !== context.rootId) {
      throw new ConflictException(
        'Project Drive root changed; refresh before uploading',
      );
    }

    return { ...context, linked: project.driveFolderLinked === true };
  }
  private async prepareRoleFolder(
    context: Pick<IPublicationFolderScope, 'projectId' | 'rootId'>,
    role: PublicationRoleType,
    transaction: Transaction,
  ): Promise<string> {
    const scope = await this.quotationRoleScope(context, transaction);
    const folder = await this.callDrive((): Promise<IPublicationFolder> =>
      this.publicationDestinations.prepareRoleFolder(scope, role, transaction),
    );
    return folder.folderId;
  }
  private async confirmRoleFolder(
    context: Pick<IPublicationFolderScope, 'projectId' | 'rootId'>,
    role: PublicationRoleType,
    transaction: Transaction,
  ): Promise<string> {
    const scope = await this.quotationRoleScope(context, transaction);
    return this.callDrive((): Promise<string> =>
      this.publicationDestinations.ensureRoleFolder(scope, role, transaction),
    );
  }
  previewExistingFolder(
    input: PreviewDriveFolderDto,
  ): Promise<IExistingDriveFolder> {
    return this.projectService.previewExistingDriveFolder(input);
  }

  provision(projectId: string): Promise<IProject> {
    const pending = this.provisioning.get(projectId);
    if (pending) {
      return pending;
    }

    return this.startProvision(projectId, DRIVE_PROVISIONING_MODE.AUTOMATIC);
  }

  completeTemplate(projectId: string): Promise<IProject> {
    return this.startProvision(
      projectId,
      DRIVE_PROVISIONING_MODE.COMPLETE_TEMPLATE,
    );
  }

  private startProvision(
    projectId: string,
    mode: DriveProvisioningModeType,
  ): Promise<IProject> {
    const previous = this.provisioning.get(projectId) ?? Promise.resolve(null);
    const run = async (): Promise<IProject> => {
      const project = await this.projectService.getById(projectId);
      if (project.driveFolderLinked) {
        await this.projectService.inspectLinkedDriveFolder(project);
      }
      if (project.parentProjectId) {
        await this.provision(project.parentProjectId);
      }
      const prepared = await this.projectService.withDriveRootLock(
        projectId,
        (transaction): Promise<IProject> =>
          this.prepareProjectFolders({
            projectId,
            mode,
            transaction,
            expectedRootId: project.driveFolderId,
          }),
      );
      return this.projectService.withDriveRootLock(
        projectId,
        (transaction): Promise<IProject> =>
          this.confirmProjectFolders({
            projectId,
            mode,
            transaction,
            expectedRootId: prepared.driveFolderId,
          }),
      );
    };
    // Each queued request runs independently of the previous caller's outcome.
    const operation = previous.then(run, run).finally(() => {
      if (this.provisioning.get(projectId) === operation) {
        this.provisioning.delete(projectId);
      }
    });
    this.provisioning.set(projectId, operation);
    return operation;
  }

  async getApartmentFolderRepair(
    projectId: string,
    transaction?: Transaction,
  ): Promise<IApartmentFolderRepair> {
    this.assertDriveConfigured();
    const apartment = await this.projectService.quotationSnapshot(
      projectId,
      transaction,
    );
    if (!apartment.parentProjectId) {
      throw new BadRequestException('Select an apartment project');
    }

    if (!apartment.driveFolderId) {
      throw new ConflictException('Provision this apartment first');
    }

    const building = await this.projectService.quotationSnapshot(
      apartment.parentProjectId,
      transaction,
    );
    const buildingFolderId = building.driveFolderId;
    if (!buildingFolderId) {
      throw new ConflictException('Provision the building first');
    }

    const destination =
      await this.getApartmentsFolderForRepair(buildingFolderId);
    const source = await this.requireLiveItem(apartment.driveFolderId);
    if (source.mimeType !== GOOGLE_DRIVE.FOLDER_MIME_TYPE) {
      throw new ConflictException('The apartment Drive link is not a folder');
    }

    const isAlreadyPlaced = this.isRepairableApartmentFolder(
      source,
      destination.id,
    );
    if (!isAlreadyPlaced) {
      await this.assertNoApartmentFolderCollision(
        source.name ?? apartment.name,
        destination.id,
      );
    }

    return {
      apartmentId: apartment.id,
      buildingId: building.id,
      sourceFolderId: source.id,
      destinationFolderId: destination.id,
      status: isAlreadyPlaced ? 'already_placed' : 'needs_move',
    };
  }

  private async getApartmentsFolderForRepair(
    buildingFolderId: string,
  ): Promise<IDriveItem> {
    const children = await this.callDrive(() =>
      this.googleDriveService.listChildren(buildingFolderId),
    );
    const destinations = children.filter(
      (child) => child.isFolder && child.name === APARTMENTS_FOLDER_NAME,
    );
    if (destinations.length !== 1) {
      throw new ConflictException(
        'Provision the building or resolve duplicate apartment folders first',
      );
    }

    return destinations[0];
  }

  private isRepairableApartmentFolder(
    source: IDriveFileMetadata,
    destinationFolderId: string,
  ): boolean {
    const isAlreadyPlaced =
      source.parents.length === 1 && source.parents[0] === destinationFolderId;
    const isLegacyRoot =
      source.parents.length === 1 &&
      source.parents[0] === this.getProjectsRootFolderId();
    if (!isAlreadyPlaced && !isLegacyRoot) {
      throw new ConflictException(
        'The apartment folder is outside the expected legacy root',
      );
    }

    return isAlreadyPlaced;
  }

  private async assertNoApartmentFolderCollision(
    sourceName: string,
    destinationFolderId: string,
  ): Promise<void> {
    const children = await this.callDrive(() =>
      this.googleDriveService.listChildren(destinationFolderId),
    );
    const hasNameCollision = children.some(
      (child) => child.isFolder && child.name === sourceName,
    );
    if (hasNameCollision) {
      throw new ConflictException(
        'An apartment folder with this name already exists',
      );
    }
  }

  async repairApartmentFolder(
    projectId: string,
    repair: ApartmentFolderRepairDto,
  ): Promise<IProject> {
    const pending = this.repairs.get(projectId);
    if (pending) {
      const matchesSource = pending.sourceFolderId === repair.sourceFolderId;
      const matchesDestination =
        pending.destinationFolderId === repair.destinationFolderId;
      if (!matchesSource || !matchesDestination) {
        throw new ConflictException(
          'A different apartment folder repair is already in progress',
        );
      }

      return pending.operation;
    }

    const reviewedRepair = {
      sourceFolderId: repair.sourceFolderId,
      destinationFolderId: repair.destinationFolderId,
    };
    const operation = this.performApartmentFolderRepair(
      projectId,
      reviewedRepair,
    ).finally(() => this.repairs.delete(projectId));
    this.repairs.set(projectId, { ...reviewedRepair, operation });
    return operation;
  }

  private async performApartmentFolderRepair(
    projectId: string,
    repair: ApartmentFolderRepairDto,
  ): Promise<IProject> {
    await this.projectService.withDriveRootLock(
      projectId,
      async (transaction): Promise<void> => {
        const preview = await this.getApartmentFolderRepair(
          projectId,
          transaction,
        );
        const matchesSource = preview.sourceFolderId === repair.sourceFolderId;
        const matchesDestination =
          preview.destinationFolderId === repair.destinationFolderId;
        if (!matchesSource || !matchesDestination) {
          throw new ConflictException(
            'The apartment folder repair plan has changed',
          );
        }

        if (preview.status === 'needs_move') {
          await this.callDrive((): ReturnType<GoogleDriveService['moveFile']> =>
            this.googleDriveService.moveFile({
              fileId: preview.sourceFolderId,
              parentIds: [this.getProjectsRootFolderId()],
              destinationFolderId: preview.destinationFolderId,
            }),
          );
        }
      },
    );
    return this.provision(projectId);
  }

  async getContents(
    projectId: string,
    folder: DriveFolderDto,
  ): Promise<IProjectDriveContents> {
    const folderId = await this.resolveProjectFolder(projectId, folder);
    const items = await this.callDrive(() =>
      this.googleDriveService.listChildren(folderId),
    );

    const folders = items.filter((item) => item.isFolder);
    const fileCounts = await this.countFolderFiles(folders);
    const project = await this.projectService.getById(projectId);
    const missingTemplateFolders = project.driveFolderLinked
      ? await this.projectService.inspectLinkedDriveFolder(project)
      : null;

    return {
      ...(missingTemplateFolders ? { missingTemplateFolders } : {}),
      folderId,
      files: items.filter((item) => !item.isFolder),
      folders: folders.map((folder) =>
        toProjectDriveFolder(folder, fileCounts),
      ),
    };
  }

  async listPurchasingFolders(): Promise<IPurchasingFolders[]> {
    this.assertDriveConfigured();

    if (this.purchasingCache && this.purchasingCache.expiresAt > Date.now()) {
      return this.purchasingCache.folders;
    }

    const projects = await this.projectService.listTopLevelDriveProjects();
    const rootIds = projects.flatMap(
      ({ driveFolderId }) => driveFolderId ?? [],
    );
    const children = await this.callDrive(() =>
      this.googleDriveService.listChildFoldersOfAny(rootIds),
    );
    const folders = toPurchasingFolders(projects, children);
    this.purchasingCache = {
      folders,
      expiresAt: Date.now() + PURCHASING_FOLDERS.CACHE_TTL_MS,
    };

    return folders;
  }

  async listApartmentDocuments(
    buildingId: string,
    apartmentIds: string[],
  ): Promise<IApartmentFolderDocuments[]> {
    this.assertDriveConfigured();

    const apartments = await Promise.all(
      apartmentIds.map((id) => this.projectService.getById(id)),
    );
    if (
      apartments.some((apartment) => apartment.parentProjectId !== buildingId)
    ) {
      throw new BadRequestException('Apartments must belong to the building');
    }

    return this.mapWithConcurrency(apartments, async (apartment) => ({
      apartmentId: apartment.id,
      documents: await this.readApartmentDocuments(apartment.driveFolderId),
    }));
  }

  private async readApartmentDocuments(
    folderId: string | null,
  ): Promise<IApartmentDocuments> {
    if (!folderId) {
      return { plans: [], orders: [], quotations: [] };
    }

    const cached = this.apartmentDocumentCache.get(folderId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.documents;
    }

    try {
      const files = await this.googleDriveService.listDescendantFiles(
        folderId,
        MAX_FOLDER_DEPTH,
      );
      const documents = groupApartmentDocuments(files);
      this.apartmentDocumentCache.set(folderId, {
        documents,
        expiresAt: Date.now() + APARTMENT_DOCUMENTS.CACHE_TTL_MS,
      });

      return documents;
    } catch (error) {
      this.logger.error({
        error,
        message: 'Failed to read apartment Drive documents; reporting none',
      });

      return { plans: [], orders: [], quotations: [] };
    }
  }

  private async mapWithConcurrency<TInput, TOutput>(
    inputs: TInput[],
    work: (input: TInput) => Promise<TOutput>,
  ): Promise<TOutput[]> {
    const results: TOutput[] = [];
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < inputs.length) {
        const index = next;
        next += 1;
        results[index] = await work(inputs[index]);
      }
    };
    await Promise.all(
      Array.from({ length: APARTMENT_DOCUMENTS.CONCURRENCY }, worker),
    );

    return results;
  }

  async listProjectFiles(projectId: string): Promise<IDriveTreeFile[]> {
    const rootId = await this.resolveProjectFolder(projectId, {});
    const excludedRoots =
      await this.projectService.getOtherProjectDriveRoots(projectId);

    return this.callDrive(() =>
      this.googleDriveService.listDescendantFiles(
        rootId,
        MAX_FOLDER_DEPTH,
        excludedRoots,
      ),
    );
  }

  async downloadProjectFile(download: IProjectFileDownload): Promise<Buffer> {
    const rootId = await this.resolveProjectFolder(download.projectId, {});
    const excludedRoots = await this.projectService.getOtherProjectDriveRoots(
      download.projectId,
    );
    await this.requireProjectFile(download.fileId, rootId, excludedRoots);

    return this.callDrive(() =>
      this.googleDriveService.downloadFile(download.fileId, download.maxBytes, {
        signal: download.signal,
      }),
    );
  }

  async upload(
    projectId: string,
    folder: DriveFolderDto,
    files: Express.Multer.File[],
  ): Promise<IDriveItem[]> {
    try {
      if (files.length === 0) {
        throw new BadRequestException('Attach at least one file');
      }

      const mimeTypes = await validateDriveUploads(files);
      const folderId = await this.resolveProjectFolder(projectId, folder);

      return await this.callDrive(() =>
        Promise.all(
          files.map((file, index) =>
            this.googleDriveService.uploadFile({
              parentId: folderId,
              localPath: file.path,
              mimeType: mimeTypes[index],
              name: decodeUploadedFileName(file.originalname),
            }),
          ),
        ),
      );
    } finally {
      await Promise.all(files.map((file) => rm(file.path, { force: true })));
    }
  }

  async existingFilesInFolder(
    projectId: string,
    folderId: string,
    fileIds: string[],
  ): Promise<IDriveItem[]> {
    const excludedRoots =
      await this.projectService.getOtherProjectDriveRoots(projectId);
    await this.resolveProjectFolder(projectId, { folderId }, excludedRoots);
    const files = await this.callDrive(() =>
      this.googleDriveService.listChildren(folderId),
    );
    const requested = new Set(fileIds);
    const matching = files.filter(
      (file) => !file.isFolder && requested.has(file.id),
    );
    if (matching.length !== requested.size) {
      throw new NotFoundException('הקבצים לא נמצאו בתיקיית התיק');
    }
    return matching;
  }

  async moveFile(
    projectId: string,
    fileId: string,
    folder: DriveFolderDto,
  ): Promise<void> {
    const rootId = await this.resolveProjectFolder(projectId, {});
    const destinationFolderId = await this.resolveProjectFolder(
      projectId,
      folder,
    );
    const file = await this.requireProjectFile(fileId, rootId);
    if (file.parents.includes(destinationFolderId)) {
      return;
    }

    await this.callDrive(() =>
      this.googleDriveService.moveFile({
        fileId,
        parentIds: file.parents,
        destinationFolderId,
      }),
    );
  }

  async trashFile(projectId: string, fileId: string): Promise<void> {
    const rootId = await this.resolveProjectFolder(projectId, {});
    await this.requireProjectFile(fileId, rootId);
    await this.callDrive(() => this.googleDriveService.trashFile(fileId));
  }

  async readProjectAttachment(
    projectId: string,
    fileId: string,
    maxBytes: number,
  ): Promise<{ name: string; mimeType: string; content: Buffer }> {
    const rootId = await this.resolveProjectFolder(projectId, {});
    const file = await this.requireProjectFile(fileId, rootId);
    if (file.mimeType.startsWith('application/vnd.google-apps.')) {
      throw new BadRequestException(
        'Select a downloadable file, not a Google Workspace document',
      );
    }
    const content = await this.callDrive(() =>
      this.googleDriveService.downloadFile(fileId, maxBytes),
    );
    return {
      name: file.name ?? 'project-file',
      mimeType: file.mimeType,
      content,
    };
  }

  async selectSharedDocument(
    projectId: string,
    fileId: string | null,
  ): Promise<ISharedDocument> {
    if (fileId !== null && typeof fileId !== 'string') {
      throw new BadRequestException('Choose a file or clear the selection');
    }

    const project = await this.projectService.getById(projectId);
    if (project.parentProjectId || !project.projectType?.canHaveApartments) {
      throw new BadRequestException(
        'Only a parent project can share a document',
      );
    }

    if (fileId !== null) {
      const rootId = await this.resolveProjectFolder(projectId, {});
      await this.requireProjectFile(fileId, rootId);
    }

    await this.projectService.setSharedDocumentFileId(projectId, fileId);
    return this.getSharedDocument(projectId);
  }

  async getSharedDocument(projectId: string): Promise<ISharedDocument> {
    const project = await this.projectService.getById(projectId);
    const parent = project.parentProjectId
      ? await this.projectService.getById(project.parentProjectId)
      : project;
    const fileId = parent.sharedDocumentFileId;

    if (!fileId) {
      return { status: SHARED_DOCUMENT_STATUS.NONE, file: null };
    }

    if (!parent.driveFolderId) {
      return { status: SHARED_DOCUMENT_STATUS.UNAVAILABLE, file: null };
    }

    this.assertDriveConfigured();
    try {
      const file = await this.requireProjectFile(fileId, parent.driveFolderId);
      return {
        status: SHARED_DOCUMENT_STATUS.AVAILABLE,
        file: {
          id: file.id,
          name: file.name ?? 'מסמך משותף',
          url: buildDriveFileUrl(file.id),
        },
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        return { status: SHARED_DOCUMENT_STATUS.UNAVAILABLE, file: null };
      }
      throw error;
    }
  }

  async getProjectFileVersion(
    projectId: string,
    fileId: string,
  ): Promise<{ id: string; name: string; version: string }> {
    const rootId = await this.resolveProjectFolder(projectId, {});
    const file = await this.requireProjectFile(fileId, rootId);
    if (!file.version) {
      throw new BadGatewayException('Drive did not return a file version');
    }
    return { id: file.id, name: file.name ?? file.id, version: file.version };
  }

  private async requireProjectFile(
    fileId: string,
    rootId: string,
    excludedRoots: ReadonlySet<string> = new Set(),
  ): Promise<IDriveFileMetadata> {
    const file = await this.requireLiveItem(fileId);
    const isFolder = file.mimeType === GOOGLE_DRIVE.FOLDER_MIME_TYPE;
    const isShortcut = file.mimeType === GOOGLE_DRIVE.SHORTCUT_MIME_TYPE;
    const hasNoParent = file.parents.length === 0;
    if (isFolder || isShortcut || hasNoParent) {
      throw new BadRequestException('Select a file inside this project');
    }

    const parentsWithinProject = await this.callDrive(() =>
      Promise.all(
        file.parents.map((parentId) =>
          this.isWithinFolder(
            parentId,
            rootId,
            MAX_FOLDER_DEPTH,
            excludedRoots,
          ),
        ),
      ),
    );
    if (!parentsWithinProject.every(Boolean)) {
      throw new BadRequestException('The file is outside this project');
    }

    return file;
  }

  private async requireLiveItem(fileId: string): Promise<IDriveFileMetadata> {
    const item = await this.callDrive(() =>
      this.googleDriveService.getFileMetadata(fileId),
    );
    if (!item || item.trashed) {
      throw new NotFoundException('The Drive item is unavailable');
    }

    return item;
  }

  private async prepareProjectFolders(
    context: IProjectDriveProvisioning,
  ): Promise<IProject> {
    const prepared = await this.prepareProjectTemplateContext(context);
    if (!prepared) {
      return this.projectService.quotationSnapshot(
        context.projectId,
        context.transaction,
      );
    }

    const { project, projectFolderId, templateNodes } = prepared;
    for (const templateNode of templateNodes) {
      await this.callDrive((): Promise<void> =>
        this.publicationDestinations.prepareTemplateRoleFolder(
          project.id,
          projectFolderId,
          templateNode.id,
          context.transaction,
        ),
      );
    }
    if (!project.driveFolderId) {
      await this.projectService.setDriveFolderId(
        project.id,
        projectFolderId,
        context.transaction,
      );
    }

    return this.projectService.quotationSnapshot(
      context.projectId,
      context.transaction,
    );
  }
  private async confirmProjectFolders(
    context: IProjectDriveProvisioning,
  ): Promise<IProject> {
    const prepared = await this.prepareProjectTemplateContext(context);
    if (!prepared) {
      return this.projectService.quotationSnapshot(
        context.projectId,
        context.transaction,
      );
    }

    const { project, projectFolderId, templateNodes } = prepared;
    await this.callDrive((): Promise<void> =>
      this.createRootTemplateFolders({
        project,
        templateNodes,
        parentFolderId: projectFolderId,
        transaction: context.transaction,
      }),
    );
    const needsApartmentsFolder =
      !project.parentProjectId && project.projectType?.canHaveApartments;
    if (needsApartmentsFolder) {
      await this.callDrive((): Promise<string> =>
        this.googleDriveService.ensureFolder(
          APARTMENTS_FOLDER_NAME,
          projectFolderId,
        ),
      );
    }
    if (!project.driveFolderId) {
      await this.projectService.setDriveFolderId(
        project.id,
        projectFolderId,
        context.transaction,
      );
    }

    return this.projectService.quotationSnapshot(
      context.projectId,
      context.transaction,
    );
  }
  private async prepareProjectTemplateContext(
    context: IProjectDriveProvisioning,
  ): Promise<IProjectDriveTemplateContext | null> {
    const { projectId, mode, transaction, expectedRootId } = context;
    const projectsRootFolderId = this.getProjectsRootFolderId();
    const [project, templateTree] = await Promise.all([
      this.projectService.quotationSnapshot(projectId, transaction),
      this.driveTemplateFolderService.getTree(transaction),
    ]);
    if (project.driveFolderId !== expectedRootId) {
      throw new ConflictException(
        'Project Drive root changed; refresh before provisioning',
      );
    }

    if (
      project.driveFolderLinked &&
      mode !== DRIVE_PROVISIONING_MODE.COMPLETE_TEMPLATE
    ) {
      return null;
    }

    const parentFolderId = project.parentProjectId
      ? await this.getApartmentsFolderId(project.parentProjectId, transaction)
      : projectsRootFolderId;
    const projectFolderId = await this.ensureProjectFolder(
      project,
      parentFolderId,
    );
    if (project.parentProjectId && project.driveFolderId) {
      await this.assertApartmentFolderLocation(projectFolderId, parentFolderId);
    }

    await this.projectService.lockDriveRootCandidate(
      project.id,
      projectFolderId,
      transaction,
    );
    const templateNodes = project.parentProjectId
      ? templateTree.filter((node) => node.name !== APARTMENTS_FOLDER_NAME)
      : templateTree;
    return { project, projectFolderId, templateNodes };
  }

  private async ensureProjectFolder(
    project: IProject,
    parentFolderId: string,
  ): Promise<string> {
    if (project.driveFolderId) {
      return project.driveFolderId;
    }

    const projectFolderId = await this.callDrive(() =>
      this.googleDriveService.ensureFolder(
        renderDriveFolderName(PROJECT_ROOT_FOLDER_NAME, project),
        parentFolderId,
        project.id,
      ),
    );

    return projectFolderId;
  }

  private async getApartmentsFolderId(
    buildingId: string,
    transaction: Transaction,
  ): Promise<string> {
    const building = await this.projectService.quotationSnapshot(
      buildingId,
      transaction,
    );
    const buildingFolderId = building.driveFolderId;
    if (!buildingFolderId) {
      throw new ConflictException('The building Drive folder is unavailable');
    }

    return this.callDrive(() =>
      this.googleDriveService.ensureFolder(
        APARTMENTS_FOLDER_NAME,
        buildingFolderId,
      ),
    );
  }

  private async assertApartmentFolderLocation(
    folderId: string,
    apartmentsFolderId: string,
  ): Promise<void> {
    const folder = await this.requireLiveItem(folderId);
    if (folder.mimeType !== GOOGLE_DRIVE.FOLDER_MIME_TYPE) {
      throw new ConflictException('The apartment Drive link is not a folder');
    }

    const isInsideApartmentsFolder =
      folder.parents.length === 1 && folder.parents[0] === apartmentsFolderId;
    if (!isInsideApartmentsFolder) {
      throw new ConflictException({
        code: PROJECT_DRIVE_ERROR_CODES.APARTMENT_REPAIR_REQUIRED,
        message: 'Review and repair the apartment Drive folder location',
      });
    }
  }

  private async createRootTemplateFolders(
    context: IProjectDriveTemplateFolders,
  ): Promise<void> {
    const { project, templateNodes, parentFolderId, transaction } = context;
    const results = await Promise.allSettled(
      templateNodes.map(async (templateNode): Promise<void> => {
        const reservedId =
          await this.publicationDestinations.completeReservedTemplateFolder(
            project.id,
            parentFolderId,
            templateNode.id,
            transaction,
          );
        const folderId =
          reservedId ??
          (await this.googleDriveService.ensureFolder(
            renderDriveFolderName(templateNode.name, project),
            parentFolderId,
          ));
        await this.createChildTemplateFolders({
          project,
          templateNodes: templateNode.children,
          parentFolderId: folderId,
        });
      }),
    );
    this.assertTemplateFoldersCompleted(results);
  }
  private async createChildTemplateFolders(
    context: Omit<IProjectDriveTemplateFolders, 'transaction'>,
  ): Promise<void> {
    const { project, templateNodes, parentFolderId } = context;
    const results = await Promise.allSettled(
      templateNodes.map(async (templateNode): Promise<void> => {
        const folderId = await this.googleDriveService.ensureFolder(
          renderDriveFolderName(templateNode.name, project),
          parentFolderId,
        );
        await this.createChildTemplateFolders({
          project,
          templateNodes: templateNode.children,
          parentFolderId: folderId,
        });
      }),
    );
    this.assertTemplateFoldersCompleted(results);
  }
  private assertTemplateFoldersCompleted(
    results: PromiseSettledResult<void>[],
  ): void {
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failure) {
      throw failure.reason;
    }
  }

  private async resolveProjectFolder(
    projectId: string,
    folder: DriveFolderDto,
    excludedRoots: ReadonlySet<string> = new Set(),
  ): Promise<string> {
    this.assertDriveConfigured();

    const project = await this.projectService.getById(projectId);
    const projectFolderId = project.driveFolderId;

    if (!projectFolderId) {
      throw new ConflictException({
        code: PROJECT_DRIVE_ERROR_CODES.NOT_PROVISIONED,
        message: 'The project Drive folder has not been created yet',
      });
    }

    const folderId = folder.folderId ?? projectFolderId;
    const metadata = await this.requireLiveItem(folderId);
    if (metadata.mimeType !== GOOGLE_DRIVE.FOLDER_MIME_TYPE) {
      throw new BadRequestException('Select a folder inside this project');
    }

    const isWithinProject = await this.callDrive(() =>
      this.isWithinFolder(
        folderId,
        projectFolderId,
        MAX_FOLDER_DEPTH,
        excludedRoots,
      ),
    );

    if (!isWithinProject) {
      throw new BadRequestException(
        `Folder ${folderId} is not part of project ${projectId}`,
      );
    }

    return folderId;
  }

  private async isWithinFolder(
    folderId: string,
    ancestorId: string,
    depthLeft: number = MAX_FOLDER_DEPTH,
    excludedRoots: ReadonlySet<string> = new Set(),
  ): Promise<boolean> {
    if (folderId === ancestorId) {
      return true;
    }

    if (depthLeft === 0 || excludedRoots.has(folderId)) {
      return false;
    }

    const parentIds = await this.googleDriveService.findParentIds(folderId);

    if (!parentIds) {
      return false;
    }

    const parentResults = await Promise.all(
      parentIds.map((parentId) =>
        this.isWithinFolder(parentId, ancestorId, depthLeft - 1, excludedRoots),
      ),
    );

    return parentResults.some(Boolean);
  }

  private async countFolderFiles(
    folders: IDriveItem[],
  ): Promise<TFileCountByFolderId | null> {
    try {
      return await this.googleDriveService.countDescendantFiles(
        folders.map((folder) => folder.id),
        MAX_FOLDER_DEPTH,
      );
    } catch (error) {
      this.logger.error({
        error,
        message: 'Failed to resolve Drive folder contents; reporting unknown',
      });

      return null;
    }
  }

  private assertDriveConfigured(): void {
    if (!this.googleDriveService.isConfigured()) {
      throw new ServiceUnavailableException('Google Drive is not configured');
    }
  }

  private getProjectsRootFolderId(): string {
    const projectsRootFolderId =
      this.googleDriveService.getProjectsRootFolderId();

    if (!projectsRootFolderId) {
      throw new ServiceUnavailableException('Google Drive is not configured');
    }

    return projectsRootFolderId;
  }

  private async callDrive<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (error instanceof RangeError) {
        throw new PayloadTooLargeException(
          'Drive file exceeds the email attachment limit',
        );
      }

      this.logger.error({ error, message: 'Google Drive request failed' });

      if (
        getDriveConnectionFailure(error) ===
        DRIVE_CONNECTION_STATUS.AUTHENTICATION_FAILED
      ) {
        throw new ServiceUnavailableException({
          code: PROJECT_DRIVE_ERROR_CODES.AUTHENTICATION_FAILED,
          message: 'Google Drive authentication is unavailable',
        });
      }

      throw new BadGatewayException('Google Drive request failed', {
        cause: error,
      });
    }
  }
}
