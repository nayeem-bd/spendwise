import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import { moneyColors } from '@/theme';
import { addDays, daysBetween, monthRange, todayISO, weekdayNames } from '@/utils/date';
import type { Poisha } from '@/utils/money';

/**
 * The month as a calendar heatmap (like Money Manager's calendar tab): each
 * day tinted by how much was spent, with the amount underneath. Weeks start on Sunday.
 */
export function SpendingCalendar({ month, days }: { month: string; days: Poisha[] }) {
  const theme = useTheme();
  const { t, lang } = useT();
  const f = useFormat();
  const colors = moneyColors(theme.dark);
  const today = todayISO();
  const { start } = monthRange(month);
  const leading = (((daysBetween('2023-01-01', start) % 7) + 7) % 7); // 2023-01-01 was a Sunday
  const max = Math.max(1, ...days);
  const cells = [...Array<null>(leading).fill(null), ...days.map((v, i) => ({ iso: addDays(start, i), value: v }))];

  return (
    <View style={styles.calendar}>
      <View style={styles.row}>
        {weekdayNames(lang).map((d) => (
          <Text key={d} variant="labelSmall" style={[styles.cell, styles.head, { color: theme.colors.onSurfaceVariant }]} numberOfLines={1}>
            {d}
          </Text>
        ))}
      </View>
      <View style={styles.row}>
        {cells.map((c, i) => {
          if (!c) return <View key={`blank-${i}`} style={styles.cell} />;
          const { iso } = c;
          const label = t('reports.dayA11y', { day: f.day(iso), amount: f.money(c.value) });
          return (
            <Pressable key={iso} style={styles.cell} disabled={c.value === 0} accessible accessibilityRole={c.value > 0 ? 'button' : undefined} accessibilityLabel={label} onPress={() => router.push({ pathname: '/search', params: { from: iso, to: iso, scope: 'main', type: 'expense' } })}>
              <View style={[styles.day, iso === today && { borderColor: theme.colors.primary, borderWidth: 2 }]}>
                {c.value > 0 && (
                  // sqrt so a few big days don't wash out the rest. Lower cap in dark mode keeps light text at 4.5:1.
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.expense, opacity: 0.12 + (theme.dark ? 0.33 : 0.6) * Math.sqrt(c.value / max) }]} />
                )}
                <Text variant="labelMedium" style={iso > today && { color: theme.colors.onSurfaceVariant }}>
                  {f.num(Number(iso.slice(8)))}
                </Text>
                {c.value > 0 && (
                  // Two lines: Bangla units ("৳১৮ হাজার") don't fit on one.
                  <Text style={styles.amount} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.9}>
                    {f.compact(c.value)}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { width: '100%', maxWidth: 420, alignSelf: 'center' }, // big squares on desktop push the rest down
  row: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, padding: 2 },
  head: { textAlign: 'center', paddingBottom: 4 },
  day: { aspectRatio: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', paddingHorizontal: 2 },
  amount: { fontSize: 11, lineHeight: 12, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
