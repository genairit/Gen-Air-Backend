import {
  authorizedUser,
  baselinePermissions,
} from '../../testing/authorization.fixture';

import {
  type ICommercialIntake,
  CommercialIntakeRepository,
} from './commercial-pricing/commercial-intake.repository';

import { mock } from 'jest-mock-extended';
import type { Transaction } from 'sequelize';
import { ProjectService } from '@Modules/project/project.service';
import type { IDriveItem } from '@Interfaces/google-drive.interface';
import { ArchitectQuotationService } from './architect-quotation.service';
import { ArchitectAnalysisRepository } from './architect-analysis.repository';
import type { IProject } from '@Modules/project/interfaces/project.interface';
import { ProjectDriveService } from '@Modules/project-drive/project-drive.service';
import type { IProjectType } from '@Modules/project-type/interfaces/project-type.interface';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';

function setup() {
  const tx = mock<Transaction>();
  const transactions = mock<DatabaseTransactionService>();
  transactions.run.mockImplementation((work) => work(tx));
  const files = mock<ProjectDriveService>();
  const projects = mock<ProjectService>();
  const analysis = mock<ArchitectAnalysisRepository>();
  const intakes = mock<CommercialIntakeRepository>();
  const event = {
    projectId: 'p',
    folderId: 'custom-folder',
    fileIds: ['pdf', 'png'],
    actor: authorizedUser(baselinePermissions('system_admin')),
  };
  projects.quotationSnapshot.mockResolvedValue(
    mock<IProject>({
      customerId: 'customer',
      parentProjectId: null,
      driveFolderId: 'root',
      projectType: mock<IProjectType>({ canHaveApartments: true }),
    }),
  );
  projects.quotationContext.mockResolvedValue({
    id: 'p',
    customerId: 'customer',
  });
  files.existingFilesInFolder.mockResolvedValue([
    mock<IDriveItem>({
      id: 'png',
      name: '2.png',
      mimeType: 'image/png',
      modifiedTime: null,
      size: 12,
    }),
    mock<IDriveItem>({
      id: 'pdf',
      name: '1.pdf',
      mimeType: 'application/pdf',
      modifiedTime: null,
      size: 13,
    }),
  ]);
  analysis.selectSources.mockResolvedValue(true);
  const service = new ArchitectQuotationService(
    files,
    projects,
    transactions,
    analysis,
    intakes,
  );
  return { service, event, files, analysis, tx, intakes };
}
it('starts analysis for the explicit selection in a project folder and deduplicates a repeated request', async () => {
  const { service, event, files, analysis, tx, intakes } = setup();
  await expect(service.generateFromPlans(event)).resolves.toBe(true);
  expect(files.existingFilesInFolder.mock.calls[0]).toEqual([
    'p',
    'custom-folder',
    ['pdf', 'png'],
  ]);
  expect(analysis.selectSources.mock.calls[0]).toEqual([
    'p',
    ['pdf', 'png'],
    tx,
  ]);
  expect(analysis.queueNewFiles.mock.calls[0]).toEqual([
    'p',
    event.actor.id,
    tx,
  ]);
  const fingerprint = intakes.rememberSources.mock.calls[0][1];
  intakes.get.mockResolvedValue(
    mock<ICommercialIntake>({ sourceFingerprint: fingerprint }),
  );
  analysis.selectSources.mockResolvedValue(false);
  await expect(service.generateFromPlans(event)).resolves.toBe(true);
  expect(analysis.queueNewFiles.mock.calls).toHaveLength(1);
});
it('requires generation permission before reading source files', async () => {
  const { service, event, files } = setup();
  await expect(
    service.generateFromPlans({ ...event, actor: authorizedUser([]) }),
  ).rejects.toMatchObject({ status: 403 });
  expect(files.existingFilesInFolder.mock.calls).toHaveLength(0);
});
it('rejects a selection containing an unsupported file before creating a draft', async () => {
  const { service, event, files, analysis } = setup();
  files.existingFilesInFolder.mockResolvedValue([
    mock<IDriveItem>({ mimeType: 'text/plain' }),
  ]);
  await expect(service.generateFromPlans(event)).resolves.toBe(false);
  expect(analysis.selectSources.mock.calls).toHaveLength(0);
});
