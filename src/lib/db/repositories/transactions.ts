import { and, between, count, desc, eq, getTableColumns, gte, inArray, isNull, lte, not, or, sql, sum, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';

import { monthRange } from '@/utils/date';

import type { Poisha } from '@/utils/money';

import { newId } from '../id';
import { accounts, categories, recurringRules, transactions, type Transaction } from '../schema';
import type { LocalDb } from '../types';
import { patchRow, softDeleteRow, upsertRow } from '../write';
import { carryoverCategoryId, carryoverCategoryIds, touchesHidden, touchesLoan, touchesSavings } from './accounts';
import { deleteAttachmentsOf } from './attachments';
import { ValidationError } from './validate';

type Common = {
  amount: Poisha;
  accountId: string;
  note: string | null;
  occurredOn: string; // 'YYYY-MM-DD'
};

export type TransactionInput =
  | (Common & { type: 'expense' | 'income'; categoryId: string })
  | (Common & { type: 'transfer'; toAccountId: string });

/** An expense or income (has a category). */
export type EntryInput = Extract<TransactionInput, { type: 'expense' | 'income' }>;

export type TransactionListItem = Transaction & {
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountName: string | null;
  toAccountName: string | null;
};

/** Validated fields as stored: transfers have no category, others no destination. */
export type ValidFields = Common & { type: Transaction['type']; categoryId: string | null; toAccountId: string | null };

export function validateTransaction(input: TransactionInput): ValidFields {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new ValidationError('Enter an amount above ৳0');
  if (!input.accountId) throw new ValidationError(input.type === 'transfer' ? 'Pick the account to move from' : 'Pick an account');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurredOn)) throw new ValidationError('Invalid date');
  const note = input.note?.trim() || null;
  const common = { amount: input.amount, accountId: input.accountId, occurredOn: input.occurredOn, note };

  switch (input.type) {
    case 'expense':
    case 'income':
      if (!input.categoryId) throw new ValidationError('Pick a category');
      return { ...common, type: input.type, categoryId: input.categoryId, toAccountId: null };
    case 'transfer':
      if (!input.toAccountId) throw new ValidationError('Pick the account to move to');
      if (input.toAccountId === input.accountId) throw new ValidationError('Pick two different accounts');
      return { ...common, type: 'transfer', categoryId: null, toAccountId: input.toAccountId };
    default:
      throw new ValidationError('Invalid type');
  }
}

/** Creates a transaction, or updates it when `id` is given. */
export function saveTransaction(db: LocalDb, userId: string, input: TransactionInput, id?: string): Transaction {
  const valid = validateTransaction(input);
  if (id) return patchRow(db, transactions, id, valid);
  return upsertRow(db, transactions, { id: newId(), userId, ...valid, recurringId: null });
}

/**
 * A loan whose money is already spent: borrowed into the account and spent from
 * it, so the account's balance stays put while the debt and the expense both count.
 */
export function saveSpentLoan(db: LocalDb, userId: string, input: Common & { categoryId: string }, loanId: string): Transaction {
  const { categoryId, ...common } = input;
  return db.transaction((tx) => {
    // The expense first: the user's mistakes (no category) throw before anything is written and screens refresh.
    const expense = saveTransaction(tx, userId, { ...common, type: 'expense', categoryId });
    saveTransaction(tx, userId, { ...common, type: 'transfer', accountId: loanId, toAccountId: common.accountId });
    return expense;
  });
}

export function deleteTransaction(db: LocalDb, id: string): void {
  softDeleteRow(db, transactions, id);
  deleteAttachmentsOf(db, id);
}

export function getTransaction(db: LocalDb, id: string): Transaction | undefined {
  return db.select().from(transactions).where(eq(transactions.id, id)).get();
}

const toAccounts = alias(accounts, 'to_accounts');

/** On web one query result can't exceed 1 MB: past that the SQLite worker crashes and the page freezes for 10 s. */
const PAGE_ROWS = 500;

function selectList(db: LocalDb, where: SQL | undefined, limit: number): TransactionListItem[] {
  const items: TransactionListItem[] = [];
  while (items.length < limit) {
    const size = Math.min(PAGE_ROWS, limit - items.length);
    const page = selectPage(db, where, size, items.at(-1));
    items.push(...page);
    if (page.length < size) break;
  }
  return items;
}

function selectPage(db: LocalDb, where: SQL | undefined, limit: number, after?: TransactionListItem): TransactionListItem[] {
  // Continue after the last row (not OFFSET, which re-reads every earlier page).
  const rest = after && sql`(${transactions.occurredOn}, ${transactions.createdAt}, ${transactions.id}) < (${after.occurredOn}, ${after.createdAt}, ${after.id})`;
  return db
    .select({
      ...getTableColumns(transactions),
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      accountName: accounts.name,
      toAccountName: toAccounts.name,
      // Only while the rule still exists: rows from a deleted rule are plain transactions to the user.
      recurringId: recurringRules.id,
    })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(toAccounts, eq(toAccounts.id, transactions.toAccountId))
    .leftJoin(recurringRules, and(eq(recurringRules.id, transactions.recurringId), isNull(recurringRules.deletedAt)))
    .where(and(isNull(transactions.deletedAt), where, rest))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt), desc(transactions.id)) // id: ties must not move between pages
    .limit(limit)
    .all();
}

