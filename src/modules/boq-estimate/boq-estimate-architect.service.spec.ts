import type { BoqEstimateService } from './boq-estimate.service';
import type { IDriveTreeFile } from '@Interfaces/google-drive.interface';
import { BoqEstimateArchitectService } from './boq-estimate-architect.service';
import type { ProjectDriveService } from '@Modules/project-drive/project-drive.service';

const file = (name: string, folderPath: string): IDriveTreeFile => ({
  id: name,
  name,
  folderPath,
  isFolder: false,
  size: 1,
  mimeType: '',
  md5Checksum: null,
  modifiedTime: new Date('2026-12-01T10:00:00Z'),
  webViewLink: null,
});

const build = (
  folders: { id: string; name: string }[],
  tree: IDriveTreeFile[],
) => {
  const estimates = { get: jest.fn().mockResolvedValue({ projectId: 'p' }) };
  const drive = {
    getContents: jest.fn().mockResolvedValue({ folders }),
    listProjectFiles: jest.fn().mockResolvedValue(tree),
  };

  return new BoqEstimateArchitectService(
    estimates as unknown as BoqEstimateService,
    drive as unknown as ProjectDriveService,
  );
};

describe('BOQ architect material', () => {
  it('lists the architect folder recursively and flags DWG files that cannot be read', async () => {
    const service = build(
      [
        { id: 'arch', name: '01 חומר מהאדריכל' },
        { id: 'other', name: 'PDF' },
      ],
      [
        file('a.pdf', '01 חומר מהאדריכל'),
        file('b.png', '01 חומר מהאדריכל/קומה 2'),
        file('c.dwg', '01 חומר מהאדריכל/קומה 2'),
        file('plan.pdf', 'PDF'),
      ],
    );
    const result = await service.files('e');
    expect(result.folderId).toBe('arch');
    expect(result.files.map((f) => [f.title, f.kind, f.path])).toEqual([
      ['a.pdf', 'pdf', ''],
      ['b.png', 'image', 'קומה 2'],
      ['c.dwg', 'dwg', 'קומה 2'],
    ]);
    expect(result.dwg).toEqual(['c.dwg']);
    expect(result.files[0].url).toContain('drive.google.com');
  });

  it('reports a project without an architect folder', async () => {
    const service = build([{ id: 'x', name: 'PDF' }], []);
    await expect(service.files('e')).resolves.toEqual({
      folderId: null,
      files: [],
      dwg: [],
    });
  });
});
