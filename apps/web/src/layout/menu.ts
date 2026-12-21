import {
  BankOutlined,
  BarChartOutlined,
  BellOutlined,
  CameraOutlined,
  FileTextOutlined,
  LineChartOutlined,
  PictureOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import type { ComponentType } from 'react';
import { FacilitiesPage } from '../pages/admin/FacilitiesPage';
import { RolesPage } from '../pages/admin/RolesPage';
import { UsersPage } from '../pages/admin/UsersPage';
import { MedicalRecordsPage } from '../pages/clinical/MedicalRecordsPage';
import { PatientsPage } from '../pages/clinical/PatientsPage';
import { PatientAas7Page } from '../pages/patient/PatientAas7Page';
import { PatientLesionsPage } from '../pages/patient/PatientLesionsPage';
import { PatientMediaPage } from '../pages/patient/PatientMediaPage';
import { PatientNotificationsPage } from '../pages/patient/PatientNotificationsPage';
import { PatientUas7Page } from '../pages/patient/PatientUas7Page';

export interface NavItem {
  key: string;
  label: string;
  /** Icon outlined nét mảnh, giống bộ Feather của Cendo. */
  icon: ComponentType;
  /** Trang thật của mục; chưa có thì route dùng ComingSoonPage. */
  page?: ComponentType;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
  /** Chỉ hiện khi useIsAdmin() là true. */
  adminOnly?: boolean;
  /** Chỉ hiện với nhân viên: ẩn khi người đăng nhập là bệnh nhân (useIsPatient). */
  staffOnly?: boolean;
}

export const PATIENT_NAV: NavItem[] = [
  { key: '/medical-records', label: 'Bệnh án', icon: FileTextOutlined },
  { key: '/uas7', label: 'Chấm điểm UAS7', icon: LineChartOutlined, page: PatientUas7Page },
  { key: '/aas7', label: 'Chấm điểm AAS7', icon: BarChartOutlined, page: PatientAas7Page },
  { key: '/lesions', label: 'Tổn thương da', icon: CameraOutlined, page: PatientLesionsPage },
  { key: '/notifications', label: 'Thông báo', icon: BellOutlined, page: PatientNotificationsPage },
  { key: '/media', label: 'Kho ảnh', icon: PictureOutlined, page: PatientMediaPage },
];

/**
 * Các phần nghiệp vụ theo SLIDE1: phân hệ Bác sĩ (khám và điều trị) và phân hệ Web Admin.
 * Nhóm adminOnly chỉ hiện với admin (giai đoạn 2, xem useIsAdmin).
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Khám và điều trị',
    staffOnly: true,
    items: [
      { key: '/patients', label: 'Bệnh nhân', icon: TeamOutlined, page: PatientsPage },
      {
        key: '/medical-records',
        label: 'Bệnh án',
        icon: FileTextOutlined,
        page: MedicalRecordsPage,
      },
    ],
  },
  {
    label: 'Quản trị hệ thống',
    adminOnly: true,
    items: [
      { key: '/admin/users', label: 'Người dùng', icon: UserOutlined, page: UsersPage },
      {
        key: '/admin/roles',
        label: 'Vai trò và quyền hạn',
        icon: SafetyCertificateOutlined,
        page: RolesPage,
      },
      {
        key: '/admin/facilities',
        label: 'Cơ sở vật chất',
        icon: BankOutlined,
        page: FacilitiesPage,
      },
    ],
  },
];
