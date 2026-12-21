import { App, ConfigProvider } from 'antd';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { chronicVisit } from '../../../test/clinical-fixture';
import { errorResponse, okResponse, renderApp, seedSession } from '../../../test/helpers';
import { AddVisitModal } from './AddVisitModal';

const BASE = 'http://localhost:3000/api/v1';

const ROOMS = [{ id: '2', name: 'Phòng khám 2', branch_id: '1' }];
const BRANCHES = [{ id: '1', name: 'Chi nhánh dev', address: null, phone: null }];

type Call = { method: string; url: string; body?: string };

function Harness({ canScoreAas7 }: { canScoreAas7: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Mở hộp
      </button>
      <AddVisitModal
        recordId={12}
        canScoreAas7={canScoreAas7}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function setup(
  post: () => Response = () => okResponse(chronicVisit({ visit_number: 3 })),
  canScoreAas7 = false,
  patch: () => Response | Promise<Response> = () => okResponse(chronicVisit()),
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const call = { method: init.method ?? 'GET', url, body: init.body as string | undefined };
      calls.push(call);
      const route = `${call.method} ${url.replace(BASE, '').split('?')[0]}`;
      if (route === 'POST /medical_records/12/visits') return Promise.resolve(post());
      if (route === 'PATCH /visits/31') return Promise.resolve(patch());
      if (route === 'GET /rooms') return Promise.resolve(okResponse(ROOMS));
      return Promise.resolve(okResponse(BRANCHES));
    }),
  );
  seedSession();
  renderApp(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <Harness canScoreAas7={canScoreAas7} />
      </App>
    </ConfigProvider>,
  );
  return calls;
}

const posts = (calls: Call[]) =>
  calls
    .filter((call) => call.method === 'POST')
    .map((call) => ({ url: call.url.replace(BASE, ''), body: JSON.parse(call.body ?? '{}') }));

describe('AddVisitModal (spec B, mục 8.7)', () => {
  it('khi có quyền nhập AAS7, vẫn thêm được phiên chưa chấm mà không gửi PATCH', async () => {
    const user = userEvent.setup();
    const calls = setup(undefined, true);
    await user.click(screen.getByRole('button', { name: 'Mở hộp' }));
    expect(await screen.findByLabelText(/Điểm hoạt lực phù mạch AAS7/)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Thêm phiên khám' }));
    expect(await screen.findByText('Đã thêm phiên khám')).toBeInTheDocument();
    expect(posts(calls)).toEqual([{ url: '/medical_records/12/visits', body: {} }]);
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
  });

  it('chặn số âm, thập phân và quá 105 trước khi tạo, nhận điểm 0 và lưu đúng phiên mới', async () => {
    const user = userEvent.setup();
    const calls = setup(undefined, true);
    await user.click(screen.getByRole('button', { name: 'Mở hộp' }));
    const input = await screen.findByLabelText(/Điểm hoạt lực phù mạch AAS7/);
    const submit = screen.getByRole('button', { name: 'Thêm phiên khám' });
    for (const value of ['-1', '106', '1.5', '1,5']) {
      await user.clear(input);
      await user.type(input, value);
      await user.click(submit);
      expect(await screen.findByText('Nhập số nguyên từ 0 đến 105')).toBeInTheDocument();
      expect(input).toHaveValue(value);
      expect(posts(calls)).toHaveLength(0);
    }
    await user.clear(input);
    await user.type(input, '0');
    await user.click(submit);
    expect(await screen.findByText('Đã thêm phiên khám và lưu điểm AAS7')).toBeInTheDocument();
    expect(posts(calls)).toEqual([{ url: '/medical_records/12/visits', body: {} }]);
    expect(calls.filter((call) => call.method === 'PATCH')).toEqual([
      {
        method: 'PATCH',
        url: BASE + '/visits/31',
        body: JSON.stringify({ chronic: { aas7_score: 0 } }),
      },
    ]);
  });

  it('lỗi lưu AAS7 sau khi tạo phiên chỉ gửi lại PATCH, khoá đóng hộp trong lúc lưu', async () => {
    const user = userEvent.setup();
    let finish!: (response: Response) => void;
    const first = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const patch = vi
      .fn()
      .mockImplementationOnce(() => first)
      .mockImplementation(() => okResponse(chronicVisit()));
    const calls = setup(undefined, true, patch);
    await user.click(screen.getByRole('button', { name: 'Mở hộp' }));
    const input = await screen.findByLabelText(/Điểm hoạt lực phù mạch AAS7/);
    await user.type(input, '105');
    await user.click(screen.getByRole('button', { name: 'Thêm phiên khám' }));
    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Huỷ' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    finish(errorResponse(500, '9999'));
    expect(
      await screen.findByText(/Đã tạo phiên khám lần 3, chưa lưu được điểm AAS7/),
    ).toBeInTheDocument();
    expect(input).toHaveValue('105');
    expect(screen.queryByLabelText('Phòng khám')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Lưu điểm AAS7' }));
    expect(await screen.findByText('Đã lưu điểm AAS7')).toBeInTheDocument();
    expect(posts(calls)).toHaveLength(1);
    expect(calls.filter((call) => call.method === 'PATCH')).toEqual(
      Array(2).fill({
        method: 'PATCH',
        url: BASE + '/visits/31',
        body: JSON.stringify({ chronic: { aas7_score: 105 } }),
      }),
    );
  });

  it('không chọn phòng: POST /medical_records/:id/visits với body rỗng (ngày khám = hôm nay của API)', async () => {
    const user = userEvent.setup();
    const calls = setup();
    await user.click(screen.getByRole('button', { name: 'Mở hộp' }));
    expect(await screen.findByText(/ngày khám hôm nay/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/AAS7/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thêm phiên khám' }));
    expect(await screen.findByText('Đã thêm phiên khám')).toBeInTheDocument();
    expect(posts(calls)).toEqual([{ url: '/medical_records/12/visits', body: {} }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('chọn phòng: gửi room_id (MT-115)', async () => {
    const user = userEvent.setup();
    const calls = setup();
    await user.click(screen.getByRole('button', { name: 'Mở hộp' }));
    await user.click(await screen.findByLabelText('Phòng khám'));
    const options = await screen.findAllByTitle('Phòng khám 2 · Chi nhánh dev');
    await user.click(options[options.length - 1]!);
    await user.click(screen.getByRole('button', { name: 'Thêm phiên khám' }));
    await waitFor(() =>
      expect(posts(calls)).toEqual([{ url: '/medical_records/12/visits', body: { room_id: 2 } }]),
    );
  });

  it('lỗi API (3105): báo bằng describeError, hộp vẫn mở', async () => {
    const user = userEvent.setup();
    setup(() => errorResponse(403, '3105'));
    await user.click(screen.getByRole('button', { name: 'Mở hộp' }));
    await user.click(await screen.findByRole('button', { name: 'Thêm phiên khám' }));
    expect(await screen.findByText('Bác sĩ không phụ trách bệnh án này')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
