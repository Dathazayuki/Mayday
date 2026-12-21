import { PlusOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import {
  GENDER_OPTIONS,
  LIMIT_DEFAULT,
  PAGE_DEFAULT,
  type Gender,
  type PatientSearchItem,
  type PatientSearchQuery,
} from '@drmayday/shared';
import { Button, Form, Input, InputNumber, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { usePatientSearch } from '../../clinical/patients-api';
import { CompactText } from '../../components/crud/CompactText';
import { EntityTable } from '../../components/crud/EntityTable';
import { QueryErrorAlert } from '../../components/crud/QueryErrorAlert';
import { usePageClamp } from '../../components/crud/use-page-clamp';
import { useEntityModal } from '../../components/crud/use-entity-modal';
import { Page } from '../../layout/Page';
import { Panel, PanelToolbar } from '../../layout/Panel';
import { EMPTY_VALUE } from '../../lib/format-date';
import { AccountBadge } from './patients/AccountBadge';
import { CreatePatientModal } from './patients/CreatePatientModal';
import type { CreatePatientFormValues } from './patients/create-patient-request';
import './patient-list.css';

type Filters = Pick<PatientSearchQuery, 'keyword' | 'gender' | 'min_year' | 'max_year'>;

const GENDER_LABELS = Object.fromEntries(GENDER_OPTIONS.map((o) => [o.value, o.label]));

/** Từ khoá nhập ở Tổng quan chỉ được chuyển qua trạng thái điều hướng, không ghi vào URL. */
export function PatientsPage() {
  const navigate = useNavigate();
  const { state, pathname, search, hash } = useLocation();
  const [keyword] = useState(() =>
    typeof state?.keyword === 'string' ? state.keyword.trim() || undefined : undefined,
  );
  // Chỉ giữ từ khoá trong phiên hiển thị này, kể cả khi dùng nút quay lại sau đăng xuất.
  useEffect(() => {
    if (typeof state?.keyword === 'string') {
      void navigate({ pathname, search, hash }, { replace: true, state: null });
    }
  }, [state, pathname, search, hash, navigate]);

  const [form] = Form.useForm<Filters>();
  const [filters, setFilters] = useState<Filters>({ keyword });
  const [page, setPage] = useState(PAGE_DEFAULT);
  const [limit, setLimit] = useState(LIMIT_DEFAULT);
  const createModal = useEntityModal<CreatePatientFormValues, never>(() => ({}));

  const { data, error, isPending, isPlaceholderData } = usePatientSearch({
    ...filters,
    page,
    limit,
  });

  usePageClamp({ data, isPlaceholderData, page, limit, setPage });

  function resetFilters() {
    form.resetFields();
    form.setFieldValue('keyword', '');
    setFilters({});
    setPage(PAGE_DEFAULT);
  }

  return (
    <Page
      title="Bệnh nhân"
      subtitle={data && !isPlaceholderData ? `${data.total} bệnh nhân` : undefined}
      actions={
        <Button type="primary" icon={<PlusOutlined aria-hidden />} onClick={createModal.openCreate}>
          Thêm bệnh nhân
        </Button>
      }
    >
      <QueryErrorAlert error={error} />
      <Panel flush className="dm-patient-list">
        <PanelToolbar>
          <Form<Filters>
            className="dm-patient-filters"
            form={form}
            layout="vertical"
            name="patient-filters"
            initialValues={{ keyword }}
            onFinish={(values) => {
              setFilters({
                keyword: values.keyword?.trim() || undefined,
                gender: values.gender,
                min_year: values.min_year ?? undefined,
                max_year: values.max_year ?? undefined,
              });
              setPage(PAGE_DEFAULT);
            }}
          >
            <Form.Item label="Từ khoá" name="keyword" className="dm-patient-filters__keyword">
              <Input
                prefix={<SearchOutlined aria-hidden />}
                placeholder="Họ tên hoặc số điện thoại"
                allowClear
              />
            </Form.Item>
            <Form.Item label="Giới tính" name="gender" className="dm-patient-filters__gender">
              <Select<Gender>
                allowClear
                aria-label="Lọc theo giới tính"
                placeholder="Tất cả"
                options={[...GENDER_OPTIONS]}
              />
            </Form.Item>
            <Form.Item label="Từ năm sinh" name="min_year">
              <InputNumber precision={0} controls={false} inputMode="numeric" placeholder="Năm" />
            </Form.Item>
            <Form.Item label="Đến năm sinh" name="max_year">
              <InputNumber precision={0} controls={false} inputMode="numeric" placeholder="Năm" />
            </Form.Item>
            <div className="dm-patient-filters__actions">
              <Button type="primary" htmlType="submit">
                Tìm kiếm
              </Button>
              <Button onClick={resetFilters}>Đặt lại</Button>
            </div>
          </Form>
        </PanelToolbar>
        <EntityTable<PatientSearchItem>
          rowKey="user_id"
          data={data?.items}
          loading={isPending || isPlaceholderData}
          emptyText="Không tìm thấy bệnh nhân"
          onRowClick={(row) => navigate(`/patients/${row.user_id}`)}
          pagination={{
            current: page,
            pageSize: limit,
            total: data?.total ?? 0,
            showSizeChanger: true,
            onChange: (nextPage, nextLimit) => {
              setPage(nextPage);
              setLimit(nextLimit);
            },
          }}
          columns={[
            {
              title: 'Họ và tên',
              className: 'dm-cell-wide dm-cell-title',
              dataIndex: 'full_name',
              width: '30%',
              render: (name: string) => <CompactText value={name} />,
            },
            { title: 'Số điện thoại', dataIndex: 'phone', width: '21%', className: 'num' },
            {
              title: 'Giới tính',
              dataIndex: 'gender',
              width: '15%',
              render: (gender: Gender | null) => (gender ? GENDER_LABELS[gender] : EMPTY_VALUE),
            },
            {
              title: 'Năm sinh',
              dataIndex: 'year_of_birth',
              width: '16%',
              render: (year: number | null) => <span className="num">{year ?? EMPTY_VALUE}</span>,
            },
            {
              title: 'Tài khoản',
              dataIndex: 'has_account',
              render: (hasAccount: boolean) => (
                <span className="dm-patient-list__account">
                  <AccountBadge hasAccount={hasAccount} />
                  <RightOutlined aria-hidden />
                </span>
              ),
            },
          ]}
        />
      </Panel>
      <CreatePatientModal modal={createModal} />
    </Page>
  );
}
