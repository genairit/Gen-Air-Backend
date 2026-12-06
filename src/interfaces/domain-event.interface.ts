import type { IAuthorizedUser } from './authorized-user.interface';

export interface IProjectCreatedEvent {
  projectId: string;
}

export interface IArchitectGenerationRequested {
  folderId: string;
  projectId: string;
  fileIds: string[];
  actor: IAuthorizedUser;
}
