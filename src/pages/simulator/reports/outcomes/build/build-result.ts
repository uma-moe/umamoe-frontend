import {
  isOptimizeTheory,
  isOptimizeModel,
  type OptimizeModel,
  type OptimizeEvaluation,
  type OptimizeEstimate,
  type V5PurchaseValue,
  type OptimizeFinalist,
  type OptimizeResult,
  type OptimizeTheory,
  type RacedWins,
  type TheoryFire,
  type TheoryOffer
} from '../../../simulator-repository';
import type { PricedOffer } from '../../../setup/build/skill-offers';

/** The first optimizer that theorizes builds: worth in lengths from where skills fire and how they combine. */
export const THEORY_SCHEMA = 8;
/** A length (bashin) is 2.5 m. */
export const LENGTH_M = 2.5;
/** Worth this close to nothing, in lengths, adds nothing a race would show. */
const NOTHING = 0.03;
/** A skill that fires in fewer races than this rarely helps her. */
const RARELY = 0.3;
/** First activations this early are at the gate. */
const GATE_M = 30;

/** Background bars are relative to the largest contribution in their own build or skill list. */
export function contributionScale(skills: readonly { value: number | undefined }[]): number {
  let scale = 0;
  for (const skill of skills) {
    scale = Math.max(scale, Math.abs(skill.value ?? 0));
  }

  return scale || 1;
}

/** `+5.6%`, estimated win points (0–1) as a share of races won; one decimal, two below a point. */
export function winText(win: number): string {
  const points = win * 100;
  const size = Math.abs(points).toFixed(Math.abs(points) < 1 ? 2 : 1);
  if (points > 0) return `+${size}%`;
  if (points < 0) return `−${size}%`;
  return `${size}%`;
}

/** `38.1%`, a win rate (0–1) measured in races. */
export function winRateText(rate: number): string {
  return (rate * 100).toFixed(1) + '%';
}

/** `10,818`, Team Trials points rounded to whole points. */
export function pointsText(points: number): string {
  return Math.round(points).toLocaleString('en-US');
}

/** How far a build trails the pick in the races that ranked them: win points (0–1), and that gap's standard error. */
export interface RacedGap {
  behind: number;
  error: number;
}

/**
 * How far `build` trails `pick`, both raced beside the theory's pick. Each one's error is its gain's over that pick (0
 * for the theory's pick itself), so the gap's is at most the root of their squares: the rate they share drops out.
 */
export function racedGap(pick: RacedWins, build: RacedWins): RacedGap {
  return {
    behind: pick.win_rate - build.win_rate,
    error: Math.hypot(pick.error, build.error)
  };
}

/** `−0.6 ± 0.4 pts`, a build's standing against the pick with its error; two decimals while the error is under a tenth. */
export function gapText({ behind, error }: RacedGap): string {
  const digits = error * 100 < 0.1 ? 2 : 1;
  const points = -behind * 100;
  const sign = points < 0 ? '−' : '+';
  return sign + Math.abs(points).toFixed(digits) + ' ± ' + (error * 100).toFixed(digits) + ' pts';
}

/** Standard errors on each side of a gap within which chance alone explains it. */
const CHANCE_ERRORS = 1.96;

/** A build's win rate against the pick's in the races that checked them both, paired race by race (0–1). */
export interface PickGap {
  ahead: number;
  /** The largest gap chance alone explains. */
  chance: number;
  races: number;
}

/** A finalist's gap to the pick as the check measured it; the pick has none, nor does an older simulator's reply. */
export function pickGap(finalist: OptimizeFinalist): PickGap | undefined {
  const gap = finalist.win_rate_vs_pick;
  if (!gap || gap.samples <= 0) return undefined;

  return {
    ahead: gap.mean,
    chance: CHANCE_ERRORS * gap.standard_error,
    races: gap.samples
  };
}

/** The check cannot tell a build from the pick while chance alone explains their gap. */
export function tiedWithPick({ ahead, chance }: PickGap): boolean {
  return Math.abs(ahead) <= chance;
}

/** `7 more wins in 128 test races`, a build's wins against the pick's in words anyone can read. */
export function winsGapText({ ahead, races }: PickGap): string {
  const wins = Math.round(ahead * races);
  const over = ' in ' + races.toLocaleString('en-US') + ' test races';
  if (wins === 0) return 'as many wins' + over;

  const count = Math.abs(wins);
  return count + (wins > 0 ? ' more ' : ' fewer ') + (count === 1 ? 'win' : 'wins') + over;
}

