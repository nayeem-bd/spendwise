import { AuthForm } from '@/components/AuthForm';
import { useT } from '@/i18n/i18n';
import { checkNewPassword, signUp } from '@/lib/auth/auth';

export default function SignupScreen() {
  const { t } = useT();
  return (
    <AuthForm
      title={t('auth.signupTitle')}
      submitLabel={t('auth.signup')}
      password="new"
      onSubmit={async (email, password) => {
        checkNewPassword(password);
        const result = await signUp(email, password);
        if (result === 'confirmEmail') return t('auth.checkEmail');
      }}
      links={[{ text: t('auth.haveAccount'), linkLabel: t('auth.login'), href: '/login' }]}
    />
  );
}
