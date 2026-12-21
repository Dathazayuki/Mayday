import { screen, within } from '@testing-library/react';
import { errorResponse, okResponse, renderApp, seedSession } from '../../test/helpers';
import { Aas7DiaryPanel } from './Aas7DiaryPanel';

const BASE = 'http://localhost:3000/api/v1';

const WEEK = {
  patient_id: '7',
  start_date: '2026-12-14',
  end_date: '2026-12-20',
  week_score: '20',
  severity_label: 'Nhẹ',
  completed_days: '3',
  swelling_days: '2',
};

const makeRow = (
  date: string,
  hasSwelling: boolean,
  dailyScore: number,
  onset: string | null = null,
) => ({
  id: date,
  aas7_id: date,
  patient_id: '7',
  medical_record_id: '101',
  score_date: date,
  has_swelling: hasSwelling,
  onset_time: onset,
  discomfort_score: hasSwelling ? 2 : null,
  activity_impact_score: hasSwelling ? 1 : null,
  appearance_impact_score: hasSwelling ? 3 : null,
  overall_severity_score: hasSwelling ? 2 : null,
  daily_score: dailyScore,
  created_at: '',
  updated_at: '',
});

function setup(routes: Record<string, () => Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const handler = routes[url.replace(BASE, '').split('?')[0]];
      return Promise.resolve(handler ? handler() : okResponse({}));
    }),
  );
  seedSession();
  renderApp(<Aas7DiaryPanel patientId={7} />);
}

describe('Aas7DiaryPanel', () => {
  it('hiện tổng tuần x/84, mức độ, số ngày đã chấm, số ngày phù mạch và kỳ tính', async () => {
    setup({
      '/aas7-scores/week/7': () => okResponse(WEEK),
      '/aas7-scores/patient/7': () => okResponse([]),
    });
    expect(await screen.findByText('20/84')).toBeInTheDocument();
    expect(screen.getByText('Nhẹ')).toBeInTheDocument();
    expect(screen.getByText('3/7')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('14/12/2026 → 20/12/2026')).toBeInTheDocument();
  });

  it('hiện bảng lịch sử với cột phù mạch, thời điểm và điểm từng ngày', async () => {
    setup({
      '/aas7-scores/week/7': () => okResponse(WEEK),
      '/aas7-scores/patient/7': () =>
        okResponse([makeRow('2026-12-20', true, 8, 'Sáng'), makeRow('2026-12-19', false, 0)]),
    });
    const table = await screen.findByRole('table');
    for (const label of [
      'Ngày',
      'Phù mạch',
      'Thời điểm',
      'Khó chịu',
      'Hạn chế HĐ',
      'Ngoại hình',
      'Độ nặng',
      'Tổng ngày',
    ]) {
      expect(within(table).getByRole('columnheader', { name: label })).toBeInTheDocument();
    }
    const row = (await within(table).findByText('20/12/2026')).closest('tr')!;
    expect(within(row).getByText('Có')).toBeInTheDocument();
    expect(within(row).getByText('Sáng')).toBeInTheDocument();
    expect(within(row).getByText('8')).toBeInTheDocument();
  });

  it('chưa ghi nhật ký: hiện trạng thái trống', async () => {
    setup({
      '/aas7-scores/week/7': () =>
        okResponse({
          ...WEEK,
          week_score: '0',
          completed_days: '0',
          swelling_days: '0',
          severity_label: 'Không có',
        }),
      '/aas7-scores/patient/7': () => okResponse([]),
    });
    expect(await screen.findByText('Bệnh nhân chưa ghi nhật ký AAS7')).toBeInTheDocument();
  });

  it('gộp lỗi trùng nhau từ hai truy vấn', async () => {
    setup({
      '/aas7-scores/week/7': () => errorResponse(403, '3106'),
      '/aas7-scores/patient/7': () => errorResponse(403, '3106'),
    });
    const alerts = await screen.findAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent('Bệnh nhân không được xem dữ liệu người khác');
  });
});
