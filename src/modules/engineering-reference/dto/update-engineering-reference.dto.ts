import { IsDefined } from 'class-validator';

export class UpdateEngineeringReferenceDto {
  @IsDefined()
  data: unknown;
}
