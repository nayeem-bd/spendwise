import { useMemo } from 'react';

import { formatCalendarMonth, formatDay, formatMonth, todayISO } from '@/utils/date';
import { localDigits } from '@/utils/digits';
import { formatBDT, formatBDTCompact, type Poisha } from '@/utils/money';

import { usePrivacyStore } from '@/store/privacy';

import { useT } from './i18n';

const MASK = '৳••••';

/** Money, dates and numbers in the current language; amounts masked while "Hide amounts" is on. */
export function useFormat() {
  const { lang, t } = useT();
  const hidden = usePrivacyStore((s) => s.hidden);
  return useMemo(() => {
    const bangla = lang === 'bn';
    const money = (amount: Poisha) => (hidden ? MASK : formatBDT(amount, { bangla }));
    return {
      money,
      compact: (amount: Poisha) => (hidden ? MASK : formatBDTCompact(amount, { bangla })),
      day: (iso: string) => formatDay(iso, todayISO(), lang),
      month: (month: string) => formatMonth(month, lang),
      calendarMonth: (month: string) => formatCalendarMonth(month, lang),
      num: (n: number | string) => localDigits(String(n), lang),
      /** A loan account's balance: above zero they owe you, below zero you owe them. */
      loan: (balance: Poisha) => {
        if (balance > 0) return t('loans.owesYou', { amount: money(balance) });
        if (balance < 0) return t('loans.owedByYou', { amount: money(-balance as Poisha) });
        return t('loans.settled');
      },
    };
  }, [lang, t, hidden]);
}
