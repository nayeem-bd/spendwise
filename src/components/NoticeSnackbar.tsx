import { Snackbar } from 'react-native-paper';

import { useNoticeStore } from '@/store/notice';

export function NoticeSnackbar() {
  const { message, action } = useNoticeStore();
  return (
    <Snackbar
      visible={message !== null}
      // The action too: an Undo holds on to the deleted photos.
      onDismiss={() => useNoticeStore.setState({ message: null, action: undefined })}
      duration={6000}
      action={action}
    >
      {message ?? ''}
    </Snackbar>
  );
}
