import type {
  IArchitectPlanFile,
  IArchitectPlanLine,
  IArchitectPlanAnalysis,
} from './interfaces/architect-plan.interface';

import {
  JENNY_SETTINGS,
  JENNY_ENVIRONMENT_KEYS,
} from '@Modules/jenny/constants/jenny.constant';

import {
  ARCHITECT_PLAN_INSTRUCTIONS,
  ARCHITECT_PLAN_RESPONSE_FORMAT,
} from './constants/architect-plan-reader.constant';

import Joi from 'joi';
import OpenAI from 'openai';
import { Injectable } from '@nestjs/common';
import { TIME_UNITS } from '@Constants/time.constant';
import { EnvironmentManager } from '@Utilities/environment-manager.utility';
import type { ResponseInputContent } from 'openai/resources/responses/responses';
import { openPdf } from '@Modules/project-document/utilities/pdf-library.utility';

interface IReaderResult {
  questions: string[];
  areas: { name: string; repeatCount: number; lines: IArchitectPlanLine[] }[];
}

const text = Joi.string().trim().required();
const positiveInteger = Joi.number().integer().positive().required();
const line = Joi.object({
  sku: text,
  evidence: text,
  sourceId: text,
  page: positiveInteger,
  quantity: Joi.number().positive().required(),
});
const area = Joi.object({
  name: text,
  repeatCount: positiveInteger,
  lines: Joi.array().items(line).min(1).required(),
});
const analysis = Joi.object<IReaderResult>({
  areas: Joi.array().items(area).required(),
  questions: Joi.array().items(text.optional()).required(),
}).strict();

function inputFor(file: IArchitectPlanFile): ResponseInputContent[] {
  const label: ResponseInputContent = {
    type: 'input_text',
    text: JSON.stringify({ sourceId: file.id, filename: file.name }),
  };
  const data = `data:${file.mimeType};base64,${file.content.toString('base64')}`;
  if (file.mimeType === 'application/pdf') {
    return [
      label,
      { type: 'input_file', filename: file.name, file_data: data },
    ];
  }
  if (file.mimeType === 'image/png' || file.mimeType === 'image/jpeg') {
    return [label, { type: 'input_image', detail: 'high', image_url: data }];
  }
  throw new Error('Unsupported architect plan file type');
}

async function pageCount(file: IArchitectPlanFile): Promise<number> {
  if (file.mimeType !== 'application/pdf') return 1;
  const pdf = await openPdf(file.content);
  try {
    return (await pdf.opened).pageCount;
  } finally {
    await pdf.destroy();
  }
}

@Injectable()
export class ArchitectPlanReader {
  async read(files: IArchitectPlanFile[]): Promise<IArchitectPlanAnalysis> {
    const sources = new Map(files.map((file) => [file.id, file]));
    if (
      !files.length ||
      sources.size !== files.length ||
      files.some((file) => !file.id.trim() || !file.content.length)
    ) {
      throw new Error(
        'Architect plan input must contain identified, nonempty files',
      );
    }
    const readable: IArchitectPlanFile[] = [];
    const pages = new Map<string, number>();
    const questions: string[] = [];
    let totalPages = 0;
    for (const file of files) {
      let count: number;
      try {
        count = await pageCount(file);
      } catch {
        questions.push(`לא ניתן לפתוח את קובץ התוכניות ${file.name}`);
        continue;
      }
      if (count < 1 || count + totalPages > 60) {
        questions.push(`הקובץ ${file.name} חורג ממגבלת הקריאה של 60 עמודים`);
        continue;
      }
      pages.set(file.id, count);
      totalPages += count;
      readable.push(file);
    }
    if (!readable.length) return { areas: [], questions };
    const apiKey = EnvironmentManager.get(
      JENNY_ENVIRONMENT_KEYS.OPENAI_API_KEY,
      { errorOnMissing: true },
    );
    const client = new OpenAI({
      apiKey,
      timeout: 2 * TIME_UNITS.MINUTE_MS,
      maxRetries: 0,
    });
    const response = await client.responses.create({
      model: EnvironmentManager.get(JENNY_ENVIRONMENT_KEYS.MODEL, {
        defaultValue: JENNY_SETTINGS.DEFAULT_MODEL,
      }),
      store: false,
      instructions: ARCHITECT_PLAN_INSTRUCTIONS,
      input: [{ role: 'user', content: readable.flatMap(inputFor) }],
      text: { format: ARCHITECT_PLAN_RESPONSE_FORMAT },
    });
    if (response.status !== 'completed' || !response.output_text) {
      throw new Error('Architect plan analysis did not complete');
    }
    let output: unknown;
    try {
      output = JSON.parse(response.output_text);
    } catch {
      throw new Error('Architect plan analysis returned invalid JSON');
    }
    const parsed = analysis.validate(output);
    if (
      parsed.error ||
      (!parsed.value.areas.length && !parsed.value.questions.length)
    ) {
      throw new Error('Architect plan analysis returned invalid data');
    }
    return {
      questions: [...questions, ...parsed.value.questions],
      areas: parsed.value.areas.map((group) => ({
        ...group,
        lines: group.lines.map(
          ({ sourceId, page, evidence, sku, quantity }) => {
            if (page > (pages.get(sourceId) ?? 0)) {
              throw new Error(
                'Architect plan analysis contains an invalid source reference',
              );
            }
            return {
              sku,
              quantity,
              sourceId,
              page,
              evidence: `[${sourceId}, עמ׳ ${page}] ${evidence}`,
            };
          },
        ),
      })),
    };
  }
}
