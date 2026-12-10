import {
  Get,
  Post,
  Param,
  HttpCode,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import { FollowUpService } from './follow-up.service';
import type { IFollowUps } from './follow-up.interface';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('follow-ups')
@ApiBearerAuth()
@Controller('follow-ups')
export class FollowUpController {
  constructor(private readonly service: FollowUpService) {}

  @Post('drafts/:id/remind-later')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.QUOTATIONS_UPDATE)
  async remindLater(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    await this.service.remindLater(id, user.id);
  }

  @Post('plans/:id/remind-later')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.EXECUTION_PLANS_READ)
  async remindPlanLater(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<void> {
    await this.service.remindPlanLater(id, user.id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  mine(@AuthenticatedUser() user: IAuthorizedUser): Promise<IFollowUps> {
    return this.service.forUser(user.id);
  }
}
