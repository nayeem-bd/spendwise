import { StyleSheet } from 'react-native';
import { List } from 'react-native-paper';

/** The "new item" row at the end of a card list. One pattern for every list in the app. */
export function AddRow({ title, description, onPress }: { title: string; description?: string; onPress: () => void }) {
  return <List.Item title={title} description={description} left={() => <List.Icon icon="plus" style={styles.icon} />} onPress={onPress} />;
}

const styles = StyleSheet.create({ icon: { marginLeft: 24 } });
