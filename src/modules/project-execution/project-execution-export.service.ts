import { Workbook } from 'exceljs';
import { Injectable } from '@nestjs/common';
import { executionDue } from './project-execution-due.utility';
import { ProjectExecutionService } from './project-execution.service';
import type { IProjectExecution } from './project-execution.interface';
import { ProjectExecutionDueService } from './project-execution-due.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

const STATE_LABELS: Record<string, string> = {
  done: '✔',
  na: 'לא רלוונטי',
};

/** Excel copy of the execution matrix: one row per apartment, a column per work item, grouped by payment stage (prototype billXlsx, execution sheet). */
@Injectable()
export class ProjectExecutionExportService {
  constructor(
    private readonly execution: ProjectExecutionService,
    private readonly due: ProjectExecutionDueService,
  ) {}

  async export(
    projectId: string,
    user: IAuthorizedUser,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const data = await this.execution.get(projectId, user);

    const prices = await this.due.prices(data.rows.map((row) => row.projectId));

    return {
      buffer: await this.toWorkbook(data, prices),
      filename: 'ביצוע.xlsx',
    };
  }

  async toWorkbook(
    data: IProjectExecution,
    prices: Record<string, { price: number; customer: string }> = {},
  ): Promise<Buffer> {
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

    const bill = book.addWorksheet('חשבון', {
      views: [{ rightToLeft: true }],
    });
    bill.addRow([
      'דירה',
      'לקוח',
      'סכום',
      ...data.stages.map((stage) => `${stage.name} ${stage.pct}%`),
      'מגיע',
      'נשאר',
    ]).font = { bold: true };
    const summary = executionDue(data, prices);
    summary.rows.forEach(({ row, customer, price, dues, due, balance }) =>
      bill.addRow([
        row.apartment ?? row.name,
        customer,
        price,
        ...dues,
        due,
        balance,
      ]),
    );
    bill.addRow([]);
    bill.addRow([
      'סה"כ מגיע',
      '',
      '',
      ...data.stages.map(() => ''),
      summary.due,
    ]).font = {
      bold: true,
    };

    return Buffer.from(await book.xlsx.writeBuffer());
  }
}
