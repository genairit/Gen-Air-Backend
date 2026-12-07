import { Injectable } from '@nestjs/common';
import { ProjectBill } from './entities/project-bill.entity';
import { Project } from '@Modules/project/entities/project.entity';
import type { TProjectBillWrite } from './interfaces/project-bill.interface';

@Injectable()
export class ProjectBillRepository {
  findBuilding(projectId: string): Promise<Project | null> {
    return Project.findOne({ where: { id: projectId, parentProjectId: null } });
  }

  findByProject(projectId: string): Promise<ProjectBill[]> {
    return ProjectBill.findAll({
      where: { projectId },
      order: [
        ['billDate', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  findInProject(projectId: string, id: string): Promise<ProjectBill | null> {
    return ProjectBill.findOne({ where: { id, projectId } });
  }

  create(values: TProjectBillWrite): Promise<ProjectBill> {
    return ProjectBill.create(values);
  }
}
