import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';

import TransactionScreen from '../../../app/transaction/[id]';
import { useAuthStore } from '@/lib/auth/store';
import { listAttachments } from '@/lib/db/repositories/attachments';
import { listTransactions } from '@/lib/db/repositories/transactions';
import { seedDefaults } from '@/lib/db/seed';
import type { LocalDb } from '@/lib/db/types';
import { createTestDb } from '@/test/testDb';

const USER = '11111111-1111-4111-8111-111111111111';
let mockDb: LocalDb;
let mockParams: Record<string, string>;
const mockLeave = jest.fn();

jest.mock('@/lib/db/client', () => ({ getDb: () => mockDb }));
jest.mock('@/lib/db/useLocalQuery', () => ({ useLocalQuery: (query: (db: unknown) => unknown) => query(mockDb) }));
jest.mock('@/components/useDiscardGuard', () => ({ useDiscardGuard: () => ({ leave: mockLeave, dialog: null }) }));
// Icons load a font, then update after the test has ended.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('expo-router', () => ({ router: {}, useLocalSearchParams: () => mockParams, Stack: { Screen: () => null } }));
jest.mock('@/components/ReceiptStrip', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ReceiptStrip: ({ pending, onAdd }: { pending: string[]; onAdd: (photo: string) => void }) => <Text onPress={() => onAdd('aGVsbG8=')}>{`photos:${pending.length}`}</Text>,
  };
});

const open = () =>
  render(
    <PaperProvider>
      <TransactionScreen />
    </PaperProvider>,
  );
const press = (name: string) => fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!);

beforeEach(() => {
  mockDb = createTestDb();
  mockParams = { id: 'new', type: 'expense' };
  mockLeave.mockClear();
  seedDefaults(mockDb, USER);
  act(() => useAuthStore.setState({ status: 'signedIn', user: { id: USER, email: 'a@test.local' } }));
});

it('keeps a receipt when the expense is set to repeat', () => {
  open();
  for (const digit of ['4', '5', '0']) press(digit);
  press('Food & Groceries');
  fireEvent.press(screen.getByText('photos:0'));
  press('Monthly');
  expect(screen.getByText('photos:1')).toBeTruthy();
  press('Save');
  const [saved] = listTransactions(mockDb);
  expect(saved).toMatchObject({ amount: 45000 });
  expect(saved!.recurringId).toBeTruthy();
  expect(listAttachments(mockDb, saved!.id)).toHaveLength(1);
  expect(mockLeave).toHaveBeenCalled();
});

it('marks what is missing instead of saving, and clears the amount error once you type', () => {
  open();
  press('Save');
  expect(screen.getByText('Enter an amount above ৳0')).toBeTruthy();
  expect(screen.getByText('Pick a category')).toBeTruthy();
  expect(listTransactions(mockDb)).toHaveLength(0);
  press('5');
  expect(screen.queryByText('Enter an amount above ৳0')).toBeNull();
});
