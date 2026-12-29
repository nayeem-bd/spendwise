import { getDb } from '@/lib/db/client';
import { notifyChanged } from '@/lib/db/changes';
import { getMeta, setMeta } from '@/lib/db/meta';
import { setMonthStartDay } from '@/utils/date';

import { useMonthStore } from './month';

const KEY = 'monthStart'; // the user's, not the device's: wiped on sign-out, synced by src/lib/sync/profile.ts

export type MonthStart = { day: number; updatedAt: string };

export function getMonthStart(): MonthStart | null {
  const raw = getMeta(getDb(), KEY);
  return raw ? (JSON.parse(raw) as MonthStart) : null;
}

/** Applies the saved day (1 when there is none, e.g. after another user signs in). */
export function loadMonthStart(): void {
  setMonthStartDay(getMonthStart()?.day ?? 1);
  useMonthStore.getState().reset();
}

/** The day each month starts on, e.g. 25 for a salary cycle. Every total is recomputed from it. */
export function saveMonthStart(day: number, updatedAt = new Date().toISOString()): void {
  setMeta(getDb(), KEY, JSON.stringify({ day, updatedAt } satisfies MonthStart));
  loadMonthStart();
  notifyChanged('transactions', 'budgets'); // the rows are the same, their months aren't
}
