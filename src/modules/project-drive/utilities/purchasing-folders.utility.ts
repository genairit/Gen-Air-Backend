import { toDriveFileLink } from '@Utilities/google-drive.utility';
import { PURCHASING_FOLDERS } from '../constants/project-drive.constant';
import type { IDriveChildFolder } from '@Interfaces/google-drive.interface';
import type { IPurchasingFolders } from '../interfaces/project-drive.interface';

type TPurchasingProject = Pick<IPurchasingFolders, 'phase' | 'customerName'> & {
  id: string;
  name: string;
  driveFolderId: string | null;
};

export const toPurchasingFolders = (
  projects: TPurchasingProject[],
  folders: IDriveChildFolder[],
): IPurchasingFolders[] => {
  const foldersByParent = new Map<string, IDriveChildFolder[]>();
  for (const folder of folders) {
    foldersByParent.set(folder.parentId, [
      ...(foldersByParent.get(folder.parentId) ?? []),
      folder,
    ]);
  }

  return projects.flatMap((project) => {
    const children = foldersByParent.get(project.driveFolderId ?? '') ?? [];
    const orders = children.find((folder) =>
      PURCHASING_FOLDERS.ORDERS_NAME.test(folder.name),
    );
    const equipment = children.find((folder) =>
      PURCHASING_FOLDERS.EQUIPMENT_NAME.test(folder.name),
    );
    if (!orders && !equipment) {
      return [];
    }

    return {
      projectId: project.id,
      projectName: project.name,
      customerName: project.customerName,
      phase: project.phase,
      purchaseOrdersUrl: orders ? toDriveFileLink(orders) : null,
      equipmentOrdersUrl: equipment ? toDriveFileLink(equipment) : null,
    };
  });
};
