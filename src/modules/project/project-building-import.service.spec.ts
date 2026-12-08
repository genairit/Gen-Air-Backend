import { Workbook } from 'exceljs';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { BUILDING_IMPORT } from './constants/building-import.constant';
import { ProjectBuildingImportService } from './project-building-import.service';

const VALID_TAX_ID = '514065283';

const makeFile = async (rows: string[][]): Promise<Express.Multer.File> => {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet(BUILDING_IMPORT.SHEET);
  sheet.addRow([...BUILDING_IMPORT.HEADERS]);
  rows.forEach((row) => sheet.addRow(row));
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  return {
    originalname: 'buildings.xlsx',
    buffer,
    mimetype: BUILDING_IMPORT.MIME_TYPE,
  } as Express.Multer.File;
};

const creator = {
  id: 'user-1',
  role: 'project_manager',
  assignedRoles: ['project_manager'],
} as unknown as IUser;

const setup = (
  existingCustomer: { id: string; name: string } | null = null,
) => {
  const projects = {
    isNameAvailable: jest.fn().mockResolvedValue(true),
    create: jest.fn().mockImplementation(() => ({ id: 'project-new' })),
  };
  const customers = {
    findByTaxId: jest.fn().mockResolvedValue(existingCustomer),
    create: jest.fn().mockResolvedValue({ id: 'customer-new' }),
  };
  const projectTypes = {
    getAll: jest.fn().mockResolvedValue([
      {
        id: 'type-b',
        name: 'בניין יזם',
        canHaveApartments: true,
        detailFieldSet: 'company',
      },
      {
        id: 'type-p',
        name: 'דירה פרטית',
        canHaveApartments: false,
        detailFieldSet: 'private_client',
      },
    ]),
  };
  const addresses = {
    getSuggestions: jest.fn().mockResolvedValue([{ placeId: 'place-1' }]),
    getVerifiedAddress: jest.fn().mockResolvedValue({
      placeId: 'place-1',
      formattedAddress: 'הרצל 1, תל אביב',
    }),
  };
  const service = new ProjectBuildingImportService(
    projects as never,
    customers as never,
    projectTypes as never,
    addresses as never,
  );
  return { service, projects, customers, addresses };
};

const row = (name = 'מגדל א', kind = 'בניין יזם', taxId = VALID_TAX_ID) => [
  name,
  kind,
  'יזמות בע"מ',
  taxId,
  'הרצל 1 תל אביב',
  'הערה',
];

describe('ProjectBuildingImportService', () => {
  it('previews a valid row without writing anything', async () => {
    const { service, projects, customers } = setup();
    const result = await service.import(await makeFile([row()]), creator, true);

    expect(result).toMatchObject({ dryRun: true, ready: 1, failed: 0 });
    expect(result.rows[0]).toMatchObject({
      status: 'ready',
      customerIsNew: true,
      address: 'הרצל 1, תל אביב',
    });
    expect(projects.create).not.toHaveBeenCalled();
    expect(customers.create).not.toHaveBeenCalled();
  });

  it('creates the customer once for buildings that share a company number', async () => {
    const { service, projects, customers } = setup();
    const result = await service.import(
      await makeFile([row('מגדל א'), row('מגדל ב')]),
      creator,
      false,
    );

    expect(result.created).toBe(2);
    expect(customers.create).toHaveBeenCalledTimes(1);
    expect(projects.create).toHaveBeenCalledTimes(2);
    expect((projects.create.mock.calls as unknown[][])[0][0]).toMatchObject({
      name: 'מגדל א',
      customerId: 'customer-new',
      addressPlaceId: 'place-1',
      members: [{ userId: 'user-1', role: 'project_manager' }],
    });
  });

  it('reuses an existing customer found by company number', async () => {
    const { service, customers } = setup({ id: 'customer-old', name: 'קיים' });
    const result = await service.import(
      await makeFile([row()]),
      creator,
      false,
    );

    expect(customers.create).not.toHaveBeenCalled();
    expect(result.rows[0]).toMatchObject({
      customerName: 'קיים',
      customerIsNew: false,
    });
  });

  it('reports bad rows without stopping the file', async () => {
    const { service, addresses } = setup();
    addresses.getSuggestions.mockResolvedValueOnce([]);
    const result = await service.import(
      await makeFile([
        row('א', 'בניין יזם', '123'),
        row('ב', 'דירה פרטית'),
        row('ג'),
        row('ד'),
        row('ד'),
      ]),
      creator,
      true,
    );

    expect(result.rows.map((entry) => entry.status)).toEqual([
      'error',
      'error',
      'error',
      'ready',
      'error',
    ]);
    expect(result.rows[0].reason).toContain('ח.פ.');
    expect(result.rows[1].reason).toContain('סוג פרויקט');
    expect(result.rows[2].reason).toContain('לא נמצאה');
    expect(result.rows[4].reason).toContain('מופיע כבר');
  });

  it('marks a row failed when Google verification throws', async () => {
    const { service, addresses } = setup();
    addresses.getSuggestions.mockRejectedValue(new Error('not configured'));
    const result = await service.import(await makeFile([row()]), creator, true);

    expect(result.rows[0].status).toBe('error');
    expect(result.rows[0].reason).toContain('not configured');
  });

  it('keeps going when one commit fails', async () => {
    const { service, projects } = setup();
    projects.create.mockRejectedValueOnce(new Error('boom'));
    const result = await service.import(
      await makeFile([row('א'), row('ב')]),
      creator,
      false,
    );

    expect(result).toMatchObject({ created: 1, failed: 1 });
    expect(result.rows[0].reason).toBe('boom');
  });

  it('rejects a workbook whose headers do not match the template', async () => {
    const { service } = setup();
    const workbook = new Workbook();
    workbook.addWorksheet(BUILDING_IMPORT.SHEET).addRow(['x']);
    const file = {
      originalname: 'bad.xlsx',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    } as Express.Multer.File;

    await expect(service.import(file, creator, true)).rejects.toThrow();
  });
});
