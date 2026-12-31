// Defines the OS background sync task; must load before anything else.
import '@/lib/sync/backgroundTask';

import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PaperProvider, Text } from 'react-native-paper';

import { Button, IconButton } from '@/components/Controls';
import { initAuth, setNewPassword } from '@/lib/auth/auth';
import { useAuthStore, usePasswordResetStore } from '@/lib/auth/store';
import { installCrashLog, recordCrash } from '@/lib/crashLog';
import { DatabaseGate } from '@/lib/db/DatabaseGate';
import { translate, useT } from '@/i18n/i18n';
import { loadLanguage } from '@/i18n/language';
import { initAppLock } from '@/lib/lock/lock';
import { useReminders } from '@/lib/reminder/useReminders';
import { LockScreen } from '@/components/LockScreen';
import { PasswordDialog } from '@/components/PasswordDialog';
import { goBack } from '@/lib/nav';
import { openedLink } from '@/lib/supabase';
import { loadMonthStart } from '@/store/monthStart';
import { showNotice } from '@/store/notice';
import { loadHomeIncome } from '@/store/homeIncome';
import { loadQuickSave } from '@/store/quickSave';
import { NoticeSnackbar } from '@/components/NoticeSnackbar';
import { UpdateSnackbar } from '@/components/UpdateSnackbar';
import { keepStorage, registerServiceWorker } from '@/lib/pwa';
import { startSync } from '@/lib/sync/syncEngine';
import { loadPrivacyPreference } from '@/store/privacy';
import { loadThemePreference, useThemeStore } from '@/store/theme';
import { darkTheme, lightTheme, navTheme } from '@/theme';

registerServiceWorker();
installCrashLog();

/** A screen that failed to draw: say so and offer a retry, instead of a blank page. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => recordCrash(error), [error]);
  const theme = useColorScheme() === 'dark' ? darkTheme : lightTheme;
  return (
    <PaperProvider theme={theme}>
      <View style={[styles.crash, { backgroundColor: theme.colors.background }]}>
        <Text variant="titleMedium">{translate('crash.title')}</Text>
        <Text style={styles.crashText}>{translate('crash.message')}</Text>
        <Button mode="contained" onPress={() => void retry()}>
          {translate('common.retry')}
        </Button>
      </View>
    </PaperProvider>
  );
}

export default function RootLayout() {
  const system = useColorScheme();
  const preference = useThemeStore((st) => st.preference);
  const dark = preference === 'system' ? system === 'dark' : preference === 'dark';
  const theme = dark ? darkTheme : lightTheme;

  return (
    <PaperProvider theme={theme}>
      <ThemeProvider value={navTheme(theme, dark)}>
        {/* Themed backdrop so the loading screen doesn't flash white in dark mode. */}
        <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.colors.background }]}>
          <DatabaseGate>
            <AppStack />
            <LockScreen />
          </DatabaseGate>
        </GestureHandlerRootView>
        <StatusBar style={dark ? 'light' : 'dark'} />
        <UpdateSnackbar />
        <NoticeSnackbar />
      </ThemeProvider>
    </PaperProvider>
  );
}

function AppStack() {
  const status = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.user?.id);
  useEffect(() => {
    loadThemePreference();
    loadPrivacyPreference();
    loadLanguage();
    loadQuickSave();
    loadHomeIncome();
    loadMonthStart();
    initAppLock();
    if (openedLink === 'expired') showNotice(translate('auth.linkExpired'));
    initAuth();
  }, []);
  useEffect(() => {
    if (!userId) return;
    startSync(userId); // signOut() stops it before wiping
    keepStorage();
  }, [userId]);

  useReminders(status === 'signedIn');
  const { t } = useT();
  const resetting = usePasswordResetStore((s) => s.open);

  if (status === 'loading') return null;
  const signedIn = status === 'signedIn';

  return (
    <>
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerTitleStyle: styles.headerTitle,
          // The default web button is 30 px and reads out the previous screen's route name.
          ...(Platform.OS === 'web' && {
            // Always there: a page opened directly (link, app shortcut) goes back to Home.
            headerLeft: () => <IconButton icon="arrow-left" style={styles.back} accessibilityLabel={t('common.back')} onPress={goBack} />,
          }),
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'SpendWise' }} />
          <Stack.Screen name="transaction/[id]" options={{ presentation: 'modal', title: t('transaction.title') }} />
          <Stack.Screen name="categories/index" />
          <Stack.Screen name="categories/[id]" />
          <Stack.Screen name="accounts/index" />
          <Stack.Screen name="accounts/[id]" />
          <Stack.Screen name="accounts/edit" />
          <Stack.Screen name="budget/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="import" />
          <Stack.Screen name="recurring/index" />
          <Stack.Screen name="recurring/[id]" />
          <Stack.Screen name="search" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {resetting && (
        <PasswordDialog
          title={t('auth.chooseNewPassword')}
          confirmLabel={t('common.save')}
          ask={{ next: true }}
          onSubmit={async ({ next }) => {
            await setNewPassword(next);
            showNotice(t('auth.passwordChanged'));
          }}
          onDismiss={() => usePasswordResetStore.setState({ open: false })}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  back: { margin: 4 },
  crash: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  crashText: { textAlign: 'center' },
  headerTitle: { fontWeight: '600' },
});
