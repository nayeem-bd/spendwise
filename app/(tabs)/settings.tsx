import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button, Dialog, List, Portal, Text, useTheme } from 'react-native-paper';

import { translateError, useT } from '@/i18n/i18n';
import { setLanguage } from '@/i18n/language';
import { Chip, SegmentedButtons } from '@/components/Controls';
import { SwitchRow } from '@/components/SwitchRow';
import { PasswordDialog } from '@/components/PasswordDialog';
import { readCrashes } from '@/lib/crashLog';
import { changePassword, deleteOwnAccount, pendingChangeCount, signOut } from '@/lib/auth/auth';
import { useUser } from '@/lib/auth/store';
import { getDb } from '@/lib/db/client';
import { listTransactions } from '@/lib/db/repositories/transactions';
import { exportTransactions } from '@/lib/export/exportTransactions';
import { page } from '@/components/layout';
import { ROW_ICON_INSET, rowIcon, Section } from '@/components/Section';
import { canUseAppLock, setAppLock, useLockStore } from '@/lib/lock/lock';
import { REMINDER_TIMES, remindersSupported, setReminder, useReminderStore } from '@/lib/reminder/reminder';
import { syncNow } from '@/lib/sync/syncEngine';
import { useMonthStore } from '@/store/month';
import { setHomeIncome, useHomeIncomeStore } from '@/store/homeIncome';
import { saveMonthStart } from '@/store/monthStart';
import { showNotice } from '@/store/notice';
import { setQuickSave, useQuickSaveStore } from '@/store/quickSave';
import { setThemePreference, useThemeStore, type ThemePreference } from '@/store/theme';

