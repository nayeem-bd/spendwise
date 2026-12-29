import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Button } from 'react-native-paper';

import { useT } from '@/i18n/i18n';

import { useMonthStore } from '@/store/month';
import { solidColors } from '@/theme';
import { monthOf, monthRange, todayISO } from '@/utils/date';

import { page } from './layout';

/** The big − / + buttons that open Add Transaction. */
export function AddButtons() {
  const { t } = useT();
  const month = useMonthStore((s) => s.month);
  const open = (type: 'expense' | 'income') => {
    // Looking at another month: start on its nearest day instead of saving to today.
    const current = monthOf(todayISO());
    const { start, end } = monthRange(month);
    router.push({ pathname: '/transaction/[id]', params: { id: 'new', type, ...(month !== current && { date: month < current ? end : start }) } });
  };
  return (
    <View style={[page.narrow, styles.row]}>
      <Button mode="contained" icon="minus" buttonColor={solidColors.expense} textColor="#fff" style={styles.button} contentStyle={styles.content} onPress={() => open('expense')}>
        {t('type.expense')}
      </Button>
      <Button mode="contained" icon="plus" buttonColor={solidColors.income} textColor="#fff" style={styles.button} contentStyle={styles.content} onPress={() => open('income')}>
        {t('type.income')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, padding: 16 },
  button: { flex: 1 },
  content: { height: 56 },
});
