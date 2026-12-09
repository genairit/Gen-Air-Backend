import { ILlmToolDefinition } from '@Interfaces/llm.interface';
import { TASK_STATUSES } from '@Modules/task/constants/task-status.constant';
import { JENNY_LIMITS, JENNY_TOOL_NAMES } from '../../constants/jenny.constant';
import { QUOTATION_STATUSES } from '@Modules/quotation/constants/quotation.constant';

export const WORKSPACE_SEARCH_ARGUMENT = {
  name: 'query',
  minLength: JENNY_LIMITS.MIN_SEARCH_QUERY_LENGTH,
  maxLength: JENNY_LIMITS.MAX_SEARCH_QUERY_LENGTH,
} as const;

const OPTIONAL_SEARCH = {
  type: 'string',
  minLength: WORKSPACE_SEARCH_ARGUMENT.minLength,
  maxLength: WORKSPACE_SEARCH_ARGUMENT.maxLength,
} as const;

export const WORKSPACE_JENNY_TOOL_DEFINITIONS = {
  LIST_TASKS: {
    name: JENNY_TOOL_NAMES.LIST_TASKS,
    description:
      "Lists tasks across the whole organization ordered by due date: title, status, urgency, assignee and due date. Use mineOnly for the current user's own tasks.",
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        [WORKSPACE_SEARCH_ARGUMENT.name]: {
          ...OPTIONAL_SEARCH,
          description: 'Optional search text: a task title or customer name.',
        },
        status: { type: 'string', enum: Object.values(TASK_STATUSES) },
        mineOnly: { type: 'boolean' },
        urgentOnly: { type: 'boolean' },
      },
    },
  },
  LIST_QUOTATIONS: {
    name: JENNY_TOOL_NAMES.LIST_QUOTATIONS,
    description:
      'Lists quotations with number, version, status, date and the totals before VAT, VAT and with VAT exactly as calculated by the system.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        [WORKSPACE_SEARCH_ARGUMENT.name]: {
          ...OPTIONAL_SEARCH,
          description: 'Optional search text: a quotation number or customer.',
        },
        status: { type: 'string', enum: [...QUOTATION_STATUSES] },
        mineOnly: { type: 'boolean' },
      },
    },
  },
  SEARCH_CATALOGUE: {
    name: JENNY_TOOL_NAMES.SEARCH_CATALOGUE,
    description:
      'Searches the price list: SKU, description, brand, capacity in BTU and the price before VAT.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: [WORKSPACE_SEARCH_ARGUMENT.name],
      properties: {
        [WORKSPACE_SEARCH_ARGUMENT.name]: {
          ...OPTIONAL_SEARCH,
          description: 'SKU or description words, for example "מעבה VRF LG".',
        },
      },
    },
  },
} as const satisfies Record<string, ILlmToolDefinition>;
