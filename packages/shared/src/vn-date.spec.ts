import { isoDateRange, vietnamDate, vietnamGreeting, vietnamWeekday } from './vn-date.js';

describe('isoDateRange', () => {
  it('liệt kê đủ ngày, kể cả hai đầu và qua tháng', () => {
    expect(isoDateRange('2026-11-29', '2026-12-02')).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });

  it('kỳ 7 ngày của UAS7 có đúng 7 ngày; đầu sau cuối → rỗng', () => {
    expect(isoDateRange('2026-12-10', '2026-12-16')).toHaveLength(7);
    expect(isoDateRange('2026-12-16', '2026-12-10')).toEqual([]);
  });
});

describe('vietnamDate (D-B23, MT-91)', () => {
  it('17:00 UTC ngày D là 00:00 ngày D+1 giờ Việt Nam', () => {
    expect(vietnamDate(new Date('2026-11-14T16:59:59.999Z'))).toBe('2026-11-14');
    expect(vietnamDate(new Date('2026-11-14T17:00:00.000Z'))).toBe('2026-11-15');
  });

  it('qua năm mới theo giờ Việt Nam', () => {
    expect(vietnamDate(new Date('2026-12-31T17:00:00.000Z'))).toBe('2027-01-01');
  });

  it('không truyền thời điểm → hôm nay theo đồng hồ hiện tại', () => {
    vi.useFakeTimers({ now: new Date('2026-11-15T20:00:00.000Z') });
    try {
      expect(vietnamDate()).toBe('2026-11-16');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('vietnamWeekday', () => {
  it.each([
    ['2026-12-13', 'Chủ nhật'],
    ['2026-12-14', 'Thứ Hai'],
    ['2026-12-16', 'Thứ Tư'],
    ['2026-12-19', 'Thứ Bảy'],
  ])('%s → %s', (isoDate, label) => {
    expect(vietnamWeekday(isoDate)).toBe(label);
  });
});

describe('vietnamGreeting (giờ Việt Nam = UTC+7)', () => {
  it.each([
    ['2026-12-15T21:00:00.000Z', 'Chào buổi sáng'], // 04:00
    ['2026-12-16T03:59:00.000Z', 'Chào buổi sáng'], // 10:59
    ['2026-12-16T04:00:00.000Z', 'Chào buổi trưa'], // 11:00
    ['2026-12-16T06:00:00.000Z', 'Chào buổi chiều'], // 13:00
    ['2026-12-16T11:00:00.000Z', 'Chào buổi tối'], // 18:00
    ['2026-12-16T20:30:00.000Z', 'Chào buổi tối'], // 03:30
  ])('%s → %s', (iso, greeting) => {
    expect(vietnamGreeting(new Date(iso))).toBe(greeting);
  });
});
