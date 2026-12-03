import {
  CATALOGUE_SYSTEMS,
  CATALOGUE_CATEGORIES,
} from '../constants/catalogue-directory.constant';

import { CursorPaginationDto } from '@Dto/cursor-pagination.dto';
import { IsString, MaxLength, IsOptional, IsIn } from 'class-validator';

export class GetCatalogueMaintenanceDto extends CursorPaginationDto {
  @IsOptional() @IsString() @MaxLength(200) declare search?: string;
  @IsOptional() @IsString() @MaxLength(100) declare brand?: string;
  @IsOptional() @IsIn(CATALOGUE_CATEGORIES) declare category?: string;
  @IsOptional() @IsIn(CATALOGUE_SYSTEMS) declare system?: string;
  @IsOptional() @IsIn(['true', 'false']) declare pricedOnly?: string;
  @IsOptional() @IsIn(['true', 'false']) declare excludeArchived?: string;
}
