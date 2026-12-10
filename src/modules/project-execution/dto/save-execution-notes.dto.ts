import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class SaveExecutionNotesDto {
  /** The execution note of the apartment; empty clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(trim)
  declare note?: string | null;

  /** Interior pipe metres ("מ״א צנרת פנים"), free text such as "42" or "42.5". */
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Transform(trim)
  declare pipeIn?: string | null;
}
