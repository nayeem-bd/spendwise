import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Divider, Searchbar, Text, TextInput, useTheme } from 'react-native-paper';

import { Button, Chip, ChipRow } from '@/components/Controls';
import { DatePickerDialog } from '@/components/DateField';
import { TransactionRow } from '@/components/TransactionRow';
import { translateError, useT, type StringKey } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { getDb } from '@/lib/db/client';
import { useUser } from '@/lib/auth/store';
import { listTags } from '@/lib/db/repositories/summary';
import { listCategories } from '@/lib/db/repositories/categories';
import { searchTotals, searchTransactions, type TransactionFilter } from '@/lib/db/repositories/transactions';
import type { TransactionType } from '@/lib/db/schema';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { exportTransactions } from '@/lib/export/exportTransactions';
import { showNotice } from '@/store/notice';
import { moneyColors } from '@/theme';
import { addMonths, monthOf, monthRange, todayISO } from '@/utils/date';
import { parseTaka } from '@/utils/money';
import { page } from '@/components/layout';
import { EmptyState } from '@/components/EmptyState';
import { CardRow } from '@/components/Section';

const FIRST_PAGE = 500;

type Period = 'all' | 'month' | '3months' | 'year' | 'custom';

const PERIODS: { value: Period; label: StringKey }[] = [
  { value: 'all', label: 'search.allTime' },
  { value: 'month', label: 'search.thisMonth' },
  { value: '3months', label: 'search.last3Months' },
  { value: 'year', label: 'search.thisYear' },
  { value: 'custom', label: 'search.custom' },
];

const TYPES: { value: TransactionType; label: StringKey }[] = [
  { value: 'expense', label: 'type.expense' },
  { value: 'income', label: 'type.income' },
  { value: 'transfer', label: 'type.transfer' },
];

