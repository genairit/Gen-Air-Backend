import {
  WORKSPACE_SEARCH_ARGUMENT,
  WORKSPACE_JENNY_TOOL_DEFINITIONS,
} from '../workspace-jenny-tools.constant';

import {
  IJennyTool,
  IJennyToolResult,
  TJennyToolArguments,
  IJennyWorkspaceScope,
} from '../../../interfaces/jenny.interface';

import { Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { JENNY_LIMITS } from '../../../constants/jenny.constant';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { requireStringArgument } from '../../../utilities/jenny-tool-arguments.utility';

@Injectable()
export class WorkspaceCatalogueJennyTool implements IJennyTool<IJennyWorkspaceScope> {
  readonly definition = WORKSPACE_JENNY_TOOL_DEFINITIONS.SEARCH_CATALOGUE;
  readonly requiredPermissions = [PERMISSIONS.QUOTATIONS_READ];

  constructor(private readonly catalogue: CatalogueItemService) {}

  async execute(
    { userId }: IJennyWorkspaceScope,
    args: TJennyToolArguments,
  ): Promise<IJennyToolResult> {
    const search = requireStringArgument(args, WORKSPACE_SEARCH_ARGUMENT);
    const items = await this.catalogue.search(
      { search, limit: JENNY_LIMITS.MAX_LISTED_CATALOGUE_ITEMS },
      userId,
    );

    return {
      sources: [],
      data: {
        items: items
          .slice(0, JENNY_LIMITS.MAX_LISTED_CATALOGUE_ITEMS)
          .map((item) => ({
            sku: item.sku,
            description: item.description,
            brand: item.brand,
            capacityBtu: item.capacityBtu,
            unit: item.unit,
            priceBeforeVat: item.price,
          })),
      },
    };
  }
}
