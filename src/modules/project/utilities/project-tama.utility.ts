import { ProjectTamaDto } from '../dto/project-tama.dto';
import { IProject } from '../interfaces/project.interface';

type TTamaChanges = Partial<Pick<IProject, 'isTama' | 'tamaNotes'>>;

// A project that is not TAMA keeps no TAMA rules note.
export const resolveTamaChanges = (
  values: ProjectTamaDto,
  current: Pick<IProject, 'isTama' | 'tamaNotes'>,
): TTamaChanges => {
  if (!('isTama' in values) && !('tamaNotes' in values)) {
    return {};
  }
  const isTama = values.isTama ?? current.isTama;
  const notes =
    'tamaNotes' in values ? (values.tamaNotes ?? null) : current.tamaNotes;
  return {
    isTama,
    tamaNotes: isTama ? notes?.trim() || null : null,
  };
};
