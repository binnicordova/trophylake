// The GL canvas and its render rules (spec §9, docs/architecture.md):
// - pause: frameloop="never" and no driver unless the app is active and the screen is focused;
// - a 60 fps cap: R3F's own loop stays off and CappedDriver advances it at most 60×/s;
// - a pixel-ratio cap of 2 (shrunken GL view, scaled back up);
// - `canvas_remount_on_resume` (ConfigRepo, off by default) rebuilds the canvas on resume.
import { Canvas, useThree } from '@react-three/fiber/native';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus, PixelRatio, StyleSheet, View } from 'react-native';
import { markPaused } from './frameStats';
import { canvasBox, canvasScale, capFrame, FPS_CAP, remountOnResume, shouldRender } from './renderPolicy';

/**
 * Advances R3F at most `fps` times per second while mounted (used with frameloop="never").
 * The cap maths runs in rAF milliseconds; `advance()` gets seconds, so `clock` and `delta` are in s.
 */
function CappedDriver({ fps }: { fps: number }) {
  const advance = useThree((s) => s.advance);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const frame = capFrame(t, last, fps);
      if (frame) {
        last = frame.lastMs;
        advance(frame.advanceS);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [advance, fps]);
  return null;
}

export interface LakeCanvasProps {
  children: ReactNode;
  /** Read on every resume, so a remote config change applies without a restart. */
  remountFlag: () => boolean;
  background: string;
  /** False while another screen covers this one (pass `useIsFocused()`), so nothing renders behind it. */
  focused?: boolean;
  onResume?: (info: { remounted: boolean }) => void;
}

function initialAppState(): AppStateStatus {
  return (AppState.currentState ?? 'active') as AppStateStatus;
}

export function LakeCanvas({ children, remountFlag, background, focused = true, onResume }: LakeCanvasProps) {
  const [appState, setAppState] = useState<AppStateStatus>(initialAppState);
  const [canvasKey, setCanvasKey] = useState(0);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const prev = useRef<AppStateStatus>(initialAppState());
  const flagRef = useRef(remountFlag);
  const onResumeRef = useRef(onResume);

  useEffect(() => {
    flagRef.current = remountFlag;
    onResumeRef.current = onResume;
  }, [remountFlag, onResume]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const before = prev.current;
      prev.current = next;
      setAppState(next);
      if (next === 'active' && before !== 'active') {
        const remounted = remountOnResume(before, next, flagRef.current());
        if (remounted) setCanvasKey((k) => k + 1);
        onResumeRef.current?.({ remounted });
      }
    });
    return () => sub.remove();
  }, []);

  const scale = canvasScale(PixelRatio.get());
  const box = canvasBox(stage.w, stage.h, scale);
  const running = shouldRender(appState, focused);

  // A pause (background or another screen on top) must not count as one long frame in the stats.
  useEffect(() => {
    if (!running) markPaused();
  }, [running]);

  return (
    <View
      style={[styles.stage, { backgroundColor: background }]}
      onLayout={(e) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      pointerEvents="none"
    >
      {box && (
        <View
          style={{
            position: 'absolute',
            width: box.width,
            height: box.height,
            left: box.left,
            top: box.top,
            transform: [{ scale: box.scale }],
          }}
        >
          <Canvas
            key={`${canvasKey}-${scale}`}
            frameloop="never"
            flat
            camera={{ fov: 42, near: 0.5, far: 120, position: [12, 10, 12] }}
          >
            {children}
            {running && <CappedDriver fps={FPS_CAP} />}
          </Canvas>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
});
