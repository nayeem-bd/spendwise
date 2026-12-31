import { SectionList, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { PullToRefresh } from '@/components/PullToRefresh';
import { AddButtons } from '@/components/AddButtons';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { MonthTotals } from '@/components/MonthTotals';
import { page } from '@/components/layout';
import { CardRow } from '@/components/Section';
import { TransactionRow } from '@/components/TransactionRow';
import { useSyncRefresh } from '@/components/useSyncRefresh';
import { EmptyState } from '@/components/EmptyState';
import { useUser } from '@/lib/auth/store';
import { walletBalance } from '@/lib/db/repositories/accounts';
import { monthTotals } from '@/lib/db/repositories/summary';
import { groupByDay, listTransactions } from '@/lib/db/repositories/transactions';
import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { useMonthStore } from '@/store/month';
import { moneyColors } from '@/theme';

export default function TransactionsScreen() {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const colors = moneyColors(theme.dark);
  const user = useUser();
  const month = useMonthStore((s) => s.month);
  const sections = useLocalQuery(
    (db) => groupByDay(listTransactions(db, { month, scope: 'main' })),
    ['transactions', 'categories', 'accounts'],
    [month],
  );
  const totals = useLocalQuery((db) => monthTotals(db, month), ['transactions'], [month]);
  const balance = useLocalQuery((db) => walletBalance(db, user.id, month), ['accounts', 'transactions'], [month, user.id]);
  const { refreshing, onRefresh } = useSyncRefresh();

  return (
    <View style={styles.container}>
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={
          <>
            <MonthSwitcher />
            {sections.length > 0 && <MonthTotals totals={totals} balance={balance} dense />}
          </>
        }
        ListEmptyComponent={<EmptyState icon="receipt-text-outline" text={t('transactions.empty')} />}
        refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
        stickySectionHeadersEnabled
        renderSectionHeader={({ section }) => (
          <View style={[styles.header, { backgroundColor: theme.colors.background }]}>
            <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
              {f.day(section.day)}
            </Text>
            <Text variant="labelLarge" style={[styles.number, { color: section.net > 0 ? colors.income : theme.colors.onSurfaceVariant }]}>
              {section.net > 0 ? '+' : ''}
              {f.money(section.net)}
            </Text>
          </View>
        )}
        renderItem={({ item, index, section }) => (
          <CardRow index={index} count={section.data.length}>
            <TransactionRow item={item} />
          </CardRow>
        )}
        contentContainerStyle={[page.list, styles.list]}
      />
      <AddButtons />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingBottom: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 28, paddingTop: 16, paddingBottom: 8 },
  number: { fontVariant: ['tabular-nums'] },
});
