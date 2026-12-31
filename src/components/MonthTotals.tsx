import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import type { MonthTotals as Totals } from '@/lib/db/repositories/summary';
import { addPoisha, type Poisha } from '@/utils/money';
import { moneyColors } from '@/theme';

/**
 * Income and expense, next to the wallets' balance (`walletBalance`). `dense` for the top of lists; `onCard` when they
 * sit inside a Section card rather than on the background. Without `balance`, the last tile is income − expense (Net).
 */
export function MonthTotals({ totals, balance, dense = false, onCard = false, showIncome = true }: { totals: Totals; balance?: Poisha; dense?: boolean; onCard?: boolean; showIncome?: boolean }) {
  const theme = useTheme();
  const { t } = useT();
  const f = useFormat();
  const colors = moneyColors(theme.dark);
  const tile = onCard ? theme.colors.elevation.level2 : theme.colors.elevation.level1;
  const net = addPoisha(totals.income, -totals.expense as Poisha);
  const last = balance ?? net;
  // adjustsFontSizeToFit does nothing on web, so size them all by the longest (Bangla digits are wide).
  const longest = Math.max(...[showIncome ? totals.income : totals.expense, totals.expense, last].map((v) => f.money(v).length));
  const fontSize = longest > 11 ? 12 : dense || longest > 9 ? 14 : 16;
  return (
    <View style={[styles.row, dense && styles.denseRow]}>
      {showIncome && <Total label={t('type.income')} value={f.money(totals.income)} color={colors.income} dense={dense} fontSize={fontSize} tile={tile} />}
      <Total label={t('type.expense')} value={f.money(totals.expense)} color={theme.colors.onSurface} dense={dense} fontSize={fontSize} tile={tile} />
      <Total
        label={t(balance === undefined ? 'reports.net' : 'home.balance')}
        value={f.money(last)}
        color={last < 0 ? colors.expense : theme.colors.onSurface}
        dense={dense}
        fontSize={fontSize}
        tile={tile}
        // Savings rate, like Monarch: the share of income not spent.
        caption={balance === undefined && net > 0 ? t('home.saved', { percent: Math.round((net / totals.income) * 100) }) : undefined}
      />
    </View>
  );
}

export type TotalProps = { label: string; value: string; color: string; dense: boolean; fontSize?: number; tile: string; caption?: string };

/** One labelled number in a rounded tile. */
export function Total({ label, value, color, dense, fontSize, tile, caption }: TotalProps) {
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
      <Text variant={dense ? 'titleSmall' : 'titleMedium'} style={[styles.number, { color }, fontSize !== undefined && { fontSize }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {caption && (
        <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }} numberOfLines={2}>
          {caption}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 8 },
  denseRow: { paddingTop: 0 },
  total: { flex: 1, minWidth: 0, gap: 4, padding: 12, borderRadius: 12 },
  denseTotal: { paddingVertical: 8, gap: 2 },
  number: { fontVariant: ['tabular-nums'] },
});
