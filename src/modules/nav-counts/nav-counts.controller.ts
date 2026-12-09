import { Get, Controller } from '@nestjs/common';
import { INavCounts } from './nav-counts.interface';
import { NavCountsService } from './nav-counts.service';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Authenticated } from '@Decorators/authenticated.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';

@ApiTags('nav-counts')
@ApiBearerAuth()
@Controller('nav-counts')
export class NavCountsController {
  constructor(private readonly navCountsService: NavCountsService) {}

  @Get()
  @Authenticated()
  getCounts(@AuthenticatedUser() user: IAuthorizedUser): Promise<INavCounts> {
    return this.navCountsService.getCounts(user);
  }
}
