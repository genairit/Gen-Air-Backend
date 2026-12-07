import { Injectable, NotFoundException } from '@nestjs/common';
import { ProjectBillRepository } from './project-bill.repository';
import { toMilestoneWrites } from './utilities/project-milestone.utility';
import { ReplaceProjectMilestonesDto } from './dto/replace-project-milestones.dto';
import { ProjectPaymentMilestone } from './entities/project-payment-milestone.entity';
import { ProjectPaymentMilestoneRepository } from './project-payment-milestone.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

@Injectable()
export class ProjectPaymentMilestoneService {
  constructor(
    private readonly repository: ProjectPaymentMilestoneRepository,
    private readonly buildings: ProjectBillRepository,
    private readonly transactions: DatabaseTransactionService,
  ) {}

  async replace(
    projectId: string,
    input: ReplaceProjectMilestonesDto,
  ): Promise<ProjectPaymentMilestone[]> {
    const building = await this.buildings.findBuilding(projectId);

    if (!building) {
      throw new NotFoundException(`Project ${projectId} was not found`);
    }

    return this.transactions.run((transaction) =>
      this.repository.replace(
        projectId,
        toMilestoneWrites(projectId, input.milestones),
        transaction,
      ),
    );
  }
}
