import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import type { MonthTotals as Totals } from '@/lib/db/repositories/summary';
import { moneyColors } from '@/theme';

/**
 * Income, expense and balance tiles for a month. `dense` for the top of lists;
 * `onCard` when they sit inside a Section card rather than on the background.
 */
export function MonthTotals({ totals, dense = false, onCard = false }: { totals: Totals; dense?: boolean; onCard?: boolean }) {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const colors = moneyColors(theme.dark);
  const tile = onCard ? theme.colors.elevation.level2 : theme.colors.elevation.level1;
  return (
    <View style={[styles.row, dense && styles.denseRow]}>
      <Total label={t('type.income')} value={f.money(totals.income)} color={colors.income} dense={dense} tile={tile} />
      <Total label={t('type.expense')} value={f.money(totals.expense)} color={theme.colors.onSurface} dense={dense} tile={tile} />
      <Total
        label={t('home.balance')}
        value={f.money(totals.balance)}
        color={totals.balance < 0 ? colors.expense : theme.colors.onSurface}
        dense={dense}
        tile={tile}
        // Savings rate, like Monarch: the share of income not spent.
        caption={!dense && totals.income > totals.expense ? t('home.saved', { percent: Math.round(((totals.income - totals.expense) / totals.income) * 100) }) : undefined}
      />
    </View>
  );
}

export type TotalProps = { label: string; value: string; color: string; dense: boolean; tile: string; caption?: string };

/** One labelled number in a rounded tile. */
export function Total({ label, value, color, dense, tile, caption }: TotalProps) {
  const theme = useTheme();
  return (
    <View
      style={[styles.total, dense && styles.denseTotal, { backgroundColor: tile }]}
      accessible
      accessibilityLabel={[label, value, caption].filter(Boolean).join(' ')}
    >
      <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={1}>
        {label}
      </Text>
      <Text variant={dense ? 'titleSmall' : 'titleMedium'} style={[styles.number, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {caption && (
        <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={1}>
          {caption}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 8 },
  denseRow: { paddingTop: 0, paddingBottom: 8 },
  total: { flex: 1, minWidth: 0, gap: 4, padding: 12, borderRadius: 12 },
  denseTotal: { paddingVertical: 8, gap: 2 },
  number: { fontVariant: ['tabular-nums'] },
});
