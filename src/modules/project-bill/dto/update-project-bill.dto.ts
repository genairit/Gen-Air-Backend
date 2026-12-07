import { PartialType } from '@nestjs/swagger';
import { CreateProjectBillDto } from './project-bill.dto';

export class UpdateProjectBillDto extends PartialType(CreateProjectBillDto) {}
