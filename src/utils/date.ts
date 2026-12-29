import { localDigits, type Lang } from './digits';

// Dates are plain 'YYYY-MM-DD' strings in the user's local calendar.
// Arithmetic is done in UTC on those strings so DST never shifts a day.

const pad = (n: number) => String(n).padStart(2, '0');

export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const toUTC = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};

export function addDays(iso: string, days: number): string {
  const date = toUTC(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

const NAMES = {
  en: {
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    today: 'Today',
    yesterday: 'Yesterday',
    tomorrow: 'Tomorrow',
  },
  bn: {
    days: ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'],
    months: ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'],
    today: 'আজ',
    yesterday: 'গতকাল',
    tomorrow: 'আগামীকাল',
  },
} as const;

/** "Today", "Yesterday", or "Sat, 3 Oct 2026" (Bangla: "আজ", "শনি, ৩ অক্টো ২০২৬"). */
export function formatDay(iso: string, today = todayISO(), lang: Lang = 'en'): string {
  const names = NAMES[lang];
  if (iso === today) return names.today;
  if (iso === addDays(today, -1)) return names.yesterday;
  if (iso === addDays(today, 1)) return names.tomorrow;
  const d = toUTC(iso);
  return localDigits(`${names.days[d.getUTCDay()]}, ${d.getUTCDate()} ${names.months[d.getUTCMonth()]} ${d.getUTCFullYear()}`, lang);
}

// ---- Months ('YYYY-MM') ----
//
// A month can start on another day (a salary cycle, e.g. the 25th). It keeps the
// name of the calendar month it starts in: with day 25, '2026-10' is 25 Oct – 24 Nov.

let startDay = 1;
export const monthStartDay = () => startDay;
/** 1–28, so every month has that day. Set through src/store/monthStart.ts, which also refreshes the screens. */
export const setMonthStartDay = (day: number) => {
  startDay = Math.min(28, Math.max(1, Math.trunc(day) || 1));
};

const calendarMonth = (iso: string) => iso.slice(0, 7);

export const monthOf = (iso: string): string => calendarMonth(addDays(iso, 1 - startDay));

export const daysBetween = (from: string, to: string): number => (toUTC(to).getTime() - toUTC(from).getTime()) / 86_400_000;

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y! * 12 + (m! - 1) + n;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** Last day of the calendar month, 28–31. */
export function daysInCalendarMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
}

/** First and last day of a month as 'YYYY-MM-DD'. */
export function monthRange(month: string): { start: string; end: string } {
  const start = `${month}-${pad(startDay)}`;
  return { start, end: addDays(`${addMonths(month, 1)}-${pad(startDay)}`, -1) };
}

/** `day` (default: the same day) `n` months away, clamped to short months: 31 Mar − 1 → 28 Feb. */
export function shiftMonth(iso: string, n: number, day = Number(iso.slice(8))): string {
  const month = addMonths(calendarMonth(iso), n);
  return `${month}-${pad(Math.min(day, daysInCalendarMonth(month)))}`;
}

/** Days of `month` still ahead, counting today: the whole month if it is in the future, 0 if it is over. */
export function daysLeftInMonth(month: string, today = todayISO()): number {
  const { start, end } = monthRange(month);
  if (today > end) return 0;
  return daysBetween(today < start ? start : today, end) + 1;
}

/** "Oct 2026", whatever day the user's months start on. */
export const formatCalendarMonth = (month: string, lang: Lang = 'en'): string => localDigits(`${shortMonth(month, lang)} ${month.slice(0, 4)}`, lang);

/** "Oct 2026", or "25 Oct – 24 Nov 2026" when months start on another day. */
export function formatMonth(month: string, lang: Lang = 'en'): string {
  if (startDay === 1) return formatCalendarMonth(month, lang);
  const { end } = monthRange(month); // "25 Oct – 24 Nov 2026"
  return localDigits(`${startDay} ${shortMonth(month, lang)} – ${Number(end.slice(8))} ${shortMonth(end, lang)} ${end.slice(0, 4)}`, lang);
}

// ---- Recurrence ----

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

/**
 * The occurrence after `iso`. Monthly and yearly keep the original day of
 * month (`anchorDay`), clamped to short months: an anchor of 31 gives
 * Jan 31 → Feb 28 → Mar 31, never drifting to the 28th.
 */
export function nextOccurrence(iso: string, frequency: Frequency, anchorDay: number): string {
  if (frequency === 'daily') return addDays(iso, 1);
  if (frequency === 'weekly') return addDays(iso, 7);
  return shiftMonth(iso, frequency === 'monthly' ? 1 : 12, anchorDay);
}

/** How far through `month` today is (0–1, counting today as done), or null unless it is the current month. */
export function monthElapsed(month: string, today = todayISO()): number | null {
  if (monthOf(today) !== month) return null;
  const { start, end } = monthRange(month);
  return (daysBetween(start, today) + 1) / (daysBetween(start, end) + 1);
}

/** Short weekday names starting Sunday, for calendar headers. */
export const weekdayNames = (lang: Lang = 'en'): readonly string[] => NAMES[lang].days;

/** "Oct": short month name for chart labels. */
export const shortMonth = (month: string, lang: Lang = 'en'): string => NAMES[lang].months[Number(month.slice(5, 7)) - 1]!;
