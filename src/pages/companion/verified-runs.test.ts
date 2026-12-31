import { expect, it } from 'vitest';
import { hasRunOfOldVersion, raceVerificationText, runVerificationText } from './verified-runs';

it('gives one result and says why a run is not verified', () => {
  expect(runVerificationText({ verification: 'verified' })).toBe('Verified');
  expect(
    runVerificationText({ verification: 'unverified', verification_reason: 'started_late' })
  ).toBe('Not verified: Umapyon was started during the career');
  expect(
    runVerificationText({ verification: 'unverified', verification_reason: 'official_differs' })
  ).toBe('Not verified: the Uma has other values on the official server');
  expect(
    runVerificationText({ verification: 'unverified', verification_reason: 'local_archive' })
  ).toBe('Not verified: uploaded from a local archive');
  expect(runVerificationText({ verification: 'unverified', verification_reason: 'new' })).toBe(
    'Not verified'
  );
});

it('says until when a run is kept', () => {
  expect(
    runVerificationText({
      verification: 'unverified',
      verification_reason: 'old_version',
      kept_until: '2027-02-14T12:00:00Z'
    })
  ).toBe('Not verified: uploaded by an old Umapyon version, kept until February 14, 2027');
});

it('says why a race is not verified', () => {
  expect(raceVerificationText({ verification: 'verified' })).toBe('Verified');
  expect(
    raceVerificationText({ verification: 'unverified', verification_reason: 'replay_pending' })
  ).toBe('Not verified: uma.moe still checks this race');
});

it('says nothing about data from before the check', () => {
  expect(runVerificationText({})).toBeNull();
  expect(raceVerificationText({})).toBeNull();
});

it('notices runs of an old version', () => {
  expect(hasRunOfOldVersion([{ verification: 'verified' }, {}])).toBe(false);
  expect(
    hasRunOfOldVersion([{ verification: 'unverified', verification_reason: 'old_version' }])
  ).toBe(true);
});
