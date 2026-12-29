import { createTestDb } from '@/test/testDb';
import type { Poisha } from '@/utils/money';

import { defaultRowId } from '../defaults';
import { outbox } from '../schema';
import { seedDefaults } from '../seed';
import { listAccountsWithBalance } from './accounts';
import { removeCarryovers } from './carryover';
import { listTransactions, saveTransaction } from './transactions';

const USER = '11111111-1111-1111-1111-111111111111';
const cash = defaultRowId(USER, 'account', 'cash');

it('removes old carryover rows once, for every device, and nothing else', () => {
  const db = createTestDb();
  seedDefaults(db, USER);
  const add = (category: string, amount: number) =>
    saveTransaction(db, USER, { type: 'income', amount: amount as Poisha, accountId: cash, categoryId: defaultRowId(USER, 'category', category), note: null, occurredOn: '2026-11-01' });
  add('carryover', 70000);
  add('salary', 100000);
  expect(removeCarryovers(db, USER)).toBe(1);
  expect(listTransactions(db).map((t) => t.amount)).toEqual([100000]);
  expect(listAccountsWithBalance(db, 'regular').find((a) => a.id === cash)?.balance).toBe(100000);
  const queued = db.select().from(outbox).all().length;
  expect(removeCarryovers(db, USER)).toBe(0);
  expect(db.select().from(outbox).all()).toHaveLength(queued);
});
