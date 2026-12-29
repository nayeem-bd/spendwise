import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { Button, IconButton, ProgressBar, Text, useTheme } from 'react-native-paper';

import { EmptyState } from '@/components/EmptyState';
import { IconBadge } from '@/components/IconBadge';
import { page } from '@/components/layout';
import { CardRow } from '@/components/Section';
import { SharingSection } from '@/components/SharingSection';
import { TransactionRow } from '@/components/TransactionRow';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { useUser } from '@/lib/auth/store';
import { listAccountsWithBalance, type AccountWithBalance } from '@/lib/db/repositories/accounts';
import { groupByDay, listTransactions } from '@/lib/db/repositories/transactions';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { daysBetween, todayISO } from '@/utils/date';
import type { Poisha } from '@/utils/money';

const PAGE = 200;

/** One wallet, savings account or loan: its balance, what you can do with it, and its history. */
export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const user = useUser();
  const theme = useTheme();
  const [limit, setLimit] = useState(PAGE);
  const account = useLocalQuery(
    (db) => (['regular', 'savings', 'loans'] as const).flatMap((kind) => listAccountsWithBalance(db, kind)).find((a) => a.id === id),
    ['accounts', 'transactions'],
    [id],
  );
  const items = useLocalQuery((db) => listTransactions(db, { accountId: id, limit }), ['transactions', 'categories', 'accounts'], [id, limit]);
  if (!account) return <Text style={styles.missing}>{t('account.missing')}</Text>;

  const mine = account.userId === user.id;
  const header = (
    <>
      <View style={styles.head}>
        <IconBadge icon={account.icon} color={account.color} size={56} />
        <Text variant="headlineMedium" style={styles.balance}>
          {account.loan ? f.loan(account.balance) : f.money(account.balance)}
        </Text>
        <Goal account={account} />
      </View>
      <Actions account={account} />
      {!mine && (
        <View style={styles.sharing}>
          <SharingSection accountId={id} isOwner={false} />
        </View>
      )}
      <Text variant="labelLarge" style={[styles.historyTitle, { color: theme.colors.onSurfaceVariant }]}>
        {t('common.history')}
      </Text>
    </>
  );

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: name(account.id, account.name),
          headerRight: () =>
            mine ? (
              <IconButton
                icon="pencil-outline"
                style={styles.edit}
                accessibilityLabel={t('account.edit')}
                onPress={() => router.push({ pathname: '/accounts/edit', params: { id } })}
              />
            ) : null,
        }}
      />
      <SectionList
        sections={groupByDay(items)}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        ListEmptyComponent={<EmptyState icon="history" text={t('account.noHistory')} />}
        // Older rows load as you reach the end, so a long history is never cut off.
        onEndReached={() => items.length === limit && setLimit(limit + PAGE)}
        onEndReachedThreshold={1}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <Text variant="labelLarge" style={[styles.day, { color: theme.colors.onSurfaceVariant }]}>
            {f.day(section.day)}
          </Text>
        )}
        renderItem={({ item, index, section }) => (
          <CardRow index={index} count={section.data.length}>
            <TransactionRow item={item} />
          </CardRow>
        )}
        contentContainerStyle={[page.list, styles.list]}
      />
    </View>
  );
}

/** A savings goal: how far along it is and, with a date, what to put in each month. */
function Goal({ account }: { account: AccountWithBalance }) {
  const { t } = useT();
  const f = useFormat();
  const { targetAmount, targetDate, balance } = account;
  if (!targetAmount) return null;
  const ratio = Math.max(0, Math.min(1, balance / targetAmount));
  const left = targetAmount - balance;
  const months = targetDate ? Math.max(1, Math.ceil(daysBetween(todayISO(), targetDate) / 30)) : null;
  return (
    <View style={styles.goal}>
      <View style={styles.barBox}>
        <ProgressBar progress={ratio} style={styles.bar} accessibilityLabel={t('goal.title')} />
      </View>
      <Text variant="bodyMedium" style={styles.center}>
        {t('goal.progress', { percent: Math.round(ratio * 100), amount: f.money(targetAmount) })}
        {targetDate ? ` · ${t('goal.by', { day: f.day(targetDate) })}` : ''}
      </Text>
      {left <= 0 ? (
        <Text variant="bodyMedium">{t('goal.reached')}</Text>
      ) : (
        months !== null && (
          <Text variant="bodyMedium" style={styles.center}>
            {t('goal.perMonth', { amount: f.money((Math.ceil(left / months / 100) * 100) as Poisha) })}
          </Text>
        )
      )}
    </View>
  );
}

function Actions({ account: a }: { account: AccountWithBalance }) {
  const { t } = useT();
  const add = (icon: string, label: string, params: Record<string, string>) => (
    <Button mode="contained-tonal" icon={icon} contentStyle={styles.action} onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: 'new', ...params } })}>
      {label}
    </Button>
  );
  const into = { type: 'transfer', toAccountId: a.id };
  const outOf = { type: 'transfer', accountId: a.id };
  return (
    <View style={styles.actions}>
      {a.loan && a.savings ? (
        // From your own savings: money out takes it below zero, money in pays it back.
        <>
          {add('arrow-up', t('savings.borrow'), outOf)}
          {add('arrow-down', t('savings.repay'), into)}
        </>
      ) : a.loan ? (
        <>
          {/* Give: lend, or pay back what you owe. Receive: borrow, or get paid back. */}
          {add('arrow-up', t('loans.give'), into)}
          {add('arrow-down', t('loans.receive'), outOf)}
          {/* An old loan whose money is gone: adds the debt and the expense, leaves the wallet alone. */}
          {add('history', t('loans.spent'), { loanId: a.id })}
        </>
      ) : a.savings ? (
        <>
          {add('arrow-down', t('savings.deposit'), into)}
          {add('arrow-up', t('savings.withdraw'), outOf)}
          {add('plus', t('savings.profit'), { type: 'income', accountId: a.id })}
        </>
      ) : (
        <>
          {add('minus', t('type.expense'), { type: 'expense', accountId: a.id })}
          {add('plus', t('type.income'), { type: 'income', accountId: a.id })}
          {add('swap-horizontal', t('type.transfer'), outOf)}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  missing: { padding: 24, textAlign: 'center' },
  edit: { width: 44, height: 44, margin: 4 },
  head: { alignItems: 'center', gap: 8, padding: 16 },
  balance: { fontWeight: '600', fontVariant: ['tabular-nums'], textAlign: 'center' },
  goal: { width: '100%', maxWidth: 360, gap: 8, alignItems: 'center' },
  barBox: { height: 8, alignSelf: 'stretch' },
  bar: { height: 8, borderRadius: 4 },
  center: { textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  action: { height: 44 },
  sharing: { paddingHorizontal: 28, paddingTop: 8 },
  historyTitle: { paddingHorizontal: 28, paddingTop: 16 },
  day: { paddingHorizontal: 28, paddingTop: 12, paddingBottom: 8 },
  list: { paddingBottom: 32 },
});
