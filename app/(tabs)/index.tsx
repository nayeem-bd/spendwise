import { router } from 'expo-router';
import { Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { Icon, Text, TouchableRipple, useTheme } from 'react-native-paper';

import { Button } from '@/components/Controls';
import { PullToRefresh } from '@/components/PullToRefresh';
import { AddButtons } from '@/components/AddButtons';
import { DonutChart } from '@/components/DonutChart';
import { IconBadge } from '@/components/IconBadge';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { MonthTotals, Total } from '@/components/MonthTotals';
import { page, useWindowClass } from '@/components/layout';
import { Section } from '@/components/Section';
import { TransactionRow } from '@/components/TransactionRow';
import { useSyncRefresh } from '@/components/useSyncRefresh';
import { AccountRow } from '@/components/AccountRow';
import { Legend } from '@/components/Legend';
import { UpcomingBills } from '@/components/UpcomingBills';
import { EmptyState } from '@/components/EmptyState';
import { useUser } from '@/lib/auth/store';
import { listAccountsWithBalance, owedLoans, walletBalance } from '@/lib/db/repositories/accounts';
import { budgetStatuses } from '@/lib/db/repositories/budgets';
import { categoryComparison, dailyExpense, monthTotals, spendingPace, type CategoryChange } from '@/lib/db/repositories/summary';
import { searchTransactions } from '@/lib/db/repositories/transactions';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { sharingSummary } from '@/lib/db/repositories/sharing';
import { openTransactions } from '@/lib/nav';
import { useSyncStore } from '@/lib/sync/store';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { useHomeIncomeStore } from '@/store/homeIncome';
import { useMonthStore } from '@/store/month';
import { FALLBACK_COLOR, moneyColors } from '@/theme';
import { daysLeftInMonth, monthRange, todayISO } from '@/utils/date';
import { addPoisha, type Poisha } from '@/utils/money';

// Desktop web: the overview and + / − stay in view while the category list scrolls.
// RN's types have no 'sticky', react-native-web passes it through to CSS.
const stickyOnWeb = Platform.OS === 'web' ? ({ position: 'sticky', top: 0 } as unknown as ViewStyle) : null;

export default function HomeScreen() {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const { width, expanded } = useWindowClass();
  const user = useUser();
  const month = useMonthStore((s) => s.month);
  const showIncome = useHomeIncomeStore((s) => s.shown);
  const totals = useLocalQuery((db) => monthTotals(db, month), ['transactions'], [month]);
  const balance = useLocalQuery((db) => walletBalance(db, user.id, month), ['accounts', 'transactions'], [month, user.id]);
  const compared = useLocalQuery((db) => categoryComparison(db, month), ['transactions', 'categories'], [month]);
  const byCategory = compared.filter((c) => c.total > 0);
  const firstSync = useSyncStore((s) => s.firstSync);
  const { start, end } = monthRange(month);
  const recent = useLocalQuery((db) => searchTransactions(db, { from: start, to: end, scope: 'main', types: showIncome ? undefined : ['expense', 'transfer'] }, 5), ['transactions', 'categories', 'accounts'], [start, end, showIncome]);
  const { refreshing, onRefresh } = useSyncRefresh();
  // Fill small phones without overflowing; cap on tablets and desktop.
  const chartSize = expanded ? 280 : Math.max(168, Math.min(260, width - 180));

  const overview = (
    <>
      <MonthSwitcher onCard={expanded} />
      <View style={styles.chart}>
        <DonutChart
          size={chartSize}
          thickness={chartSize / 8}
          emptyColor={theme.colors.surfaceVariant}
          segments={byCategory.map((c) => ({ key: c.categoryId ?? 'none', value: c.total, color: c.color ?? FALLBACK_COLOR, icon: c.icon }))}
        >
          <Text variant="labelLarge" style={{ color: theme.colors.onSurfaceVariant }}>
            {t('home.spent')}
          </Text>
          <Text
            variant="headlineSmall"
            style={[styles.number, styles.centerAmount, { color: theme.colors.onSurface }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={`${t('home.spent')} ${f.money(totals.expense)}`}
          >
            {f.money(totals.expense)}
          </Text>
        </DonutChart>
        {!expanded && byCategory.length > 0 && (
          // The full list below is off-screen on phones.
          <View style={styles.legend}>
            {byCategory.slice(0, 5).map((c) => (
              <Legend key={c.categoryId ?? 'none'} color={c.color ?? FALLBACK_COLOR} label={name(c.categoryId, c.name) || t('common.uncategorized')} />
            ))}
          </View>
        )}
      </View>
      <MonthTotals totals={totals} balance={balance} showIncome={showIncome} onCard={expanded} />
      <PaceRow month={month} onCard={expanded} />
    </>
  );

  const breakdown = (
    <Section title={t('home.byCategory')} style={expanded && styles.flush}>
      {byCategory.length === 0 ? (
        <EmptyState icon={firstSync ? 'cloud-download-outline' : 'chart-donut'} text={t(firstSync ? 'home.downloading' : 'home.empty')} />
      ) : (
        byCategory.map((c) => <CategoryShare key={c.categoryId ?? 'none'} item={c} total={totals.expense} month={month} />)
      )}
    </Section>
  );

  // Tap opens the details, swipe for Edit / Delete (same rows as the Transactions tab).
  const recentList = recent.length > 0 && (
    <Section
      title={t('home.recent')}
      action={
        <Button compact onPress={() => router.navigate('/transactions')}>
          {t('home.seeAll')}
        </Button>
      }
      separators
      style={expanded && styles.flush}
    >
      {recent.map((item) => (
        <TransactionRow key={item.id} item={item} showDate />
      ))}
    </Section>
  );

  const refresh = <PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />;

  if (expanded) {
    // Desktop / large tablet: overview and the + / − buttons on the left, breakdown on the right.
    return (
      <ScrollView contentContainerStyle={[page.wide, styles.content]} refreshControl={refresh}>
        <View style={page.columns}>
          <View style={[page.column, stickyOnWeb]}>
            <Section title={t('home.overview')} style={styles.flush}>
              {overview}
              <AddButtons />
            </Section>
          </View>
          <View style={page.column}>
            <OwedCard style={styles.flush} />
            <Wallets style={styles.flush} />
            <UpcomingBills limit={3} showIncome={showIncome} style={styles.flush} />
            {breakdown}
            {recentList}
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={[page.list, styles.content]} refreshControl={refresh}>
        <OwedCard />
        {overview}
        <Wallets />
        <UpcomingBills limit={3} showIncome={showIncome} />
        {breakdown}
        {recentList}
      </ScrollView>
      <AddButtons />
    </View>
  );
}

/** What is really in each wallet now, whatever month is shown. */
function Wallets({ style }: { style?: ViewStyle }) {
  const { t } = useT();
  const wallets = useLocalQuery((db) => listAccountsWithBalance(db, 'regular'), ['accounts', 'transactions']);
  const shared = useLocalQuery(sharingSummary, ['account_members']);
  return (
    <Section
      title={t('home.wallets')}
      action={
        <Button compact onPress={() => router.push('/accounts')}>
          {t('home.allAccounts')}
        </Button>
      }
      separators
      style={style}
    >
      {wallets.map((a) => (
        <AccountRow key={a.id} account={a} shared={shared} />
      ))}
    </Section>
  );
}

/** Reminder of the loans still to pay back, whatever month is shown. */
function OwedCard({ style }: { style?: ViewStyle }) {
  const theme = useTheme();
  const f = useFormat();
  const name = useDisplayName();
  const user = useUser();
  const owed = useLocalQuery((db) => owedLoans(listAccountsWithBalance(db, 'loans'), user.id), ['accounts', 'transactions'], [user.id]);
  if (owed.length === 0) return null;
  const color = theme.colors.onErrorContainer;
  return (
    <TouchableRipple
      onPress={() => router.push('/accounts')}
      accessibilityRole="button"
      borderless
      style={[styles.owed, { backgroundColor: theme.colors.errorContainer }, style]}
    >
      <View style={styles.owedRow}>
        <Icon source="handshake" size={24} color={color} />
        <View style={styles.shareBody}>
          <Text variant="titleMedium" style={[styles.number, { color }]}>
            {f.loan(addPoisha(...owed.map((a) => a.balance)))}
          </Text>
          <Text variant="bodyMedium" style={[styles.number, { color }]}>
            {owed.map((a) => `${name(a.id, a.name)} ${f.money(-a.balance as Poisha)}`).join(' · ')}
          </Text>
        </View>
        <Icon source="chevron-right" size={24} color={color} />
      </View>
    </TouchableRipple>
  );
}

/**
 * This month's pace: spent today, the average per day so far, and (with a
 * monthly budget) what can still be spent per day, like Money Lover and Copilot.
 */
function PaceRow({ month, onCard }: { month: string; onCard: boolean }) {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const colors = moneyColors(theme.dark);
  const today = todayISO();
  const pace = useLocalQuery((db) => spendingPace(dailyExpense(db, month), month, today), ['transactions'], [month, today]);
  const budget = useLocalQuery((db) => budgetStatuses(db, month).total, ['budgets', 'transactions'], [month]);
  if (!pace) return null;
  const tile = onCard ? theme.colors.elevation.level2 : theme.colors.elevation.level1;
  const left = budget ? budget.amount - budget.spent : 0;
  const days = daysLeftInMonth(month, today);
  return (
    <View style={styles.pace}>
      <Total label={t('home.today')} value={f.money(pace.today)} color={theme.colors.onSurface} dense tile={tile} />
      <Total label={t('home.avgPerDay')} value={f.money(pace.averagePerDay)} color={theme.colors.onSurface} dense tile={tile} />
      {budget && left > 0 && days > 0 && (
        <Total
          label={t('home.leftPerDay')}
          value={f.money(Math.floor(left / days) as Poisha)}
          color={pace.averagePerDay > left / days ? colors.expense : colors.income}
          dense
          tile={tile}
        />
      )}
    </View>
  );
}

/** A category's spending, its share of the month and the change from last month. Opens its transactions. */
function CategoryShare({ item, total, month }: { item: CategoryChange; total: number; month: string }) {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const share = total > 0 ? item.total / total : 0;
  const color = item.color ?? FALLBACK_COLOR;
  const colors = moneyColors(theme.dark);
  const { start, end } = monthRange(month);
  const change = f.money(Math.abs(item.change) as Poisha);
  return (
    <TouchableRipple
      disabled={!item.categoryId}
      accessibilityRole={item.categoryId ? 'button' : undefined}
      onPress={() => openTransactions({ type: 'expense', categoryId: item.categoryId!, from: start, to: end })}
    >
      <View style={styles.share}>
        <IconBadge icon={item.icon} color={color} size={36} />
        <View style={styles.shareBody}>
          <View style={styles.shareLine}>
            <View style={styles.shareName}>
              <Text variant="bodyLarge" numberOfLines={1}>
                {name(item.categoryId, item.name) || t('common.uncategorized')}
              </Text>
              <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {item.count === 1 ? t('home.count1') : t('home.count', { count: item.count })}
                {item.previous > 0 && item.change !== 0 && (
                  <Text style={{ color: item.change > 0 ? colors.expense : colors.income }} accessibilityLabel={t(item.change > 0 ? 'reports.up' : 'reports.down', { amount: change })}>
                    {` · ${item.change > 0 ? '▲' : '▼'} ${change}`}
                  </Text>
                )}
              </Text>
            </View>
            <Text variant="bodyLarge" style={[styles.number, styles.shareAmount]}>
              {f.money(item.total)}
            </Text>
          </View>
          <View style={styles.shareLine}>
            <View style={[styles.track, { backgroundColor: theme.colors.surfaceVariant }]}>
              <View style={[styles.fill, { width: `${Math.max(share * 100, 1)}%`, backgroundColor: color }]} />
            </View>
            <Text variant="labelSmall" style={[styles.number, styles.percent, { color: theme.colors.onSurfaceVariant }]}>
              {f.num(Math.round(share * 100))}%
            </Text>
          </View>
        </View>
      </View>
    </TouchableRipple>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 16, paddingTop: 8 },
  flush: { marginHorizontal: 0 },
  owed: { marginHorizontal: 16, marginTop: 8, marginBottom: 8, borderRadius: 16 },
  owedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  chart: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginVertical: 8, paddingHorizontal: 16 },
  legend: { flexShrink: 1, gap: 8 },
  centerAmount: { maxWidth: '70%' },
  number: { fontVariant: ['tabular-nums'] },
  share: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  shareBody: { flex: 1, minWidth: 0, gap: 4 },
  shareLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  shareName: { flex: 1, minWidth: 0 },
  pace: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  shareAmount: { fontWeight: '500' },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  percent: { minWidth: 32, textAlign: 'right' },
});
