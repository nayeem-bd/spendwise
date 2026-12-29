import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Button, Dialog, IconButton, Portal, Surface, Text, TextInput, useTheme } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AmountKeypad } from '@/components/AmountKeypad';
import { CategoryGrid } from '@/components/CategoryGrid';
import { Chip, SegmentedButtons } from '@/components/Controls';
import { DateField } from '@/components/DateField';
import { deleteWithUndo } from '@/components/deleteWithUndo';
import { FormError } from '@/components/FormError';
import { ReceiptStrip } from '@/components/ReceiptStrip';
import { AccountChips, useAccountLabel } from '@/components/transaction/AccountChips';
import { ReadOnlyTransaction } from '@/components/transaction/ReadOnlyTransaction';
import { SplitEditor, splitRemainder, type SplitPart } from '@/components/transaction/SplitEditor';
import { useDiscardGuard } from '@/components/useDiscardGuard';
import { applyKey, displayAmountText, evaluateAmount, hasOperator } from '@/components/keypad';
import { useUser } from '@/lib/auth/store';
import { getDb } from '@/lib/db/client';
import { defaultRowId } from '@/lib/db/defaults';
import { getAccount, isRegular, listAccounts } from '@/lib/db/repositories/accounts';
import { addAttachment, deleteAttachment, listAttachments } from '@/lib/db/repositories/attachments';
import { budgetCrossings, budgetStatuses, type BudgetStatus } from '@/lib/db/repositories/budgets';
import { getCategory, listCategories } from '@/lib/db/repositories/categories';
import { createRecurring, getRecurring, materializeRecurring, occurrenceId } from '@/lib/db/repositories/recurring';
import { categoryUse, frequentNotes } from '@/lib/db/repositories/summary';
import { getTransaction, saveSplit, saveSpentLoan, saveTransaction, type TransactionInput } from '@/lib/db/repositories/transactions';
import { useLocalQuery } from '@/lib/db/useLocalQuery';
import { translate, translateError, useT, type StringKey } from '@/i18n/i18n';
import { useDisplayName } from '@/i18n/names';
import { useFormat } from '@/i18n/useFormat';
import { showNotice } from '@/store/notice';
import { moneyColors } from '@/theme';
import { addDays, monthOf, shiftMonth, todayISO, type Frequency } from '@/utils/date';
import { localDigits } from '@/utils/digits';
import { parseTaka, poishaToInput } from '@/utils/money';
import { useQuickSaveStore } from '@/store/quickSave';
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

// accountId / toAccountId prefill a new row (an account page's Deposit, Withdraw, Give…).
// loanId: a new expense paid with an old loan (a loan page's Already spent).
// date: the day to start on. copyId: start as a copy of that transaction (Add again).
type Params = { id: string; type?: TxType; accountId?: string; toAccountId?: string; loanId?: string; date?: string; copyId?: string };

export default function TransactionScreen() {
  const params = useLocalSearchParams<Params>();
  // Add again replaces this route with a new entry: start its form from scratch.
  return <TransactionForm key={`${params.id}:${params.copyId ?? ''}`} params={params} />;
}

