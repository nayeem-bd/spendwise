import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { Button, Chip, List, Text, useTheme } from 'react-native-paper';

import { EmptyState } from '@/components/EmptyState';
import { IconBadge } from '@/components/IconBadge';
import { Total } from '@/components/MonthTotals';
import { page } from '@/components/layout';
import { CardRow, Section } from '@/components/Section';
import { TransactionRow } from '@/components/TransactionRow';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { useUser } from '@/lib/auth/store';
import { listAccountsWithBalance, owedLoans } from '@/lib/db/repositories/accounts';
import { groupByDay, listTransactions } from '@/lib/db/repositories/transactions';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { moneyColors } from '@/theme';
import { addPoisha, type Poisha } from '@/utils/money';

/**
 * Money lent to and borrowed from people. Each person is a loan account:
 * balance > 0 means they owe you, < 0 means you owe them. Like savings, these
 * rows stay out of income and expense. Loans from your own savings show here too.
 */
export default function LoansScreen() {
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const user = useUser();
  const theme = useTheme();
  const colors = moneyColors(theme.dark);
  const people = useLocalQuery((db) => listAccountsWithBalance(db, 'loans'), ['accounts', 'transactions']);
  const [filter, setFilter] = useState<string | null>(null);
  const selected = people.find((a) => a.id === filter)?.id ?? null; // drops a filter whose person was deleted
  const sections = useLocalQuery(
    (db) => groupByDay(listTransactions(db, { scope: 'loans', accountId: selected ?? undefined })),
    ['transactions', 'categories', 'accounts'],
    [selected],
  );
  // Only your own loans: one shared with you is the owner's to settle.
  const balances = people.filter((a) => a.userId === user.id).map((a) => a.balance);
  const theyOwe = addPoisha(...balances.filter((b) => b > 0));
  const youOwe = -addPoisha(...owedLoans(people, user.id).map((a) => a.balance)) as Poisha;
  const target = selected ?? people[0]?.id;
  const add = (params: Record<string, string>) => router.push({ pathname: '/transaction/[id]', params: { id: 'new', ...params } });

  const header = (
    <>
      <View style={styles.totals}>
        <Total label={t('loans.theyOwe')} value={f.money(theyOwe)} color={colors.income} dense={false} tile={theme.colors.elevation.level1} />
        <Total label={t('loans.youOwe')} value={f.money(youOwe)} color={colors.expense} dense={false} tile={theme.colors.elevation.level1} />
      </View>
      {target && (
        <View style={styles.actions}>
          {/* Give: lend, or pay back what you owe. Receive: borrow, or get paid back. */}
          <Button mode="contained-tonal" icon="arrow-up" onPress={() => add({ type: 'transfer', toAccountId: target })}>
            {t('loans.give')}
          </Button>
          <Button mode="contained-tonal" icon="arrow-down" onPress={() => add({ type: 'transfer', accountId: target })}>
            {t('loans.receive')}
          </Button>
          {/* An old loan whose money is gone: adds the debt and the expense, leaves the wallet alone. */}
          <Button mode="contained-tonal" icon="history" onPress={() => add({ loanId: target })}>
            {t('loans.spent')}
          </Button>
        </View>
      )}
      <Section title={t('loans.people')} separators>
        {people.length === 0 && <EmptyState icon="handshake-outline" text={t('loans.empty')} />}
        {people.map((a) => (
          <List.Item
            key={a.id}
            title={name(a.id, a.name)}
            left={() => <View style={styles.icon}><IconBadge icon={a.icon} color={a.color} /></View>}
            right={() => <Text style={styles.balance}>{f.loan(a.balance)}</Text>}
            onPress={() => router.push({ pathname: '/accounts/[id]', params: { id: a.id } })}
          />
        ))}
        <List.Item
          title={t('loans.newPerson')}
          left={() => <List.Icon icon="plus" style={styles.icon} />}
          onPress={() => router.push({ pathname: '/accounts/[id]', params: { id: 'new', loan: '1' } })}
        />
      </Section>
      {people.length > 1 && (
        <View style={styles.chips}>
          <Chip selected={selected === null} showSelectedOverlay onPress={() => setFilter(null)}>
            {t('common.all')}
          </Chip>
          {people.map((a) => (
            <Chip key={a.id} selected={a.id === selected} showSelectedOverlay onPress={() => setFilter(a.id)}>
              {name(a.id, a.name)}
            </Chip>
          ))}
        </View>
      )}
      {people.length > 0 && (
        <Text variant="labelLarge" style={[styles.historyTitle, { color: theme.colors.onSurfaceVariant }]}>
          {t('common.history')}
        </Text>
      )}
    </>
  );

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('loans.title') }} />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        ListEmptyComponent={people.length > 0 ? <EmptyState icon="history" text={t('loans.noHistory')} /> : null}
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  totals: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  icon: { marginLeft: 16, justifyContent: 'center' },
  balance: { alignSelf: 'center', fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 16 },
  historyTitle: { paddingHorizontal: 28, paddingTop: 16 },
  day: { paddingHorizontal: 28, paddingTop: 12, paddingBottom: 8 },
  list: { paddingBottom: 32 },
});
