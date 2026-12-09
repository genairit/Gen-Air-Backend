import {
  Get,
  Body,
  Post,
  Patch,
  Param,
  Query,
  Delete,
  HttpCode,
  HttpStatus,
  Controller,
  UploadedFiles,
  ParseUUIDPipe,
  UseInterceptors,
  ConflictException,
} from '@nestjs/common';

import {
  type IDriveNameCheck,
  type IDriveLinkProposal,
  ProjectDriveCheckService,
} from './project-drive-check.service';

import {
  UPLOAD_LIMITS,
  UPLOAD_OPTIONS,
} from './constants/project-drive.constant';

import {
  IPurchasingFolders,
  IProjectDriveContents,
  IApartmentFolderDocuments,
} from './interfaces/project-drive.interface';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { DriveFolderDto } from './dto/drive-folder.dto';
import { FilesInterceptor } from '@nestjs/platform-express';
import { BulkDriveLinkDto } from './dto/bulk-drive-link.dto';
import { ProjectDriveService } from './project-drive.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { DriveFileParamsDto } from './dto/drive-file-params.dto';
import { DOMAIN_EVENTS } from '@Constants/domain-events.constant';
import { assertPermissions } from '@Utilities/permission.utility';
import { Authenticated } from '@Decorators/authenticated.decorator';
import type { IDriveItem } from '@Interfaces/google-drive.interface';
import { ApartmentDocumentsDto } from './dto/apartment-documents.dto';
import { ApiTags, ApiConsumes, ApiBearerAuth } from '@nestjs/swagger';
import { DRIVE_UPLOAD_POLICY } from '@Constants/drive-upload.constant';
import { ArchitectDraftRetryDto } from './dto/architect-draft-retry.dto';
import { ISharedDocument } from './interfaces/shared-document.interface';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { ApartmentFolderRepairDto } from './dto/apartment-folder-repair.dto';
import type { IProject } from '@Modules/project/interfaces/project.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { SharedDocumentSelectionDto } from './dto/shared-document-selection.dto';
import type { IArchitectGenerationRequested } from '@Interfaces/domain-event.interface';
import { IApartmentFolderRepair } from './interfaces/apartment-folder-repair.interface';
import { UploadCleanupInterceptor } from '../../interceptors/upload-cleanup.interceptor';
import { PreviewDriveFolderDto } from '@Modules/project-drive-link/dto/preview-drive-folder.dto';
import { IDriveConnectionResult } from '@Providers/google-drive/interfaces/drive-connection.interface';
import { IExistingDriveFolder } from '@Modules/project-drive-link/interfaces/drive-folder-link.interface';

@ApiTags('project-drive')
@ApiBearerAuth()
@Controller('project-drive')
export class ProjectDriveController {
  constructor(
    private readonly projectDriveService: ProjectDriveService,
    private readonly checks: ProjectDriveCheckService,
    private readonly events: EventEmitter2,
  ) {}

  @Post('existing-folder/preview')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  previewExistingFolder(
    @Body() input: PreviewDriveFolderDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IExistingDriveFolder> {
    const permission = input.buildingId
      ? PERMISSIONS.APARTMENTS_CREATE
      : PERMISSIONS.PROJECTS_CREATE;
    assertPermissions(actor, permission);
    return this.projectDriveService.previewExistingFolder(input);
  }

  @Get('link-candidates')
  @RequirePermissions(PERMISSIONS.DRIVE_READ, PERMISSIONS.PROJECTS_UPDATE)
  getLinkCandidates(): Promise<IDriveLinkProposal> {
    return this.checks.linkProposal();
  }

  @Post('link-candidates')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.DRIVE_READ, PERMISSIONS.PROJECTS_UPDATE)
  linkExistingFolders(
    @Body() { links }: BulkDriveLinkDto,
  ): Promise<{ linked: number; failed: string[] }> {
    return this.checks.link(links);
  }

