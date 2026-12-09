import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { AppSettingService } from './app-setting.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { IAppSetting } from './interfaces/app-setting.interface';
import { Get, Put, Body, Param, Controller } from '@nestjs/common';
import { UpdateAppSettingDto } from './dto/update-app-setting.dto';
import { Authenticated } from '@Decorators/authenticated.decorator';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('app-setting')
@ApiBearerAuth()
@Controller('app-setting')
export class AppSettingController {
  constructor(private readonly appSettingService: AppSettingService) {}

  @Get()
  @Authenticated()
  getAll(): Promise<IAppSetting[]> {
    return this.appSettingService.getAll();
  }

  @Put(':key')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  save(
    @Param('key') key: string,
    @Body() dto: UpdateAppSettingDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IAppSetting> {
    return this.appSettingService.save(key, dto.value, user.id);
  }
}
