import { createTestDb } from '@/test/testDb';
import { setMonthStartDay } from '@/utils/date';
import type { Poisha } from '@/utils/money';

import { defaultRowId } from '../defaults';
import { outbox } from '../schema';
import { seedDefaults } from '../seed';
import type { LocalDb } from '../types';
import { createAccount, listAccountsWithBalance, owedLoans, walletBalance } from './accounts';
import { deleteCategory } from './categories';
import { categoryComparison, dailyExpense, expenseByCategory, frequentNotes, monthlyTrend, monthTotals, spendingPace } from './summary';
import { deleteTransaction, listTransactions, saveSpentLoan, saveTransaction, type EntryInput } from './transactions';

const USER = '11111111-1111-1111-1111-111111111111';
const food = defaultRowId(USER, 'category', 'food');
const transport = defaultRowId(USER, 'category', 'transport');
const salary = defaultRowId(USER, 'category', 'salary');
const cash = defaultRowId(USER, 'account', 'cash');

/** What the rows in beforeEach leave in the wallets at the end of October. */
const OCT_END = 5000000 - 60050 - 99999;

let db: LocalDb;
const add = (type: 'expense' | 'income', amount: number, categoryId: string, occurredOn = '2026-10-15') =>
  saveTransaction(db, USER, {
    type,
    amount: amount as Poisha,
    categoryId,
    accountId: cash,
    note: null,
    occurredOn,
  } satisfies EntryInput);

beforeEach(() => {
  db = createTestDb();
  seedDefaults(db, USER);
  add('income', 5000000, salary);
  add('expense', 30000, food);
  add('expense', 20050, food, '2026-10-01');
  add('expense', 10000, transport, '2026-10-31');
  add('expense', 99999, food, '2026-09-30'); // previous month
  add('expense', 77777, food, '2026-11-01'); // next month
  deleteTransaction(db, add('expense', 55555, transport).id);
});

it('monthTotals counts only that month and ignores deleted rows', () => {
  expect(monthTotals(db, '2026-10')).toEqual({ income: 5000000, expense: 60050 });
});

it('monthTotals for an empty month is zero', () => {
  expect(monthTotals(db, '2025-01')).toEqual({ income: 0, expense: 0 });
});

describe('walletBalance', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 10, 15) })); // 15 Nov 2026
  afterEach(() => {
    jest.useRealTimers();
    setMonthStartDay(1);
  });

  it('is what the wallets hold now, or held at the end of an earlier month', () => {
    const wallet = { initialBalance: 1000 as Poisha, icon: 'wallet', color: '#000' };
    createAccount(db, USER, { ...wallet, name: 'Nagad' });
    createAccount(db, USER, { ...wallet, name: 'DPS', savings: true });
    createAccount(db, USER, { ...wallet, name: 'Rahim', loan: true });
    createAccount(db, 'someone-else', { ...wallet, name: 'Shared with me' });
    const now = OCT_END + 1000 - 77777;
    expect(walletBalance(db, USER, '2026-09')).toBe(1000 - 99999);
    expect(walletBalance(db, USER, '2026-10')).toBe(OCT_END + 1000);
    expect(walletBalance(db, USER, '2026-11')).toBe(now);
    expect(walletBalance(db, USER, '2026-12')).toBe(now);
  });

  it('ends a month on the day before the next one starts', () => {
    setMonthStartDay(10); // October is 10 Oct – 9 Nov, so the expense of 1 Nov is in it
    expect(walletBalance(db, USER, '2026-10')).toBe(OCT_END - 77777);
  });
});

it('expenseByCategory sorts biggest first and counts transactions', () => {
  expect(expenseByCategory(db, '2026-10').map((c) => [c.name, c.total, c.count])).toEqual([
    ['Food & Groceries', 50050, 2],
    ['Transport', 10000, 1],
  ]);
});

it('dailyExpense has one zero-filled entry per day of the month', () => {
  const days = dailyExpense(db, '2026-10');
  expect(days).toHaveLength(31);
  expect([days[0], days[14], days[30], days[1]]).toEqual([20050, 30000, 10000, 0]);
  expect(dailyExpense(db, '2026-02')).toHaveLength(28);
});

it('frequentNotes ranks the notes of a category by use, then by recency', () => {
  const note = (text: string | null, occurredOn: string, categoryId = food) =>
    saveTransaction(db, USER, { type: 'expense', amount: 100 as Poisha, categoryId, accountId: defaultRowId(USER, 'account', 'cash'), note: text, occurredOn });
  note('Lunch', '2026-10-02');
  note('Lunch', '2026-10-03');
  note('Bazar', '2026-10-01');
  note('Tea', '2026-10-05');
  note('Rickshaw', '2026-10-05', transport);
  deleteTransaction(db, note('Gone', '2026-10-09').id);
  expect(frequentNotes(db, food)).toEqual(['Lunch', 'Tea', 'Bazar']);
  expect(frequentNotes(db, food, 1)).toEqual(['Lunch']);
});

