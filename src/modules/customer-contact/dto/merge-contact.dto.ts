import { IsUUID } from 'class-validator';

export class MergeContactDto {
  /** The contact that is kept; the one in the URL is folded into it. */
  @IsUUID()
  declare keepId: string;
}
