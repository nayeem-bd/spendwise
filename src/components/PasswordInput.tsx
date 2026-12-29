import { useState } from 'react';
import { TextInput } from 'react-native-paper';

import { useT } from '@/i18n/i18n';

type Props = {
  label: string;
  /** Tells password managers whether to fill in the saved password or suggest a new one. */
  kind: 'current' | 'new';
  value: string;
  onChangeText: (text: string) => void;
  error?: boolean;
  onSubmitEditing?: () => void;
};

/** Password field with a show / hide button. */
export function PasswordInput({ kind, ...props }: Props) {
  const { t } = useT();
  const [shown, setShown] = useState(false);
  return (
    <TextInput
      {...props}
      mode="outlined"
      secureTextEntry={!shown}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={kind === 'new' ? 'new-password' : 'current-password'}
      textContentType={kind === 'new' ? 'newPassword' : 'password'}
      right={
        <TextInput.Icon
          icon={shown ? 'eye-off-outline' : 'eye-outline'}
          accessibilityLabel={t(shown ? 'auth.hidePassword' : 'auth.showPassword')}
          onPress={() => setShown(!shown)}
          forceTextInputFocus={false}
        />
      }
    />
  );
}
