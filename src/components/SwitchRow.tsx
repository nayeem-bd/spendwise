import type { ComponentProps } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { List, Switch } from 'react-native-paper';

type Props = Pick<ComponentProps<typeof List.Item>, 'description' | 'left' | 'style'> & { title: string; value: boolean; onChange: (on: boolean) => void };

// Web: keeps the inner checkbox out of the Tab order and the accessibility tree.
const makeInert = (view: View | null) => {
  if (Platform.OS === 'web') (view as unknown as HTMLElement | null)?.setAttribute('inert', '');
};

/**
 * An on / off row. The whole row is the switch: Paper marks a row without
 * onPress as disabled, and with it any Switch inside.
 */
export function SwitchRow({ value, onChange, ...props }: Props) {
  return (
    <List.Item
      {...props}
      descriptionNumberOfLines={4}
      accessibilityRole="switch"
      aria-checked={value}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      right={() => (
        <View style={styles.switch} ref={makeInert} importantForAccessibility="no-hide-descendants">
          <Switch value={value} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({ switch: { pointerEvents: 'none', justifyContent: 'center' } });