/** What a tied build's card says under its verdict: its wins against the pick's, and why they do not settle it. */
export function tiedText(gap: PickGap): string {
  const wins = winsGapText(gap);
  return wins.startsWith('as many') ? wins : wins + ', too few to tell them apart';
}

/** `+0.62 L`, a skill's worth; builds read to one decimal, and a column that says its unit drops it. */
export function lengthsText(lengths: number, digits = 2, unit = true): string {
  const suffix = unit ? ' L' : '';
  const rounds = Math.abs(lengths) < 0.5 * 10 ** -digits;
  if (rounds) return (0).toFixed(digits) + suffix;

  return (lengths > 0 ? '+' : '−') + Math.abs(lengths).toFixed(digits) + suffix;
}

/** What a skill's worth means for her: it helps, adds nothing, or costs her. */
export type WorthState = 'helps' | 'nothing' | 'costs';

export function worthState(value: number, unit: SkillUnit = 'lengths'): WorthState {
  const threshold =
    unit === 'lengths' ? NOTHING : unit === 'points' || unit === 'rating' ? 0.5 : 1e-8;
  if (value > threshold) return 'helps';
  if (value < -threshold) return 'costs';
  return 'nothing';
}

/** Where on the course a first activation lands, in words: at the gate, or the phase it falls in. */
export function fireWhere(metres: number, phaseBounds: number[]): string {
  if (metres <= GATE_M) return 'at the gate';

  const phases = ['in the opening', 'mid race', 'in the late race', 'in the last spurt'];
  const phase = phaseBounds.findIndex((bound, index) => index > 0 && metres < bound) - 1;
  return phases[phase < 0 ? phases.length - 1 : phase] ?? 'in the last spurt';
}

/** How a skill fires, in a sentence: how often, where, and whether it waits for her other skills. */
export function fireText({
  fire,
  phaseBounds,
  countGated
}: {
  fire: TheoryFire & { races?: number };
  phaseBounds: number[];
  countGated: boolean;
}): string {
  if ('races' in fire && fire.races === 0) return 'No activation timing recorded';
  if (fire.rate <= 0 || fire.mean_m === null) {
    return countGated
      ? 'Never fires here: too few of her skills fire before it'
      : 'Never fires here';
  }

  const share = Math.round(fire.rate * 100) + '% of races';
  const at = Math.round(fire.mean_m / 10) * 10;
  const after = countGated ? ', once enough of her skills have fired' : '';
  const rarely = fire.rate < RARELY ? ' (rarely)' : '';
  return (
    'Fires in ' +
    share +
    rarely +
    ', first ' +
    fireWhere(fire.mean_m, phaseBounds) +
    ' (~' +
    at.toLocaleString('en-US') +
    ' m)' +
    after
  );
}

/**
 * One row of the build comparison: a skill and the skills it upgrades, bought as one chain (a gold on its ◎ on its ○).
 * `held` says, per build, which purchases of the chain it holds.
 */
export interface CompareRow {
  /** Purchase indices, the skill she ends up with first. */
  chain: number[];
  top: PricedOffer;
  /** The skills the top one builds on, down the chain. */
  base: PricedOffer[];
  cost: number;
  held: number[][];
}

/** The purchase an offer builds on, when that is on offer rather than owned. */
function lowerOf(offers: PricedOffer[], index: number) {
  const on = offers[index]?.buildsOn;
  if (!on || on.owned) return -1;
  return offers.findIndex((other) => other.skillId === on.skill.skill_id);
}

/**
 * Every skill the finalists buy, as chains, with which finalist holds what: the rows where they differ first, then
 * the rows every finalist shares, each the dearest first.
 */
