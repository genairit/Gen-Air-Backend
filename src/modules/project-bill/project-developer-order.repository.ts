import { Transaction } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { Project } from '@Modules/project/entities/project.entity';
import { ProjectDeveloperOrder } from './entities/project-developer-order.entity';
import type { TProjectDeveloperOrderWrite } from './interfaces/project-developer-order.interface';

@Injectable()
export class ProjectDeveloperOrderRepository {
  findBuilding(projectId: string): Promise<Project | null> {
    return Project.findOne({ where: { id: projectId, parentProjectId: null } });
  }

  findByProject(
    projectId: string,
    transaction?: Transaction,
  ): Promise<ProjectDeveloperOrder[]> {
    return ProjectDeveloperOrder.findAll({
      where: { projectId },
      order: [
        ['isMain', 'DESC'],
        ['orderDate', 'ASC'],
        ['createdAt', 'ASC'],
      ],
      transaction,
    });
  }

  findInProject(
    projectId: string,
    id: string,
    transaction?: Transaction,
  ): Promise<ProjectDeveloperOrder | null> {
    return ProjectDeveloperOrder.findOne({
      where: { id, projectId },
      transaction,
    });
  }

  create(
    values: TProjectDeveloperOrderWrite,
    transaction: Transaction,
  ): Promise<ProjectDeveloperOrder> {
    return ProjectDeveloperOrder.create(values, { transaction });
  }

  async clearMain(projectId: string, transaction: Transaction): Promise<void> {
    await ProjectDeveloperOrder.update(
      { isMain: false },
      { where: { projectId, isMain: true }, transaction },
    );
  }
}
