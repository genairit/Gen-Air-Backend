import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { PROJECT_DETAIL_FIELD_SETS } from '@Constants/project-detail-field-set.constant';

export const architectQuotationLock = (projectId: string): string =>
  `architect-quotation:${projectId}`;

export const canProcessArchitectUpload = (actor: IAuthorizedUser): boolean =>
  [
    PERMISSIONS.DRIVE_UPLOAD,
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.QUOTATIONS_READ,
  ].every((permission) => hasPermission(actor, permission)) &&
  (hasPermission(actor, PERMISSIONS.QUOTATIONS_CREATE) ||
    hasPermission(actor, PERMISSIONS.ENGINEERING_ESTIMATES_MANAGE));

export const AUTOMATIC_QUOTATION_MESSAGE =
  'בפרויקט זה הצעת המחיר נוצרת אוטומטית מהתוכניות האדריכליות.';

export const isAutomaticQuotationProject = (project: {
  parentProjectId?: string | null;
  projectType?: { canHaveApartments: boolean; detailFieldSet?: string } | null;
}): boolean =>
  !project.parentProjectId &&
  Boolean(
    project.projectType?.canHaveApartments ||
    project.projectType?.detailFieldSet === PROJECT_DETAIL_FIELD_SETS.COMPANY,
  );
