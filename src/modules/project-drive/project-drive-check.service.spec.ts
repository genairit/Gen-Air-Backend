import type { ProjectService } from '@Modules/project/project.service';
import { ProjectDriveCheckService } from './project-drive-check.service';
import type { GoogleDriveService } from '@Providers/google-drive/google-drive.service';
import type { DriveTemplateFolderService } from '@Modules/drive-template-folder/drive-template-folder.service';

const folder = (id: string, name: string) => ({
  id,
  name,
  isFolder: true,
  mimeType: 'folder',
  size: null,
  modifiedTime: null,
  webViewLink: `https://drive/${id}`,
});

const setUp = () => {
  const projects = {
    getById: jest.fn().mockResolvedValue({
      id: 'p1',
      code: 'P-1',
      name: 'הרב קוק 5',
      driveFolderId: 'f1',
    }),
    linkExistingDriveFolder: jest
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('taken')),
  };
  const drive = {
    listChildren: jest.fn((id: string) =>
      Promise.resolve(
        id === 'f1'
          ? [folder('a', 'הצעות'), folder('b', 'שונות')]
          : [folder('f1', 'כהן - הרב קוק 5'), folder('f2', 'כהן - הרב קוק 5')],
      ),
    ),
    getFileMetadata: jest
      .fn()
      .mockResolvedValue({ name: 'כהן - הרב קוק 5', parents: ['root'] }),
    countDescendantFiles: jest.fn((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, 4]))),
    ),
  };
  const templates = {
    getTree: jest.fn().mockResolvedValue([{ name: '01 הצעות', children: [] }]),
  };
  const service = new ProjectDriveCheckService(
    projects as unknown as ProjectService,
    drive as unknown as GoogleDriveService,
    templates as unknown as DriveTemplateFolderService,
  );

  return { service, projects };
};

describe('ProjectDriveCheckService', () => {
  it('reports close names, other folders with their files, and twin folders', async () => {
    const { service } = setUp();
    const result = await service.nameCheck('p1');
    expect(result.similar).toEqual([
      { existing: 'הצעות', standard: '01 הצעות' },
    ]);
    expect(result.other).toEqual(['שונות']);
    expect(result.otherFiles).toEqual({ שונות: 4 });
    expect(result.twins).toEqual([
      { id: 'f2', name: 'כהן - הרב קוק 5', files: 4, url: 'https://drive/f2' },
    ]);
  });

  it('keeps linking when one folder is refused', async () => {
    const { service } = setUp();
    expect(
      await service.link([
        { projectId: 'a', folderId: 'x' },
        { projectId: 'b', folderId: 'y' },
      ]),
    ).toEqual({ linked: 1, failed: ['b'] });
  });
});
