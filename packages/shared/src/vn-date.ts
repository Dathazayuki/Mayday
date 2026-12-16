/** Múi giờ dùng cho "hôm nay" của B: ngày khám mặc định, phiên hôm nay (D-B23, MT-91). */
export const VIETNAM_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const DAY_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: VIETNAM_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Ngày `YYYY-MM-DD` theo giờ Việt Nam của thời điểm `instant` (mặc định: bây giờ). Dùng Intl, không thêm thư viện. */
export function vietnamDate(instant: Date = new Date()): string {
  const parts = Object.fromEntries(
    DAY_FORMAT.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const WEEKDAY_LABELS = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
] as const;

/** Tên thứ của ngày `YYYY-MM-DD` ("Thứ Hai" … "Chủ nhật"); tính theo UTC nên không lệch múi giờ. */
export function vietnamWeekday(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return WEEKDAY_LABELS[new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()]!;
}

/** Các ngày `YYYY-MM-DD` từ `start` tới `end` (cả hai đầu), tính theo UTC nên không lệch múi giờ. */
export function isoDateRange(start: string, end: string): string[] {
  const toUtc = (isoDate: string) => {
    const [year, month, day] = isoDate.split('-').map(Number);
    return Date.UTC(year!, month! - 1, day!);
  };
  const days: string[] = [];
  for (let time = toUtc(start); time <= toUtc(end); time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

const HOUR_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: VIETNAM_TIME_ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

/** Lời chào theo buổi giờ Việt Nam: sáng 4–10h, trưa 11–12h, chiều 13–17h, còn lại là tối. */
export function vietnamGreeting(instant: Date = new Date()): string {
  const hour = Number(HOUR_FORMAT.format(instant));
  if (hour >= 4 && hour < 11) return 'Chào buổi sáng';
  if (hour >= 11 && hour < 13) return 'Chào buổi trưa';
  if (hour >= 13 && hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}