it('deleted categories keep their name in the breakdown', () => {
  deleteCategory(db, transport);
  expect(expenseByCategory(db, '2026-10').map((c) => c.name)).toContain('Transport');
});

it('transfers are left out of monthly totals and the category breakdown', () => {
  saveTransaction(db, USER, {
    type: 'transfer',
    amount: 123456 as Poisha,
    accountId: defaultRowId(USER, 'account', 'cash'),
    toAccountId: defaultRowId(USER, 'account', 'bank'),
    note: null,
    occurredOn: '2026-10-10',
  });
  expect(monthTotals(db, '2026-10')).toEqual({ income: 5000000, expense: 60050 });
  expect(expenseByCategory(db, '2026-10')).toHaveLength(2);
});

it('monthlyTrend zero-fills and covers the months ending at the given one', () => {
  expect(monthlyTrend(db, '2026-11', 4)).toEqual([
    { month: '2026-08', income: 0, expense: 0 },
    { month: '2026-09', income: 0, expense: 99999 },
    { month: '2026-10', income: 5000000, expense: 60050 },
    { month: '2026-11', income: 0, expense: 77777 },
  ]);
});

it('categoryComparison lines up this month against last, including categories only in one of them', () => {
  add('expense', 5000, transport, '2026-09-15');
  const rows = categoryComparison(db, '2026-10').map((c) => [c.name, c.total, c.previous, c.change]);
  expect(rows).toEqual([
    ['Food & Groceries', 50050, 99999, 50050 - 99999],
    ['Transport', 10000, 5000, 5000],
  ]);
  expect(categoryComparison(db, '2026-11').map((c) => [c.name, c.total, c.previous])).toEqual([
    ['Food & Groceries', 77777, 50050],
    ['Transport', 0, 10000],
  ]);
});

it('spendingPace averages the days so far and is only for the current month', () => {
  const days = dailyExpense(db, '2026-10');
  expect(spendingPace(days, '2026-10', '2026-10-15')).toEqual({ today: 30000, averagePerDay: 3300, elapsed: 15 });
  expect(spendingPace(days, '2026-10', '2026-11-02')).toBeNull();
  expect(spendingPace(days, '2026-10', '2026-09-30')).toBeNull();
});

describe('savings accounts', () => {
  let dps: string;
  beforeEach(() => {
    dps = createAccount(db, USER, { name: 'DPS', initialBalance: 0 as Poisha, icon: 'piggy-bank', color: '#000', savings: true }).id;
    saveTransaction(db, USER, { type: 'transfer', amount: 500000 as Poisha, accountId: cash, toAccountId: dps, note: null, occurredOn: '2026-10-05' });
    saveTransaction(db, USER, { type: 'income', amount: 12345 as Poisha, accountId: dps, categoryId: salary, note: 'profit', occurredOn: '2026-10-06' });
    saveTransaction(db, USER, { type: 'expense', amount: 500 as Poisha, accountId: dps, categoryId: food, note: 'fee', occurredOn: '2026-10-06' });
  });

  it('are left out of income, expense, categories, trend and daily spending', () => {
    expect(monthTotals(db, '2026-10')).toEqual({ income: 5000000, expense: 60050 });
    expect(expenseByCategory(db, '2026-10').find((c) => c.categoryId === food)?.total).toBe(50050);
    expect(monthlyTrend(db, '2026-10', 1)).toEqual([{ month: '2026-10', income: 5000000, expense: 60050 }]);
    expect(dailyExpense(db, '2026-10')[5]).toBe(0);
  });

  it('money moved into savings leaves the wallets, and comes back when withdrawn', () => {
    saveTransaction(db, USER, { type: 'transfer', amount: 200000 as Poisha, accountId: dps, toAccountId: cash, note: null, occurredOn: '2026-10-20' });
    const other = createAccount(db, USER, { name: 'FDR', initialBalance: 0 as Poisha, icon: 'bank', color: '#000', savings: true }).id;
    saveTransaction(db, USER, { type: 'transfer', amount: 99999 as Poisha, accountId: dps, toAccountId: other, note: null, occurredOn: '2026-10-21' });
    expect(monthTotals(db, '2026-10').expense).toBe(60050);
    expect(walletBalance(db, USER, '2026-10')).toBe(OCT_END - 300000);
  });

  it('a row whose account is gone still counts in the main view', () => {
    saveTransaction(db, USER, { type: 'expense', amount: 100 as Poisha, accountId: 'gone', categoryId: food, note: null, occurredOn: '2026-10-07' });
    expect(monthTotals(db, '2026-10').expense).toBe(60150);
  });

  it('listTransactions can leave out income', () => {
    const types = listTransactions(db, { month: '2026-10', scope: 'main', withoutIncome: true }).map((r) => r.type);
    expect(types).toEqual(['expense', 'expense', 'expense']);
  });

  it('listTransactions leaves out savings rows in the main view only', () => {
    expect(listTransactions(db, { month: '2026-10', scope: 'main' }).length).toBe(4);
    expect(listTransactions(db, { month: '2026-10' }).length).toBe(7);
    expect(listTransactions(db, { accountId: dps }).length).toBe(3);
    expect(listTransactions(db, { accountId: cash, scope: 'main' }).length).toBe(6); // all months, minus the DPS transfer
  });
});

