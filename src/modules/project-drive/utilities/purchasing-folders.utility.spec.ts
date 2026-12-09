import { toPurchasingFolders } from './purchasing-folders.utility';
import type { IDriveChildFolder } from '@Interfaces/google-drive.interface';

const folder = (
  parentId: string,
  name: string,
  id = `${parentId}-${name}`,
): IDriveChildFolder => ({
  id,
  name,
  parentId,
  mimeType: 'application/vnd.google-apps.folder',
  isFolder: true,
  size: null,
  modifiedTime: null,
  webViewLink: `https://drive.example/${id}`,
});

const project = (id: string, driveFolderId: string | null) => ({
  id,
  name: `project ${id}`,
  phase: null,
  customerName: 'לקוח',
  driveFolderId,
});

describe('toPurchasingFolders', () => {
  it('keeps only projects with a purchase folder and tells the two kinds apart', () => {
    const result = toPurchasingFolders(
      [project('a', 'ra'), project('b', 'rb'), project('c', 'rc')],
      [
        folder('ra', 'הזמנות רכש'),
        folder('ra', 'הזמנות רכש ציוד'),
        folder('rb', 'הצעות מחיר'),
        folder('rc', 'רכש ציוד - חדר מכונות'),
      ],
    );

    expect(result).toEqual([
      expect.objectContaining({
        projectId: 'a',
        purchaseOrdersUrl: 'https://drive.example/ra-הזמנות רכש',
        equipmentOrdersUrl: 'https://drive.example/ra-הזמנות רכש ציוד',
      }),
      expect.objectContaining({
        projectId: 'c',
        purchaseOrdersUrl: null,
        equipmentOrdersUrl: expect.any(String),
      }),
    ]);
  });
});
