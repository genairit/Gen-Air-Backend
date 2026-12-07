import { PartialType } from '@nestjs/swagger';
import { CreateProjectDeveloperOrderDto } from './project-developer-order.dto';

export class UpdateProjectDeveloperOrderDto extends PartialType(
  CreateProjectDeveloperOrderDto,
) {}
