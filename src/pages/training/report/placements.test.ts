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

it('tracks net changes only for the chosen support and skips unmeasured turns', () => {
  const turns = [1, 2, 3, 4].map((turn, index) => ({
    turn,
    action: 'speed',
    stats: [
      [100, 100, 100, 100, 100],
      [120, 100, 100, 100, 100],
      [165, 100, 100, 100, 100],
      [168, 100, 100, 100, 100]
    ][index],
    skill_points: [90, 100, 112, 112][index],
    facilities: [
      { facility: 0, partners: [{ chara_id: 1, bond: 65 }] },
      { facility: 1, partners: [{ chara_id: 2, bond: 65 }] }
    ]
  }));
  const report = analyzeTrainingRun(
    { ...exampleRun('a'), deck: [30028, 30010], turn_log: { turns } },
    null
  );
  const { cards } = supportPlacements(careerSteps(report.turns), [30028, 30010]);

  expect(cards[0]).toMatchObject({ best: { turn: 2, stats: 45 }, net: 68, netSp: 22, hints: null });
  expect(cards[1]).toMatchObject({ best: null, net: null, netSp: null });
});
