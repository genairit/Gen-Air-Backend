import { Workbook } from 'exceljs';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Inject, Injectable } from '@nestjs/common';
import { ProviderNames } from '@Providers/database/provider-names';
import { ProjectExecutionService } from './project-execution.service';
import type { IProjectExecution } from './project-execution.interface';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

const round = (value: number): number => Math.round(value * 100) / 100;

const STATE_LABELS: Record<string, string> = {
  done: '✔',
  na: 'לא רלוונטי',
};

/** Excel copy of the execution matrix: one row per apartment, a column per work item, grouped by payment stage (prototype billXlsx, execution sheet). */
@Injectable()
export class ProjectExecutionExportService {
  constructor(
    private readonly execution: ProjectExecutionService,
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async export(
    projectId: string,
    user: IAuthorizedUser,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const data = await this.execution.get(projectId, user);

    const prices = await this.prices(data.rows.map((row) => row.projectId));

    return {
      buffer: await this.toWorkbook(data, prices),
      filename: 'ביצוע.xlsx',
    };
  }

  /** Agreed developer price per apartment (before VAT) and the tenant's name. */
  private async prices(
    ids: string[],
  ): Promise<Record<string, { price: number; customer: string }>> {
    if (ids.length === 0) return {};
    const rows = await this.sequelize.query<{
      id: string;
      price: string | null;
      customer: string | null;
    }>(
      `SELECT p.id, p.developer_agreed_price AS price, c.name AS customer
         FROM projects p LEFT JOIN customers c ON c.id = p.customer_id
        WHERE p.id = ANY($ids::uuid[])`,
      { type: QueryTypes.SELECT, bind: { ids } },
    );

    return Object.fromEntries(
      rows.map((row) => [
        row.id,
        { price: Number(row.price ?? 0), customer: row.customer ?? '' },
      ]),
    );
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
    let totalDue = 0;
    data.rows.forEach((row) => {
      const { price = 0, customer = '' } = prices[row.projectId] ?? {};
      const dues = data.stages.map((stage) =>
        stage.items.every((item) => row.marks[item.key] !== undefined)
          ? round((price * stage.pct) / 100)
          : 0,
      );
      const due = round(dues.reduce((sum, value) => sum + value, 0));
      totalDue += due;
      bill.addRow([
        row.apartment ?? row.name,
        customer,
        price,
        ...dues,
        due,
        round(price - due),
      ]);
    });
    bill.addRow([]);
    bill.addRow([
      'סה"כ מגיע',
      '',
      '',
      ...data.stages.map(() => ''),
      round(totalDue),
    ]).font = {
      bold: true,
    };

    return Buffer.from(await book.xlsx.writeBuffer());
  }
}
