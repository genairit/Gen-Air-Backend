import {
  Post,
  Controller,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { QUOTATION_SCAN } from './quotation-scan.constant';
import { RateLimit } from '@Decorators/rate-limit.decorator';
import { QuotationScanService } from './quotation-scan.service';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { IScannedQuotation } from './quotation-scan.interface';
import { ApiTags, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { RequestAbortSignal } from '@Decorators/request-abort-signal.decorator';

@ApiTags('quotation')
@ApiBearerAuth()
@Controller('quotation-scan')
export class QuotationScanController {
  constructor(private readonly scans: QuotationScanService) {}

  @Post()
  @RateLimit(QUOTATION_SCAN.REQUESTS_PER_MINUTE)
  @RequirePermissions(
    PERMISSIONS.QUOTATIONS_CREATE,
    PERMISSIONS.QUOTATIONS_READ,
  )
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { files: 1, fields: 0, fileSize: QUOTATION_SCAN.MAX_BYTES },
    }),
  )
  scan(
    @UploadedFile() file: Express.Multer.File | undefined,
    @AuthenticatedUser() user: IAuthorizedUser,
    @RequestAbortSignal() signal: AbortSignal,
  ): Promise<IScannedQuotation> {
    return this.scans.scan(file ?? null, user.id, signal);
  }
}
