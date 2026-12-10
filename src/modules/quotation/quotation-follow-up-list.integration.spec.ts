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

describe('follow-up filter of the quotation list', (): void => {
  it('lists a sent quotation only once its 3 days passed unanswered', async () => {
    const quote = await fixture
      .service()
      .create(
        { customerId: fixture.customerId, projectId: fixture.projectId },
        fixture.actor,
      );
    const db = fixture.database();
    const bind = { id: quote.id };
    await db.query(
      `UPDATE quotations SET status='approved', version=version+1 WHERE id=$id`,
      { bind },
    );
    await db.query(
      `INSERT INTO quotation_customer_deliveries(quotation_id, source_version) SELECT id, version FROM quotations WHERE id=$id`,
      { bind },
    );
    const repository = new QuotationRepository();
    const ids = () =>
      db
        .transaction((transaction) =>
          repository.list(
            { projectId: null, followUp: true, batchSize: 50 },
            null,
            transaction,
          ),
        )
        .then((rows) => rows.map((row) => row.id));

    expect(await ids()).not.toContain(quote.id);
    expect((await repository.statusCounts('')).followUp).toBe(0);

    await db.query(
      `UPDATE quotation_customer_deliveries SET follow_up_at = now() - interval '1 minute' WHERE quotation_id=$id`,
      { bind },
    );
    expect(await ids()).toContain(quote.id);
    expect((await repository.statusCounts('')).followUp).toBe(1);

    await db.query(
      `UPDATE quotation_customer_deliveries SET accepted_at = now() WHERE quotation_id=$id`,
      { bind },
    );
    expect(await ids()).not.toContain(quote.id);
  });
});
