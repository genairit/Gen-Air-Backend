import {
  Get,
  Post,
  Query,
  Controller,
  UploadedFile,
  StreamableFile,
  UseInterceptors,
} from '@nestjs/common';

import { StockService } from './stock.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { StockImportService } from './stock-import.service';
import { IStockItem } from './interfaces/stock-item.interface';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { STOCK_IMPORT } from './constants/stock-import.constant';
import { ApiTags, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { IStockImportResult } from './interfaces/stock-import.interface';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock')
export class StockController {
  constructor(
    private readonly stockService: StockService,
    private readonly imports: StockImportService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  list(): Promise<IStockItem[]> {
    return this.stockService.list();
  }

  @Get('import-template')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  async template(): Promise<StreamableFile> {
    return new StreamableFile(await this.imports.template(), {
      type: STOCK_IMPORT.MIME_TYPE,
      disposition: `attachment; filename="${STOCK_IMPORT.TEMPLATE_FILENAME}"`,
    });
  }

  @Post('import')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { files: 1, fileSize: STOCK_IMPORT.MAX_FILE_BYTES, fields: 0 },
    }),
  )
  import(
    @UploadedFile() file: Express.Multer.File | null,
    @Query('dryRun') dryRun: string | undefined,
    @Query('removeMissing') removeMissing: string | undefined,
  ): Promise<IStockImportResult> {
    return this.imports.import(
      file ?? null,
      dryRun !== 'false',
      removeMissing === 'true',
    );
  }
}
