import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { IconButton, Text, TouchableRipple, useTheme } from 'react-native-paper';

import { PullToRefresh } from '@/components/PullToRefresh';
import { IconBadge } from '@/components/IconBadge';
import { MonthSwitcher } from '@/components/MonthSwitcher';
import { page, useWindowClass } from '@/components/layout';
import { Section } from '@/components/Section';
import { PaceChart } from '@/components/PaceChart';
import { SpendingCalendar } from '@/components/SpendingCalendar';
import { TrendChart } from '@/components/TrendChart';
import { useSyncRefresh } from '@/components/useSyncRefresh';
import { SegmentedButtons } from '@/components/Controls';
import { MonthTotals } from '@/components/MonthTotals';
import { EmptyState } from '@/components/EmptyState';
import { budgetStatuses } from '@/lib/db/repositories/budgets';
import { categoryComparison, dailyExpense, monthlyTrend, totalsByCategory, type CategoryTotal } from '@/lib/db/repositories/summary';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { useMonthStore } from '@/store/month';
import { moneyColors } from '@/theme';
import { addMonths, daysBetween, monthOf, monthRange, todayISO } from '@/utils/date';
import { addPoisha, type Poisha } from '@/utils/money';

/** Opens the transactions behind a category's number. */
const openCategory = (categoryId: string | null, type: 'expense' | 'income', from: string, to: string) =>
  categoryId && router.push({ pathname: '/search', params: { categoryId, type, from, to, scope: 'main' } });

export default function ReportsScreen() {
  const { t } = useT();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const { expanded } = useWindowClass();
  const { refreshing, onRefresh } = useSyncRefresh();
  return (
    <ScrollView
      contentContainerStyle={[expanded ? page.wide : page.list, styles.content]}
      refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <SegmentedButtons
        style={styles.span}
        value={span}
        onValueChange={(v) => setSpan(v as typeof span)}
        buttons={[
          { value: 'month', label: t('reports.month') },
          { value: 'year', label: t('reports.year') },
        ]}
      />
      {span === 'month' ? <MonthReport /> : <YearReport />}
    </ScrollView>
  );
}

/** Twelve months: totals, the trend, and where the money went and came from. */
function YearReport() {
  const { t } = useT();
  const f = useFormat();
  const theme = useTheme();
  const current = Number(monthOf(todayISO()).slice(0, 4));
  const [year, setYear] = useState(current);
  const first = `${year}-01`;
  const last = `${year}-12`;
  const trend = useLocalQuery((db) => monthlyTrend(db, last, 12), ['transactions'], [year]);
  const expense = useLocalQuery((db) => totalsByCategory(db, 'expense', first, last), ['transactions', 'categories'], [year]);
  const income = useLocalQuery((db) => totalsByCategory(db, 'income', first, last), ['transactions', 'categories'], [year]);
  const totals = { income: addPoisha(...trend.map((m) => m.income)), expense: addPoisha(...trend.map((m) => m.expense)) };
  const { expanded } = useWindowClass();
  const flush = expanded && styles.flush;
  const range = { from: monthRange(first).start, to: monthRange(last).end };
  return (
    <>
      <View style={styles.yearRow}>
        <IconButton icon="chevron-left" style={styles.yearArrow} accessibilityLabel={t('date.previousYear')} onPress={() => setYear(year - 1)} />
        <Text variant="titleMedium" accessibilityLiveRegion="polite">
          {f.num(year)}
        </Text>
        <IconButton icon="chevron-right" style={styles.yearArrow} accessibilityLabel={t('date.nextYear')} disabled={year >= current} onPress={() => setYear(year + 1)} />
      </View>
      <MonthTotals totals={{ ...totals, saved: 0 as Poisha, balance: addPoisha(totals.income, -totals.expense as Poisha) }} balanceLabel={t('reports.net')} />
      <Section title={t('reports.byMonth')} style={flush}>
        <View style={styles.chart}>
          <TrendChart key={year} data={trend} selected={year === current ? monthOf(todayISO()) : last} />
        </View>
      </Section>
      <Breakdown title={t('home.byCategory')} type="expense" items={expense} range={range} style={flush} />
      <Breakdown title={t('reports.incomeByCategory')} type="income" items={income} range={range} style={flush} />
      {expense.length === 0 && income.length === 0 && (
        <Text style={[styles.none, { color: theme.colors.onSurfaceVariant }]}>{t('reports.noneInYear')}</Text>
      )}
    </>
  );
}

/** Categories with their amount and share. Tap one for its transactions. */
function Breakdown({ title, type, items, range, style }: { title: string; type: 'expense' | 'income'; items: CategoryTotal[]; range: { from: string; to: string }; style?: object | false }) {
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const theme = useTheme();
  const total = items.reduce((n, c) => n + c.total, 0);
  if (items.length === 0) return null;
  return (
    <Section title={title} style={style} separators inset={64}>
      {items.map((c) => (
        <TouchableRipple key={c.categoryId ?? 'none'} disabled={!c.categoryId} accessibilityRole="button" onPress={() => openCategory(c.categoryId, type, range.from, range.to)}>
          <View style={styles.row}>
            <IconBadge icon={c.icon} color={c.color} size={36} />
            <Text variant="bodyLarge" numberOfLines={1} style={styles.rowBody}>
              {name(c.categoryId, c.name) || t('common.uncategorized')}
            </Text>
            <View style={styles.rowEnd}>
              <Text variant="bodyLarge" style={[styles.number, styles.total]}>
                {f.money(c.total)}
              </Text>
              <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {f.num(Math.round((c.total / total) * 100))}%
              </Text>
            </View>
          </View>
        </TouchableRipple>
      ))}
    </Section>
  );
}

