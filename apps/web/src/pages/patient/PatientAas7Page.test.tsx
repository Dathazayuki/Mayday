import { AAS7_FIELD_LABELS, vietnamDate } from '@drmayday/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { okResponse, renderApp } from '../../test/helpers';
import { PatientAas7Page } from './PatientAas7Page';

const BASE = 'http://localhost:3000/api/v1';

const TODAY = vietnamDate();

const WEEK = {
  patient_id: '7',
  start_date: TODAY,
  end_date: TODAY,
  week_score: '0',
  severity_label: 'Không có',
  completed_days: '0',
  swelling_days: '0',
};

function setup(routes: Record<string, (body?: string) => Response>) {
  const calls: { method: string; path: string; body?: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const path = url.replace(BASE, '').split('?')[0];
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : undefined;
      calls.push({ method, path, body });
      const key = `${method} ${path}`;
      const handler = routes[key] ?? routes[path];
      return Promise.resolve(handler ? handler(body) : okResponse({}));
    }),
  );
  localStorage.setItem('drmayday.token', 'jwt-token');
  localStorage.setItem(
    'drmayday.user',
    JSON.stringify({
      user_id: '7',
      full_name: 'Lê Thị Mai',
      phone: '0912345679',
      role_id: '4',
    }),
  );
  renderApp(<PatientAas7Page />);
  return calls;
}

describe('PatientAas7Page', () => {
  it('hiện thông báo khi chưa đủ điều kiện chấm điểm', async () => {
    setup({
      'GET /aas7-scores/eligibility': () => okResponse({ eligible: 'false', medical_record_id: null }),
    });
    expect(
      await screen.findByText('Bạn cần có bệnh án đang điều trị để chấm điểm AAS7'),
    ).toBeInTheDocument();
  });

  it('gửi bản ghi không có đợt sưng phù', async () => {
    const user = userEvent.setup();
    const calls = setup({
      'GET /aas7-scores/eligibility': () => okResponse({ eligible: 'true', medical_record_id: '101' }),
      'GET /aas7-scores/patient/7': () => okResponse([]),
      'GET /aas7-scores/week/7': () => okResponse(WEEK),
      'POST /aas7-scores': () =>
        okResponse({
          id: '1',
          aas7_id: '1',
          patient_id: '7',
          medical_record_id: '101',
          score_date: TODAY,
          has_swelling: false,
          onset_time: null,
          discomfort_score: null,
          activity_impact_score: null,
          appearance_impact_score: null,
          overall_severity_score: null,
          daily_score: 0,
          created_at: '',
          updated_at: '',
        }),
    });

    const submitBtn = await screen.findByRole('button', { name: 'Gửi điểm AAS7' });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.path === '/aas7-scores')).toBe(true);
    });
    const post = calls.find((c) => c.method === 'POST' && c.path === '/aas7-scores')!;
    expect(JSON.parse(post.body!)).toEqual({
      medical_record_id: '101',
      score_date: TODAY,
      has_swelling: false,
      onset_time: null,
      discomfort_score: null,
      activity_impact_score: null,
      appearance_impact_score: null,
      overall_severity_score: null,
    });
    expect(await screen.findByText('Bạn đã chấm điểm AAS7 hôm nay')).toBeInTheDocument();
  });

  it('bật có đợt sưng phù sẽ hiện 4 mục điểm và ô thời điểm', async () => {
    const user = userEvent.setup();
    setup({
      'GET /aas7-scores/eligibility': () => okResponse({ eligible: 'true', medical_record_id: '101' }),
      'GET /aas7-scores/patient/7': () => okResponse([]),
      'GET /aas7-scores/week/7': () => okResponse(WEEK),
    });

    const yesRadio = await screen.findByLabelText('Có đợt sưng phù (phù mạch)');
    await user.click(yesRadio);
    expect(screen.getByLabelText('Thời điểm xuất hiện / kéo dài')).toBeInTheDocument();
    for (const label of Object.values(AAS7_FIELD_LABELS)) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
  });

  it('đã chấm hôm nay: hiện trạng thái thành công và không hiện form', async () => {
    setup({
      'GET /aas7-scores/eligibility': () => okResponse({ eligible: 'true', medical_record_id: '101' }),
      'GET /aas7-scores/week/7': () => okResponse({ ...WEEK, week_score: '8', completed_days: '1', swelling_days: '1' }),
      'GET /aas7-scores/patient/7': () =>
        okResponse([
          {
            id: '1',
            aas7_id: '1',
            patient_id: '7',
            medical_record_id: '101',
            score_date: TODAY,
            has_swelling: true,
            onset_time: 'Tối',
            discomfort_score: 2,
            activity_impact_score: 2,
            appearance_impact_score: 2,
            overall_severity_score: 2,
            daily_score: 8,
            created_at: '',
            updated_at: '',
          },
        ]),
    });

    expect(await screen.findByText('Bạn đã chấm điểm AAS7 hôm nay')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gửi điểm AAS7' })).toBeNull();
  });
});
