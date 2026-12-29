import { Stack } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { page } from '@/components/layout';
import { ReceiptStrip } from '@/components/ReceiptStrip';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { getDb } from '@/lib/db/client';
import { getAccount } from '@/lib/db/repositories/accounts';
import { listAttachments } from '@/lib/db/repositories/attachments';
import { getCategory } from '@/lib/db/repositories/categories';
import { memberEmail } from '@/lib/db/repositories/sharing';
import type { Transaction } from '@/lib/db/schema';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { moneyColors } from '@/theme';

const nothing = () => undefined;

/** A transaction added by someone who shares the account with me: view only. */
export function ReadOnlyTransaction({ item }: { item: Transaction }) {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const photoIds = useLocalQuery((db) => listAttachments(db, item.id).map((a) => a.id), ['attachments'], [item.id]);
  const category = item.categoryId ? getCategory(getDb(), item.categoryId) : undefined;
  const from = item.accountId ? getAccount(getDb(), item.accountId) : undefined;
  const to = item.toAccountId ? getAccount(getDb(), item.toAccountId) : undefined;
  const rows: [string, string][] = [
    ...(item.type === 'transfer'
      ? [[t('type.transfer'), `${name(from?.id, from?.name)} → ${name(to?.id, to?.name)}`] as [string, string]]
      : [
          [t('transaction.category'), name(category?.id, category?.name) || t('common.uncategorized')] as [string, string],
          [t('transaction.account'), name(from?.id, from?.name)] as [string, string],
        ]),
    [t('transaction.date'), f.day(item.occurredOn)],
    ...(item.note ? [[t('transaction.note'), item.note] as [string, string]] : []),
  ];
  return (
    <ScrollView contentContainerStyle={[page.narrow, styles.container]}>
      <Stack.Screen options={{ title: t('transaction.title') }} />
      <Text variant="displaySmall" style={[styles.amount, { color: item.type === 'income' ? moneyColors(theme.dark).income : theme.colors.onSurface }]}>
        {f.money(item.amount)}
      </Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text variant="labelLarge">{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      <Text variant="bodyMedium">{t('transaction.addedBy', { email: memberEmail(getDb(), item.userId) ?? '?' })}</Text>
      {photoIds.length > 0 && <ReceiptStrip savedIds={photoIds} pending={[]} onAdd={nothing} onDeleteSaved={nothing} onDeletePending={nothing} readOnly />}
      <Text variant="bodySmall">{t('transaction.readOnly')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  amount: { textAlign: 'center', fontVariant: ['tabular-nums'], marginVertical: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  value: { flexShrink: 1, textAlign: 'right' },
});