export function compareRows(finalists: OptimizeFinalist[], offers: PricedOffer[]) {
  const builds = finalists.map((finalist) => new Set(finalist.build.purchases));
  const bought = new Set(builds.flatMap((build) => [...build]));
  const upgraded = new Set([...bought].map((index) => lowerOf(offers, index)));

  const chains: number[][] = [];
  for (const top of bought) {
    // A chain starts at the skill nothing bought builds on.
    if (upgraded.has(top) || offers[top] === undefined) continue;

    const chain = [top];
    for (let lower = lowerOf(offers, top); lower >= 0 && bought.has(lower);) {
      chain.push(lower);
      lower = lowerOf(offers, lower);
    }

    chains.push(chain);
  }

  const coveredByTop = builds.map((build) => {
    const covered = new Set<number>();
    for (const chain of chains) {
      if (!build.has(chain[0]!)) continue;
      for (const index of chain) {
        if (build.has(index)) covered.add(index);
      }
    }

    return covered;
  });

  const claimedPartial = builds.map(() => new Set<number>());
  const rows: CompareRow[] = chains.map((chain) => {
    const top = chain[0]!;
    return {
      chain,
      top: offers[top]!,
      base: chain.slice(1).map((index) => offers[index]!),
      cost: chain.reduce((sum, index) => sum + offers[index]!.cost, 0),
      held: builds.map((build, buildIndex) => {
        if (build.has(top)) return chain.filter((index) => build.has(index));

        const covered = coveredByTop[buildIndex]!;
        const claimed = claimedPartial[buildIndex]!;
        const held = chain.filter(
          (index) => build.has(index) && !covered.has(index) && !claimed.has(index)
        );
        for (const index of held) claimed.add(index);
        return held;
      })
    };
  });

  const differs = (row: CompareRow) => row.held.some((held) => held.length !== row.chain.length);
  const dearest = (a: CompareRow, b: CompareRow) => b.cost - a.cost;

  return {
    differ: rows.filter(differs).sort(dearest),
    shared: rows.filter((row) => !differs(row)).sort(dearest)
  };
}

/** A skill as one build holds it: the top skill of its chain that build bought, with the ones under it. */
export interface HeldSkill {
  /** The chain's first purchase, the same in every build. */
  key: number;
  offer: PricedOffer;
  /** What the skill builds on that this build also bought. */
  via: PricedOffer[];
  cost: number;
}

/**
 * What a build's chain is worth: every rank it holds, added up the way `heldSkill` adds their SP. A part the report does
 * not value adds nothing, and a chain it values nowhere is undefined.
 */
function chainValue<T>(
  held: number[],
  worth: Map<number, T>,
  pick: (part: T) => number | undefined
): number | undefined {
  let total: number | undefined;
  for (const index of held) {
    const part = worth.get(index);
    const value = part === undefined ? undefined : pick(part);
    if (value === undefined) continue;
    total = (total ?? 0) + value;
  }

  return total;
}

function heldSkill(offers: PricedOffer[], key: number, held: number[]): HeldSkill {
  return {
    key,
    offer: offers[held[0]!]!,
    via: held.slice(1).map((index) => offers[index]!),
    cost: held.reduce((sum, index) => sum + offers[index]!.cost, 0)
  };
}

/** How the theory values a skill: its source and whether it waits for her other skills. */
interface Valuation {
  source: TheoryOffer['source'] | V5PurchaseValue['source'] | 'races' | 'rating' | 'unknown';
  countGated: boolean;
}

/** A build's card line: the part of a skill chain it holds, what that adds to the build and how it fires there. */
export interface BuildCell {
  skill: HeldSkill;
  /** Lengths it adds to this build: the build against the build without it. */
  value: number | undefined;
  /** The same as estimated win points (0–1), when the service sends them. */
  win?: number;
  fire: TheoryFire & { races?: number };
  measurement?: V5PurchaseValue['measured'];
  valuation: Valuation;
  locked: boolean;
  /** It holds other skills of the chain than the pick does, or the pick holds none of it. */
  differs: boolean;
}

/** A finalist with what the theory says it is worth, what races in her real fields won her with it, and its card. */
export interface TheorizedBuild {
  /** Whole-build gain unit: lengths (default for theory), seconds saved, TT own points, or career skill rating. */
  unit?: 'seconds' | 'points' | 'rating';
  winRate?: number;
  /** Her win rate with it against the pick's in the check races; absent for the pick. */
  pickGap?: PickGap;
  /** Team Trials points per race, shown in place of a win rate against the optimizer's pack. */
  teamTrialsScore?: TeamTrialsScore;
  finalist: OptimizeFinalist;
  /** Lengths it gains her over her build as it is, its skills' synergies included. */
  value: number | undefined;
  /** Estimated win points (0–1) from its skills', when the service sends them. */
  win?: number;
  /** Her win rate with it in the races that ranked the finalists, when races ranked them; the builds are in its order. */
  raced?: RacedWins;
  /** HP she has left at the finish, below zero when she runs out. */
  hpLeft?: number;
  /** Skills it buys, a chain as one. */
  count: number;
  /** Its skills, the most worth first. */
  cells: BuildCell[];
  /** The pick's skills it does without. */
  skipped: string[];
}

/** A skill on offer in the list of every skill: what it is worth bought on her own, and whether the pick buys it. */
export interface ListedSkill {
  key: number;
  offer: PricedOffer;
  cost: number;
  value: number | undefined;
  win?: number;
  fire: TheoryFire & { races?: number };
  measurement?: V5PurchaseValue['measured'];
  valuation: Valuation;
  locked: boolean;
  bought: boolean;
}

