import { it, expect } from 'vitest';
import { analyzeTrainingRun } from '../training-analysis';
import { exampleRun } from '../logs/example';
import { careerSteps } from './turns';
import { supportPlacements } from './placements';
it('compares shared training with the marginal placement counts within each year', () => {
  const turns = [[1, 2], [1], [2], [], [1, 2]].map((ids, index) => ({
    turn: index === 4 ? 25 : index + 1,
    action: 'speed',
    stats: [100, 100, 100, 100, 100],
    facilities: [{ facility: 0, partners: ids.map((chara_id) => ({ chara_id, bond: 85 })) }]
  }));
  const report = analyzeTrainingRun(
    { ...exampleRun('a'), deck: [30028, 30010], turn_log: { turns } },
    null
  );
  const summary = supportPlacements(careerSteps(report.turns), [30028, 30010]);
  expect(summary.pairs[0]).toMatchObject({ expected: 2, used: 2 });
  expect(summary.cards[0]?.offered).toBe(3);
  expect(summary.cards[0]?.positions[0]?.partner?.bond).toBe(85);
});
