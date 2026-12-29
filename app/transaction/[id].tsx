import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button, Chip, HelperText, IconButton, SegmentedButtons, Surface, Text, TextInput, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AmountKeypad } from '@/components/AmountKeypad';
import { CategoryGrid } from '@/components/CategoryGrid';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ReceiptStrip } from '@/components/ReceiptStrip';
import { applyKey, displayAmountText, evaluateAmount, hasOperator } from '@/components/keypad';
import { useUser } from '@/lib/auth/store';
import { getDb } from '@/lib/db/client';
import { defaultRowId } from '@/lib/db/defaults';
import { carryoverCategoryId, getAccount, isRegular, listAccounts } from '@/lib/db/repositories/accounts';
import { getCategory } from '@/lib/db/repositories/categories';
import { memberEmail, sharingSummary } from '@/lib/db/repositories/sharing';
import { addAttachment, deleteAttachment, listAttachments } from '@/lib/db/repositories/attachments';
import { budgetCrossings, budgetStatuses, type BudgetStatus } from '@/lib/db/repositories/budgets';
import { listCategories } from '@/lib/db/repositories/categories';
import { createRecurring, getRecurring, materializeRecurring, occurrenceId } from '@/lib/db/repositories/recurring';
import { frequentNotes } from '@/lib/db/repositories/summary';
import { deleteTransaction, getTransaction, saveSpentLoan, saveTransaction, type TransactionInput } from '@/lib/db/repositories/transactions';
import type { Account } from '@/lib/db/schema';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { translate, translateError, useT, type StringKey } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { showNotice } from '@/store/notice';
import { moneyColors } from '@/theme';
import { addDays, monthOf, shiftMonth, todayISO, type Frequency } from '@/utils/date';
import { localDigits } from '@/utils/digits';
import { poishaToInput } from '@/utils/money';
import { goBack } from '@/lib/nav';
import { haptic } from '@/lib/haptics';
import { page, useWindowClass } from '@/components/layout';

type TxType = 'expense' | 'income' | 'transfer';

const REPEAT_OPTIONS: { value: Frequency | 'never'; label: StringKey }[] = [
  { value: 'never', label: 'repeat.never' },
  { value: 'daily', label: 'repeat.daily' },
  { value: 'weekly', label: 'repeat.weekly' },
  { value: 'monthly', label: 'repeat.monthly' },
  { value: 'yearly', label: 'repeat.yearly' },
];

const TITLES: Record<TxType, StringKey> = { expense: 'transaction.addExpense', income: 'transaction.addIncome', transfer: 'transaction.addTransfer' };

