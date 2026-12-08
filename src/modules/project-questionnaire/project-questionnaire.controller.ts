import {
  Get,
  Put,
  Body,
  Param,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { ProjectQuestionnaireService } from './project-questionnaire.service';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { SaveProjectQuestionnaireDto } from './dto/save-project-questionnaire.dto';
import type { IProjectQuestionnaireResponse } from './project-questionnaire.interface';

@ApiTags('project-questionnaire')
@ApiBearerAuth()
@Controller('project/:id/questionnaire')
export class ProjectQuestionnaireController {
  constructor(private readonly service: ProjectQuestionnaireService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  get(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<IProjectQuestionnaireResponse> {
    return this.service.get(id);
  }

  @Put()
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  save(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SaveProjectQuestionnaireDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IProjectQuestionnaireResponse> {
    return this.service.save(id, input, user.id);
  }
}
