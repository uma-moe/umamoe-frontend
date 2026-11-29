import { describe, expect, it } from 'vitest';
import { normalizeSkill } from '@/lib/game-data/skills/skills';
import {
  isOptimizeModel,
  type OptimizeEvaluation,
  type OptimizeFinalist,
  type OptimizeModel,
  type OptimizeResult,
  type V5PurchaseValue
} from '../../../simulator-repository';
import { offerPurchases } from '../../../setup/build/skill-offers';
import { bestSummary } from '../../../setup/build/build-run';
import {
  fireText,
  leftoverSp,
  theorizedResult,
  tiedText,
  tiedWithPick,
  valueText,
  v5Tally,
  winsGapText,
  worthState
} from './build-result';

const catalog = new Map(
  [
    { skill_id: 200352, name: 'Corner Recovery ○', rarity: 1, base_cost: 170 },
    { skill_id: 200351, name: 'Swinging Maestro', rarity: 2, base_cost: 170 },
    { skill_id: 201601, name: 'Groundwork', rarity: 1, base_cost: 160 },
    { skill_id: 200432, name: 'Focus', rarity: 1, base_cost: 140 }
  ].map((s) => [s.skill_id, normalizeSkill(s)])
);
const { priced: offers } = offerPurchases(
  [200352, 200351, 201601, 200432].map((skillId) => ({ skillId, hint: 0 })),
  [],
  catalog
);
const estimate = (mean: number, samples = 2) => ({ mean, samples, standard_error: 0.1 });
function evaluation(): OptimizeEvaluation {
  return {
    fitness: estimate(3),
    scenarios: [
      {
        name: 'A',
        fitness: estimate(3),
        win_rate: estimate(0.2),
        team_win_rate: estimate(0.2),
        finish_time_seconds: estimate(72),
        skill_activations: estimate(4)
      },
      {
        name: 'B',
        fitness: estimate(3, 6),
        win_rate: estimate(0.8, 6),
        team_win_rate: estimate(0.8, 6),
        finish_time_seconds: estimate(68, 6),
        skill_activations: estimate(4, 6)
      }
    ]
  };
}
const finalist = (purchases: number[]): OptimizeFinalist => ({
  build: { purchases, stats: [] },
  sp_cost: 400,
  search: evaluation(),
  validation: evaluation()
});
const skill = (purchase: number, score: number): V5PurchaseValue => ({
  purchase,
  held: true,
  score,
  source: 'ranker',
  win: 0.02,
  fire: { races: 64, rate: 0.75, mean_m: 600 }
});
function result(): OptimizeResult {
  const baseline = evaluation();
  for (const s of baseline.scenarios)
    s.finish_time_seconds = estimate(80, s.finish_time_seconds.samples);
  const model: OptimizeModel = {
    model: 'v5',
    races: 8000,
    budget: 14616,
    lobbies: 2048,
    rooms: 100,
    build: {
      model: 'v5b-wide.v5',
      model_sha256: 'model-hash',
      ranker_sha256: 'ranker-hash',
      course_prior: true,
      seconds: 5,
      explanation: {
        phase_bounds: [0, 200, 800, 1000, 1200],
        runner_up: {
          purchases: [0, 1, 2],
          timing_races: 64,
          skills: [{ ...skill(1, 3), measured: { gain: 3.2, standard_error: 0.4 } }, skill(2, 1)]
        },
        optimized: {
          purchases: [0, 2, 3],
          timing_races: 64,
          skills: [skill(0, 0.4), skill(2, 2), skill(3, 1), { ...skill(1, -0.1), held: false }]
        }
      }
    }
  };
  return {
    schema_version: 11,
    mode: 'cm',
    objective: 'field_place',
    model,
    runs_per_variation_per_scenario: 0,
    validation_runs_per_finalist_per_scenario: 128,
    report: {
      schema_version: 5,
      backend: 'v5',
      candidates_evaluated: 2,
      fully_evaluated_candidates: 2,
      simulations: 384,
      exhaustive: false,
      search_seeds: [],
      validation_seeds: [1, 2],
      baseline,
      // Deliberately reverse the explanation's order and each purchase order.
      finalists: [finalist([2, 1, 0]), finalist([3, 0, 2])]
    }
  };
}

