import { create } from 'zustand';

import { getDb } from '@/lib/db/client';
import { getMeta, setMeta } from '@/lib/db/meta';

const KEY = 'homeIncome'; // a device preference: kept on sign-out (see DEVICE_META_KEYS)

/** Whether Home shows income: the total, recent entries and upcoming ones. On unless turned off. */
export const useHomeIncomeStore = create<{ shown: boolean }>(() => ({ shown: true }));

export const loadHomeIncome = () => useHomeIncomeStore.setState({ shown: getMeta(getDb(), KEY) !== '0' });

export function setHomeIncome(shown: boolean): void {
  setMeta(getDb(), KEY, shown ? '1' : '0');
  useHomeIncomeStore.setState({ shown });
}