export default function TransactionScreen() {
  // accountId / toAccountId prefill a new row (the Savings screen's Deposit, Withdraw, Add profit).
  // loanId: a new expense paid with an old loan (the Loans screen's Already spent).
  const params = useLocalSearchParams<{ id: string; type?: TxType; accountId?: string; toAccountId?: string; loanId?: string }>();
  const user = useUser();
  const theme = useTheme();
  const { t, lang } = useT();
  const f = useFormat();
  const displayName = useDisplayName();
  const { width } = useWindowClass();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const twoColumns = width >= 760;
  // Phones: the amount, keypad and Save stay docked at the bottom like Monefy,
  // unless the window is too short to leave room for the details.
  // On web the iOS keyboard shrinks the reported height (visualViewport), which flipped the layout
  // mid-typing, so judge by the tallest height seen at this width.
  const tallest = useRef({ width, height });
  if (tallest.current.width !== width || height > tallest.current.height) tallest.current = { width, height };
  const docked = !twoColumns && tallest.current.height >= 600;
  const segmentIcons = width >= 420; // labels get cut off next to icons on small phones
  const isNew = params.id === 'new';
  const [spentLoan] = useState(() => (isNew && params.loanId ? getAccount(getDb(), params.loanId) : undefined));
  const [existing] = useState(() => (isNew ? undefined : getTransaction(getDb(), params.id)));
  // The link would lead to "no longer exists" once its rule is deleted.
  const [ruleId] = useState(() => (existing?.recurringId && getRecurring(getDb(), existing.recurringId) ? existing.recurringId : null));

  const [type, setType] = useState<TxType>(spentLoan ? 'expense' : (existing?.type ?? params.type ?? 'expense'));
  const [amountText, setAmountText] = useState(existing ? poishaToInput(existing.amount) : '');
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? null);
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? params.accountId ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(existing?.toAccountId ?? params.toAccountId ?? null);
  const [occurredOn, setOccurredOn] = useState(existing?.occurredOn ?? todayISO());
  const [note, setNote] = useState(existing?.note ?? '');
  const [repeat, setRepeat] = useState<Frequency | 'never'>('never');
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // A repeat that starts later has no transaction yet for a receipt to belong to.
  const startsLater = isNew && repeat !== 'never' && occurredOn > todayISO();

  const categoryType = type === 'income' ? 'income' : 'expense';
  // Carryover rows are tied to their wallet and stay out of its balance only while they keep this category.
  const isCarryover = existing?.categoryId === carryoverCategoryId(user.id);
  const noteSuggestions = useLocalQuery(
    (db) => (type !== 'transfer' && categoryId ? frequentNotes(db, categoryId) : []),
    ['transactions'],
    [type, categoryId],
  );
  const categories = useLocalQuery((db) => listCategories(db, categoryType, user.id), ['categories'], [categoryType]);
  const accounts = useLocalQuery(listAccounts, ['accounts']);
  const savedPhotoIds = useLocalQuery(
    (db) => (isNew ? [] : listAttachments(db, params.id).map((a) => a.id)),
    ['attachments'],
    [params.id],
  );
  // Savings and loan accounts only take transfers, unless this row is already on one (e.g. profit added from Savings).
  const regular = accounts.filter(isRegular);
  const entryAccounts = accounts.filter((a) => isRegular(a) || a.id === accountId);
  // Default to Cash, else the first regular account.
  const selectedAccountId =
    accountId ?? regular.find((a) => a.id === defaultRowId(user.id, 'account', 'cash'))?.id ?? regular[0]?.id ?? accounts[0]?.id ?? null;
  // Transfers default to the first other account, a regular one if there is one.
  const selectedToAccountId =
    toAccountId ?? (regular.find((a) => a.id !== selectedAccountId) ?? accounts.find((a) => a.id !== selectedAccountId))?.id ?? null;

  if (!isNew && (!existing || existing.deletedAt)) {
    return <Text style={styles.missing}>{t('transaction.missing')}</Text>;
  }

  // Added by someone who shares this account with me: view only.
  if (existing && existing.userId !== user.id) {
    const category = existing.categoryId ? getCategory(getDb(), existing.categoryId) : undefined;
    const from = existing.accountId ? getAccount(getDb(), existing.accountId) : undefined;
    const to = existing.toAccountId ? getAccount(getDb(), existing.toAccountId) : undefined;
    const rows: [string, string][] = [
      existing.type === 'transfer'
        ? [t('type.transfer'), `${displayName(from?.id, from?.name)} → ${displayName(to?.id, to?.name)}`]
        : [t('transaction.category'), displayName(category?.id, category?.name) || t('common.uncategorized')],
      ...(existing.type !== 'transfer' ? [[t('transaction.account'), displayName(from?.id, from?.name)] as [string, string]] : []),
      [t('transaction.date'), f.day(existing.occurredOn)],
      ...(existing.note ? [[t('transaction.note'), existing.note] as [string, string]] : []),
    ];
    return (
      <ScrollView contentContainerStyle={[page.narrow, styles.container]}>
        <Stack.Screen options={{ title: t('transaction.title') }} />
        <Text variant="displaySmall" style={[styles.amount, { color: existing.type === 'income' ? moneyColors(theme.dark).income : theme.colors.onSurface }]}>
          {f.money(existing.amount)}
        </Text>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.readRow}>
            <Text variant="labelLarge">{label}</Text>
            <Text style={styles.readValue}>{value}</Text>
          </View>
        ))}
        <Text variant="bodyMedium">{t('transaction.addedBy', { email: memberEmail(getDb(), existing.userId) ?? '?' })}</Text>
        {savedPhotoIds.length > 0 && (
          <ReceiptStrip savedIds={savedPhotoIds} pending={[]} onAdd={() => undefined} onDeleteSaved={() => undefined} onDeletePending={() => undefined} readOnly />
        )}
        <Text variant="bodySmall">{t('transaction.readOnly')}</Text>
      </ScrollView>
    );
  }

  const changeType = (next: TxType) => {
    haptic('select');
    setType(next);
    setCategoryId(null); // categories are per type
    // A savings or loan account picked for a transfer isn't offered for expense/income: fall back to the default.
    const picked = accounts.find((a) => a.id === accountId);
    if (next !== 'transfer' && accountId !== existing?.accountId && picked && !isRegular(picked)) setAccountId(null);
  };

  const save = () => {
    const amount = evaluateAmount(amountText);
    if (amount === null || amount <= 0) {
      setError(translate('error.Enter an amount above ৳0'));
      haptic('error');
      return;
    }
    if (startsLater && pendingPhotos.length > 0) {
      setError(t('receipt.startsLater'));
      haptic('error');
      return;
    }
    const common = { amount, accountId: selectedAccountId ?? '', note, occurredOn };
    const month = monthOf(occurredOn);
    const before = budgetStatuses(getDb(), month);
    const input: TransactionInput =
      type === 'transfer'
        ? { ...common, type, toAccountId: selectedToAccountId ?? '' }
        : { ...common, type, categoryId: categoryId ?? '' };
    try {
      let savedId: string;
      if (isNew && repeat !== 'never') {
        // The rule creates this occurrence (and later ones) with its own ids.
        const rule = createRecurring(getDb(), user.id, input, repeat);
        materializeRecurring(getDb(), todayISO());
        savedId = occurrenceId(rule.id, occurredOn);
        if (startsLater) showNotice(t('recurring.startsLater', { frequency: t(`repeat.${repeat}`), day: f.day(occurredOn) }));
      } else {
        savedId = (spentLoan
          ? saveSpentLoan(getDb(), user.id, { ...common, categoryId: categoryId ?? '' }, spentLoan.id)
          : saveTransaction(getDb(), user.id, input, isNew ? undefined : params.id)).id;
      }
      for (const photo of pendingPhotos) addAttachment(getDb(), user.id, savedId, photo);
      const crossed = budgetCrossings(before, budgetStatuses(getDb(), month));
      if (crossed.length) showNotice(crossed.map(describeBudgetAlert).join('\n'));
      haptic(crossed.length ? 'warning' : 'success');
      goBack();
    } catch (e) {
      setError(translateError(e));
      haptic('error');
    }
  };

  const remove = () => {
    deleteTransaction(getDb(), params.id);
    haptic('success');
    setConfirmDelete(false);
    goBack();
  };

  const describeBudgetAlert = (s: BudgetStatus) => {
    const what = s.categoryId === null ? t('budget.monthly') : displayName(s.categoryId, s.name);
    return s.level === 'over'
      ? t('budget.alertOver', { name: what, spent: f.money(s.spent), amount: f.money(s.amount) })
      : t('budget.alertWarning', { name: what, percent: Math.round(s.ratio * 100) });
  };

  const color = type === 'income' ? moneyColors(theme.dark).income : theme.colors.onSurface;

  const typeSwitch = isCarryover || spentLoan ? null : (
    <SegmentedButtons
      value={type}
      onValueChange={(v) => changeType(v as TxType)}
      buttons={[
        { value: 'expense', label: t('type.expense'), icon: segmentIcons ? 'minus' : undefined },
        { value: 'income', label: t('type.income'), icon: segmentIcons ? 'plus' : undefined },
        ...(accounts.length > 1 ? [{ value: 'transfer', label: t('type.transfer'), icon: segmentIcons ? 'swap-horizontal' : undefined }] : []),
      ]}
    />
  );

  const result = hasOperator(amountText) ? evaluateAmount(amountText) : null;
  const amountDisplay = (
    <View>
      <Text
        variant={result === null ? 'displaySmall' : 'headlineMedium'}
        style={[styles.amount, { color }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityLabel={t('transaction.amount')}
      >
        ৳{localDigits(displayAmountText(amountText), lang)}
      </Text>
      {result !== null && (
        <Text
          variant="titleMedium"
          style={[styles.result, { color: result > 0 ? color : theme.colors.error }]}
          accessibilityLiveRegion="polite"
          accessibilityLabel={t('transaction.result', { amount: f.money(result) })}
        >
          = {f.money(result)}
        </Text>
      )}
    </View>
  );

  const details = (
    <>
      {type === 'transfer' ? (
        <>
          <Text variant="titleSmall">{t('transaction.from')}</Text>
          <AccountChips accounts={accounts} value={selectedAccountId} onChange={setAccountId} />
          <Text variant="titleSmall">{t('transaction.to')}</Text>
          <AccountChips accounts={accounts} value={selectedToAccountId} onChange={setToAccountId} disabledId={selectedAccountId} />
        </>
      ) : isCarryover ? null : (
        <>
          <Text variant="titleSmall">{t('transaction.category')}</Text>
          <CategoryGrid categories={categories} value={categoryId} onChange={setCategoryId} />
          <Text variant="titleSmall">{t('transaction.account')}</Text>
          <AccountChips accounts={entryAccounts} value={selectedAccountId} onChange={setAccountId} />
        </>
      )}

      <View style={styles.dateRow}>
        {spentLoan && (
          <IconButton style={styles.dateArrow} icon="chevron-double-left" accessibilityLabel={t('month.previous')} onPress={() => setOccurredOn(shiftMonth(occurredOn, -1))} />
        )}
        <IconButton style={spentLoan && styles.dateArrow} icon="chevron-left" accessibilityLabel={t('transaction.previousDay')} onPress={() => setOccurredOn(addDays(occurredOn, -1))} />
        <Button compact={!!spentLoan} style={spentLoan && styles.dateFixed} icon="calendar" onPress={() => setOccurredOn(todayISO())}>
          {f.day(occurredOn)}
        </Button>
        <IconButton style={spentLoan && styles.dateArrow} icon="chevron-right" accessibilityLabel={t('transaction.nextDay')} onPress={() => setOccurredOn(addDays(occurredOn, 1))} />
        {spentLoan && (
          <IconButton style={styles.dateArrow} icon="chevron-double-right" accessibilityLabel={t('month.next')} onPress={() => setOccurredOn(shiftMonth(occurredOn, 1))} />
        )}
      </View>

      <TextInput label={t('transaction.note')} mode="outlined" value={note} onChangeText={setNote} maxLength={200} />
      {noteSuggestions.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.noteChips} accessibilityLabel={t('transaction.quickNotes')}>
          {noteSuggestions.map((n) => (
            <Chip key={n} compact selected={note.trim() === n} showSelectedOverlay icon="history" onPress={() => setNote(note.trim() === n ? '' : n)}>
              {n}
            </Chip>
          ))}
        </ScrollView>
      )}

      {(!startsLater || pendingPhotos.length > 0) && (
        <ReceiptStrip
          savedIds={savedPhotoIds}
          pending={pendingPhotos}
          onAdd={(photo) => {
            if (isNew) return setPendingPhotos((list) => [...list, photo]);
            try {
              addAttachment(getDb(), user.id, params.id, photo);
            } catch (e) {
              showNotice(translateError(e));
            }
          }}
          onDeleteSaved={(id) => deleteAttachment(getDb(), id)}
          onDeletePending={(index) => setPendingPhotos((list) => list.filter((_, i) => i !== index))}
        />
      )}

      {spentLoan ? null : isNew ? (
        <>
          <Text variant="titleSmall">{t('transaction.repeat')}</Text>
          <View style={styles.chips}>
            {REPEAT_OPTIONS.map((o) => (
              <Chip key={o.value} selected={repeat === o.value} showSelectedOverlay onPress={() => setRepeat(o.value)}>
                {t(o.label)}
              </Chip>
            ))}
          </View>
        </>
      ) : (
        ruleId && (
          <Button icon="repeat" onPress={() => router.push({ pathname: '/recurring/[id]', params: { id: ruleId } })}>
            {t('transaction.partOfRecurring')}
          </Button>
        )
      )}
    </>
  );

  const keypad = <AmountKeypad onKey={(key) => setAmountText((text) => applyKey(text, key))} onSubmit={save} dense={docked} />;

  const saveButton = (
    <>
      {error && <HelperText type="error">{error}</HelperText>}
      <Button mode="contained" onPress={save} contentStyle={styles.saveContent}>
        {t('common.save')}
      </Button>
    </>
  );

  const deleteButton = !isNew && (
    <Button textColor={theme.colors.error} onPress={() => setConfirmDelete(true)}>
      {t('transaction.delete')}
    </Button>
  );

  const confirmDialog = (
    <ConfirmDialog
      visible={confirmDelete}
      title={t('transaction.deleteTitle')}
      message={t('transaction.deleteMessage')}
      confirmLabel={t('common.delete')}
      onConfirm={remove}
      onDismiss={() => setConfirmDelete(false)}
    />
  );

  const newTitle = spentLoan ? t('loans.spentTitle', { name: displayName(spentLoan.id, spentLoan.name) }) : t(TITLES[type]);
  const title = <Stack.Screen options={{ title: isNew ? newTitle : t('transaction.edit') }} />;

  if (docked) {
    return (
      <View style={styles.screen}>
        {title}
        <ScrollView contentContainerStyle={[page.narrow, styles.container]} keyboardShouldPersistTaps="handled">
          {typeSwitch}
          {details}
          {deleteButton}
        </ScrollView>
        <Surface elevation={2} style={[styles.dock, { paddingBottom: 12 + insets.bottom }]}>
          <View style={[page.narrow, styles.dockContent]}>
            {amountDisplay}
            {/* The note's on-screen keyboard needs the room. */}
            {!keyboardOpen && keypad}
            {saveButton}
          </View>
        </Surface>
        {confirmDialog}
      </View>
    );
  }

  const entry = (
    <>
      {keypad}
      {saveButton}
      {deleteButton}
    </>
  );

  return (
    <ScrollView contentContainerStyle={twoColumns ? [page.wide, styles.wide] : [page.narrow, styles.container]} keyboardShouldPersistTaps="handled">
      {title}
      {twoColumns ? (
        // Amount and keypad on the left, the details on the right.
        <View style={styles.columns}>
          <View style={[styles.column, styles.entryColumn]}>
            {typeSwitch}
            {amountDisplay}
            {entry}
          </View>
          <View style={styles.column}>{details}</View>
        </View>
      ) : (
        <>
          {typeSwitch}
          {amountDisplay}
          {details}
          {entry}
        </>
      )}
      {confirmDialog}
    </ScrollView>
  );
}