describe('V5 in the existing optimizer', () => {
  it('keeps negative contributions distinct even when every score is a loss', () => {
    const response = result();
    const explanation = response.model!.build!.explanation;
    for (const report of [explanation.runner_up!, explanation.optimized]) {
      for (const part of report.skills) part.score = -Math.abs(part.score);
    }

    explanation.runner_up!.skills[0]!.score = -12;
    const view = theorizedResult({ result: response, offers })!;

    expect(view.scale).toBe(12);
  });

  it('matches reports by purchases, preserves server order and displays actual validation units', () => {
    const response = result();
    const view = theorizedResult({ result: response, offers })!;
    expect(view.skillUnit).toBe('score');
    expect(view.theory).toBeUndefined();
    expect(view.builds.map((b) => b.finalist)).toEqual(response.report.finalists);
    expect(view.builds[0]!.cells.map((c) => [c.skill.offer.skill.name, c.value])).toEqual([
      ['Swinging Maestro', 3],
      ['Groundwork', 1]
    ]);
    expect(view.builds[0]!.cells[0]!.measurement).toEqual({ gain: 3.2, standard_error: 0.4 });
    expect(view.builds[0]!.winRate).toBeCloseTo(0.65);
    expect(view.builds[0]!.value).toBe(11);
    expect(view.builds[0]!.unit).toBe('seconds');
    expect(bestSummary(view.builds[0]!)).toBe('2 skills for 400 SP');
    expect(valueText(3, 'score')).toBe('+3.00 score');
    expect(v5Tally(response, response.model!)).toContain(
      '8,000 search races + 384 validation races = 8,384 races total'
    );
  });

  it('adds every rank a merged chain holds, as its SP does', () => {
    const response = result();
    response.model!.build!.explanation.runner_up!.skills.push(skill(0, 0.5));
    const view = theorizedResult({ result: response, offers })!;
    const chain = view.builds[0]!.cells.find(
      (cell) => cell.skill.offer.skill.name === 'Swinging Maestro'
    )!;
    expect(chain.skill.via.map((offer) => offer.skill.name)).toEqual(['Corner Recovery ○']);
    expect(chain.skill.cost).toBe(340);
    expect(chain.value).toBeCloseTo(3.5);
  });

  it('keeps absent scores and paired evidence unknown instead of claiming zero benefit', () => {
    const response = result();
    response.model!.build!.explanation.runner_up!.skills.pop();
    const view = theorizedResult({ result: response, offers })!;
    const missing = view.builds[0]!.cells.find((c) => c.skill.offer.skillId === 201601)!;
    expect(missing.value).toBeUndefined();
    expect(missing.measurement).toBeUndefined();
    expect(valueText(missing.value, 'score')).toBe('—');
    expect(fireText({ fire: missing.fire, phaseBounds: view.phaseBounds, countGated: false })).toBe(
      'No activation timing recorded'
    );
    const left = leftoverSp({
      pick: finalist([]),
      budget: 1000,
      offers,
      inert: new Set(),
      skills: [],
      skillUnit: 'score'
    })!;
    expect(left.useless).toEqual([]);
    expect(left.unexplained).toBe(true);
    expect(worthState(0.01, 'score')).toBe('helps');
  });

  it('rejects missing, malformed or mismatched V5 explanation data', () => {
    const response = result();
    const model = response.model!;
    expect(isOptimizeModel(model)).toBe(true);
    model.build!.explanation.runner_up!.skills[0]!.measured!.standard_error = -1;
    expect(isOptimizeModel(model)).toBe(false);
    expect(theorizedResult({ result: response, offers })).toBeUndefined();
    const mismatch = result();
    mismatch.model!.build!.explanation.runner_up!.purchases = [999];
    expect(theorizedResult({ result: mismatch, offers })).toBeUndefined();
    const unexplained = result();
    delete (unexplained.model!.build as Partial<NonNullable<OptimizeModel['build']>>).explanation;
    expect(isOptimizeModel(unexplained.model)).toBe(false);
  });

  it('reads a reply whose V5 had no runner-up', () => {
    const response = result();
    delete response.model!.build!.explanation.runner_up;
    response.report.finalists = [response.report.finalists[1]!];
    expect(theorizedResult({ result: response, offers })!.builds).toHaveLength(1);
  });

  it('reads a runner-up the check races cannot tell from the pick as tied with it', () => {
    const response = result();
    response.report.finalists[1]!.win_rate_vs_pick = {
      samples: 128,
      mean: 0.054,
      standard_error: 0.032
    };

    const [pick, runnerUp] = theorizedResult({ result: response, offers })!.builds;
    const gap = runnerUp!.pickGap!;

    expect(pick!.pickGap).toBeUndefined();
    expect(gap.races).toBe(128);
    expect(tiedWithPick(gap)).toBe(true);
    expect(tiedText(gap)).toBe('7 more wins in 128 test races, too few to tell them apart');
  });

  it('says a gap to the pick that the check races resolve in wins', () => {
    const behind = { ahead: -0.117, chance: 0.063, races: 128 };

    expect(tiedWithPick(behind)).toBe(false);
    expect(winsGapText(behind)).toBe('15 fewer wins in 128 test races');
  });

  it('reads one win and no difference in plain words', () => {
    expect(winsGapText({ ahead: 1 / 128, chance: 0.03, races: 128 })).toBe(
      '1 more win in 128 test races'
    );
    expect(tiedText({ ahead: 0, chance: 0, races: 128 })).toBe('as many wins in 128 test races');
  });

  it('leaves out a later build V5 did not explain', () => {
    const response = result();
    response.report.finalists.reverse();
    response.model!.build!.explanation.runner_up!.purchases = [999];
    const view = theorizedResult({ result: response, offers })!;
    expect(view.builds.map((b) => b.finalist)).toEqual([response.report.finalists[0]]);
  });
});