function TransactionForm({ params }: { params: Params }) {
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
  const docked = !twoColumns && tallest.current.height >= 520;
  const segmentIcons = width >= 420; // labels get cut off next to icons on small phones
  const isNew = params.id === 'new';
  const [spentLoan] = useState(() => (isNew && params.loanId ? getAccount(getDb(), params.loanId) : undefined));
  const [existing] = useState(() => (isNew ? undefined : getTransaction(getDb(), params.id)));
  const [copied] = useState(() => {
    const row = isNew && params.copyId ? getTransaction(getDb(), params.copyId) : undefined;
    const live = (id: string | null) => (id && getAccount(getDb(), id)?.deletedAt === null ? id : null);
    const category = row?.categoryId ? getCategory(getDb(), row.categoryId) : undefined;
    return row && { ...row, accountId: live(row.accountId), toAccountId: live(row.toAccountId), categoryId: category?.deletedAt === null ? category.id : null };
  });
  const source = existing ?? copied;
  // The link would lead to "no longer exists" once its rule is deleted.
  const [ruleId] = useState(() => (existing?.recurringId && getRecurring(getDb(), existing.recurringId) ? existing.recurringId : null));

  const [type, setType] = useState<TxType>(spentLoan ? 'expense' : (source?.type ?? params.type ?? 'expense'));
  const [amountText, setAmountText] = useState(source ? poishaToInput(source.amount) : '');
  const [categoryId, setCategoryId] = useState<string | null>(source?.categoryId ?? null);
  const [accountId, setAccountId] = useState<string | null>(source?.accountId ?? params.accountId ?? null);
  const [toAccountId, setToAccountId] = useState<string | null>(source?.toAccountId ?? params.toAccountId ?? null);
  const [occurredOn, setOccurredOn] = useState(existing?.occurredOn ?? params.date ?? todayISO());
  const [note, setNote] = useState(source?.note ?? '');
  const [repeat, setRepeat] = useState<Frequency | 'never'>('never');
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [parts, setParts] = useState<SplitPart[]>([]);
  const [errors, setErrors] = useState<{ amount?: string; category?: string; form?: string }>({});
  const [pickAccount, setPickAccount] = useState(false);
  const quickSave = useQuickSaveStore((s) => s.on);
  const { label: accountLabel } = useAccountLabel();
  // Photos on a saved transaction are stored right away, so only new ones can be lost.
  const [initial] = useState({ amountText, categoryId, occurredOn, note, type, accountId, toAccountId });
  const dirty =
    pendingPhotos.length > 0 ||
    parts.length > 0 ||
    (existing
      ? JSON.stringify(initial) !== JSON.stringify({ amountText, categoryId, occurredOn, note, type, accountId, toAccountId })
      : amountText !== initial.amountText || note !== initial.note);
  const guard = useDiscardGuard(dirty);

  // A repeat that starts later has no transaction yet for a receipt to belong to.
  const startsLater = isNew && repeat !== 'never' && occurredOn > todayISO();

  const categoryType = type === 'income' ? 'income' : 'expense';
  const noteSuggestions = useLocalQuery(
    (db) => (type !== 'transfer' && categoryId ? frequentNotes(db, categoryId) : []),
    ['transactions'],
    [type, categoryId],
  );
  // The ones used most lately come first: only two or three rows show above the keypad.
  const [use] = useState(() => categoryUse(getDb(), user.id, addDays(todayISO(), -90)));
  const categories = useLocalQuery(
    (db) => listCategories(db, categoryType, user.id).sort((a, b) => (use.get(b.id) ?? 0) - (use.get(a.id) ?? 0)),
    ['categories'],
    [categoryType],
  );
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

  if (existing && existing.userId !== user.id) return <ReadOnlyTransaction item={existing} />;

  const changeType = (next: TxType) => {
    haptic('select');
    setType(next);
    setCategoryId(null); // categories are per type
    setParts([]);
    setErrors({});
    // A savings or loan account picked for a transfer isn't offered for expense/income: fall back to the default.
    const picked = accounts.find((a) => a.id === accountId);
    if (next !== 'transfer' && accountId !== existing?.accountId && picked && !isRegular(picked)) setAccountId(null);
  };

  /** `category`: the one just tapped, for quick save (its state isn't set yet). */
  const save = (category = categoryId) => {
    const amount = evaluateAmount(amountText);
    const splitting = parts.length > 0 && isNew && repeat === 'never' && type !== 'transfer';
    const left = splitting && amount ? splitRemainder(amount, parts) : amount;
    const found: typeof errors = {
      ...((amount === null || amount <= 0) && { amount: translate('error.Enter an amount above ৳0') }),
      ...(type !== 'transfer' && !category && { category: translate('error.Pick a category') }),
      ...(startsLater && pendingPhotos.length > 0
        ? { form: t('receipt.startsLater') }
        : splitting && amount && (left === null || parts.some((p) => !p.categoryId || p.categoryId === category))
          ? { form: t('split.incomplete') }
          : splitting && left !== null && left <= 0 && amount
            ? { form: t('split.tooMuch') }
            : {}),
    };
    setErrors(found);
    if (amount === null || Object.keys(found).length > 0) {
      haptic('error');
      return;
    }
    const common = { amount, accountId: selectedAccountId ?? '', note, occurredOn };
    const month = monthOf(occurredOn);
    const before = budgetStatuses(getDb(), month);
    const input: TransactionInput =
      type === 'transfer'
        ? { ...common, type, toAccountId: selectedToAccountId ?? '' }
        : { ...common, type, categoryId: category ?? '' };
    try {
      let savedId: string;
      if (isNew && repeat !== 'never') {
        // The rule creates this occurrence (and later ones) with its own ids.
        const rule = createRecurring(getDb(), user.id, input, repeat);
        materializeRecurring(getDb(), todayISO());
        savedId = occurrenceId(rule.id, occurredOn);
        if (startsLater) showNotice(t('recurring.startsLater', { frequency: t(`repeat.${repeat}`), day: f.day(occurredOn) }));
      } else if (splitting && input.type !== 'transfer') {
        const all = [{ categoryId: input.categoryId, amount: left! }, ...parts.map((p) => ({ categoryId: p.categoryId!, amount: parseTaka(p.amountText)! }))];
        savedId = saveSplit(getDb(), user.id, input, all)[0]!.id;
      } else {
        savedId = (spentLoan
          ? saveSpentLoan(getDb(), user.id, { ...common, categoryId: category ?? '' }, spentLoan.id)
          : saveTransaction(getDb(), user.id, input, isNew ? undefined : params.id)).id;
      }
      for (const photo of pendingPhotos) addAttachment(getDb(), user.id, savedId, photo);
      const crossed = budgetCrossings(before, budgetStatuses(getDb(), month));
      if (crossed.length) showNotice(crossed.map(describeBudgetAlert).join('\n'));
      haptic(crossed.length ? 'warning' : 'success');
      guard.leave();
    } catch (e) {
      setErrors({ form: translateError(e) });
      haptic('error');
    }
  };

  const remove = () => {
    deleteWithUndo(params.id);
    guard.leave();
  };

  const pickCategory = (id: string) => {
    setCategoryId(id);
    setErrors((e) => ({ ...e, category: undefined }));
    if (quickSave && isNew && parts.length === 0 && (evaluateAmount(amountText) ?? 0) > 0) save(id);
  };

  const describeBudgetAlert = (s: BudgetStatus) => {
    const what = s.categoryId === null ? t('budget.monthly') : displayName(s.categoryId, s.name);
    return s.level === 'over'
      ? t('budget.alertOver', { name: what, spent: f.money(s.spent), amount: f.money(s.amount) })
      : t('budget.alertWarning', { name: what, percent: Math.round(s.ratio * 100) });
  };

  const color = errors.amount ? theme.colors.error : type === 'income' ? moneyColors(theme.dark).income : theme.colors.onSurface;

  const typeSwitch = spentLoan ? null : (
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

  // An old loan is usually months back: a month at a time as well.
  const monthArrow = (icon: string, label: StringKey, by: number) =>
    spentLoan && <IconButton icon={icon} style={styles.monthArrow} accessibilityLabel={t(label)} onPress={() => setOccurredOn(shiftMonth(occurredOn, by))} />;
  const dateField = (
    <View style={styles.dateRow}>
      {monthArrow('chevron-double-left', 'month.previous', -1)}
      <DateField value={occurredOn} onChange={setOccurredOn} />
      {monthArrow('chevron-double-right', 'month.next', 1)}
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
      ) : (
        <>
          {errors.category ? <FormError message={errors.category} /> : !docked && <Text variant="titleSmall">{t('transaction.category')}</Text>}
          <CategoryGrid categories={categories} value={categoryId} onChange={pickCategory} />
          {isNew && !spentLoan && repeat === 'never' && categories.length > 1 && (
            <SplitEditor total={evaluateAmount(amountText)} parts={parts} categories={categories} mainCategoryId={categoryId} onChange={setParts} />
          )}
          {!docked && (
            <>
              <Text variant="titleSmall">{t('transaction.account')}</Text>
              <AccountChips accounts={entryAccounts} value={selectedAccountId} onChange={setAccountId} />
            </>
          )}
        </>
      )}

      {!docked && dateField}

      <TextInput label={t('transaction.note')} mode="outlined" value={note} onChangeText={setNote} maxLength={200} placeholder={t('transaction.notePlaceholder')} />
      {noteSuggestions.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.noteChips} accessibilityLabel={t('transaction.quickNotes')}>
          {noteSuggestions.map((n) => (
            <Chip key={n} compact selected={note.trim() === n} icon="history" onPress={() => setNote(note.trim() === n ? '' : n)}>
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
              <Chip key={o.value} selected={repeat === o.value} onPress={() => setRepeat(o.value)}>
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

  const typeKey = (key: Parameters<typeof applyKey>[1]) => {
    setAmountText((text) => applyKey(text, key));
    setErrors((e) => ({ ...e, amount: undefined, form: undefined }));
  };
  const keypad = <AmountKeypad onKey={typeKey} onSubmit={() => save()} dense={docked} />;

  const account = accounts.find((a) => a.id === selectedAccountId);
  const errorText = <FormError message={errors.amount ?? errors.form} />;
  const saveButton = (
    <Button mode="contained" onPress={() => save()} contentStyle={styles.saveContent}>
      {t('common.save')}
    </Button>
  );

  const manageButtons = !isNew && (
    <>
      <Button icon="content-copy" onPress={() => router.replace({ pathname: '/transaction/[id]', params: { id: 'new', copyId: params.id } })}>
        {t('transaction.addAgain')}
      </Button>
      <Button textColor={theme.colors.error} onPress={remove}>
        {t('transaction.delete')}
      </Button>
    </>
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
          {manageButtons}
        </ScrollView>
        <Surface elevation={2} style={[styles.dock, { paddingBottom: 12 + insets.bottom }]}>
          <View style={[page.narrow, styles.dockContent]}>
            <View style={styles.metaRow}>
              {dateField}
              {type !== 'transfer' && account && (
                <Button compact icon="wallet-outline" style={styles.accountButton} contentStyle={styles.metaContent} accessibilityHint={t('transaction.account')} onPress={() => setPickAccount(true)}>
                  {accountLabel(account)}
                </Button>
              )}
            </View>
            <View style={styles.amountRow}>
              <View style={styles.amountBox}>{amountDisplay}</View>
              {saveButton}
            </View>
            {errorText}
            {/* The note's on-screen keyboard needs the room. */}
            {!keyboardOpen && keypad}
          </View>
        </Surface>
        <Portal>
          <Dialog visible={pickAccount} onDismiss={() => setPickAccount(false)}>
            <Dialog.Title>{t('transaction.account')}</Dialog.Title>
            <Dialog.Content>
              <AccountChips
                accounts={entryAccounts}
                value={selectedAccountId}
                onChange={(id) => {
                  setAccountId(id);
                  setPickAccount(false);
                }}
              />
            </Dialog.Content>
          </Dialog>
        </Portal>
        {guard.dialog}
      </View>
    );
  }

  const entry = (
    <>
      {keypad}
      {errorText}
      {saveButton}
      {manageButtons}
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
      {guard.dialog}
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

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { padding: 16, gap: 12 },
  dock: { paddingHorizontal: 16, paddingTop: 4 },
  dockContent: { gap: 8 },
  wide: { padding: 24 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  column: { flex: 1, minWidth: 0, gap: 12 },
  entryColumn: { maxWidth: 420 },
  amount: { textAlign: 'center', fontVariant: ['tabular-nums'], marginVertical: 4 },
  result: { textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: '600' },
  noteChips: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexShrink: 1 },
  monthArrow: { width: 36, height: 44, margin: 0 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metaContent: { height: 44 },
  accountButton: { flexShrink: 1 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  amountBox: { flex: 1, minWidth: 0 },
  saveContent: { height: 48 },
  missing: { padding: 24, textAlign: 'center' },
});
