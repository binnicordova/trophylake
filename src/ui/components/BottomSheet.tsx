import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';

/**
 * The app's bottom sheet (design §4 screens 11 and 13): a paper sheet with 24 px top corners that
 * slides up over the night scrim and keeps clear of the gesture bar. Android Back always calls
 * `onClose`; a tap on the scrim does too when `closeOnBackdrop` is set. `style` adjusts the sheet
 * itself (top padding, max height).
 */
export function BottomSheet({
  visible,
  onClose,
  closeOnBackdrop = false,
  grabber = false,
  style,
  testID,
  children,
}: {
  visible: boolean;
  onClose(): void;
  closeOnBackdrop?: boolean;
  grabber?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        {closeOnBackdrop && <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />}
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }, style]} testID={testID}>
          {grabber && <View style={styles.grabber} />}
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: { backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 18 },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 14 },
});
