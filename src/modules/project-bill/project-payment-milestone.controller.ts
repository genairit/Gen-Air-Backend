import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { Put, Body, Param, Controller, ParseUUIDPipe } from '@nestjs/common';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ReplaceProjectMilestonesDto } from './dto/replace-project-milestones.dto';
import { ProjectPaymentMilestoneService } from './project-payment-milestone.service';
import { ProjectPaymentMilestone } from './entities/project-payment-milestone.entity';

@ApiTags('project-payment-milestone')
@ApiBearerAuth()
@Controller('project/:projectId/milestones')
export class ProjectPaymentMilestoneController {
  constructor(private readonly service: ProjectPaymentMilestoneService) {}

  @Put()
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  replace(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: ReplaceProjectMilestonesDto,
  ): Promise<ProjectPaymentMilestone[]> {
    return this.service.replace(projectId, input);
  }
}
