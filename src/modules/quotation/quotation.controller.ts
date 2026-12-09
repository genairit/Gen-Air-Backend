import {
  Get,
  Put,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Header,
  HttpCode,
  HttpStatus,
  Controller,
  ParseIntPipe,
  ParseEnumPipe,
  ParseUUIDPipe,
  StreamableFile,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import {
  SaveQuotationDto,
  CreateQuotationDto,
  CancelQuotationDto,
  RejectQuotationDto,
  QuotationVersionDto,
  UpdateSalesAgentDto,
  QuotationTransitionDto,
  AcknowledgeWarningsDto,
  QuotationCancellationDto,
} from './dto/save-quotation.dto';

import {
  QuotationExportService,
  type TQuotationExportFormat,
} from './quotation-export.service';

import {
  RecordCustomerDeliveryDto,
  SendCustomerQuotationCopyDto,
  CustomerQuotationFollowUpDto,
  VerifyQuotationNondeliveryDto,
} from './dto/quotation-customer-delivery.dto';

import { Query } from '@nestjs/common';
import { OpenOrderDto } from './dto/open-order.dto';
import { QuotationService } from './quotation.service';
import { GetQuotationsDto } from './dto/get-quotations.dto';
import { hasPermission } from '@Utilities/permission.utility';
import { CloneQuotationDto } from './dto/clone-quotation.dto';
import { QuotationPdfService } from './quotation-pdf.service';
import { DeleteQuotationDto } from './dto/delete-quotation.dto';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { SetApartmentLinksDto } from './dto/set-apartment-links.dto';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { GetQuotationCountsDto } from './dto/get-quotation-counts.dto';
import { ArchitectQuotationService } from './architect-quotation.service';
import { GetProjectQuotationsDto } from './dto/get-project-quotations.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { canProcessArchitectUpload } from './constants/architect-quotation.constant';
import { RetryQuotationPublicationDto } from './dto/retry-quotation-publication.dto';
import { RecommendedCloneQuotationDto } from './dto/recommended-clone-quotation.dto';
import { QuotationCustomerDeliveryService } from './quotation-customer-delivery.service';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';
import { commercialCostingWorkbook } from './commercial-pricing/commercial-costing-workbook';
import { CommercialIntakeRepository } from './commercial-pricing/commercial-intake.repository';
import { ExpectedCommercialSheetsDto } from './commercial-pricing/expected-commercial-sheets.dto';
import { ACTIVITY_EVENT_TEXT } from '@Modules/activity-log/constants/activity-event-text.constant';

@Controller('quotation')
export class QuotationController {
  constructor(
    private readonly service: QuotationService,
    private readonly pdf: QuotationPdfService,
    private readonly delivery: QuotationCustomerDeliveryService,
    private readonly architectAnalysis: ArchitectAnalysisRepository,
    private readonly architectQuotation: ArchitectQuotationService,
    private readonly commercialIntakes: CommercialIntakeRepository,
    private readonly exports: QuotationExportService,
    private readonly activity: ActivityLogService,
  ) {}
  @Get()
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  list(
    @Query()
    query: GetQuotationsDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<QuotationService['list']> {
    return this.service.list(query, actor.id);
  }
  @Get('status-counts')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  statusCounts(
    @Query() query: GetQuotationCountsDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<QuotationService['statusCounts']> {
    return this.service.statusCounts(query, actor.id);
  }
  @Get('unseen-orders')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  unseenOrders(): ReturnType<QuotationService['unseenOrders']> {
    return this.service.unseenOrders();
  }
  @Post(':id/billing-seen')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  async billingSeen(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    await this.service.markBillingSeen(id, user.id);
  }
  @Get('project/:projectId')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ, PERMISSIONS.PROJECTS_READ)
  listByProject(
    @Param('projectId', ParseUUIDPipe)
    projectId: string,
    @Query()
    query: GetProjectQuotationsDto,
  ): ReturnType<QuotationService['listByProject']> {
    return this.service.listByProject(projectId, query);
  }
  @Get('project/:projectId/architect-analysis')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  async architectAnalysisStatus(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    const canReadEstimate = hasPermission(
      actor,
      PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    );
    const canReadQuote = hasPermission(actor, PERMISSIONS.QUOTATIONS_READ);
    if (!canReadEstimate && !canReadQuote) throw new ForbiddenException();
    const [status, intake] = await Promise.all([
      this.architectAnalysis.status(projectId, undefined, {
        id: actor.id,
        canReadEstimate,
        canReadQuote,
        canReview: hasPermission(
          actor,
          PERMISSIONS.ENGINEERING_ESTIMATES_APPROVE,
        ),
      }),
      this.commercialIntakes.get(projectId),
    ]);
    if (!intake) return status;
    return {
      ...(status ?? {
        state: 'waiting_for_files',
        questions: [],
        quotationId: null,
      }),
      expectedSheets: intake.expectedSheets,
    };
  }

  @Put('project/:projectId/architect-analysis/expected-sheets')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.PROJECTS_UPDATE,
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  async updateExpectedSheets(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: ExpectedCommercialSheetsDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<void> {
    await this.architectQuotation.changeCommercialSheets(
      projectId,
      input.sheets,
      actor.id,
    );
  }

  @Get('project/:projectId/architect-analysis/commercial-costing')
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_READ,
    PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE,
  )
  async downloadCommercialCosting(
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<StreamableFile> {
    const evidence = await this.architectAnalysis.commercialCosting(projectId);
    if (!evidence) throw new NotFoundException('אין גיליון תמחור זמין לתיק');
    return new StreamableFile(await commercialCostingWorkbook(evidence), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="commercial-costing.xlsx"',
    });
  }

  @Post('project/:projectId/architect-analysis/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.DRIVE_UPLOAD)
  async retryArchitectAnalysis(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): Promise<void> {
    if (!canProcessArchitectUpload(actor)) throw new ForbiddenException();
    await this.architectQuotation.retry(projectId, actor);
  }

  @Get(':id/apartment-options')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ, PERMISSIONS.PROJECTS_READ)
  apartmentOptions(
    @Param('id', ParseUUIDPipe)
    id: string,
  ): ReturnType<QuotationService['apartmentOptions']> {
    return this.service.apartmentOptions(id);
  }
  @Put(':id/apartment-links')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE, PERMISSIONS.PROJECTS_READ)
  setApartmentLinks(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    input: SetApartmentLinksDto,
  ): ReturnType<QuotationService['setApartmentLinks']> {
    return this.service.setApartmentLinks(id, input);
  }
  @Get('sales-agents')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ, PERMISSIONS.EMPLOYEES_READ)
  salesAgents(): ReturnType<QuotationService['salesAgents']> {
    return this.service.salesAgents();
  }
  @Get(':id/log')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  log(
    @Param('id', ParseUUIDPipe) id: string,
  ): ReturnType<QuotationService['lifecycleLog']> {
    return this.service.lifecycleLog(id);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  get(
    @Param('id', ParseUUIDPipe)
    id: string,
    @AuthenticatedUser()
    user: IAuthorizedUser,
  ): ReturnType<QuotationService['getForActor']> {
    return this.service.getForActor(id, user);
  }
  @Get(':id/export/:format')
  @Header('Access-Control-Expose-Headers', 'Content-Disposition')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_EXPORT,
  )
  async exportSheet(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('format', new ParseEnumPipe(['xlsx', 'tsv']))
    format: TQuotationExportFormat,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<StreamableFile> {
    const file = await this.exports.export(id, format, user);
    return new StreamableFile(file.buffer, {
      type: file.mime,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }
  @Get(':id/document-preview')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  preview(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<QuotationPdfService['preview']> {
    return this.pdf.preview(id, actor);
  }
  @Get(':id/customer-deliveries')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  deliveries(@Param('id', ParseUUIDPipe) id: string) {
    return this.delivery.history(id);
  }

  @Get(':id/customer-delivery-attempts')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  outstandingDeliveries(@Param('id', ParseUUIDPipe) id: string) {
    return this.delivery.outstanding(id);
  }

  @Post(':id/customer-deliveries')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_UPDATE,
  )
  recordDelivery(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecordCustomerDeliveryDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.delivery.record(
      id,
      input.version,
      input.recipient.trim(),
      actor.id,
    );
  }

  @Get(':id/customer-deliveries/:version/pdf')
  @Header('Access-Control-Expose-Headers', 'Content-Disposition')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_EXPORT,
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.DRIVE_READ,
  )
  async publishedCustomerPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('version', ParseIntPipe) version: number,
  ): Promise<StreamableFile> {
    const { pdf, filename } = await this.delivery.download(id, version);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
  }

  @Post(':id/customer-deliveries/send')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_UPDATE,
    PERMISSIONS.QUOTATIONS_EXPORT,
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.DRIVE_READ,
  )
  sendToCustomer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SendCustomerQuotationCopyDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.delivery.send(
      id,
      input.version,
      input.recipients ?? input.recipient ?? '',
      actor,
      input.cc ?? [],
    );
  }

  @Get(':id/customer-deliveries/recipients')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_UPDATE,
    PERMISSIONS.QUOTATIONS_EXPORT,
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.DRIVE_READ,
  )
  customerDeliveryRecipients(@Param('id', ParseUUIDPipe) id: string) {
    return this.delivery.recipients(id);
  }

  @Post(':id/verify-nondelivery')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_UPDATE,
  )
  verifyNondelivery(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: VerifyQuotationNondeliveryDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.delivery.verifyNondelivery(
      id,
      input.version,
      input.requestId,
      actor.id,
    );
  }
  @Post(':id/archive')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async archive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.service.setArchived(id, true);
  }

  @Post(':id/unarchive')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async unarchive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.service.setArchived(id, false);
  }

  @Patch(':id/customer-follow-up')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_UPDATE,
  )
  rescheduleCustomerFollowUp(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CustomerQuotationFollowUpDto,
  ) {
    return this.delivery.reschedule(id, input.version, input.followUpDate);
  }

  @Post(':id/customer-acceptance')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_UPDATE,
  )
  acceptDelivery(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: QuotationVersionDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.delivery.accept(id, input.version, actor.id);
  }

  @Get(':id/publication')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  publication(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<QuotationService['publicationSummary']> {
    return this.service.publicationSummary(id, actor);
  }
  @Post(':id/publication/retry')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  retryPublication(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RetryQuotationPublicationDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<QuotationService['retryPublication']> {
    return this.service.retryPublication(id, input, actor);
  }
  @Post(':id/pdf')
  @Header('Access-Control-Expose-Headers', 'Content-Disposition')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSIONS.QUOTATIONS_EXPORT, PERMISSIONS.PROJECTS_READ)
  async exportPdf(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const { filename, pdf } = await this.pdf.export(id);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
  }
  @Post()
  @RequirePermissions(PERMISSIONS.QUOTATIONS_CREATE)
  async create(
    @Body()
    input: CreateQuotationDto,
    @AuthenticatedUser()
    user: IAuthorizedUser,
  ): ReturnType<QuotationService['create']> {
    const quotation = await this.service.create(input, user);
    await this.activity.recordEvent(
      ActivityEntityType.QUOTATION,
      quotation.id,
      ACTIVITY_EVENT_TEXT.QUOTATION_CREATED,
      user.id,
    );
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Post(':id/clone-recommended')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_CREATE,
    PERMISSIONS.PROJECTS_READ,
  )
  cloneRecommended(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RecommendedCloneQuotationDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['cloneRecommended']> {
    return this.service.cloneRecommended(id, input, user);
  }
  @Post(':id/clone')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.QUOTATIONS_CREATE,
    PERMISSIONS.PROJECTS_READ,
  )
  async clone(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CloneQuotationDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['clone']> {
    const quotation = await this.service.clone(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Put(':id')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async save(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    input: SaveQuotationDto,
    @AuthenticatedUser()
    user: IAuthorizedUser,
  ): ReturnType<QuotationService['save']> {
    const quotation = await this.service.save(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Post(':id/open-order')
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_UPDATE,
    PERMISSIONS.QUOTATIONS_CREATE,
  )
  async openOrder(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: OpenOrderDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['openOrder']> {
    const order = await this.service.openOrder(id, input, user);
    return this.service.projectDetailsForActor(order, user);
  }
  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelQuotationDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['cancel']> {
    const quotation = await this.service.cancel(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Post(':id/restore')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async restore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: QuotationCancellationDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['restore']> {
    const quotation = await this.service.restore(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Patch(':id/sales-agent')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async updateSalesAgent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateSalesAgentDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['updateSalesAgent']> {
    const quotation = await this.service.updateSalesAgent(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.QUOTATIONS_DELETE)
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DeleteQuotationDto,
    @AuthenticatedUser() user: IUser,
  ): Promise<void> {
    return this.service.delete(id, input, user.id);
  }
  @Post(':id/submit')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: QuotationVersionDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    const quotation = await this.service.submitForReview(id, input, actor);
    return this.service.projectDetailsForActor(quotation, actor);
  }
  @Post(':id/review')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_APPROVE)
  async transition(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    input: QuotationTransitionDto,
    @AuthenticatedUser()
    user: IAuthorizedUser,
  ): ReturnType<QuotationService['transition']> {
    const quotation = await this.service.transition(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Post(':id/reject')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_APPROVE)
  async reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RejectQuotationDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['reject']> {
    const quotation = await this.service.reject(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Post(':id/resubmit')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async resubmit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: QuotationVersionDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<QuotationService['resubmit']> {
    const quotation = await this.service.resubmit(id, input, user);
    return this.service.projectDetailsForActor(quotation, user);
  }
  @Post(':id/warnings')
  @RequirePermissions(PERMISSIONS.QUOTATIONS_APPROVE)
  async acknowledge(
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    input: AcknowledgeWarningsDto,
    @AuthenticatedUser()
    user: IAuthorizedUser,
  ): ReturnType<QuotationService['acknowledge']> {
    const quotation = await this.service.acknowledge(id, input, user.id);
    return this.service.projectDetailsForActor(quotation, user);
  }
}
