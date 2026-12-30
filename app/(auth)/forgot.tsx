import { AuthForm } from '@/components/AuthForm';
import { useT } from '@/i18n/i18n';
import { requestPasswordReset } from '@/lib/auth/auth';

export default function ForgotPasswordScreen() {
  const { t } = useT();
  return (
    <AuthForm
      title={t('auth.resetTitle')}
      hint={t('auth.resetHint')}
      submitLabel={t('auth.resetSend')}
      password="none"
      onSubmit={async (email) => {
        await requestPasswordReset(email);
        return t('auth.resetSent');
      }}
      links={[{ linkLabel: t('auth.backToLogin'), href: '/login' }]}
    />
  );
}
