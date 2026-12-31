import { and, asc, count, eq, getTableColumns, isNull, not, sql } from 'drizzle-orm';

import { monthOf, monthRange, todayISO } from '@/utils/date';
import { addPoisha, type Poisha } from '@/utils/money';

import { newId } from '../id';
import { accounts, transactions, type Account } from '../schema';
import type { LocalDb } from '../types';
import { patchRow, softDeleteRow, upsertRow } from '../write';
import { requireName, ValidationError } from './validate';

export type AccountInput = { name: string; initialBalance: Poisha; icon: string; color: string; savings?: boolean; loan?: boolean; targetAmount?: Poisha | null; targetDate?: string | null };
export type AccountWithBalance = Account & { balance: Poisha };

const notDeleted = isNull(accounts.deletedAt);

/** Savings and loan accounts: kept out of income/expense totals, budgets and the main lists. */
const hiddenFlag = sql`(${accounts.savings} = 1 or ${accounts.loan} = 1)`;

export const isRegular = (a: Partial<Pick<Account, 'savings' | 'loan'>> | undefined) => !!a && !a.savings && !a.loan;

/**
 * True when the transaction's account or destination is a savings account (DPS,
 * FDR, emergency fund…) or a loan. Those rows stay out of income/expense totals and the
 * main lists. `not exists` keeps rows whose account_id is null in the main view.
 */
export const touchesHidden = sql`exists (select 1 from ${accounts} where ${hiddenFlag} and ${accounts.id} in (${transactions.accountId}, ${transactions.toAccountId}))`;
/** Every account is exactly one of these: a loan from your own savings counts as a loan. */
export type AccountKind = 'regular' | 'savings' | 'loans';

const ofKind = (kind: AccountKind) =>
  ({ regular: not(hiddenFlag), savings: and(eq(accounts.savings, true), eq(accounts.loan, false)), loans: eq(accounts.loan, true) })[kind];

export function listAccounts(db: LocalDb): Account[] {
  return db
    .select()
    .from(accounts)
    .where(and(notDeleted, eq(accounts.archived, false)))
    .orderBy(asc(accounts.createdAt), asc(accounts.name))
    .all();
}

/** Balances are computed from transactions, never stored. All accounts, or only one kind; `until` leaves out later transactions. */
export function listAccountsWithBalance(db: LocalDb, kind?: AccountKind, until?: string): AccountWithBalance[] {
  const counted = until ? sql`deleted_at is null and occurred_on <= ${until}` : sql`deleted_at is null`;
  // One pass over the transactions: joining them to each account scans them all once per account.
  const moved = sql`(
    select id, sum(amount) as total from (
      select account_id as id, case when type = 'income' then amount else -amount end as amount from ${transactions} where ${counted}
      union all
      select to_account_id, amount from ${transactions} where ${counted} and type = 'transfer'
    ) group by id) as moved`;
  return db
    .select({ ...getTableColumns(accounts), balance: sql<Poisha>`${accounts.initialBalance} + coalesce(moved.total, 0)`.mapWith(Number) })
    .from(accounts)
    .leftJoin(moved, sql`moved.id = ${accounts.id}`)
    .where(and(notDeleted, eq(accounts.archived, false), kind && ofKind(kind)))
    .orderBy(asc(accounts.createdAt), asc(accounts.name))
    .all() as AccountWithBalance[];
}

/** What the user's own accounts in `list` add up to: ones others shared with them count in their owner's total. */
export const ownTotal = (list: AccountWithBalance[], userId: string): Poisha => addPoisha(...list.filter((a) => a.userId === userId).map((a) => a.balance));

/** What the user's own wallets hold together: now, or at the end of `month` once it is over. Savings, loans and others' shared wallets are left out. */
export function walletBalance(db: LocalDb, userId: string, month: string): Poisha {
  const until = month < monthOf(todayISO()) ? monthRange(month).end : undefined;
  return ownTotal(listAccountsWithBalance(db, 'regular', until), userId);
}

/** How far a savings goal is (1 = reached, can be more); null without one. */
export const goalRatio = (a: AccountWithBalance): number | null => (a.targetAmount ? Math.max(0, a.balance / a.targetAmount) : null);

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
    targetAmount: input.targetAmount ?? null,
    targetDate: input.targetDate ?? null,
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
