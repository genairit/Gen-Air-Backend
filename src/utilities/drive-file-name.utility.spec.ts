import {
  toSafeFileName,
  buildVersionedPdfName,
} from './drive-file-name.utility';

describe('drive file names', () => {
  it('replaces characters Drive and file systems reject', () => {
    expect(toSafeFileName(' a/b:c*  d ')).toBe('a b c d');
  });

  it('builds a versioned PDF name from the document name', () => {
    expect(
      buildVersionedPdfName({
        name: 'מגדל/A',
        version: 3,
        documentTitle: 'כתב רכש',
      }),
    ).toBe('מגדל A - כתב רכש - גרסה 3.pdf');
  });

  it('falls back to the document title when the name is empty', () => {
    expect(
      buildVersionedPdfName({
        name: ' / ',
        version: 1,
        documentTitle: 'כתב רכש',
      }),
    ).toBe('כתב רכש - כתב רכש - גרסה 1.pdf');
  });
});
