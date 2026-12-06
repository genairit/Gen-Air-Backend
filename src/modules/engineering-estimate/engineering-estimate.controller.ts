import {
  Get,
  Body,
  Post,
  Param,
  Query,
  Patch,
  Header,
  HttpCode,
  Controller,
  UploadedFile,
  ParseUUIDPipe,
  StreamableFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';

import {
  EstimateSketchDto,
  EstimateVersionDto,
  EstimateLinkPlanDto,
  EstimateQuotationDto,
  EstimateUploadPlanDto,
  EstimatePreparationDto,
  ListEngineeringEstimatesDto,
  ReviewImportedEstimateRowDto,
  CreateEngineeringEstimateDto,
  UpdateEngineeringEstimateDto,
  PreviewEngineeringEstimateDto,
} from './dto/engineering-estimate.dto';

import {
  ESTIMATE_LIMITS,
  ESTIMATE_PLAN_MIME,
} from './constants/engineering-estimate.constant';

import { FileInterceptor } from '@nestjs/platform-express';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { EstimateExportService } from './estimate-export.service';
import { decodeUploadedFileName } from '@Utilities/upload.utility';
import type { ICursorPage } from '@Interfaces/cursor-page.interface';
import { EstimateApprovalService } from './estimate-approval.service';
import { EngineeringEstimateService } from './engineering-estimate.service';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { EstimateImportReaderService } from './estimate-import-reader.service';
import type { IEstimateView } from './interfaces/engineering-estimate.interface';
import type { IEstimateExport } from './interfaces/engineering-estimate.interface';
import { CatalogueQueryDto } from '@Modules/catalogue-item/dto/catalogue-query.dto';
import type { IEstimatePreview } from './interfaces/engineering-estimate.interface';
import type { IEstimateSummary } from './interfaces/engineering-estimate.interface';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';

const attachment = (
  content: Buffer,
  name: string,
  type: string,
): StreamableFile =>
  new StreamableFile(content, {
    type,
    disposition: `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  });

@Controller('engineering-estimates')
export class EngineeringEstimateController {
  constructor(
    private readonly estimates: EngineeringEstimateService,
    private readonly approval: EstimateApprovalService,
    private readonly exports: EstimateExportService,
    private readonly importReader: EstimateImportReaderService,
    private readonly catalogue: CatalogueItemService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.ENGINEERING_ESTIMATES_READ)
  list(
    @AuthenticatedUser() actor: IAuthorizedUser,
    @Query() query: ListEngineeringEstimatesDto,
  ): Promise<ICursorPage<IEstimateSummary>> {
    return this.estimates.list(actor, query);
  }

  @Post()
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  create(
    @Body() input: CreateEngineeringEstimateDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.estimates.create(input, actor);
  }

  @Post('import/:projectId/:requestId')
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
    PERMISSIONS.PROJECTS_READ,
  )
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: ESTIMATE_LIMITS.PLAN_BYTES, files: 1, fields: 0 },
    }),
  )
  importBill(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @UploadedFile() file: Express.Multer.File | null,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    if (!file?.buffer.length)
      throw new BadRequestException('יש לבחור קובץ להעלאה');
    const name = decodeUploadedFileName(file.originalname);
    return this.estimates.importBill(projectId, requestId, name, actor, () =>
      this.importReader.read(name, file.buffer),
    );
  }

  @Patch(':id/imported-rows/:rowId')
  @HttpCode(204)
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  reviewImportedRow(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('rowId', ParseUUIDPipe) rowId: string,
    @Body() input: ReviewImportedEstimateRowDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<void> {
    return this.estimates.reviewImportedRow({ id, actor }, rowId, input);
  }

  @Post('preview')
  @HttpCode(200)
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  preview(
    @Body() input: PreviewEngineeringEstimateDto,
  ): Promise<IEstimatePreview> {
    return this.estimates.preview(input);
  }

  @Get('import-catalogue')
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
    PERMISSIONS.PROJECTS_READ,
  )
  async importCatalogue(
    @Query() query: CatalogueQueryDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<{ id: string; sku: string; description: string }[]> {
    const items = await this.catalogue.search(query, actor.id);
    return items.map(({ id, sku, description }) => ({ id, sku, description }));
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.ENGINEERING_ESTIMATES_READ)
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.estimates.get({ id, actor });
  }

  @Patch(':id')
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateEngineeringEstimateDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.estimates.update({ id, actor }, input);
  }

  @Post(':id/preparation')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.ENGINEERING_ESTIMATES_READ)
  advancePreparation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: EstimatePreparationDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.estimates.advancePreparation({ id, actor }, input);
  }

  @Post(':id/plans')
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: ESTIMATE_LIMITS.PLAN_BYTES,
        files: 1,
        fields: 2,
        fieldSize: 32,
      },
    }),
  )
  uploadPlan(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | null,
    @Body() input: EstimateUploadPlanDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    if (!file) {
      throw new BadRequestException('יש לבחור תוכנית להעלאה');
    }

    return this.estimates.addPlan({
      id,
      actor,
      version: input.version,
      name: decodeUploadedFileName(file.originalname),
      marked: input.marked === 'true',
      content: file.buffer,
    });
  }

  @Post(':id/plans/link')
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  linkPlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: EstimateLinkPlanDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.estimates.linkPlan(
      { id, actor, version: input.version },
      input.fileId,
    );
  }

  @Get(':id/plans/:planId')
  @Header('X-Content-Type-Options', 'nosniff')
  @RequirePermissions(PERMISSIONS.ENGINEERING_ESTIMATES_READ)
  async downloadPlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<StreamableFile> {
    const plan = await this.estimates.downloadPlan({ id, actor }, planId);
    return attachment(plan.content, plan.name, plan.mimeType);
  }

  @Post(':id/sketch')
  @HttpCode(200)
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  async sketch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: EstimateSketchDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<StreamableFile> {
    const pdf = await this.approval.sketch({ id, actor }, input);
    return attachment(pdf, 'סקיצת כתב כמויות.pdf', ESTIMATE_PLAN_MIME.PDF);
  }

  @Get(':id/sketch')
  @RequirePermissions(PERMISSIONS.ENGINEERING_ESTIMATES_READ)
  async currentSketch(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<StreamableFile> {
    const pdf = await this.approval.currentSketch({ id, actor });
    return attachment(pdf, 'סקיצת כתב כמויות.pdf', ESTIMATE_PLAN_MIME.PDF);
  }

  @Post(':id/export')
  @HttpCode(200)
  @RequirePermissions(
    PERMISSIONS.DRIVE_UPLOAD,
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  exportToDrive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: EstimateVersionDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateExport> {
    return this.exports.exportToDrive({ id, actor }, input.version);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_APPROVE,
  )
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: EstimateVersionDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<IEstimateView> {
    return this.approval.approve({ id, actor }, input.version);
  }

  @Post(':id/quotation')
  @RequirePermissions(
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  quotation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: EstimateQuotationDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<{ quotationId: string }> {
    return this.approval.createQuotation({ id, actor }, input);
  }

  @Get(':id/proposal')
  @RequirePermissions(PERMISSIONS.ENGINEERING_ESTIMATES_READ)
  async proposal(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<StreamableFile> {
    const pdf = await this.approval.proposal({ id, actor });
    return attachment(pdf, 'הצעת מחיר מכתב כמויות.pdf', ESTIMATE_PLAN_MIME.PDF);
  }
}
