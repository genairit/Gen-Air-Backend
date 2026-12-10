import {
  Inject,
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import {
  toBoqQuoteLines,
  boqCustomerNote,
} from './boq-estimate-quotation.utility';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { BoqEstimateService } from './boq-estimate.service';
import { ProviderNames } from '@Providers/database/provider-names';
import { QuotationService } from '@Modules/quotation/quotation.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

export interface IBoqQuotationResult {
  /** False when the estimate's earlier draft was updated in place. */
  created: boolean;
  quotationId: string;
}

/** Turns a fully priced BOQ estimate into a draft quotation (the prototype's "הפק הצעה"). */
@Injectable()
export class BoqEstimateQuotationService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
    private readonly estimates: BoqEstimateService,
    private readonly quotations: QuotationService,
  ) {}

  async produce(
    id: string,
    actor: IAuthorizedUser,
  ): Promise<IBoqQuotationResult> {
    const estimate = await this.estimates.get(id);
    if (estimate.result.missing.length > 0) {
      throw new ConflictException(
        'יש שורות בלי מחיר. יש להשלים את המחירים לפני הפקת הצעה',
      );
    }
    const lines = toBoqQuoteLines(
      estimate.data,
      estimate.scope,
      estimate.result,
    );
    if (lines.length === 0) {
      throw new ConflictException('אין שורות בכתב הכמויות');
    }
    const [project] = await this.sequelize.query<{ customerId: string | null }>(
      `SELECT customer_id AS "customerId" FROM projects WHERE id = $id AND deleted_at IS NULL`,
      { type: QueryTypes.SELECT, bind: { id: estimate.projectId } },
    );
    if (!project) {
      throw new NotFoundException('הפרויקט לא נמצא');
    }
    if (!project.customerId) {
      throw new ConflictException(
        'לפרויקט אין לקוח. יש לשייך לקוח לפני הפקת הצעה',
      );
    }
    const customerId = project.customerId;

    const produced = await this.sequelize.transaction(async (transaction) => {
      const [linked] = await this.sequelize.query<{
        quotationId: string | null;
      }>(
        `SELECT quotation_id AS "quotationId" FROM project_boq_estimates WHERE id = $id FOR UPDATE`,
        { type: QueryTypes.SELECT, bind: { id }, transaction },
      );
      if (linked?.quotationId) {
        const version = await this.quotations.replaceDraftLines(
          linked.quotationId,
          lines,
          actor.id,
          transaction,
        );
        if (version !== null) {
          return { quotationId: linked.quotationId, created: false };
        }
      }
      const quotationId = await this.quotations.createEngineeringEstimateDraft(
        {
          lines,
          customerId,
          projectId: estimate.projectId,
          customerNote: boqCustomerNote(estimate.result),
        },
        actor,
        transaction,
      );
      await this.sequelize.query(
        `UPDATE project_boq_estimates SET quotation_id = $quotationId, updated_at = now() WHERE id = $id`,
        { bind: { id, quotationId }, transaction },
      );

      return { quotationId, created: true };
    });
    await this.estimates.freezePrices(id);

    return produced;
  }
}
