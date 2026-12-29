import { and, between, count, desc, eq, gte, isNotNull, isNull, like, max, not, sql, sum } from 'drizzle-orm';

import { addMonths, daysBetween, monthOf, monthRange, monthStartDay } from '@/utils/date';
import { addPoisha, type Poisha } from '@/utils/money';

import { categories, transactions } from '../schema';
import { isHiddenAccount, touchesHidden } from './accounts';
import type { LocalDb } from '../types';

// Totals are always computed from transactions, never stored.
// Rows on savings accounts (DPS, emergency fund…) and loans are left out of every total.

/**
 * `saved`: net money moved from regular wallets into savings accounts and loans. `balance` is what's left of it all.
 */
export type MonthTotals = { income: Poisha; expense: Poisha; saved: Poisha; balance: Poisha };

export type CategoryTotal = {
  categoryId: string | null;
  name: string;
  icon: string | null;
  color: string | null;
  total: Poisha;
  count: number;
};

const inMonth = (month: string, endMonth = month) => {
  const { start } = monthRange(month);
  const { end } = monthRange(endMonth);
  return and(isNull(transactions.deletedAt), between(transactions.occurredOn, start, end), not(touchesHidden));
};

export function monthTotals(db: LocalDb, month: string): MonthTotals {
  const rows = db
    .select({ type: transactions.type, total: sum(transactions.amount).mapWith(Number) })
    .from(transactions)
    .where(inMonth(month))
    .groupBy(transactions.type)
    .all();
  const get = (type: 'income' | 'expense') => (rows.find((r) => r.type === type)?.total ?? 0) as Poisha;
  const income = get('income');
  const expense = get('expense');
  const saved = savedInMonth(db, month);
  return { income, expense, saved, balance: addPoisha(income, -expense as Poisha, -saved as Poisha) };
}

/** Transfers into savings or loans minus transfers back out (lending lowers it, borrowing raises it). Not expenses, but the money is no longer left to spend. */
function savedInMonth(db: LocalDb, month: string): Poisha {
  const { start, end } = monthRange(month);
  const row = db
    .select({
      total: sql<number>`coalesce(sum(case
        when ${isHiddenAccount(transactions.toAccountId)} and not ${isHiddenAccount(transactions.accountId)} then ${transactions.amount}
        when ${isHiddenAccount(transactions.accountId)} and not ${isHiddenAccount(transactions.toAccountId)} then -${transactions.amount}
        else 0 end), 0)`.mapWith(Number),
    })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), eq(transactions.type, 'transfer'), between(transactions.occurredOn, start, end)))
    .get();
  return (row?.total ?? 0) as Poisha;
}

