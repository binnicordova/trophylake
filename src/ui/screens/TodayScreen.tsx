import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { SEASON_1 } from '../../config/season1';
import { getRepos } from '../../data';
import { toScenePalette } from '../../scene/palette';
import { attemptsOn, useGameStore } from '../../state';
import { TAB_BAR_HEIGHT } from '../components/TabBar';
import { colors } from '../theme';
import { dailyLine } from '../today/dailyLine';
import { lakeFor, TODAY_COPY, todayView, type AttemptTile } from '../today/todayModel';
import { useDayKey, useNow } from '../today/useToday';

/** The reset countdown ("New lake in 6h 42m") refreshes this often while the screen is up. */
const COUNTDOWN_MS = 30_000;
const TROPHY_YELLOW = '#FFE08A';
const SCENE_PALETTE = toScenePalette(SEASON_1.palette);

// Today's Lake (design §4 screen 07): the day's lake for everyone, the spoiler-free trophy card, the
// 5 attempt tiles and the next-attempt CTA, which sends the player to the lake with casts counting
// as attempts. Works offline: everything here is seeded from the date and the local save.
export function TodayScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const day = useDayKey();
  const now = useNow(COUNTDOWN_MS, focused);
  const lake = lakeFor(day);
  const todaysLake = useGameStore((s) => s.todaysLake);
  const attempts = useMemo(() => attemptsOn({ todaysLake }, day).attempts, [todaysLake, day]);
  const view = useMemo(() => todayView(lake, attempts, now), [lake, attempts, now]);
  const line = useMemo(() => dailyLine(lake, attempts), [lake, attempts]);
  const [copied, setCopied] = useState(false);

  // Spec §7: share_started / share_completed with surface `daily_lake_line`, for the sheet and for Copy.
  const shareLine = useCallback(
    async (method: 'sheet' | 'copy') => {
      if (!line) return;
      const { analytics, share, crash } = getRepos();
      const params = { surface: 'daily_lake_line', method, attempts: attempts.length };
      analytics.logEvent('share_started', params);
      try {
        const done = method === 'copy' ? await share.copyText(line, 'daily_lake_line') : (await share.shareText(line, 'daily_lake_line')).completed;
        if (done) analytics.logEvent('share_completed', params);
        if (done && method === 'copy') setCopied(true);
      } catch (e) {
        crash.recordError(e, { during: `daily_line_${method}` });
      }
    },
    [line, attempts.length],
  );

  useEffect(() => {
    if (focused) useGameStore.getState().setScreen('today');
  }, [focused]);

  const fish = () => {
    useGameStore.getState().setLakeMode('daily');
    router.navigate('/');
  };

  // Season 1 colours until the season PR routes the current season's palette here.
  const { sky, waterShallow: water } = SCENE_PALETTE;

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 }} testID="today-screen">
      <View style={[styles.header, { backgroundColor: sky, paddingTop: insets.top + 20 }]}>
        <Text style={styles.title} testID="today-title">
          {view.title}
        </Text>
        <Text style={styles.subtitle}>
          {view.date} · {view.weather}
        </Text>
        <Text style={styles.sameLake}>{TODAY_COPY.sameLake}</Text>
        <View style={[styles.waterBand, { backgroundColor: water }]} />
      </View>

      <View style={styles.body}>
        <Text style={styles.rules}>{TODAY_COPY.rules(view.total)}</Text>

        <View style={styles.trophyCard} testID="today-trophy">
          <Svg width={96} height={48} viewBox="0 0 120 60" accessibilityLabel="Trophy fish silhouette">
            <Path d="M8 30 C 26 6, 78 4, 98 30 C 78 56, 26 54, 8 30 Z M98 30 L118 12 L112 30 L118 48 Z" fill={colors.night} opacity={view.trophyLanded ? 1 : 0.8} />
          </Svg>
          <View style={styles.trophyText}>
            <Text style={styles.caps}>{TODAY_COPY.trophyTitle}</Text>
            <Text style={styles.trophySpecies}>{view.trophySpecies}</Text>
            <Text style={styles.small}>{view.trophyLanded ? `🏆 ${TODAY_COPY.trophyLanded}` : TODAY_COPY.trophyHint}</Text>
          </View>
        </View>

        <View style={styles.tiles} accessibilityLabel="Attempts">
          {view.tiles.map((t) => (
            <Tile key={t.n} tile={t} />
          ))}
        </View>

        {view.best && (
          <View style={styles.best} testID="today-best">
            <Text style={styles.bestText}>{view.best.text}</Text>
            {view.best.percentile && <Text style={styles.small}>{view.best.percentile}</Text>}
          </View>
        )}

        {line && (
          <View style={styles.lineBox} testID="today-line">
            <Text style={styles.lineText} selectable>
              {line}
            </Text>
            <View style={styles.lineButtons}>
              <Pressable style={[styles.lineButton, styles.shareButton]} onPress={() => void shareLine('sheet')} accessibilityRole="button" testID="today-line-share">
                <Text style={styles.shareText}>Share</Text>
              </Pressable>
              <Pressable style={[styles.lineButton, styles.copyButton]} onPress={() => void shareLine('copy')} accessibilityRole="button" testID="today-line-copy">
                <Text style={styles.copyText}>{copied ? 'Copied ✓' : 'Copy'}</Text>
              </Pressable>
            </View>
          </View>
        )}

        {view.cta ? (
          <Pressable style={styles.cta} onPress={fish} accessibilityRole="button" testID="today-cta">
            <Text style={styles.ctaText}>{view.cta}</Text>
          </Pressable>
        ) : (
          <Text style={styles.done} testID="today-done">
            {view.doneLine}
          </Text>
        )}
        <Text style={styles.reset} testID="today-reset">
          {view.resetLine}
        </Text>
        <Text style={styles.offline}>{TODAY_COPY.offline}</Text>
      </View>
    </ScrollView>
  );
}

