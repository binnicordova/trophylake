// "Where did you find us?" copy and analytics (spec §7, design §4 screen 13 and §8 copy).
import type { AnalyticsRepo } from '../../data/AnalyticsRepo';
import type { FoundUs } from '../../game/session';

export const SURVEY_COPY = {
  title: 'Where did you find us?',
  body: 'One tap helps our small team a lot. Totally optional.',
  skip: 'Skip',
} as const;

/** The 9 rows, mapped 1:1 to the `found_us` values (design §4 screen 13). */
export const SURVEY_OPTIONS: readonly { value: FoundUs; label: string }[] = [
  { value: 'play_search', label: 'Searching Google Play' },
  { value: 'play_browse', label: 'Browsing Google Play' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'reddit', label: 'Reddit' },
  { value: 'friend_link', label: "A friend's link" },
  { value: 'friend_told_me', label: 'A friend told me' },
  { value: 'other', label: 'Somewhere else' },
];

type Analytics = Pick<AnalyticsRepo, 'logEvent' | 'setUserProperty'>;

export function logSurveyShown(analytics: Analytics, trigger: string): void {
  analytics.logEvent('source_survey_shown', { trigger });
}

/** A tap on a row: `source_survey_answered` and the `found_us` user property. Skip logs nothing. */
export function logSurveyAnswered(analytics: Analytics, answer: FoundUs): void {
  analytics.setUserProperty('found_us', answer);
  analytics.logEvent('source_survey_answered', { answer });
}
