import type {
  IEstimateLine,
  IEstimateRevision,
} from '@Modules/engineering-estimate/interfaces/engineering-estimate.interface';

import { mock } from 'jest-mock-extended';
import type { Transaction } from 'sequelize';
import type { IArchitectAnalysisJob } from './architect-analysis.repository';
import { ArchitectEstimateWriter } from './architect-estimate-writer.service';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { EngineeringEstimateRepository } from '@Modules/engineering-estimate/engineering-estimate.repository';

it('persists the generated prices and protects both manual changes and a same-version sketch on retry', async () => {
  const repo = mock<EngineeringEstimateRepository>();
  const tx = mock<Transaction>();
  const writer = new ArchitectEstimateWriter(
    repo,
    mock<DatabaseTransactionService>(),
  );
  const job = mock<IArchitectAnalysisJob>({ projectId: 'p', actorId: 'actor' });
  const draft = {
    id: 'q',
    name: 'A',
    lines: [
      {
        areaId: 'source',
        areaName: 'Floor',
        catalogueItemId: 'c',
        quantity: '3',
        total: '12.90',
        unitPrice: '4.30',
        description: 'description',
        provenance: 'drawing',
      } as IEstimateLine,
    ],
  };
  await writer.save(job, draft, ['Question'], tx);
  const [record] = repo.insert.mock.calls[0];
  expect(record.architectDraft).toMatchObject({
    quotationId: null,
    quotationOnApproval: true,
    version: 1,
    pricing: {
      subtotal: '12.90',
      lines: [{ areaId: record.areas[0].id, quantity: '3' }],
    },
  });
  repo.find.mockResolvedValue({ ...record, version: 2 });
  await writer.save(job, draft, [], tx);
  repo.find.mockResolvedValue(record);
  repo.revision.mockResolvedValue(
    mock<IEstimateRevision>({ status: 'sketch' }),
  );
  await writer.save(job, draft, [], tx);
  expect(repo.update.mock.calls).toHaveLength(0);
  const ids = repo.insert.mock.calls.map(([saved]) => saved.id);
  expect(new Set(ids).size).toBe(3);
  expect(ids[0]).toBe(draft.id);
});
