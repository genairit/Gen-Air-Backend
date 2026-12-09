import {
  IJennyTool,
  IJennyToolResult,
  TJennyToolArguments,
  IJennyWorkspaceScope,
} from '../../../interfaces/jenny.interface';

import {
  QUOTATION_STATUSES,
  type TQuotationStatus,
} from '@Modules/quotation/constants/quotation.constant';

import { Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { JENNY_LIMITS } from '../../../constants/jenny.constant';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { formatQuotationAmount } from '../../project/project-jenny-context.utility';
import { WORKSPACE_JENNY_TOOL_DEFINITIONS } from '../workspace-jenny-tools.constant';

const isStatus = (value: unknown): value is TQuotationStatus =>
  typeof value === 'string' &&
  (QUOTATION_STATUSES as readonly string[]).includes(value);

@Injectable()
export class WorkspaceQuotationsJennyTool implements IJennyTool<IJennyWorkspaceScope> {
  readonly definition = WORKSPACE_JENNY_TOOL_DEFINITIONS.LIST_QUOTATIONS;
  readonly requiredPermissions = [PERMISSIONS.QUOTATIONS_READ];

  constructor(private readonly quotations: QuotationService) {}

  async execute(
    { userId }: IJennyWorkspaceScope,
    args: TJennyToolArguments,
  ): Promise<IJennyToolResult> {
    const search = typeof args.query === 'string' ? args.query.trim() : '';
    const page = await this.quotations.list(
      {
        batchSize: JENNY_LIMITS.MAX_LISTED_QUOTATIONS,
        ...(search.length >= JENNY_LIMITS.MIN_SEARCH_QUERY_LENGTH && {
          search,
        }),
        ...(isStatus(args.status) && { status: args.status }),
        ...(args.mineOnly === true && { mine: 'true' as const }),
      },
      userId,
    );

    return {
      sources: [],
      data: {
        hasMoreMatchingQuotations: page.nextCursor !== null,
        quotations: page.items.map((quotation) => ({
          number: quotation.number,
          version: quotation.version,
          status: quotation.status,
          date: quotation.date,
          vatRatePercent: quotation.vatRate,
          totalBeforeVat: formatQuotationAmount(quotation.totals.pretax),
          vatAmount: formatQuotationAmount(quotation.totals.vat),
          totalWithVat: formatQuotationAmount(quotation.totals.total),
        })),
      },
    };
  }
}
