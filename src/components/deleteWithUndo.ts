import { translate } from '@/i18n/i18n';
import { getDb } from '@/lib/db/client';
import { deleteTransaction } from '@/lib/db/repositories/transactions';
import { haptic } from '@/lib/haptics';
import { showNotice } from '@/store/notice';

/** Deletes a transaction right away and offers Undo, instead of asking first. */
export function deleteWithUndo(id: string): void {
  const undo = deleteTransaction(getDb(), id);
  haptic('success');
  showNotice(translate('transaction.deleted'), { label: translate('common.undo'), onPress: undo });
}
