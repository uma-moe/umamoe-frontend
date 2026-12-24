import { expect, it } from 'vitest';
import { trainerDisplayName, verifiedTrainerOptions } from './trainer-name';

it('keeps names, including numeric usernames unrelated to the account', () => {
  expect(trainerDisplayName('  Akira  ', '101')).toBe('Akira');
  expect(trainerDisplayName('42', '101')).toBe('42');
  expect(trainerDisplayName('Trainer 32', '101')).toBe('Trainer 32');
});

it.each(['101', 'Trainer 101', 'Trainer #4a91f2', 'Trainer', ' ', null, undefined])(
  'uses a neutral fallback for a missing or generated username (%s)',
  (name) => {
    expect(trainerDisplayName(name, '101')).toBe('Unknown');
    expect(trainerDisplayName(name, '101', 'Team 2')).toBe('Team 2');
  }
);

it('does not echo a formatted ID in the absence of an account link', () => {
  expect(trainerDisplayName('123 456 789 012', undefined)).toBe('Unknown');
});

it('keeps verified accounts distinct without using IDs as labels', () => {
  const account = { verification_status: 'verified', verified_at: null } as const;

  const options = verifiedTrainerOptions([
    { ...account, id: 1, account_id: '101', trainer_name: 'Akira' },
    { ...account, id: 2, account_id: '102', verification_status: 'pending' },
    { ...account, id: 3, account_id: '103' },
    { ...account, id: 4, account_id: '104', trainer_name: '104' },
    { ...account, id: 5, account_id: '105', trainer_name: 'Akira' }
  ]);

  expect(options).toEqual([
    { value: '101', label: 'Akira' },
    { value: '103', label: 'You' },
    { value: '104', label: 'You (2)' },
    { value: '105', label: 'Akira (2)' }
  ]);
});
