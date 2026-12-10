import { Workbook } from 'exceljs';
import type { IProjectExecution } from './project-execution.interface';
import { ProjectExecutionExportService } from './project-execution-export.service';

describe('ProjectExecutionExportService', () => {
  const data = {
    stages: [
      {
        id: 's1',
        pct: 10,
        name: 'צנרות',
        items: [
          { key: 'el', label: 'חשמל' },
          { key: 'pin', label: 'צנרת פנים' },
        ],
      },
    ],
    rows: [
      {
        name: 'דירה 1',
        apartment: '1',
        floor: 2,
        projectId: 'p1',
        marks: {
          el: { by: 'a', at: 'x', state: 'done' },
          pin: { by: 'a', at: 'x', state: 'na' },
        },
      },
      {
        name: 'דירה 2',
        apartment: null,
        floor: null,
        projectId: 'p2',
        marks: {},
      },
    ],
  } as unknown as IProjectExecution;

  it('writes a row per apartment with a column per work item', async () => {
    const service = new ProjectExecutionExportService({} as never, {} as never);
    const book = new Workbook();
    await book.xlsx.load(
      (await service.toWorkbook(data, {
        p1: { price: 1000, customer: 'דנה' },
      })) as never,
    );
    const sheet = book.getWorksheet('ביצוע');
    const rows = sheet?.getSheetValues().slice(1) as unknown[][];

    expect(rows[0].slice(1)).toEqual([
      'דירה',
      'קומה',
      'צנרות 10% · חשמל',
      'צנרות 10% · צנרת פנים',
    ]);
    expect(rows[1].slice(1)).toEqual(['1', 2, '✔', 'לא רלוונטי']);
    expect(rows[2].slice(1)).toEqual(['דירה 2', '', '', '']);

    const bill = book
      .getWorksheet('חשבון')
      ?.getSheetValues()
      .slice(1) as unknown[][];
    expect(bill[0].slice(1)).toEqual([
      'דירה',
      'לקוח',
      'סכום',
      'צנרות 10%',
      'מגיע',
      'נשאר',
    ]);
    expect(bill[1].slice(1)).toEqual(['1', 'דנה', 1000, 100, 100, 900]);
    expect(bill[2].slice(1)).toEqual(['דירה 2', '', 0, 0, 0, 0]);
  });
});
