import { resolveStageNote } from './project-stage-note.utility';
import { PROJECT_STATUS_IDS } from '@Constants/project-status.constant';

describe('resolveStageNote', () => {
  it.each([
    PROJECT_STATUS_IDS.NOT_STARTED,
    PROJECT_STATUS_IDS.IN_PROGRESS,
    PROJECT_STATUS_IDS.APPROVED_STANDARD,
  ])('keeps the note optional for %s and stores blank as null', (toStageId) => {
    expect(resolveStageNote({ toStageId, note: null })).toBeNull();
    expect(resolveStageNote({ toStageId, note: '' })).toBeNull();
    expect(resolveStageNote({ toStageId, note: '   ' })).toBeNull();
  });
});
