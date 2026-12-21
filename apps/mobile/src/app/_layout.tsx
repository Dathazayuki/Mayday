import { Stack } from 'expo-router';
import { AuthProvider } from '@/auth/auth-context';
import { colors } from '@/theme';

const formScreenOptions = { headerShown: true, headerBackButtonDisplayMode: 'minimal' } as const;

/** Thanh tiêu đề trắng không viền, nút quay lại màu thương hiệu, nền màn là `bg`. */
const stackScreenOptions = {
  headerShown: false,
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.primary,
  headerTitleStyle: { color: colors.ink, fontWeight: '700' },
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.bg },
} as const;

export default function RootLayout() {
  return (
    <AuthProvider>
      <Stack screenOptions={stackScreenOptions}>
        <Stack.Screen name="signup" options={{ ...formScreenOptions, title: 'Đăng ký' }} />
        <Stack.Screen
          name="forgot-password"
          options={{ ...formScreenOptions, title: 'Quên mật khẩu' }}
        />
        <Stack.Screen name="profile" options={{ ...formScreenOptions, title: 'Hồ sơ cá nhân' }} />
        <Stack.Screen
          name="change-password"
          options={{ ...formScreenOptions, title: 'Đổi mật khẩu' }}
        />
        <Stack.Screen
          name="records/new"
          options={{ ...formScreenOptions, title: 'Tạo bệnh án mới' }}
        />
        <Stack.Screen
          name="records/[id]"
          options={{ ...formScreenOptions, title: 'Chi tiết bệnh án' }}
        />
        <Stack.Screen
          name="records/[id]/edit"
          options={{ ...formScreenOptions, title: 'Sửa thông tin đã khai' }}
        />
        <Stack.Screen name="media" options={{ ...formScreenOptions, title: 'Kho ảnh của tôi' }} />
        <Stack.Screen name="aas7" options={{ ...formScreenOptions, title: 'Chấm điểm AAS7' }} />
        <Stack.Screen
          name="lesions/new"
          options={{ ...formScreenOptions, title: 'Đợt tổn thương' }}
        />
        <Stack.Screen
          name="lesions/[id]"
          options={{ ...formScreenOptions, title: 'Chi tiết đợt tổn thương' }}
        />
        <Stack.Screen
          name="lesions/location"
          options={{ ...formScreenOptions, title: 'Vị trí tổn thương' }}
        />
        <Stack.Screen
          name="lesions/photo"
          options={{ ...formScreenOptions, title: 'Ảnh tổn thương' }}
        />
      </Stack>
    </AuthProvider>
  );
}
