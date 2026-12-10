import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { Get, Put, Body, Param, Controller } from '@nestjs/common';
import { Authenticated } from '@Decorators/authenticated.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { EngineeringReferenceService } from './engineering-reference.service';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { UpdateEngineeringReferenceDto } from './dto/update-engineering-reference.dto';

@ApiTags('engineering-reference')
@ApiBearerAuth()
@Controller('engineering-reference')
export class EngineeringReferenceController {
  constructor(private readonly service: EngineeringReferenceService) {}

  @Get()
  @Authenticated()
  list(): ReturnType<EngineeringReferenceService['list']> {
    return this.service.list();
  }

  @Put(':key')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  save(
    @Param('key') key: string,
    @Body() dto: UpdateEngineeringReferenceDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): ReturnType<EngineeringReferenceService['save']> {
    return this.service.save(key, dto.data, user.id);
  }
}
