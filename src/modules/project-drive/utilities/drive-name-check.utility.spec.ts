import {
  rankFolders,
  reportFolderNames,
  scoreFolderForProject,
} from './drive-name-check.utility';

describe('reportFolderNames', () => {
  it('uses a close name as is and keeps the rest apart', () => {
    const report = reportFolderNames(
      ['01 הצעות', '02 תוכניות', '03 הזמנות'],
      ['01 הצעות', 'תוכניות', 'שונות'],
    );
    expect(report.similar).toEqual([
      { existing: 'תוכניות', standard: '02 תוכניות' },
    ]);
    expect(report.missing).toEqual(['03 הזמנות']);
    expect(report.other).toEqual(['שונות']);
  });

  it('is clean when every standard folder exists', () => {
    expect(reportFolderNames(['א'], ['א'])).toEqual({
      missing: [],
      similar: [],
      other: [],
    });
  });
});

describe('rankFolders', () => {
  const project = { name: 'הרב קוק 5', customerName: 'משפחת כהן' };
  const folders = [
    { id: '1', name: 'משפחת כהן - הרב קוק 5' },
    { id: '2', name: 'משפחת כהן - ביאליק 2' },
    { id: '3', name: 'לוי' },
  ];

  it('scores the whole project name highest and ignores unrelated folders', () => {
    expect(scoreFolderForProject(project, folders[0].name)).toBe(3);
    expect(scoreFolderForProject(project, folders[1].name)).toBe(2);
    expect(scoreFolderForProject(project, folders[2].name)).toBe(0);
  });

  it('marks a best match only when it clearly wins', () => {
    const ranked = rankFolders(project, folders);
    expect(ranked.best?.id).toBe('1');
    expect(ranked.candidates.map((c) => c.id)).toEqual(['1', '2']);
    const tie = rankFolders(project, [
      folders[1],
      { id: '4', name: 'משפחת כהן - דיזנגוף 9' },
    ]);
    expect(tie.best).toBeNull();
  });
});
