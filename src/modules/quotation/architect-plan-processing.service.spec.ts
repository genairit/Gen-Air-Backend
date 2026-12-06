import type { IArchitectAnalysisJob } from './architect-analysis.repository';
import { ArchitectPlanProcessingService } from './architect-plan-processing.service';

const job: IArchitectAnalysisJob = {
  projectId: 'project',
  estimateId: 'estimate',
  optionEstimateIds: {},
  actorId: 'uploader',
  generation: 2,
  attempt: 1,

  fileIds: ['plan'],
};

const analysis = {
  areas: [
    {
      name: 'טיפוס א׳',
      repeatCount: 4,
      lines: [
        {
          sku: 'GEN-1',
          role: 'wall',
          description: 'מאייד עילי',
          quantity: 2,
          evidence: 'תוכנית 1, עמוד 2',
        },
      ],
    },
  ],
  questions: [],
};

const mock = <T>(value: Partial<T>): T => value as T;

function setup() {
  const transaction = {};
  const content = Buffer.from('%PDF-1.7 plan');
  const file = {
    id: 'plan',
    name: 'architect.pdf',
    mimeType: 'application/pdf',
  };
  const lines = [{ sku: 'GEN-1', quantity: '8.0000', unitPrice: '1250.0000' }];
  const repository = {
    claim: jest.fn().mockResolvedValue(job),
    owns: jest.fn().mockResolvedValue(true),
    complete: jest.fn().mockResolvedValue(undefined),
    fail: jest.fn().mockResolvedValue(undefined),
  };
  const transactions = {
    run: jest.fn((work: (value: object) => Promise<void>) => work(transaction)),
    lockKey: jest.fn().mockResolvedValue(undefined),
  };
  const drive = {
    listProjectFiles: jest.fn().mockResolvedValue([file]),
    downloadProjectFile: jest.fn().mockResolvedValue(content),
  };
  const reader = { read: jest.fn().mockResolvedValue(analysis) };
  const intakes = { get: jest.fn().mockResolvedValue(null) };
  const pricing = {
    catalogueForReferences: jest.fn().mockResolvedValue(new Map()),
    price: jest.fn().mockResolvedValue({ lines, questions: [] }),
  };

  const projects = {
    quotationSnapshot: jest
      .fn()
      .mockResolvedValue({ projectType: { canHaveApartments: true } }),
  };
  const estimates = { save: jest.fn().mockResolvedValue(job.estimateId) };
  const service = new ArchitectPlanProcessingService(
    mock(repository),
    mock(transactions),
    mock(drive),
    mock(reader),
    mock(pricing),
    mock(projects),
    mock(intakes),
    mock(estimates),
  );
  return {
    service,
    estimates,
    repository,
    drive,
    projects,
    reader,
    pricing,
    transaction,
    content,
    file,
    lines,
  };
}

