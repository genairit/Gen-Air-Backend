import {
  Inject,
  Injectable,
  BadRequestException,
  BadGatewayException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

import {
  QUOTATION_SCAN,
  QUOTATION_SCAN_TOOL,
  QUOTATION_SCAN_PROMPT,
} from './quotation-scan.constant';

import type {
  IScannedItem,
  IScannedQuotation,
  IScannedCatalogueMatch,
} from './quotation-scan.interface';

import { TypedLogger } from '@Logger/logger.service';
import { signalWithTimeout } from '@Utilities/abort.utility';
import type { ILlmProvider } from '@Interfaces/llm.interface';
import { normalizeScannedQuotation } from './quotation-scan.utility';
import { LLM_PROVIDER, LLM_MESSAGE_ROLES } from '@Constants/llm.constant';
import { openPdf } from '@Modules/project-document/utilities/pdf-library.utility';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';

const asMatch = (item: {
  id: string;
  sku: string;
  description: string;
  price: string;
  unit: string;
}): IScannedCatalogueMatch => ({
  id: item.id,
  sku: item.sku,
  description: item.description,
  price: item.price,
  unit: item.unit,
});

@Injectable()
export class QuotationScanService {
  private readonly logger = new TypedLogger(QuotationScanService.name);

  constructor(
    private readonly catalogue: CatalogueItemService,
    @Inject(LLM_PROVIDER) private readonly llm: ILlmProvider,
  ) {}

  async scan(
    file: Express.Multer.File | null,
    userId: string,
    clientSignal: AbortSignal,
  ): Promise<IScannedQuotation> {
    if (!file) {
      throw new BadRequestException('לא נשלח קובץ');
    }
    if (file.size > QUOTATION_SCAN.MAX_BYTES) {
      throw new PayloadTooLargeException('הקובץ גדול מדי (עד 10MB)');
    }
    if (file.buffer.subarray(0, 5).toString() !== QUOTATION_SCAN.PDF_MAGIC) {
      throw new BadRequestException('יש לבחור קובץ PDF');
    }
    if (!this.llm.isConfigured()) {
      throw new ServiceUnavailableException('הסריקה אינה זמינה כרגע');
    }
    const content = await this.extractText(file.buffer);
    const signal = signalWithTimeout(clientSignal, QUOTATION_SCAN.DEADLINE_MS);
    let arguments_ = '';
    try {
      const completion = await this.llm.complete({
        signal,
        tools: [QUOTATION_SCAN_TOOL],
        messages: [
          { role: LLM_MESSAGE_ROLES.SYSTEM, content: QUOTATION_SCAN_PROMPT },
          { role: LLM_MESSAGE_ROLES.USER, content },
        ],
      });
      arguments_ = completion.toolCalls[0]?.arguments ?? '';
    } catch (error) {
      this.logger.error({
        error: error instanceof Error ? error.constructor.name : null,
        message: 'Quotation scan model request failed',
      });
      throw new BadGatewayException('הסריקה נכשלה. אפשר לנסות שוב');
    }
    const draft = normalizeScannedQuotation(arguments_);
    if (!draft.items.some((item) => !item.isSection)) {
      throw new UnprocessableEntityException(
        'לא נמצאו שורות בהצעה. אפשר לנסות קובץ ברור יותר',
      );
    }
    const items: IScannedItem[] = [];
    for (const item of draft.items) {
      items.push({ ...item, ...(await this.matchCatalogue(item, userId)) });
    }
    return { ...draft, items };
  }

  private async extractText(buffer: Buffer): Promise<string> {
    const handle = await openPdf(buffer);
    try {
      const document = await handle.opened;
      const pages = await document.extractPages();
      const content = pages
        .slice(0, QUOTATION_SCAN.MAX_PAGES)
        .join('\n\n')
        .slice(0, QUOTATION_SCAN.MAX_TEXT_CHARACTERS);
      if (content.trim().length < QUOTATION_SCAN.MIN_TEXT_CHARACTERS) {
        throw new UnprocessableEntityException(
          'הקובץ סרוק כתמונה ואין בו טקסט לקריאה. הסריקה קוראת רק PDF עם טקסט',
        );
      }
      return content;
    } finally {
      await handle.destroy();
    }
  }

  private async matchCatalogue(
    item: { isSection: boolean; code: string; description: string },
    userId: string,
  ): Promise<Pick<IScannedItem, 'match' | 'suggestion'>> {
    if (item.isSection) {
      return { match: null, suggestion: null };
    }
    if (item.code) {
      const byCode = await this.catalogue.search(
        { search: item.code, limit: 5 },
        userId,
      );
      const exact = byCode.find(
        (candidate) => candidate.sku.toLowerCase() === item.code.toLowerCase(),
      );
      if (exact) {
        return { match: asMatch(exact), suggestion: null };
      }
    }
    if (!item.description) {
      return { match: null, suggestion: null };
    }
    const [first] = await this.catalogue.search(
      {
        search: item.description.slice(
          0,
          QUOTATION_SCAN.SUGGESTION_QUERY_LENGTH,
        ),
        limit: 1,
      },
      userId,
    );
    return { match: null, suggestion: first ? asMatch(first) : null };
  }
}