/** What a skill's worth is in: theorized lengths, V5's score, seconds, TT own points, or career skill rating. */
export type SkillUnit = 'lengths' | 'score' | 'seconds' | 'points' | 'rating';

/** The result as the page shows it: the theorized builds, the pick first, and every skill on offer. */
export interface TheorizedResult {
  builds: TheorizedBuild[];
  skills: ListedSkill[];
  /** The largest absolute contribution in the report. */
  scale: number;
  phaseBounds: number[];
  skillUnit: SkillUnit;
  theory?: OptimizeTheory;
  model?: OptimizeModel;
}

/**
 * How many builds the result compares: the service returns this many, its best by her win rate in races of her real CM
 * fields (or by theorized worth where it raced none), and the page keeps to it for a service that returns more.
 */
export const COMPARED_BUILDS = 2;

/** The response's theory, when it has one the page can read. */
export function theoryOf(result: OptimizeResult | undefined): OptimizeTheory | undefined {
  const theory = result?.theory;
  return isOptimizeTheory(theory) ? theory : undefined;
}

/**
 * The theorized result: each finalist with its worth, its win rate in races when races ranked it, and its skills'
 * parts, in the service's order, the pick first; every skill on offer by what it is worth on her own. A skill that needs
 * another on offer counts with it as one chain.
 */
export function theorizedResult({
  result,
  offers
}: {
  result: OptimizeResult;
  offers: PricedOffer[];
}): TheorizedResult | undefined {
  if (result.model !== undefined) return v5Result(result, offers);
  if (result.theory === undefined) return racedResult(result, offers);
  const theory = theoryOf(result);
  if (!theory) return undefined;

  const finalists = result.report.finalists.slice(
    0,
    Math.min(COMPARED_BUILDS, theory.finalists.length)
  );
  const { differ, shared } = compareRows(finalists, offers);
  const rows = [...shared, ...differ];
  const valuation = new Map(
    theory.offers.map((offer) => [
      offer.purchase,
      { source: offer.source, countGated: offer.count_gated }
    ])
  );
  const valuationOf = (purchase: number): Valuation =>
    valuation.get(purchase) ?? { source: 'physics', countGated: false };

  const builds = finalists.map((finalist, build): TheorizedBuild => {
    const theorized = theory.finalists[build]!;
    const worth = new Map(theorized.skills.map((skill) => [skill.purchase, skill]));
    const cells = rows
      .flatMap((row): BuildCell[] => {
        const held = row.held[build]!;
        if (!held.length) return [];

        const part = worth.get(held[0]!);
        const pick = row.held[0]!;
        return [
          {
            skill: heldSkill(offers, row.chain[0]!, held),
            value: chainValue(held, worth, (part) => part.lengths) ?? 0,
            win: chainValue(held, worth, (part) => part.win),
            fire: part?.fire ?? { rate: 0, mean_m: null },
            valuation: valuationOf(held[0]!),
            locked: held.some((index) => offers[index]?.locked === true),
            differs: build > 0 && held.join() !== pick.join()
          }
        ];
      })
      .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    const skipped = rows.flatMap((row) =>
      build > 0 && row.held[0]!.length && !row.held[build]!.length ? [row.top.skill.name] : []
    );
    return {
      finalist,
      value: theorized.lengths,
      win: theorized.win,
      raced: theorized.raced,
      hpLeft: theorized.hp_left,
      count: cells.length,
      cells,
      skipped
    };
  });

  const picked = new Set(finalists[0]?.build.purchases ?? []);
  const skills = theory.offers
    .flatMap((offer): ListedSkill[] => {
      const priced = offers[offer.purchase];
      if (!priced) return [];

      return [
        {
          key: offer.purchase,
          offer: priced,
          cost: priced.cost,
          value: offer.lengths,
          win: offer.win,
          fire: offer.fire,
          valuation: { source: offer.source, countGated: offer.count_gated },
          locked: priced.locked === true,
          bought: picked.has(offer.purchase)
        }
      ];
    })
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.key - b.key);

  const shown = [
    ...builds.flatMap((build) => build.cells.map((cell) => cell.value ?? 0)),
    ...skills.map((s) => s.value ?? 0)
  ];
  return {
    builds,
    skills,
    scale: Math.max(0, ...shown.map(Math.abs)) || 1,
    phaseBounds: theory.phase_bounds,
    theory,
    skillUnit: 'lengths'
  };
}

