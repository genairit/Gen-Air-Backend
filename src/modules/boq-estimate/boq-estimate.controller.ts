import {
  Get,
  Put,
  Post,
  Body,
  Param,
  Delete,
  HttpCode,
  Controller,
  ParseUUIDPipe,
  StreamableFile,
} from '@nestjs/common';

import {
  SaveBoqParamsDto,
  SaveBoqPricesDto,
  SaveBoqEstimateDto,
  SaveBoqSmokeItemsDto,
} from './dto/boq-estimate.dto';

import type {
  IBoqQuestion,
  IBoqEstimate,
  IBoqEstimateResult,
  IBoqEstimateListItem,
} from './boq-estimate.interface';

import {
  type TBoqDriveSave,
  BoqEstimateDriveService,
} from './boq-estimate-drive.service';

import {
  type IBoqQuotationResult,
  BoqEstimateQuotationService,
} from './boq-estimate-quotation.service';

import {
  type IArchitectFiles,
  BoqEstimateArchitectService,
} from './boq-estimate-architect.service';

import { BOQ_XLSX_MIME } from './boq-estimate.constant';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { BoqEstimateTaskService } from './boq-estimate-task.service';
import { BoqEstimateExportService } from './boq-estimate-export.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { BoqEstimateService, type IBoqSettings } from './boq-estimate.service';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('boq-estimate')
@ApiBearerAuth()
@Controller()
export class BoqEstimateController {
  constructor(
    private readonly service: BoqEstimateService,
    private readonly exporter: BoqEstimateExportService,
    private readonly quotationProducer: BoqEstimateQuotationService,
    private readonly driveSaver: BoqEstimateDriveService,
    private readonly taskOpener: BoqEstimateTaskService,
    private readonly architect: BoqEstimateArchitectService,
  ) {}

  @Get('boq-estimate/settings')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  settings(): Promise<IBoqSettings> {
    return this.service.settings();
  }

  @Put('boq-estimate/settings/prices')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  savePrices(
    @Body() input: SaveBoqPricesDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IBoqSettings> {
    return this.service.savePrices(input, user);
  }

  @Put('boq-estimate/settings/smoke-items')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  saveSmokeItems(
    @Body() input: SaveBoqSmokeItemsDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IBoqSettings> {
    return this.service.saveSmokeItems(input, user);
  }

  @Put('boq-estimate/settings/params')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  saveParams(
    @Body() input: SaveBoqParamsDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IBoqSettings> {
    return this.service.saveParams(input, user);
  }

  /** Standing rules: answered questions marked permanent in any estimate. */
  @Get('boq-estimate/rules')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  rules(): Promise<IBoqQuestion[]> {
    return this.service.rules();
  }

  @Post('boq-estimate/preview')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  preview(@Body() input: SaveBoqEstimateDto): Promise<IBoqEstimateResult> {
    return this.service.preview(input);
  }

  @Get('boq-estimates')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  listAll(): Promise<IBoqEstimateListItem[]> {
    return this.service.listAll();
  }

  @Get('project/:projectId/boq-estimates')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<IBoqEstimate[]> {
    return this.service.list(projectId);
  }

  @Post('project/:projectId/boq-estimates')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: SaveBoqEstimateDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IBoqEstimate> {
    return this.createWithTask(projectId, input, user);
  }

  private async createWithTask(
    projectId: string,
    input: SaveBoqEstimateDto,
    user: IAuthorizedUser,
  ): Promise<IBoqEstimate> {
    const created = await this.service.create(projectId, input, user);
    await this.taskOpener.open(projectId, input.name, user);

    return created;
  }

  @Get('boq-estimates/:id')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<IBoqEstimate> {
    return this.service.get(id);
  }

  @Put('boq-estimates/:id')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SaveBoqEstimateDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IBoqEstimate> {
    return this.service.update(id, input, user);
  }

  @Get('boq-estimates/:id/architect-files')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ, PERMISSIONS.DRIVE_READ)
  architectFiles(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<IArchitectFiles> {
    return this.architect.files(id);
  }

  @Delete('boq-estimates/:id')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_MANAGE)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    return this.service.remove(id, user);
  }

  @Post('boq-estimates/:id/quotation')
  @RequirePermissions(
    PERMISSIONS.PROJECT_BOQ_MANAGE,
    PERMISSIONS.QUOTATIONS_CREATE,
  )
  async produceQuotation(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IBoqQuotationResult & { drive: TBoqDriveSave }> {
    const result = await this.quotationProducer.produce(id, user);

    return {
      ...result,
      drive: await this.driveSaver.save(id, result.quotationId),
    };
  }

  @Get('boq-estimates/:id/export')
  @RequirePermissions(PERMISSIONS.PROJECT_BOQ_READ)
  async export(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const { buffer, filename } = await this.exporter.export(id);

    return new StreamableFile(buffer, {
      type: BOQ_XLSX_MIME,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
  }
}