describe('ArchitectPlanProcessingService', () => {
  it('reads uploaded bytes and saves a priced building estimate without a quotation', async () => {
    const {
      service,
      reader,
      pricing,
      estimates,
      repository,
      transaction,
      content,
      file,
      lines,
    } = setup();

    await service.processNext();

    expect(reader.read).toHaveBeenCalledWith(
      [{ ...file, content }],
      'building',
    );
    expect(pricing.price).toHaveBeenCalledWith(analysis, transaction);
    expect(estimates.save).toHaveBeenCalledWith(
      job,
      { id: job.estimateId, name: '', lines },
      [],
      transaction,
    );
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      {
        state: 'ready',
        questions: [],
        evidence: [],
        estimateId: job.estimateId,
        optionEstimateIds: {},
      },
      transaction,
    );
  });

  it('saves each commercial alternative as its own editable estimate before approval', async () => {
    const { service, reader, projects, estimates, repository } = setup();
    projects.quotationSnapshot.mockResolvedValue({
      projectType: { canHaveApartments: false, detailFieldSet: 'company' },
    });
    const option = { generalExpenses: 0, lines: [] };
    reader.read.mockResolvedValue({
      ...analysis,
      commercial: {
        expectedSheets: [],
        receivedSheets: [],
        inclusions: [],
        exclusions: [],
        manufacturer: '',
        targetMargin: null,
        questions: [],
        options: [
          { ...option, name: 'A' },
          { ...option, name: 'B' },
        ],
      },
    });
    estimates.save
      .mockResolvedValueOnce('estimate-a')
      .mockResolvedValueOnce('estimate-b');
    await service.processNext();
    expect(estimates.save.mock.calls.map((call: unknown[]) => call[1])).toEqual(
      [
        expect.objectContaining({ id: job.estimateId, name: 'A' }),
        expect.objectContaining({
          id: expect.any(String) as unknown,
          name: 'B',
        }),
      ],
    );
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      expect.objectContaining({
        estimateId: 'estimate-a',
        optionEstimateIds: { A: 'estimate-a', B: 'estimate-b' },
      }),
      expect.anything(),
    );
  });

  it('writes a partial building draft and keeps its open questions', async () => {
    const { service, pricing, estimates, repository, transaction, lines } =
      setup();
    pricing.price.mockResolvedValue({
      lines,
      questions: ['דירה 3: מאייד עילי לא זוהה בקטלוג עם מחיר'],
    });

    await service.processNext();

    expect(estimates.save).toHaveBeenCalledWith(
      job,
      expect.objectContaining({ lines }),
      expect.any(Array),
      transaction,
    );
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      {
        state: 'needs_information',
        questions: ['דירה 3: מאייד עילי לא זוהה בקטלוג עם מחיר'],
        evidence: [],
        estimateId: job.estimateId,
        optionEstimateIds: {},
      },
      transaction,
    );
  });

  it('asks for plans when a building takeoff yields nothing to price', async () => {
    const { service, pricing, repository, transaction } = setup();
    pricing.price.mockResolvedValue({ lines: [], questions: [] });

    await service.processNext();

    expect(repository.complete).toHaveBeenCalledWith(
      job,
      expect.objectContaining({
        state: 'needs_information',
        questions: ['בתוכניות לא נמצאו כמויות ופריטים מזוהים שניתן לתמחר'],
      }),
      transaction,
    );
  });

  it('skips estimate writes when a newer selection supersedes the job', async () => {
    const { service, repository, estimates } = setup();
    repository.owns.mockResolvedValue(false);

    await service.processNext();

    expect(estimates.save).not.toHaveBeenCalled();
    expect(repository.complete).not.toHaveBeenCalled();
  });

  it('records a retryable failure when the plan reader is unavailable', async () => {
    const { service, repository, reader, estimates } = setup();
    reader.read.mockRejectedValue(new Error('Provider unavailable'));

    await service.processNext();

    expect(repository.fail).toHaveBeenCalledWith(job);
    expect(estimates.save).not.toHaveBeenCalled();
  });

  it('discards a queued job if the project is no longer eligible', async () => {
    const { service, projects, reader, repository } = setup();
    projects.quotationSnapshot.mockResolvedValue({
      projectType: { canHaveApartments: false },
    });
    await service.processNext();
    expect(reader.read).not.toHaveBeenCalled();
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      expect.objectContaining({ state: 'edited' }),
      expect.anything(),
    );
  });

  it('reports missing source material instead of marking an empty price as ready', async () => {
    const { service, repository, reader, pricing, drive, transaction } =
      setup();
    drive.listProjectFiles.mockResolvedValue([]);
    pricing.price.mockResolvedValue({ lines: [], questions: [] });

    await service.processNext();

    expect(reader.read).not.toHaveBeenCalled();
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      expect.objectContaining({
        state: 'needs_information',
        questions: ['אחד מקובצי המקור אינו זמין בתיקיית התיק'],
      }),
      transaction,
    );
  });
});