function periodRange(period: Exclude<Period, 'custom'>): { from?: string; to?: string } {
  const today = todayISO();
  const month = monthOf(today);
  switch (period) {
    case 'all':
      return {};
    case 'month':
      return { from: monthRange(month).start, to: today };
    case '3months':
      return { from: monthRange(addMonths(month, -2)).start, to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

export default function SearchScreen() {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const colors = moneyColors(theme.dark);
  const user = useUser();
  // Charts and category rows open this screen already filtered.
  const params = useLocalSearchParams<{ categoryId?: string; type?: TransactionType; from?: string; to?: string; scope?: 'main' }>();
  const [text, setText] = useState('');
  const [period, setPeriod] = useState<Period>(params.from ? 'custom' : 'all');
  const [custom, setCustom] = useState({ from: params.from ?? monthRange(monthOf(todayISO())).start, to: params.to ?? todayISO() });
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [types, setTypes] = useState<TransactionType[]>(params.type ? [params.type] : []);
  const [categoryIds, setCategoryIds] = useState<string[]>(params.categoryId ? [params.categoryId] : []);
  const [minText, setMinText] = useState('');
  const [maxText, setMaxText] = useState('');

  const categories = useLocalQuery((db) => listCategories(db), ['categories']);
  // Each query scans every transaction: wait for a pause in typing.
  const typed = useDebounced(useMemo(() => ({ text, minText, maxText }), [text, minText, maxText]));
  const filter: TransactionFilter = useMemo(
    () => ({
      text: typed.text,
      types,
      categoryIds,
      ...(period === 'custom' ? custom : periodRange(period)),
      scope: params.scope,
      minAmount: parseTaka(typed.minText) ?? undefined,
      maxAmount: parseTaka(typed.maxText) ?? undefined,
    }),
    [typed, types, categoryIds, period, custom, params.scope],
  );
  const tags = useLocalQuery((db) => listTags(db, user.id).slice(0, 20), ['transactions']);
  const [limit, setLimit] = useState(FIRST_PAGE);
  const results = useLocalQuery((db) => searchTransactions(db, filter, limit), ['transactions', 'categories', 'accounts'], [filter, limit]);
  const totals = useLocalQuery((db) => searchTotals(db, filter), ['transactions', 'categories', 'accounts'], [filter]);
  const [exporting, setExporting] = useState(false);
  const exportResults = async () => {
    setExporting(true);
    try {
      await exportTransactions(searchTransactions(getDb(), filter, totals.count));
    } catch (e) {
      showNotice(translateError(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('search.title') }} />
      <FlatList
        data={results}
        // Doubling, because each load re-reads from the top.
        onEndReached={() => results.length === limit && setLimit(limit * 2)}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[page.list, styles.list]}
        ListHeaderComponent={
          <View style={styles.filters}>
            <Searchbar placeholder={t('search.placeholder')} value={text} onChangeText={setText} autoFocus={!params.from} />
            <ChipRow>
              {PERIODS.map((p) => (
                <Chip key={p.value} selected={period === p.value} onPress={() => setPeriod(p.value)}>
                  {t(p.label)}
                </Chip>
              ))}
            </ChipRow>
            {period === 'custom' && (
              <View style={styles.range}>
                <Button mode="outlined" icon="calendar" accessibilityLabel={`${t('transaction.from')} ${f.day(custom.from)}`} onPress={() => setPicking('from')}>
                  {f.day(custom.from)}
                </Button>
                <Text>–</Text>
                <Button mode="outlined" icon="calendar" accessibilityLabel={`${t('transaction.to')} ${f.day(custom.to)}`} onPress={() => setPicking('to')}>
                  {f.day(custom.to)}
                </Button>
              </View>
            )}
            {tags.length > 0 && (
              <ChipRow>
                {tags.map((tag) => (
                  <Chip key={tag} selected={text === tag} onPress={() => setText(text === tag ? '' : tag)}>
                    {tag}
                  </Chip>
                ))}
              </ChipRow>
            )}
            <ChipRow>
              {TYPES.map((ty) => (
                <Chip key={ty.value} selected={types.includes(ty.value)} onPress={() => setTypes(toggle(types, ty.value))}>
                  {t(ty.label)}
                </Chip>
              ))}
            </ChipRow>
            <ChipRow>
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  selected={categoryIds.includes(c.id)}
                  onPress={() => setCategoryIds(toggle(categoryIds, c.id))}
                >
                  {name(c.id, c.name)}
                </Chip>
              ))}
            </ChipRow>
            <View style={styles.amounts}>
              <TextInput style={styles.amount} dense mode="outlined" label={t('search.min')} value={minText} onChangeText={setMinText} keyboardType="decimal-pad" />
              <TextInput style={styles.amount} dense mode="outlined" label={t('search.max')} value={maxText} onChangeText={setMaxText} keyboardType="decimal-pad" />
            </View>
            <Divider />
            <View style={styles.summaryRow}>
              <Text variant="labelLarge" style={styles.summary}>
                {t(totals.count === 1 ? 'search.resultOne' : 'search.results', { count: totals.count })}
                {totals.expense > 0 && <Text style={{ color: theme.colors.onSurface }}> · −{f.money(totals.expense)}</Text>}
                {totals.income > 0 && <Text style={{ color: colors.income }}> · +{f.money(totals.income)}</Text>}
              </Text>
              <Button icon="download" compact onPress={exportResults} loading={exporting} disabled={exporting || results.length === 0}>
                CSV
              </Button>
            </View>
          </View>
        }
        ListFooterComponent={
          totals.count > results.length ? (
            <Text variant="bodySmall" style={[styles.more, { color: theme.colors.onSurfaceVariant }]}>
              {t('search.more', { count: results.length })}
            </Text>
          ) : null
        }
        ListEmptyComponent={<EmptyState icon="magnify-close" text={t('search.empty')} />}
        renderItem={({ item, index }) => (
          <CardRow index={index} count={results.length}>
            <TransactionRow item={item} showDate />
          </CardRow>
        )}
      />
      <DatePickerDialog
        visible={picking !== null}
        value={custom[picking ?? 'from']}
        onDismiss={() => setPicking(null)}
        onChange={(iso) => {
          // Keep the range the right way round.
          setCustom((c) => (picking === 'from' ? { from: iso, to: iso > c.to ? iso : c.to } : { from: iso < c.from ? iso : c.from, to: iso }));
        }}
      />
    </View>
  );
}

function useDebounced<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingBottom: 32 },
  more: { padding: 16, textAlign: 'center' },
  filters: { padding: 16, gap: 12 },
  range: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  amounts: { flexDirection: 'row', gap: 12 },
  amount: { flex: 1 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summary: { flexShrink: 1, fontVariant: ['tabular-nums'] },
});
