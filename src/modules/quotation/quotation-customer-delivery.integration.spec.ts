import {
  pdf,
  event,
  accept,
  context,
  fixture,
  orderPdf,
  createReview,
  startPublicationFixture,
  closePublicationFixture,
} from '@Modules/quotation-publication/testing/publication-integration.fixture';

import { mock } from 'jest-mock-extended';
import { readFile } from 'node:fs/promises';
import type { UnitStatusSyncService } from './unit-status-sync.service';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import { QuotationCustomerDeliveryService } from './quotation-customer-delivery.service';
import { QuotationEmailTransport } from '@Modules/quotation-execution-email/quotation-email-transport.service';

beforeAll(async () => {
  await startPublicationFixture();
  await fixture
    .database()
    .query(
      await readFile(
        'migrations/2026-12-06-quotation-delivery-recipients.sql',
        'utf8',
      ),
    );
  await fixture.database().query(`
    ALTER TABLE customers ADD COLUMN primary_contact_id uuid, ADD COLUMN email text;
    CREATE TABLE customer_contacts(id uuid PRIMARY KEY, name text, email text, deleted_at timestamptz);
    CREATE TABLE project_contact_links(project_id uuid, contact_id uuid, PRIMARY KEY(project_id, contact_id));
  `);
});
afterAll(closePublicationFixture);

async function approvedQuotation() {
  const cycle = await createReview();
  const { transactions, executor, drive, repository } = context();
  await accept(cycle, pdf);
  await executor.execute(cycle.quotationId);
  const { quotationId: id } = cycle;
  await transactions.run(async (transaction) => {
    await event(id, 3, 'approved', transaction);
    await repository.execute(
      "UPDATE quotations SET status='approved',version=3 WHERE id=$id",
      { id },
      transaction,
    );
  });
  const transport = mock<QuotationEmailTransport>();
  transport.loadLogo.mockResolvedValue(Buffer.from('logo'));
  drive.downloadPublishedRevision.mockResolvedValue(orderPdf);
  const service = new QuotationCustomerDeliveryService(
    repository,
    transactions,
    drive,
    transport,
    mock<UnitStatusSyncService>(),
    mock<AppSettingService>({
      getByKey: jest.fn().mockResolvedValue(null),
    }),
  );
  return { cycle, id, service, transport };
}

it('binds manual delivery and customer acceptance to one published revision across retries and competing requests', async () => {
  const { id, cycle, service } = await approvedQuotation();
  const { actor } = fixture;
  expect(await service.history(id)).toEqual([]);
  await expect(service.accept(id, 3, actor.id)).rejects.toThrow(
    'רק גרסה שנשלחה',
  );
  await expect(service.record(id, 3, 'לקוח', actor.id)).rejects.toThrow(
    'נדרש PDF',
  );
  await accept(cycle, orderPdf);
  await context().executor.execute(id);
  const record = () => service.record(id, 3, 'לקוח', actor.id);
  const results = await Promise.all([record(), record()]);
  expect(results[0]).toEqual(results[1]);
  const [row] = results[0];
  expect(row.acceptedAt).toBeNull();
  expect(+new Date(row.followUpAt) - +new Date(row.sentAt)).toBe(
    3 * 24 * 60 * 60 * 1000,
  );
  const accepted = await Promise.all([
    service.accept(id, 3, actor.id),
    service.accept(id, 3, actor.id),
  ]);
  expect(accepted[0]).toEqual(accepted[1]);
  expect(accepted[0][0].acceptedBy).toBe(actor.id);
  await expect(service.record(id, 3, 'other', actor.id)).rejects.toThrow(
    'נמען אחר',
  );
  await fixture
    .database()
    .query("UPDATE quotations SET status='draft',version=4 WHERE id=$id", {
      bind: { id },
    });
  await expect(service.accept(id, 3, actor.id)).rejects.toThrow(
    'גרסת ההצעה השתנתה',
  );
  expect(await service.history(id)).toEqual(accepted[0]);
});

