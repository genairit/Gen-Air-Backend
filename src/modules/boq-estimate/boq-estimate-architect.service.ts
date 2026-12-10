import { Injectable } from '@nestjs/common';
import { BoqEstimateService } from './boq-estimate.service';
import type { IDriveTreeFile } from '@Interfaces/google-drive.interface';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';

export type TArchitectFileKind = 'pdf' | 'image' | 'dwg' | 'other';

export interface IArchitectFile {
  id: string;
  url: string;
  /** Sub-folders below the architect folder, "" for a file directly in it. */
  path: string;
  title: string;
  modified: string | null;
  kind: TArchitectFileKind;
}

export interface IArchitectFiles {
  /** DWG files cannot be read; they must be exported to PDF into the same folder. */
  dwg: string[];
  /** The architect folder in the project's Drive, or null when the project has none yet. */
  folderId: string | null;
  files: IArchitectFile[];
}

const ARCHITECT_FOLDER = /אדריכל/;

const kindOf = (name: string): TArchitectFileKind =>
  /\.pdf$/i.test(name)
    ? 'pdf'
    : /\.(jpe?g|png|gif|webp|tiff?|heic)$/i.test(name)
      ? 'image'
      : /\.(dwg|dxf)$/i.test(name)
        ? 'dwg'
        : 'other';

const segments = (folderPath: string) =>
  folderPath.split('/').filter((part) => part.trim() !== '');

/** The architect's material of a BOQ: every file in the project's "חומר מהאדריכל" folder, sub-folders included. */
@Injectable()
export class BoqEstimateArchitectService {
  constructor(
    private readonly estimates: BoqEstimateService,
    private readonly drive: ProjectDriveService,
  ) {}

  async files(estimateId: string): Promise<IArchitectFiles> {
    const { projectId } = await this.estimates.get(estimateId);
    const root = await this.drive.getContents(projectId, {});
    const folder = root.folders.find((item) =>
      ARCHITECT_FOLDER.test(item.name),
    );
    if (!folder) {
      return { folderId: null, files: [], dwg: [] };
    }
    const tree: IDriveTreeFile[] = await this.drive.listProjectFiles(projectId);
    const files = tree
      .filter(
        (file) =>
          !file.isFolder &&
          ARCHITECT_FOLDER.test(segments(file.folderPath)[0] ?? ''),
      )
      .map((file): IArchitectFile => ({
        id: file.id,
        title: file.name,
        path: segments(file.folderPath).slice(1).join(' / '),
        url:
          file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`,
        kind: kindOf(file.name),
        modified: file.modifiedTime
          ? new Date(file.modifiedTime).toISOString()
          : null,
      }))
      .sort(
        (a, b) =>
          a.path.localeCompare(b.path) || a.title.localeCompare(b.title),
      );

    return {
      folderId: folder.id,
      files,
      dwg: files
        .filter((file) => file.kind === 'dwg')
        .map((file) => file.title),
    };
  }
}
