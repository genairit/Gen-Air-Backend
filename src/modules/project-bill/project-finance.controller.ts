import type {
  IFinanceMonth,
  IProjectFinanceRow,
} from './interfaces/project-finance.interface';

import { Get, Controller } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectFinanceService } from './project-finance.service';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
export class ProjectFinanceController {
  constructor(private readonly service: ProjectFinanceService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD, PERMISSIONS.PROJECTS_READ)
  list(): Promise<IProjectFinanceRow[]> {
    return this.service.list();
  }

  @Get('monthly')
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD, PERMISSIONS.PROJECTS_READ)
  monthly(): Promise<IFinanceMonth[]> {
    return this.service.monthly();
  }
}
