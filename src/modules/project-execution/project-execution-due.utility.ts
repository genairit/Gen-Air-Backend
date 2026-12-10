import type {
  IExecutionRow,
  IProjectExecution,
} from './project-execution.interface';

export interface IApartmentPrice {
  price: number;
  customer: string;
}

export interface IExecutionDueRow {
  due: number;
  price: number;
  dues: number[];
  balance: number;
  customer: string;
  row: IExecutionRow;
}

export interface IExecutionDueSummary {
  due: number;
  /** Sum of the agreed prices of all apartments (before VAT). */
  total: number;
  /** Amount due per stage, in the order of the building's stages. */
  perStage: number[];
  rows: IExecutionDueRow[];
}

export const roundMoney = (value: number): number =>
  Math.round(value * 100) / 100;

/**
 * What the developer owes by the work done (prototype stageDue / unitDue): a stage is due for an apartment once every one of its
 * items is marked (done or not relevant), at the stage's share of the apartment's agreed price.
 */
export const executionDue = (
  data: Pick<IProjectExecution, 'stages' | 'rows'>,
  prices: Record<string, IApartmentPrice>,
): IExecutionDueSummary => {
  const rows = data.rows.map((row) => {
    const { price = 0, customer = '' } = prices[row.projectId] ?? {};
    const dues = data.stages.map((stage) =>
      stage.items.every((item) => row.marks[item.key] !== undefined)
        ? roundMoney((price * stage.pct) / 100)
        : 0,
    );
    const due = roundMoney(dues.reduce((sum, value) => sum + value, 0));

    return {
      row,
      price,
      customer,
      dues,
      due,
      balance: roundMoney(price - due),
    };
  });

  return {
    rows,
    total: roundMoney(rows.reduce((sum, row) => sum + row.price, 0)),
    perStage: data.stages.map((_, index) =>
      roundMoney(rows.reduce((sum, row) => sum + row.dues[index], 0)),
    ),
    due: roundMoney(rows.reduce((sum, row) => sum + row.due, 0)),
  };
};
