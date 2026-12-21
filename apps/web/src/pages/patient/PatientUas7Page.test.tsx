import { vietnamDate, type CreateUas7ScoreRequest } from '@drmayday/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, seedSession, okResponse, errorResponse } from '../../test/helpers';
import { PatientUas7Page } from './PatientUas7Page';

function setup(mode: 'new' | 'sent' | 'blocked' | 'duplicate' | 'offline') {
  const today = vietnamDate();
  const entry = {
    patient_id: '1',
    medical_record_id: '58',
    score_date: today,
    iss7: '0',
    hss7: '2',
    daily_score: '2',
    updated_at: today,
  };
  const requests: CreateUas7ScoreRequest[] = [];
  let submitted = mode === 'sent';
  let checked = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      if (url.includes('/uas7-scores/eligibility?record_source=clinical')) {
        const blocked = mode === 'blocked' && !checked;
        checked = true;
        return okResponse(
          blocked ? { eligible: 'false' } : { eligible: 'true', medical_record_id: '58' },
        );
      }
      if (url.endsWith('/uas7-scores/patient/1')) return okResponse(submitted ? [entry] : []);
      if (url.endsWith('/uas7-scores/week/1'))
        return okResponse({
          week_score: submitted ? '2' : '0',
          completed_days: submitted ? '1' : '0',
          severity_label: 'Nhẹ',
          start_date: today,
          end_date: today,
          patient_id: '1',
        });
      if (url.endsWith('/uas7-scores') && init.method === 'POST') {
        requests.push(JSON.parse(init.body as string));
        if (mode === 'offline') return errorResponse(500, '9999');
        submitted = true;
        return mode === 'duplicate' ? errorResponse(409, '5002') : okResponse([entry]);
      }
      return errorResponse(404, '2003');
    }),
  );
  seedSession();
  renderApp(<PatientUas7Page />);
  return requests;
}

async function enterScore() {
  const user = userEvent.setup();
  const button = await screen.findByRole('button', { name: 'Gửi điểm' });
  expect(button).toBeDisabled();
  await user.click(
    within(screen.getByRole('group', { name: 'Điểm sẩn' })).getByRole('radio', {
      name: /Không có/,
    }),
  );
  expect(button).toBeDisabled();
  await user.click(
    within(screen.getByRole('group', { name: 'Điểm ngứa' })).getByRole('radio', { name: /Vừa/ }),
  );
  expect(screen.getByText('Tổng hôm nay 2/6')).toBeInTheDocument();
  await user.click(button);
}

describe('Nhật ký UAS7 của bệnh nhân', () => {
  it('ghi đúng bệnh án đủ điều kiện, giữ điểm 0 và làm mới tổng tuần', async () => {
    const requests = setup('new');
    await enterScore();
    expect(await screen.findByText('Bạn đã chấm điểm hôm nay')).toBeInTheDocument();
    expect(await screen.findByText('2/42')).toBeInTheDocument();
    expect(requests).toEqual([
      {
        medical_record_id: '58',
        record_source: 'clinical',
        score_date: vietnamDate(),
        iss7: '0',
        hss7: '2',
      },
    ]);
    expect(screen.queryByRole('button', { name: 'Gửi điểm' })).not.toBeInTheDocument();
  });
  it('đã gửi ở thiết bị khác, nạp lại lịch sử khi nhận 5002', async () => {
    const requests = setup('duplicate');
    await enterScore();
    expect(await screen.findByText('Bạn đã chấm điểm hôm nay')).toBeInTheDocument();
    expect(requests).toHaveLength(1);
  });
  it('không cho gửi lại khi hôm nay đã có điểm', async () => {
    const requests = setup('sent');
    await screen.findByText('Bạn đã chấm điểm hôm nay');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });
  it('không cho người chưa đủ điều kiện chấm điểm', async () => {
    const requests = setup('blocked');
    await screen.findByText(/Bạn cần có bệnh án/);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });
  it('cho kiểm tra lại nếu bác sĩ vừa tiếp nhận bệnh án', async () => {
    setup('blocked');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Kiểm tra lại' }));
    expect(await screen.findByRole('button', { name: 'Gửi điểm' })).toBeDisabled();
  });
  it('gửi lỗi vẫn giữ lựa chọn và không tự gửi lại', async () => {
    const requests = setup('offline');
    await enterScore();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Tổng hôm nay 2/6')).toBeInTheDocument();
    expect(requests).toHaveLength(1);
  });
});