  @Get(':projectId/name-check')
  @RequirePermissions(PERMISSIONS.DRIVE_READ)
  nameCheck(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IDriveNameCheck> {
    return this.checks.nameCheck(projectId);
  }

  @Post(':projectId/complete-template')
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  completeTemplate(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IProject> {
    return this.projectDriveService.completeTemplate(projectId);
  }

  @Get('upload-policy')
  @RequirePermissions(PERMISSIONS.DRIVE_READ)
  getUploadPolicy() {
    return DRIVE_UPLOAD_POLICY;
  }

  @Get('connection')
  @RequirePermissions(PERMISSIONS.DRIVE_CONNECTION_CHECK)
  checkConnection(): Promise<IDriveConnectionResult> {
    return this.projectDriveService.checkConnection();
  }

  @Get('purchasing')
  @RequirePermissions(PERMISSIONS.DRIVE_READ, PERMISSIONS.PROJECTS_READ)
  getPurchasingFolders(): Promise<IPurchasingFolders[]> {
    return this.projectDriveService.listPurchasingFolders();
  }

  @Get(':buildingId/apartment-documents')
  @RequirePermissions(PERMISSIONS.DRIVE_READ, PERMISSIONS.PROJECTS_READ)
  getApartmentDocuments(
    @Param('buildingId', ParseUUIDPipe) buildingId: string,
    @Query() { ids }: ApartmentDocumentsDto,
  ): Promise<IApartmentFolderDocuments[]> {
    return this.projectDriveService.listApartmentDocuments(buildingId, ids);
  }

  @Get(':projectId/contents')
  @RequirePermissions(PERMISSIONS.DRIVE_READ)
  getContents(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() folder: DriveFolderDto,
  ): Promise<IProjectDriveContents> {
    return this.projectDriveService.getContents(projectId, folder);
  }

  @Get(':projectId/shared-document')
  @RequirePermissions(PERMISSIONS.DRIVE_READ)
  getSharedDocument(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ISharedDocument> {
    return this.projectDriveService.getSharedDocument(projectId);
  }

  @Patch(':projectId/shared-document')
  @RequirePermissions(PERMISSIONS.DRIVE_MOVE)
  selectSharedDocument(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() selection: SharedDocumentSelectionDto,
  ): Promise<ISharedDocument> {
    return this.projectDriveService.selectSharedDocument(
      projectId,
      selection.fileId,
    );
  }

  @Post(':projectId/files')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FilesInterceptor(
      UPLOAD_LIMITS.FIELD_NAME,
      UPLOAD_LIMITS.MAX_FILES,
      UPLOAD_OPTIONS,
    ),
    UploadCleanupInterceptor,
  )
  @RequirePermissions(PERMISSIONS.DRIVE_UPLOAD)
  async upload(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() folder: DriveFolderDto,
    @UploadedFiles() files: Express.Multer.File[],
  ): Promise<IDriveItem[]> {
    return this.projectDriveService.upload(projectId, folder, files ?? []);
  }

  @Post(':projectId/architect-draft/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.DRIVE_READ, PERMISSIONS.DRIVE_UPLOAD)
  async retryArchitectDraft(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: ArchitectDraftRetryDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<void> {
    const event: IArchitectGenerationRequested = {
      projectId,
      folderId: input.folderId,
      actor,
      fileIds: input.fileIds,
    };
    const results: unknown[] = await this.events.emitAsync(
      DOMAIN_EVENTS.ARCHITECT_GENERATION_REQUESTED,
      event,
    );
    if (!results.includes(true)) {
      throw new ConflictException(
        'הקבצים כבר אינם מתאימים ליצירת הצעה אוטומטית בתיק זה',
      );
    }
  }

  @Patch(':projectId/files/:fileId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.DRIVE_MOVE)
  moveFile(
    @Param() params: DriveFileParamsDto,
    @Body() folder: DriveFolderDto,
  ): Promise<void> {
    return this.projectDriveService.moveFile(
      params.projectId,
      params.fileId,
      folder,
    );
  }

  @Delete(':projectId/files/:fileId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.DRIVE_DELETE)
  trashFile(@Param() params: DriveFileParamsDto): Promise<void> {
    return this.projectDriveService.trashFile(params.projectId, params.fileId);
  }

  @Post(':projectId/provision')
  @RequirePermissions(PERMISSIONS.DRIVE_PROVISION)
  provision(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IProject> {
    return this.projectDriveService.provision(projectId);
  }

  @Get(':projectId/apartment-folder-repair')
  @RequirePermissions(PERMISSIONS.DRIVE_PROVISION)
  getApartmentFolderRepair(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IApartmentFolderRepair> {
    return this.projectDriveService.getApartmentFolderRepair(projectId);
  }

  @Post(':projectId/apartment-folder-repair')
  @RequirePermissions(PERMISSIONS.DRIVE_PROVISION)
  repairApartmentFolder(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() repair: ApartmentFolderRepairDto,
  ): Promise<IProject> {
    return this.projectDriveService.repairApartmentFolder(projectId, repair);
  }
}
