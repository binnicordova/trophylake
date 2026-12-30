import { Tabs } from 'expo-router/js-tabs';
import { TabBar, type TabMeta } from '../../ui/components/TabBar';

const TABS = {
  index: { title: 'Lake', glyph: '🎣', testID: 'tab-lake' },
  today: { title: 'Today', glyph: '📅', testID: 'tab-today' },
  shop: { title: 'Shop', glyph: '🧰', testID: 'tab-shop' },
} as const satisfies Record<string, TabMeta>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} meta={TABS} />}>
      <Tabs.Screen name="index" options={{ title: TABS.index.title }} />
      <Tabs.Screen name="today" options={{ title: TABS.today.title }} />
      <Tabs.Screen name="shop" options={{ title: TABS.shop.title }} />
    </Tabs>
  );
}
