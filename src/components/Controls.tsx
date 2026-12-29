import type { ComponentProps, ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { Button as PaperButton, Chip as PaperChip, IconButton as PaperIconButton, SegmentedButtons as PaperSegmentedButtons } from 'react-native-paper';

// Paper's chips are 32 px high, its buttons and segmented buttons 38-40. These are the same
// controls at our 44 px touch target (hitSlop is ignored on web).

export function Chip(props: ComponentProps<typeof PaperChip>) {
  return <PaperChip showSelectedOverlay {...props} textStyle={[{ marginVertical: 12 }, props.textStyle]} />;
}

type SingleSelect = Extract<ComponentProps<typeof PaperSegmentedButtons>, { multiSelect?: false }>;

export function SegmentedButtons(props: SingleSelect) {
  const buttons = props.buttons.map((b) => ({ ...b, labelStyle: [{ paddingVertical: 3 }, b.labelStyle] }));
  return <PaperSegmentedButtons {...props} buttons={buttons} />;
}

export function Button(props: ComponentProps<typeof PaperButton>) {
  return <PaperButton {...props} contentStyle={[{ minHeight: 44 }, props.contentStyle]} />;
}

export function IconButton({ style, ...props }: ComponentProps<typeof PaperIconButton>) {
  return <PaperIconButton {...props} style={[{ width: 44, height: 44, margin: 0 }, style]} />;
}

/** Chips on one line that scrolls sideways. */
export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled" accessibilityLabel={label}>
      {children}
    </ScrollView>
  );
}
