import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Button, HelperText, Text, TextInput, useTheme } from 'react-native-paper';

import { translateError, useT } from '@/i18n/i18n';

import { FormError } from './FormError';
import { PasswordInput } from './PasswordInput';

type Href = '/login' | '/signup' | '/forgot';
type Props = {
  title: string;
  /** Under the title, e.g. what the reset email does. */
  hint?: string;
  submitLabel: string;
  /** 'none' for the reset form, which only needs the email. */
  password: 'current' | 'new' | 'none';
  onSubmit: (email: string, password: string) => Promise<string | void>;
  links: { text?: string; linkLabel: string; href: Href }[];
};

/** Email (+ password) form shared by login, signup and password reset. onSubmit may return an info message. */
export function AuthForm({ title, hint, submitLabel, password: kind, onSubmit, links }: Props) {
  const { t } = useT();
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [info, setInfo] = useState<string | null>(null);

  const submit = async () => {
    const found = {
      ...(!/^\S+@\S+\.\S+$/.test(email.trim()) && { email: t('auth.emailInvalid') }),
      ...(kind !== 'none' && !password && { password: t('auth.passwordMissing') }),
    };
    setErrors(found);
    setInfo(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const message = await onSubmit(email, password);
      if (message) setInfo(message);
    } catch (e) {
      setErrors({ form: translateError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.form}>
          <View style={styles.brand}>
            <View style={[styles.logo, { backgroundColor: theme.colors.primary }]} importantForAccessibility="no-hide-descendants">
              <MaterialCommunityIcons name="chart-donut" size={40} color={theme.colors.onPrimary} />
            </View>
            <Text variant="titleLarge" style={styles.brandName}>
              SpendWise
            </Text>
            <Text variant="bodyMedium" style={[styles.tagline, { color: theme.colors.onSurfaceVariant }]}>
              {t('auth.tagline')}
            </Text>
          </View>
          <Text variant="headlineSmall">{title}</Text>
          {hint && <Text style={{ color: theme.colors.onSurfaceVariant }}>{hint}</Text>}
          <View>
            <TextInput
              label={t('auth.email')}
              mode="outlined"
              value={email}
              onChangeText={setEmail}
              error={!!errors.email}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              onSubmitEditing={kind === 'none' ? submit : undefined}
            />
            <FormError message={errors.email} />
          </View>
          {kind !== 'none' && (
            <View>
              <PasswordInput label={t('auth.password')} kind={kind} value={password} onChangeText={setPassword} error={!!errors.password} onSubmitEditing={submit} />
              {kind === 'new' && !errors.password && <HelperText type="info">{t('auth.passwordRule')}</HelperText>}
              <FormError message={errors.password} />
            </View>
          )}
          <FormError message={errors.form} />
          {info && (
            <HelperText type="info" accessibilityLiveRegion="polite">
              {info}
            </HelperText>
          )}
          <Button mode="contained" onPress={submit} loading={busy} disabled={busy} contentStyle={styles.submit}>
            {submitLabel}
          </Button>
          {links.map(({ text, linkLabel, href }) => (
            <Text key={href} style={styles.footer}>
              {text ? `${text} ` : ''}
              <Link href={href} replace>
                <Text style={[styles.link, { color: theme.colors.primary }]}>{linkLabel}</Text>
              </Link>
            </Text>
          ))}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center' },
  form: { gap: 12, padding: 24, width: '100%', maxWidth: 420, alignSelf: 'center' },
  brand: { alignItems: 'center', gap: 8, marginBottom: 16 },
  logo: { width: 72, height: 72, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontWeight: '600' },
  tagline: { textAlign: 'center' },
  submit: { height: 44 },
  footer: { textAlign: 'center', marginTop: 8 },
  link: { fontWeight: '600', textDecorationLine: 'underline' },
});
