import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { List, Text, useTheme } from 'react-native-paper';

import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { upcomingOccurrences } from '@/lib/db/repositories/recurring';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { moneyColors } from '@/theme';
import { todayISO } from '@/utils/date';

import { IconBadge } from './IconBadge';
import { Section } from './Section';

/** What repeating transactions will add in the next 30 days. Nothing when there is nothing due. */
export function UpcomingBills({ limit, showIncome = true, style }: { limit?: number; showIncome?: boolean; style?: object | false }) {
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const theme = useTheme();
  const today = todayISO();
  const all = useLocalQuery((db) => upcomingOccurrences(db, today), ['recurring_rules', 'categories', 'accounts'], [today])
    .filter(({ rule }) => showIncome || rule.template.type !== 'income');
  if (all.length === 0) return null;
  return (
    <Section title={t('upcoming.title')} separators style={style}>
      {all.slice(0, limit).map(({ date, rule }) => {
        const { type, amount, categoryId, accountId, toAccountId, note } = rule.template;
        const transfer = type === 'transfer';
        return (
          <List.Item
            key={`${rule.id}:${date}`}
            title={transfer ? `${name(accountId, rule.accountName)} → ${name(toAccountId, rule.toAccountName)}` : name(categoryId, rule.categoryName) || t('common.uncategorized')}
            description={[f.day(date), note].filter(Boolean).join(' · ')}
            left={() => (
              <View style={styles.icon}>
                <IconBadge icon={transfer ? 'swap-horizontal' : rule.categoryIcon} color={transfer ? theme.colors.outline : rule.categoryColor} />
              </View>
            )}
            right={() => (
              <Text style={[styles.amount, { color: type === 'income' ? moneyColors(theme.dark).income : theme.colors.onSurface }]}>{f.money(amount)}</Text>
            )}
            onPress={() => router.push({ pathname: '/recurring/[id]', params: { id: rule.id } })}
          />
        );
      })}
    </Section>
  );
}

const styles = StyleSheet.create({
  icon: { marginLeft: 16, justifyContent: 'center' },
  amount: { alignSelf: 'center', fontVariant: ['tabular-nums'], fontWeight: '500' },
});