/** Skills on offer that can never fire for her here: the search leaves them out, and so does what SP is left for. */
export const inertPurchases = (inert: OptimizeResult['inert']) =>
  new Set((inert ?? []).map((item) => item.purchase));

/** What rules a skill out, in words: it needs another track, distance, running style and so on. */
const RULED_OUT: Record<string, string> = {
  track: 'another racecourse',
  distance: 'another distance',
  ground: 'another surface',
  going: 'other going',
  season: 'another season',
  weather: 'other weather',
  direction: 'the other direction',
  'race grade': 'another race grade',
  'running style': 'another running style',
  slope: 'a slope this course lacks',
  corners: 'corners this course lacks',
  // Why the simulator cannot race a skill (`cant_process`).
  'unknown skill': 'skill data the simulator does not have yet',
  'unsupported skill': 'conditions the simulator cannot run yet',
  'needs a skill it cannot process': 'a skill the simulator cannot race yet'
};

/** A skill on offer that can never fire for her here, and what it needs instead. */
export interface RuledOutSkill {
  purchase: number;
  offer: PricedOffer;
  /** `another racecourse`, `another distance and other weather`. */
  needs: string;
}

/**
 * The skills on offer that can never fire for her here, with what each needs instead. The result's `cant_process`
 * reads the same way: what the simulator would need to race each.
 */
export function ruledOutSkills(
  inert: OptimizeResult['inert'],
  offers: PricedOffer[]
): RuledOutSkill[] {
  return (inert ?? []).flatMap((item) => {
    const offer = offers[item.purchase];
    if (offer === undefined) return [];

    const needs = item.why.map((why) => RULED_OUT[why] ?? why).join(' and ');
    return [{ purchase: item.purchase, offer, needs }];
  });
}

/** What buying an offer costs on top of the pick: its price and every skill down its chain not bought yet. */
function chainCost(offers: PricedOffer[], bought: Set<number>, index: number): number {
  const offer = offers[index]!;
  const on = offer.buildsOn;
  const lower =
    on && !on.owned ? offers.findIndex((other) => other.skillId === on.skill.skill_id) : -1;

  return offer.cost + (lower >= 0 && !bought.has(lower) ? chainCost(offers, bought, lower) : 0);
}

/** SP the pick leaves, and the skills it could still afford that the theory says add nothing or cost her. */
export function leftoverSp({
  pick,
  budget,
  offers,
  inert,
  skills,
  skillUnit = 'lengths'
}: {
  pick: OptimizeFinalist | undefined;
  budget: number | undefined;
  offers: PricedOffer[];
  inert: Set<number>;
  skills: ListedSkill[];
  skillUnit?: SkillUnit;
}) {
  if (!pick || budget === undefined) return undefined;

  const bought = new Set(pick.build.purchases);
  const left = budget - pick.sp_cost;
  const affordable = offers
    .map((_, index) => index)
    .filter((index) => !bought.has(index) && !inert.has(index))
    .filter((index) => chainCost(offers, bought, index) <= left);
  const worth = new Map(skills.map((skill) => [skill.key, skill.value]));
  const useless = affordable.filter((index) => {
    const value = worth.get(index);
    const threshold =
      skillUnit === 'lengths'
        ? NOTHING
        : skillUnit === 'points' || skillUnit === 'rating'
          ? 0.5
          : 1e-8;
    return value !== undefined && value <= threshold;
  });

  return {
    left,
    all: bought.size >= offers.length,
    useless: useless.map((index) => offers[index]!.skill.name),
    unexplained: affordable.length > useless.length
  };
}

/**
 * How the theory got there, in a sentence: the builds it valued, the races of her real fields that ranked the best ones
 * by her win rate, and the races that checked the finalists.
 */
export function searchTally(result: OptimizeResult, theory: OptimizeTheory) {
  const valued =
    'The theory valued ' +
    theory.builds_valued.toLocaleString('en-US') +
    ' builds over ' +
    theory.search_draws.toLocaleString('en-US') +
    ' drawn races each';
  const ranking = theory.ranking_races ?? 0;
  const checked = result.report.validation_seeds.length;
  const steps: string[] = [];
  if (ranking > 0) {
    steps.push(
      'its best builds raced ' +
        ranking.toLocaleString('en-US') +
        ' races of her real CM fields, seed for seed beside its pick, and her win rate there ranks them'
    );
  }

  if (checked) {
    steps.push(
      'the best ones and her build as it is raced ' +
        checked.toLocaleString('en-US') +
        ' real races to check them'
    );
  }

  if (!steps.length) return valued + '.';

  return valued + ', then ' + steps.join(', and ') + '.';
}

