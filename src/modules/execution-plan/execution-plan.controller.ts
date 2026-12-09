import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ExecutionPlanService } from './execution-plan.service';
import { Get, Param, Controller, ParseUUIDPipe } from '@nestjs/common';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

/** Read-only since the unified plan (F1): submissions are created and reviewed as engineering drawings. */
@ApiTags('execution-plan')
@ApiBearerAuth()
@Controller('execution-plan')
export class ExecutionPlanController {
  constructor(private readonly service: ExecutionPlanService) {}

  @Get('template')
  @RequirePermissions(PERMISSIONS.EXECUTION_PLANS_SUBMIT)
  template(): ReturnType<ExecutionPlanService['latestTemplate']> {
    return this.service.latestTemplate();
  }

  @Get('pending')
  @RequirePermissions(PERMISSIONS.EXECUTION_PLANS_APPROVE)
  pending(
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<ExecutionPlanService['pending']> {
    return this.service.pending(actor);
  }

  @Get('quotation/:quotationId')
  @RequirePermissions(
    PERMISSIONS.EXECUTION_PLANS_READ,
    PERMISSIONS.QUOTATIONS_READ,
    PERMISSIONS.PROJECTS_READ,
  )
  forQuotation(
    @Param('quotationId', ParseUUIDPipe) quotationId: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<ExecutionPlanService['forQuotation']> {
    return this.service.forQuotation(quotationId, actor);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.EXECUTION_PLANS_READ)
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ): ReturnType<ExecutionPlanService['getById']> {
    return this.service.getById(id, actor);
  }
}
