import {
  Get,
  Put,
  Body,
  Post,
  Param,
  Delete,
  Header,
  Controller,
  ParseUUIDPipe,
  StreamableFile,
} from '@nestjs/common';

import {
  PlanChecksDto,
  SubmitDrawingDto,
  DrawingDecisionDto,
} from './engineering-drawing.dto';

import { PERMISSIONS as P } from '@Constants/authorization.constant';
import { EngineeringDrawingService } from './engineering-drawing.service';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

const READ = [P.PROJECTS_READ, P.DRIVE_READ, P.EXECUTION_PLANS_READ] as const;
@Controller('engineering-drawings')
export class EngineeringDrawingListController {
  constructor(private readonly drawings: EngineeringDrawingService) {}
  @Get()
  @RequirePermissions(...READ)
  listLatest() {
    return this.drawings.listLatestPerProject();
  }
}

@Controller('engineering-drawings/:projectId')
export class EngineeringDrawingController {
  constructor(private readonly drawings: EngineeringDrawingService) {}
  @Get()
  @RequirePermissions(...READ)
  list(@Param('projectId', ParseUUIDPipe) projectId: string) {
    return this.drawings.list(projectId);
  }

  @Get(':id/pdf')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions(...READ)
  async pdf(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return new StreamableFile(await this.drawings.pdf(projectId, id), {
      type: 'application/pdf',
      disposition: 'inline',
    });
  }

  @Post('start')
  @RequirePermissions(...READ, P.EXECUTION_PLANS_SUBMIT)
  start(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.drawings.start(projectId, actor);
  }

  @Post()
  @RequirePermissions(...READ, P.EXECUTION_PLANS_SUBMIT)
  submit(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: SubmitDrawingDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.drawings.submit(projectId, input, actor);
  }

  @Post(':id/decision')
  @RequirePermissions(...READ)
  decide(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DrawingDecisionDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.drawings.decide(projectId, id, input, actor);
  }

  /** Pulls the newest plan files from the project's Drive folders into the plan (or reports drift). */
  @Post(':id/sync')
  @RequirePermissions(...READ)
  sync(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.drawings.syncFiles(projectId, id, actor);
  }

  @Put(':id/checks')
  @RequirePermissions(...READ, P.EXECUTION_PLANS_SUBMIT)
  saveChecks(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: PlanChecksDto,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.drawings.saveChecks(projectId, id, input.checks, actor);
  }

  @Post(':id/drift-ack')
  @RequirePermissions(...READ, P.EXECUTION_PLANS_APPROVE)
  acknowledgeDrift(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    return this.drawings.acknowledgeDrift(projectId, id, actor);
  }

  @Delete(':id')
  @RequirePermissions(...READ, P.EXECUTION_PLANS_SUBMIT)
  async cancel(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() actor: IAuthorizedUser,
  ) {
    await this.drawings.cancel(projectId, id, actor);
  }
}