/** What the races that checked a finalist say it gains her, in their unit: seconds, runners beaten, TT pts or rating. */
export function checkText(
  finalist: OptimizeFinalist,
  objective: boolean | OptimizeResult['objective'],
  races: number
): string {
  const gain = finalist.validation_gain ?? finalist.gain;
  if (!gain) return '';

  const evaluated = finalist.validation ?? finalist.search;
  const hp = measuredMean(evaluated, 'hp_left');
  const spurt = measuredMean(evaluated, 'full_spurt');
  const survival = [
    hp === undefined ? '' : winRateText(hp) + ' HP left',
    spurt === undefined ? '' : winRateText(spurt) + ' full spurt'
  ].filter(Boolean);
  const mode =
    typeof objective === 'boolean' ? (objective ? 'field_place' : 'finish_time') : objective;
  const sign = gain.mean >= 0 ? '+' : '−';
  const amount =
    mode === 'tt_points' || mode === 'tt_own_points' || mode === 'rating'
      ? Math.round(Math.abs(gain.mean)).toLocaleString('en-US')
      : Math.abs(gain.mean).toFixed(2);
  const unit =
    mode === 'field_place'
      ? ' runners beaten'
      : mode === 'tt_points' || mode === 'tt_own_points'
        ? ' pts'
        : mode === 'rating'
          ? ' rating'
          : ' s';
  return (
    sign +
    amount +
    unit +
    ' when checked in ' +
    races.toLocaleString('en-US') +
    ' races' +
    (survival.length ? ', with ' + survival.join(' and ') : '')
  );
}

/** Weighted by the actual number of races in each scenario, excluding missing metrics. */
function measuredMean(
  evaluation: OptimizeEvaluation | null | undefined,
  key: 'win_rate' | 'finish_time_seconds' | 'hp_left' | 'full_spurt'
): number | undefined {
  return racedMean((evaluation?.scenarios ?? []).map((scenario) => scenario[key]));
}

function racedMean(metrics: Array<OptimizeEstimate | undefined>): number | undefined {
  let total = 0,
    races = 0;
  for (const metric of metrics) {
    if (!metric || metric.samples <= 0 || !Number.isFinite(metric.mean)) continue;
    total += metric.mean * metric.samples;
    races += metric.samples;
  }
  return races > 0 ? total / races : undefined;
}

export interface TeamTrialsScore {
  /** With the other runners: place, margin and leading her style against the optimizer's skill-less pack. */
  all: number;
  /** What her own race decides: skill activations, start, time against the course's mark and rushing. */
  own: number;
}

function teamTrialsScore(
  evaluation: OptimizeEvaluation | null | undefined
): TeamTrialsScore | undefined {
  const scores = (evaluation?.scenarios ?? []).map((scenario) => scenario.team_trials_score);
  const all = racedMean(scores.map((score) => score?.all));
  const own = racedMean(scores.map((score) => score?.own));
  if (all === undefined || own === undefined) return undefined;

  return { all, own };
}

