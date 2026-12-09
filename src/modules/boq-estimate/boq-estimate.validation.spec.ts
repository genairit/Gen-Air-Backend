import { validateEstimateData } from './boq-estimate.validation';

describe('validateEstimateData workflow fields', () => {
  it('keeps step, scale, notes and questions', () => {
    const data = validateEstimateData({
      types: [],
      step: 4,
      scale: '1:100',
      notes: 'דגש',
      questions: [{ id: 'q1', title: 'גובה תקרה?', permanent: true }],
    });
    expect(data.step).toBe(4);
    expect(data.questions?.[0]?.permanent).toBe(true);
  });

  it('rejects an unknown step or scale', () => {
    expect(() => validateEstimateData({ types: [], step: 9 })).toThrow();
    expect(() => validateEstimateData({ types: [], scale: '1:20' })).toThrow();
  });
});
