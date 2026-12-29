import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getRepos } from '../../data';
import { shouldShowSourceSurvey, type FoundUs } from '../../game/session';
import { useGameStore } from '../../state';
import { colors } from '../theme';
import { logSurveyAnswered, logSurveyShown, SURVEY_COPY, SURVEY_OPTIONS } from './survey';

/** A beat after the lake goes quiet, so the sheet never lands on top of a tap meant for the lake. */
const SURVEY_DELAY_MS = 1200;

/** The sheet (design §4 screen 13): 9 rows of 48 dp, a tap submits, Skip (or Back) closes it. */
export function SourceSurveySheet({ visible, onAnswer, onSkip }: { visible: boolean; onAnswer(answer: FoundUs): void; onSkip(): void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onSkip} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]} testID="survey-sheet">
          <Text style={styles.title}>{SURVEY_COPY.title}</Text>
          <Text style={styles.body}>{SURVEY_COPY.body}</Text>
          <ScrollView style={styles.list} accessibilityRole="radiogroup">
            {SURVEY_OPTIONS.map((o) => (
              <Pressable key={o.value} onPress={() => onAnswer(o.value)} style={styles.row} accessibilityRole="radio" accessibilityState={{ selected: false }} testID={`survey-${o.value}`}>
                <View style={styles.radio} />
                <Text style={styles.rowText}>{o.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={onSkip} style={styles.skip} accessibilityRole="button" testID="survey-skip">
            <Text style={styles.skipText}>{SURVEY_COPY.skip}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Shows "Where did you find us?" once ever, on the lake, after `first_session_complete`
 * (`source_survey_trigger`), when no cast, fight or catch card is up. Logs `source_survey_shown`,
 * then `source_survey_answered` and the `found_us` user property on a tap. It subscribes to one
 * boolean, so the fishing loop never re-renders it.
 */
export function SourceSurveyGate() {
  const focused = useIsFocused();
  const trigger = getRepos().config.get('source_survey_trigger');
  const due = useGameStore(
    (s) =>
      s.hydrated &&
      !s.fishingBusy &&
      s.pendingCatch === null &&
      shouldShowSourceSurvey({ trigger, completedAt: s.firstSession.completedAt, shownAt: s.firstSession.surveyShownAt }),
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!due || !focused) return;
    const id = setTimeout(() => {
      if (!useGameStore.getState().markSourceSurveyShown(Date.now())) return;
      logSurveyShown(getRepos().analytics, trigger);
      setOpen(true);
    }, SURVEY_DELAY_MS);
    return () => clearTimeout(id);
  }, [due, focused, trigger]);

  const onAnswer = (answer: FoundUs) => {
    if (useGameStore.getState().answerSourceSurvey(answer)) logSurveyAnswered(getRepos().analytics, answer);
    setOpen(false);
  };
  return <SourceSurveySheet visible={open} onAnswer={onAnswer} onSkip={() => setOpen(false)} />;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(20, 48, 58, 0.45)' },
  sheet: { maxHeight: '88%', backgroundColor: colors.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 18 },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink },
  body: { marginTop: 4, fontSize: 15, lineHeight: 21, color: colors.inkMuted },
  list: { marginTop: 10 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.ink, marginRight: 12 },
  rowText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  skip: { marginTop: 6, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontSize: 16, fontWeight: '800', color: colors.inkMuted, textDecorationLine: 'underline' },
});