/** Read V5's report into the existing comparison cards, matching builds by purchases rather than position. */
function v5Result(result: OptimizeResult, offers: PricedOffer[]): TheorizedResult | undefined {
  const model = result.model;
  if (!isOptimizeModel(model)) return undefined;
  const explanation = model.build!.explanation;
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((p) => b.includes(p));
  const explained = result.report.finalists.slice(0, COMPARED_BUILDS).map((finalist) => ({
    finalist,
    report: [explanation.optimized, explanation.runner_up].find(
      (e) => e && same(e.purchases, finalist.build.purchases)
    )
  }));
  if (!explained[0]?.report) return undefined;
  // The pick must be explained; a later build without a report (an older simulator's first build) is left out.
  const kept = explained.filter((e) => e.report);
  const finalists = kept.map((e) => e.finalist);
  const reports = kept.map((e) => e.report);
  const rows = compareRows(finalists, offers);
  const baseline = measuredMean(result.report.baseline, 'finish_time_seconds');
  const builds = finalists.map((finalist, index): TheorizedBuild => {
    const worth = new Map(reports[index]!.skills.filter((s) => s.held).map((s) => [s.purchase, s]));
    const cells = [...rows.shared, ...rows.differ]
      .flatMap((row): BuildCell[] => {
        const held = row.held[index]!;
        if (!held.length) return [];
        const part = worth.get(held[0]!);
        return [
          {
            skill: heldSkill(offers, row.chain[0]!, held),
            value: chainValue(held, worth, (part) => part.score),
            win: chainValue(held, worth, (part) => part.win),
            fire: part?.fire ?? { races: 0, rate: 0, mean_m: null },
            measurement: part?.measured,
            valuation: { source: part?.source ?? 'unknown', countGated: false },
            locked: held.some((p) => offers[p]?.locked === true),
            differs: index > 0 && held.join() !== row.held[0]!.join()
          }
        ];
      })
      .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    const evaluated = finalist.validation ?? finalist.search;
    const seconds = measuredMean(evaluated, 'finish_time_seconds');
    return {
      finalist,
      unit: 'seconds',
      value: baseline !== undefined && seconds !== undefined ? baseline - seconds : undefined,
      winRate: measuredMean(evaluated, 'win_rate'),
      pickGap: index > 0 ? pickGap(finalist) : undefined,
      teamTrialsScore: teamTrialsScore(evaluated),
      count: cells.length,
      cells,
      skipped: [...rows.shared, ...rows.differ].flatMap((row) =>
        index > 0 && row.held[0]!.length && !row.held[index]!.length ? [row.top.skill.name] : []
      )
    };
  });
  const picked = new Set(finalists[0]?.build.purchases ?? []);
  const skills: ListedSkill[] = (reports[0]?.skills ?? [])
    .flatMap((part) => {
      const offer = offers[part.purchase];
      if (!offer) return [];
      return [
        {
          key: part.purchase,
          offer,
          cost: offer.cost,
          value: part.score,
          win: part.win,
          fire: part.fire,
          measurement: part.measured,
          valuation: { source: part.source, countGated: false },
          locked: offer.locked === true,
          bought: picked.has(part.purchase)
        }
      ];
    })
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.key - b.key);
  return {
    builds,
    skills,
    skillUnit: 'score',
    model,
    phaseBounds: explanation.phase_bounds,
    scale:
      Math.max(
        0,
        ...builds.flatMap((b) => b.cells.map((c) => Math.abs(c.value ?? 0))),
        ...skills.map((s) => Math.abs(s.value ?? 0))
      ) || 1
  };
}

/**
 * Read a race search or rating search report (Team Trials) into the comparison cards: each finalist by its checked
 * gain (TT own points, seconds saved, or career skill rating), the pick's skills by what each adds to it, and every
 * skill on offer by what it adds bought alone.
 */
function racedResult(result: OptimizeResult, offers: PricedOffer[]): TheorizedResult | undefined {
  const unit: 'seconds' | 'points' | 'rating' | undefined =
    result.objective === 'tt_points' || result.objective === 'tt_own_points'
      ? 'points'
      : result.objective === 'rating'
        ? 'rating'
        : result.objective === 'finish_time'
          ? 'seconds'
          : undefined;
  if (unit === undefined) return undefined;
  const finalists = result.report.finalists.slice(0, COMPARED_BUILDS);
  if (!finalists.length) return undefined;

  const rows = compareRows(finalists, offers);
  const ordered = [...rows.shared, ...rows.differ];
  const valuation: Valuation = {
    source: unit === 'rating' ? 'rating' : 'races',
    countGated: false
  };
  const untimed = { races: 0, rate: 0, mean_m: null };
  const builds = finalists.map((finalist, index): TheorizedBuild => {
    // Only the pick carries what each of its purchases adds. Deduplicate multi-purchase entries so a shared chain
    // contribution is counted once rather than once per rank.
    const worth = new Map<number, { entry: unknown; mean: number }>();
    for (const c of finalist.contributions ?? []) {
      for (const p of c.purchases) {
        worth.set(p, { entry: c, mean: c.gain.mean });
      }
    }

    const cells = ordered
      .flatMap((row): BuildCell[] => {
        const held = row.held[index]!;
        if (!held.length) return [];

        const seen = new Set<unknown>();
        const value = chainValue(held, worth, (part) => {
          if (seen.has(part.entry)) return undefined;
          seen.add(part.entry);
          return part.mean;
        });
        return [
          {
            skill: heldSkill(offers, row.chain[0]!, held),
            value,
            fire: untimed,
            valuation,
            locked: held.some((p) => offers[p]?.locked === true),
            differs: index > 0 && held.join() !== row.held[0]!.join()
          }
        ];
      })
      .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    return {
      finalist,
      unit,
      value: (finalist.validation_gain ?? finalist.gain)?.mean,
      winRate: measuredMean(finalist.validation ?? finalist.search, 'win_rate'),
      pickGap: index > 0 ? pickGap(finalist) : undefined,
      teamTrialsScore: teamTrialsScore(finalist.validation ?? finalist.search),
      count: cells.length,
      cells,
      skipped: ordered.flatMap((row) =>
        index > 0 && row.held[0]!.length && !row.held[index]!.length ? [row.top.skill.name] : []
      )
    };
  });
  const picked = new Set(finalists[0]!.build.purchases);
  const skills = (result.report.impacts ?? [])
    .flatMap((impact): ListedSkill[] => {
      const offer = offers[impact.purchase];
      if (!offer) return [];
      return [
        {
          key: impact.purchase,
          offer,
          cost: offer.cost,
          value: impact.alone.mean,
          fire: untimed,
          valuation,
          locked: offer.locked === true,
          bought: picked.has(impact.purchase)
        }
      ];
    })
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.key - b.key);
  return {
    builds,
    skills,
    skillUnit: unit,
    phaseBounds: [],
    scale:
      Math.max(
        0,
        ...builds.flatMap((b) => b.cells.map((c) => Math.abs(c.value ?? 0))),
        ...skills.map((s) => Math.abs(s.value ?? 0))
      ) || 1
  };
}

