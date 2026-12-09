import { IsOptional, IsISO8601 } from 'class-validator';

export class GetTrackingDto {
  /** Only items created on or after this day (YYYY-MM-DD, Jerusalem). */
  @IsOptional()
  @IsISO8601({ strict: true })
  declare from?: string;

  /** Only items created on or before this day (YYYY-MM-DD, Jerusalem). */
  @IsOptional()
  @IsISO8601({ strict: true })
  declare to?: string;
}
