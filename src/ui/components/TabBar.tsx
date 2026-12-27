import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGameStore } from '../../state';
import { colors } from '../theme';

/** The bar's height above the gesture inset (design §4: 80 dp including a 16 dp inset). */
export const TAB_BAR_HEIGHT = 64;
/** The active tab's pill behind the icon (design §4). */
const PILL = '#FBD9B5';

export interface TabMeta {
  title: string;
  glyph: string;
  testID: string;
}

/** Whether the tab bar shows: not until the tutorial catch is kept, and never during a cast, bite, fight or result card. */
export const useTabBarVisible = () => useGameStore((s) => s.hydrated && s.catchesTotal > 0 && !s.fishingBusy);

/**
 * The tab bar (design §4: Lake · Today · Cabin · Shop · Season; tabs join as their screens land).
 * It floats over the screens, so hiding it never resizes the lake's GL canvas.
 */
export function TabBar({ state, emitter, navigateToTab, meta }: BottomTabBarProps & { meta: Readonly<Record<string, TabMeta>> }) {
  const insets = useSafeAreaInsets();
  const visible = useTabBarVisible();
  if (!visible) return null;
  return (
    <View style={[styles.bar, { height: TAB_BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {state.routes.map((route, i) => {
        const m = meta[route.name];
        if (!m) return null;
        const active = state.index === i;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!active && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable key={route.key} onPress={onPress} style={styles.tab} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={m.title} testID={m.testID}>
            <View style={[styles.pill, active && styles.pillActive]}>
              <Text style={styles.glyph}>{m.glyph}</Text>
            </View>
            <Text style={[styles.label, active && styles.labelActive]}>{m.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  pill: { width: 56, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pillActive: { backgroundColor: PILL },
  glyph: { fontSize: 18 },
  label: { marginTop: 2, fontSize: 12, fontWeight: '700', color: colors.inkMuted },
  labelActive: { color: colors.ink },
});
