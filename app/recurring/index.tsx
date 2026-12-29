import { router, Stack } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';
import { List, Text, useTheme } from 'react-native-paper';

import { FREQUENCY_KEY } from '@/components/frequency';
import { IconBadge } from '@/components/IconBadge';
import { UpcomingBills } from '@/components/UpcomingBills';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { listRecurring } from '@/lib/db/repositories/recurring';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { moneyColors } from '@/theme';
import { page } from '@/components/layout';
import { EmptyState } from '@/components/EmptyState';
import { CardRow } from '@/components/Section';

export default function RecurringListScreen() {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const colors = moneyColors(theme.dark);
  const rules = useLocalQuery(listRecurring, ['recurring_rules', 'categories', 'accounts']);

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('recurring.title') }} />
      <FlatList
        data={rules}
        contentContainerStyle={[page.list, styles.list]}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={rules.length > 0 ? <UpcomingHeader /> : null}
        ListEmptyComponent={
          <EmptyState icon="repeat" text={t('recurring.empty')} />
        }
        renderItem={({ item, index }) => {
          const tpl = item.template;
          const transfer = tpl.type === 'transfer';
          const schedule = `${t(FREQUENCY_KEY[item.frequency ?? 'monthly'])} · ${item.active ? t('recurring.next', { day: f.day(item.nextRun) }) : t('recurring.paused')}`;
          const account = name(tpl.accountId, item.accountName);
          return (
            <CardRow index={index} count={rules.length}>
              <List.Item
                title={transfer ? t('type.transfer') : name(tpl.categoryId, item.categoryName) || t('common.uncategorized')}
                description={[schedule, transfer ? `${account} → ${name(tpl.toAccountId, item.toAccountName)}` : account, tpl.note]
                  .filter(Boolean)
                  .join(' · ')}
                style={!item.active && styles.paused}
                left={() => (
                  <View style={styles.icon}>
                    <IconBadge
                      icon={transfer ? 'swap-horizontal' : item.categoryIcon}
                      color={transfer ? theme.colors.outline : item.categoryColor}
                    />
                  </View>
                )}
                right={() => (
                  <Text
                    style={[
                      styles.amount,
                      { color: transfer ? theme.colors.onSurfaceVariant : tpl.type === 'income' ? colors.income : theme.colors.onSurface },
                    ]}
                  >
                    {f.money(tpl.amount)}
                  </Text>
                )}
                onPress={() => router.push({ pathname: '/recurring/[id]', params: { id: item.id } })}
              />
            </CardRow>
          );
        }}
      />
    </View>
  );
}

function UpcomingHeader() {
  const { t } = useT();
  const theme = useTheme();
  return (
    <>
      <UpcomingBills style={styles.upcoming} />
      <Text variant="labelLarge" style={[styles.title, { color: theme.colors.onSurfaceVariant }]}>
        {t('recurring.title')}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  icon: { marginLeft: 16, justifyContent: 'center' },
  amount: { alignSelf: 'center', fontVariant: ['tabular-nums'], fontWeight: '500' },
  upcoming: { marginTop: 0 },
  title: { paddingHorizontal: 28, paddingTop: 20, paddingBottom: 8 },
  paused: { opacity: 0.55 },
  list: { paddingTop: 16, paddingBottom: 32 },
});
