import { Workbook } from 'exceljs';
import { Injectable } from '@nestjs/common';
import { ProjectExecutionService } from './project-execution.service';
import type { IProjectExecution } from './project-execution.interface';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

const STATE_LABELS: Record<string, string> = {
  done: '✔',
  na: 'לא רלוונטי',
};

/** Excel copy of the execution matrix: one row per apartment, a column per work item, grouped by payment stage (prototype billXlsx, execution sheet). */
@Injectable()
export class ProjectExecutionExportService {
  constructor(private readonly execution: ProjectExecutionService) {}

  async export(
    projectId: string,
    user: IAuthorizedUser,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const data = await this.execution.get(projectId, user);

    return { buffer: await this.toWorkbook(data), filename: 'ביצוע.xlsx' };
  }

  async toWorkbook(data: IProjectExecution): Promise<Buffer> {
    const book = new Workbook();
    const sheet = book.addWorksheet('ביצוע', {
      views: [{ rightToLeft: true }],
    });
    const items = data.stages.flatMap((stage) =>
      stage.items.map((item) => ({ stage, item })),
    );
    sheet.addRow([
      'דירה',
      'קומה',
      ...items.map(
        ({ stage, item }) => `${stage.name} ${stage.pct}% · ${item.label}`,
      ),
    ]).font = { bold: true };
    data.rows.forEach((row) =>
      sheet.addRow([
        row.apartment ?? row.name,
        row.floor ?? '',
        ...items.map(
          ({ item }) => STATE_LABELS[row.marks[item.key]?.state ?? ''] ?? '',
        ),
      ]),
    );
    sheet.getColumn(1).width = 22;

    return Buffer.from(await book.xlsx.writeBuffer());
  }
}
