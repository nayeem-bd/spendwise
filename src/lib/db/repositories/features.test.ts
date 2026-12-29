import { createTestDb } from '@/test/testDb';
import { parseImport } from '@/utils/importCsv';
import { formatMonth, monthOf, monthRange, setMonthStartDay, shiftMonth, daysLeftInMonth } from '@/utils/date';
import type { Poisha } from '@/utils/money';

import { onTablesChanged } from '../changes';
import { defaultRowId } from '../defaults';
import { transactions } from '../schema';
import { seedDefaults } from '../seed';
import type { LocalDb } from '../types';
import { createAccount, listAccounts, listAccountsWithBalance, updateAccount } from './accounts';
import { addAttachment, getAttachmentData, listAttachments, pendingUploadIds } from './attachments';
import { chunkByDay, importRows } from './importCsv';
import { createRecurring, materializeRecurring, updateRecurring, upcomingOccurrences } from './recurring';
import { dailyExpense, listTags, monthlyTrend, monthTotals, totalsByCategory } from './summary';
import { deleteTransaction, listTransactions, saveSplit, saveTransaction, searchTotals } from './transactions';

const USER = '11111111-1111-1111-1111-111111111111';
const id = (kind: 'category' | 'account', key: string) => defaultRowId(USER, kind, key);
const p = (n: number) => n as Poisha;

let db: LocalDb;
beforeEach(() => {
  db = createTestDb();
  seedDefaults(db, USER);
});
afterEach(() => setMonthStartDay(1));

const spend = (occurredOn: string, amount = 100, note: string | null = null) =>
  saveTransaction(db, USER, { type: 'expense', amount: p(amount), categoryId: id('category', 'food'), accountId: id('account', 'cash'), note, occurredOn });

describe('a month starting on the 25th', () => {
  beforeEach(() => setMonthStartDay(25));

  it('ranges, names and boundaries', () => {
    expect(monthRange('2026-10')).toEqual({ start: '2026-10-25', end: '2026-11-24' });
    expect(monthRange('2026-12')).toEqual({ start: '2026-12-25', end: '2027-01-24' });
    expect([monthOf('2026-10-24'), monthOf('2026-10-25'), monthOf('2027-01-24'), monthOf('2026-03-01')]).toEqual(['2026-09', '2026-10', '2026-12', '2026-02']);
    expect(formatMonth('2026-12')).toBe('25 Dec – 24 Jan 2027');
    expect(daysLeftInMonth('2026-10', '2026-11-24')).toBe(1);
    expect(shiftMonth('2026-03-31', -1)).toBe('2026-02-28'); // dates stay calendar dates
  });

  it('every total agrees on which month a day is in', () => {
    spend('2026-10-24', 1);
    spend('2026-10-25', 10);
    spend('2026-11-24', 100);
    spend('2026-11-25', 1000);
    expect(monthTotals(db, '2026-10').expense).toBe(110);
    expect(monthlyTrend(db, '2026-11', 3).map((m) => m.expense)).toEqual([1, 110, 1000]);
    const days = dailyExpense(db, '2026-10');
    expect([days.length, days[0], days[30]]).toEqual([31, 10, 100]);
    expect(totalsByCategory(db, 'expense', '2026-09', '2026-11')[0]?.total).toBe(1111);
  });
});

it('undoing a delete brings back the transaction and a photo that was never uploaded', () => {
  const tx = spend('2026-10-01');
  const photo = addAttachment(db, USER, tx.id, 'AAAA');
  const undo = deleteTransaction(db, tx.id);
  expect([listTransactions(db).length, listAttachments(db, tx.id).length]).toEqual([0, 0]);
  undo();
  expect(listTransactions(db).map((t) => t.id)).toEqual([tx.id]);
  expect(listAttachments(db, tx.id).map((a) => a.id)).toEqual([photo.id]);
  expect([getAttachmentData(db, photo.id), pendingUploadIds(db)]).toEqual(['AAAA', [photo.id]]);
});

it('saveSplit writes every part or none', () => {
  const input = { type: 'expense' as const, amount: p(300), categoryId: '', accountId: id('account', 'cash'), note: null, occurredOn: '2026-10-01' };
  expect(() => saveSplit(db, USER, input, [{ categoryId: id('category', 'food'), amount: p(200) }, { categoryId: '', amount: p(100) }])).toThrow('Pick a category');
  expect(listTransactions(db)).toHaveLength(0);
  saveSplit(db, USER, input, [{ categoryId: id('category', 'food'), amount: p(200) }, { categoryId: id('category', 'health'), amount: p(100) }]);
  expect(listTransactions(db).map((t) => t.amount).sort()).toEqual([100, 200]);
});

