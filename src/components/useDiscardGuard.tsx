import { useNavigation } from 'expo-router';
import { usePreventRemove, type NavigationAction } from 'expo-router/react-navigation';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useT } from '@/i18n/i18n';
import { goBack } from '@/lib/nav';

import { ConfirmDialog } from './ConfirmDialog';

/**
 * Asks before leaving a form with unsaved input. Render `dialog`, and call
 * `leave()` instead of goBack() after saving.
 */
export function useDiscardGuard(dirty: boolean) {
  const { t } = useT();
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState(false);
  const [blocked, setBlocked] = useState<NavigationAction | null>(null);
  const guard = dirty && !leaving;

  usePreventRemove(guard, ({ data }) => setBlocked(data.action));

  // After the guard above is off, or it would block our own navigation.
  useEffect(() => {
    if (!leaving) return;
    if (blocked) navigation.dispatch(blocked);
    else goBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when leaving
  }, [leaving]);

  // Closing or reloading the tab.
  useEffect(() => {
    if (Platform.OS !== 'web' || !guard) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [guard]);

  const dialog = (
    <ConfirmDialog
      visible={blocked !== null && !leaving}
      title={t('discard.title')}
      message={t('discard.message')}
      confirmLabel={t('discard.confirm')}
      onConfirm={() => setLeaving(true)}
      onDismiss={() => setBlocked(null)}
    />
  );
  return { leave: () => setLeaving(true), dialog };
}
