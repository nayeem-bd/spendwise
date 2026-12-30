import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';

/** Chart legend entry: a colour swatch (or a line, solid or dashed) and its label. */
export function Legend({ color, label, line }: { color: string; label: string; line?: 'solid' | 'dashed' }) {
  return (
    <View style={styles.item}>
      <View
        style={[
          line ? styles.line : styles.swatch,
          line === 'dashed' ? { borderColor: color, borderStyle: 'dashed', borderTopWidth: 2 } : { backgroundColor: color },
        ]}
      />
      <Text variant="labelMedium" numberOfLines={1} style={styles.label}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  line: { width: 14, height: 3, borderRadius: 2 },
  label: { flexShrink: 1 },
});
