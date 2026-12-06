import { groupApartmentDocuments } from './apartment-documents.utility';
import type { IDriveTreeFile } from '@Interfaces/google-drive.interface';

const file = (
  id: string,
  name: string,
  folderPath: string,
  modified: string,
  mimeType = 'application/pdf',
): IDriveTreeFile => ({
  id,
  name,
  mimeType,
  folderPath,
  isFolder: false,
  size: 1,
  md5Checksum: null,
  webViewLink: null,
  modifiedTime: new Date(modified),
});

describe('groupApartmentDocuments', () => {
  it('sorts quotation, order and plan PDFs by folder, newest first', () => {
    const documents = groupApartmentDocuments([
      file('q1', 'הצעה ראשונה.pdf', 'הצעות מחיר', '2026-01-01'),
      file('q2', 'הצעה שנייה.PDF', '02 הצעות מחיר/ישן', '2026-02-01'),
      file('o1', 'אישור הזמנה.pdf', 'הזמנה לביצוע', '2026-03-01'),
      file('p1', 'תוכנית.pdf', 'PDF', '2026-04-01'),
    ]);

    expect(documents.quotations.map((link) => link.label)).toEqual([
      'הצעה שנייה',
      'הצעה ראשונה',
    ]);
    expect(documents.orders).toEqual([
      { label: 'אישור הזמנה', url: 'https://drive.google.com/open?id=o1' },
    ]);
    expect(documents.plans).toHaveLength(1);
  });

  it('ignores other folders, the quote archive and non-PDF files', () => {
    const documents = groupApartmentDocuments([
      file('a', 'a.pdf', 'ארכיון הצעות מחיר', '2026-01-01'),
      file('b', 'b.pdf', '', '2026-01-01'),
      file('c', 'c.xlsx', 'הצעות מחיר', '2026-01-01', 'application/x-xlsx'),
      file('d', 'd.pdf', 'DWG', '2026-01-01'),
    ]);

    expect(documents).toEqual({ plans: [], orders: [], quotations: [] });
  });
});
