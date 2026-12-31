import { readFileSync } from 'fs';
import { join } from 'path';
import { PRIVACY_POLICY_URL } from './links';

describe('settings links', () => {
  it('points at the published privacy policy the README and store listing use', () => {
    expect(PRIVACY_POLICY_URL).toMatch(/^https:\/\//);
    const readme = readFileSync(join(__dirname, '../../../README.md'), 'utf8');
    expect(readme).toContain(PRIVACY_POLICY_URL);
  });
});
