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
import { QuotationCustomerDeliveryService } from './quotation-customer-delivery.service';
import { QuotationEmailTransport } from '@Modules/quotation-execution-email/quotation-email-transport.service';

beforeAll(startPublicationFixture);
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
