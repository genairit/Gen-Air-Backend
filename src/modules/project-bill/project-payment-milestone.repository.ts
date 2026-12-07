import { Transaction } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { Project } from '@Modules/project/entities/project.entity';
import { ProjectPaymentMilestone } from './entities/project-payment-milestone.entity';
import type { TProjectMilestoneWrite } from './interfaces/project-payment-milestone.interface';

@Injectable()
export class ProjectPaymentMilestoneRepository {
  findByProject(projectId: string): Promise<ProjectPaymentMilestone[]> {
    return ProjectPaymentMilestone.findAll({
      where: { projectId },
      order: [['position', 'ASC']],
    });
  }

  lockBuilding(
    projectId: string,
    transaction: Transaction,
  ): Promise<Project | null> {
    return Project.findOne({
      transaction,
      lock: transaction.LOCK.UPDATE,
      where: { id: projectId, parentProjectId: null },
    });
  }

  async replace(
    projectId: string,
    values: TProjectMilestoneWrite[],
    transaction: Transaction,
  ): Promise<ProjectPaymentMilestone[]> {
    await ProjectPaymentMilestone.destroy({
      where: { projectId },
      transaction,
    });

    return ProjectPaymentMilestone.bulkCreate(values, { transaction });
  }
}
