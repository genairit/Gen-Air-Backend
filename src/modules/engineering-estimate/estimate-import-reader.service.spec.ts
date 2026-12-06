import OpenAI from 'openai';
import { Workbook } from 'exceljs';
import { EnvironmentManager } from '@Utilities/environment-manager.utility';
import { EstimateImportReaderService } from './estimate-import-reader.service';
import { openPdf } from '@Modules/project-document/utilities/pdf-library.utility';

jest.mock('openai');
jest.mock('@Modules/project-document/utilities/pdf-library.utility');

const create = jest.fn();
const row = {
  sku: 'D-12',
  description: 'מפזר אוויר',
  unit: 'יחידה',
  quantity: '12.5',
  filePrice: null,
  location: 'עמוד 1',
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(EnvironmentManager, 'get').mockReturnValue('test');
  jest
    .mocked(OpenAI)
    .mockImplementation(() => ({ responses: { create } }) as unknown as OpenAI);
  create.mockResolvedValue({
    status: 'completed',
    output_text: JSON.stringify({ rows: [row] }),
  });
});

afterEach(() => jest.restoreAllMocks());

it('sends Hebrew workbook cells and decimal quantities to the model', async () => {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('כמויות');
  sheet.addRow(['D-12', 'מפזר אוויר', 12.5]);
  sheet.addRow(['סה״כ', 1000]);

  const result = await new EstimateImportReaderService().read(
    'כמויות.xlsx',
    Buffer.from(await workbook.xlsx.writeBuffer()),
  );

  expect(result).toEqual([row]);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      input: expect.stringContaining(
        'כמויות, row 1: 1: D-12 | 2: מפזר אוויר | 3: 12.5',
      ) as unknown,
      store: false,
    }),
  );
});

it('sends selectable text with its page number and releases the PDF', async () => {
  const destroy = jest.fn().mockResolvedValue(undefined);
  jest.mocked(openPdf).mockResolvedValue({
    destroy,
    opened: Promise.resolve({
      pageCount: 1,
      extractPages: jest.fn().mockResolvedValue(['D-12 מפזר אוויר 12.5']),
    }),
  });
  await expect(
    new EstimateImportReaderService().read(
      'כמויות.pdf',
      Buffer.from('%PDF-1.7'),
    ),
  ).resolves.toEqual([row]);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      input: 'Page 1:\nD-12 מפזר אוויר 12.5',
    }),
  );
  expect(destroy).toHaveBeenCalledTimes(1);
});

it('rejects a scanned PDF before calling the model', async () => {
  const destroy = jest.fn().mockResolvedValue(undefined);
  jest.mocked(openPdf).mockResolvedValue({
    destroy,
    opened: Promise.resolve({
      pageCount: 1,
      extractPages: jest.fn().mockResolvedValue(['']),
    }),
  });
  await expect(
    new EstimateImportReaderService().read('scan.pdf', Buffer.from('%PDF-1.7')),
  ).rejects.toMatchObject({ status: 400 });
  expect(create).not.toHaveBeenCalled();
  expect(destroy).toHaveBeenCalledTimes(1);
});
