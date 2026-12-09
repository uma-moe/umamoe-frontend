import { expect, it } from 'vitest';
import { sparkCandidateLocks, sparkLockGroups, sparkLocks } from './spark-context';

it('locks a spark to the one style or distance every alternative names', () => {
  expect(sparkLocks('running_style==1&phase==0')).toEqual([{ kind: 'style', value: 1 }]);
  expect(sparkLocks('distance_type==3&is_finalcorner==1')).toEqual([
    { kind: 'distance', value: 3 }
  ]);
  expect(sparkLocks('distance_type==3&running_style==2')).toEqual([
    { kind: 'style', value: 2 },
    { kind: 'distance', value: 3 }
  ]);
});

it('leaves a spark unlocked when one alternative names another value or no value', () => {
  expect(sparkLocks('distance_type==1&phase_random==1@distance_type==2&phase_random==1')).toEqual(
    []
  );
  expect(
    sparkLocks('distance_rate>=60&distance_type==3@distance_rate>=60&distance_type!=3')
  ).toEqual([]);
  expect(sparkLocks('corner_random==1@corner_random==2')).toEqual([]);
  expect(sparkLocks(undefined)).toEqual([]);
});

it('groups factor ids per option, ignoring sparks that name no skill', () => {
  const groups = sparkLockGroups([
    { id: 200530, conditions: ['running_style==1&phase==0'] },
    { id: 200600, conditions: ['distance_type==4&phase_laterhalf_random==0'] },
    { id: 200010, conditions: [] }
  ]);

  expect(groups.get('style-1')).toEqual([200530]);
  expect(groups.get('distance-4')).toEqual([200600]);
  expect(groups.get('style-2')).toEqual([]);
});

it('locks a candidate when every defined skill agrees and ignores missing conditions', () => {
  expect(sparkCandidateLocks(['', 'distance_type==4&phase==2'])).toEqual([
    { kind: 'distance', value: 4 }
  ]);
  expect(
    sparkCandidateLocks([
      'distance_type==2&all_corner_random==1',
      'distance_type==2&all_corner_random==1',
      undefined
    ])
  ).toEqual([{ kind: 'distance', value: 2 }]);
  expect(sparkCandidateLocks(['running_style==1&phase==0', 'phase==0'])).toEqual([]);
  expect(sparkCandidateLocks(['running_style==1&phase==0', 'running_style==2&phase==0'])).toEqual(
    []
  );
  expect(sparkCandidateLocks([])).toEqual([]);
});
