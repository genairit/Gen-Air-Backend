import { UpdateProjectDto } from '../dto/update-project.dto';
import { BuildingDeveloperOrderDto } from '../dto/building-developer-order.dto';
import { DEVELOPER_ORDER_FIELDS } from '../constants/project-apartment.constant';

export const pickDeveloperOrderChanges = (
  changes: UpdateProjectDto,
): BuildingDeveloperOrderDto =>
  Object.fromEntries(
    DEVELOPER_ORDER_FIELDS.filter((field) => field in changes).map((field) => [
      field,
      changes[field] ?? null,
    ]),
  );
