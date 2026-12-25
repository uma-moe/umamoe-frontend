import { normalizeSkillSparkName } from '../setup/skill-sparks';
import type { SetupTargetCoverageItem, SetupTargetCoverageSummary } from '../setup/setup-coverage';
import type {
  LineageCandidate,
  LineageTargetBreakdown,
  LineageGoal
} from '../setup/setup-parent-lineage';
import type { ParentMode } from './parent-pins';
import { whiteSparkMatches } from './parent-candidates';

function veteranCount(count: number) {
  return count === 1 ? '1 veteran' : count + ' veterans';
}

function sharedWhiteSummary(candidate: LineageCandidate) {
  const { whiteMatchedCount, sharedWhiteCount, whiteCopies } = candidate;
  if (!whiteMatchedCount) return 'No matching white sparks.';
  if (whiteMatchedCount === 1) return `The matched white spark is on ${veteranCount(whiteCopies)}.`;

  return `${sharedWhiteCount} of ${whiteMatchedCount} white sparks are on at least two veterans.`;
}

export function whiteMetric(candidate: LineageCandidate) {
  const { whiteMatchedCount, expectedWhiteProcs, sharedWhiteCount } = candidate;
  if (candidate.goal === 'loop') {
    return {
      label: 'On 2+ veterans',
      value: String(sharedWhiteCount),
      title: sharedWhiteSummary(candidate)
    };
  }

  const average = whiteMatchedCount ? (100 * expectedWhiteProcs) / whiteMatchedCount : null;
  return {
    label: 'Avg proc',
    value: average === null ? '-' : average.toFixed(1) + '%',
    title: 'Average chance per matched white spark to activate at least once per run'
  };
}

export function sparkDisplay(item: LineageTargetBreakdown, goal: LineageGoal) {
  if (goal === 'loop' && item.tone === 'white') {
    const grandparents = item.carriers - item.directCarriers;
    return {
      countMode: 'occurrences' as const,
      level: item.carriers,
      title: `${item.name} on ${veteranCount(item.carriers)}, parents ${item.directCarriers}, grandparents ${grandparents}, ${item.stars}★ total`
    };
  }

  return {
    countMode: 'stars' as const,
    level: item.stars,
    chance: item.carriers && item.tone !== 'blue' ? item.chancePct.toFixed(1) + '%' : undefined,
    title: `${item.name}, ${item.directStars}★ on parents and ${item.stars - item.directStars}★ on grandparents`
  };
}

export function availableParentSkills(candidates: readonly LineageCandidate[]) {
  const skills = new Set<string>();
  for (const candidate of candidates) {
    for (const spark of candidate.targetBreakdown) {
      if (spark.tone === 'white' && spark.stars > 0)
        skills.add(normalizeSkillSparkName(spark.name));
    }
  }

  return skills;
}

/** Parents never pass on gold skills as sparks, so only the other targets can depend on them. */
export function parentTargets(coverage: SetupTargetCoverageSummary) {
  return coverage.items.filter((item) => !item.isGold);
}

export function parentFit({
  candidate,
  mode,
  coverage,
  alternatives,
  missingPartner
}: {
  candidate: LineageCandidate;
  mode: ParentMode;
  coverage: SetupTargetCoverageSummary;
  alternatives?: ReadonlySet<string>;
  missingPartner: boolean;
}) {
  const { whites, added } = whiteSparkMatches(candidate, mode);
  const fromParents: LineageTargetBreakdown[] = [];
  const alsoInDeck: LineageTargetBreakdown[] = [];
  const otherSparks: LineageTargetBreakdown[] = [];
  const missing: SetupTargetCoverageItem[] = [];
  const availableElsewhere: SetupTargetCoverageItem[] = [];
  const lost: SetupTargetCoverageItem[] = [];
  const gainedCore: LineageTargetBreakdown[] = [];
  const gained: LineageTargetBreakdown[] = [];
  const targets = parentTargets(coverage);
  const skills = new Map(targets.map((skill) => [normalizeSkillSparkName(skill.label), skill]));
  const known = !missingPartner && !coverage.deckDataMissing;
  const comparable = known && !coverage.parentDataMissing;

  for (const spark of whites) {
    const key = normalizeSkillSparkName(spark.name);
    const skill = skills.get(key);
    if (!skill) {
      otherSparks.push(spark);
      continue;
    }

    skills.delete(key);
    if (skill.deckCardIds.length) {
      alsoInDeck.push(spark);
      continue;
    }

    if (!comparable || skill.parentSlots.length) fromParents.push(spark);
    else if (skill.tier === 'core') gainedCore.push(spark);
    else gained.push(spark);
  }

  let missingCore = 0;
  for (const [key, skill] of skills) {
    if (!known || skill.deckCardIds.length) continue;

    if (skill.tier === 'core') missingCore++;
    if (comparable && skill.parentSlots.length) lost.push(skill);
    else if (alternatives?.has(key)) availableElsewhere.push(skill);
    else missing.push(skill);
  }

  const gaps = availableElsewhere.concat(missing);
  const missingUniques = candidate.targetBreakdown.filter(
    (spark) => spark.tone === 'green' && !spark.directStars
  );

  return {
    projected: known ? targets.length - gaps.length - lost.length : null,
    missingCore,
    gained: gainedCore.concat(gained),
    lost,
    fromParents,
    alsoInDeck,
    missing: gaps,
    otherSparks,
    missingUniques,
    added
  };
}
