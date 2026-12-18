import { describeError } from '@drmayday/shared';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/auth/auth-context';
import { Banner } from '@/components/banner';
import { BrandHeader } from '@/components/brand-header';
import { BrandMark } from '@/components/brand-mark';
import { Card } from '@/components/card';
import { FormField } from '@/components/form-field';
import { PrimaryButton } from '@/components/primary-button';
import { validatePhone } from '@/lib/validation';
import { colors } from '@/theme';

const NOTICES: Record<string, string> = {
  signup: 'Đăng ký thành công, mời bạn đăng nhập',
  'password-changed': 'Đổi mật khẩu thành công, vui lòng đăng nhập lại',
};

export default function LoginScreen() {
  const { status, login } = useAuth();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ phone?: string; notice?: string }>();
  const notice = params.notice ? NOTICES[params.notice] : undefined;
  const [phone, setPhone] = useState(params.phone ?? '');
  const [password, setPassword] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'signed-in') return <Redirect href="/home" />;

  async function handleSubmit() {
    const nextPhoneError = validatePhone(phone);
    const nextPasswordError = password ? null : 'Vui lòng nhập mật khẩu';
    setPhoneError(nextPhoneError);
    setPasswordError(nextPasswordError);
    setFormError(null);
    if (nextPhoneError || nextPasswordError) return;

    setSubmitting(true);
    try {
      await login({ phone, password });
    } catch (error) {
      setFormError(describeError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <BrandHeader style={[styles.header, { paddingTop: insets.top + 40 }]}>
            <BrandMark size={60} light />
            <Text style={styles.title}>DrMayDay</Text>
            <Text style={styles.subtitle}>Theo dõi bệnh mề đay mỗi ngày</Text>
          </BrandHeader>

          <Card raised style={styles.form}>
            <Text style={styles.formTitle}>Đăng nhập</Text>
            {notice && !formError && <Banner tone="success" message={notice} />}
            {formError && <Banner tone="error" message={formError} />}

            <FormField
              label="Số điện thoại"
              value={phone}
              onChangeText={setPhone}
              error={phoneError}
              keyboardType="phone-pad"
              autoComplete="tel"
              placeholder="0912345678"
            />
            <FormField
              label="Mật khẩu"
              value={password}
              onChangeText={setPassword}
              error={passwordError}
              secureTextEntry
              autoComplete="password"
            />

            <PrimaryButton
              title="Đăng nhập"
              onPress={() => void handleSubmit()}
              loading={submitting}
            />
            <PrimaryButton
              title="Quên mật khẩu?"
              variant="secondary"
              onPress={() => router.push('/forgot-password')}
            />
          </Card>

          <View style={[styles.footer, { paddingBottom: insets.bottom + 24 }]}>
            <Text style={styles.footerText}>Chưa có tài khoản?</Text>
            <PrimaryButton
              title="Đăng ký tài khoản"
              variant="secondary"
              onPress={() => router.push('/signup')}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  container: { flexGrow: 1 },
  header: { alignItems: 'center', gap: 10, paddingHorizontal: 24, paddingBottom: 72 },
  title: { marginTop: 6, fontSize: 32, fontWeight: '800', color: colors.onBrand },
  subtitle: { fontSize: 17, color: colors.onBrandMuted },
  form: { marginTop: -44, marginHorizontal: 20, gap: 16, padding: 20 },
  formTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  footer: { gap: 10, paddingHorizontal: 20, paddingTop: 24 },
  footerText: { fontSize: 17, textAlign: 'center', color: colors.ink2 },
});
