import { IsUUID } from 'class-validator';

export class MergeCustomerDto {
  @IsUUID()
  declare duplicateId: string;
}
