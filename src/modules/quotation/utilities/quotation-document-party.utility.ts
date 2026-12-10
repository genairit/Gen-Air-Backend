import type { IProject } from '@Modules/project/interfaces/project.interface';
import type { IQuotationDocument } from '../interfaces/quotation-document.interface';

/** The contact person and mobile printed under the recipient (prototype `qto`); skipped when it is the recipient itself. */
export const quotationContactLines = (
  contact: { name?: string | null; phone?: string | null } | undefined,
  recipientName: string,
): { contactName?: string; contactPhone?: string } => {
  const name = contact?.name?.trim();
  if (!name || name === recipientName.trim()) {
    return {};
  }
  const phone = contact?.phone?.trim();

  return { contactName: name, ...(phone ? { contactPhone: phone } : {}) };
};

/** "בניין א · קומה 2 · דירה 5" for a quote of one apartment; null for any other project. */
export const quotationUnitLine = (
  project:
    | Pick<IProject, 'customerApartment' | 'customerFloor' | 'parentProject'>
    | null
    | undefined,
): string | null => {
  if (!project?.customerApartment && project?.customerFloor == null) {
    return null;
  }
  const building = project.parentProject?.name;
  const parts = [
    building
      ? /בני|מגרש|מבנה/.test(building)
        ? building
        : `בניין ${building}`
      : '',
    project.customerFloor == null ? '' : `קומה ${project.customerFloor}`,
    project.customerApartment ? `דירה ${project.customerApartment}` : '',
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(' · ') : null;
};

/** The reason of the latest cancellation that was not undone. */
export const quotationCancelReason = (
  quotation: Pick<IQuotationDocument, 'cancellationHistory'>,
): string | null => {
  const open = [...quotation.cancellationHistory]
    .reverse()
    .find((entry) => entry.restoredAt === null);

  return open?.reason?.trim() || null;
};
