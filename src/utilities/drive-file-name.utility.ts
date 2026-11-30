interface IVersionedPdfName {
  name: string;
  version: number;
  documentTitle: string;
}

// eslint-disable-next-line no-control-regex
const FORBIDDEN_FILE_NAME_CHARACTERS = /[\\/:*?"<>|\u0000-\u001f]/g;

export const toSafeFileName = (name: string): string =>
  name.replace(FORBIDDEN_FILE_NAME_CHARACTERS, ' ').replace(/\s+/g, ' ').trim();

export const buildVersionedPdfName = ({
  name,
  version,
  documentTitle,
}: IVersionedPdfName): string =>
  `${toSafeFileName(name) || documentTitle} - ${documentTitle} - גרסה ${version}.pdf`;
