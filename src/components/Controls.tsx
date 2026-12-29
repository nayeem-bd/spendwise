import type { ComponentProps } from 'react';
import { Chip as PaperChip, SegmentedButtons as PaperSegmentedButtons } from 'react-native-paper';

// Paper's chips are 32 px high and its segmented buttons 38. These are the same
// controls at our 44 px touch target (hitSlop is ignored on web).

export function Chip(props: ComponentProps<typeof PaperChip>) {
  return <PaperChip showSelectedOverlay {...props} textStyle={[{ marginVertical: 12 }, props.textStyle]} />;
}

type SingleSelect = Extract<ComponentProps<typeof PaperSegmentedButtons>, { multiSelect?: false }>;

export function SegmentedButtons(props: SingleSelect) {
  const buttons = props.buttons.map((b) => ({ ...b, labelStyle: [{ paddingVertical: 3 }, b.labelStyle] }));
  return <PaperSegmentedButtons {...props} buttons={buttons} />;
}
