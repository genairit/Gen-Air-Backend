import type { TrashKindType } from './trash.constant';

export interface ITrashEntry {
  id: string;
  title: string;
  deletedAt: string;
  kind: TrashKindType;
}
