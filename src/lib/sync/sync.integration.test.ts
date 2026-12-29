// Real sync against a local Supabase (`npm run test:integration`, plain-Node jest config).
// Skipped when SUPABASE_TEST_URL / SUPABASE_TEST_ANON_KEY aren't set.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/database.types';
import { defaultRowId } from '@/lib/db/defaults';
import { listCategories } from '@/lib/db/repositories/categories';
import { createRecurring, getRecurring, materializeRecurring } from '@/lib/db/repositories/recurring';
import { budgetStatuses, setBudget } from '@/lib/db/repositories/budgets';
import { addAttachment, getAttachmentData, listAttachments } from '@/lib/db/repositories/attachments';
import { bytesToBase64 } from '@/utils/base64';

import { downloadAttachment, supabaseAttachmentStore, uploadPendingAttachments } from './attachments';
import { deleteTransaction, getTransaction, listTransactions, saveTransaction, type EntryInput } from '@/lib/db/repositories/transactions';
import { monthTotals } from '@/lib/db/repositories/summary';
import { seedDefaults } from '@/lib/db/seed';
import type { LocalDb } from '@/lib/db/types';
import { createAccount, listAccountsWithBalance } from '@/lib/db/repositories/accounts';
import { listMembers, purgeEndedMemberships } from '@/lib/db/repositories/sharing';
import { syncState } from '@/lib/db/schema';
import { createTestDb } from '@/test/testDb';
import type { Poisha } from '@/utils/money';

import type { SyncBackend } from './backend';
import { pullAll } from './pull';
import { pushAll } from './push';
import { supabaseBackend } from './supabaseBackend';

const url = process.env.SUPABASE_TEST_URL;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY;
const describeIf = url && anonKey ? describe : describe.skip;

type Device = { db: LocalDb; backend: SyncBackend; client: SupabaseClient<Database>; userId: string };

