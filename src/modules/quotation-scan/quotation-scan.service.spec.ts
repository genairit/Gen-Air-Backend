import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { QuotationScanService } from './quotation-scan.service';
import { normalizeScannedQuotation } from './quotation-scan.utility';
import * as pdfLibrary from '@Modules/project-document/utilities/pdf-library.utility';
import type { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';

const PDF = Buffer.from('%PDF-1.7 fake');
const file = (buffer = PDF) =>
  ({ buffer, size: buffer.length }) as Express.Multer.File;
const LONG_TEXT = 'הצעת מחיר מספר 1234 למיזוג אוויר '.repeat(5);
const REPORT = JSON.stringify({
  company: 'קור בע"מ',
  number: '1234',
  client: { name: 'דנה לוי', phone: '050-1111111' },
  items: [
    { section: true, desc: 'סלון' },
    { code: 'AB-100', desc: 'מזגן עילי 12000', qty: 2, price: '1,850' },
    { desc: 'צנרת נחושת', qty: 10, price: 140 },
    { desc: 'שורה לא ידועה לגמרי', qty: 1, price: 5 },
  ],
});
const ITEM = {
  id: 'cat-1',
  sku: 'AB-100',
  description: 'מזגן עילי 12000 BTU',
  price: '1900.00',
  unit: 'יח׳',
};

function setup(reply: string | Error = REPORT, text = LONG_TEXT) {
  jest.spyOn(pdfLibrary, 'openPdf').mockResolvedValue({
    destroy: jest.fn().mockResolvedValue(undefined),
    opened: Promise.resolve({
      pageCount: 1,
      extractPages: () => Promise.resolve([text]),
    }),
  });
  const llm = {
    isConfigured: jest.fn().mockReturnValue(true),
    complete: jest.fn<Promise<unknown>, [unknown]>(() =>
      reply instanceof Error
        ? Promise.reject(reply)
        : Promise.resolve({
            content: null,
            usage: { inputTokens: 1, outputTokens: 1 },
            toolCalls: [
              { id: 't', name: 'reportOldQuotation', arguments: reply },
            ],
          }),
    ),
  };
  const catalogue = {
    search: jest.fn(({ search }: { search: string }) =>
      Promise.resolve(
        search === 'AB-100'
          ? [ITEM]
          : search.startsWith('צנרת')
            ? [
                {
                  ...ITEM,
                  id: 'cat-2',
                  sku: 'PIPE-1',
                  description: 'צנרת נחושת',
                },
              ]
            : [],
      ),
    ),
  };
  const service = new QuotationScanService(
    catalogue as unknown as CatalogueItemService,
    llm as unknown as ConstructorParameters<typeof QuotationScanService>[1],
  );
  return { service, llm, catalogue };
}
const scan = (service: QuotationScanService, input = file()) =>
  service.scan(input, 'user', new AbortController().signal);

describe('QuotationScanService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('reads the quotation and matches lines to the price list by SKU, suggesting by description', async () => {
    const { service, llm } = setup();
    const result = await scan(service);

    expect(result).toMatchObject({
      company: 'קור בע"מ',
      client: { name: 'דנה לוי' },
    });
    expect(result.items.map((item) => item.description)).toEqual([
      'סלון',
      'מזגן עילי 12000',
      'צנרת נחושת',
      'שורה לא ידועה לגמרי',
    ]);
    expect(result.items[0].isSection).toBe(true);
    expect(result.items[1]).toMatchObject({
      quantity: 2,
      price: 1850,
      match: { id: 'cat-1', sku: 'AB-100' },
      suggestion: null,
    });
    expect(result.items[2]).toMatchObject({
      match: null,
      suggestion: { id: 'cat-2' },
    });
    expect(result.items[3]).toMatchObject({ match: null, suggestion: null });
    const request = llm.complete.mock.calls[0][0] as {
      messages: { content: string }[];
    };
    expect(request.messages[1].content).toContain('הצעת מחיר');
  });

  it('refuses files that are not PDF, scans without text, and an unconfigured model', async () => {
    const { service, llm } = setup();
    await expect(
      scan(service, file(Buffer.from('not a pdf'))),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.scan(null, 'user', new AbortController().signal),
    ).rejects.toBeInstanceOf(BadRequestException);

    const scanned = setup(REPORT, 'x');
    await expect(scan(scanned.service)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(scanned.llm.complete).not.toHaveBeenCalled();

    llm.isConfigured.mockReturnValue(false);
    await expect(scan(service)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('answers 502 when the model fails and 422 when it finds no lines', async () => {
    await expect(scan(setup(new Error('boom')).service)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    await expect(scan(setup('{"items":[]}').service)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(scan(setup('not json').service)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });
});

describe('normalizeScannedQuotation', () => {
  it('drops empty lines, cleans prices and caps the line count', () => {
    const draft = normalizeScannedQuotation(
      JSON.stringify({
        items: [
          { desc: '', code: '' },
          { desc: 'a', price: '-5', qty: 'x' },
          { desc: 'b', price: '₪ 1,200.50', qty: 3 },
          ...Array.from({ length: 300 }, () => ({ desc: 'c' })),
        ],
      }),
    );
    expect(draft.items).toHaveLength(200);
    expect(draft.items[0]).toMatchObject({
      description: 'a',
      price: 0,
      quantity: 1,
    });
    expect(draft.items[1]).toMatchObject({ price: 1200.5, quantity: 3 });
  });
});
