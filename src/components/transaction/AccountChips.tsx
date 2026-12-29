import { StyleSheet, View } from 'react-native';

import { Chip } from '@/components/Controls';
import { useDisplayName } from '@/i18n/names';
import { useUser } from '@/lib/auth/store';
import { sharingSummary } from '@/lib/db/repositories/sharing';
import type { Account } from '@/lib/db/schema';
import { useLocalQuery } from '@/lib/db/useLocalQuery';

/** Account name, with the owner's for one shared with you: two "Cash" accounts must be told apart. */
export function useAccountLabel() {
  const name = useDisplayName();
  const user = useUser();
  const shared = useLocalQuery(sharingSummary, ['account_members']);
  return {
    shared,
    label: (a: Account) => {
      const owner = a.userId !== user.id ? shared.get(a.id)?.ownerEmail.split('@')[0] : undefined;
      return owner ? `${name(a.id, a.name)} · ${owner}` : name(a.id, a.name);
    },
  };
}

export function AccountChips({ accounts, value, onChange, disabledId }: { accounts: Account[]; value: string | null; onChange: (id: string) => void; disabledId?: string | null }) {
  const { label, shared } = useAccountLabel();
  return (
    <View style={styles.chips}>
      {accounts.map((a) => (
        <Chip key={a.id} selected={a.id === value} icon={shared.has(a.id) ? 'account-multiple' : undefined} disabled={a.id === disabledId} onPress={() => onChange(a.id)}>
          {label(a)}
        </Chip>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });
