import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { CreateCustomerDto } from './create-customer.dto';
import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { PROJECT_DETAIL_FIELD_SETS } from '@Constants/project-detail-field-set.constant';

const CUSTOMER_INPUT = {
  taxId: '514287937',
  name: 'לקוח לבדיקה',
  phone: '03-1234567',
  email: 'office@example.com',
  address: 'הרצל 12 תל אביב',
  contactName: 'ישראל ישראלי',
  customerType: PROJECT_DETAIL_FIELD_SETS.COMPANY,
};

const CUSTOMER_WITHOUT_CONTACT = {
  taxId: CUSTOMER_INPUT.taxId,
  name: CUSTOMER_INPUT.name,
  address: CUSTOMER_INPUT.address,
  customerType: CUSTOMER_INPUT.customerType,
};

const invalidFields = async (input: object): Promise<string[]> => {
  const errors = await validate(plainToInstance(CreateCustomerDto, input));
  return errors.map((error) => error.property);
};

describe('CreateCustomerDto', () => {
  it('accepts an existing directory contact for a new customer', async () => {
    await expect(
      invalidFields({
        ...CUSTOMER_WITHOUT_CONTACT,
        primaryContactId: '11111111-1111-4111-8111-111111111111',
      }),
    ).resolves.toEqual([]);
  });

  it('rejects an invalid existing contact id', async () => {
    await expect(
      invalidFields({
        ...CUSTOMER_WITHOUT_CONTACT,
        primaryContactId: 'not-a-contact-id',
      }),
    ).resolves.toEqual(['primaryContactId']);
  });

  it.each([
    '03-1234567',
    '031234567',
    '052-1234567',
    '0521234567',
    '077-1234567',
    '+442071838750',
    '+12025550123',
    '052 1234567',
  ])('accepts a complete customer with phone %s', async (phone) => {
    await expect(invalidFields({ ...CUSTOMER_INPUT, phone })).resolves.toEqual(
      [],
    );
  });

  it.each(Object.values(PROJECT_DETAIL_FIELD_SETS))(
    'accepts customer type %s',
    async (customerType) => {
      await expect(
        invalidFields({ ...CUSTOMER_INPUT, customerType }),
      ).resolves.toEqual([]);
    },
  );

  it('trims text before validation without coercing types', async () => {
    const padded = Object.fromEntries(
      Object.entries(CUSTOMER_INPUT).map(([key, value]) => [
        key,
        key === 'customerType' ? value : `  ${value}  `,
      ]),
    );
    const customer = plainToInstance(CreateCustomerDto, padded);
    expect(await validate(customer)).toEqual([]);
    expect(customer).toEqual(CUSTOMER_INPUT);
  });

  it.each(['name', 'address', 'customerType'])('requires %s', async (field) => {
    const missing = Object.fromEntries(
      Object.entries(CUSTOMER_INPUT).filter(([key]) => key !== field),
    );
    await expect(invalidFields(missing)).resolves.toEqual([field]);
  });

  it.each(
    ['name', 'address', 'customerType'].flatMap((field) =>
      [null, '', '   ', 123, {}, []].map((value) => ({ field, value })),
    ),
  )('rejects $field = $value', async ({ field, value }) => {
    await expect(
      invalidFields({ ...CUSTOMER_INPUT, [field]: value }),
    ).resolves.toEqual([field]);
  });

  it.each([
    ['name', 'א'],
    ['name', 'א'.repeat(FIELD_LENGTHS.CUSTOMER_NAME + 1)],
    ['address', 'א'],
    ['address', 'א'.repeat(FIELD_LENGTHS.STREET_ADDRESS + 1)],
    ['contactName', 'א'],
    ['contactName', 'א'.repeat(FIELD_LENGTHS.CONTACT_NAME + 1)],
    ['taxId', '514287938'],
    ['taxId', '51428793'],
    ['taxId', '5142879370'],
    ['taxId', 'abc287937'],
    ['email', 'office@'],
    ['email', 'bad email@example.com'],
    ['email', `${'a'.repeat(FIELD_LENGTHS.EMAIL)}@example.com`],
    ['phone', '1234567'],
    ['phone', '+44123'],
    ['phone', '+44x2071838750'],
    ['customerType', 'unrecognized'],
  ])('rejects invalid %s = %p', async (field, value) => {
    await expect(
      invalidFields({ ...CUSTOMER_INPUT, [field]: value }),
    ).resolves.toEqual([field]);
  });

  it('allows a customer without a tax ID', async () => {
    const withoutTaxId = Object.fromEntries(
      Object.entries(CUSTOMER_INPUT).filter(([key]) => key !== 'taxId'),
    );
    await expect(invalidFields(withoutTaxId)).resolves.toEqual([]);
    for (const taxId of [null, '', '   ']) {
      const customer = plainToInstance(CreateCustomerDto, {
        ...CUSTOMER_INPUT,
        taxId,
      });
      expect(await validate(customer)).toEqual([]);
      expect(customer.taxId).toBeNull();
    }
  });

  it.each([123, {}, []])('rejects non-text tax ID %p', async (taxId) => {
    await expect(invalidFields({ ...CUSTOMER_INPUT, taxId })).resolves.toEqual([
      'taxId',
    ]);
  });

  it('allows a customer without any primary contact fields', async () => {
    await expect(invalidFields(CUSTOMER_WITHOUT_CONTACT)).resolves.toEqual([]);
    await expect(
      invalidFields({
        ...CUSTOMER_WITHOUT_CONTACT,
        contactName: null,
        phone: null,
        email: null,
      }),
    ).resolves.toEqual([]);
  });

  it('treats blank optional contact fields as absent', async () => {
    await expect(
      invalidFields({
        ...CUSTOMER_WITHOUT_CONTACT,
        contactName: '  ',
        phone: '',
        email: ' ',
      }),
    ).resolves.toEqual([]);
  });
});
