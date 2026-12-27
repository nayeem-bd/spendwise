import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, HelperText, List, Switch, Text, TextInput, useTheme } from 'react-native-paper';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { IconBadge } from '@/components/IconBadge';
import { ACCOUNT_ICONS, ColorPicker, COLORS, IconPicker } from '@/components/pickers';
import { SharingSection } from '@/components/SharingSection';
import { translate, translateError, useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { useUser } from '@/lib/auth/store';
import { getDb } from '@/lib/db/client';
import { createAccount, deleteAccount, getAccount, listAccountsWithBalance, updateAccount } from '@/lib/db/repositories/accounts';
import { listRecurring } from '@/lib/db/repositories/recurring';
import { goBack } from '@/lib/nav';
import { parseTaka, poishaToInput, ZERO } from '@/utils/money';
import { page } from '@/components/layout';

export default function AccountEditScreen() {
  const { id, savings: savingsParam, loan: loanParam } = useLocalSearchParams<{ id: string; savings?: string; loan?: string }>();
  const user = useUser();
  const { t } = useT();
  const theme = useTheme();
  const f = useFormat();
  const displayName = useDisplayName();
  const isNew = id === 'new';
  const [existing] = useState(() => (isNew ? undefined : getAccount(getDb(), id)));

  const [name, setName] = useState(existing?.name ?? '');
  const [balanceText, setBalanceText] = useState(existing ? poishaToInput(existing.initialBalance) : '');
  const loan = existing?.loan ?? loanParam === '1'; // set when created from Loans or Savings, never changed
  const [icon, setIcon] = useState(existing?.icon ?? (loan ? 'handshake' : 'wallet'));
  const [color, setColor] = useState(existing?.color ?? COLORS[6]!);
  const [savings, setSavings] = useState(existing?.savings ?? savingsParam === '1');
  const [confirmSavings, setConfirmSavings] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A loan with savings set is a loan from your own savings, not a person.
  const newTitle = loan ? (savings ? 'savings.newLoan' : 'loans.newPerson') : 'account.new';
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!isNew && (!existing || existing.deletedAt)) {
    return <Text style={styles.missing}>{t('account.missing')}</Text>;
  }

  // Someone else's account shared with me: view only, with the option to leave.
  if (existing && existing.userId !== user.id) {
    return (
      <ScrollView contentContainerStyle={[page.narrow, styles.container]}>
        <Stack.Screen options={{ title: t('sharing.sharedAccount') }} />
        <View style={styles.preview}>
          <IconBadge icon={existing.icon} color={existing.color} size={64} />
          <Text variant="headlineSmall">{displayName(existing.id, existing.name)}</Text>
        </View>
        <SharingSection accountId={existing.id} isOwner={false} />
      </ScrollView>
    );
  }

  const save = () => {
    const initialBalance = balanceText.trim() === '' ? ZERO : parseTaka(balanceText);
    if (initialBalance === null) {
      setError(translate('account.balanceInvalid'));
      return;
    }
    try {
      const db = getDb();
      if (isNew) createAccount(db, user.id, { name, initialBalance, icon, color, savings, loan });
      else updateAccount(db, id, { name, initialBalance, icon, color, savings });
      goBack();
    } catch (e) {
      setError(translateError(e));
    }
  };

  /** Says what deleting costs: the money still in it, an unsettled loan, repeats that stop. */
  const deleteMessage = () => {
    const kind = existing?.loan ? 'loans' : existing?.savings ? 'savings' : 'regular';
    const balance = listAccountsWithBalance(getDb(), kind).find((a) => a.id === id)?.balance ?? ZERO;
    const repeats = listRecurring(getDb()).some((r) => r.template.accountId === id || r.template.toAccountId === id);
    return [
      balance !== 0 && (loan ? t('account.deleteLoan', { status: f.loan(balance) }) : t('account.deleteBalance', { amount: f.money(balance) })),
      repeats && t('account.deleteRepeats'),
      t('account.deleteMessage'),
    ]
      .filter(Boolean)
      .join('\n\n');
  };

  const remove = () => {
    setConfirmDelete(false);
    try {
      deleteAccount(getDb(), id);
      goBack();
    } catch (e) {
      setError(translateError(e));
    }
  };

  return (
    <ScrollView contentContainerStyle={[page.narrow, styles.container]}>
      <Stack.Screen options={{ title: t(isNew ? newTitle : loan && !savings ? 'loans.edit' : 'account.edit') }} />
      <View style={styles.preview}>
        <IconBadge icon={icon} color={color} size={64} />
      </View>
      {/* autoComplete off: Safari otherwise offers the user's contact name, and the bubble lingers on later screens. */}
      <TextInput label={t('common.name')} mode="outlined" value={name} onChangeText={setName} maxLength={40} autoComplete="off" />
      {/* Loans start at zero: Give / Receive (or Borrow / Repay) record the money. */}
      {!loan && (
        <>
          <TextInput
            label={t('account.startingBalance')}
            mode="outlined"
            value={balanceText}
            onChangeText={setBalanceText}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          <List.Item
            title={t('account.savings')}
            description={t('account.savingsHint')}
            descriptionNumberOfLines={3}
            right={() => (
              <Switch
                value={savings}
                // Existing account: its past rows move in or out of the totals, so ask first.
                onValueChange={(v) => (isNew ? setSavings(v) : setConfirmSavings(true))}
              />
            )}
            style={styles.switchRow}
          />
        </>
      )}
      <Text variant="titleSmall">{t('common.icon')}</Text>
      <IconPicker icons={ACCOUNT_ICONS} value={icon} color={color} onChange={setIcon} />
      <Text variant="titleSmall">{t('common.colour')}</Text>
      <ColorPicker value={color} onChange={setColor} />
      {error && <HelperText type="error">{error}</HelperText>}
      <Button mode="contained" onPress={save}>
        {t('common.save')}
      </Button>
      {!isNew && <SharingSection accountId={id} isOwner />}
      {!isNew && (
        <Button textColor={theme.colors.error} onPress={() => setConfirmDelete(true)}>
          {t('account.delete')}
        </Button>
      )}
      <ConfirmDialog
        visible={confirmSavings}
        title={savings ? t('account.unsavingsTitle') : t('account.savingsTitle')}
        message={savings ? t('account.unsavingsMessage') : t('account.savingsMessage')}
        confirmLabel={t('account.savingsChange')}
        onConfirm={() => {
          setSavings(!savings);
          setConfirmSavings(false);
        }}
        onDismiss={() => setConfirmSavings(false)}
      />
      <ConfirmDialog
        visible={confirmDelete}
        title={t('account.deleteTitle')}
        message={confirmDelete ? deleteMessage() : ''}
        confirmLabel={t('common.delete')}
        onConfirm={remove}
        onDismiss={() => setConfirmDelete(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  preview: { alignItems: 'center', marginVertical: 8, gap: 8 },
  missing: { padding: 24, textAlign: 'center' },
  switchRow: { paddingHorizontal: 0 },
});
