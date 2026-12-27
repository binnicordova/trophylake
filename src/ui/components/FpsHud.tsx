import { useEffect, useState } from 'react';
import { PixelRatio, StyleSheet, Text, View } from 'react-native';
import { frameStats, markPerf, MAX_DPR, recentFrameTimes, slowFrames, summarizeFrameTimes, type FpsSummary } from '../../scene';
import { colors } from '../theme';

const LOG_EVERY_MS = 10_000;

/**
 * Debug-only frame-rate readout (dev, or `debug_bridge_enabled`). It polls module-level stats
 * twice a second, so it never re-renders the Canvas. Every 10 s it logs a `TL_FPS` line with
 * the last 30 s of frames, which QA reads from Metro or logcat.
 */
export function FpsHud() {
  const [, setTick] = useState(0);
  const [summary, setSummary] = useState<FpsSummary | null>(null);

  useEffect(() => {
    const poll = setInterval(() => {
      setTick((t) => t + 1);
      // Every frame over the 30 fps floor, with its marks (debug): QA reads these from logcat.
      if (slowFrames.length) console.log('TL_SLOW ' + JSON.stringify(slowFrames.splice(0)));
    }, 500);
    const log = setInterval(() => {
      const t0 = performance.now();
      const s = summarizeFrameTimes(recentFrameTimes());
      const t1 = performance.now();
      setSummary(s);
      console.log(
        'TL_FPS ' +
          JSON.stringify({
            ...s,
            calls: frameStats.calls,
            tris: frameStats.triangles,
            buffer: `${frameStats.bufferW}x${frameStats.bufferH}`,
            nativeDpr: PixelRatio.get(),
          }),
      );
      markPerf(`fpshud:sum${Math.round(t1 - t0)}ms:log${Math.round(performance.now() - t1)}ms`);
    }, LOG_EVERY_MS);
    return () => {
      clearInterval(poll);
      clearInterval(log);
    };
  }, []);

  return (
    <View style={styles.hud} pointerEvents="none" testID="fps-hud">
      <Text style={styles.big}>{frameStats.instFps.toFixed(0)} fps</Text>
      <Text style={styles.line}>
        calls {frameStats.calls} · tris {frameStats.triangles} · buffer {frameStats.bufferW}×{frameStats.bufferH}
      </Text>
      <Text style={styles.line}>
        dpr cap {MAX_DPR} (native {PixelRatio.get()}) · frames {frameStats.framesTotal}
      </Text>
      {summary && summary.frames > 0 && (
        <Text style={styles.line}>
          last {summary.seconds}s: avg {summary.avgFps} · 1% low {summary.low1Fps} · min {summary.minFps}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hud: { backgroundColor: '#ffffffb3', borderRadius: 10, padding: 8 },
  big: { fontSize: 22, fontWeight: '800', color: colors.ink },
  line: { fontSize: 11, color: colors.ink },
});
