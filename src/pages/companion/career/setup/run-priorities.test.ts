import { beforeEach, describe, expect, it } from 'vitest';
import { availableRunName, changeRunPriorities, type RunPriorities } from './run-priorities';
import {
  createEmptyUmaRecord,
  createEmptySkillListData,
  loadSkillListLibrary
} from './setup-library';
import { suggestWhiteSparks } from './skill-sparks';

describe('run priorities', () => {
  const ace: RunPriorities = { runGoal: 'run', style: null, skills: null };

  beforeEach(() => {
    localStorage.clear();
  });

  it('names a new build for its trainee and skips existing career names', () => {
    const plan = { ...ace, style: 'nige' as const, cardId: 100101 };
    const careers = ['Special Week / Front ace', 'Special Week / Front ace (2)'].map((name) =>
      createEmptyUmaRecord('global', { name })
    );

    const name = availableRunName(plan, careers, () => 'Special Week');

    expect(name).toBe('Special Week / Front ace (3)');
  });

  it('switches the suggested skill list with the goal and style', () => {
    const lists = loadSkillListLibrary();
    const pace = changeRunPriorities(ace, { style: 'senko' }, lists);
    const loop = changeRunPriorities(pace, { runGoal: 'loop' }, lists);
    const front = changeRunPriorities(loop, { style: 'nige' }, lists);

    expect(pace.skills).toEqual({ mode: 'linked', refId: 'ladder-pace-9' });
    expect(loop.skills).toEqual({ mode: 'linked', refId: 'loop-pace' });
    expect(front.skills).toEqual({ mode: 'linked', refId: 'loop-front' });
    expect(changeRunPriorities(front, { style: null }, lists).skills).toBeNull();
  });

  it('leaves a manually selected list or custom skills intact', () => {
    const lists = loadSkillListLibrary();
    const custom: RunPriorities = {
      ...ace,
      skills: {
        mode: 'override',
        label: 'My skills',
        data: { ...createEmptySkillListData(), core: [10] }
      }
    };
    const manual: RunPriorities = { ...ace, skills: { mode: 'linked', refId: 'my-list' } };

    const afterStyleChange = changeRunPriorities(custom, { style: 'senko' }, lists);
    const afterGoalChange = changeRunPriorities(manual, { runGoal: 'loop' }, lists);

    expect(afterStyleChange.skills).toBe(custom.skills);
    expect(afterGoalChange.skills).toBe(manual.skills);
  });

  it('keeps a customized built-in list when picking a different style', () => {
    const lists = loadSkillListLibrary().map((item) => ({
      ...item,
      customized: item.id === 'loop-pace'
    }));
    const pace: RunPriorities = {
      runGoal: 'loop',
      style: 'senko',
      skills: { mode: 'linked', refId: 'loop-pace' }
    };

    const next = changeRunPriorities(pace, { style: 'sashi' }, lists);

    expect(next.skills).toBe(pace.skills);
  });

  it('only offers matching white sparks once, excluding targets already selected', () => {
    const skills = new Map([
      [1, { name: 'Corner Recovery' }],
      [2, { name: 'Focus' }],
      [3, { name: 'Speed' }]
    ]);
    const factors = [
      { id: '20', text: 'corner recovery', type: 3 },
      { id: '21', text: 'Focus', type: 3 },
      { id: '22', text: 'Speed', type: 1 },
      { id: '23', text: 'Speed', type: 2 },
      { id: '24', text: 'Speed', type: 4 }
    ];

    const sparks = suggestWhiteSparks({
      skills,
      factors,
      skillIds: [1, 1, 2, 3, 4],
      selected: [21]
    });

    expect(sparks).toEqual([{ id: 20, name: 'Corner Recovery' }]);
  });
});