async function signUpUser(): Promise<{ email: string; password: string; userId: string }> {
  const email = `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@spendwise.test`;
  const password = 'integration-test-pw';
  const client = createClient<Database>(url!, anonKey!, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signUp({ email, password });
  if (error || !data.user) throw error ?? new Error('signUp returned no user');
  return { email, password, userId: data.user.id };
}

async function device(user: { email: string; password: string; userId: string }): Promise<Device> {
  const client = createClient<Database>(url!, anonKey!, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
  const db = createTestDb();
  seedDefaults(db, user.userId);
  return { db, client, backend: supabaseBackend(client), userId: user.userId };
}

const sync = async (d: Device) => {
  await pushAll(d.db, d.backend);
  await pullAll(d.db, d.backend);
};

const expense = (userId: string, overrides: Partial<EntryInput> = {}): EntryInput => ({
  type: 'expense',
  amount: 25050 as Poisha,
  categoryId: defaultRowId(userId, 'category', 'food'),
  accountId: defaultRowId(userId, 'account', 'cash'),
  note: null,
  occurredOn: '2026-10-03',
  ...overrides,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describeIf('sync against local Supabase', () => {
  let user: Awaited<ReturnType<typeof signUpUser>>;
  let phoneA: Device;
  let phoneB: Device;

  beforeAll(async () => {
    user = await signUpUser();
    phoneA = await device(user);
    phoneB = await device(user);
  });

  it('device-seeded defaults match the server seed (no duplicates after pull)', async () => {
    await sync(phoneA);
    expect(listCategories(phoneA.db)).toHaveLength(16);
  });

  it('pushes offline expenses and the other device pulls them', async () => {
    for (let i = 1; i <= 10; i++) saveTransaction(phoneA.db, user.userId, expense(user.userId, { amount: (i * 1050) as Poisha }));
    await sync(phoneA);
    await sync(phoneB);
    const amounts = listTransactions(phoneB.db).map((t) => t.amount).sort((a, b) => a - b);
    expect(amounts).toEqual([1050, 2100, 3150, 4200, 5250, 6300, 7350, 8400, 9450, 10500]);
  });

  it('newer edit wins and deletes propagate', async () => {
    const { id } = saveTransaction(phoneA.db, user.userId, expense(user.userId, { note: 'v1' }));
    await sync(phoneA);
    await sync(phoneB);

    saveTransaction(phoneA.db, user.userId, expense(user.userId, { note: 'older' }), id);
    await sleep(5);
    saveTransaction(phoneB.db, user.userId, expense(user.userId, { note: 'newer' }), id);
    await sync(phoneB);
    await sync(phoneA);
    expect(getTransaction(phoneA.db, id)?.note).toBe('newer');

    deleteTransaction(phoneA.db, id);
    await sync(phoneA);
    await sync(phoneB);
    expect(getTransaction(phoneB.db, id)?.deletedAt).not.toBeNull();
  });

  it('recurring rules (JSON template), their occurrences and budgets round-trip', async () => {
    const rule = createRecurring(
      phoneA.db,
      user.userId,
      expense(user.userId, { amount: 2500050 as Poisha, note: 'Rent', occurredOn: '2026-08-31' }),
      'monthly',
    );
    materializeRecurring(phoneA.db, '2026-10-05');
    setBudget(phoneA.db, user.userId, { categoryId: null, month: '2026-10', amount: 9000000 as Poisha });
    await sync(phoneA);
    await sync(phoneB);

    expect(getRecurring(phoneB.db, rule.id)).toMatchObject({
      nextRun: '2026-10-31',
      template: { amount: 2500050, note: 'Rent', anchorDay: 31 },
    });
    expect(listTransactions(phoneB.db).filter((t) => t.recurringId === rule.id).map((t) => t.occurredOn)).toEqual([
      '2026-09-30',
      '2026-08-31',
    ]);
    expect(budgetStatuses(phoneB.db, '2026-10').total?.amount).toBe(9000000);
  });

  it('receipt photos upload to Storage and download on another device; other users are blocked', async () => {
    // A tiny valid JPEG (SOI + APP0 + EOI) so Storage accepts the image type.
    const jpeg = bytesToBase64(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]));
    const tx = saveTransaction(phoneA.db, user.userId, expense(user.userId, { note: 'with receipt' }));
    const photo = addAttachment(phoneA.db, user.userId, tx.id, jpeg);
    await uploadPendingAttachments(phoneA.db, supabaseAttachmentStore(phoneA.client));
    await sync(phoneA);
    await sync(phoneB);

    expect(listAttachments(phoneB.db, tx.id).map((a) => a.id)).toEqual([photo.id]);
    expect(await downloadAttachment(phoneB.db, supabaseAttachmentStore(phoneB.client), photo.id)).toBe(jpeg);
    expect(getAttachmentData(phoneB.db, photo.id)).toBe(jpeg);

    const stranger = await device(await signUpUser());
    await expect(supabaseAttachmentStore(stranger.client).download(photo.storagePath)).rejects.toThrow('Receipt download failed');
    await expect(
      supabaseAttachmentStore(stranger.client).upload(`${user.userId}/evil.jpg`, new Uint8Array([1]), 'image/jpeg'),
    ).rejects.toThrow('Receipt upload failed');
  });

  it('shared wallet: invite, join, see each other, leave', async () => {
    const ownerUser = await signUpUser();
    const owner = await device(ownerUser);
    const memberUser = await signUpUser();
    const member = await device(memberUser);
    const sharedCash = defaultRowId(ownerUser.userId, 'account', 'cash');

    saveTransaction(owner.db, ownerUser.userId, expense(ownerUser.userId, { note: 'owner groceries', amount: 100000 as Poisha }));
    await sync(owner);

    const { data: code, error } = await owner.client.rpc('create_account_invite', { p_account: sharedCash });
    if (error || !code) throw error ?? new Error('no code');
    const joined = await member.client.rpc('join_account', { p_code: code });
    expect(joined.error).toBeNull();

    member.db.delete(syncState).run(); // what joinWithCode does: download the shared history
    await sync(member);
    expect(listTransactions(member.db).map((t) => t.note)).toEqual(['owner groceries']);
    expect(listTransactions(member.db)[0]?.categoryName).toBe('Food & Groceries'); // owner's category label
    expect(listMembers(member.db, sharedCash).map((m) => m.role)).toEqual(['owner', 'member']);

    saveTransaction(member.db, memberUser.userId, {
      ...expense(memberUser.userId, { note: 'member rickshaw', amount: 5000 as Poisha }),
      accountId: sharedCash,
    });
    await sync(member);
    await sync(owner);
    expect(listTransactions(owner.db).map((t) => t.note).sort()).toEqual(['member rickshaw', 'owner groceries']);
    expect(listAccountsWithBalance(owner.db, 'regular').find((a) => a.id === sharedCash)?.balance).toBe(-105000);

    expect((await member.client.rpc('leave_account', { p_account: sharedCash })).error).toBeNull();
    await sync(member);
    purgeEndedMemberships(member.db, memberUser.userId);
    expect(listTransactions(member.db).map((t) => t.note)).toEqual(['member rickshaw']); // only their own
    await sync(owner);
    expect(listTransactions(owner.db).map((t) => t.note).sort()).toEqual(['member rickshaw', 'owner groceries']);
  });

  it('a savings account syncs its flag, and its rows stay out of totals on the other device', async () => {
    // Own user, so the profit row doesn't show up in other tests' lists.
    const saver = await signUpUser();
    const [phoneA, phoneB, user] = [await device(saver), await device(saver), saver];
    const dps = createAccount(phoneA.db, user.userId, { name: 'DPS', initialBalance: 0 as Poisha, icon: 'piggy-bank', color: '#000', savings: true, targetAmount: 5000000 as Poisha, targetDate: '2027-06-01' });
    saveTransaction(phoneA.db, user.userId, {
      type: 'income', amount: 9900 as Poisha, accountId: dps.id,
      categoryId: defaultRowId(user.userId, 'category', 'salary'), note: 'profit', occurredOn: '2025-03-10',
    });
    await sync(phoneA);
    await sync(phoneB);
    expect(listAccountsWithBalance(phoneB.db, 'savings').map((a) => [a.name, a.balance])).toEqual([['DPS', 9900]]);
    expect(listAccountsWithBalance(phoneB.db, 'savings')[0]).toMatchObject({ targetAmount: 5000000, targetDate: '2027-06-01' });
    expect(monthTotals(phoneB.db, '2025-03').income).toBe(0);
  });

  it('another user sees none of it', async () => {
    const other = await device(await signUpUser());
    await sync(other);
    expect(listTransactions(other.db)).toHaveLength(0);
    expect(listCategories(other.db)).toHaveLength(16); // only their own defaults
  });
});
