import { and, asc, count, eq, getTableColumns, isNull, lte, not, notInArray, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';

import type { Poisha } from '@/utils/money';

import { defaultRowId } from '../defaults';
import { newId } from '../id';
import { accounts, transactions, type Account } from '../schema';
import type { LocalDb } from '../types';
import { patchRow, softDeleteRow, upsertRow } from '../write';
import { requireName, ValidationError } from './validate';

export type AccountInput = { name: string; initialBalance: Poisha; icon: string; color: string; savings?: boolean; loan?: boolean };
export type AccountWithBalance = Account & { balance: Poisha };

const notDeleted = isNull(accounts.deletedAt);

const touches = (flag: SQL) =>
  sql`exists (select 1 from ${accounts} where ${flag} and ${accounts.id} in (${transactions.accountId}, ${transactions.toAccountId}))`;

/** Savings and loan accounts: kept out of income/expense totals, budgets and the main lists. */
const hiddenFlag = sql`(${accounts.savings} = 1 or ${accounts.loan} = 1)`;

export const isRegular = (a: Partial<Pick<Account, 'savings' | 'loan'>> | undefined) => !!a && !a.savings && !a.loan;

export const isHiddenAccount = (accountId: SQL | AnyColumn) =>
  sql`exists (select 1 from ${accounts} where ${accounts.id} = ${accountId} and ${hiddenFlag})`;

/**
 * True when the transaction's account or destination is a savings account (DPS,
 * FDR, emergency fund…) or a loan. Those rows stay out of income/expense totals and the
 * main lists. `not exists` keeps rows whose account_id is null in the main view.
 */
export const touchesHidden = touches(hiddenFlag);
export const touchesSavings = touches(sql`${accounts.savings} = 1`);
/** A person you lend to or borrow from, or a loan from your savings. */
export const touchesLoan = touches(sql`${accounts.loan} = 1`);

export type AccountKind = 'regular' | 'savings' | 'loans';

const ofKind = (kind: AccountKind) =>
  ({ regular: not(hiddenFlag), savings: eq(accounts.savings, true), loans: eq(accounts.loan, true) })[kind];

export function listAccounts(db: LocalDb): Account[] {
  return db
    .select()
    .from(accounts)
    .where(and(notDeleted, eq(accounts.archived, false)))
    .orderBy(asc(accounts.createdAt), asc(accounts.name))
    .all();
}

/**
 * The owner's "Carryover" income category. Its rows only move a balance into a
 * month's totals, so wallet balances skip them (they'd count the money twice).
 */
export const carryoverCategoryId = (userId: string) => defaultRowId(userId, 'category', 'carryover');

/** Every carryover category on this device. Carryover rows on an account are written by its owner, so the owners' ids cover them. */
export const carryoverCategoryIds = (db: LocalDb) =>
  db.selectDistinct({ userId: accounts.userId }).from(accounts).all().map((o) => carryoverCategoryId(o.userId));

/**
 * Balances are computed from transactions, never stored. `kind` picks regular, savings or loan accounts.
 * `asOf` ('YYYY-MM-DD') gives the balance at the end of that day.
 */
export function listAccountsWithBalance(db: LocalDb, kind: AccountKind, asOf?: string): AccountWithBalance[] {
  const movement = sql<number>`coalesce(sum(case
      when ${transactions.accountId} = ${accounts.id} and ${transactions.type} = 'income' then ${transactions.amount}
      when ${transactions.accountId} = ${accounts.id} then -${transactions.amount}
      when ${transactions.toAccountId} = ${accounts.id} and ${transactions.type} = 'transfer' then ${transactions.amount}
      else 0 end), 0)`;
  return db
    .select({ ...getTableColumns(accounts), balance: sql<Poisha>`${accounts.initialBalance} + ${movement}`.mapWith(Number) })
    .from(accounts)
    .leftJoin(
      transactions,
      and(
        isNull(transactions.deletedAt),
        asOf ? lte(transactions.occurredOn, asOf) : undefined,
        or(isNull(transactions.categoryId), notInArray(transactions.categoryId, carryoverCategoryIds(db))),
        sql`(${transactions.accountId} = ${accounts.id} or ${transactions.toAccountId} = ${accounts.id})`,
      ),
    )
    .where(and(notDeleted, eq(accounts.archived, false), ofKind(kind)))
    .groupBy(accounts.id)
    .orderBy(asc(accounts.createdAt), asc(accounts.name))
    .all() as AccountWithBalance[];
}

/** The loans you still have to pay back. One shared with you is its owner's to settle. */
export const owedLoans = (loans: AccountWithBalance[], userId: string) => loans.filter((a) => a.userId === userId && a.balance < 0);

export function getAccount(db: LocalDb, id: string): Account | undefined {
  return db.select().from(accounts).where(eq(accounts.id, id)).get();
}

export function createAccount(db: LocalDb, userId: string, input: AccountInput): Account {
  return upsertRow(db, accounts, {
    id: newId(),
    userId,
    name: requireName(input.name),
    initialBalance: input.initialBalance,
    icon: input.icon,
    color: input.color,
    archived: false,
    savings: input.savings ?? false,
    loan: input.loan ?? false,
  });
}

export function updateAccount(db: LocalDb, id: string, input: Partial<AccountInput>): Account {
  // Turning the last regular account into savings or a loan would leave none for expenses.
  if (!isRegular(input) && isRegular(getAccount(db, id))) requireAnotherRegular(db);
  return patchRow(db, accounts, id, {
    ...input,
    ...(input.name !== undefined && { name: requireName(input.name) }),
  });
}

/** Expenses and income need a regular account: refuse to remove or convert the last one. */
function requireAnotherRegular(db: LocalDb): void {
  const regular = db
    .select({ n: count() })
    .from(accounts)
    .where(and(notDeleted, eq(accounts.archived, false), ofKind('regular')))
    .get();
  if ((regular?.n ?? 0) <= 1) throw new ValidationError('You need at least one account');
}

/** Soft delete. The last regular account can't be deleted: transactions need one. */
export function deleteAccount(db: LocalDb, id: string): void {
  const account = getAccount(db, id);
  if (!account || isRegular(account)) requireAnotherRegular(db);
  softDeleteRow(db, accounts, id);
}
