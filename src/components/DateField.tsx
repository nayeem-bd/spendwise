import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Dialog, IconButton, Portal, Text, useTheme } from 'react-native-paper';

import { useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import { addDays, addMonths, daysInCalendarMonth, formatDay, todayISO, weekdayNames } from '@/utils/date';

/** Picks a day from a month grid. Weeks start on Sunday, like the calendar in Reports. */
export function DatePickerDialog({ visible, value, onChange, onDismiss }: { visible: boolean; value: string; onChange: (iso: string) => void; onDismiss: () => void }) {
  const { t } = useT();
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss} style={styles.dialog}>
        {/* Mounted per opening, so it starts on the picked day's month. */}
        {visible && <Calendar value={value} onChange={onChange} />}
        <Dialog.Actions>
          <Button onPress={() => onChange(todayISO())}>{t('home.today')}</Button>
          <Button onPress={onDismiss}>{t('common.cancel')}</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

function Calendar({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const theme = useTheme();
  const { t, lang } = useT();
  const f = useFormat();
  const [month, setMonth] = useState(value.slice(0, 7));
  const today = todayISO();
  const leading = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const days = Array.from({ length: daysInCalendarMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const arrow = (icon: string, label: string, by: number) => (
    <IconButton icon={icon} style={styles.arrow} accessibilityLabel={label} onPress={() => setMonth(addMonths(month, by))} />
  );
  return (
    <Dialog.Content style={styles.content}>
      <View style={styles.head}>
        {arrow('chevron-double-left', t('date.previousYear'), -12)}
        {arrow('chevron-left', t('month.previous'), -1)}
        <Text variant="titleMedium" style={styles.title} accessibilityLiveRegion="polite" numberOfLines={1}>
          {f.calendarMonth(month)}
        </Text>
        {arrow('chevron-right', t('month.next'), 1)}
        {arrow('chevron-double-right', t('date.nextYear'), 12)}
      </View>
      <View style={styles.grid}>
        {weekdayNames(lang).map((d) => (
          <Text key={d} variant="labelSmall" numberOfLines={1} style={[styles.cell, styles.weekday, { color: theme.colors.onSurfaceVariant }]}>
            {d}
          </Text>
        ))}
        {Array.from({ length: leading }, (_, i) => (
          <View key={`blank-${i}`} style={styles.cell} />
        ))}
        {days.map((iso) => {
          const selected = iso === value;
          return (
            <Pressable
              key={iso}
              onPress={() => onChange(iso)}
              accessibilityRole="button"
              accessibilityLabel={formatDay(iso, today, lang)}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.cell,
                styles.day,
                iso === today && { borderWidth: 1, borderColor: theme.colors.primary },
                pressed && { backgroundColor: theme.colors.surfaceVariant },
                selected && { backgroundColor: theme.colors.primary },
              ]}
            >
              <Text style={{ color: selected ? theme.colors.onPrimary : theme.colors.onSurface }}>{f.num(Number(iso.slice(8)))}</Text>
            </Pressable>
          );
        })}
      </View>
    </Dialog.Content>
  );
}

/** ‹ Today › : a day back or forward with the arrows, any day by tapping the date. */
export function DateField({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const { t } = useT();
  const f = useFormat();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <IconButton style={styles.arrow} icon="chevron-left" accessibilityLabel={t('transaction.previousDay')} onPress={() => onChange(addDays(value, -1))} />
      <Button compact icon="calendar" style={styles.date} contentStyle={styles.dateContent} accessibilityHint={t('date.pick')} onPress={() => setOpen(true)}>
        {f.day(value)}
      </Button>
      <IconButton style={styles.arrow} icon="chevron-right" accessibilityLabel={t('transaction.nextDay')} onPress={() => onChange(addDays(value, 1))} />
      <DatePickerDialog
        visible={open}
        value={value}
        onDismiss={() => setOpen(false)}
        onChange={(iso) => {
          setOpen(false);
          onChange(iso);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dialog: { width: '92%', maxWidth: 380, alignSelf: 'center' },
  content: { paddingHorizontal: 12, paddingBottom: 0 },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, textAlign: 'center' },
  arrow: { width: 44, height: 44, margin: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%` },
  weekday: { textAlign: 'center', paddingVertical: 4 },
  day: { height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  field: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  date: { flexShrink: 1 },
  dateContent: { height: 44 },
});