export type ListOptions = {
  month?: string; // 'YYYY-MM'
  limit?: number;
  /** 'main': hide rows touching a savings or loan account; 'savings' / 'loans': only those; 'all' (default): everything, e.g. CSV. */
  scope?: 'main' | 'savings' | 'loans' | 'all';
  /** Only rows from or to this account. */
  accountId?: string;
};

/**
 * Newest first, optionally for one month. Category/account names come from
 * rows even if those were deleted.
 */
export function listTransactions(db: LocalDb, options: ListOptions = {}): TransactionListItem[] {
  const { month, limit = 1000, scope = 'all', accountId } = options;
  const range = month ? monthRange(month) : null;
  return selectList(
    db,
    and(
      range ? between(transactions.occurredOn, range.start, range.end) : undefined,
      { main: not(touchesHidden), savings: touchesSavings, loans: touchesLoan, all: undefined }[scope],
      accountId ? or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId)) : undefined,
    ),
    limit,
  );
}

export type TransactionFilter = {
  /** Matches the note, category name or account name (case-insensitive). */
  text?: string;
  types?: Transaction['type'][];
  categoryIds?: string[];
  from?: string; // 'YYYY-MM-DD', inclusive
  to?: string;
  minAmount?: Poisha;
  maxAmount?: Poisha;
};

/** LIKE pattern for a literal substring: % and _ in user input are not wildcards. */
const containsPattern = (text: string) => `%${text.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function searchWhere(filter: TransactionFilter): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  const text = filter.text?.trim();
  if (text) {
    const pattern = containsPattern(text);
    const like = (column: SQL | typeof transactions.note) => sql`lower(${column}) like ${pattern} escape '\\'`;
    conditions.push(or(like(transactions.note), like(sql`${categories.name}`), like(sql`${accounts.name}`), like(sql`${toAccounts.name}`)));
  }
  if (filter.types?.length) conditions.push(inArray(transactions.type, filter.types));
  if (filter.categoryIds?.length) conditions.push(inArray(transactions.categoryId, filter.categoryIds));
  if (filter.from) conditions.push(gte(transactions.occurredOn, filter.from));
  if (filter.to) conditions.push(lte(transactions.occurredOn, filter.to));
  if (filter.minAmount !== undefined) conditions.push(gte(transactions.amount, filter.minAmount));
  if (filter.maxAmount !== undefined) conditions.push(lte(transactions.amount, filter.maxAmount));
  return and(...conditions);
}

/** Matches, newest first. The screen lists up to `limit`; searchTotals covers all of them. */
export function searchTransactions(db: LocalDb, filter: TransactionFilter, limit = 2000): TransactionListItem[] {
  return selectList(db, searchWhere(filter), limit);
}

/** Count, income and expense of every match (transfers and carried-over balances aren't income or expense). */
export function searchTotals(db: LocalDb, filter: TransactionFilter): { count: number; income: Poisha; expense: Poisha } {
  const isCarried = sql<number>`coalesce(${inArray(transactions.categoryId, carryoverCategoryIds(db))}, 0)`;
  const rows = db
    .select({ type: transactions.type, isCarried, n: count(), total: sum(transactions.amount).mapWith(Number) })
    .from(transactions)
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(toAccounts, eq(toAccounts.id, transactions.toAccountId))
    .where(and(isNull(transactions.deletedAt), searchWhere(filter)))
    .groupBy(transactions.type, isCarried)
    .all();
  const total = (type: 'income' | 'expense') => (rows.find((r) => r.type === type && !r.isCarried)?.total ?? 0) as Poisha;
  return { count: rows.reduce((n, r) => n + r.n, 0), income: total('income'), expense: total('expense') };
}

/** Money carried over from last month: already counted as income when it came in. */
const isCarried = (t: TransactionListItem) => t.type === 'income' && t.categoryId === carryoverCategoryId(t.userId);

export type DaySection = { day: string; net: Poisha; data: TransactionListItem[] };

/** Groups a newest-first list into days, with each day's income minus expense (transfers and carried-over balances don't count). */
export function groupByDay(items: readonly TransactionListItem[]): DaySection[] {
  const sections: DaySection[] = [];
  for (const item of items) {
    let section = sections.at(-1);
    if (!section || section.day !== item.occurredOn) {
      section = { day: item.occurredOn, net: 0 as Poisha, data: [] };
      sections.push(section);
    }
    section.data.push(item);
    const signed = item.type === 'income' && !isCarried(item) ? item.amount : item.type === 'expense' ? -item.amount : 0;
    section.net = (section.net + signed) as Poisha;
  }
  return sections;
}
