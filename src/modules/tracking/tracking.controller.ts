import { GetTrackingDto } from './get-tracking.dto';
import { TrackingService } from './tracking.service';
import type { ITracking } from './tracking.interface';
import { Get, Query, Controller } from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('tracking')
@ApiBearerAuth()
@Controller('tracking')
export class TrackingController {
  constructor(private readonly service: TrackingService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  get(@Query() query: GetTrackingDto): Promise<ITracking> {
    return this.service.get(query);
  }
}
