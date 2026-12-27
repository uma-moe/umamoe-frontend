import { expect, it } from 'vitest';
import { hasUnverifiedRun, verificationText } from './verified-runs';

it('says what the checks showed', () => {
  expect(verificationText({ verification: 'verified' })).toBe('Verified');
  expect(verificationText({ verification: 'unchecked' })).toBe('No complete log to verify');
  expect(verificationText({ verification: 'unverified' })).toBe('Unverified');
});

it('says until when an unverified run is kept', () => {
  expect(verificationText({ verification: 'unverified', kept_until: '2027-02-14T12:00:00Z' })).toBe(
    'Unverified, kept until February 14, 2027'
  );
});

it('says nothing about runs from before the check', () => {
  expect(verificationText({})).toBeNull();
  expect(hasUnverifiedRun([{}, { verification: 'unchecked' }, { verification: 'verified' }])).toBe(
    false
  );
});

it('notices an unverified run', () => {
  expect(hasUnverifiedRun([{ verification: 'verified' }, { verification: 'unverified' }])).toBe(
    true
  );
});
