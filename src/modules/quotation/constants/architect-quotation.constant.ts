import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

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
