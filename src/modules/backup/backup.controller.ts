import { BackupService } from './backup.service';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { Get, Controller, StreamableFile } from '@nestjs/common';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@ApiTags('backup')
@ApiBearerAuth()
@Controller('backup')
export class BackupController {
  constructor(private readonly service: BackupService) {}

  @Get('export')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  async export(): Promise<StreamableFile> {
    const { buffer, filename } = await this.service.exportWorkbook();

    return new StreamableFile(buffer, {
      type: XLSX_MIME,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    });
  }
}
