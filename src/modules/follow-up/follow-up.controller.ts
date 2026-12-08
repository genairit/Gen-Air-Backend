import { Get, Controller } from '@nestjs/common';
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

  @Get()
  @RequirePermissions(PERMISSIONS.QUOTATIONS_READ)
  mine(@AuthenticatedUser() user: IAuthorizedUser): Promise<IFollowUps> {
    return this.service.forUser(user.id);
  }
}
