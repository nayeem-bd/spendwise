import { router, Stack } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { AccountRow } from '@/components/AccountRow';
import { AddRow } from '@/components/AddRow';
import { EmptyState } from '@/components/EmptyState';
import { JoinSharedAccount } from '@/components/JoinSharedAccount';
import { page } from '@/components/layout';
import { Section } from '@/components/Section';
import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import { useUser } from '@/lib/auth/store';
import { listAccountsWithBalance, netWorth, type AccountWithBalance } from '@/lib/db/repositories/accounts';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { addPoisha } from '@/utils/money';

const create = (params: Record<string, string> = {}) => router.push({ pathname: '/accounts/edit', params: { id: 'new', ...params } });

/** All your money in one place: wallets, savings and loans, with what they add up to. */
export default function AccountsScreen() {
  const { t } = useT();
  const f = useFormat();
  const user = useUser();
  const theme = useTheme();
  const tables = ['accounts', 'transactions'] as const;
  const wallets = useLocalQuery((db) => listAccountsWithBalance(db, 'regular'), tables);
  // A loan from your own savings is listed once, under Loans.
  const savings = useLocalQuery((db) => listAccountsWithBalance(db, 'savings').filter((a) => !a.loan), tables);
  const loans = useLocalQuery((db) => listAccountsWithBalance(db, 'loans'), tables);
  const worth = useLocalQuery((db) => netWorth(db, user.id), tables);
  // Your money: accounts others shared with you count in their total, not yours.
  const total = (list: AccountWithBalance[]) => f.money(addPoisha(...list.filter((a) => a.userId === user.id).map((a) => a.balance)));
  const sum = (list: AccountWithBalance[]) => (
    <Text variant="labelLarge" style={[styles.number, { color: theme.colors.onSurfaceVariant }]}>
      {total(list)}
    </Text>
  );

  return (
    <ScrollView contentContainerStyle={[page.list, styles.content]}>
      <Stack.Screen options={{ title: t('settings.accounts') }} />
      <View style={styles.total}>
        <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('account.netWorth')}
        </Text>
        <Text variant="headlineMedium" style={[styles.number, styles.bold]}>
          {f.money(worth)}
        </Text>
        <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
          {t('account.netWorthHint')}
        </Text>
      </View>
      <Section title={t('account.wallets')} action={sum(wallets)} separators>
        {wallets.map((a) => (
          <AccountRow key={a.id} account={a} />
        ))}
        <AddRow title={t('account.new')} onPress={() => create()} />
        <JoinSharedAccount />
      </Section>
      <Section title={t('savings.title')} action={sum(savings)} separators>
        {savings.length === 0 && <EmptyState icon="piggy-bank-outline" text={t('savings.empty')} />}
        {savings.map((a) => (
          <AccountRow key={a.id} account={a} />
        ))}
        <AddRow title={t('savings.newAccount')} onPress={() => create({ savings: '1' })} />
      </Section>
      <Section title={t('loans.title')} action={sum(loans)} separators>
        {loans.length === 0 && <EmptyState icon="handshake-outline" text={t('loans.empty')} />}
        {loans.map((a) => (
          <AccountRow key={a.id} account={a} />
        ))}
        <AddRow title={t('loans.newPerson')} onPress={() => create({ loan: '1' })} />
        <AddRow title={t('savings.newLoan')} description={t('savings.newLoanHint')} onPress={() => create({ savings: '1', loan: '1' })} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 32 },
  total: { paddingHorizontal: 28, paddingTop: 16, gap: 4 },
  number: { fontVariant: ['tabular-nums'] },
  bold: { fontWeight: '600' },
});
