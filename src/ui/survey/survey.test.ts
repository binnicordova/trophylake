import { BufferedAnalyticsRepo } from '../../data/adapters/shared/BufferedAnalyticsRepo';
import { REMOTE_DEFAULTS } from '../../config/remoteDefaults';
import { FOUND_US } from '../../game/session';
import { logSurveyAnswered, logSurveyShown, SURVEY_COPY, SURVEY_OPTIONS } from './survey';

describe('source survey copy and analytics', () => {
  it('maps the 9 design labels 1:1 to the spec §7 found_us values', () => {
    expect(SURVEY_OPTIONS.map((o) => o.value)).toEqual([...FOUND_US]);
    expect(SURVEY_OPTIONS.find((o) => o.value === 'friend_link')?.label).toBe("A friend's link");
    expect(SURVEY_COPY.title).toBe('Where did you find us?');
  });

  it('logs source_survey_shown, then source_survey_answered with found_us', () => {
    const analytics = new BufferedAnalyticsRepo();
    const setProp = jest.spyOn(analytics, 'setUserProperty');
    logSurveyShown(analytics, REMOTE_DEFAULTS.source_survey_trigger);
    logSurveyAnswered(analytics, 'reddit');
    const events = [...analytics.recent()]
      .reverse()
      .filter((e) => !e.name.startsWith('user_property:'))
      .map((e) => [e.name, e.params]);
    expect(events).toEqual([
      ['source_survey_shown', { trigger: 'first_session_complete' }],
      ['source_survey_answered', { answer: 'reddit' }],
    ]);
    expect(setProp).toHaveBeenCalledWith('found_us', 'reddit');
  });
});
