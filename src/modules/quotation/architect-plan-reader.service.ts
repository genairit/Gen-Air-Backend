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
  commercialTakeoffSchema,
  COMMERCIAL_TAKEOFF_FORMAT,
  COMMERCIAL_TAKEOFF_INSTRUCTIONS,
} from './commercial-pricing/commercial-extraction';

import {
  ARCHITECT_PLAN_ROLES,
  ARCHITECT_PLAN_READ_MODE,
  ARCHITECT_PLAN_INSTRUCTIONS,
  ARCHITECT_PLAN_RESPONSE_FORMAT,
  type ArchitectPlanReadModeType,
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
  sku: Joi.string().trim().allow('').required(),
  role: Joi.string()
    .valid(...ARCHITECT_PLAN_ROLES)
    .required(),
  description: text,
  evidence: text,
  sourceId: text,
  page: positiveInteger,
  quantity: Joi.number().positive().required(),
});
const area = Joi.object({
  name: text,
  repeatCount: positiveInteger,
  lines: Joi.array().items(line).required(),
});
const analysis = Joi.object<IReaderResult>({
  areas: Joi.array().items(area).required(),
  questions: Joi.array().items(Joi.string().trim().allow('')).required(),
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
  async read(
    files: IArchitectPlanFile[],
    mode: ArchitectPlanReadModeType,
  ): Promise<IArchitectPlanAnalysis> {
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
    const commercial = mode === ARCHITECT_PLAN_READ_MODE.COMMERCIAL;
    const instructions = commercial
      ? COMMERCIAL_TAKEOFF_INSTRUCTIONS
      : ARCHITECT_PLAN_INSTRUCTIONS;
    const format = commercial
      ? COMMERCIAL_TAKEOFF_FORMAT
      : ARCHITECT_PLAN_RESPONSE_FORMAT;
    const response = await client.responses.create({
      model: EnvironmentManager.get(JENNY_ENVIRONMENT_KEYS.MODEL, {
        defaultValue: JENNY_SETTINGS.DEFAULT_MODEL,
      }),
      store: false,
      instructions,
      input: [{ role: 'user', content: readable.flatMap(inputFor) }],
      text: { format },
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
    if (commercial) {
      const parsed = commercialTakeoffSchema.validate(output);
      if (parsed.error)
        throw new Error('Project takeoff returned invalid data');
      const takeoff = parsed.value;
      const sources = [
        ...takeoff.receivedSheets,
        ...takeoff.options.flatMap((option) =>
          option.lines.flatMap((line) => line.priceSources),
        ),
      ];
      if (
        sources.some(
          (source) => source.page > (pages.get(source.sourceId) ?? 0),
        )
      ) {
        throw new Error('Project takeoff contains an invalid source reference');
      }
      return {
        areas: [],
        commercial: takeoff,
        questions: [...questions, ...takeoff.questions],
      };
    }
    const parsed = analysis.validate(output);
    if (parsed.error) {
      throw new Error('Architect plan analysis returned invalid data');
    }
    const citesExistingPage = (line: IArchitectPlanLine): boolean =>
      line.page <= (pages.get(line.sourceId) ?? 0);
    const missingPageQuestions = parsed.value.areas.flatMap((group) =>
      group.lines
        .filter((line) => !citesExistingPage(line))
        .map(
          (line) =>
            `${group.name}: העמוד ${line.page} שצוין עבור ${line.sku || line.description} אינו קיים בקובץ המקור`,
        ),
    );
    return {
      questions: [
        ...questions,
        ...parsed.value.questions.filter(Boolean),
        ...missingPageQuestions,
      ],
      areas: parsed.value.areas
        .map((group) => ({
          ...group,
          lines: group.lines.filter(citesExistingPage).map((line) => ({
            ...line,
            evidence: `[${line.sourceId}, עמ׳ ${line.page}] ${line.evidence}`,
          })),
        }))
        .filter((group) => group.lines.length),
    };
  }
}