export default function SettingsScreen() {
  const user = useUser();
  const { t, lang } = useT();
  const { colors } = useTheme();
  const theme = useThemeStore((st) => st.preference);
  const [confirm, setConfirm] = useState<{ pending: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const startDay = useMonthStore((st) => st.startDay);
  const [pickDay, setPickDay] = useState(false);
  const [passwordFor, setPasswordFor] = useState<'change' | 'delete' | null>(null);
  const homeIncome = useHomeIncomeStore((st) => st.shown);
  const quickSave = useQuickSaveStore((st) => st.on);
  const [crashes] = useState(readCrashes);
  const lockEnabled = useLockStore((st) => st.enabled);
  const [lockAvailable, setLockAvailable] = useState(false);
  useEffect(() => {
    void canUseAppLock().then(setLockAvailable);
  }, []);

  const reminder = useReminderStore();
  const changeReminder = async (prefs: { enabled?: boolean; bills?: boolean; minutes?: number }) => {
    try {
      await setReminder(prefs);
    } catch (e) {
      showNotice(translateError(e));
    }
  };

  const toggleLock = async (on: boolean) => {
    try {
      await setAppLock(on);
    } catch (e) {
      showNotice(translateError(e));
    }
  };

  const exportAll = async () => {
    setExporting(true);
    try {
      await exportTransactions(listTransactions(getDb(), { limit: 1_000_000 }));
    } catch (e) {
      showNotice(translateError(e));
    } finally {
      setExporting(false);
    }
  };

  const askSignOut = async () => {
    setBusy(true);
    try {
      await syncNow(); // push what we can first, so less is lost
    } finally {
      setBusy(false);
      setConfirm({ pending: pendingChangeCount() });
    }
  };

  const doSignOut = async () => {
    setBusy(true);
    try {
      await signOut();
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={[page.list, styles.content]}>
      <Section title={t('settings.manage')} separators inset={ROW_ICON_INSET}>
        <List.Item
          title={t('settings.categories')}
          left={rowIcon('shape-outline')}
          right={chevron}
          onPress={() => router.push('/categories')}
        />
        <List.Item
          title={t('settings.accounts')}
          description={t('settings.accountsHint')}
          left={rowIcon('wallet-outline')}
          right={chevron}
          onPress={() => router.push('/accounts')}
        />
        <List.Item
          title={t('recurring.title')}
          left={rowIcon('repeat')}
          right={chevron}
          onPress={() => router.push('/recurring')}
        />
        <List.Item
          title={t('import.title')}
          description={t('settings.importHint')}
          left={rowIcon('file-import-outline')}
          right={chevron}
          onPress={() => router.push('/import')}
        />
        <List.Item
          title={t('settings.export')}
          description={exporting ? t('settings.exportPreparing') : t('settings.exportHint')}
          left={rowIcon('file-delimited-outline')}
          onPress={exportAll}
          disabled={exporting}
        />
      </Section>
      <Section title={t('settings.entry')} separators inset={ROW_ICON_INSET}>
        <SwitchRow
          title={t('settings.quickSave')}
          description={t('settings.quickSaveHint')}
          left={rowIcon('lightning-bolt-outline')}
            value={quickSave}
            onChange={setQuickSave}
        />
        <List.Item
          title={t('settings.monthStart')}
          description={t('settings.monthStartHint')}
          descriptionNumberOfLines={3}
          left={rowIcon('calendar-start')}
          right={() => <Text style={styles.value}>{t('settings.monthStartDay', { day: startDay })}</Text>}
          onPress={() => setPickDay(true)}
        />
      </Section>
      <Section title={t('settings.appearance')}>
        <SegmentedButtons
          style={styles.segment}
          value={theme}
          onValueChange={(v) => setThemePreference(v as ThemePreference)}
          buttons={[
            { value: 'system', label: t('settings.themeSystem'), icon: 'theme-light-dark' },
            { value: 'light', label: t('settings.themeLight'), icon: 'white-balance-sunny' },
            { value: 'dark', label: t('settings.themeDark'), icon: 'weather-night' },
          ]}
        />
        <SwitchRow
          title={t('settings.homeIncome')}
          description={t('settings.homeIncomeHint')}
          left={rowIcon('cash-plus')}
          value={homeIncome}
          onChange={setHomeIncome}
        />
      </Section>
      <Section title={t('settings.language')}>
        <SegmentedButtons
          style={styles.segment}
          value={lang}
          onValueChange={(v) => setLanguage(v as 'en' | 'bn')}
          buttons={[
            { value: 'en', label: 'English' },
            { value: 'bn', label: 'বাংলা' },
          ]}
        />
      </Section>
      {remindersSupported && (
        <Section title={t('settings.reminder')}>
          <SwitchRow
            title={t('settings.dailyReminder')}
            description={t('settings.dailyReminderHint')}
            left={rowIcon('bell-outline')}
            value={reminder.enabled}
            onChange={(v) => void changeReminder({ enabled: v })}
          />
          <SwitchRow
            title={t('settings.billReminder')}
            description={t('settings.billReminderHint')}
            left={rowIcon('calendar-clock')}
            value={reminder.bills}
            onChange={(v) => void changeReminder({ bills: v })}
          />
          {(reminder.enabled || reminder.bills) && (
            <View style={styles.chips}>
              {REMINDER_TIMES.map((m) => (
                <Chip key={m} selected={reminder.minutes === m} onPress={() => void changeReminder({ minutes: m })}>
                  {t(m < 20 * 60 ? 'settings.pmEvening' : 'settings.pmNight', { hour: m / 60 - 12 })}
                </Chip>
              ))}
            </View>
          )}
        </Section>
      )}
      {lockAvailable && (
        <Section title={t('settings.security')}>
          <SwitchRow
            title={t('settings.appLock')}
            description={t('settings.appLockHint')}
            left={rowIcon('lock-outline')}
            value={lockEnabled}
            onChange={(v) => void toggleLock(v)}
          />
        </Section>
      )}
      <Section title={t('settings.account')} separators inset={ROW_ICON_INSET}>
        <List.Item title={user.email} description={t('settings.signedIn')} left={rowIcon('account-outline')} />
        <List.Item title={t('auth.changePassword')} left={rowIcon('key-outline')} onPress={() => setPasswordFor('change')} />
        {crashes.length > 0 && (
          <List.Item
            title={t('settings.copyReport')}
            description={t('settings.copyReportHint')}
            left={rowIcon('bug-outline')}
            onPress={() => {
              void Clipboard.setStringAsync(crashes.join('\n\n'));
              showNotice(t('settings.reportCopied'));
            }}
          />
        )}
        <List.Item
          title={t('settings.signOut')}
          titleStyle={{ color: colors.error }}
          description={busy && !confirm ? t('settings.syncingFirst') : undefined}
          left={rowIcon('logout')}
          onPress={askSignOut}
          disabled={busy}
        />
        <List.Item
          title={t('auth.deleteAccount')}
          titleStyle={{ color: colors.error }}
          left={rowIcon('account-remove-outline')}
          onPress={() => setPasswordFor('delete')}
        />
      </Section>

      {passwordFor === 'change' && (
        <PasswordDialog
          title={t('auth.changePassword')}
          confirmLabel={t('common.save')}
          ask={{ current: true, next: true }}
          onSubmit={async ({ current, next }) => {
            await changePassword(current, next);
            showNotice(t('auth.passwordChanged'));
          }}
          onDismiss={() => setPasswordFor(null)}
        />
      )}
      {passwordFor === 'delete' && (
        <PasswordDialog
          title={t('auth.deleteTitle')}
          message={t('auth.deleteMessage')}
          confirmLabel={t('auth.deleteAccount')}
          ask={{ current: true }}
          destructive
          onSubmit={({ current }) => deleteOwnAccount(current)}
          onDismiss={() => setPasswordFor(null)}
        />
      )}
      <Portal>
        <Dialog visible={pickDay} onDismiss={() => setPickDay(false)}>
          <Dialog.Title>{t('settings.monthStart')}</Dialog.Title>
          <Dialog.ScrollArea style={styles.dayArea}>
            <ScrollView contentContainerStyle={styles.days}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                <Chip
                  key={day}
                  selected={day === startDay}
                  onPress={() => {
                    saveMonthStart(day);
                    void syncNow();
                    setPickDay(false);
                  }}
                >
                  {t('settings.monthStartDay', { day })}
                </Chip>
              ))}
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button onPress={() => setPickDay(false)}>{t('common.cancel')}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Portal>
        <Dialog visible={confirm !== null} onDismiss={() => setConfirm(null)}>
          <Dialog.Title>{t('settings.signOutTitle')}</Dialog.Title>
          <Dialog.Content>
            <Text>
              {confirm && confirm.pending > 0
                ? t(confirm.pending === 1 ? 'settings.signOutPendingOne' : 'settings.signOutPending', { count: confirm.pending })
                : t('settings.signOutSynced')}
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(null)}>{t('common.cancel')}</Button>
            <Button onPress={doSignOut} loading={busy} textColor={confirm?.pending ? colors.error : undefined}>
              {t('settings.signOut')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </ScrollView>
  );
}

const chevron = (props: { color: string; style?: StyleProp<ViewStyle> }) => <List.Icon {...props} icon="chevron-right" />;

const styles = StyleSheet.create({
  content: { paddingBottom: 32 },
  segment: { margin: 12 },
  value: { alignSelf: 'center' },
  dayArea: { maxHeight: 320 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
});
