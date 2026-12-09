import {
  Get,
  Post,
  Body,
  Param,
  HttpCode,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  type IPriceChangeRecord,
  type IPriceChangePreview,
  CataloguePriceChangeService,
} from './catalogue-price-change.service';

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { CataloguePriceChangeDto } from './dto/catalogue-price-change.dto';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('catalogue-price-change')
@ApiBearerAuth()
@Controller('catalogue-price-change')
@RequirePermissions(PERMISSIONS.CATALOGUE_MANAGE)
export class CataloguePriceChangeController {
  constructor(private readonly service: CataloguePriceChangeService) {}

  @Get()
  log(): Promise<IPriceChangeRecord[]> {
    return this.service.log();
  }

  @Post('preview')
  @HttpCode(200)
  preview(
    @Body() input: CataloguePriceChangeDto,
  ): Promise<IPriceChangePreview> {
    return this.service.preview(input);
  }

  @Post()
  apply(
    @Body() input: CataloguePriceChangeDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IPriceChangeRecord[]> {
    return this.service.apply(input, user);
  }

  @Post(':id/undo')
  @HttpCode(200)
  undo(
    @Param('id', ParseUUIDPipe) id: string,
    @AuthenticatedUser() user: IAuthorizedUser,
  ): Promise<IPriceChangeRecord[]> {
    return this.service.undo(id, user);
  }
}
