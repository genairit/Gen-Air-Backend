import {
  QUOTATION_KIND,
  QUOTATION_STATUS,
} from './constants/quotation.constant';

import { TIME_UNITS } from '@Constants/time.constant';
import { QuotationRepository } from './quotation.repository';
import { TaskQuotationFixture } from './testing/task-quotation.fixture';

const fixture = new TaskQuotationFixture();
jest.setTimeout(2 * TIME_UNITS.MINUTE_MS);

beforeAll(async (): Promise<void> => {
  await fixture.start();
  await fixture.installLifecycleEvents();
});
afterAll(async (): Promise<void> => {
  await fixture.close();
});

describe('opening an order from a quote on PostgreSQL', (): void => {
  it('copies an approved quote into an order and moves the quote to cancelled', async () => {
    const service = fixture.service();
    const quote = await service.create(
      { customerId: fixture.customerId, projectId: fixture.projectId },
      fixture.actor,
    );
    await fixture
      .database()
      .query(
        `UPDATE quotations SET status='approved', version=version+1 WHERE id=$id`,
        { bind: { id: quote.id } },
      );
    const approved = await service.getById(quote.id);

    const order = await service.openOrder(
      quote.id,
      { version: approved.version },
      fixture.actor,
    );

    expect(order.kind).toBe(QUOTATION_KIND.ORDER);
    expect(order.status).toBe(QUOTATION_STATUS.APPROVED);
    expect(order.fromQuotationId).toBe(quote.id);
    expect(order.orderedAt).toBeTruthy();
    expect(order.number).not.toBe(quote.number);
    expect(order.projectId).toBe(fixture.projectId);
    const source = await service.getById(quote.id);
    expect(source.status).toBe(QUOTATION_STATUS.CANCELLED);
    expect(source.cancellationHistory.at(-1)?.reason).toBe('עבר להזמנה');

    const repository = new QuotationRepository();
    const unseen = await repository.unseenOrders();
    expect(unseen.map((row) => row.id)).toContain(order.id);
    await repository.markBillingSeen(order.id, fixture.actor.id);
    expect(
      (await repository.unseenOrders()).map((row) => row.id),
    ).not.toContain(order.id);
  });

  it('refuses a quote that is not approved and an order', async () => {
    const service = fixture.service();
    const draft = await service.create(
      { customerId: fixture.customerId, projectId: fixture.projectId },
      fixture.actor,
    );
    await expect(
      service.openOrder(draft.id, { version: draft.version }, fixture.actor),
    ).rejects.toThrow('אפשר לפתוח הזמנה רק מהצעה מאושרת');
  });
});
