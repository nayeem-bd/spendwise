import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, Dialog, HelperText, Portal, Text, useTheme } from 'react-native-paper';

import { translateError, useT } from '@/i18n/i18n';

import { FormError } from './FormError';
import { PasswordInput } from './PasswordInput';

type Props = {
  title: string;
  message?: string;
  confirmLabel: string;
  /** Which passwords to ask for. */
  ask: { current?: boolean; next?: boolean };
  destructive?: boolean;
  onSubmit: (passwords: { current: string; next: string }) => Promise<void>;
  onDismiss: () => void;
};

/** Change password, choose a new one after a reset link, log in again, or confirm deleting the account. Render only while open. */
export function PasswordDialog({ title, message, confirmLabel, ask, destructive, onSubmit, onDismiss }: Props) {
  const { t } = useT();
  const theme = useTheme();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = !busy && (!ask.current || !!current) && (!ask.next || !!next);

  const submit = async () => {
    if (!ready) return; // Enter in the field
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ current, next });
      onDismiss();
    } catch (e) {
      setError(translateError(e));
      setBusy(false);
    }
  };

  return (
    <Portal>
      <Dialog visible onDismiss={onDismiss} dismissable={!busy}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Content style={styles.content}>
          {message && <Text>{message}</Text>}
          {ask.current && <PasswordInput label={t(ask.next ? 'auth.currentPassword' : 'auth.password')} kind="current" value={current} onChangeText={setCurrent} onSubmitEditing={ask.next ? undefined : () => void submit()} />}
          {ask.next && (
            <>
              <PasswordInput label={t('auth.newPassword')} kind="new" value={next} onChangeText={setNext} onSubmitEditing={() => void submit()} />
              {!error && <HelperText type="info">{t('auth.passwordRule')}</HelperText>}
            </>
          )}
          <FormError message={error} />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onPress={() => void submit()} loading={busy} disabled={!ready} textColor={destructive ? theme.colors.error : undefined}>
            {confirmLabel}
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({ content: { gap: 12 } });