function MonthReport() {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const colors = moneyColors(theme.dark);
  const month = useMonthStore((s) => s.month);
  const trend = useLocalQuery((db) => monthlyTrend(db, month, 6), ['transactions'], [month]);
  const comparison = useLocalQuery((db) => categoryComparison(db, month), ['transactions', 'categories'], [month]);
  const daily = useLocalQuery((db) => dailyExpense(db, month), ['transactions'], [month]);
  const dailyBefore = useLocalQuery((db) => dailyExpense(db, addMonths(month, -1)), ['transactions'], [month]);
  const budget = useLocalQuery((db) => budgetStatuses(db, month).total?.amount ?? null, ['budgets'], [month]);
  const income = useLocalQuery((db) => totalsByCategory(db, 'income', month), ['transactions', 'categories'], [month]);
  const { start, end } = monthRange(month);
  const previous = f.month(addMonths(month, -1));
  const { expanded } = useWindowClass();
  const today = todayISO();
  const isFuture = month > monthOf(today);
  const upToDay = monthOf(today) === month ? daysBetween(start, today) + 1 : daily.length;

  const paceSection = !isFuture && (
    <Section title={t('reports.pace')} style={expanded && styles.flush}>
      <View style={styles.chart}>
        <PaceChart current={daily} previous={dailyBefore} previousLabel={previous} upToDay={upToDay} budget={budget} />
      </View>
    </Section>
  );

  const calendarSection = (
    <Section title={t('reports.daily')} style={expanded && styles.flush}>
      <View style={styles.calendar}>
        <SpendingCalendar month={month} days={daily} />
      </View>
    </Section>
  );

  const trendSection = (
    <Section title={t('reports.last6')} style={expanded && styles.flush}>
      <View style={styles.chart}>
        <TrendChart data={trend} selected={month} />
      </View>
    </Section>
  );

  const comparisonSection = (
    <Section title={t('reports.vs', { month: previous })} style={expanded && styles.flush} separators inset={64}>
      {comparison.length === 0 && <EmptyState icon="chart-bar" text={t('reports.empty')} />}
      {comparison.map((c) => {
        const up = c.change > 0;
        const pct = c.previous > 0 ? Math.round((Math.abs(c.change) / c.previous) * 100) : null;
        return (
          <TouchableRipple key={c.categoryId ?? 'none'} disabled={!c.categoryId || c.total === 0} accessibilityRole="button" onPress={() => openCategory(c.categoryId, 'expense', start, end)}>
            <View style={styles.row}>
              <IconBadge icon={c.icon} color={c.color} size={36} />
              <View style={styles.rowBody}>
                <Text variant="bodyLarge" numberOfLines={1}>
                  {name(c.categoryId, c.name) || t('common.uncategorized')}
                </Text>
                <Text variant="bodySmall" numberOfLines={1} style={{ color: theme.colors.onSurfaceVariant }}>
                  {t('reports.was', { before: f.money(c.previous) })}
                </Text>
              </View>
              <View style={styles.rowEnd}>
                <Text variant="bodyLarge" style={[styles.number, styles.total]}>
                  {f.money(c.total)}
                </Text>
                <Text
                  variant="labelMedium"
                  style={[styles.number, { color: c.change === 0 ? theme.colors.onSurfaceVariant : up ? colors.expense : colors.income }]}
                  accessibilityLabel={c.change === 0 ? t('reports.noChange') : t(up ? 'reports.up' : 'reports.down', { amount: f.money(Math.abs(c.change) as Poisha) })}
                >
                  {c.change === 0 ? '—' : `${up ? '▲' : '▼'} ${f.money(Math.abs(c.change) as Poisha)}${pct !== null ? ` · ${f.num(pct)}%` : ''}`}
                </Text>
              </View>
            </View>
          </TouchableRipple>
        );
      })}
    </Section>
  );

  const incomeSection = <Breakdown title={t('reports.incomeByCategory')} type="income" items={income} range={{ from: start, to: end }} style={expanded && styles.flush} />;

  return (
    <>
      <MonthSwitcher />
      {expanded ? (
        <View style={page.columns}>
          <View style={page.column}>
            {paceSection}
            {trendSection}
          </View>
          <View style={page.column}>
            {calendarSection}
            {comparisonSection}
            {incomeSection}
          </View>
        </View>
      ) : (
        <>
          {paceSection}
          {calendarSection}
          {comparisonSection}
          {incomeSection}
          {trendSection}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 32 },
  span: { marginHorizontal: 16, marginVertical: 8, maxWidth: 400, width: '92%', alignSelf: 'center' },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  yearArrow: { width: 44, height: 44, margin: 0 },
  none: { textAlign: 'center', padding: 24 },
  flush: { marginHorizontal: 0 },
  chart: { padding: 16 },
  calendar: { padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowEnd: { alignItems: 'flex-end', gap: 2 },
  number: { fontVariant: ['tabular-nums'] },
  total: { fontWeight: '500' },
});
