import { Link, useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SEASON_1 } from '../../config/season1';
import { getRepos } from '../../data';
import { debugBridge } from '../../debug';
import { frameStats, LakeCanvas, LakeScene, toScenePalette, type ScenePalette } from '../../scene';
import { useGameStore } from '../../state';
import { FpsHud } from '../components/FpsHud';
import { colors } from '../theme';

// Home: the low-poly lake (concern 6). The cast and reel controls are 2D UI over it (Build 2).
export function HomeScreen() {
  const coins = useGameStore((s) => s.coins);
  const insets = useSafeAreaInsets();
  const [palette, setPalette] = useState<ScenePalette>(() => toScenePalette(SEASON_1.palette));
  const showDebug = debugBridge.isEnabled();
  const focused = useIsFocused(); // the lake stops rendering while /debug (or any screen) is on top

  useEffect(() => {
    useGameStore.getState().setScreen('home');
    debugBridge.setFpsSource(() => frameStats.instFps);
    let live = true;
    getRepos()
      .season.current()
      .then((s) => {
        if (live && s.id !== SEASON_1.id) setPalette(toScenePalette(s.palette));
      })
      .catch((e: unknown) => getRepos().crash.recordError(e, { during: 'season_load' }));
    return () => {
      live = false;
    };
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: palette.sky }]}>
      <LakeCanvas
        background={palette.sky}
        focused={focused}
        remountFlag={() => getRepos().config.get('canvas_remount_on_resume')}
        onResume={({ remounted }) => {
          if (showDebug) console.log('TL_RESUME ' + JSON.stringify({ remounted, frames: frameStats.framesTotal }));
        }}
      >
        <LakeScene palette={palette} />
      </LakeCanvas>

      <View style={[styles.top, { paddingTop: insets.top + 12 }]} pointerEvents="box-none">
        <Text style={styles.title}>Trophy Lake</Text>
        <Text testID="home-coins" style={styles.coins}>
          {coins} coins
        </Text>
      </View>

      {showDebug && (
        <View style={[styles.debugWrap, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
          <FpsHud />
          <Link href="/debug" style={[styles.debug, { color: palette.wood }]} testID="home-debug-link">
            Debug
          </Link>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  title: { fontSize: 30, fontWeight: '800', color: colors.ink },
  coins: { fontSize: 16, color: colors.ink, marginTop: 4 },
  debugWrap: { position: 'absolute', left: 12, right: 12, bottom: 0 },
  debug: { marginTop: 8, fontSize: 14, textDecorationLine: 'underline' },
});
