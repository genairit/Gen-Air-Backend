import type { IDriveItem } from './google-drive.interface';
import type { IAuthorizedUser } from './authorized-user.interface';

export interface IProjectCreatedEvent {
  projectId: string;
}

export interface IProjectFilesUploadedEvent {
  folderId: string;
  projectId: string;
  files: IDriveItem[];
  actor: IAuthorizedUser;
}
