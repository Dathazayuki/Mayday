import { Route, Routes } from 'react-router';
import { RequireAdmin } from './admin/RequireAdmin';
import { AccountRoute } from './auth/AccountRoute';
import { RequireAuth } from './auth/RequireAuth';
import { AppShell } from './layout/AppShell';
import { NAV_GROUPS, PATIENT_NAV, type NavItem } from './layout/menu';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { ComingSoonPage } from './pages/ComingSoonPage';
import { DashboardPage } from './pages/DashboardPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { LoginPage } from './pages/LoginPage';
import { MedicalRecordDetailPage } from './pages/clinical/MedicalRecordDetailPage';
import { PatientDetailPage } from './pages/clinical/PatientDetailPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/ProfilePage';
import { SignupPage } from './pages/SignupPage';
import { MedicalRecordsPage } from './pages/clinical/MedicalRecordsPage';
import { PatientHomePage } from './pages/patient/PatientHomePage';
import { PatientLesionDetailPage } from './pages/patient/PatientLesionDetailPage';
import { PatientRecordDetailPage } from './pages/patient/PatientRecordDetailPage';
import { PatientRecordNewPage } from './pages/patient/PatientRecordNewPage';
import { PatientRecordsPage } from './pages/patient/PatientRecordsPage';

function pageRoute(item: NavItem) {
  const Page = item.page;
  return (
    <Route
      key={item.key}
      path={item.key}
      element={Page ? <Page /> : <ComingSoonPage title={item.label} />}
    />
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route
            index
            element={<AccountRoute patient={<PatientHomePage />} staff={<DashboardPage />} />}
          />
          <Route
            path="/medical-records"
            element={
              <AccountRoute patient={<PatientRecordsPage />} staff={<MedicalRecordsPage />} />
            }
          />
          <Route
            path="/medical-records/:id"
            element={
              <AccountRoute
                patient={<PatientRecordDetailPage />}
                staff={<MedicalRecordDetailPage />}
              />
            }
          />
          <Route element={<AccountRoute only="patient" />}>
            {PATIENT_NAV.filter((item) => item.page).map(pageRoute)}
            <Route path="/medical-records/new" element={<PatientRecordNewPage />} />
            <Route path="/lesions/:id" element={<PatientLesionDetailPage />} />
          </Route>
          <Route element={<AccountRoute only="staff" />}>
            {NAV_GROUPS.filter((group) => group.staffOnly).flatMap((group) =>
              group.items.filter((item) => item.key !== '/medical-records').map(pageRoute),
            )}
            <Route path="/patients/:id" element={<PatientDetailPage />} />
            <Route element={<RequireAdmin />}>
              {NAV_GROUPS.filter((group) => group.adminOnly).flatMap((group) =>
                group.items.map(pageRoute),
              )}
            </Route>
          </Route>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
