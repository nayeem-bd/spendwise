import { create } from 'zustand';

type Notice = { message: string | null; action?: { label: string; onPress: () => void } };

/** One-line app-wide message (e.g. a budget alert, or "Deleted" with Undo), shown in a snackbar. */
export const useNoticeStore = create<Notice>(() => ({ message: null }));

export const showNotice = (message: string, action?: Notice['action']) => useNoticeStore.setState({ message, action });