/** Expense (or income) per category from `month` to `endMonth`, biggest first. Deleted categories keep their name. */
export function totalsByCategory(db: LocalDb, type: 'expense' | 'income', month: string, endMonth = month): CategoryTotal[] {
  const total = sum(transactions.amount).mapWith(Number);
  return db
    .select({
      categoryId: transactions.categoryId,
      name: sql<string>`coalesce(${categories.name}, 'Uncategorized')`,
      icon: categories.icon,
      color: categories.color,
      total,
      count: count(),
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .where(and(inMonth(month, endMonth), eq(transactions.type, type)))
    .groupBy(transactions.categoryId)
    .orderBy(desc(total))
    .all() as CategoryTotal[];
}

export const expenseByCategory = (db: LocalDb, month: string) => totalsByCategory(db, 'expense', month);

export type MonthPoint = { month: string; income: Poisha; expense: Poisha };

/** Income and expense for `count` months ending at `endMonth`, oldest first, zero-filled. */
export function monthlyTrend(db: LocalDb, endMonth: string, count = 6): MonthPoint[] {
  const months = Array.from({ length: count }, (_, i) => addMonths(endMonth, i - count + 1));
  const start = monthRange(months[0]!).start;
  const end = monthRange(endMonth).end;
  // Same rule as monthOf(): a date belongs to the month it falls in once shifted back by the start day.
  const month = sql<string>`substr(date(${transactions.occurredOn}, ${`-${monthStartDay() - 1} days`}), 1, 7)`;
  const rows = db
    .select({ month, type: transactions.type, total: sum(transactions.amount).mapWith(Number) })
    .from(transactions)
    .where(
      and(
        isNull(transactions.deletedAt),
        between(transactions.occurredOn, start, end),
        not(touchesHidden),
      ),
    )
    .groupBy(sql`1`, transactions.type)
    .all();
  return months.map((m) => {
    const get = (type: 'income' | 'expense') => (rows.find((r) => r.month === m && r.type === type)?.total ?? 0) as Poisha;
    return { month: m, income: get('income'), expense: get('expense') };
  });
}

export type CategoryChange = CategoryTotal & { previous: Poisha; change: Poisha };

/** Expense per category this month vs the month before, biggest this month first. */
export function categoryComparison(db: LocalDb, month: string): CategoryChange[] {
  const current = expenseByCategory(db, month);
  const previous = expenseByCategory(db, addMonths(month, -1));
  const byId = new Map<string | null, CategoryChange>();
  for (const c of current) byId.set(c.categoryId, { ...c, previous: 0 as Poisha, change: c.total });
  for (const p of previous) {
    const existing = byId.get(p.categoryId);
    if (existing) {
      existing.previous = p.total;
      existing.change = (existing.total - p.total) as Poisha;
    } else {
      byId.set(p.categoryId, { ...p, total: 0 as Poisha, previous: p.total, change: -p.total as Poisha });
    }
  }
  return [...byId.values()].sort((a, b) => b.total - a.total || b.previous - a.previous);
}

/** Expense per day of the month: index 0 is its first day. Zero-filled to the month's length. */
export function dailyExpense(db: LocalDb, month: string): Poisha[] {
  const { start, end } = monthRange(month);
  const rows = db
    .select({ day: transactions.occurredOn, total: sum(transactions.amount).mapWith(Number) })
    .from(transactions)
    .where(and(inMonth(month), eq(transactions.type, 'expense')))
    .groupBy(transactions.occurredOn)
    .all();
  const days = Array.from({ length: daysBetween(start, end) + 1 }, () => 0 as Poisha);
  for (const r of rows) days[daysBetween(start, r.day)] = r.total as Poisha;
  return days;
}

/** Notes used most with a category, most frequent then most recent first: quick picks for the add screen. */
export function frequentNotes(db: LocalDb, categoryId: string, limit = 6): string[] {
  return db
    .select({ note: transactions.note })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), eq(transactions.categoryId, categoryId), isNotNull(transactions.note)))
    .groupBy(transactions.note)
    .orderBy(desc(count()), desc(max(transactions.occurredOn)))
    .limit(limit)
    .all()
    .map((r) => r.note!);
}

/** #tags used in notes, most used first. Tags are just words in the note, so search, sync and CSV already carry them. */
export function listTags(db: LocalDb, userId: string): string[] {
  const uses = new Map<string, number>();
  const notes = db
    .select({ note: transactions.note, n: count() })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), eq(transactions.userId, userId), like(transactions.note, '%#%')))
    .groupBy(transactions.note)
    .all();
  for (const { note, n } of notes) {
    for (const [tag] of note!.toLowerCase().matchAll(/#[\p{L}\p{M}\p{N}_]+/gu)) uses.set(tag, (uses.get(tag) ?? 0) + n);
  }
  return [...uses].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}

/** How often each category was used since `since`, to put the usual ones first when adding. */
export function categoryUse(db: LocalDb, userId: string, since: string): Map<string, number> {
  const rows = db
    .select({ id: transactions.categoryId, n: count() })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), eq(transactions.userId, userId), isNotNull(transactions.categoryId), gte(transactions.occurredOn, since)))
    .groupBy(transactions.categoryId)
    .all();
  return new Map(rows.map((r) => [r.id!, r.n]));
}

export type Pace = { today: Poisha; averagePerDay: Poisha; elapsed: number };

/**
 * Today's spending and the average per day so far, from `dailyExpense`. Null
 * unless `month` is the current one: past months have no "today", future ones no pace.
 */
export function spendingPace(days: Poisha[], month: string, today: string): Pace | null {
  if (monthOf(today) !== month) return null;
  const elapsed = daysBetween(monthRange(month).start, today) + 1;
  const spent = days.slice(0, elapsed).reduce((a, b) => a + b, 0);
  return { today: days[elapsed - 1] ?? (0 as Poisha), averagePerDay: (Math.round(spent / elapsed / 100) * 100) as Poisha /* whole taka: paisa is noise in an average */, elapsed };
}
