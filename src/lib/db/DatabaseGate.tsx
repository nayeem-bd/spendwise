import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, Text } from 'react-native-paper';

import { translate } from '@/i18n/i18n';

import { closeDb, DatabaseLockedError, openDb, resetDatabase, type Db } from './client';
import { isCorruptError } from './recoverTransactions';
import migrations from './migrations/migrations';

const LOCKED_RETRY_MS = 3000;

/** Opens the local SQLite DB and runs migrations before rendering the app. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const open = useCallback(() => {
    setError(null);
    openDb().then(setDb, setError);
  }, []);
  // Show the spinner (no second tap) and unmount Migrate, so it runs again on the reopened database.
  const reopenAfter = useCallback(
    (prepare: () => Promise<void>) => {
      setError(null);
      setDb(null);
      prepare().then(open, setError);
    },
    [open],
  );
  const retry = useCallback(() => reopenAfter(closeDb), [reopenAfter]);
  const reset = useCallback(() => reopenAfter(resetDatabase), [reopenAfter]);

  useEffect(open, [open]);

  // Another tab or window holds the database: keep trying, so this page opens
  // by itself once that one closes (or the previous page's worker shuts down).
  useEffect(() => {
    if (!(error instanceof DatabaseLockedError)) return;
    const timer = setTimeout(open, LOCKED_RETRY_MS);
    return () => clearTimeout(timer);
  }, [error, open]);

  if (error) return <ErrorView error={error} onRetry={retry} onReset={reset} />;
  if (!db) return <Loading />;
  return (
    <Migrate db={db} onRetry={retry} onReset={reset}>
      {children}
    </Migrate>
  );
}

function Migrate({ db, onRetry, onReset, children }: { db: Db; onRetry: () => void; onReset: () => void; children: ReactNode }) {
  const { success, error } = useMigrations(db, migrations);

  if (error) return <ErrorView error={error} onRetry={onRetry} onReset={onReset} />;
  if (!success) return <Loading />;
  return children;
}

// Drizzle wraps driver errors; the useful message is in `cause`.
const describe = (error: Error) =>
  error instanceof DatabaseLockedError
    ? translate('error.lockedTab')
    : `Database error: ${error.message}${error.cause instanceof Error ? `\n${error.cause.message}` : ''}`;

function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator />
    </View>
  );
}

/** A damaged file gets a reset (retrying can't fix it); anything else gets the plain message. */
function ErrorView({ error, onRetry, onReset }: { error: Error; onRetry: () => void; onReset: () => void }) {
  if (isCorruptError(error)) {
    return (
      <Message text={translate('error.corruptDb')} onRetry={onReset} retryLabel={translate('error.corruptDbReset')} />
    );
  }
  return <Message text={describe(error)} onRetry={onRetry} />;
}

// Paper's Text and Button follow the theme (react-native's Text is black on the dark background).
function Message({ text, onRetry, retryLabel }: { text: string; onRetry: () => void; retryLabel?: string }) {
  return (
    <View style={styles.center}>
      <Text variant="bodyLarge" style={styles.text}>
        {text}
      </Text>
      <Button mode="contained-tonal" onPress={onRetry}>
        {retryLabel ?? translate('common.retry')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  text: { textAlign: 'center', maxWidth: 420 },
});