describe('loans', () => {
  const transfer = (amount: number, accountId: string, toAccountId: string, occurredOn = '2026-10-10') =>
    saveTransaction(db, USER, { type: 'transfer', amount: amount as Poisha, accountId, toAccountId, note: null, occurredOn });
  let rahim: string;
  beforeEach(() => {
    rahim = createAccount(db, USER, { name: 'Rahim', initialBalance: 0 as Poisha, icon: 'handshake', color: '#000', loan: true }).id;
  });

  it('lending leaves income and expense alone, lowers the balance; being paid back raises it', () => {
    transfer(500000, cash, rahim);
    transfer(200000, rahim, cash, '2026-10-20');
    expect(monthTotals(db, '2026-10')).toEqual({ income: 5000000, expense: 60050 });
    expect(walletBalance(db, USER, '2026-10')).toBe(OCT_END - 300000);
    expect(listAccountsWithBalance(db, 'loans').map((a) => [a.name, a.balance])).toEqual([['Rahim', 300000]]);
    expect(listAccountsWithBalance(db, 'regular').map((a) => a.name)).not.toContain('Rahim');
    expect(listTransactions(db, { accountId: rahim }).length).toBe(2);
    expect(listTransactions(db, { scope: 'main', month: '2026-10' }).length).toBe(4);
  });

  it('an already spent loan adds the debt and the expense, and leaves the wallet and month balance alone', () => {
    const cashBalance = () => listAccountsWithBalance(db, 'regular').find((a) => a.id === cash)!.balance;
    const owed = () => listAccountsWithBalance(db, 'loans').map((a) => a.balance);
    const before = cashBalance();
    const balance = walletBalance(db, USER, '2026-10');
    saveSpentLoan(db, USER, { amount: 500000 as Poisha, accountId: cash, categoryId: food, note: null, occurredOn: '2026-10-05' }, rahim);
    expect(owed()).toEqual([-500000]);
    const loans = listAccountsWithBalance(db, 'loans');
    expect(owedLoans(loans, USER).map((a) => a.id)).toEqual([rahim]);
    expect(owedLoans(loans, 'someone-else')).toEqual([]);
    expect(cashBalance()).toBe(before);
    expect(monthTotals(db, '2026-10').expense).toBe(560050);
    expect(walletBalance(db, USER, '2026-10')).toBe(balance);
    expect(expenseByCategory(db, '2026-10').find((c) => c.categoryId === food)?.total).toBe(550050);
    transfer(500000, cash, rahim, '2026-11-05');
    expect(owed()).toEqual([0]);
    expect(cashBalance()).toBe(before - 500000);
  });

  it('an already spent loan saves both rows or neither', () => {
    const counts = () => [listTransactions(db).length, db.select().from(outbox).all().length];
    const before = counts();
    const input = { amount: 500000 as Poisha, accountId: cash, categoryId: food, note: null, occurredOn: '2026-10-05' };
    expect(() => saveSpentLoan(db, USER, { ...input, categoryId: '' }, rahim)).toThrow('Pick a category');
    // Fails on the second row: the expense already written is rolled back.
    expect(() => saveSpentLoan(db, USER, input, '')).toThrow('Pick the account to move from');
    expect(counts()).toEqual(before);
  });

  it('borrowing from savings raises the balance and lowers the savings total', () => {
    const dps = createAccount(db, USER, { name: 'DPS', initialBalance: 1000000 as Poisha, icon: 'piggy-bank', color: '#000', savings: true }).id;
    const dpsLoan = createAccount(db, USER, { name: 'DPS loan', initialBalance: 0 as Poisha, icon: 'handshake', color: '#000', savings: true, loan: true }).id;
    transfer(400000, dpsLoan, cash);
    expect(monthTotals(db, '2026-10').expense).toBe(60050);
    expect(walletBalance(db, USER, '2026-10')).toBe(OCT_END + 400000);
    expect(listAccountsWithBalance(db, 'savings').map((a) => [a.id, a.balance])).toEqual([[dps, 1000000]]);
    expect(listAccountsWithBalance(db, 'loans').map((a) => [a.id, a.balance])).toEqual([[rahim, 0], [dpsLoan, -400000]]);
  });
});
