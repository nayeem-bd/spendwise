import { useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import type { MonthPoint } from '@/lib/db/repositories/summary';
import { moneyColors } from '@/theme';
import { shortMonth } from '@/utils/date';
import type { Poisha } from '@/utils/money';

import { Legend } from './Legend';

const HEIGHT = 200;
const LABEL_HEIGHT = 20;
const TOP_PAD = 16;

/** Grouped income/expense bars per month, drawn with plain SVG so it matches on every platform. Tap a month for its numbers. */
export function TrendChart({ data, selected }: { data: MonthPoint[]; selected: string }) {
  const theme = useTheme();
  const { t, lang } = useT();
  const f = useFormat();
  const colors = moneyColors(theme.dark);
  const font = theme.fonts.labelSmall.fontFamily; // SVG text defaults to serif on web
  const [width, setWidth] = useState(0);
  const [tapped, setTapped] = useState<string | null>(null);
  const picked = data.find((d) => d.month === (tapped ?? selected)) ?? data.at(-1);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expense]));
  const plot = HEIGHT - LABEL_HEIGHT - TOP_PAD;
  const slot = width / Math.max(data.length, 1);
  const bar = Math.max(4, Math.min(18, slot / 4));
  const y = (v: number) => TOP_PAD + plot - (v / max) * plot;

  return (
    <View onLayout={onLayout}>
      {width > 0 && (
        <Svg width={width} height={HEIGHT} importantForAccessibility="no-hide-descendants">
          <Line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={theme.colors.outlineVariant} strokeWidth={1} />
          <SvgText x={2} y={TOP_PAD - 4} fontSize={11} fontFamily={font} fill={theme.colors.onSurfaceVariant}>
            {f.compact(max as Poisha)}
          </SvgText>
          {data.map((d, i) => {
            const cx = slot * i + slot / 2;
            const isSelected = d.month === picked?.month;
            return [
              <Rect key={`${d.month}-i`} x={cx - bar - 1} y={y(d.income)} width={bar} height={y(0) - y(d.income)} rx={3} fill={colors.income} opacity={isSelected ? 1 : 0.55} />,
              <Rect key={`${d.month}-e`} x={cx + 1} y={y(d.expense)} width={bar} height={y(0) - y(d.expense)} rx={3} fill={colors.expense} opacity={isSelected ? 1 : 0.55} />,
              <SvgText
                key={`${d.month}-l`}
                x={cx}
                y={HEIGHT - 4}
                fontSize={11}
                fontFamily={font}
                fontWeight={isSelected ? '600' : '400'}
                textAnchor="middle"
                fill={theme.colors.onSurface}
              >
                {shortMonth(d.month, lang)}
              </SvgText>,
            ];
          })}
        </Svg>
      )}
      <View style={styles.slots}>
        {data.map((d) => (
          <Pressable
            key={d.month}
            style={styles.slot}
            onPress={() => setTapped(d.month)}
            accessibilityRole="button"
            accessibilityState={{ selected: d.month === picked?.month }}
            accessibilityLabel={t('reports.a11yMonth', { month: f.month(d.month), income: f.money(d.income), expense: f.money(d.expense) })}
          />
        ))}
      </View>
      {picked && (
        <Text variant="bodyMedium" style={styles.picked}>
          {t('reports.a11yMonth', { month: f.month(picked.month), income: f.money(picked.income), expense: f.money(picked.expense) })}
        </Text>
      )}
      <View style={styles.legend}>
        <Legend color={colors.income} label={t('type.income')} />
        <Legend color={colors.expense} label={t('type.expense')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slots: { position: 'absolute', top: 0, left: 0, right: 0, height: HEIGHT, flexDirection: 'row' },
  slot: { flex: 1 },
  picked: { textAlign: 'center', marginVertical: 8, fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 4 },
});
