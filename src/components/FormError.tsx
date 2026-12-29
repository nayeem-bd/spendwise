import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { HelperText } from 'react-native-paper';

/** A form's error message, read out by screen readers when it appears. */
export function FormError({ message }: { message: string | null | undefined }) {
  useEffect(() => {
    // iOS has no live regions; Android and web announce through accessibilityLiveRegion.
    if (message && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
  if (!message) return null;
  return (
    <HelperText type="error" accessibilityRole="alert" accessibilityLiveRegion="assertive">
      {message}
    </HelperText>
  );
}
