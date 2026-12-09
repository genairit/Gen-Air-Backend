import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import {
  hasPermission,
  assertPermissions,
} from '@Utilities/permission.utility';

import { PERMISSIONS } from '@Constants/authorization.constant';
import { ExecutionPlanRepository } from './execution-plan.repository';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { ExecutionPlanSubmission } from './entities/execution-plan-submission.entity';

/** Read-only history of the pre-unification plan submissions (F1); new plans are engineering drawings. */
@Injectable()
export class ExecutionPlanService {
  constructor(private readonly repository: ExecutionPlanRepository) {}

  async latestTemplate() {
    const template = await this.repository.latestTemplate();
    if (!template) {
      throw new NotFoundException(
        'Execution plan checklist template is missing',
      );
    }
    return template;
  }

  async getById(id: string, actor: IAuthorizedUser) {
    const submission = await this.requireById(id);
    this.assertCanRead(submission, actor);
    return submission;
  }

  async forQuotation(quotationId: string, actor: IAuthorizedUser) {
    const submissions = await this.repository.findForQuotation(quotationId);
    return hasPermission(actor, PERMISSIONS.EXECUTION_PLANS_APPROVE)
      ? submissions
      : submissions.filter((item) => item.submittedById === actor.id);
  }

  pending(actor: IAuthorizedUser) {
    assertPermissions(actor, PERMISSIONS.EXECUTION_PLANS_APPROVE);
    return this.repository.findPending();
  }

  private assertCanRead(
    submission: ExecutionPlanSubmission,
    actor: IAuthorizedUser,
  ): void {
    if (
      !hasPermission(actor, PERMISSIONS.EXECUTION_PLANS_APPROVE) &&
      submission.submittedById !== actor.id
    ) {
      throw new ForbiddenException('Plan is not available to this user');
    }
  }

  private async requireById(id: string) {
    const submission = await this.repository.findById(id);
    if (!submission) {
      throw new NotFoundException('Execution plan submission was not found');
    }
    return submission;
  }
}
