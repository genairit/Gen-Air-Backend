import type {
  IFolderCandidate,
  IFolderNameReport,
} from './utilities/drive-name-check.utility';

import {
  rankFolders,
  reportFolderNames,
} from './utilities/drive-name-check.utility';

import { Op } from 'sequelize';
import { ProjectService } from '@Modules/project/project.service';
import { Project } from '@Modules/project/entities/project.entity';
import { MAX_FOLDER_DEPTH } from './constants/project-drive.constant';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { renderDriveFolderName } from './utilities/drive-folder-name.utility';
import { GoogleDriveService } from '@Providers/google-drive/google-drive.service';
import { DriveTemplateFolderService } from '@Modules/drive-template-folder/drive-template-folder.service';

export interface IDriveTwin {
  id: string;
  name: string;
  files: number;
  url: string | null;
}

export type IDriveNameCheck = IFolderNameReport & {
  twins: IDriveTwin[];
  /** Non-standard folders with how many files they hold, so one with material is never offered for removal. */
  otherFiles: Record<string, number>;
};

export interface IDriveLinkRow {
  projectId: string;
  projectName: string;
  customerName: string | null;
  best: IFolderCandidate | null;
  candidates: IFolderCandidate[];
}

export interface IDriveLinkProposal {
  folderCount: number;
  rows: IDriveLinkRow[];
}

/** Read-only checks of a project's Drive folder, and the bulk link of existing folders to projects that have none. */
@Injectable()
export class ProjectDriveCheckService {
  constructor(
    private readonly projects: ProjectService,
    private readonly drive: GoogleDriveService,
    private readonly templates: DriveTemplateFolderService,
  ) {}

  async nameCheck(projectId: string): Promise<IDriveNameCheck> {
    const project = await this.projects.getById(projectId);
    const folderId = project.driveFolderId;
    if (!folderId) {
      return { missing: [], similar: [], other: [], twins: [], otherFiles: {} };
    }
    const [tree, children, metadata] = await Promise.all([
      this.templates.getTree(),
      this.drive.listChildren(folderId),
      this.drive.getFileMetadata(folderId),
    ]);
    const folders = children.filter((item) => item.isFolder);
    const report = reportFolderNames(
      tree.map((node) => renderDriveFolderName(node.name, project)),
      folders.map((folder) => folder.name),
    );
    const otherFolders = folders.filter((folder) =>
      report.other.includes(folder.name),
    );
    const counts = otherFolders.length
      ? await this.drive.countDescendantFiles(
          otherFolders.map((folder) => folder.id),
          MAX_FOLDER_DEPTH,
        )
      : new Map<string, number>();

    return {
      ...report,
      otherFiles: Object.fromEntries(
        otherFolders.map((folder) => [folder.name, counts.get(folder.id) ?? 0]),
      ),
      twins: await this.twins(
        folderId,
        metadata?.name ?? null,
        metadata?.parents ?? [],
      ),
    };
  }

  /** Other folders with the project folder's name next to it: the trace of an old double creation. */
  private async twins(
    folderId: string,
    name: string | null,
    parents: string[],
  ): Promise<IDriveTwin[]> {
    const [parent] = parents;
    if (!name || !parent) {
      return [];
    }
    const siblings = (await this.drive.listChildren(parent)).filter(
      (item) => item.isFolder && item.name === name && item.id !== folderId,
    );
    const counts = siblings.length
      ? await this.drive.countDescendantFiles(
          siblings.map((item) => item.id),
          MAX_FOLDER_DEPTH,
        )
      : new Map<string, number>();

    return siblings.map((item) => ({
      id: item.id,
      name: item.name,
      url: item.webViewLink,
      files: counts.get(item.id) ?? 0,
    }));
  }

  async linkProposal(): Promise<IDriveLinkProposal> {
    const rootId = this.drive.getProjectsRootFolderId();
    if (!rootId) {
      throw new ServiceUnavailableException('חיבור Google Drive אינו מוגדר');
    }
    const [children, owned, unlinked] = await Promise.all([
      this.drive.listChildren(rootId),
      Project.findAll({
        where: { driveFolderId: { [Op.ne]: null } },
        attributes: ['driveFolderId'],
      }),
      Project.findAll({
        where: { driveFolderId: null, parentProjectId: null },
        attributes: ['id', 'name', 'customerName'],
        order: [['name', 'ASC']],
      }),
    ]);
    const taken = new Set(owned.map((project) => project.driveFolderId));
    const folders = children
      .filter((item) => item.isFolder && !taken.has(item.id))
      .map((item) => ({ id: item.id, name: item.name }));
    const rows = unlinked
      .map((project) => ({
        projectId: project.id,
        projectName: project.name,
        customerName: project.customerName,
        ...rankFolders(project, folders),
      }))
      .sort(
        (a, b) =>
          Number(Boolean(b.best)) - Number(Boolean(a.best)) ||
          (b.candidates[0]?.score ?? 0) - (a.candidates[0]?.score ?? 0),
      );

    return { rows, folderCount: folders.length };
  }

  /** Links each chosen folder; one that fails (taken, outside the company folder) does not stop the others. */
  async link(
    links: { projectId: string; folderId: string }[],
  ): Promise<{ linked: number; failed: string[] }> {
    let linked = 0;
    const failed: string[] = [];
    for (const { projectId, folderId } of links) {
      try {
        await this.projects.linkExistingDriveFolder(projectId, folderId);
        linked += 1;
      } catch {
        failed.push(projectId);
      }
    }

    return { linked, failed };
  }
}
