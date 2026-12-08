import {
  Get,
  Post,
  Query,
  Controller,
  UploadedFile,
  StreamableFile,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { ApiTags, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { BUILDING_IMPORT } from './constants/building-import.constant';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { IBuildingImportResult } from './interfaces/building-import.interface';
import { ProjectBuildingImportService } from './project-building-import.service';

@ApiTags('project')
@ApiBearerAuth()
@Controller('project-import')
export class ProjectBuildingImportController {
  constructor(private readonly imports: ProjectBuildingImportService) {}

  @Get('template')
  @RequirePermissions(PERMISSIONS.PROJECTS_CREATE)
  async template(): Promise<StreamableFile> {
    return new StreamableFile(await this.imports.template(), {
      type: BUILDING_IMPORT.MIME_TYPE,
      disposition: `attachment; filename="${BUILDING_IMPORT.TEMPLATE_FILENAME}"`,
    });
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROJECTS_CREATE, PERMISSIONS.CUSTOMERS_CREATE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { files: 1, fileSize: BUILDING_IMPORT.MAX_FILE_BYTES, fields: 0 },
    }),
  )
  import(
    @UploadedFile() file: Express.Multer.File | null,
    @Query('dryRun') dryRun: string | undefined,
    @AuthenticatedUser() creator: IUser,
  ): Promise<IBuildingImportResult> {
    return this.imports.import(file ?? null, creator, dryRun !== 'false');
  }
}
