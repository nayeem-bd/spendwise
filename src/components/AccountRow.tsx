import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { List, Text } from 'react-native-paper';

import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { useAuthStore } from '@/lib/auth/store';
import type { AccountWithBalance } from '@/lib/db/repositories/accounts';
import { sharingSummary } from '@/lib/db/repositories/sharing';
import { useLocalQuery } from '@/lib/db/useLocalQuery';

import { IconBadge } from './IconBadge';

/** An account and its balance; opens its page. */
export function AccountRow({ account: a }: { account: AccountWithBalance }) {
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const myId = useAuthStore((s) => s.user?.id);
  const shared = useLocalQuery(sharingSummary, ['account_members']);
  const goal = a.targetAmount ? t('goal.progress', { percent: Math.max(0, Math.round((a.balance / a.targetAmount) * 100)), amount: f.money(a.targetAmount) }) : undefined;
  return (
    <List.Item
      title={name(a.id, a.name)}
      description={a.userId !== myId ? t('sharing.sharedBy', { email: shared.get(a.id)?.ownerEmail ?? '' }) : shared.has(a.id) ? t('sharing.shared') : goal}
      left={() => (
        <View style={styles.icon}>
          <IconBadge icon={a.icon} color={a.color} />
        </View>
      )}
      right={() => <Text style={styles.balance}>{a.loan ? f.loan(a.balance) : f.money(a.balance)}</Text>}
      onPress={() => router.push({ pathname: '/accounts/[id]', params: { id: a.id } })}
    />
  );
}

const styles = StyleSheet.create({
  icon: { marginLeft: 16, justifyContent: 'center' },
  balance: { alignSelf: 'center', flexShrink: 0, fontVariant: ['tabular-nums'], fontWeight: '500' },
});
