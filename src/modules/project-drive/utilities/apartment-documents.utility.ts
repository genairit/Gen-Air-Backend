import type {
  IApartmentDocuments,
  IApartmentDocumentLink,
} from '@Modules/project/interfaces/project.interface';

import type { IDriveTreeFile } from '@Interfaces/google-drive.interface';

const PDF_MIME_TYPE = 'application/pdf';
const DRIVE_FILE_URL = 'https://drive.google.com/open?id=';
const NUMBERED_PREFIX = /^[\d\s._-]+/;
const PATH_SEPARATOR = '/';
const EXTENSION = /\.pdf$/i;

const FOLDER_KINDS: ReadonlyMap<string, keyof IApartmentDocuments> = new Map([
  ['הצעות מחיר', 'quotations'],
  ['הזמנה לביצוע', 'orders'],
  ['pdf', 'plans'],
]);

const normalizeFolderName = (name: string): string =>
  name.replace(NUMBERED_PREFIX, '').trim().toLowerCase();

const toDocumentKind = (
  folderPath: string,
): keyof IApartmentDocuments | null => {
  const [topFolder = ''] = folderPath.split(PATH_SEPARATOR);

  return FOLDER_KINDS.get(normalizeFolderName(topFolder)) ?? null;
};

const toLink = (file: IDriveTreeFile): IApartmentDocumentLink => ({
  label: file.name.replace(EXTENSION, ''),
  url: `${DRIVE_FILE_URL}${encodeURIComponent(file.id)}`,
});

const modifiedAt = (file: IDriveTreeFile): number =>
  file.modifiedTime?.getTime() ?? 0;

export const groupApartmentDocuments = (
  files: IDriveTreeFile[],
): IApartmentDocuments => {
  const documents: IApartmentDocuments = {
    plans: [],
    orders: [],
    quotations: [],
  };
  const newestFirst = [...files].sort((a, b) => modifiedAt(b) - modifiedAt(a));

  for (const file of newestFirst) {
    const kind =
      file.mimeType === PDF_MIME_TYPE ? toDocumentKind(file.folderPath) : null;
    if (kind) {
      documents[kind].push(toLink(file));
    }
  }

  return documents;
};