/** How a race search or rating search got there, in a sentence or two. */
export function raceTally(result: OptimizeResult): string {
  const report = result.report;
  if (result.objective === 'rating') {
    return (
      'The rating optimizer solved for the exact highest career skill rating within SP, then checked its best builds and her build as it is across ' +
      report.simulations.toLocaleString('en-US') +
      ' validation races. Skill values are exact rating points scaled by her aptitudes (net of any replaced lower-tier skill).'
    );
  }

  const measure =
    result.objective === 'tt_points'
      ? 'raw Team Trials points per race (placement, good positioning, skill activations, strong start, target time and rushing, without the winning-margin spike)'
      : result.objective === 'tt_own_points'
        ? 'own raw Team Trials points per race (skill activations, strong start, target time and rushing, ignoring placement)'
        : 'seconds saved in those races';
  return (
    'The race search raced ' +
    report.candidates_evaluated.toLocaleString('en-US') +
    ' builds on her courses, then raced its best and her build as it is again on fresh seeds to check them: ' +
    report.simulations.toLocaleString('en-US') +
    ' races in all. Skill values are ' +
    measure +
    '. In the pick, a value is what the skill adds there. In the list, it is what the skill adds when bought alone.'
  );
}

/** Display the value in its actual unit, keeping unknown values distinct from zero. */
export function valueText(
  value: number | undefined,
  unit: SkillUnit = 'lengths',
  digits = 2,
  showUnit = true
): string {
  if (value === undefined) return '—';
  if (unit === 'points' || unit === 'rating') {
    const rounded = Math.round(value);
    const suffix = showUnit ? (unit === 'points' ? ' pts' : ' rating') : '';
    if (rounded === 0) return '0' + suffix;
    return (rounded > 0 ? '+' : '−') + Math.abs(rounded).toLocaleString('en-US') + suffix;
  }

  const text = lengthsText(value, digits, false);
  return text + (showUnit ? { lengths: ' L', seconds: ' s', score: ' score' }[unit] : '');
}

export function v5Tally(result: OptimizeResult, model: OptimizeModel): string {
  const build = model.build!;
  const checked = result.report.simulations;
  return (
    build.model +
    (build.ranker_sha256 ? ' with the trained move ranker' : '') +
    (build.course_prior ? ' and course skill weights' : '') +
    ' bought an initial build, optimized it with paired race tests and kept its best alternative. ' +
    model.races.toLocaleString('en-US') +
    ' search races + ' +
    checked.toLocaleString('en-US') +
    ' validation races = ' +
    (model.races + checked).toLocaleString('en-US') +
    ' races total. ' +
    'The search has a ' +
    model.budget.toLocaleString('en-US') +
    '-race budget and may finish earlier. ' +
    'Bars show V5 objective scores using the same model, ranker and paired race feedback as the search. ' +
    'A held skill is valued by removing it and the purchases that depend on it, and an unbought skill by adding it with its prerequisites, ignoring SP. ' +
    'Model win-rate changes are internal comparisons from the V5 skill model. Card win rates and time differences come from internal validation races. They do not predict in-game results or reorder V5’s picks. When those races cannot tell the runner-up from the recommended build, its card says so instead of showing a win rate that only looks different. ' +
    'Activation timing is observed during search, in course sections. A paired measurement is shown only when that exact change was raced against that exact build.'
  );
}
