import { it, expect } from 'vitest';
import { exampleRun } from '../logs/example';
import { analyzeTrainingRun } from '../training-analysis';
import { eventLog, filterEvents } from './events';
import { recordedInheritance } from './inheritance/activations';
import { careerSteps } from './turns';

function exampleEvents() {
  const run = exampleRun('gm');
  const steps = careerSteps(analyzeTrainingRun(run, null).turns);

  return eventLog(steps, {
    skillName: String,
    cardName: String,
    conditionName: String,
    inheritance: recordedInheritance(run.turn_log)
  });
}

it('keeps only one net change per turn and groups repeated activations', () => {
  const events = exampleEvents();
  const classic = events.find((turn) => turn.step.row.turn === 31);
  const sparks = classic?.details.filter((detail) => detail.kind === 'Inheritance');

  expect(events).toHaveLength(72);
  expect(sparks).toHaveLength(1);
  expect(sparks?.[0]?.text).toContain('2 ×');
});

it('filters by event while keeping the action and context of the turn', () => {
  const events = exampleEvents();
  const results = filterEvents(events, { type: 'Inheritance', query: ' t55 ', year: '' });

  expect(results.map((turn) => turn.step.row.turn)).toEqual([55]);
  expect(results[0]?.actionText).toBeTruthy();
  expect(filterEvents(events, { type: 'Inheritance', query: '', year: 'Junior' })).toHaveLength(0);
});

it('groups friendship offers by choice and keeps every support searchable', () => {
  const turns = analyzeTrainingRun(exampleRun('gm'), null).turns;
  const step = careerSteps(turns)[0];
  const [chosen, other] = step?.row.offeredFacilities ?? [];
  if (!step || !chosen || !other) throw new Error('Expected at least two training options');

  const rainbow = (cardId: number) => ({
    cardId,
    targetId: cardId,
    slotIdx: null,
    isRainbow: true,
    hasHint: false,
    bond: 90
  });
  step.row.offeredFacilities = [
    { ...chosen, isChosen: true, partners: [rainbow(1), rainbow(2)] },
    { ...other, isChosen: false, partners: [rainbow(3), rainbow(4)] }
  ];

  const events = eventLog([step], { skillName: String, cardName: String, conditionName: String });
  const result = filterEvents(events, { type: 'Friendship', query: 'offered 3', year: '' });

  expect(result).toHaveLength(1);
  expect(result[0]?.details).toContainEqual({
    kind: 'Friendship',
    text: 'Taken 1, 2 / Offered 3, 4'
  });
});
