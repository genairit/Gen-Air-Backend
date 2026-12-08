import {
  Get,
  Put,
  Body,
  Param,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  IUserProfile,
  IFlaggedPerson,
} from './interfaces/user-profile.interface';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { UserProfileService } from './user-profile.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { SaveUserProfileDto } from './dto/save-user-profile.dto';
import { Authenticated } from '@Decorators/authenticated.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('user-profile')
@ApiBearerAuth()
@Controller('user-profile')
export class UserProfileController {
  constructor(private readonly userProfileService: UserProfileService) {}

  @Get()
  @Authenticated()
  getAll(): Promise<IUserProfile[]> {
    return this.userProfileService.getAll();
  }

  @Get('flagged')
  @Authenticated()
  getFlaggedPeople(): Promise<IFlaggedPerson[]> {
    return this.userProfileService.getFlaggedPeople();
  }

  @Put(':userId')
  @RequirePermissions(PERMISSIONS.EMPLOYEES_UPDATE)
  save(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: SaveUserProfileDto,
  ): Promise<IUserProfile> {
    return this.userProfileService.save(userId, dto);
  }
}
