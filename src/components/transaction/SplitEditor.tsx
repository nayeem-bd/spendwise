import { ScrollView, StyleSheet, View } from 'react-native';
import { Button, IconButton, Text, TextInput } from 'react-native-paper';

import { Chip } from '@/components/Controls';
import { useT } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import type { Category } from '@/lib/db/schema';
import { parseTaka, type Poisha } from '@/utils/money';

export type SplitPart = { categoryId: string | null; amountText: string };

/** What is left for the main category after the split parts; null when a part's amount can't be read. */
export function splitRemainder(total: Poisha, parts: SplitPart[]): Poisha | null {
  let left: number = total;
  for (const part of parts) {
    const amount = parseTaka(part.amountText);
    if (!amount) return null;
    left -= amount;
  }
  return left as Poisha;
}

/** Extra categories for one payment. The category picked above gets whatever these leave. */
export function SplitEditor({ total, parts, categories, mainCategoryId, onChange }: { total: Poisha | null; parts: SplitPart[]; categories: Category[]; mainCategoryId: string | null; onChange: (parts: SplitPart[]) => void }) {
  const { t } = useT();
  const f = useFormat();
  const name = useDisplayName();
  const main = categories.find((c) => c.id === mainCategoryId);
  const left = total === null ? null : splitRemainder(total, parts);
  const patch = (index: number, change: Partial<SplitPart>) => onChange(parts.map((p, i) => (i === index ? { ...p, ...change } : p)));
  return (
    <View style={styles.box}>
      {parts.map((part, i) => (
        <View key={i}>
          <View style={styles.line}>
            <TextInput
              style={styles.amount}
              dense
              mode="outlined"
              label={t('recurring.amount')}
              value={part.amountText}
              onChangeText={(amountText) => patch(i, { amountText })}
              keyboardType="decimal-pad"
            />
            <IconButton icon="close" style={styles.remove} accessibilityLabel={t('split.remove')} onPress={() => onChange(parts.filter((_, j) => j !== i))} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
            {categories
              .filter((c) => c.id !== mainCategoryId)
              .map((c) => (
                <Chip key={c.id} selected={part.categoryId === c.id} onPress={() => patch(i, { categoryId: c.id })}>
                  {name(c.id, c.name)}
                </Chip>
              ))}
          </ScrollView>
        </View>
      ))}
      {parts.length > 0 && left !== null && (
        <Text variant="bodyMedium" accessibilityLiveRegion="polite">
          {t('split.left', { name: main ? name(main.id, main.name) : t('transaction.category'), amount: f.money(left) })}
        </Text>
      )}
      <Button icon="call-split" style={styles.add} contentStyle={styles.addContent} onPress={() => onChange([...parts, { categoryId: null, amountText: '' }])}>
        {t(parts.length > 0 ? 'split.addAnother' : 'split.add')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center' },
  amount: { flex: 1 },
  remove: { width: 44, height: 44, margin: 0 },
  chips: { gap: 8, paddingTop: 8 },
  addContent: { height: 44 },
  add: { alignSelf: 'flex-start' },
});
