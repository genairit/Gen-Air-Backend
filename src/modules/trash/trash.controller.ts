import {
  Get,
  Post,
  Param,
  HttpCode,
  Controller,
  HttpStatus,
  ParseUUIDPipe,
  ParseEnumPipe,
} from '@nestjs/common';

import { TrashService } from './trash.service';
import type { ITrashEntry } from './trash.interface';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { TRASH_KINDS, type TrashKindType } from './trash.constant';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('trash')
@ApiBearerAuth()
@Controller('trash')
export class TrashController {
  constructor(private readonly service: TrashService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  list(): Promise<ITrashEntry[]> {
    return this.service.list();
  }

  @Post(':kind/:id/restore')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  restore(
    @Param('kind', new ParseEnumPipe(TRASH_KINDS)) kind: TrashKindType,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.service.restore(kind, id);
  }
}
