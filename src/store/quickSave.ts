import { create } from 'zustand';

import { getDb } from '@/lib/db/client';
import { getMeta, setMeta } from '@/lib/db/meta';

const KEY = 'quickSave'; // a device preference: kept on sign-out (see DEVICE_META_KEYS)

/** Save a new entry as soon as its category is tapped, once an amount is in. */
export const useQuickSaveStore = create<{ on: boolean }>(() => ({ on: false }));

export const loadQuickSave = () => useQuickSaveStore.setState({ on: getMeta(getDb(), KEY) === '1' });

export function setQuickSave(on: boolean): void {
  setMeta(getDb(), KEY, on ? '1' : '0');
  useQuickSaveStore.setState({ on });
}