it('sends exact published bytes once and allows explicit reconciliation after uncertain SMTP', async () => {
  const { id, cycle, service, transport } = await approvedQuotation();
  await accept(cycle, orderPdf);
  await context().executor.execute(id);
  const { actor } = fixture;
  const recipient = 'customer@example.com';
  transport.send.mockRejectedValueOnce(new Error('SMTP timeout'));
  await expect(service.send(id, 3, recipient, actor)).rejects.toThrow(
    'המסירה לא אומתה',
  );
  await expect(service.send(id, 3, recipient, actor)).rejects.toThrow(
    'כבר החל ניסיון',
  );
  expect(transport.send.mock.calls).toHaveLength(1);
  expect(transport.send.mock.calls[0][0].attachments[0].content).toEqual(
    orderPdf,
  );
  expect(await service.history(id)).toEqual([]);
  expect(await service.outstanding(id)).toMatchObject([
    { sourceVersion: 3, recipient },
  ]);
  const [attempt] = await service.outstanding(id);
  await service.verifyNondelivery(id, 3, attempt.requestId, actor.id);
  expect(await service.outstanding(id)).toEqual([]);
  transport.send.mockResolvedValue('message-id');
  await service.send(id, 3, recipient, actor);
  await service.send(id, 3, recipient, actor);
  expect(transport.send.mock.calls).toHaveLength(2);
  expect((await service.download(id, 3)).pdf).toEqual(orderPdf);
  expect((await service.history(id))[0].recipient).toBe(recipient);
});

it('lists the customer and primary project contacts and sends only to the selection once', async () => {
  const { id, cycle, service, transport } = await approvedQuotation();
  await accept(cycle, orderPdf);
  await context().executor.execute(id);
  const { actor, customerId, projectId } = fixture;
  const domain = `@${'a'.repeat(55)}.${'b'.repeat(55)}.example.com`;
  const clientEmail = `client${domain}`;
  const architectEmail = `architect${domain}`;
  const unselected = 'manager@example.com';
  await fixture.database().query(
    `
    WITH inserted AS (
      INSERT INTO customer_contacts VALUES (gen_random_uuid(), 'Client', upper($clientEmail), NULL)
      RETURNING id
    )
    UPDATE customers SET primary_contact_id = inserted.id FROM inserted WHERE customers.id = $customerId
  `,
    { bind: { clientEmail, customerId } },
  );
  await fixture.database().query(
    `
    WITH inserted AS (
      INSERT INTO customer_contacts VALUES
        (gen_random_uuid(), 'Architect', $architectEmail, NULL),
        (gen_random_uuid(), 'Client duplicate', $clientEmail, NULL),
        (gen_random_uuid(), 'Manager', $unselected, NULL),
        (gen_random_uuid(), 'Deleted', 'deleted@example.com', now()),
        (gen_random_uuid(), 'Phone only', NULL, NULL)
      RETURNING id
    )
    INSERT INTO project_contact_links SELECT $projectId, id FROM inserted
  `,
    { bind: { architectEmail, clientEmail, projectId, unselected } },
  );
  expect(await service.recipients(id)).toEqual([
    { name: 'Client', email: clientEmail, isCustomer: true },
    { name: 'Architect', email: architectEmail, isCustomer: false },
    { name: 'Manager', email: unselected, isCustomer: false },
  ]);
  await expect(
    service.send(id, 3, ['unlinked@example.com'], actor),
  ).rejects.toThrow('רשימת אנשי הקשר השתנתה');
  expect(transport.send).not.toHaveBeenCalled();
  transport.send.mockResolvedValue('message-id');
  const [delivery] = await service.send(
    id,
    3,
    [clientEmail, architectEmail],
    actor,
  );
  await service.send(id, 3, [architectEmail, clientEmail, clientEmail], actor);
  expect(transport.send).toHaveBeenCalledTimes(1);
  expect(transport.send.mock.calls[0][0].to).toEqual([
    architectEmail,
    clientEmail,
  ]);
  expect(delivery.recipient.length).toBeGreaterThan(254);
  expect(delivery.recipient).toBe(`${architectEmail}, ${clientEmail}`);
  await fixture
    .database()
    .query(
      "UPDATE customers SET primary_contact_id = NULL, email = 'old@example.com' WHERE id = $customerId",
      { bind: { customerId } },
    );
  expect(await service.recipients(id)).toEqual([
    { name: 'Architect', email: architectEmail, isCustomer: false },
    { name: 'Client duplicate', email: clientEmail, isCustomer: false },
    { name: 'Manager', email: unselected, isCustomer: false },
  ]);
});
