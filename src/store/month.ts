import { create } from 'zustand';

import { addMonths, monthOf, monthStartDay, todayISO } from '@/utils/date';

/** The month shown on Home and Transactions ('YYYY-MM'), shared between tabs, and the day months start on. */
export const useMonthStore = create<{ month: string; startDay: number; shift: (n: number) => void; reset: () => void }>((set) => ({
  month: monthOf(todayISO()),
  startDay: monthStartDay(),
  shift: (n) => set((s) => ({ month: addMonths(s.month, n) })),
  reset: () => set({ month: monthOf(todayISO()), startDay: monthStartDay() }),
}));
