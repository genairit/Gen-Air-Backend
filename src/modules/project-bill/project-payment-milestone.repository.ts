import { Transaction } from 'sequelize';
import { Injectable } from '@nestjs/common';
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
