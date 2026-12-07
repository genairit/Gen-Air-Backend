export interface IProjectDeveloperOrder {
  id: string;
  amount: string;
  createdAt: Date;
  updatedAt: Date;
  isMain: boolean;
  projectId: string;
  notes: string | null;
  orderDate: string | null;
  reference: string | null;
}

export type TProjectDeveloperOrderWrite = Omit<
  IProjectDeveloperOrder,
  'id' | 'createdAt' | 'updatedAt'
>;

export interface IProjectDeveloperOrdersRead {
  total: number | null;
  orders: IProjectDeveloperOrder[];
}