function Tile({ tile }: { tile: AttemptTile }) {
  const style = [
    styles.tile,
    tile.kind === 'trophy' && styles.tileTrophy,
    tile.kind === 'next' && styles.tileNext,
    tile.kind === 'open' && styles.tileOpen,
    (tile.kind === 'miss' || tile.kind === 'catch') && styles.tileUsed,
  ];
  return (
    <View style={style} testID={`today-tile-${tile.n}`} accessibilityLabel={`Attempt ${tile.n}: ${tile.label}${tile.detail ? `, ${tile.detail}` : ''}`}>
      <Text style={styles.tileN}>{tile.n}</Text>
      <Text style={styles.tileEmoji}>{tile.emoji || ' '}</Text>
      <Text style={styles.tileLabel} numberOfLines={1}>
        {tile.label}
      </Text>
      <Text style={styles.tileDetail} numberOfLines={1}>
        {tile.detail ?? ' '}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  header: { paddingHorizontal: 16, paddingBottom: 36, overflow: 'hidden' },
  title: { fontSize: 28, lineHeight: 32, fontWeight: '800', color: colors.ink },
  subtitle: { marginTop: 4, fontSize: 16, fontWeight: '700', color: colors.ink },
  sameLake: { marginTop: 8, fontSize: 14, fontWeight: '700', color: colors.ink },
  waterBand: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 20 },
  body: { paddingHorizontal: 16, paddingTop: 16 },
  rules: { fontSize: 16, lineHeight: 22, color: colors.ink },
  trophyCard: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.paperSunk,
    borderWidth: 1,
    borderColor: colors.line,
  },
  trophyText: { flex: 1, marginLeft: 12 },
  caps: { fontSize: 12, lineHeight: 16, letterSpacing: 0.4, fontWeight: '800', color: colors.inkMuted, textTransform: 'uppercase' },
  trophySpecies: { fontSize: 22, lineHeight: 26, fontWeight: '800', color: colors.ink },
  small: { fontSize: 14, lineHeight: 19, color: colors.inkMuted },
  tiles: { marginTop: 16, flexDirection: 'row', justifyContent: 'space-between' },
  tile: {
    width: '18.5%',
    minHeight: 92,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    paddingVertical: 6,
  },
  tileUsed: { backgroundColor: colors.paperSunk },
  tileTrophy: { backgroundColor: TROPHY_YELLOW, borderColor: colors.ink, borderWidth: 3 },
  tileNext: { borderColor: colors.ember, borderWidth: 3 },
  tileOpen: { borderStyle: 'dashed' },
  tileN: { fontSize: 12, fontWeight: '800', color: colors.inkMuted },
  tileEmoji: { fontSize: 22, lineHeight: 28 },
  tileLabel: { fontSize: 12, fontWeight: '800', color: colors.ink },
  tileDetail: { fontSize: 12, color: colors.ink },
  best: { marginTop: 16 },
  bestText: { fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.ink },
  lineBox: { marginTop: 16, padding: 12, borderRadius: 16, backgroundColor: colors.paperSunk, borderWidth: 1, borderColor: colors.line },
  lineText: { fontSize: 14, lineHeight: 20, color: colors.ink },
  lineButtons: { marginTop: 10, flexDirection: 'row', gap: 10 },
  lineButton: { flex: 1, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  shareButton: { backgroundColor: colors.lake },
  shareText: { fontSize: 16, fontWeight: '800', color: colors.paper },
  copyButton: { backgroundColor: colors.paper, borderWidth: 2, borderColor: colors.lake },
  copyText: { fontSize: 16, fontWeight: '800', color: colors.lake },
  cta: { marginTop: 20, height: 56, borderRadius: 28, backgroundColor: colors.ember, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 19, fontWeight: '800', color: colors.ink },
  done: { marginTop: 20, fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  reset: { marginTop: 10, fontSize: 14, color: colors.inkMuted, textAlign: 'center' },
  offline: { marginTop: 16, fontSize: 12, color: colors.inkMuted, textAlign: 'center' },
});
