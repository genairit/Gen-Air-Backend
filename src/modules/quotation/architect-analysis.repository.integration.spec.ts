import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import { EmbeddedPostgresFixture } from '../../testing/embedded-postgres.fixture';

const postgres = new EmbeddedPostgresFixture([]);
const projectId = randomUUID(),
  actorId = randomUUID(),
  oldProject = randomUUID(),
  oldQuote = randomUUID();
beforeAll(async () => {
  const db = await postgres.start();
  await db.query(`CREATE TABLE users(id uuid PRIMARY KEY);CREATE TABLE projects(id uuid PRIMARY KEY);
  CREATE TABLE quotations(id uuid PRIMARY KEY,deleted_at timestamptz);CREATE TABLE engineering_estimate_revisions(estimate_id uuid,version integer,quotation_id uuid,approved_at timestamptz,sketch_pdf bytea NOT NULL);
  CREATE TABLE engineering_estimates(id uuid PRIMARY KEY,project_id uuid,created_by_id uuid,version integer,contents jsonb);
  CREATE TABLE building_architect_quotations(project_id uuid PRIMARY KEY, quotation_id uuid NOT NULL UNIQUE,source_file_ids text[] NOT NULL,
    analysis_state text NOT NULL DEFAULT 'idle' CHECK(analysis_state IN ('idle','queued','running','ready','needs_information','failed','edited')),
    analysis_actor_id uuid,analysis_generation int NOT NULL DEFAULT 0,analysis_attempt int NOT NULL DEFAULT 0,
    analysis_run_at timestamptz,generated_quote_version int,analysis_questions jsonb DEFAULT '[]',analysis_evidence jsonb DEFAULT '[]');`);
  await db.query(
    "INSERT INTO building_architect_quotations(project_id,quotation_id,source_file_ids,analysis_state) VALUES ($oldProject,$oldQuote,ARRAY['legacy'],'ready')",
    { bind: { oldProject, oldQuote } },
  );
  await db.query(
    await readFile(
      resolve('migrations/20261206100000_jenny_estimate_approval.sql'),
      'utf8',
    ),
  );
}, 30000);
afterAll(() => postgres.stop());
it('preserves historic quotations and leases estimate-only jobs without creating quotations', async () => {
  const db = postgres.database(),
    repo = new ArchitectAnalysisRepository(db);
  const viewer = {
    id: actorId,
    canReview: false,
    canReadEstimate: true,
    canReadQuote: true,
  };
  expect(await repo.status(oldProject, undefined, viewer)).toMatchObject({
    state: 'ready',
    quotationId: oldQuote,
  });
  await db.transaction(async (tx) => {
    expect(await repo.selectSources(projectId, ['plan'], tx)).toBe(true);
    expect(await repo.selectSources(projectId, ['plan'], tx)).toBe(false);
    await repo.queueNewFiles(projectId, actorId, tx);
    await db.query(
      'UPDATE building_architect_quotations SET analysis_run_at=now() WHERE project_id=$projectId',
      { bind: { projectId }, transaction: tx },
    );
  });
  expect(await repo.status(projectId, undefined, viewer)).toMatchObject({
    state: 'queued',
    estimateId: null,
    quotationId: null,
  });
  expect(
    (
      await db.query(
        "SELECT project_id FROM building_architect_quotations WHERE analysis_state IN ('queued','running')",
      )
    )[0],
  ).toEqual([]);
  const job = await repo.claim();
  if (!job) throw new Error('Missing job');
  const estimateId = job.estimateId;
  expect(estimateId).toEqual(expect.any(String));
  await db.transaction(async (tx) => {
    expect(await repo.owns(job, tx)).toBe(true);
    await db.query(
      'INSERT INTO engineering_estimates VALUES($estimateId,$projectId,$actorId,1,\'{"architectDraft":{}}\')',
      { bind: { estimateId, projectId, actorId }, transaction: tx },
    );
    await repo.complete(
      job,
      {
        estimateId,
        state: 'ready',
        optionEstimateIds: { A: estimateId },
        questions: [],
        evidence: [],
      },
      tx,
    );
  });
  expect((await db.query('SELECT id FROM quotations'))[0]).toEqual([]);
  expect(await repo.status(projectId, undefined, viewer)).toMatchObject({
    state: 'ready',
    estimateId,
    quotationId: null,
    commercialLinks: [{ name: 'A', estimateId, quotationId: null }],
  });
  expect(
    await repo.status(projectId, undefined, { ...viewer, id: randomUUID() }),
  ).toMatchObject({ estimateId: null, commercialLinks: null });
  const approvedQuote = randomUUID();
  await db.query('INSERT INTO quotations VALUES($approvedQuote,NULL)', {
    bind: { approvedQuote },
  });
  await db.query(
    'INSERT INTO engineering_estimate_revisions VALUES($estimateId,1,$approvedQuote,now(),NULL)',
    { bind: { estimateId, approvedQuote } },
  );
  expect(await repo.status(projectId, undefined, viewer)).toMatchObject({
    quotationId: approvedQuote,
    commercialLinks: [{ name: 'A', estimateId, quotationId: approvedQuote }],
  });
  expect(
    await repo.status(projectId, undefined, { ...viewer, canReadQuote: false }),
  ).toMatchObject({ quotationId: null });
  await expect(
    db.query(
      'INSERT INTO engineering_estimate_revisions VALUES($estimateId,2,NULL,NULL,NULL)',
      { bind: { estimateId } },
    ),
  ).rejects.toThrow();
});
