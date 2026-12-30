import { router } from 'expo-router';

/**
 * Leaves a form after save/delete. When the screen was opened directly (a
 * shared link or a page reload on web) there's no history to go back to,
 * so go to Home instead of staying on the form.
 */
export function goBack(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Opens the transactions behind a number on Home or Reports. `main`: without savings and loans, like those numbers. */
export function openTransactions(filter: { type: 'expense' | 'income'; from: string; to: string; categoryId?: string }): void {
  router.push({ pathname: '/search', params: { ...filter, scope: 'main' } });
}
