import * as DocumentPicker from 'expo-document-picker';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Button, ProgressBar, Text } from 'react-native-paper';

import { SegmentedButtons } from '@/components/Controls';
import { FormError } from '@/components/FormError';
import { page } from '@/components/layout';
import { Section } from '@/components/Section';
import { translateError, useT } from '@/i18n/i18n';
import { useFormat } from '@/i18n/useFormat';
import { useUser } from '@/lib/auth/store';
import { getDb } from '@/lib/db/client';
import { chunkByDay, importRows } from '@/lib/db/repositories/importCsv';
import { readTextFile } from '@/lib/export/readFile';
import { goBack } from '@/lib/nav';
import { showNotice } from '@/store/notice';
import { parseImport, type DateOrder, type ParsedImport } from '@/utils/importCsv';

/** Brings in a history from another app (or a SpendWise export) as CSV: pick, check, import. */
export default function ImportScreen() {
  const { t } = useT();
  const f = useFormat();
  const user = useUser();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [order, setOrder] = useState<DateOrder>('dmy');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo((): { data?: ParsedImport; error?: string } => {
    if (!file) return {};
    try {
      return { data: parseImport(file.text, order) };
    } catch (e) {
      return { error: translateError(e) };
    }
  }, [file, order]);

  const pick = async () => {
    setError(null);
    try {
      // Any type: phones label CSV files in many ways.
      const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (picked.canceled) return;
      const asset = picked.assets[0]!;
      setFile({ name: asset.name, text: await readTextFile(asset) });
    } catch (e) {
      setError(translateError(e));
    }
  };

  const run = async (rows: ParsedImport['rows']) => {
    setError(null);
    setProgress(0);
    let added = 0;
    let skipped = 0;
    try {
      const chunks = chunkByDay(rows);
      for (const [i, chunk] of chunks.entries()) {
        const result = importRows(getDb(), user.id, chunk);
        added += result.added;
        skipped += result.skipped;
        setProgress((i + 1) / chunks.length);
        await new Promise((resolve) => setTimeout(resolve, 0)); // let the bar move
      }
      showNotice(t('import.done', { added, skipped }));
      goBack();
    } catch (e) {
      // What was added stays; importing the file again skips it.
      setError(`${translateError(e)} ${t('import.stopped', { added })}`);
      setProgress(null);
    }
  };

  const { data } = parsed;
  const sample = data?.rows.slice(0, 3) ?? [];
  return (
    <ScrollView contentContainerStyle={[page.narrow, styles.container]}>
      <Stack.Screen options={{ title: t('import.title') }} />
      <Text>{t('import.hint')}</Text>
      <Button mode={data ? 'outlined' : 'contained'} icon="file-delimited-outline" contentStyle={styles.button} onPress={() => void pick()} disabled={progress !== null}>
        {file ? file.name : t('import.pick')}
      </Button>
      {data && (
        <>
          <Text variant="titleMedium">{t('import.found', { count: data.rows.length })}</Text>
          {data.badLines.length > 0 && <Text>{t('import.bad', { count: data.badLines.length, lines: f.num(data.badLines.slice(0, 5).join(', ')) })}</Text>}
          {data.ambiguousDates && (
            <>
              <Text>{t('import.dateOrder')}</Text>
              <SegmentedButtons
                value={order}
                onValueChange={(v) => setOrder(v as DateOrder)}
                buttons={[
                  { value: 'dmy', label: t('import.dmy') },
                  { value: 'mdy', label: t('import.mdy') },
                ]}
              />
            </>
          )}
          {sample.length > 0 && (
            <Section title={t('import.sample')} style={styles.flush}>
              {sample.map((r, i) => (
                <Text key={i} style={styles.sample}>
                  {[f.day(r.date), t(`type.${r.type}`), f.money(r.amount), r.category, r.toAccount ? `${r.account} → ${r.toAccount}` : r.account, r.note].filter(Boolean).join(' · ')}
                </Text>
              ))}
            </Section>
          )}
          <Text>{t('import.creates')}</Text>
          {progress !== null && <ProgressBar progress={progress} />}
          <Button mode="contained" contentStyle={styles.button} disabled={data.rows.length === 0 || progress !== null} loading={progress !== null} onPress={() => void run(data.rows)}>
            {t('import.run')}
          </Button>
        </>
      )}
      <FormError message={error ?? parsed.error} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  button: { minHeight: 48 },
  flush: { marginHorizontal: 0, marginTop: 8 },
  sample: { paddingHorizontal: 16, paddingVertical: 8 },
});