/** Whether the on-screen keyboard is showing (native only; on web it overlays the page). */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

function AccountChips({
  accounts,
  value,
  onChange,
  disabledId,
}: {
  accounts: Account[];
  value: string | null;
  onChange: (id: string) => void;
  disabledId?: string | null;
}) {
  const name = useDisplayName();
  const user = useUser();
  // Two "Cash" accounts (mine and one shared with me) must be told apart.
  const shared = useLocalQuery(sharingSummary, ['account_members']);
  return (
    <View style={styles.chips}>
      {accounts.map((a) => {
        const owner = a.userId !== user.id ? shared.get(a.id)?.ownerEmail.split('@')[0] : undefined;
        return (
          <Chip
            key={a.id}
            selected={a.id === value}
            showSelectedOverlay
            icon={shared.has(a.id) ? 'account-multiple' : undefined}
            disabled={a.id === disabledId}
            onPress={() => onChange(a.id)}
          >
            {owner ? `${name(a.id, a.name)} · ${owner}` : name(a.id, a.name)}
          </Chip>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { padding: 16, gap: 12 },
  dock: { paddingHorizontal: 16, paddingTop: 4 },
  dockContent: { gap: 8 },
  wide: { padding: 24 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  column: { flex: 1, minWidth: 0, gap: 12 },
  entryColumn: { maxWidth: 420 },
  amount: { textAlign: 'center', fontVariant: ['tabular-nums'], marginVertical: 8 },
  result: { textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: '600' },
  noteChips: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // Four arrows: a fixed-width date keeps them on small phones and still between taps.
  dateArrow: { margin: 0 },
  dateFixed: { flex: 1, maxWidth: 240 },
  saveContent: { height: 48 },
  missing: { padding: 24, textAlign: 'center' },
  readRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  readValue: { flexShrink: 1, textAlign: 'right' },
});
