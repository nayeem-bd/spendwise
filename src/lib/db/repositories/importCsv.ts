import { and, eq, isNull } from 'drizzle-orm';

import type { ImportRow } from '@/utils/importCsv';
import { ZERO } from '@/utils/money';

import { batchChanges } from '../changes';
import { transactions } from '../schema';
import type { LocalDb } from '../types';
import { createAccount, listAccounts, isRegular } from './accounts';
import { createCategory, listCategories } from './categories';
import { saveTransaction, type TransactionInput } from './transactions';

const key = (s: string) => s.trim().toLowerCase();

/**
 * Saves parsed CSV rows as transactions, matching wallets and categories by
 * name and creating the missing ones. Rows already in the app (same date, type,
 * amount, wallets, category and note) are skipped, so importing a file twice, or carrying on
 * after a failure, adds nothing twice.
 */
export function importRows(db: LocalDb, userId: string, rows: readonly ImportRow[]): { added: number; skipped: number } {
  const write = (tx: LocalDb) => {
    const mine = listAccounts(tx).filter((a) => a.userId === userId);
    const accounts = new Map(mine.map((a) => [key(a.name), a.id]));
    const defaultAccount = mine.find(isRegular)?.id;
    const categories = new Map(listCategories(tx, undefined, userId).map((c) => [`${c.type}:${key(c.name)}`, c.id]));
    const accountId = (name: string) => {
      if (!name.trim() && defaultAccount) return defaultAccount;
      const label = name.trim().slice(0, 40) || 'Cash';
      const k = key(label);
      const id = accounts.get(k) ?? createAccount(tx, userId, { name: label, initialBalance: ZERO, icon: 'wallet', color: '#1E88E5' }).id;
      accounts.set(k, id);
      return id;
    };
    const categoryId = (type: 'expense' | 'income', name: string) => {
      const label = name.trim().slice(0, 40) || 'Other';
      const k = `${type}:${key(label)}`;
      const id = categories.get(k) ?? createCategory(tx, userId, { type, name: label, icon: 'dots-horizontal', color: '#757575' }).id;
      categories.set(k, id);
      return id;
    };
    const signature = (t: { occurredOn: string; type: string; amount: number; accountId: string | null; categoryId: string | null; toAccountId: string | null; note: string | null }) =>
      JSON.stringify([t.occurredOn, t.type, t.amount, t.accountId, t.categoryId, t.toAccountId, t.note]);

    // How many of each are already here: two identical coffees in the file are two rows, not a duplicate.
    const existing = new Map<string, number>();
    for (const day of new Set(rows.map((r) => r.date))) {
      for (const t of tx.select().from(transactions).where(and(isNull(transactions.deletedAt), eq(transactions.occurredOn, day))).all()) {
        const s = signature(t);
        existing.set(s, (existing.get(s) ?? 0) + 1);
      }
    }

    let added = 0;
    for (const row of rows) {
      const common = { amount: row.amount, accountId: accountId(row.account), note: row.note.trim().slice(0, 200) || null, occurredOn: row.date };
      const input: TransactionInput =
        row.type === 'transfer'
          ? { ...common, type: 'transfer', toAccountId: accountId(row.toAccount) }
          : { ...common, type: row.type, categoryId: categoryId(row.type, row.category) };
      const s = signature({ toAccountId: null, categoryId: null, ...input });
      const seen = existing.get(s) ?? 0;
      if (seen > 0) existing.set(s, seen - 1);
      else {
        saveTransaction(tx, userId, input);
        added++;
      }
    }
    return { added, skipped: rows.length - added };
  };
  return batchChanges(() => db.transaction(write));
}

/** Batches of about `size` rows for importRows. A day is never split: its duplicate check looks at whole days. */
export function chunkByDay(rows: readonly ImportRow[], size = 200): ImportRow[][] {
  const chunks: ImportRow[][] = [];
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const last = chunks.at(-1);
    if (!last || (last.length >= size && last.at(-1)!.date !== row.date)) chunks.push([row]);
    else last.push(row);
  }
  return chunks;
}
