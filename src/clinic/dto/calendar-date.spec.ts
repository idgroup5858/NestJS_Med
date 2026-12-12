import { isCalendarDate } from './common.dto';

describe('isCalendarDate', () => {
  it('accepts real dates', () => {
    for (const d of ['1990-05-15', '2024-02-29', '2026-12-31', '1900-01-01', '2100-12-31']) expect(isCalendarDate(d)).toBe(true);
  });

  it('rejects impossible dates, other formats and out-of-range years', () => {
    for (const d of ['2026-02-29', '1990-02-30', '2026-13-01', '2026-00-10', '2026-04-31', '2026-1-5', '20260101', '1899-12-31', '2101-01-01', '', null, 19900515])
      expect(isCalendarDate(d)).toBe(false);
  });
});
