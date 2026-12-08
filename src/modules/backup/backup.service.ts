import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { BACKUP_SHEETS } from './backup.constant';
import { Inject, Injectable } from '@nestjs/common';
import { ProviderNames } from '@Providers/database/provider-names';
import { buildBackupWorkbook, type TBackupRows } from './backup.utility';

@Injectable()
export class BackupService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async exportWorkbook(
    now = new Date(),
  ): Promise<{ buffer: Buffer; filename: string }> {
    const data: TBackupRows[] = [];
    for (const sheet of BACKUP_SHEETS) {
      data.push(
        await this.sequelize.query<Record<string, unknown>>(sheet.query, {
          type: QueryTypes.SELECT,
        }),
      );
    }
    const book = buildBackupWorkbook(BACKUP_SHEETS, data);
    const buffer = Buffer.from(await book.xlsx.writeBuffer());

    return {
      buffer,
      filename: `גיבוי GENAIR ${now.toISOString().slice(0, 10)}.xlsx`,
    };
  }
}
