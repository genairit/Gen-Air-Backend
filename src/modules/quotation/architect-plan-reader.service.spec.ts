import OpenAI from 'openai';
import { ArchitectPlanReader } from './architect-plan-reader.service';
import { EnvironmentManager } from '@Utilities/environment-manager.utility';
import { openPdf } from '@Modules/project-document/utilities/pdf-library.utility';
import { ARCHITECT_PLAN_RESPONSE_FORMAT } from './constants/architect-plan-reader.constant';

jest.mock('@Modules/project-document/utilities/pdf-library.utility');

const mockCreate = jest.fn<Promise<unknown>, [Record<string, unknown>]>();
jest.mock('openai', () => ({
  __esModule: true,
  default: jest.fn(() => ({ responses: { create: mockCreate } })),
}));

const plan = {
  id: 'doc-A',
  name: 'floor.pdf',
  mimeType: 'application/pdf',
  content: Buffer.from('drawing'),
};
const detail = {
  id: 'detail-2',
  name: 'detail.png',
  mimeType: 'image/png',
  content: Buffer.from('detail'),
};
const line = {
  sku: 'AHU-18',
  role: 'concealed',
  description: 'מאייד נסתר',
  quantity: 2,
  sourceId: plan.id,
  page: 2,
  evidence: 'שתי יחידות מסומנות',
};
const area = { name: 'קומה א', repeatCount: 3, lines: [line] };

function respond(value: unknown) {
  mockCreate.mockResolvedValue({
    status: 'completed',
    output_text: JSON.stringify(value),
  });
}

describe('ArchitectPlanReader', () => {
  const reader = new ArchitectPlanReader();
  beforeEach(() => {
    jest
      .spyOn(EnvironmentManager, 'get')
      .mockImplementation((key) =>
        key === 'OPENAI_API_KEY' ? 'test-key' : 'configured-model',
      );
    mockCreate.mockReset();
    jest.mocked(openPdf).mockResolvedValue({
      opened: Promise.resolve({ pageCount: 2, extractPages: jest.fn() }),
      destroy: jest.fn(),
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it('uses the configured vision model with PDF and image bytes and maps physical page citations', async () => {
    respond({ areas: [area], questions: [] });
    await expect(reader.read([plan, detail], 'building')).resolves.toEqual({
      areas: [
        {
          ...area,
          lines: [
            {
              sku: line.sku,
              role: 'concealed',
              description: 'מאייד נסתר',
              quantity: 2,
              sourceId: plan.id,
              page: 2,
              evidence: '[doc-A, עמ׳ 2] שתי יחידות מסומנות',
            },
          ],
        },
      ],
      questions: [],
    });
    expect(OpenAI).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: 120000, maxRetries: 0 }),
    );
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        store: false,
        model: 'configured-model',
        text: {
          format: ARCHITECT_PLAN_RESPONSE_FORMAT,
        },
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_text',
                text: JSON.stringify({
                  sourceId: plan.id,
                  filename: plan.name,
                }),
              },
              {
                type: 'input_file',
                filename: plan.name,
                file_data:
                  'data:application/pdf;base64,' +
                  plan.content.toString('base64'),
              },
              {
                type: 'input_text',
                text: JSON.stringify({
                  sourceId: detail.id,
                  filename: detail.name,
                }),
              },
              {
                type: 'input_image',
                detail: 'high',
                image_url:
                  'data:image/png;base64,' + detail.content.toString('base64'),
              },
            ],
          },
        ],
      }),
    );
  });

  it('keeps questions about unreadable drawings without inventing quote lines', async () => {
    const result = {
      areas: [],
      questions: ['לא ניתן לקרוא את דגם היחידה בעמוד 1. מהו הדגם?'],
    };
    respond(result);
    await expect(reader.read([plan], 'building')).resolves.toEqual(result);
  });

  it.each([
    { quantity: '2' },
    { quantity: -1 },
    { unitPrice: 500 },
    { page: 0 },
    { role: 'ceiling' },
    { description: '' },
  ])('rejects invalid output %p', async (overrides) => {
    respond({
      areas: [{ ...area, lines: [{ ...line, ...overrides }] }],
      questions: [],
    });
    await expect(reader.read([plan, detail], 'building')).rejects.toThrow();
  });

  it.each([
    { sourceId: 'unrelated' },
    { page: 3 },
    { sourceId: detail.id, page: 2 },
  ])(
    'drops a line citing a page that does not exist and asks about it %p',
    async (overrides) => {
      respond({
        areas: [{ ...area, lines: [{ ...line, ...overrides }] }],
        questions: [],
      });
      const result = await reader.read([plan, detail], 'building');
      expect(result.areas).toEqual([]);
      expect(result.questions).toEqual([
        expect.stringContaining('אינו קיים בקובץ המקור'),
      ]);
    },
  );

  it('keeps an unmodelled unit, skips empty areas and ignores blank questions', async () => {
    respond({
      areas: [
        { ...area, lines: [{ ...line, sku: '' }] },
        { name: 'לובי', repeatCount: 1, lines: [] },
      ],
      questions: ['', 'מהו דגם המעבה?'],
    });
    const result = await reader.read([plan], 'building');
    expect(result.areas).toHaveLength(1);
    expect(result.areas[0]?.lines[0]).toMatchObject({ sku: '', quantity: 2 });
    expect(result.questions).toEqual(['מהו דגם המעבה?']);
  });

  it('rejects partial provider output even when its text is valid JSON', async () => {
    mockCreate.mockResolvedValue({
      status: 'incomplete',
      output_text: JSON.stringify({ areas: [area], questions: [] }),
    });
    await expect(reader.read([plan], 'building')).rejects.toThrow(
      'did not complete',
    );
  });

  it('rejects unsupported input before transmitting it', async () => {
    await expect(
      reader.read([{ ...detail, mimeType: 'image/svg+xml' }], 'building'),
    ).rejects.toThrow('Unsupported');
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
