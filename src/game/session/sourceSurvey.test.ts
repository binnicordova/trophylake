import { FOUND_US, isFoundUs, shouldShowSourceSurvey } from './sourceSurvey';

describe('source survey', () => {
  it('has spec §7 pick-list values only', () => {
    expect(FOUND_US).toEqual(['play_search', 'play_browse', 'tiktok', 'youtube', 'instagram', 'reddit', 'friend_link', 'friend_told_me', 'other']);
    expect(isFoundUs('reddit')).toBe(true);
    expect(isFoundUs('billboard')).toBe(false);
    expect(isFoundUs(3)).toBe(false);
  });

  it('shows once, after first_session_complete', () => {
    const trigger = 'first_session_complete';
    expect(shouldShowSourceSurvey({ trigger, completedAt: null, shownAt: null })).toBe(false);
    expect(shouldShowSourceSurvey({ trigger, completedAt: 5, shownAt: null })).toBe(true);
    expect(shouldShowSourceSurvey({ trigger, completedAt: 5, shownAt: 6 })).toBe(false);
  });

  it('never shows for an unknown trigger, e.g. "off"', () => {
    expect(shouldShowSourceSurvey({ trigger: 'off', completedAt: 5, shownAt: null })).toBe(false);
  });
});
