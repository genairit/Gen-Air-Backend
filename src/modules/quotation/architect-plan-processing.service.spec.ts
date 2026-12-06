import type { IArchitectAnalysisJob } from './architect-analysis.repository';
import { ArchitectPlanProcessingService } from './architect-plan-processing.service';

const job: IArchitectAnalysisJob = {
  projectId: 'project',
  quotationId: 'quotation',
  actorId: 'uploader',
  generation: 2,
  attempt: 1,
  quoteVersion: 3,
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
  const pricing = {
    price: jest.fn().mockResolvedValue({ lines, questions: [] }),
  };
  const quotations = { applyArchitectAnalysis: jest.fn().mockResolvedValue(4) };
  const projects = {
    quotationSnapshot: jest
      .fn()
      .mockResolvedValue({ projectType: { canHaveApartments: true } }),
  };
  const estimates = { save: jest.fn() };
  const service = new ArchitectPlanProcessingService(
    mock(repository),
    mock(transactions),
    mock(drive),
    mock(reader),
    mock(pricing),
    mock(quotations),
    mock(projects),
    mock({}),
    mock({}),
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
    quotations,
    transaction,
    content,
    file,
    lines,
  };
}

describe('ArchitectPlanProcessingService', () => {
  it('reads uploaded bytes and drafts a building quotation priced from the catalogue', async () => {
    const {
      service,
      reader,
      pricing,
      estimates,
      quotations,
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
      { id: job.quotationId, name: '', lines },
      [],
      transaction,
    );
    expect(quotations.applyArchitectAnalysis).toHaveBeenCalledWith(
      {
        id: job.quotationId,
        projectId: job.projectId,
        actorId: job.actorId,
        expectedVersion: 3,
        buildingPrototype: true,
        lines,
      },
      transaction,
    );
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      { state: 'ready', questions: [], evidence: [], quoteVersion: 4 },
      transaction,
    );
  });

  it('writes a partial building draft and keeps its open questions', async () => {
    const { service, pricing, quotations, repository, transaction, lines } =
      setup();
    pricing.price.mockResolvedValue({
      lines,
      questions: ['דירה 3: מאייד עילי לא זוהה בקטלוג עם מחיר'],
    });

    await service.processNext();

    expect(quotations.applyArchitectAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ lines }),
      transaction,
    );
    expect(repository.complete).toHaveBeenCalledWith(
      job,
      {
        state: 'needs_information',
        questions: ['דירה 3: מאייד עילי לא זוהה בקטלוג עם מחיר'],
        evidence: [],
        quoteVersion: 4,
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

  it('leaves the quotation untouched if a newer upload supersedes the job', async () => {
    const { service, repository, quotations } = setup();
    repository.owns.mockResolvedValue(false);

    await service.processNext();

    expect(quotations.applyArchitectAnalysis).not.toHaveBeenCalled();
    expect(repository.complete).not.toHaveBeenCalled();
  });

  it('shows the draft as edited when the quotation version changed', async () => {
    const { service, repository, quotations, transaction } = setup();
    quotations.applyArchitectAnalysis.mockResolvedValue(null);

    await service.processNext();

    expect(repository.complete).toHaveBeenCalledWith(
      job,
      expect.objectContaining({ state: 'edited', quoteVersion: 3 }),
      transaction,
    );
  });

  it('records a retryable failure when the plan reader is unavailable', async () => {
    const { service, repository, reader, quotations } = setup();
    reader.read.mockRejectedValue(new Error('Provider unavailable'));

    await service.processNext();

    expect(repository.fail).toHaveBeenCalledWith(job);
    expect(quotations.applyArchitectAnalysis).not.toHaveBeenCalled();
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