it('upcomingOccurrences lists what is due after today, not paused rules', () => {
  const rule = createRecurring(db, USER, { type: 'expense', amount: p(5), categoryId: id('category', 'food'), accountId: id('account', 'cash'), note: null, occurredOn: '2026-10-01' }, 'weekly');
  materializeRecurring(db, '2026-10-08');
  expect(upcomingOccurrences(db, '2026-10-08', 14).map((u) => u.date)).toEqual(['2026-10-15', '2026-10-22']);
  updateRecurring(db, rule.id, { active: false });
  expect(upcomingOccurrences(db, '2026-10-08', 14)).toEqual([]);
});

it('every account has exactly one kind, so a sum over all counts each once', () => {
  const make = (over: object, balance: number) => createAccount(db, USER, { name: 'x', initialBalance: p(balance), icon: 'cash', color: '#fff', ...over });
  make({}, 1000);
  make({ savings: true }, 500);
  make({ loan: true }, -200);
  make({ savings: true, loan: true }, -50);
  const sum = (kind?: 'regular' | 'savings' | 'loans') => listAccountsWithBalance(db, kind).reduce((n, a) => n + a.balance, 0);
  expect([sum('regular'), sum('savings'), sum('loans'), sum()]).toEqual([1000, 500, -250, 1250]);
});

it('listTags finds #tags in notes, Bangla too, most used first', () => {
  spend('2026-10-01', 1, 'Lunch #Office');
  spend('2026-10-02', 1, '#office #ঈদ gift');
  expect(listTags(db, USER)).toEqual(['#office', '#ঈদ']);
  expect(searchTotals(db, { text: '#office' }).count).toBe(2);
});

it('a savings goal can be set and cleared', () => {
  const a = createAccount(db, USER, { name: 'DPS', initialBalance: p(0), icon: 'safe', color: '#fff', savings: true, targetAmount: p(100000), targetDate: '2027-06-30' });
  expect(updateAccount(db, a.id, { savings: true, targetAmount: null, targetDate: null })).toMatchObject({ targetAmount: null, targetDate: null });
});

describe('importRows', () => {
  const csv = [
    'Date,Type,Amount,Category,Account,To account,Note',
    '2026-10-01,expense,50,Transport,Cash,,tea',
    '2026-10-01,expense,50,Transport,Cash,,tea',
    '2026-10-02,income,900,Tuition,Upay,,',
    '2026-10-03,transfer,10,,Cash,Upay,',
  ].join('\n');

  it('creates missing wallets and categories, keeps identical rows, and adds nothing the second time', () => {
    const { rows } = parseImport(csv);
    expect(importRows(db, USER, rows)).toEqual({ added: 4, skipped: 0 });
    expect(listAccounts(db).filter((a) => a.name === 'Upay')).toHaveLength(1);
    expect(listTransactions(db).map((t) => [t.type, t.categoryName, t.accountName, t.toAccountName])).toEqual(
      expect.arrayContaining([['expense', 'Transport', 'Cash', null], ['income', 'Tuition', 'Upay', null], ['transfer', null, 'Cash', 'Upay']]),
    );
    expect(importRows(db, USER, rows)).toEqual({ added: 0, skipped: 4 });
  });

  it('batches never split a day, so identical rows in it all arrive', () => {
    const day = (date: string, n: number) => Array.from({ length: n }, () => `${date},expense,50,Transport,Cash,,tea`);
    const { rows } = parseImport(['Date,Type,Amount,Category,Account,To account,Note', ...day('2026-10-02', 5), ...day('2026-10-01', 3)].join('\n'));
    const chunks = chunkByDay(rows, 2);
    expect(chunks.map((c) => c.length)).toEqual([3, 5]);
    expect(chunks.map((c) => importRows(db, USER, c).added)).toEqual([3, 5]);
  });
});

it('several writes in a batch notify once', () => {
  const heard: string[][] = [];
  const off = onTablesChanged((tables) => heard.push([...tables]));
  importRows(db, USER, parseImport('Date,Amount\n2026-10-01,-5\n2026-10-02,-6').rows);
  off();
  expect(heard).toHaveLength(1);
  expect(heard[0]).toContain('transactions');
});

it('undo beats a delete stamped by a fast clock', () => {
  const tx = spend('2026-10-01', 5, 'x');
  db.update(transactions).set({ updatedAt: '2099-01-01T00:00:00.000Z' }).run();
  deleteTransaction(db, tx.id)();
  const row = db.select().from(transactions).get()!;
  expect(row.deletedAt).toBeNull();
  expect(row.updatedAt > '2099-01-01T00:00:00.001Z').toBe(true);
});
