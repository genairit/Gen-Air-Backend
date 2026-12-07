import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import {
  toMilestoneWrites,
  sumPercentHundredths,
} from './utilities/project-milestone.utility';

import { ReplaceProjectMilestonesDto } from './dto/replace-project-milestones.dto';
import { ProjectPaymentMilestone } from './entities/project-payment-milestone.entity';
import { ProjectPaymentMilestoneRepository } from './project-payment-milestone.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

const MAX_TOTAL_HUNDREDTHS = 10000;

@Injectable()
export class ProjectPaymentMilestoneService {
  constructor(
    private readonly repository: ProjectPaymentMilestoneRepository,
    private readonly transactions: DatabaseTransactionService,
  ) {}

  async replace(
    projectId: string,
    input: ReplaceProjectMilestonesDto,
  ): Promise<ProjectPaymentMilestone[]> {
    const hundredthsOfPercent = sumPercentHundredths(input.milestones);

    if (hundredthsOfPercent > MAX_TOTAL_HUNDREDTHS) {
      throw new BadRequestException(
        'The milestone percentages add up to more than 100',
      );
    }

    return this.transactions.run(async (transaction) => {
      const building = await this.repository.lockBuilding(
        projectId,
        transaction,
      );

      if (!building) {
        throw new NotFoundException(`Project ${projectId} was not found`);
      }

      return this.repository.replace(
        projectId,
        toMilestoneWrites(projectId, input.milestones),
        transaction,
      );
    });
  }
}
