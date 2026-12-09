/** Folder-name checks of the prototype Drive screen: loose name match, standard-name report, folder ranking. */

export const looseName = (name: string): string =>
  name.replace(/[\s_\-–]+/g, '').toLowerCase();

export interface IFolderNameReport {
  /** Folders that are not in the standard; `existing` names are the ones to look at. */
  other: string[];
  missing: string[];
  /** A folder with a name close to a standard one: used as is, nothing renamed in Drive. */
  similar: { existing: string; standard: string }[];
}

export const reportFolderNames = (
  expected: readonly string[],
  existing: readonly string[],
): IFolderNameReport => {
  const missing = expected.filter((name) => !existing.includes(name));
  const extra = existing.filter((name) => !expected.includes(name));
  const used = new Set<string>();
  const similar: IFolderNameReport['similar'] = [];
  for (const name of extra) {
    const loose = looseName(name);
    const standard = missing.find((candidate) => {
      if (used.has(candidate)) {
        return false;
      }
      const target = looseName(candidate);

      return (
        target === loose ||
        (loose.length > 2 && (target.includes(loose) || loose.includes(target)))
      );
    });
    if (standard) {
      used.add(standard);
      similar.push({ existing: name, standard });
    }
  }
  const matched = new Set(similar.map((entry) => entry.existing));

  return {
    missing: missing.filter((name) => !used.has(name)),
    similar,
    other: extra.filter((name) => !matched.has(name)),
  };
};

const MIN_TOKEN = 3;
const WHOLE_NAME_SCORE = 3;
const CUSTOMER_SCORE = 2;

const tokens = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[\s\-–_,.()/\\]+/)
    .filter((token) => token.length >= MIN_TOKEN);

/** 3 = the folder holds the whole project name, 2 = the customer's name, 1 = a shared word, 0 = nothing. */
export const scoreFolderForProject = (
  project: { name: string; customerName: string | null },
  folderName: string,
): number => {
  const folder = looseName(folderName);
  const name = looseName(project.name);
  if (name.length >= MIN_TOKEN && folder.includes(name)) {
    return WHOLE_NAME_SCORE;
  }
  const customer = looseName(project.customerName ?? '');
  if (customer.length >= MIN_TOKEN && folder.includes(customer)) {
    return CUSTOMER_SCORE;
  }
  const folderTokens = new Set(tokens(folderName));
  const shared = [
    ...tokens(project.name),
    ...tokens(project.customerName ?? ''),
  ].some((token) => folderTokens.has(token));

  return shared ? 1 : 0;
};

export interface IFolderCandidate {
  id: string;
  name: string;
  score: number;
}

/** Top folders for a project; `best` is set only when it clearly beats the runner-up (prototype bulk link). */
export const rankFolders = (
  project: { name: string; customerName: string | null },
  folders: readonly { id: string; name: string }[],
  limit = 5,
): { candidates: IFolderCandidate[]; best: IFolderCandidate | null } => {
  const candidates = folders
    .map((folder) => ({
      ...folder,
      score: scoreFolderForProject(project, folder.name),
    }))
    .filter((folder) => folder.score >= 1)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'he'))
    .slice(0, limit);
  const [first, second] = candidates;
  const best =
    first &&
    first.score >= CUSTOMER_SCORE &&
    (!second || first.score > second.score)
      ? first
      : null;

  return { candidates, best };
};
