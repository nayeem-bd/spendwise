import { and, eq, isNull } from 'drizzle-orm';

import { defaultRowId } from '../defaults';
import { transactions } from '../schema';
import type { LocalDb } from '../types';
import { softDeleteRow } from '../write';

/**
 * "Carry over balances" used to add last month's wallet balance as income on
 * the 1st. It's gone: Home shows real balances. This removes the rows it left
 * behind, which would count the money twice. Runs with every sync, so rows
 * arriving from a device on an older version are cleaned up too.
 */
export function removeCarryovers(db: LocalDb, userId: string): number {
  const rows = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(isNull(transactions.deletedAt), eq(transactions.userId, userId), eq(transactions.categoryId, defaultRowId(userId, 'category', 'carryover'))))
    .all();
  for (const { id } of rows) softDeleteRow(db, transactions, id);
  return rows.length;
}
